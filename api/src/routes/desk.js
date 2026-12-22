// Helpdesk settings and the agent's own things (not part of glacier's API),
// all under /api/desk and scoped to req.org:
//   teams, roles (+ permissions), business-hours, sla-policies, macros,
//   triggers, views, custom-fields   CRUD (GET list, POST, PATCH /:id, DELETE /:id)
//   GET   /desk/settings, PATCH /desk/settings    helpdesk settings of the org
//   GET   /desk/seats                              plan and usage (A3)
//   GET   /desk/notifications, POST /desk/notifications/read
//   PATCH /desk/presence { presence }              online | away | offline (A4)
//   GET   /desk/stream?token=                      live events (SSE)
//   GET   /desk/audit                              audit log (A6)
//   GET   /desk/events                             event log with the scraperAI link
const express = require("express");
const crypto = require("crypto");
const { db, save, nextId, now } = require("../db");
const { requireAuth, requireOrg } = require("../auth");
const { PRIORITIES, STATUSES, CHANNELS, orgRows, findOrgRow, findOrgAgent } = require("../model");
const rbac = require("../services/rbac");
const sla = require("../services/sla");
const automations = require("../services/automations");
const realtime = require("../services/realtime");
const events = require("../services/events");
const { audit } = require("../services/audit");

const router = express.Router();

// The stream authenticates by ?token= (EventSource can't send headers), so it comes before the guard.
router.get("/desk/stream", (req, res, next) => {
  if (req.query.token && !req.headers.authorization) req.headers.authorization = `Bearer ${req.query.token}`;
  if (req.query.orgId && !req.headers["x-org-id"]) req.headers["x-org-id"] = String(req.query.orgId);
  next();
});
router.use("/desk", requireAuth, requireOrg);

const { requirePerm, can } = rbac;
const str = (v, max = 200) => String(v == null ? "" : v).trim().slice(0, max);
const ids = (list) => (Array.isArray(list) ? [...new Set(list.map(Number).filter(Number.isInteger))] : []);

// A small CRUD for an org-owned collection. clean(body, existing, req) → { values } | { error }.
function crud(table, path, { perm, clean, visible = () => true, writable = () => true, serialize = (r) => r, sort, onDelete, extraOnCreate }) {
  router.get(`/desk/${path}`, (req, res) => {
    let rows = orgRows(table, req.org.id).filter((r) => visible(req, r));
    if (sort) rows = rows.sort(sort);
    res.json({ [path.replace(/-([a-z])/g, (m, c) => c.toUpperCase())]: rows.map((r) => serialize(r, req)) });
  });
  const guard = (req, res, row) => {
    const p = typeof perm === "function" ? perm(req, row) : perm;
    if (p && !can(req, p)) return res.status(403).json({ message: `Your role doesn't allow this (${p}).` });
    if (row && !writable(req, row)) return res.status(403).json({ message: "You can't change this one." });
    return null;
  };
  router.post(`/desk/${path}`, (req, res) => {
    if (guard(req, res, null)) return;
    const r = clean(req.body || {}, null, req);
    if (r.error) return res.status(400).json({ message: r.error });
    const row = { id: nextId(table), orgId: req.org.id, ...r.values, createdAt: now(), ...(extraOnCreate ? extraOnCreate(req) : {}) };
    db()[table].push(row);
    audit(req, `${path}.created`, row.id, { name: row.name || row.label || null });
    save();
    res.status(201).json(serialize(row, req));
  });
  router.patch(`/desk/${path}/:id`, (req, res) => {
    const row = findOrgRow(table, req.org.id, req.params.id);
    if (!row || !visible(req, row)) return res.status(404).json({ message: "Not found." });
    if (guard(req, res, row)) return;
    const r = clean(req.body || {}, row, req);
    if (r.error) return res.status(400).json({ message: r.error });
    Object.assign(row, r.values, { updatedAt: now() });
    audit(req, `${path}.updated`, row.id, { fields: Object.keys(r.values) });
    save();
    res.json(serialize(row, req));
  });
  router.delete(`/desk/${path}/:id`, (req, res) => {
    const row = findOrgRow(table, req.org.id, req.params.id);
    if (!row || !visible(req, row)) return res.status(404).json({ message: "Not found." });
    if (guard(req, res, row)) return;
    if (onDelete) {
      const error = onDelete(row, req);
      if (error) return res.status(400).json({ message: error });
    }
    db()[table] = db()[table].filter((x) => x !== row);
    audit(req, `${path}.deleted`, row.id, { name: row.name || row.label || null });
    save();
    res.json({ ok: true });
  });
}

// Only the keys that were sent (a PATCH), plus defaults and required ones on create.
function pick(body, existing, spec) {
  const values = {};
  for (const [key, fn] of Object.entries(spec)) {
    if (body[key] === undefined) {
      if (!existing && fn.requiredMessage) return { error: fn.requiredMessage };
      if (!existing && fn.default !== undefined) values[key] = typeof fn.default === "function" ? fn.default() : fn.default;
      continue;
    }
    const r = fn(body[key]);
    if (r && r.error) return { error: r.error };
    values[key] = r && Object.prototype.hasOwnProperty.call(r, "value") ? r.value : r;
  }
  return { values };
}

const required = (label, max = 120) =>
  Object.assign((v) => (str(v, max) ? { value: str(v, max) } : { error: `${label} is required.` }), { requiredMessage: `${label} is required.` });
const withDefault = (fn, d) => Object.assign(fn, { default: d });

// ---- Teams (R1, R2, R5) -------------------------------------------------------------

const ASSIGNMENT_MODES = ["manual", "round_robin", "least_loaded"];

function agentIdsIn(orgId, list, label) {
  const out = ids(list);
  const bad = out.find((id) => !findOrgAgent(orgId, id));
  return bad ? { error: `${label}: agent ${bad} isn't in this organization.` } : { value: out };
}

crud("teams", "teams", {
  perm: "team:manage",
  sort: (a, b) => a.name.localeCompare(b.name),
  clean: (body, existing, req) => {
    const orgId = req.org.id;
    return pick(body, existing, {
      name: required("Name"),
      memberIds: withDefault((v) => agentIdsIn(orgId, v, "Members"), []),
      leadIds: withDefault((v) => agentIdsIn(orgId, v, "Leads"), []),
      pipelineIds: withDefault((v) => {
        const list = ids(v);
        return list.every((id) => db().pipelines.some((p) => p.orgId === orgId && p.id === id)) ? { value: list } : { error: "Unknown funnel." };
      }, []),
      channels: withDefault((v) => (Array.isArray(v) && v.every((c) => CHANNELS.includes(c)) ? { value: v } : { error: `Channels: ${CHANNELS.join(", ")}.` }), []),
      assignmentMode: withDefault((v) => (ASSIGNMENT_MODES.includes(v) ? { value: v } : { error: `Assignment must be ${ASSIGNMENT_MODES.join(", ")}.` }), "manual"),
      businessHoursId: withDefault((v) => (!v ? { value: null } : findOrgRow("businessHours", orgId, v) ? { value: Number(v) } : { error: "Unknown business hours." }), null),
      reassignIdleMinutes: withDefault((v) => (!v ? { value: null } : Number(v) >= 1 ? { value: Math.round(Number(v)) } : { error: "Idle minutes must be 1 or more." }), null),
    });
  },
  serialize: (t) => ({
    ...t,
    members: (t.memberIds || []).map((id) => {
      const a = db().agents.find((x) => x.id === id);
      return a ? { id: a.id, name: a.name, presence: a.presence, seatType: a.seatType } : null;
    }).filter(Boolean),
  }),
  onDelete: (team) => {
    db().tickets.filter((t) => t.teamId === team.id).forEach((t) => (t.teamId = null));
    return null;
  },
  extraOnCreate: () => ({ lastAssignedAgentId: null }),
});

// ---- Roles (A2) ------------------------------------------------------------------------

router.get("/desk/permissions", (req, res) => res.json({ groups: rbac.PERMISSION_GROUPS, mine: rbac.permissionsOf(req) }));

crud("roles", "roles", {
  perm: "role:manage",
  sort: (a, b) => (a.system ? 0 : 1) - (b.system ? 0 : 1) || a.id - b.id,
  writable: (req, role) => role.system !== "admin",
  clean: (body, existing) =>
    pick(body, existing, {
      name: required("Name", 60),
      permissions: withDefault((v) => {
        if (!Array.isArray(v)) return { error: "Permissions must be a list." };
        const bad = v.find((p) => p !== "*" && !rbac.ALL_PERMISSIONS.includes(p));
        return bad ? { error: `Unknown permission ${bad}.` } : { value: [...new Set(v)] };
      }, []),
    }),
  serialize: (r) => ({ ...r, agents: db().agents.filter((a) => a.orgId === r.orgId && a.roleId === r.id).length }),
  onDelete: (role) => {
    if (role.system) return "Built-in roles can't be deleted.";
    if (db().agents.some((a) => a.roleId === role.id && a.status === 1)) return "Agents still have this role. Give them another one first.";
    return null;
  },
});

// ---- Business hours (S1) ----------------------------------------------------------------

crud("businessHours", "business-hours", {
  perm: "settings:manage",
  clean: (body, existing, req) =>
    pick(body, existing, {
      name: required("Name"),
      utcOffsetMinutes: withDefault((v) => (Number.isInteger(Number(v)) && Math.abs(Number(v)) <= 840 ? { value: Number(v) } : { error: "Timezone offset must be whole minutes." }), () => req.org.utcOffsetMinutes),
      schedule: withDefault((v) => {
        const e = sla.validSchedule(v);
        return e ? { error: e } : { value: v };
      }, () => JSON.parse(JSON.stringify(sla.DEFAULT_SCHEDULE))),
      holidays: withDefault((v) => (Array.isArray(v) && v.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) ? { value: [...new Set(v)].sort() } : { error: "Holidays must be YYYY-MM-DD dates." }), []),
    }),
  serialize: (b, req) => ({ ...b, default: req.org.businessHoursId === b.id }),
  onDelete: (b, req) => {
    if (req.org.businessHoursId === b.id) return "These are the organization's default hours. Pick other default hours first.";
    if (db().teams.some((t) => t.businessHoursId === b.id)) return "A team uses these hours.";
    return null;
  },
});

// ---- SLA policies (S2, S3, S6, S7) ---------------------------------------------------------

function cleanTargets(v) {
  if (!v || typeof v !== "object") return { error: "Targets are required." };
  const out = {};
  for (const p of PRIORITIES) {
    const t = v[p] || {};
    out[p] = {};
    for (const k of sla.TARGET_KEYS) {
      const n = t[k] === null || t[k] === "" || t[k] === undefined ? null : Number(t[k]);
      if (n !== null && !(n > 0)) return { error: "Targets are minutes above 0 (or empty)." };
      out[p][k] = n;
    }
  }
  return { value: out };
}

function cleanConditions(v) {
  const c = v || {};
  const list = (x) => (Array.isArray(x) ? x : []);
  if (list(c.priorities).some((p) => !PRIORITIES.includes(p))) return { error: "Unknown priority in conditions." };
  if (list(c.channels).some((p) => !CHANNELS.includes(p))) return { error: "Unknown channel in conditions." };
  return { value: { priorities: list(c.priorities), pipelineIds: ids(c.pipelineIds), channels: list(c.channels), teamIds: ids(c.teamIds), tags: list(c.tags).map((t) => String(t).toLowerCase()) } };
}

crud("slaPolicies", "sla-policies", {
  perm: "settings:manage",
  sort: (a, b) => (a.order || 0) - (b.order || 0) || a.id - b.id,
  clean: (body, existing, req) =>
    pick(body, existing, {
      name: required("Name"),
      order: withDefault((v) => ({ value: Number(v) || 0 }), () => orgRows("slaPolicies", req.org.id).length + 1),
      active: withDefault((v) => ({ value: !!v }), true),
      conditions: withDefault(cleanConditions, { priorities: [], pipelineIds: [], channels: [], teamIds: [], tags: [] }),
      targets: Object.assign((v) => cleanTargets(v), { requiredMessage: "Targets are required." }),
      businessHours: withDefault((v) => ({ value: !!v }), true),
      businessHoursId: withDefault((v) => (!v ? { value: null } : findOrgRow("businessHours", req.org.id, v) ? { value: Number(v) } : { error: "Unknown business hours." }), null),
      pauseStatuses: withDefault((v) => (Array.isArray(v) && v.every((s) => STATUSES.includes(s)) ? { value: v } : { error: "Unknown status." }), ["pending", "on_hold"]),
      botCountsAsFirstResponse: withDefault((v) => ({ value: v === null ? null : !!v }), null),
      escalation: withDefault((v) => ({ value: { raisePriority: !!(v && v.raisePriority), reassignToLead: !!(v && v.reassignToLead) } }), { raisePriority: false, reassignToLead: false }),
    }),
});
// A new or changed policy applies to the SRs still being worked.
router.post("/desk/sla-policies/reapply", requirePerm("settings:manage"), (req, res) => {
  const active = db().tickets.filter((t) => t.orgId === req.org.id && require("../model").isActive(t));
  active.forEach((t) => sla.applySla(t));
  save();
  res.json({ updated: active.length });
});

// ---- Macros (P1a, P1b) -------------------------------------------------------------------------

crud("macros", "macros", {
  // Personal macros are the agent's own; shared ones need settings:manage.
  perm: (req, row) => ((row ? !row.agentId : !(req.body || {}).personal) ? "settings:manage" : null),
  visible: (req, m) => !m.agentId || m.agentId === req.agent.id,
  sort: (a, b) => (b.usageCount || 0) - (a.usageCount || 0) || a.name.localeCompare(b.name),
  clean: (body, existing, req) => {
    const r = pick(body, existing, {
      name: required("Name", 80),
      body: withDefault((v) => ({ value: String(v || "").slice(0, 4000) }), ""),
      actions: withDefault((v) => {
        const e = automations.validActions(v);
        return e ? { error: e } : { value: v.map((a) => ({ type: a.type, value: a.value })) };
      }, []),
    });
    if (r.error) return r;
    if (!existing) {
      r.values.agentId = body.personal ? req.agent.id : null;
      r.values.usageCount = 0;
    }
    return r;
  },
  serialize: (m) => ({ ...m, shared: !m.agentId }),
});

// ---- Triggers and time rules (AU1, AU2) --------------------------------------------------------

crud("triggers", "triggers", {
  perm: "settings:manage",
  sort: (a, b) => a.event.localeCompare(b.event) || (a.order || 0) - (b.order || 0) || a.id - b.id,
  clean: (body, existing, req) => {
    const merged = { ...(existing || {}), ...body };
    const e = automations.validRule(merged);
    if (e) return { error: e };
    return pick(body, existing, {
      name: required("Name", 120),
      event: Object.assign((v) => ({ value: v }), { requiredMessage: "Event is required." }),
      conditions: withDefault((v) => ({ value: v.map((c) => ({ field: c.field, op: c.op, value: c.value })) }), []),
      actions: Object.assign((v) => ({ value: v.map((a) => ({ type: a.type, value: a.value, message: a.message })) }), { requiredMessage: "Actions are required." }),
      active: withDefault((v) => ({ value: !!v }), true),
      order: withDefault((v) => ({ value: Number(v) || 0 }), () => orgRows("triggers", req.org.id).length + 1),
      hours: withDefault((v) => ({ value: v ? Number(v) : null }), null),
      since: withDefault((v) => ({ value: v || null }), null),
    });
  },
});
router.get("/desk/automation-options", (req, res) =>
  res.json({ fields: automations.FIELDS, ops: automations.OPS, actions: automations.ACTIONS, since: automations.SINCE, statuses: STATUSES, priorities: PRIORITIES, channels: CHANNELS })
);

// ---- Saved views (I5) ---------------------------------------------------------------------------

crud("views", "views", {
  perm: (req, row) => ((row ? !row.agentId : (req.body || {}).shared) ? "settings:manage" : null),
  visible: (req, v) => !v.agentId || v.agentId === req.agent.id,
  sort: (a, b) => a.name.localeCompare(b.name),
  clean: (body, existing, req) => {
    const r = pick(body, existing, {
      name: required("Name", 60),
      filters: withDefault((v) => (v && typeof v === "object" ? { value: v } : { error: "Filters must be an object." }), {}),
      sort: withDefault((v) => ({ value: str(v, 30) || null }), null),
      columns: withDefault((v) => ({ value: Array.isArray(v) ? v.map((c) => str(c, 40)) : [] }), []),
    });
    if (!r.error && !existing) r.values.agentId = body.shared ? null : req.agent.id;
    return r;
  },
  serialize: (v) => ({ ...v, shared: !v.agentId }),
});

// ---- Custom fields (T5) --------------------------------------------------------------------------

const FIELD_TYPES = ["text", "number", "date", "dropdown", "checkbox"];

crud("customFields", "custom-fields", {
  perm: "settings:manage",
  sort: (a, b) => (a.sort || 0) - (b.sort || 0) || a.id - b.id,
  clean: (body, existing, req) => {
    const r = pick(body, existing, {
      label: required("Label", 80),
      type: withDefault((v) => (FIELD_TYPES.includes(v) ? { value: v } : { error: `Type must be ${FIELD_TYPES.join(", ")}.` }), "text"),
      options: withDefault((v) => ({ value: Array.isArray(v) ? [...new Set(v.map((o) => str(o, 80)).filter(Boolean))] : [] }), []),
      requiredOnSolve: withDefault((v) => ({ value: !!v }), false),
      active: withDefault((v) => ({ value: !!v }), true),
      sort: withDefault((v) => ({ value: Number(v) || 0 }), () => orgRows("customFields", req.org.id).length + 1),
    });
    if (r.error) return r;
    if (!existing) {
      const key = str(body.key || body.label, 40).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
      if (!key) return { error: "The field needs a key." };
      if (orgRows("customFields", req.org.id).some((f) => f.key === key)) return { error: `A field ${key} already exists.` };
      r.values.key = key;
    }
    const type = r.values.type || (existing && existing.type);
    const options = r.values.options || (existing && existing.options) || [];
    if (type === "dropdown" && !options.length) return { error: "A dropdown needs options." };
    return r;
  },
});

// ---- Org helpdesk settings ------------------------------------------------------------------------

function deskSettings(org, req) {
  const s = org.scraperai || {};
  return {
    reopenDays: org.reopenDays,
    botCountsAsFirstResponse: org.botCountsAsFirstResponse,
    businessHoursId: org.businessHoursId,
    awayAfterMinutes: org.awayAfterMinutes,
    slackWebhookUrl: org.slackWebhookUrl ? (can(req, "settings:manage") ? org.slackWebhookUrl : "••••") : null,
    notifyByEmail: org.notifyByEmail,
    retentionMonths: org.retentionMonths,
    customerNotifications: org.customerNotifications,
    csatEnabled: org.csatEnabled,
    ai: { ...org.ai, available: require("../services/ai").configured() },
    plan: org.plan,
    scraperai: {
      connected: !!(s.baseUrl && s.apiToken),
      baseUrl: s.baseUrl || "",
      clientId: s.clientId || "",
      eventsUrl: s.eventsUrl || "",
      handoffPipelineId: s.handoffPipelineId || null,
      apiTokenConfigured: !!s.apiToken,
      webhookSecretConfigured: !!s.webhookSecret,
      inboundUrl: `/api/integrations/scraperai/${org.slug}/events`,
      backlog: events.backlog(org.id),
    },
    webhooks: (org.webhooks || []).map((w) => ({ ...w, secret: w.secret ? "••••" : null })),
    inboundEmailUrl: `/api/integrations/email/${org.slug}/${inboundEmailKey(org)}`,
  };
}

function inboundEmailKey(org) {
  if (!org.inboundEmailKey) org.inboundEmailKey = crypto.randomBytes(12).toString("hex");
  return org.inboundEmailKey;
}

const httpsUrl = (v) => (!v ? null : /^https?:\/\/[^\s]+$/i.test(String(v).trim()) ? String(v).trim().replace(/\/+$/, "") : undefined);

router.get("/desk/settings", (req, res) => res.json(deskSettings(req.org, req)));

router.patch("/desk/settings", requirePerm("settings:manage"), (req, res) => {
  const b = req.body || {};
  const org = req.org;
  const changed = [];
  let newSecret = null;
  if (b.reopenDays !== undefined) {
    const n = Number(b.reopenDays);
    if (!(Number.isInteger(n) && n >= 0 && n <= 90)) return res.status(400).json({ message: "Reopen window is 0–90 days." });
    org.reopenDays = n;
    changed.push("reopenDays");
  }
  ["botCountsAsFirstResponse", "notifyByEmail", "csatEnabled"].forEach((k) => {
    if (b[k] !== undefined) (org[k] = !!b[k]), changed.push(k);
  });
  if (b.businessHoursId !== undefined) {
    if (b.businessHoursId && !findOrgRow("businessHours", org.id, b.businessHoursId)) return res.status(400).json({ message: "Unknown business hours." });
    org.businessHoursId = b.businessHoursId ? Number(b.businessHoursId) : null;
    changed.push("businessHoursId");
  }
  if (b.awayAfterMinutes !== undefined) {
    const n = Number(b.awayAfterMinutes);
    if (!(n >= 1 && n <= 240)) return res.status(400).json({ message: "Away after 1–240 minutes." });
    org.awayAfterMinutes = Math.round(n);
    changed.push("awayAfterMinutes");
  }
  if (b.slackWebhookUrl !== undefined && b.slackWebhookUrl !== "••••") {
    const url = httpsUrl(b.slackWebhookUrl);
    if (url === undefined) return res.status(400).json({ message: "The Slack webhook must be an https link." });
    org.slackWebhookUrl = url;
    changed.push("slackWebhookUrl");
  }
  if (b.retentionMonths !== undefined) {
    const n = b.retentionMonths === null || b.retentionMonths === "" ? null : Number(b.retentionMonths);
    if (n !== null && !(Number.isInteger(n) && n >= 1 && n <= 120)) return res.status(400).json({ message: "Retention is 1–120 months, or empty to keep everything." });
    org.retentionMonths = n;
    changed.push("retentionMonths");
  }
  if (b.customerNotifications) {
    const c = b.customerNotifications;
    org.customerNotifications = { created: !!c.created, solved: !!c.solved, reopened: !!c.reopened };
    changed.push("customerNotifications");
  }
  if (b.ai) {
    org.ai = { autoTag: !!b.ai.autoTag, autoSummary: b.ai.autoSummary !== false };
    changed.push("ai");
  }
  if (b.scraperai) {
    const s = { ...(org.scraperai || {}) };
    const x = b.scraperai;
    if (x.baseUrl !== undefined) {
      const url = httpsUrl(x.baseUrl);
      if (url === undefined) return res.status(400).json({ message: "scraperAI address must be an http(s) link." });
      s.baseUrl = url;
    }
    if (x.eventsUrl !== undefined) {
      const url = httpsUrl(x.eventsUrl);
      if (url === undefined) return res.status(400).json({ message: "The events address must be an http(s) link." });
      s.eventsUrl = url;
    }
    if (x.apiToken !== undefined && x.apiToken !== "••••") s.apiToken = str(x.apiToken, 2000) || null;
    if (x.clientId !== undefined) s.clientId = str(x.clientId, 64) || null;
    if (x.handoffPipelineId !== undefined) {
      if (x.handoffPipelineId && !db().pipelines.some((p) => p.orgId === org.id && p.id === Number(x.handoffPipelineId))) return res.status(400).json({ message: "Unknown funnel." });
      s.handoffPipelineId = x.handoffPipelineId ? Number(x.handoffPipelineId) : null;
    }
    if (x.rotateSecret || !s.webhookSecret) {
      s.webhookSecret = crypto.randomBytes(24).toString("base64url");
      newSecret = s.webhookSecret;
    }
    org.scraperai = s;
    changed.push("scraperai");
  }
  if (b.webhooks !== undefined) {
    if (!Array.isArray(b.webhooks)) return res.status(400).json({ message: "Webhooks must be a list." });
    const next = [];
    for (const w of b.webhooks) {
      const url = httpsUrl(w.url);
      if (!url) return res.status(400).json({ message: "Each webhook needs an http(s) address." });
      const prev = (org.webhooks || []).find((x) => x.id === w.id);
      next.push({
        id: w.id || `wh_${crypto.randomBytes(6).toString("hex")}`,
        url,
        secret: w.secret && w.secret !== "••••" ? str(w.secret, 200) : prev ? prev.secret : crypto.randomBytes(18).toString("base64url"),
        events: Array.isArray(w.events) ? w.events.filter((e) => events.OUT_EVENTS.includes(e)) : [],
        active: w.active !== false,
      });
    }
    org.webhooks = next;
    changed.push("webhooks");
  }
  audit(req, "settings.updated", org.slug, { fields: changed });
  save();
  const settings = deskSettings(org, req);
  // The secret is shown once, right after it's made.
  if (newSecret) settings.scraperai.webhookSecret = newSecret;
  res.json(settings);
});

// Super admins set the plan (billing).
router.patch("/desk/plan", (req, res) => {
  if (req.agent.role !== "SUPER_ADMIN") return res.status(403).json({ message: "Only super admins can change the plan." });
  const { seats, lightSeats } = req.body || {};
  const n = (v) => (v === null || v === "" ? null : Number(v));
  if ([n(seats), n(lightSeats)].some((v) => v !== null && !(Number.isInteger(v) && v >= 0))) return res.status(400).json({ message: "Seats are whole numbers (empty = unlimited)." });
  req.org.plan = { seats: n(seats), lightSeats: n(lightSeats) };
  audit(req, "plan.updated", req.org.slug, req.org.plan);
  save();
  res.json(rbac.seatUsage(req.org));
});

router.get("/desk/seats", (req, res) => res.json(rbac.seatUsage(req.org)));

// ---- Notifications ----------------------------------------------------------------------------------

router.get("/desk/notifications", (req, res) => {
  const mine = db()
    .notifications.filter((n) => n.orgId === req.org.id && n.agentId === req.agent.id)
    .sort((a, b) => b.id - a.id);
  res.json({ notifications: mine.slice(0, 50), unread: mine.filter((n) => !n.read).length });
});

// { ids?: [id] } (none = all)
router.post("/desk/notifications/read", (req, res) => {
  const only = Array.isArray((req.body || {}).ids) ? new Set(req.body.ids.map(Number)) : null;
  db()
    .notifications.filter((n) => n.orgId === req.org.id && n.agentId === req.agent.id && (!only || only.has(n.id)))
    .forEach((n) => (n.read = true));
  // Keep the latest 200 per agent.
  const mine = db().notifications.filter((n) => n.agentId === req.agent.id).sort((a, b) => b.id - a.id);
  if (mine.length > 200) {
    const drop = new Set(mine.slice(200).map((n) => n.id));
    db().notifications = db().notifications.filter((n) => !drop.has(n.id));
  }
  save();
  res.json({ ok: true });
});

// ---- Presence (A4) and the live stream --------------------------------------------------------------

const PRESENCE = ["online", "away", "offline"];

router.patch("/desk/presence", (req, res) => {
  if (req.apiClient || req.agent.orgId !== req.org.id) return res.status(400).json({ message: "Only agents have a presence." });
  const { presence } = req.body || {};
  if (!PRESENCE.includes(presence)) return res.status(400).json({ message: `Presence is ${PRESENCE.join(", ")}.` });
  req.agent.presence = presence;
  req.agent.presenceAuto = false;
  req.agent.presenceChangedAt = now();
  realtime.publish(req.org.id, "presence", { agentId: req.agent.id, presence });
  save();
  res.json({ presence });
});

router.get("/desk/stream", (req, res) => {
  if (req.apiClient) return res.status(400).json({ message: "The live stream is for agents." });
  realtime.connect(req, res, { orgId: req.org.id, agentId: req.agent.id });
});

// ---- Audit and events ----------------------------------------------------------------------------------

router.get("/desk/audit", requirePerm("audit:view"), (req, res) => {
  const rows = db()
    .auditLog.filter((a) => a.orgId === req.org.id)
    .sort((a, b) => b.id - a.id)
    .slice(0, Math.min(Number(req.query.limit) || 200, 1000))
    .map((a) => {
      const who = a.agentId ? db().agents.find((x) => x.id === a.agentId) : null;
      return { ...a, agent: who ? { id: who.id, name: who.name } : null };
    });
  res.json({ entries: rows });
});

router.get("/desk/events", requirePerm("settings:manage"), (req, res) => {
  const rows = db()
    .eventLog.filter((e) => e.orgId === req.org.id)
    .sort((a, b) => b.id - a.id)
    .slice(0, 200)
    .map(({ secret, ...e }) => e);
  res.json({ events: rows, backlog: events.backlog(req.org.id) });
});

// Retry the failed ones now.
router.post("/desk/events/retry", requirePerm("settings:manage"), (req, res) => {
  const failed = db().eventLog.filter((e) => e.orgId === req.org.id && e.direction === "out" && e.status === "failed");
  failed.forEach((e) => Object.assign(e, { status: "pending", attempts: 0, nextAttemptAt: now() }));
  save();
  res.json({ retrying: failed.length });
});

// ---- The signed-in agent's permissions, role, teams and presence ----------------------------------------------

router.get("/desk/me", (req, res) => {
  const role = rbac.roleOf(req.agent);
  res.json({
    permissions: rbac.permissionsOf(req),
    role: role ? { id: role.id, name: role.name, system: role.system || null } : null,
    teamIds: req.agent.id ? rbac.teamIdsOf(req.agent.id) : [],
    presence: req.agent.presence || null,
    seatType: req.agent.seatType || "full",
  });
});

module.exports = router;
