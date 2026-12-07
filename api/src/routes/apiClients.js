// API clients: machine access to one org's SRs, with per-client permissions
// (scopes). Org admins (and super admins inside an org) manage them here.
//
//   GET    /api-clients              → { apiClients, scopes }
//   POST   /api-clients              { name, scopes } → { apiClient, key }  (key shown once)
//   PATCH  /api-clients/:id          { name?, scopes?, active? }
//   POST   /api-clients/:id/rotate   → { apiClient, key }  (the old key stops working)
//   DELETE /api-clients/:id
//
// API clients themselves can never reach these routes (see auth.js).
const express = require("express");
const { db, save, nextId, now } = require("../db");
const { SCOPES, SCOPE_KEYS, generateApiKey, publicApiClient, requireAuth, requireOrg, requireAdmin } = require("../auth");
const { findAgent } = require("../model");

const router = express.Router();
router.use("/api-clients", requireAuth, requireOrg, requireAdmin);

function orgApiClients(orgId) {
  return db().apiClients.filter((c) => c.orgId === orgId);
}

function findApiClient(orgId, id) {
  return orgApiClients(orgId).find((c) => String(c.id) === String(id)) || null;
}

function serialize(client) {
  const by = findAgent(client.createdById);
  return { ...publicApiClient(client), createdBy: by ? { id: by.id, name: by.name } : null };
}

// → { scopes } or { error }
function parseScopes(value) {
  if (!Array.isArray(value) || !value.length) return { error: "Pick at least one permission." };
  const unknown = value.filter((s) => !SCOPE_KEYS.includes(s));
  if (unknown.length) return { error: `Unknown permission: ${unknown.join(", ")}.` };
  return { scopes: SCOPE_KEYS.filter((s) => value.includes(s)) };
}

router.get("/api-clients", (req, res) => {
  const apiClients = orgApiClients(req.org.id)
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(serialize);
  res.json({ apiClients, scopes: SCOPES });
});

router.post("/api-clients", (req, res) => {
  const body = req.body || {};
  const name = String(body.name || "").trim();
  if (!name) return res.status(400).json({ message: "Name is required." });
  const parsed = parseScopes(body.scopes);
  if (parsed.error) return res.status(400).json({ message: parsed.error });
  const { key, keyHash, keyPrefix } = generateApiKey();
  const client = {
    id: nextId("apiClients"),
    orgId: req.org.id,
    name,
    keyHash,
    keyPrefix,
    scopes: parsed.scopes,
    active: true,
    lastUsedAt: null,
    createdById: req.agent.id,
    createdAt: now(),
  };
  db().apiClients.push(client);
  save();
  res.status(201).json({ apiClient: serialize(client), key });
});

router.patch("/api-clients/:id", (req, res) => {
  const client = findApiClient(req.org.id, req.params.id);
  if (!client) return res.status(404).json({ message: "API client not found." });
  const body = req.body || {};
  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (!name) return res.status(400).json({ message: "Name can't be empty." });
    client.name = name;
  }
  if (body.scopes !== undefined) {
    const parsed = parseScopes(body.scopes);
    if (parsed.error) return res.status(400).json({ message: parsed.error });
    client.scopes = parsed.scopes;
  }
  if (body.active !== undefined) client.active = !!body.active;
  save();
  res.json(serialize(client));
});

router.post("/api-clients/:id/rotate", (req, res) => {
  const client = findApiClient(req.org.id, req.params.id);
  if (!client) return res.status(404).json({ message: "API client not found." });
  const { key, keyHash, keyPrefix } = generateApiKey();
  Object.assign(client, { keyHash, keyPrefix, lastUsedAt: null });
  save();
  res.json({ apiClient: serialize(client), key });
});

// Activities keep the id; their apiClient ref just comes back null afterwards.
router.delete("/api-clients/:id", (req, res) => {
  const client = findApiClient(req.org.id, req.params.id);
  if (!client) return res.status(404).json({ message: "API client not found." });
  db().apiClients = db().apiClients.filter((c) => c !== client);
  save();
  res.json({ ok: true });
});

module.exports = router;
