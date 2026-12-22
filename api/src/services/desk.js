// Ticket lifecycle shared by the routes, the scraperAI events and the
// sweeper: status changes (T2), what happens after an SR is created (team,
// assignment, SLA, triggers, events), customer messages (reopen or
// follow-up), customer notifications (AU3) and CSAT requests (Q1).
//
// `by` is who did it: { agentId, apiClientId } (model.actor(req)) or
// { agentId: null, apiClientId: null } for the system.
const crypto = require("crypto");
const { db, nextId, now } = require("../db");
const { DONE_STATUSES, nextTicketCode, entryStage, logActivity, touch, findOrg } = require("../model");
const sla = require("./sla");
const routing = require("./routing");
const events = require("./events");
const email = require("./email");
const realtime = require("./realtime");
const { notify } = require("./notify");

const SYSTEM = { agentId: null, apiClientId: null };

function eventTicket(t) {
  return {
    code: t.code,
    title: t.title,
    status: t.status,
    priority: t.priority,
    outcome: t.outcome,
    channel: t.channel,
    pipelineId: t.pipelineId,
    stageId: t.stageId,
    assignedAgentId: t.assignedAgentId,
    teamId: t.teamId,
    requester: { name: t.contactName, mobile: t.contactMobile, email: t.contactEmail || null },
    conversationRef: t.conversationRef,
    tags: t.tags,
  };
}

// ---- Customer notifications (AU3) and CSAT (Q1) ----------------------------------

const CUSTOMER_TEXT = {
  created: (t, org) => `Hi${t.contactName ? ` ${t.contactName}` : ""}, we've received your request. Your request number is ${t.code}. ${org.name} will get back to you soon.`,
  solved: (t) => `Your request ${t.code} has been resolved. If anything is still wrong, just reply to this message.`,
  reopened: (t) => `We've reopened your request ${t.code} and are looking into it again.`,
};

// scraperAI sends it on the customer's channel (template on WhatsApp, a card
// on web chat, an email); an SR with no conversation but an email gets it by
// email from here.
function notifyCustomer(org, ticket, kind) {
  const settings = org.customerNotifications || {};
  if (!settings[kind] || !CUSTOMER_TEXT[kind]) return;
  const text = CUSTOMER_TEXT[kind](ticket, org);
  events.queue(org, "customer.notify", { kind, text, template: `sr_${kind}`, params: { code: ticket.code, name: ticket.contactName || "" }, ticket: eventTicket(ticket) });
  if (!ticket.conversationRef && ticket.contactEmail) {
    email.send({ to: ticket.contactEmail, subject: `[${ticket.code}] ${ticket.title}`, text, fromName: org.name });
  }
}

function csatToken(ticket) {
  if (!ticket.csatToken) ticket.csatToken = crypto.randomBytes(16).toString("base64url");
  return ticket.csatToken;
}

function requestCsat(org, ticket) {
  if (!org.csatEnabled || ticket.csat) return;
  const token = csatToken(ticket);
  const base = (process.env.APP_URL || "").replace(/\/+$/, "");
  const link = base ? `${base}/rate/${token}` : null;
  events.queue(org, "csat.requested", { link, token, ticket: eventTicket(ticket) });
  if (!ticket.conversationRef && ticket.contactEmail && link) {
    email.send({
      to: ticket.contactEmail,
      subject: `How did we do? (${ticket.code})`,
      text: `Your request ${ticket.code} is resolved. Please rate our help from 1 to 5 here: ${link}`,
      fromName: org.name,
    });
  }
}

// ---- Status (T2) ----------------------------------------------------------------

// Sets the status and everything that follows from it. Returns the
// activity, or null when nothing changed. Doesn't save.
function setStatus(org, ticket, status, by = SYSTEM, { reason = null, quiet = false } = {}) {
  const from = ticket.status;
  if (from === status) return null;
  ticket.status = status;
  ticket.statusChangedAt = now();
  if (status === "solved") {
    ticket.solvedAt = now();
    ticket.snoozedUntil = null;
  }
  if (status === "closed") {
    ticket.closedStatusAt = now();
    if (!ticket.solvedAt) ticket.solvedAt = now();
    ticket.snoozedUntil = null;
  }
  if (!DONE_STATUSES.includes(status)) {
    ticket.solvedAt = null;
    ticket.closedStatusAt = null;
  }
  sla.onStatusChange(ticket);
  touch(ticket);
  const activity = logActivity(ticket, "status_changed", { ...by, body: reason, meta: { from, to: status } });
  const reopened = DONE_STATUSES.includes(from) && !DONE_STATUSES.includes(status);
  events.queue(org, reopened ? "ticket.reopened" : status === "solved" ? "ticket.solved" : "ticket.status_changed", { from, to: status, ticket: eventTicket(ticket) });
  if (!quiet) {
    if (status === "solved" && from !== "closed") {
      notifyCustomer(org, ticket, "solved");
      requestCsat(org, ticket);
    }
    if (reopened) notifyCustomer(org, ticket, "reopened");
  }
  // T7: solving a parent solves its children.
  if (status === "solved" || status === "closed") {
    db()
      .tickets.filter((c) => c.orgId === ticket.orgId && c.parentId === ticket.id && !DONE_STATUSES.includes(c.status))
      .forEach((c) => setStatus(org, c, status, by, { reason: `Solved with ${ticket.code}` }));
  }
  return activity;
}

// A disposition moved the SR: a closing one solves it, an open one after a close reopens it.
function syncStatusWithStage(org, ticket, by, { wasOpen }) {
  if (ticket.outcome !== "open" && !DONE_STATUSES.includes(ticket.status)) setStatus(org, ticket, "solved", by);
  else if (ticket.outcome === "open" && !wasOpen && DONE_STATUSES.includes(ticket.status)) setStatus(org, ticket, "open", by);
}

// Required custom fields before solving (T5). Returns the missing labels.
function missingOnSolve(ticket) {
  return db()
    .customFields.filter((f) => f.orgId === ticket.orgId && f.active !== false && f.requiredOnSolve)
    .filter((f) => {
      const v = (ticket.customFields || {})[f.key];
      return v === undefined || v === null || v === "" || (f.type === "checkbox" && v !== true);
    })
    .map((f) => f.label);
}

// ---- Creation --------------------------------------------------------------------

// After an SR is pushed: team and auto-assignment (R1, R2), SLA (S2),
// triggers (AU1), events and notifications. Doesn't save.
function afterCreate(org, ticket, by = SYSTEM) {
  const picked = routing.route(ticket);
  if (picked) {
    logActivity(ticket, "assigned", { ...SYSTEM, meta: { from: null, to: picked.id, auto: true } });
  }
  if (ticket.assignedAgentId && ticket.status === "new") ticket.status = "open";
  sla.applySla(ticket);
  require("./automations").runTriggers(org, ticket, "created");
  events.queue(org, "ticket.created", { ticket: eventTicket(ticket) });
  notifyCustomer(org, ticket, "created");
  if (ticket.assignedAgentId && ticket.assignedAgentId !== by.agentId) {
    notify(org, [ticket.assignedAgentId], { type: "assigned", title: `${ticket.code} was assigned to you`, body: ticket.title, ticketCode: ticket.code, slackToo: false });
  }
  realtime.publish(org.id, "ticket.created", { code: ticket.code });
}

// A new SR from data (bot hand-over, inbound email, a closed SR's follow-up).
// The caller has checked the funnel. Returns the ticket. Doesn't save.
function createTicket(org, pipeline, fields, by = SYSTEM) {
  const stage = entryStage(pipeline.id);
  const at = now();
  const ticket = {
    id: nextId("tickets"),
    orgId: org.id,
    code: nextTicketCode(org),
    title: fields.title,
    priority: fields.priority || "normal",
    pipelineId: pipeline.id,
    stageId: stage.id,
    outcome: "open",
    outcomeReason: null,
    contactName: fields.contactName || null,
    contactMobile: fields.contactMobile || null,
    contactEmail: fields.contactEmail || null,
    reference: fields.reference || null,
    assignedAgentId: fields.assignedAgentId || null,
    createdById: by.agentId || null,
    createdByApiClientId: by.apiClientId || null,
    nextFollowUpAt: null,
    followUpNote: null,
    slaDueAt: pipeline.slaHours ? new Date(Date.now() + pipeline.slaHours * 3600 * 1000).toISOString() : null,
    stageChangedAt: at,
    closedAt: null,
    createdAt: at,
    updatedAt: at,
    status: "new",
    solvedAt: null,
    statusChangedAt: at,
    closedStatusAt: null,
    channel: fields.channel || "manual",
    teamId: fields.teamId || null,
    tags: fields.tags || [],
    customFields: fields.customFields || {},
    conversationRef: fields.conversationRef || null,
    sla: null,
    firstRespondedAt: null,
    lastCustomerMessageAt: fields.lastCustomerMessageAt || null,
    lastAgentReplyAt: null,
    csat: null,
    mergedInto: null,
    parentId: fields.parentId || null,
    followUpOf: fields.followUpOf || null,
    snoozedUntil: null,
    aiSummary: fields.aiSummary || null,
    language: fields.language || null,
    automationsFired: {},
  };
  db().tickets.push(ticket);
  logActivity(ticket, "created", { ...by, toStageId: stage.id, meta: fields.followUpOf ? { followUpOf: fields.followUpOf } : null });
  if (fields.note) logActivity(ticket, "comment", { ...by, body: fields.note });
  afterCreate(org, ticket, by);
  return ticket;
}

// ---- Customer messages -------------------------------------------------------------

// A customer wrote on an SR's conversation (from scraperAI, or an inbound
// email). Solved within reopenDays → reopened; closed (or solved longer ago)
// → a follow-up SR. Returns the ticket that now holds the conversation.
function customerMessage(org, ticket, { text = null, at = null, logIt = false } = {}) {
  if (DONE_STATUSES.includes(ticket.status)) {
    const solvedMs = ticket.solvedAt ? new Date(ticket.solvedAt).getTime() : 0;
    const withinWindow = ticket.status === "solved" && Date.now() - solvedMs <= (org.reopenDays || 7) * 24 * 3600 * 1000;
    if (!withinWindow) {
      const pipeline = db().pipelines.find((p) => p.id === ticket.pipelineId);
      const follow = createTicket(
        org,
        pipeline,
        {
          title: `Follow-up: ${ticket.title}`,
          priority: ticket.priority,
          contactName: ticket.contactName,
          contactMobile: ticket.contactMobile,
          contactEmail: ticket.contactEmail,
          channel: ticket.channel,
          teamId: ticket.teamId,
          tags: ticket.tags,
          conversationRef: ticket.conversationRef,
          followUpOf: ticket.code,
          lastCustomerMessageAt: at || now(),
          note: text ? `The customer wrote after ${ticket.code} was closed:\n${text}` : null,
        },
        SYSTEM
      );
      logActivity(ticket, "follow_up_created", { ...SYSTEM, meta: { code: follow.code } });
      return follow;
    }
    // Reopen: back to an open disposition when the disposition had closed it.
    if (ticket.outcome !== "open") {
      const stage = entryStage(ticket.pipelineId);
      if (stage) {
        const fromStageId = ticket.stageId;
        Object.assign(ticket, { stageId: stage.id, outcome: "open", closedAt: null, outcomeReason: null, stageChangedAt: now() });
        logActivity(ticket, "reopened", { ...SYSTEM, fromStageId, toStageId: stage.id, body: "The customer replied." });
      }
    }
    setStatus(org, ticket, "open", SYSTEM, { reason: "The customer replied." });
  } else if (ticket.status === "pending") {
    setStatus(org, ticket, "open", SYSTEM, { reason: "The customer replied.", quiet: true });
  }
  if (logIt && text) logActivity(ticket, "message_in", { ...SYSTEM, body: text });
  sla.onCustomerMessage(ticket, at || now());
  if (ticket.snoozedUntil) ticket.snoozedUntil = null;
  touch(ticket);
  realtime.publish(org.id, "ticket.message", { code: ticket.code });
  if (ticket.assignedAgentId) {
    notify(org, [ticket.assignedAgentId], { type: "customer_reply", title: `New reply on ${ticket.code}`, body: text ? text.slice(0, 200) : ticket.title, ticketCode: ticket.code, slackToo: false });
  }
  return ticket;
}

// A removed or deactivated agent's active SRs go back to their team (A3) and are routed again.
function releaseAgentTickets(org, agentId, reason) {
  const released = db().tickets.filter((t) => t.orgId === org.id && t.assignedAgentId === agentId && t.outcome === "open" && !DONE_STATUSES.includes(t.status));
  released.forEach((t) => {
    t.assignedAgentId = null;
    logActivity(t, "assigned", { ...SYSTEM, body: reason, meta: { from: agentId, to: null, auto: true } });
    const picked = routing.route(t, { exclude: [agentId] });
    if (picked) logActivity(t, "assigned", { ...SYSTEM, meta: { from: null, to: picked.id, auto: true } });
    touch(t);
  });
  return released.length;
}

module.exports = {
  SYSTEM,
  eventTicket,
  notifyCustomer,
  requestCsat,
  csatToken,
  setStatus,
  syncStatusWithStage,
  missingOnSolve,
  afterCreate,
  createTicket,
  customerMessage,
  releaseAgentTickets,
  findOrg,
};
