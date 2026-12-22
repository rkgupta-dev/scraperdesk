// One person in several organizations. Each org has its own agent row (role,
// seat, status, and password if it has one); the rows a person can open are
// the ones their sign-in PROVED are theirs:
//   - a password proves the rows with that login whose password it is;
//   - Google proves every row with that verified email (or already linked to
//     that Google account), including ones added after signing in.
// The proof travels in the session token (`alts` or `google`), and switching
// is limited to it. Never offer a row only because the email looks the same:
// any org's admin can add any email with a password they know.
const jwt = require("jsonwebtoken");
const { db } = require("../db");
const { SECRET, signToken, publicAgent } = require("../auth");
const { findOrg, publicOrg } = require("../model");

const SELECT_AUDIENCE = "scraperdesk-select";
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || ""));
const norm = (s) => String(s || "").trim().toLowerCase();

// The email that Google must prove for this agent: the login when it's an
// email, else the contact email.
function signInEmail(agent) {
  return isEmail(agent.employeeId) ? norm(agent.employeeId) : norm(agent.email);
}

// An email can be used once in each org; a username only once anywhere,
// because nothing proves two orgs' "priya" are the same person.
function loginTaken(login, orgId) {
  const wanted = norm(login);
  return db().agents.some((a) => norm(a.employeeId) === wanted && (a.orgId === orgId || !isEmail(wanted)));
}

function usable(agent) {
  if (!agent || agent.status !== 1) return false;
  if (agent.role === "SUPER_ADMIN") return true;
  const org = findOrg(agent.orgId);
  return !!org && org.active;
}

function matchesGoogle(agent, google) {
  // Linked to another Google account: a reissued address never takes it over.
  if (agent.googleSub) return agent.googleSub === google.sub;
  return !!google.email && signInEmail(agent) === google.email;
}

const byGoogle = (google) => db().agents.filter((a) => matchesGoogle(a, google));

// The accounts a proof opens now. proof: { alts: [agentId] } or { google: { sub, email } }
function provenAgents(proof) {
  const list = proof.google ? byGoogle(proof.google) : db().agents.filter((a) => (proof.alts || []).includes(a.id));
  return list.filter(usable);
}

function describe(agent) {
  const org = findOrg(agent.orgId);
  return {
    agentId: agent.id,
    orgId: agent.orgId,
    orgName: org ? org.name : "All organizations",
    logoUrl: org ? org.logoUrl : null,
    iconUrl: (org && org.iconUrl) || null,
    logoShape: org ? org.logoShape : "rounded",
    brandColor: org ? org.brandColor : null,
    role: agent.role,
    name: agent.name,
  };
}

// Signs `agent` in (the caller saves) → the login response.
function openSession(agent, proof = {}, requestedOrg = null) {
  const at = new Date().toISOString();
  if (proof.google && !agent.googleSub) agent.googleSub = proof.google.sub;
  if (agent.role !== "SUPER_ADMIN") {
    // Signing in puts the agent online (A4).
    agent.presence = "online";
    agent.presenceAuto = false;
    agent.lastSeenAt = at;
  }
  const org = agent.role === "SUPER_ADMIN" ? requestedOrg : findOrg(agent.orgId);
  return { userData: { ...publicAgent(agent), org: publicOrg(org), token: signToken(agent, proof) } };
}

// Several accounts: the page shows them, then calls /auth/select with this
// 5-minute token. It has no agent id, so it is never a session.
function chooseResponse(agents, proof) {
  const selectionToken = jwt.sign({ proof }, SECRET, { audience: SELECT_AUDIENCE, expiresIn: "5m" });
  return { choose: true, selectionToken, accounts: agents.map(describe).sort((a, b) => a.orgName.localeCompare(b.orgName)) };
}

// → the proof, or null when expired or not a selection token
function readSelection(token) {
  try {
    return jwt.verify(String(token || ""), SECRET, { audience: SELECT_AUDIENCE, algorithms: ["HS256"] }).proof || null;
  } catch (e) {
    return null;
  }
}

module.exports = { isEmail, signInEmail, loginTaken, usable, byGoogle, provenAgents, describe, openSession, chooseResponse, readSelection };
