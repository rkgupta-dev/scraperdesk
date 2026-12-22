// Service requests. Paths and bodies match glacier's /api/crm/tickets so the
// outreach frontend's crmApi calls work unchanged against this server; the
// helpdesk fields (status, team, tags, channel, requester email, custom
// fields, SLA…) are additive. Everything is scoped to req.org and to what the
// role may see (rbac.canSeeTicket); "today" is the org's day.
const express = require("express");
const { db, save, now } = require("../db");
const { requireAuth, requireOrg } = require("../auth");
const {
  PRIORITIES,
  STATUSES,
  DONE_STATUSES,
  CHANNELS,
  isActive,
  endOfToday,
  startOfDay,
  orgAgents,
  orgTickets,
  findPipeline,
  findOrgAgent,
  findTicket,
  serializeTicket,
  serializeActivity,
  actor,
  logActivity,
  touch,
} = require("../model");
const { can, canSeeTicket, requirePerm } = require("../services/rbac");
const sla = require("../services/sla");
const desk = require("../services/desk");
const events = require("../services/events");
const automations = require("../services/automations");
const { notify } = require("../services/notify");

const router = express.Router();
router.use("/crm", requireAuth, requireOrg);

const MAX_LIMIT = 200;

function normalizeMobile(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  return digits;
}

function normalizeEmail(value) {
  const e = String(value || "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

function cleanTags(list) {
  if (!Array.isArray(list)) return null;
  return [...new Set(list.map((t) => String(t).trim().toLowerCase()).filter(Boolean))].slice(0, 20);
}

function validFollowUp(value) {
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

// What this request may see of a ticket: the customer's contact is masked without customer:contact.
function out(req, ticket) {
  return serializeTicket(ticket, { mask: !can(req, "customer:contact") });
}

// The ticket by code, if it exists in the org and this role may see it (else 404 sent, null returned).
function loadTicket(req, res) {
  const ticket = findTicket(req.org.id, req.params.code);
  if (!ticket || !canSeeTicket(req, ticket)) {
    res.status(404).json({ message: `Ticket ${req.params.code} wasn't found.` });
    return null;
  }
  return ticket;
}

// "me" | agent id | null → { id } or { error }. Only agents of the org.
function resolveAssignee(value, req) {
  if (value === null || value === undefined || value === "") return { id: null };
  if (value === "me" && req.apiClient) return { error: "API clients can't be assigned SRs; pass an agent id." };
  if (value === "me" && req.agent.orgId !== req.org.id) return { error: "Super admins can't be assigned SRs." };
  const agent = findOrgAgent(req.org.id, value === "me" ? req.agent.id : value);
  if (!agent) return { error: "Agent not found." };
  if (agent.status !== 1) return { error: `${agent.name} is inactive.` };
  if (agent.seatType === "light") return { error: `${agent.name} has a light seat and can't own SRs.` };
  return { id: agent.id };
}

function validCustomFields(orgId, values) {
  if (values === null || typeof values !== "object" || Array.isArray(values)) return { error: "customFields must be an object." };
  const defs = db().customFields.filter((f) => f.orgId === orgId && f.active !== false);
  const clean = {};
  for (const [key, raw] of Object.entries(values)) {
    const f = defs.find((d) => d.key === key);
    if (!f) return { error: `Unknown field ${key}.` };
    if (raw === null || raw === "") {
      clean[key] = null;
      continue;
    }
    if (f.type === "number" && !Number.isFinite(Number(raw))) return { error: `${f.label} must be a number.` };
    if (f.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(String(raw))) return { error: `${f.label} must be a date (YYYY-MM-DD).` };
    if (f.type === "dropdown" && !(f.options || []).includes(raw)) return { error: `${f.label} must be one of ${(f.options || []).join(", ")}.` };
    clean[key] = f.type === "number" ? Number(raw) : f.type === "checkbox" ? raw === true || raw === "true" : String(raw).slice(0, 2000);
  }
  return { values: clean };
}

const PRIORITY_RANK = { urgent: 0, high: 1, normal: 2, low: 3 };
const SORTS = {
  recent: (a, b) => b.createdAt.localeCompare(a.createdAt),
  oldest: (a, b) => a.createdAt.localeCompare(b.createdAt),
  updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
  stageChanged: (a, b) => (b.stageChangedAt || "").localeCompare(a.stageChangedAt || ""),
  // Nulls last for the "what's due" orders.
  followUp: (a, b) => (a.nextFollowUpAt || "~").localeCompare(b.nextFollowUpAt || "~"),
  sla: (a, b) => nextDue(a).localeCompare(nextDue(b)),
  priority: (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.createdAt.localeCompare(b.createdAt),
};

// The soonest SLA due time ("~" = none), for sorting.
function nextDue(t) {
  const s = t.sla;
  const dues = s && !s.pausedAt ? [s.firstResponseDueAt, s.nextResponseDueAt, s.resolutionDueAt].filter(Boolean) : [];
  if (!dues.length && t.slaDueAt && isActive(t)) dues.push(t.slaDueAt);
  return dues.sort()[0] || "~";
}

const csv = (v) => String(v || "").split(",").map((s) => s.trim()).filter(Boolean);

// The list filters, shared with the CSV export and bulk "select all".
//   ?pipeline &stage &outcome=open|done|won|lost|closed|all &status=new,open,…|active|done
//   &assignee=me|unassigned|<id> &team=<id>|mine|none &priority=high,urgent &tag &channel
//   &sla=at_risk|breached|any &followUp=overdue|today &snoozed=include|only &solvedToday=1
//   &requester=<mobile or email> &q
function filterTickets(req) {
  const { pipeline, stage, assignee, followUp, q, team, priority, tag, channel, sla: slaFilter, snoozed, solvedToday, requester } = req.query;
  // With status set (the helpdesk lists), outcome defaults to all; without it, to open (glacier).
  const outcome = req.query.outcome || (req.query.status ? "all" : "open");
  let rows = orgTickets(req.org.id).filter((t) => canSeeTicket(req, t));

  if (pipeline) {
    const p = findPipeline(req.org.id, pipeline);
    rows = p ? rows.filter((t) => t.pipelineId === p.id) : [];
  }
  if (stage) rows = rows.filter((t) => String(t.stageId) === String(stage));
  if (outcome === "done") rows = rows.filter((t) => t.outcome !== "open");
  else if (outcome !== "all") rows = rows.filter((t) => t.outcome === outcome);
  if (req.query.status) {
    const s = String(req.query.status);
    if (s === "active") rows = rows.filter(isActive);
    else if (s === "done") rows = rows.filter((t) => DONE_STATUSES.includes(t.status));
    else rows = rows.filter((t) => csv(s).includes(t.status));
  }
  if (assignee === "me" && req.apiClient) return { error: "assignee=me needs an agent login; pass an agent id." };
  if (assignee === "me") rows = rows.filter((t) => t.assignedAgentId === req.agent.id);
  else if (assignee === "unassigned") rows = rows.filter((t) => !t.assignedAgentId);
  else if (assignee) rows = rows.filter((t) => String(t.assignedAgentId) === String(assignee));
  if (team === "none") rows = rows.filter((t) => !t.teamId);
  else if (team === "mine") {
    const mine = require("../services/rbac").teamIdsOf(req.agent.id);
    rows = rows.filter((t) => mine.includes(t.teamId));
  } else if (team) rows = rows.filter((t) => String(t.teamId) === String(team));
  if (priority) rows = rows.filter((t) => csv(priority).includes(t.priority));
  if (tag) rows = rows.filter((t) => csv(tag).every((x) => (t.tags || []).includes(x.toLowerCase())));
  if (channel) rows = rows.filter((t) => csv(channel).includes(t.channel));
  if (slaFilter) {
    rows = rows.filter((t) => {
      const st = sla.slaState(t);
      const state = st ? st.state : t.slaDueAt && isActive(t) && new Date(t.slaDueAt).getTime() < Date.now() ? "breached" : null;
      if (slaFilter === "any") return !!state;
      if (slaFilter === "at_risk") return isActive(t) && (state === "at_risk" || state === "breached");
      return isActive(t) && state === slaFilter;
    });
  }
  if (snoozed === "only") rows = rows.filter((t) => t.snoozedUntil);
  else if (snoozed !== "include" && req.query.status) rows = rows.filter((t) => !t.snoozedUntil);
  if (solvedToday) {
    const end = endOfToday(req.org);
    const start = end - 24 * 3600 * 1000 + 1;
    rows = rows.filter((t) => t.solvedAt && new Date(t.solvedAt).getTime() >= start && DONE_STATUSES.includes(t.status));
  }
  if (followUp) {
    const limit = followUp === "overdue" ? Date.now() : endOfToday(req.org);
    rows = rows.filter((t) => t.outcome === "open" && t.nextFollowUpAt && new Date(t.nextFollowUpAt).getTime() <= limit);
  }
  if (requester) {
    const mobile = normalizeMobile(requester);
    const mail = normalizeEmail(requester);
    rows = rows.filter((t) => (mobile.length === 10 && t.contactMobile === mobile) || (mail && t.contactEmail === mail));
  }
  if (q && String(q).trim()) {
    const needle = String(q).trim().toLowerCase();
    const mobile = normalizeMobile(needle);
    rows = rows.filter(
      (t) =>
        t.code.toLowerCase().includes(needle) ||
        t.title.toLowerCase().includes(needle) ||
        (t.contactName || "").toLowerCase().includes(needle) ||
        (t.contactEmail || "").includes(needle) ||
        (t.reference || "").toLowerCase().includes(needle) ||
        (t.tags || []).includes(needle) ||
        (mobile.length >= 4 && (t.contactMobile || "").includes(mobile))
    );
  }
  return { rows: rows.slice().sort(SORTS[req.query.sort] || SORTS.stageChanged) };
}

router.get("/crm/tickets", (req, res) => {
  const { rows, error } = filterTickets(req);
  if (error) return res.status(400).json({ message: error });
  const limit = Math.min(Number(req.query.limit) || 50, MAX_LIMIT);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  res.json({ tickets: rows.slice(offset, offset + limit).map((t) => out(req, t)), total: rows.length });
});

router.get("/crm/tickets/:code", (req, res, next) => {
  if (req.params.code === "export.csv") return next();
  const ticket = loadTicket(req, res);
  if (!ticket) return;
  const internal = !req.apiClient || req.query.internal !== "0";
  const activities = db()
    .activities.filter((a) => a.ticketId === ticket.id && (internal || a.visibility === "public"))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id)
    .map(serializeActivity);
  const children = db()
    .tickets.filter((t) => t.orgId === ticket.orgId && t.parentId === ticket.id)
    .map((t) => ({ code: t.code, title: t.title, status: t.status }));
  const parent = ticket.parentId ? db().tickets.find((t) => t.id === ticket.parentId) : null;
  res.json({ ...out(req, ticket), activities, children, parent: parent ? { code: parent.code, title: parent.title, status: parent.status } : null });
});

// { pipeline, title, contactMobile?, contactEmail?, contactName?, reference?, priority?, note?,
//   assignedAgentId?: "me"|id, channel?, teamId?, tags?, customFields?, conversationRef?, language?, parentCode? }
// A mobile or an email is required (bot hand-overs and phone SRs have a mobile, email SRs an address).
router.post("/crm/tickets", (req, res) => {
  const body = req.body || {};
  const pipeline = findPipeline(req.org.id, body.pipeline || body.pipelineId);
  if (!pipeline || !pipeline.active) return res.status(400).json({ message: "Pick an active funnel." });
  const title = String(body.title || "").trim();
  if (!title) return res.status(400).json({ message: "Title is required." });
  const mobile = body.contactMobile ? normalizeMobile(body.contactMobile) : "";
  const contactEmail = body.contactEmail ? normalizeEmail(body.contactEmail) : null;
  if (body.contactEmail && !contactEmail) return res.status(400).json({ message: "That email address doesn't look right." });
  if (mobile && !/^\d{10}$/.test(mobile)) return res.status(400).json({ message: "A 10-digit mobile number is required." });
  if (!mobile && !contactEmail) return res.status(400).json({ message: "A 10-digit mobile number is required." });
  const priority = body.priority || "normal";
  if (!PRIORITIES.includes(priority)) return res.status(400).json({ message: `Priority must be one of ${PRIORITIES.join(", ")}.` });
  const channel = body.channel || (req.apiClient ? "api" : "manual");
  if (!CHANNELS.includes(channel)) return res.status(400).json({ message: `Channel must be one of ${CHANNELS.join(", ")}.` });
  const assignee = resolveAssignee(body.assignedAgentId, req);
  if (assignee.error) return res.status(400).json({ message: assignee.error });
  if (!require("../model").entryStage(pipeline.id)) return res.status(400).json({ message: "This funnel has no open disposition to start in." });
  let teamId = null;
  if (body.teamId) {
    const team = db().teams.find((t) => t.orgId === req.org.id && String(t.id) === String(body.teamId));
    if (!team) return res.status(400).json({ message: "Team not found." });
    teamId = team.id;
  }
  let customFields = {};
  if (body.customFields) {
    const r = validCustomFields(req.org.id, body.customFields);
    if (r.error) return res.status(400).json({ message: r.error });
    customFields = r.values;
  }
  let conversationRef = null;
  if (body.conversationRef) {
    const c = body.conversationRef;
    if (!c.chatId) return res.status(400).json({ message: "conversationRef needs a chatId." });
    conversationRef = { chatId: String(c.chatId), conversationId: c.conversationId ? String(c.conversationId) : null, platform: c.platform || null };
  }
  let parentId = null;
  if (body.parentCode) {
    const parent = findTicket(req.org.id, body.parentCode);
    if (!parent) return res.status(400).json({ message: `Parent ${body.parentCode} wasn't found.` });
    parentId = parent.id;
  }

  // One active SR per mobile (or email when there's no mobile) per funnel.
  const existing = orgTickets(req.org.id).find(
    (t) => t.pipelineId === pipeline.id && isActive(t) && ((mobile && t.contactMobile === mobile) || (!mobile && contactEmail && t.contactEmail === contactEmail))
  );
  if (existing) {
    return res.status(409).json({ message: `${existing.code} is already open for this ${mobile ? "number" : "email"}.`, code: existing.code });
  }

  const by = actor(req);
  const ticket = desk.createTicket(
    req.org,
    pipeline,
    {
      title,
      priority,
      contactName: String(body.contactName || "").trim() || null,
      contactMobile: mobile || null,
      contactEmail,
      reference: String(body.reference || "").trim() || null,
      assignedAgentId: assignee.id,
      channel,
      teamId,
      tags: cleanTags(body.tags) || [],
      customFields,
      conversationRef,
      language: body.language || null,
      parentId,
      aiSummary: body.summary ? String(body.summary).slice(0, 4000) : null,
      lastCustomerMessageAt: conversationRef ? now() : null,
      note: body.note && String(body.note).trim() ? String(body.note).trim() : null,
    },
    by
  );
  if (assignee.id) logActivity(ticket, "assigned", { ...by, meta: { from: null, to: assignee.id } });
  save();
  if (req.org.ai && req.org.ai.autoTag) require("./ticketActions").autoClassify(req.org, ticket);
  res.status(201).json(out(req, ticket));
});

// Apply a disposition. { stageId, reason?, followUpAt?, followUpNote?, comment? }
router.patch("/crm/tickets/:code/stage", requirePerm("ticket:update"), (req, res) => {
  const ticket = loadTicket(req, res);
  if (!ticket) return;
  const body = req.body || {};
  const stage = db().stages.find((s) => String(s.id) === String(body.stageId));
  if (!stage || stage.pipelineId !== ticket.pipelineId) return res.status(400).json({ message: "Pick a disposition from this ticket's funnel." });
  if (stage.id === ticket.stageId) return res.status(400).json({ message: `It's already in ${stage.name}.` });
  const reason = String(body.reason || "").trim();
  if (stage.requiresReason && !reason) return res.status(400).json({ message: `${stage.name} needs a reason.` });
  const followUpAt = body.followUpAt ? validFollowUp(body.followUpAt) : null;
  if (body.followUpAt && !followUpAt) return res.status(400).json({ message: "Follow-up time is invalid." });
  if (stage.requiresFollowUp && !followUpAt) return res.status(400).json({ message: `${stage.name} needs a follow-up time.` });
  if (followUpAt && stage.outcome !== "open") return res.status(400).json({ message: "A closed ticket can't have a follow-up." });
  if (stage.outcome !== "open" && !DONE_STATUSES.includes(ticket.status)) {
    const missing = desk.missingOnSolve(ticket);
    if (missing.length) return res.status(400).json({ message: `Fill in ${missing.join(", ")} before closing it.`, missing });
  }

  const by = actor(req);
  const fromStageId = ticket.stageId;
  const wasOpen = ticket.outcome === "open";
  const reopening = !wasOpen && stage.outcome === "open";
  ticket.stageId = stage.id;
  ticket.outcome = stage.outcome;
  ticket.stageChangedAt = now();
  if (stage.outcome === "open") {
    ticket.closedAt = null;
    ticket.outcomeReason = null;
  } else {
    ticket.closedAt = now();
    ticket.outcomeReason = reason || null;
    ticket.nextFollowUpAt = null;
    ticket.followUpNote = null;
  }
  logActivity(ticket, reopening ? "reopened" : "stage_changed", { ...by, fromStageId, toStageId: stage.id, body: reason || null });
  if (followUpAt) {
    ticket.nextFollowUpAt = followUpAt;
    ticket.followUpNote = String(body.followUpNote || "").trim() || null;
    logActivity(ticket, "follow_up_set", { ...by, body: ticket.followUpNote, meta: { at: followUpAt } });
  }
  if (body.comment && String(body.comment).trim()) {
    logActivity(ticket, "comment", { ...by, body: String(body.comment).trim() });
  }
  // Working a ticket nobody owns takes it (super admins, light seats and API clients don't take tickets).
  if (!ticket.assignedAgentId && !req.apiClient && req.agent.orgId === ticket.orgId && req.agent.seatType !== "light") {
    ticket.assignedAgentId = req.agent.id;
    logActivity(ticket, "assigned", { ...by, meta: { from: null, to: req.agent.id } });
  }
  desk.syncStatusWithStage(req.org, ticket, by, { wasOpen });
  if (ticket.status === "new" && ticket.assignedAgentId) ticket.status = "open";
  touch(ticket);
  automations.runTriggers(req.org, ticket, "updated");
  save();
  res.json(out(req, ticket));
});

// { agentId: id | "me" | null }. Anyone who can update may take it; giving it to someone else needs ticket:assign.
router.patch("/crm/tickets/:code/assign", requirePerm("ticket:update"), (req, res) => {
  const ticket = loadTicket(req, res);
  if (!ticket) return;
  const assignee = resolveAssignee((req.body || {}).agentId, req);
  if (assignee.error) return res.status(400).json({ message: assignee.error });
  if (assignee.id === ticket.assignedAgentId) return res.json(out(req, ticket));
  if (assignee.id !== req.agent.id && !can(req, "ticket:assign")) return res.status(403).json({ message: "Your role can only assign SRs to yourself." });
  const by = actor(req);
  logActivity(ticket, "assigned", { ...by, meta: { from: ticket.assignedAgentId, to: assignee.id } });
  ticket.assignedAgentId = assignee.id;
  if (assignee.id && ticket.status === "new") ticket.status = "open";
  touch(ticket);
  events.queue(req.org, "ticket.assigned", { ticket: desk.eventTicket(ticket) });
  if (assignee.id && assignee.id !== req.agent.id) {
    notify(req.org, [assignee.id], { type: "assigned", title: `${ticket.code} was assigned to you`, body: ticket.title, ticketCode: ticket.code, slackToo: false });
  }
  automations.runTriggers(req.org, ticket, "updated");
  save();
  res.json(out(req, ticket));
});

// { title?, priority?, contactName?, contactEmail?, reference?, nextFollowUpAt?: iso|null, followUpNote?,
//   teamId?, tags?, customFields?, snoozedUntil?: iso|null, parentCode?: code|null, language?, conversationRef? }
router.patch("/crm/tickets/:code", requirePerm("ticket:update"), (req, res) => {
  const ticket = loadTicket(req, res);
  if (!ticket) return;
  const body = req.body || {};
  const by = actor(req);
  const changed = [];
  let reapplySla = false;
  if (body.title !== undefined) {
    const title = String(body.title).trim();
    if (!title) return res.status(400).json({ message: "Title can't be empty." });
    if (title !== ticket.title) (ticket.title = title), changed.push("title");
  }
  if (body.priority !== undefined) {
    if (!PRIORITIES.includes(body.priority)) return res.status(400).json({ message: `Priority must be one of ${PRIORITIES.join(", ")}.` });
    if (body.priority !== ticket.priority) {
      logActivity(ticket, "priority_changed", { ...by, meta: { from: ticket.priority, to: body.priority } });
      ticket.priority = body.priority;
      reapplySla = true;
    }
  }
  ["contactName", "reference", "language"].forEach((k) => {
    if (body[k] === undefined) return;
    const value = String(body[k] || "").trim() || null;
    if (value !== ticket[k]) (ticket[k] = value), changed.push(k);
  });
  if (body.contactEmail !== undefined) {
    const value = body.contactEmail ? normalizeEmail(body.contactEmail) : null;
    if (body.contactEmail && !value) return res.status(400).json({ message: "That email address doesn't look right." });
    if (value !== ticket.contactEmail) (ticket.contactEmail = value), changed.push("contactEmail");
  }
  if (body.teamId !== undefined) {
    const team = body.teamId ? db().teams.find((t) => t.orgId === req.org.id && String(t.id) === String(body.teamId)) : null;
    if (body.teamId && !team) return res.status(400).json({ message: "Team not found." });
    const id = team ? team.id : null;
    if (id !== ticket.teamId) (ticket.teamId = id), changed.push("team"), (reapplySla = true);
  }
  if (body.tags !== undefined) {
    const tags = cleanTags(body.tags);
    if (!tags) return res.status(400).json({ message: "Tags must be a list." });
    if (JSON.stringify(tags) !== JSON.stringify(ticket.tags || [])) (ticket.tags = tags), changed.push("tags"), (reapplySla = true);
  }
  if (body.customFields !== undefined) {
    const r = validCustomFields(req.org.id, body.customFields);
    if (r.error) return res.status(400).json({ message: r.error });
    ticket.customFields = { ...(ticket.customFields || {}), ...r.values };
    changed.push("customFields");
  }
  if (body.parentCode !== undefined) {
    const parent = body.parentCode ? findTicket(req.org.id, body.parentCode) : null;
    if (body.parentCode && !parent) return res.status(400).json({ message: `${body.parentCode} wasn't found.` });
    if (parent && (parent.id === ticket.id || parent.parentId === ticket.id)) return res.status(400).json({ message: "An SR can't be its own parent." });
    ticket.parentId = parent ? parent.id : null;
    changed.push("parent");
  }
  if (body.conversationRef !== undefined) {
    const c = body.conversationRef;
    if (c && !c.chatId) return res.status(400).json({ message: "conversationRef needs a chatId." });
    ticket.conversationRef = c ? { chatId: String(c.chatId), conversationId: c.conversationId ? String(c.conversationId) : null, platform: c.platform || null } : null;
    changed.push("conversation");
  }
  if (body.snoozedUntil !== undefined) {
    if (body.snoozedUntil) {
      const at = validFollowUp(body.snoozedUntil);
      if (!at || new Date(at).getTime() <= Date.now()) return res.status(400).json({ message: "Snooze until a time in the future." });
      if (!isActive(ticket)) return res.status(400).json({ message: "Only an open SR can be snoozed." });
      ticket.snoozedUntil = at;
      logActivity(ticket, "snoozed", { ...by, meta: { until: at } });
    } else if (ticket.snoozedUntil) {
      ticket.snoozedUntil = null;
      logActivity(ticket, "unsnoozed", { ...by });
    }
  }
  if (changed.length) logActivity(ticket, "updated", { ...by, meta: { fields: changed } });
  if (reapplySla) sla.applySla(ticket);

  if (body.nextFollowUpAt !== undefined || body.followUpNote !== undefined) {
    if (body.nextFollowUpAt) {
      if (ticket.outcome !== "open") return res.status(400).json({ message: "A closed ticket can't have a follow-up." });
      const at = validFollowUp(body.nextFollowUpAt);
      if (!at) return res.status(400).json({ message: "Follow-up time is invalid." });
      ticket.nextFollowUpAt = at;
    } else if (body.nextFollowUpAt === null) {
      ticket.nextFollowUpAt = null;
    }
    if (body.followUpNote !== undefined) ticket.followUpNote = String(body.followUpNote || "").trim() || null;
    if (!ticket.nextFollowUpAt) ticket.followUpNote = null;
    logActivity(ticket, ticket.nextFollowUpAt ? "follow_up_set" : "follow_up_done", {
      ...by,
      body: ticket.followUpNote,
      meta: { at: ticket.nextFollowUpAt },
    });
  }
  touch(ticket);
  automations.runTriggers(req.org, ticket, "updated");
  save();
  res.json(out(req, ticket));
});

// glacier's comment: an internal note. { body, mentions?: [agentId] }
router.post("/crm/tickets/:code/comments", (req, res) => {
  if (!req.apiClient && !can(req, "ticket:note")) return res.status(403).json({ message: "Your role doesn't allow this (ticket:note)." });
  const ticket = loadTicket(req, res);
  if (!ticket) return;
  const text = String((req.body || {}).body || "").trim();
  if (!text) return res.status(400).json({ message: "Comment can't be empty." });
  const mentions = mentionsIn(req, (req.body || {}).mentions);
  const activity = logActivity(ticket, "comment", { ...actor(req), body: text, meta: mentions.length ? { mentions } : null });
  notifyMentions(req, ticket, mentions, text);
  touch(ticket);
  save();
  res.status(201).json(serializeActivity(activity));
});

// Mentioned agents of the org (I3), excluding the author.
function mentionsIn(req, list) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map(Number))].filter((id) => id !== req.agent.id && findOrgAgent(req.org.id, id));
}

function notifyMentions(req, ticket, mentions, text) {
  if (!mentions.length) return;
  notify(req.org, mentions, { type: "mention", title: `${req.agent.name} mentioned you on ${ticket.code}`, body: text.slice(0, 300), ticketCode: ticket.code, slackToo: false });
}

// ?assignee=me|<id> → { overdue, dueToday, upcoming } (dueToday excludes overdue)
router.get("/crm/follow-ups/counts", (req, res) => {
  const { assignee = "me" } = req.query;
  const agentId = assignee === "me" ? req.agent.id : Number(assignee);
  const nowMs = Date.now();
  const endToday = endOfToday(req.org);
  const counts = { overdue: 0, dueToday: 0, upcoming: 0 };
  orgTickets(req.org.id)
    .filter((t) => t.outcome === "open" && t.assignedAgentId === agentId && t.nextFollowUpAt)
    .forEach((t) => {
      const at = new Date(t.nextFollowUpAt).getTime();
      if (at <= nowMs) counts.overdue++;
      else if (at <= endToday) counts.dueToday++;
      else counts.upcoming++;
    });
  res.json(counts);
});

// Overview numbers. ?from&to = YYYY-MM-DD (org days, inclusive) for created/closed.
router.get("/crm/analytics", (req, res) => {
  const from = req.query.from ? startOfDay(req.org, req.query.from) : 0;
  const to = req.query.to ? startOfDay(req.org, req.query.to) + 24 * 3600 * 1000 : Infinity;
  if (Number.isNaN(from) || Number.isNaN(to)) return res.status(400).json({ message: "from and to must be YYYY-MM-DD." });
  const inRange = (iso) => {
    const t = iso ? new Date(iso).getTime() : NaN;
    return t >= from && t < to;
  };
  const nowMs = Date.now();
  const all = orgTickets(req.org.id);
  const open = all.filter((t) => t.outcome === "open");
  const closed = all.filter((t) => t.outcome !== "open" && inRange(t.closedAt));

  const totals = {
    open: open.length,
    unassigned: open.filter((t) => !t.assignedAgentId).length,
    followUpsOverdue: open.filter((t) => t.nextFollowUpAt && new Date(t.nextFollowUpAt).getTime() <= nowMs).length,
    slaBreached: open.filter((t) => t.slaDueAt && new Date(t.slaDueAt).getTime() < nowMs).length,
    created: all.filter((t) => inRange(t.createdAt)).length,
    closed: closed.length,
    won: closed.filter((t) => t.outcome === "won").length,
    lost: closed.filter((t) => t.outcome === "lost").length,
    closedOther: closed.filter((t) => t.outcome === "closed").length,
  };

  const agents = orgAgents(req.org.id).map((a) => ({
    agentId: a.id,
    name: a.name,
    status: a.status,
    open: open.filter((t) => t.assignedAgentId === a.id).length,
    closed: closed.filter((t) => t.assignedAgentId === a.id).length,
    won: closed.filter((t) => t.assignedAgentId === a.id && t.outcome === "won").length,
  }));

  const dispositions = db()
    .stages.filter((s) => s.orgId === req.org.id)
    .map((s) => ({
      stageId: s.id,
      pipelineId: s.pipelineId,
      name: s.name,
      color: s.color,
      outcome: s.outcome,
      count: s.outcome === "open" ? open.filter((t) => t.stageId === s.id).length : closed.filter((t) => t.stageId === s.id).length,
    }));

  res.json({ from: req.query.from || null, to: req.query.to || null, totals, agents, dispositions });
});

module.exports = router;
module.exports.helpers = { loadTicket, out, filterTickets, normalizeMobile, normalizeEmail, cleanTags, mentionsIn, notifyMentions, STATUSES };
