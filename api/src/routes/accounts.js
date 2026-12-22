// Google sign-in, and one person's accounts in several organizations.
//   GET  /auth/config    no auth: { googleClientId } (null = Google sign-in is off)
//   POST /auth/google    { credential } → the login response, or { choose, selectionToken, accounts }
//   POST /auth/select    { selectionToken, agentId } → the login response
//   GET  /auth/accounts  the accounts this session can switch between
//   POST /auth/switch    { agentId } → the login response for that account
const express = require("express");
const { save } = require("../db");
const { requireAuth } = require("../auth");
const google = require("../services/google");
const accounts = require("../services/accounts");

const router = express.Router();

router.get("/auth/config", (req, res) => {
  res.json({ googleClientId: google.clientIds()[0] || null });
});

router.post("/auth/google", async (req, res) => {
  const { credential } = req.body || {};
  if (!google.isConfigured()) return res.status(503).json({ message: "Google sign-in isn't set up on this server." });
  if (typeof credential !== "string" || !credential || credential.length > 8192) return res.status(400).json({ message: "The Google sign-in token is missing." });
  let who;
  try {
    who = await google.verifyCredential(credential);
  } catch (err) {
    console.warn(`Google sign-in refused: ${err.message}`);
    return res.status(401).json({ message: "Google sign-in failed. Please try again." });
  }
  if (!who.sub || !who.email || !who.emailVerified) return res.status(401).json({ message: "Your Google email isn't verified." });
  const proof = { google: { sub: who.sub, email: who.email } };
  const list = accounts.provenAgents(proof);
  if (!list.length) {
    // Nobody signs up this way: an admin adds the email first.
    if (accounts.byGoogle(proof.google).length) return res.status(403).json({ message: "Your account or organization is inactive." });
    return res.status(404).json({ message: `No scraperDesk account uses ${who.email}. Ask your admin to add it.` });
  }
  if (list.length > 1) return res.json(accounts.chooseResponse(list, proof));
  const body = accounts.openSession(list[0], proof);
  save();
  res.json(body);
});

router.post("/auth/select", (req, res) => {
  const { selectionToken, agentId } = req.body || {};
  const proof = accounts.readSelection(selectionToken);
  if (!proof) return res.status(401).json({ message: "That took too long. Please sign in again." });
  const agent = accounts.provenAgents(proof).find((a) => a.id === Number(agentId));
  if (!agent) return res.status(403).json({ message: "That account isn't one you signed in to." });
  const body = accounts.openSession(agent, proof);
  save();
  res.json(body);
});

// The session's accounts: what its sign-in proved, and always the current one.
function sessionAccounts(req) {
  const list = accounts.provenAgents(req.proof || {});
  return list.some((a) => a.id === req.agent.id) ? list : [req.agent, ...list];
}

router.get("/auth/accounts", requireAuth, (req, res) => {
  const list = sessionAccounts(req)
    .map((a) => ({ ...accounts.describe(a), current: a.id === req.agent.id }))
    .sort((a, b) => a.orgName.localeCompare(b.orgName));
  res.json({ accounts: list });
});

router.post("/auth/switch", requireAuth, (req, res) => {
  const agent = sessionAccounts(req).find((a) => a.id === Number((req.body || {}).agentId));
  if (!agent) return res.status(403).json({ message: "That account isn't one you signed in to. Sign in again to reach it." });
  const body = accounts.openSession(agent, req.proof || {});
  save();
  res.json(body);
});

module.exports = router;
