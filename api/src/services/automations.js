// Triggers and time rules (PRD AU1, AU2), and the actions they share with
// macros (P1a).
//
// A trigger: { event: "created" | "updated" | "time", conditions: [{ field, op, value }],
// actions: [{ type, value }], active, order }. All conditions must hold.
// Time rules also have { hours, since } and fire once per value of `since`
// (e.g. once each time the SR enters "pending"). Triggers don't fire other
// triggers: actions they run are applied quietly.
const { db } = require("../db");
const { PRIORITIES, STATUSES, logActivity, touch } = require("../model");
const sla = require("./sla");
const routing = require("./routing");
const { notify } = require("./notify");

const FIELDS = ["status", "priority", "channel", "pipelineId", "teamId", "stageId", "tags", "title", "assigned", "language"];
const OPS = ["is", "is_not", "contains", "includes", "not_includes"];
const ACTIONS = ["assign", "team", "priority", "status", "tag_add", "tag_remove", "notify", "reply"];
const SINCE = ["statusChangedAt", "createdAt", "lastAgentReplyAt", "lastCustomerMessageAt", "updatedAt"];
const SYSTEM = { agentId: null, apiClientId: null };

function holds(cond, t) {
  const v = cond.field === "assigned" ? !!t.assignedAgentId : t[cond.field];
  const want = cond.value;
  switch (cond.op) {
    case "is":
      return cond.field === "assigned" ? v === (want === true || want === "true") : String(v) === String(want);
    case "is_not":
      return String(v) !== String(want);
    case "contains":
      return String(v || "").toLowerCase().includes(String(want || "").toLowerCase());
    case "includes":
      return (v || []).map(String).includes(String(want));
    case "not_includes":
      return !(v || []).map(String).includes(String(want));
    default:
      return false;
  }
}

function validRule(body) {
  if (!String(body.name || "").trim()) return "Name is required.";
  if (!["created", "updated", "time"].includes(body.event)) return "Event must be created, updated or time.";
  for (const c of body.conditions || []) {
    if (!FIELDS.includes(c.field)) return `Unknown condition field ${c.field}.`;
    if (!OPS.includes(c.op)) return `Unknown condition ${c.op}.`;
  }
  const err = validActions(body.actions);
  if (err) return err;
  if (body.event === "time") {
    if (!(Number(body.hours) > 0)) return "A time rule needs hours.";
    if (!SINCE.includes(body.since)) return `since must be one of ${SINCE.join(", ")}.`;
  }
  return null;
}

function validActions(actions) {
  if (!Array.isArray(actions)) return "Actions must be a list.";
  for (const a of actions) {
    if (!ACTIONS.includes(a.type)) return `Unknown action ${a.type}.`;
    if (a.type === "priority" && !PRIORITIES.includes(a.value)) return "Priority action needs low, normal, high or urgent.";
    if (a.type === "status" && !STATUSES.includes(a.value)) return `Status action needs one of ${STATUSES.join(", ")}.`;
  }
  return null;
}

// Runs actions on a ticket. `by` is who's acting. Returns what changed (for
// the caller's response). Replies are sent through replies.js, which is async;
// it's fired and logged on its own.
function applyActions(org, ticket, actions, by = SYSTEM, { source = "automation" } = {}) {
  const desk = require("./desk");
  const changed = [];
  let reapplySla = false;
  for (const a of actions || []) {
    if (a.type === "priority" && ticket.priority !== a.value) {
      logActivity(ticket, "priority_changed", { ...by, meta: { from: ticket.priority, to: a.value, source } });
      ticket.priority = a.value;
      reapplySla = true;
      changed.push("priority");
    } else if (a.type === "status") {
      if (desk.setStatus(org, ticket, a.value, by)) changed.push("status");
    } else if (a.type === "tag_add" && a.value && !(ticket.tags || []).includes(a.value)) {
      ticket.tags = [...(ticket.tags || []), String(a.value)];
      reapplySla = true;
      changed.push("tags");
    } else if (a.type === "tag_remove" && (ticket.tags || []).includes(a.value)) {
      ticket.tags = ticket.tags.filter((x) => x !== a.value);
      reapplySla = true;
      changed.push("tags");
    } else if (a.type === "team") {
      const team = db().teams.find((t) => t.orgId === org.id && String(t.id) === String(a.value));
      if (team && ticket.teamId !== team.id) {
        ticket.teamId = team.id;
        reapplySla = true;
        changed.push("team");
      }
    } else if (a.type === "assign") {
      let to = null;
      if (a.value === "auto") {
        const prev = ticket.assignedAgentId;
        ticket.assignedAgentId = null;
        const picked = routing.route(ticket);
        to = picked ? picked.id : null;
        if (!picked) ticket.assignedAgentId = prev;
      } else {
        const agent = db().agents.find((x) => x.orgId === org.id && String(x.id) === String(a.value) && x.status === 1);
        to = agent ? agent.id : null;
      }
      if (to && to !== ticket.assignedAgentId) {
        logActivity(ticket, "assigned", { ...by, meta: { from: ticket.assignedAgentId, to, source } });
        ticket.assignedAgentId = to;
        if (ticket.status === "new") ticket.status = "open";
        changed.push("assignee");
      } else if (to && a.value === "auto") {
        logActivity(ticket, "assigned", { ...by, meta: { from: null, to, source } });
        changed.push("assignee");
      }
    } else if (a.type === "notify") {
      const team = ticket.teamId ? db().teams.find((t) => t.id === ticket.teamId) : null;
      const who =
        a.value === "assignee" ? [ticket.assignedAgentId] : a.value === "team_leads" ? routing.teamLeads(team).map((x) => x.id) : [Number(a.value)];
      notify(org, who, { type: "automation", title: `${ticket.code}: ${a.message || "needs attention"}`, body: ticket.title, ticketCode: ticket.code });
    } else if (a.type === "reply" && a.value) {
      require("./replies")
        .send(org, ticket, { text: renderPlaceholders(a.value, org, ticket, null), by, source })
        .catch((err) => console.error(`Automation reply on ${ticket.code} failed: ${err.message}`));
      changed.push("reply");
    }
  }
  if (reapplySla) sla.applySla(ticket);
  if (changed.length) touch(ticket);
  return changed;
}

// {{customer.name}} {{ticket.code}} {{ticket.title}} {{agent.name}} {{org.name}}
function renderPlaceholders(text, org, ticket, agent) {
  const values = {
    "customer.name": ticket.contactName || "there",
    "customer.mobile": ticket.contactMobile || "",
    "ticket.code": ticket.code,
    "ticket.title": ticket.title,
    "ticket.status": ticket.status,
    "agent.name": agent ? agent.name : "our team",
    "org.name": org.name,
  };
  return String(text || "").replace(/\{\{\s*([a-z.]+)\s*\}\}/gi, (m, key) => (key in values ? values[key] : m));
}

function orgRules(orgId, event) {
  return db()
    .triggers.filter((r) => r.orgId === orgId && r.active !== false && r.event === event)
    .sort((a, b) => (a.order || 0) - (b.order || 0) || a.id - b.id);
}

let running = false;

// AU1: event triggers. Re-entrant calls (an action changing the SR) are skipped.
function runTriggers(org, ticket, event) {
  if (running) return [];
  running = true;
  const fired = [];
  try {
    for (const rule of orgRules(org.id, event)) {
      if (!(rule.conditions || []).every((c) => holds(c, ticket))) continue;
      applyActions(org, ticket, rule.actions, SYSTEM, { source: `trigger:${rule.id}` });
      logActivity(ticket, "automation", { ...SYSTEM, body: rule.name, meta: { triggerId: rule.id } });
      fired.push(rule.id);
    }
  } finally {
    running = false;
  }
  return fired;
}

// AU2: time rules, from the sweeper. Returns how many fired.
function runTimeRules(org) {
  let count = 0;
  const rules = orgRules(org.id, "time");
  if (!rules.length) return 0;
  const tickets = db().tickets.filter((t) => t.orgId === org.id && t.status !== "closed");
  for (const rule of rules) {
    const cutoff = Date.now() - rule.hours * 3600 * 1000;
    for (const t of tickets) {
      const since = t[rule.since];
      if (!since || new Date(since).getTime() > cutoff) continue;
      t.automationsFired = t.automationsFired || {};
      if (t.automationsFired[rule.id] === since) continue;
      if (!(rule.conditions || []).every((c) => holds(c, t))) continue;
      t.automationsFired[rule.id] = since;
      running = true;
      try {
        applyActions(org, t, rule.actions, SYSTEM, { source: `rule:${rule.id}` });
      } finally {
        running = false;
      }
      logActivity(t, "automation", { ...SYSTEM, body: rule.name, meta: { triggerId: rule.id } });
      count++;
    }
  }
  return count;
}

module.exports = { FIELDS, OPS, ACTIONS, SINCE, validRule, validActions, applyActions, renderPlaceholders, runTriggers, runTimeRules };
