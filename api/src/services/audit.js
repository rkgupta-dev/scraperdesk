// Audit log of admin changes (PRD A6): roles, SLA rules, seats, settings,
// deletions. One row per change; read at GET /api/desk/audit.
const { db, nextId, now } = require("../db");

function audit(req, action, target, detail = null) {
  db().auditLog.push({
    id: nextId("auditLog"),
    orgId: req.org ? req.org.id : null,
    agentId: req.agent ? req.agent.id : null,
    apiClientId: req.apiClient ? req.apiClient.id : null,
    action,
    target: target == null ? null : String(target),
    detail,
    createdAt: now(),
  });
}

module.exports = { audit };
