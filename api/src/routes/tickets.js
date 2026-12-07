// Service requests. Paths and bodies match glacier's /api/crm/tickets so the
// outreach frontend's crmApi calls work unchanged against this server.
// Everything is scoped to req.org; "today" is the org's day.
const express = require("express");
const { db, save, nextId, now } = require("../db");
const { requireAuth, requireOrg } = require("../auth");
const {
  PRIORITIES,
  nextTicketCode,
  endOfToday,
  startOfDay,
  orgAgents,
  orgTickets,
  findPipeline,
  entryStage,
  findOrgAgent,
  findTicket,
  serializeTicket,
  serializeActivity,
  actor,
  logActivity,
  touch,
} = require("../model");

const router = express.Router();
router.use("/crm", requireAuth, requireOrg);

const MAX_LIMIT = 200;

function normalizeMobile(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  return digits;
}

function validFollowUp(value) {
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

// "me" | agent id | null → { id } or { error }. Only agents of the org.
function resolveAssignee(value, req) {
  if (value === null || value === undefined || value === "") return { id: null };
  if (value === "me" && req.apiClient) return { error: "API clients can't be assigned SRs; pass an agent id." };
  if (value === "me" && req.agent.orgId !== req.org.id) return { error: "Super admins can't be assigned SRs." };
  const agent = findOrgAgent(req.org.id, value === "me" ? req.agent.id : value);
  if (!agent) return { error: "Agent not found." };
  if (agent.status !== 1) return { error: `${agent.name} is inactive.` };
  return { id: agent.id };
}

const SORTS = {
  recent: (a, b) => b.createdAt.localeCompare(a.createdAt),
  updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
  stageChanged: (a, b) => (b.stageChangedAt || "").localeCompare(a.stageChangedAt || ""),
  // Nulls last for the "what's due" orders.
  followUp: (a, b) => (a.nextFollowUpAt || "~").localeCompare(b.nextFollowUpAt || "~"),
  sla: (a, b) => (a.slaDueAt || "~").localeCompare(b.slaDueAt || "~"),
};

// GET /crm/tickets ?pipeline=id|slug &stage &outcome=open|done|won|lost|closed|all
//   &assignee=me|unassigned|<id> &followUp=overdue|today &q &sort &limit &offset
router.get("/crm/tickets", (req, res) => {
  const { pipeline, stage, outcome = "open", assignee, followUp, q, sort = "stageChanged" } = req.query;
  let rows = orgTickets(req.org.id);

  if (pipeline) {
    const p = findPipeline(req.org.id, pipeline);
    rows = p ? rows.filter((t) => t.pipelineId === p.id) : [];
  }
  if (stage) rows = rows.filter((t) => String(t.stageId) === String(stage));
  if (outcome === "done") rows = rows.filter((t) => t.outcome !== "open");
  else if (outcome !== "all") rows = rows.filter((t) => t.outcome === outcome);
  if (assignee === "me" && req.apiClient) return res.status(400).json({ message: "assignee=me needs an agent login; pass an agent id." });
  if (assignee === "me") rows = rows.filter((t) => t.assignedAgentId === req.agent.id);
  else if (assignee === "unassigned") rows = rows.filter((t) => !t.assignedAgentId);
  else if (assignee) rows = rows.filter((t) => String(t.assignedAgentId) === String(assignee));
  if (followUp) {
    const limit = followUp === "overdue" ? Date.now() : endOfToday(req.org);
    rows = rows.filter((t) => t.outcome === "open" && t.nextFollowUpAt && new Date(t.nextFollowUpAt).getTime() <= limit);
  }
  if (q && String(q).trim()) {
    const needle = String(q).trim().toLowerCase();
    const mobile = normalizeMobile(needle);
    rows = rows.filter(
      (t) =>
        t.code.toLowerCase().includes(needle) ||
        t.title.toLowerCase().includes(needle) ||
        (t.contactName || "").toLowerCase().includes(needle) ||
        (t.reference || "").toLowerCase().includes(needle) ||
        (mobile.length >= 4 && (t.contactMobile || "").includes(mobile))
    );
  }

  const total = rows.length;
  const limit = Math.min(Number(req.query.limit) || 50, MAX_LIMIT);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  const tickets = rows
    .slice()
    .sort(SORTS[sort] || SORTS.stageChanged)
    .slice(offset, offset + limit)
    .map(serializeTicket);
  res.json({ tickets, total });
});

router.get("/crm/tickets/:code", (req, res) => {
  const ticket = findTicket(req.org.id, req.params.code);
  if (!ticket) return res.status(404).json({ message: `Ticket ${req.params.code} wasn't found.` });
  const activities = db()
    .activities.filter((a) => a.ticketId === ticket.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id)
    .map(serializeActivity);
  res.json({ ...serializeTicket(ticket), activities });
});

// { pipeline, title, contactMobile, contactName?, reference?, priority?, note?, assignedAgentId?: "me"|id }
router.post("/crm/tickets", (req, res) => {
  const body = req.body || {};
  const pipeline = findPipeline(req.org.id, body.pipeline || body.pipelineId);
  if (!pipeline || !pipeline.active) return res.status(400).json({ message: "Pick an active funnel." });
  const title = String(body.title || "").trim();
  if (!title) return res.status(400).json({ message: "Title is required." });
  const mobile = normalizeMobile(body.contactMobile);
  if (!/^\d{10}$/.test(mobile)) return res.status(400).json({ message: "A 10-digit mobile number is required." });
  const priority = body.priority || "normal";
  if (!PRIORITIES.includes(priority)) return res.status(400).json({ message: `Priority must be one of ${PRIORITIES.join(", ")}.` });
  const stage = entryStage(pipeline.id);
  if (!stage) return res.status(400).json({ message: "This funnel has no open disposition to start in." });
  const assignee = resolveAssignee(body.assignedAgentId, req);
  if (assignee.error) return res.status(400).json({ message: assignee.error });

  // One open SR per mobile per funnel.
  const existing = orgTickets(req.org.id).find((t) => t.pipelineId === pipeline.id && t.contactMobile === mobile && t.outcome === "open");
  if (existing) {
    return res.status(409).json({ message: `${existing.code} is already open for this number.`, code: existing.code });
  }

  const at = now();
  const ticket = {
    id: nextId("tickets"),
    orgId: req.org.id,
    code: nextTicketCode(req.org),
    title,
    priority,
    pipelineId: pipeline.id,
    stageId: stage.id,
    outcome: "open",
    outcomeReason: null,
    contactName: String(body.contactName || "").trim() || null,
    contactMobile: mobile,
    reference: String(body.reference || "").trim() || null,
    assignedAgentId: assignee.id,
    createdById: req.agent.id,
    createdByApiClientId: req.apiClient ? req.apiClient.id : null,
    nextFollowUpAt: null,
    followUpNote: null,
    slaDueAt: pipeline.slaHours ? new Date(Date.now() + pipeline.slaHours * 3600 * 1000).toISOString() : null,
    stageChangedAt: at,
    closedAt: null,
    createdAt: at,
    updatedAt: at,
  };
  db().tickets.push(ticket);
  logActivity(ticket, "created", { ...actor(req), toStageId: stage.id });
  if (assignee.id) logActivity(ticket, "assigned", { ...actor(req), meta: { from: null, to: assignee.id } });
  if (body.note && String(body.note).trim()) logActivity(ticket, "comment", { ...actor(req), body: String(body.note).trim() });
  save();
  res.status(201).json(serializeTicket(ticket));
});

// Apply a disposition. { stageId, reason?, followUpAt?, followUpNote?, comment? }
router.patch("/crm/tickets/:code/stage", (req, res) => {
  const ticket = findTicket(req.org.id, req.params.code);
  if (!ticket) return res.status(404).json({ message: "Ticket not found." });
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

  const fromStageId = ticket.stageId;
  const reopening = ticket.outcome !== "open" && stage.outcome === "open";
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
  logActivity(ticket, reopening ? "reopened" : "stage_changed", {
    ...actor(req),
    fromStageId,
    toStageId: stage.id,
    body: reason || null,
  });
  if (followUpAt) {
    ticket.nextFollowUpAt = followUpAt;
    ticket.followUpNote = String(body.followUpNote || "").trim() || null;
    logActivity(ticket, "follow_up_set", { ...actor(req), body: ticket.followUpNote, meta: { at: followUpAt } });
  }
  if (body.comment && String(body.comment).trim()) {
    logActivity(ticket, "comment", { ...actor(req), body: String(body.comment).trim() });
  }
  // Working a ticket nobody owns takes it (super admins and API clients don't take tickets).
  if (!ticket.assignedAgentId && !req.apiClient && req.agent.orgId === ticket.orgId) {
    ticket.assignedAgentId = req.agent.id;
    logActivity(ticket, "assigned", { ...actor(req), meta: { from: null, to: req.agent.id } });
  }
  touch(ticket);
  save();
  res.json(serializeTicket(ticket));
});

// { agentId: id | "me" | null }
router.patch("/crm/tickets/:code/assign", (req, res) => {
  const ticket = findTicket(req.org.id, req.params.code);
  if (!ticket) return res.status(404).json({ message: "Ticket not found." });
  const assignee = resolveAssignee((req.body || {}).agentId, req);
  if (assignee.error) return res.status(400).json({ message: assignee.error });
  if (assignee.id === ticket.assignedAgentId) return res.json(serializeTicket(ticket));
  logActivity(ticket, "assigned", { ...actor(req), meta: { from: ticket.assignedAgentId, to: assignee.id } });
  ticket.assignedAgentId = assignee.id;
  touch(ticket);
  save();
  res.json(serializeTicket(ticket));
});

// { title?, priority?, contactName?, reference?, nextFollowUpAt?: iso|null, followUpNote? }
router.patch("/crm/tickets/:code", (req, res) => {
  const ticket = findTicket(req.org.id, req.params.code);
  if (!ticket) return res.status(404).json({ message: "Ticket not found." });
  const body = req.body || {};
  const changed = [];
  if (body.title !== undefined) {
    const title = String(body.title).trim();
    if (!title) return res.status(400).json({ message: "Title can't be empty." });
    if (title !== ticket.title) (ticket.title = title), changed.push("title");
  }
  if (body.priority !== undefined) {
    if (!PRIORITIES.includes(body.priority)) return res.status(400).json({ message: `Priority must be one of ${PRIORITIES.join(", ")}.` });
    if (body.priority !== ticket.priority) (ticket.priority = body.priority), changed.push("priority");
  }
  ["contactName", "reference"].forEach((k) => {
    if (body[k] === undefined) return;
    const value = String(body[k] || "").trim() || null;
    if (value !== ticket[k]) (ticket[k] = value), changed.push(k);
  });
  if (changed.length) logActivity(ticket, "updated", { ...actor(req), meta: { fields: changed } });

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
      ...actor(req),
      body: ticket.followUpNote,
      meta: { at: ticket.nextFollowUpAt },
    });
  }
  touch(ticket);
  save();
  res.json(serializeTicket(ticket));
});

router.post("/crm/tickets/:code/comments", (req, res) => {
  const ticket = findTicket(req.org.id, req.params.code);
  if (!ticket) return res.status(404).json({ message: "Ticket not found." });
  const text = String((req.body || {}).body || "").trim();
  if (!text) return res.status(400).json({ message: "Comment can't be empty." });
  const activity = logActivity(ticket, "comment", { ...actor(req), body: text });
  touch(ticket);
  save();
  res.status(201).json(serializeActivity(activity));
});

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
