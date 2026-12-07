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
const { findOrg, publicOrg, orgAgents, findOrgAgent } = require("../model");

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
  }));
  res.json({ agents });
});

router.post("/outreach/agents", requireAdmin, (req, res) => {
  const { name, employeeId, password, role = "AGENT", email = null, mobile = null } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ message: "Name is required." });
  const empId = String(employeeId || "").trim();
  if (!empId) return res.status(400).json({ message: "An email or username to sign in with is required." });
  if (!password || String(password).length < 6) return res.status(400).json({ message: "Password needs at least 6 characters." });
  if (!ROLES.includes(role)) return res.status(400).json({ message: `Role must be one of ${ROLES.join(", ")}.` });
  // Unique across every org: the login page doesn't ask for one.
  const taken = db().agents.some((a) => a.employeeId.toLowerCase() === empId.toLowerCase());
  if (taken) return res.status(409).json({ message: `${empId} is already used by another account.` });
  const agent = {
    id: nextId("agents"),
    orgId: req.org.id,
    name: String(name).trim(),
    employeeId: empId,
    email,
    mobile,
    role,
    status: 1,
    passwordHash: hashPassword(password),
    createdAt: now(),
  };
  db().agents.push(agent);
  save();
  res.status(201).json(publicAgent(agent));
});

router.patch("/outreach/agents/:id", requireAdmin, (req, res) => {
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
    agent.role = role;
  }
  if (status !== undefined) {
    if (![0, 1].includes(Number(status))) return res.status(400).json({ message: "Status must be 0 or 1." });
    if (self && Number(status) === 0) return res.status(400).json({ message: "You can't deactivate yourself." });
    agent.status = Number(status);
  }
  if (password !== undefined) {
    if (String(password).length < 6) return res.status(400).json({ message: "Password needs at least 6 characters." });
    agent.passwordHash = hashPassword(password);
  }
  if (email !== undefined) agent.email = email || null;
  if (mobile !== undefined) agent.mobile = mobile || null;
  save();
  res.json(publicAgent(agent));
});

module.exports = router;
