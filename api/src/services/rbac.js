// Roles and permissions (PRD A2, A3, A5), enforced on the API.
//
// Permissions use scraperAI's "area:verb" strings. "*" is everything. Every
// org gets three built-in roles (Admin, Team lead, Agent) plus Light (A5);
// admins add custom ones. An agent's `roleId` picks the role; without one the
// glacier role decides (ADMIN = Admin, AGENT = Agent). `agent.role` stays
// ADMIN/AGENT for glacier compatibility: it's ADMIN exactly when the role has "*".
//
// Super admins have every permission. API clients are limited by their scopes
// (auth.js) and otherwise act with the Agent role's ticket permissions.
const { db, nextId, now } = require("../db");

const PERMISSION_GROUPS = [
  {
    key: "tickets",
    label: "SRs",
    permissions: [
      { key: "ticket:read_all", label: "View every SR (without it: own, own teams' and unassigned)" },
      { key: "ticket:reply", label: "Reply to customers" },
      { key: "ticket:note", label: "Add internal notes" },
      { key: "ticket:update", label: "Change status, priority, dispositions, tags and fields" },
      { key: "ticket:assign", label: "Assign SRs to others" },
      { key: "ticket:merge", label: "Merge and split SRs" },
      { key: "ticket:bulk", label: "Bulk actions on the list" },
      { key: "ticket:delete", label: "Delete SRs and customer data" },
      { key: "customer:contact", label: "See customers' phone and email" },
    ],
  },
  {
    key: "reports",
    label: "Reports",
    permissions: [
      { key: "report:view", label: "View reports" },
      { key: "report:export", label: "Export reports and the SR list (CSV)" },
    ],
  },
  {
    key: "settings",
    label: "Settings",
    permissions: [
      { key: "settings:manage", label: "Funnels, SLAs, business hours, shared macros and views, automations, fields" },
      { key: "team:manage", label: "Create and edit teams" },
      { key: "user:manage", label: "Add, edit and remove agents (seats)" },
      { key: "role:manage", label: "Create and edit roles" },
      { key: "audit:view", label: "View the audit log" },
    ],
  },
];
const ALL_PERMISSIONS = PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => p.key));

const BUILT_IN_ROLES = [
  { system: "admin", name: "Admin", permissions: ["*"] },
  {
    system: "lead",
    name: "Team lead",
    permissions: [
      "ticket:read_all",
      "ticket:reply",
      "ticket:note",
      "ticket:update",
      "ticket:assign",
      "ticket:merge",
      "ticket:bulk",
      "customer:contact",
      "report:view",
      "report:export",
      "team:manage",
    ],
  },
  { system: "agent", name: "Agent", permissions: ["ticket:read_all", "ticket:reply", "ticket:note", "ticket:update", "ticket:assign", "customer:contact", "report:view"] },
  { system: "light", name: "Light", permissions: ["ticket:read_all", "ticket:note"] },
];

// Built-in roles for an org that has none yet. Returns true when it added any.
function ensureRoles(orgId) {
  const roles = db().roles;
  let added = false;
  BUILT_IN_ROLES.forEach((r) => {
    if (roles.some((x) => x.orgId === orgId && x.system === r.system)) return;
    roles.push({ id: nextId("roles"), orgId, name: r.name, permissions: r.permissions.slice(), system: r.system, createdAt: now() });
    added = true;
  });
  return added;
}

function systemRole(orgId, system) {
  return db().roles.find((r) => r.orgId === orgId && r.system === system) || null;
}

function roleOf(agent) {
  if (!agent || agent.orgId == null) return null;
  const byId = agent.roleId ? db().roles.find((r) => r.id === agent.roleId && r.orgId === agent.orgId) : null;
  if (byId) return byId;
  if (agent.seatType === "light") return systemRole(agent.orgId, "light");
  return systemRole(agent.orgId, agent.role === "ADMIN" ? "admin" : "agent");
}

function permissionsOf(req) {
  const agent = req.agent;
  if (!agent) return [];
  if (agent.role === "SUPER_ADMIN") return ["*"];
  if (req.apiClient) {
    const r = systemRole(req.org.id, "agent");
    return r ? r.permissions : [];
  }
  const role = roleOf(agent);
  let perms = role ? role.permissions : [];
  // A light seat can never reply, whatever its role says (A5).
  if (agent.seatType === "light") perms = perms.includes("*") ? ["ticket:read_all", "ticket:note"] : perms.filter((p) => p !== "ticket:reply");
  return perms;
}

function can(req, permission) {
  const perms = permissionsOf(req);
  return perms.includes("*") || perms.includes(permission);
}

function requirePerm(...permissions) {
  return (req, res, next) => {
    const missing = permissions.find((p) => !can(req, p));
    if (missing) return res.status(403).json({ message: `Your role doesn't allow this (${missing}).` });
    next();
  };
}

function teamIdsOf(agentId) {
  return db()
    .teams.filter((t) => (t.memberIds || []).includes(agentId) || (t.leadIds || []).includes(agentId))
    .map((t) => t.id);
}

// Can this request see the ticket? Without ticket:read_all: own, own teams', and nobody's.
function canSeeTicket(req, ticket) {
  if (can(req, "ticket:read_all")) return true;
  const me = req.agent.id;
  if (ticket.assignedAgentId === me) return true;
  if (ticket.teamId) return teamIdsOf(me).includes(ticket.teamId);
  return !ticket.assignedAgentId;
}

// ---- Seats (A3) ------------------------------------------------------------------

function seatUsage(org) {
  const agents = db().agents.filter((a) => a.orgId === org.id && a.status === 1);
  const plan = org.plan || {};
  return {
    seats: plan.seats == null ? null : plan.seats,
    lightSeats: plan.lightSeats == null ? null : plan.lightSeats,
    usedSeats: agents.filter((a) => a.seatType !== "light").length,
    usedLightSeats: agents.filter((a) => a.seatType === "light").length,
  };
}

// Null when one more active agent of `seatType` fits the plan, else the message.
function seatError(org, seatType) {
  const u = seatUsage(org);
  if (seatType === "light") {
    if (u.lightSeats != null && u.usedLightSeats >= u.lightSeats) return `Your plan has ${u.lightSeats} light seats and they're all in use.`;
  } else if (u.seats != null && u.usedSeats >= u.seats) {
    return `Your plan has ${u.seats} seats and they're all in use. Remove an agent or ask us for more seats.`;
  }
  return null;
}

module.exports = {
  PERMISSION_GROUPS,
  ALL_PERMISSIONS,
  BUILT_IN_ROLES,
  ensureRoles,
  systemRole,
  roleOf,
  permissionsOf,
  can,
  requirePerm,
  teamIdsOf,
  canSeeTicket,
  seatUsage,
  seatError,
};
