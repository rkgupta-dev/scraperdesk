// Passwords (scrypt) and session tokens (JWT), plus the auth middleware.
//
// Roles: AGENT and ADMIN belong to one org. SUPER_ADMIN has no org and picks
// the one it works in per request with an "X-Org-Id" header.
//
// API clients (machine access for one org) send "Authorization: Bearer srk_…"
// or "X-Api-Key: srk_…". They get a stand-in req.agent (id null, role
// API_CLIENT) plus req.apiClient, and may only call the routes in
// API_CLIENT_ROUTES that their scopes allow; everything else is 403.
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { db, save } = require("./db");
const { findOrg } = require("./model");

const SECRET = process.env.JWT_SECRET || "dev-only-secret-change-me";
const EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

if (!process.env.JWT_SECRET && process.env.NODE_ENV === "production") {
  throw new Error("JWT_SECRET must be set in production");
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || "").split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = crypto.scryptSync(String(password), salt, expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

// `proof` is what the sign-in proved, for switching org (services/accounts.js).
function signToken(agent, { alts, google } = {}) {
  const claims = { id: agent.id, role: agent.role };
  if (google) claims.google = google;
  else if (alts && alts.length > 1) claims.alts = alts;
  return jwt.sign(claims, SECRET, { expiresIn: EXPIRES_IN });
}

// What the API ever sends about an agent (never the password hash).
function publicAgent(agent) {
  if (!agent) return null;
  const { id, orgId, name, employeeId, email, mobile, role, status, createdAt } = agent;
  const { roleId = null, seatType = "full", presence = "offline", capacity = null, skills = [], identityId = null, lastSeenAt = null } = agent;
  return { id, orgId, name, employeeId, email, mobile, role, status, createdAt, roleId, seatType, presence, capacity, skills, scraperaiLinked: !!identityId, googleLinked: !!agent.googleSub, hasPassword: !!agent.passwordHash, lastSeenAt };
}

// ---- API clients ---------------------------------------------------------------

const API_KEY_PREFIX = "srk_";

const SCOPES = [
  { key: "tickets:read", label: "View SRs, their activity and the funnels" },
  { key: "tickets:create", label: "Create SRs" },
  { key: "tickets:comment", label: "Add comments" },
  { key: "tickets:update", label: "Edit SRs (title, priority, contact, reference, follow-up)" },
  { key: "tickets:disposition", label: "Apply dispositions (move, close, reopen)" },
  { key: "tickets:assign", label: "Assign and unassign SRs" },
  { key: "tickets:reply", label: "Reply to customers from SRs" },
  { key: "agents:read", label: "List agents" },
  { key: "analytics:read", label: "View analytics" },
];
const SCOPE_KEYS = SCOPES.map((s) => s.key);

// Paths are relative to /api. Anything not listed is closed to API clients
// (admin settings, agents/org management, API clients themselves).
const API_CLIENT_ROUTES = [
  ["GET", /^\/outreach\/user\/loggedin\/info$/, null],
  ["GET", /^\/crm\/pipelines$/, "tickets:read"],
  ["GET", /^\/crm\/tickets$/, "tickets:read"],
  ["GET", /^\/crm\/tickets\/[^/]+$/, "tickets:read"],
  ["POST", /^\/crm\/tickets$/, "tickets:create"],
  ["POST", /^\/crm\/tickets\/[^/]+\/comments$/, "tickets:comment"],
  ["PATCH", /^\/crm\/tickets\/[^/]+$/, "tickets:update"],
  ["PATCH", /^\/crm\/tickets\/[^/]+\/stage$/, "tickets:disposition"],
  ["PATCH", /^\/crm\/tickets\/[^/]+\/assign$/, "tickets:assign"],
  ["PATCH", /^\/crm\/tickets\/[^/]+\/status$/, "tickets:update"],
  ["POST", /^\/crm\/tickets\/[^/]+\/notes$/, "tickets:comment"],
  ["POST", /^\/crm\/tickets\/[^/]+\/replies$/, "tickets:reply"],
  ["GET", /^\/crm\/tickets\/[^/]+\/conversation$/, "tickets:read"],
  ["GET", /^\/crm\/customers$/, "tickets:read"],
  ["GET", /^\/desk\/teams$/, "tickets:read"],
  ["GET", /^\/outreach\/agents$/, "agents:read"],
  ["GET", /^\/crm\/analytics$/, "analytics:read"],
  ["GET", /^\/crm\/analytics\/report$/, "analytics:read"],
];

// → { key, keyHash, keyPrefix }. Only the hash is stored; the key is shown once.
function generateApiKey() {
  const key = API_KEY_PREFIX + crypto.randomBytes(32).toString("base64url");
  return { key, keyHash: hashApiKey(key), keyPrefix: key.slice(0, API_KEY_PREFIX.length + 6) };
}

// Keys are 256-bit random, so a plain SHA-256 is enough (no salt/scrypt needed).
function hashApiKey(key) {
  return crypto.createHash("sha256").update(String(key)).digest("hex");
}

function publicApiClient(client) {
  if (!client) return null;
  const { id, orgId, name, keyPrefix, scopes, active, lastUsedAt, createdById, createdAt } = client;
  return { id, orgId, name, keyPrefix, scopes, active, lastUsedAt, createdById, createdAt };
}

function apiClientRoute(req) {
  const path = req.originalUrl.split("?")[0].replace(/^\/api/, "").replace(/\/+$/, "");
  const route = API_CLIENT_ROUTES.find(([method, re]) => method === req.method && re.test(path));
  return route ? { scope: route[2] } : null;
}

function authenticateApiClient(key, req, res, next) {
  const keyHash = hashApiKey(key);
  const client = (db().apiClients || []).find((c) => c.keyHash === keyHash);
  if (!client || !client.active) return res.status(401).json({ message: "Invalid or revoked API key." });
  const org = findOrg(client.orgId);
  if (!org || !org.active) return res.status(401).json({ message: "Your organization is inactive." });
  const route = apiClientRoute(req);
  if (!route) return res.status(403).json({ message: "API clients can't use this endpoint." });
  if (route.scope && !client.scopes.includes(route.scope)) {
    return res.status(403).json({ message: `This API key doesn't have the ${route.scope} permission.` });
  }
  // Last-used is informational; write it at most once a minute.
  if (!client.lastUsedAt || Date.now() - new Date(client.lastUsedAt).getTime() > 60 * 1000) {
    client.lastUsedAt = new Date().toISOString();
    save();
  }
  req.apiClient = client;
  req.agent = { id: null, orgId: org.id, name: client.name, role: "API_CLIENT", status: 1 };
  req.org = org;
  next();
}

// "Authorization: Bearer <token>" → req.agent (active agents only) and
// req.org (the agent's org, or for a super admin the X-Org-Id one, or null).
function requireAuth(req, res, next) {
  // Several routers guard the same paths; authenticate once per request.
  if (req.agent) return next();
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || "");
  const apiKey = req.headers["x-api-key"] || (match && match[1].startsWith(API_KEY_PREFIX) ? match[1] : null);
  if (apiKey) return authenticateApiClient(String(apiKey).trim(), req, res, next);
  if (!match) return res.status(401).json({ message: "Please log in." });
  let payload;
  try {
    payload = jwt.verify(match[1], SECRET);
  } catch (e) {
    return res.status(401).json({ message: "Session expired. Please log in again." });
  }
  const agent = db().agents.find((a) => a.id === payload.id);
  if (!agent || agent.status !== 1) return res.status(401).json({ message: "Account is inactive." });
  let org = null;
  if (agent.role === "SUPER_ADMIN") {
    const wanted = req.headers["x-org-id"];
    if (wanted) {
      org = findOrg(wanted);
      if (!org) return res.status(404).json({ message: "Organization not found." });
    }
  } else {
    org = findOrg(agent.orgId);
    if (!org || !org.active) return res.status(401).json({ message: "Your organization is inactive." });
  }
  req.agent = agent;
  req.org = org;
  req.proof = { alts: payload.alts, google: payload.google };
  seen(agent);
  next();
}

// Presence (A4): any request counts as activity. Kept in memory and written
// with the next save; an agent that went away by inactivity comes back online.
function seen(agent) {
  agent.lastSeenAt = new Date().toISOString();
  if (agent.presence === "away" && agent.presenceAuto) {
    agent.presence = "online";
    agent.presenceAuto = false;
    agent.presenceChangedAt = agent.lastSeenAt;
    require("./services/realtime").publish(agent.orgId, "presence", { agentId: agent.id, presence: "online" });
  }
}

// Org-scoped routes: a super admin must have picked an org.
function requireOrg(req, res, next) {
  if (!req.org) return res.status(400).json({ message: "Pick an organization first." });
  next();
}

function isAdmin(agent) {
  return !!agent && (agent.role === "ADMIN" || agent.role === "SUPER_ADMIN");
}

function requireAdmin(req, res, next) {
  if (!isAdmin(req.agent)) return res.status(403).json({ message: "Only admins can do this." });
  next();
}

function requireSuperAdmin(req, res, next) {
  if (!req.agent || req.agent.role !== "SUPER_ADMIN") {
    return res.status(403).json({ message: "Only super admins can do this." });
  }
  next();
}

module.exports = {
  SECRET,
  SCOPES,
  SCOPE_KEYS,
  generateApiKey,
  publicApiClient,
  hashPassword,
  verifyPassword,
  signToken,
  publicAgent,
  requireAuth,
  requireOrg,
  requireAdmin,
  requireSuperAdmin,
};
