// Login, the logged-in agent, and the agents directory. Paths match glacier:
//   POST /profile/agent/v2/login   { employeeId, password, org? } → { userData: { ...agent, org, token } }
//   GET  /outreach/user/loggedin/info
//   GET  /outreach/agents          → { agents } (this org's, inactive included; status 0/1)
//
// Logins (`employeeId`: an email or a username) are unique across all orgs,
// so the org's slug the login also takes (for compatibility) can be left out.
const express = require("express");
const { db, save, nextId, now } = require("../db");
const { hashPassword, verifyPassword, signToken, publicAgent, requireAuth, requireOrg, requireAdmin } = require("../auth");
const { findOrg, publicOrg, orgAgents, findOrgAgent, isActive } = require("../model");
const rbac = require("../services/rbac");
const { releaseAgentTickets } = require("../services/desk");
const { audit } = require("../services/audit");

const router = express.Router();
const ROLES = ["ADMIN", "AGENT"];

router.post("/profile/agent/v2/login", (req, res) => {
  const { employeeId, password, org: orgKey } = req.body || {};
  const empId = String(employeeId || "").trim().toLowerCase();
  const invalid = () => res.status(401).json({ message: "That email/username and password don't match." });

  let org = null;
  let candidates = db().agents.filter((a) => a.employeeId.toLowerCase() === empId);
  if (orgKey && String(orgKey).trim()) {
    org = findOrg(String(orgKey).trim());
    if (!org) return res.status(401).json({ message: "Organization not found." });
    // Super admins can sign in through any org's login.
    candidates = candidates.filter((a) => a.orgId === org.id || a.role === "SUPER_ADMIN");
  }
  if (candidates.length > 1) return res.status(401).json({ message: "Enter your organization to sign in." });
  const agent = candidates[0];
  if (!agent || !password || !verifyPassword(password, agent.passwordHash)) return invalid();
  if (agent.status !== 1) return res.status(401).json({ message: "Account is inactive." });
  if (agent.role !== "SUPER_ADMIN") {
    org = findOrg(agent.orgId);
    if (!org || !org.active) return res.status(401).json({ message: "Your organization is inactive." });
    // Signing in puts the agent online (A4), unless they chose offline in this session's app.
    agent.presence = "online";
    agent.presenceAuto = false;
    agent.lastSeenAt = new Date().toISOString();
    save();
  }
  res.json({ userData: { ...publicAgent(agent), org: publicOrg(org), token: signToken(agent) } });
});

router.get("/outreach/user/loggedin/info", requireAuth, (req, res) => {
  if (req.apiClient) {
    const { id, name, scopes } = req.apiClient;
    return res.json({ id: null, apiClientId: id, name, role: "API_CLIENT", scopes, org: publicOrg(req.org) });
  }
  res.json({ ...publicAgent(req.agent), org: publicOrg(req.org) });
});

router.use("/outreach/agents", requireAuth, requireOrg);

router.get("/outreach/agents", (req, res) => {
  const tickets = db().tickets;
  const agents = orgAgents(req.org.id).map((a) => ({
    ...publicAgent(a),
    openTickets: tickets.filter((t) => t.assignedAgentId === a.id && t.outcome === "open").length,
    activeTickets: tickets.filter((t) => t.assignedAgentId === a.id && isActive(t)).length,
    teamIds: rbac.teamIdsOf(a.id),
  }));
  res.json({ agents, seats: rbac.seatUsage(req.org) });
});

// Agents are managed by admins and by roles with user:manage.
function requireUserManage(req, res, next) {
  if (rbac.can(req, "user:manage")) return next();
  return requireAdmin(req, res, next);
}

// roleId, seatType, capacity, skills, teamIds → values for the agent, or { error }.
function helpdeskFields(req, body, agent) {
  const v = {};
  if (body.roleId !== undefined) {
    if (body.roleId === null || body.roleId === "") v.roleId = null;
    else {
      const role = db().roles.find((r) => r.orgId === req.org.id && String(r.id) === String(body.roleId));
      if (!role) return { error: "Role not found." };
      if (!rbac.can(req, "role:manage") && !rbac.can(req, "*")) {
        const mine = rbac.permissionsOf(req);
        if (!mine.includes("*") && role.permissions.some((p) => p === "*" || !mine.includes(p))) return { error: "You can't give a role with more access than your own." };
      }
      v.roleId = role.id;
      // glacier's role follows: ADMIN exactly when the role has everything.
      v.role = role.permissions.includes("*") ? "ADMIN" : "AGENT";
    }
  }
  if (body.seatType !== undefined) {
    if (!["full", "light"].includes(body.seatType)) return { error: "Seat is full or light." };
    v.seatType = body.seatType;
  }
  if (body.capacity !== undefined) {
    const n = body.capacity === null || body.capacity === "" ? null : Number(body.capacity);
    if (n !== null && !(Number.isInteger(n) && n >= 1 && n <= 500)) return { error: "Capacity is 1–500 SRs, or empty for no limit." };
    v.capacity = n;
  }
  if (body.skills !== undefined) {
    if (!Array.isArray(body.skills)) return { error: "Skills must be a list." };
    v.skills = [...new Set(body.skills.map((s) => String(s).trim().toLowerCase()).filter(Boolean))].slice(0, 20);
  }
  if (body.teamIds !== undefined) {
    if (!Array.isArray(body.teamIds)) return { error: "Teams must be a list." };
    const wanted = body.teamIds.map(Number);
    if (wanted.some((id) => !db().teams.some((t) => t.orgId === req.org.id && t.id === id))) return { error: "Team not found." };
    v.teamIds = wanted;
  }
  return { values: v };
}

function applyTeams(orgId, agentId, teamIds) {
  db()
    .teams.filter((t) => t.orgId === orgId)
    .forEach((t) => {
      const has = (t.memberIds || []).includes(agentId);
      if (teamIds.includes(t.id) && !has) t.memberIds = [...(t.memberIds || []), agentId];
      if (!teamIds.includes(t.id) && has) t.memberIds = t.memberIds.filter((id) => id !== agentId);
    });
}

router.post("/outreach/agents", requireUserManage, (req, res) => {
  const { name, employeeId, password, role = "AGENT", email = null, mobile = null } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ message: "Name is required." });
  const empId = String(employeeId || "").trim();
  if (!empId) return res.status(400).json({ message: "An email or username to sign in with is required." });
  if (!password || String(password).length < 6) return res.status(400).json({ message: "Password needs at least 6 characters." });
  if (!ROLES.includes(role)) return res.status(400).json({ message: `Role must be one of ${ROLES.join(", ")}.` });
  // Unique across every org: the login page doesn't ask for one.
  const taken = db().agents.some((a) => a.employeeId.toLowerCase() === empId.toLowerCase());
  if (taken) return res.status(409).json({ message: `${empId} is already used by another account.` });
  const extra = helpdeskFields(req, req.body || {}, null);
  if (extra.error) return res.status(400).json({ message: extra.error });
  const seat = rbac.seatError(req.org, extra.values.seatType || "full");
  if (seat) return res.status(402).json({ message: seat });
  const { teamIds, ...fields } = extra.values;
  const agent = {
    id: nextId("agents"),
    orgId: req.org.id,
    name: String(name).trim(),
    employeeId: empId,
    // A login that's an email is also the agent's email.
    email: email || (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(empId) ? empId : null),
    mobile,
    role,
    status: 1,
    passwordHash: hashPassword(password),
    createdAt: now(),
    identityId: null,
    roleId: null,
    presence: "offline",
    capacity: null,
    skills: [],
    seatType: "full",
    lastSeenAt: null,
    ...fields,
  };
  db().agents.push(agent);
  if (teamIds) applyTeams(req.org.id, agent.id, teamIds);
  audit(req, "agent.created", agent.employeeId, { role: agent.role, roleId: agent.roleId, seatType: agent.seatType });
  save();
  res.status(201).json(publicAgent(agent));
});

router.patch("/outreach/agents/:id", requireUserManage, (req, res) => {
  const agent = findOrgAgent(req.org.id, req.params.id);
  if (!agent) return res.status(404).json({ message: "Agent not found." });
  const { name, role, status, password, email, mobile } = req.body || {};
  const self = agent.id === req.agent.id;
  if (name !== undefined) {
    if (!String(name).trim()) return res.status(400).json({ message: "Name can't be empty." });
    agent.name = String(name).trim();
  }
  if (role !== undefined) {
    if (!ROLES.includes(role)) return res.status(400).json({ message: `Role must be one of ${ROLES.join(", ")}.` });
    if (self && role !== "ADMIN") return res.status(400).json({ message: "You can't remove your own admin role." });
    if (role === "ADMIN" && !rbac.can(req, "*")) return res.status(403).json({ message: "Only admins can make admins." });
    if (role !== agent.role) agent.roleId = null;
    agent.role = role;
  }
  const extra = helpdeskFields(req, req.body || {}, agent);
  if (extra.error) return res.status(400).json({ message: extra.error });
  if (self && extra.values.role && extra.values.role !== "ADMIN" && agent.role === "ADMIN") return res.status(400).json({ message: "You can't remove your own admin role." });
  // More full seats in use, or reactivating: the plan must have room.
  const wantsSeat = extra.values.seatType || agent.seatType || "full";
  const reactivating = status !== undefined && Number(status) === 1 && agent.status !== 1;
  if (reactivating || (extra.values.seatType && extra.values.seatType !== agent.seatType && agent.status === 1)) {
    const seat = rbac.seatError(req.org, wantsSeat);
    if (seat) return res.status(402).json({ message: seat });
  }
  const { teamIds, ...fields } = extra.values;
  Object.assign(agent, fields);
  if (teamIds) applyTeams(req.org.id, agent.id, teamIds);
  if (status !== undefined) {
    if (![0, 1].includes(Number(status))) return res.status(400).json({ message: "Status must be 0 or 1." });
    if (self && Number(status) === 0) return res.status(400).json({ message: "You can't deactivate yourself." });
    const deactivating = Number(status) === 0 && agent.status === 1;
    agent.status = Number(status);
    // A3: a removed agent's SRs go back to their team.
    if (deactivating) {
      agent.presence = "offline";
      releaseAgentTickets(req.org, agent.id, `${agent.name} was removed`);
    }
  }
  if (agent.seatType === "light") releaseAgentTickets(req.org, agent.id, `${agent.name} has a light seat`);
  if (password !== undefined) {
    if (String(password).length < 6) return res.status(400).json({ message: "Password needs at least 6 characters." });
    agent.passwordHash = hashPassword(password);
  }
  if (email !== undefined) agent.email = email || null;
  if (mobile !== undefined) agent.mobile = mobile || null;
  audit(req, "agent.updated", agent.employeeId, { fields: Object.keys(req.body || {}).filter((k) => k !== "password") });
  save();
  res.json(publicAgent(agent));
});

module.exports = router;
