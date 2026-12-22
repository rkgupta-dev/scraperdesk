// Helpdesk work on an SR (not part of glacier's API):
//   PATCH  /crm/tickets/:code/status        { status, reason? }                    T2
//   POST   /crm/tickets/:code/replies       { body, template?, attachmentIds?, status?, lastSeenActivityId?, force? }  I2, I6
//   POST   /crm/tickets/:code/notes         { body, mentions? }                    I3
//   GET    /crm/tickets/:code/conversation  the scraperAI conversation, live       I1
//   POST   /crm/tickets/:code/view          { typing?, leaving? } → viewers         I6
//   POST   /crm/tickets/bulk                { codes, action, value }               T8
//   POST   /crm/tickets/:code/merge         { into }                               T6
//   POST   /crm/tickets/:code/split         { text, title? }                       T6
//   POST   /crm/tickets/:code/macros/:id    apply a macro → { body, changed }      P1a
//   POST   /crm/tickets/:code/ai/:task      summary | draft | rewrite | classify | faq   C1–C4, C6
//   GET    /crm/actions, POST /crm/tickets/:code/actions/:id   the client's actions   C5
//   GET    /crm/whatsapp/templates                                                 I2
//   POST   /crm/tickets/:code/attachments   raw body, ?filename=                   I7
//   GET    /crm/attachments/:id
//   DELETE /crm/tickets/:code               ticket:delete
//   GET    /crm/tickets/export.csv          the list's filters                     RP7
//   GET    /crm/customers?mobile|email      past SRs, chats, account, summary      I4
//   DELETE /crm/customers?mobile|email      erase a customer's data (DPDP)
//   GET    /crm/my-day                      follow-ups, snoozes, SLA, mine          P1d
const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { db, save, nextId, now } = require("../db");
const { requireAuth, requireOrg } = require("../auth");
const { STATUSES, DONE_STATUSES, PRIORITIES, isActive, endOfToday, orgTickets, findTicket, findOrgAgent, serializeActivity, actor, logActivity, touch } = require("../model");
const { can, requirePerm, canSeeTicket } = require("../services/rbac");
const desk = require("../services/desk");
const sla = require("../services/sla");
const scraperai = require("../services/scraperai");
const replies = require("../services/replies");
const ai = require("../services/ai");
const realtime = require("../services/realtime");
const events = require("../services/events");
const automations = require("../services/automations");
const { audit } = require("../services/audit");
const { helpers } = require("./tickets");

const { loadTicket, out, filterTickets, normalizeMobile, normalizeEmail, cleanTags, mentionsIn, notifyMentions } = helpers;

const router = express.Router();
router.use("/crm", requireAuth, requireOrg);

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, "..", "..", "data", "uploads");
const MAX_UPLOAD = 10 * 1024 * 1024;

function upstream(res, err) {
  if (err instanceof scraperai.NotConnected) return res.status(409).json({ message: err.message, code: err.code });
  if (err instanceof ai.AiUnavailable) return res.status(503).json({ message: err.message, code: err.code });
  if (err instanceof scraperai.UpstreamError) return res.status(502).json({ message: err.message, code: err.code });
  console.error(err);
  return res.status(500).json({ message: "Something went wrong on the server." });
}

// ---- Status ------------------------------------------------------------------------

function changeStatus(req, ticket, status, reason) {
  if (!STATUSES.includes(status)) return `Status must be one of ${STATUSES.join(", ")}.`;
  if (status === "closed" && ticket.status === "closed") return null;
  if (ticket.status === "closed" && status !== "closed") return "A closed SR can't be reopened; a reply from the customer makes a follow-up SR.";
  if (DONE_STATUSES.includes(status) && !DONE_STATUSES.includes(ticket.status)) {
    const missing = desk.missingOnSolve(ticket);
    if (missing.length) return `Fill in ${missing.join(", ")} before solving it.`;
  }
  desk.setStatus(req.org, ticket, status, actor(req), { reason: reason || null });
  return null;
}

router.patch("/crm/tickets/:code/status", requirePerm("ticket:update"), (req, res) => {
  const ticket = loadTicket(req, res);
  if (!ticket) return;
  const { status, reason } = req.body || {};
  const error = changeStatus(req, ticket, status, reason);
  if (error) return res.status(400).json({ message: error });
  automations.runTriggers(req.org, ticket, "updated");
  save();
  res.json(out(req, ticket));
});

// ---- Replies and notes ---------------------------------------------------------------

function attachmentsFor(req, ticket, ids) {
  if (!Array.isArray(ids) || !ids.length) return [];
  return ids.map((id) => db().attachments.find((a) => a.orgId === req.org.id && a.ticketId === ticket.id && String(a.id) === String(id))).filter(Boolean);
}

router.post("/crm/tickets/:code/replies", requirePerm("ticket:reply"), async (req, res) => {
  const ticket = loadTicket(req, res);
  if (!ticket) return;
  const body = req.body || {};
  // I6: someone else answered since this agent loaded the SR.
  if (body.lastSeenActivityId && !body.force) {
    const newer = db().activities.find(
      (a) => a.ticketId === ticket.id && a.id > Number(body.lastSeenActivityId) && a.type === "reply_sent" && a.agentId !== req.agent.id
    );
    if (newer) return res.status(409).json({ message: "Someone else replied while you were writing. Check their reply before sending yours.", code: "collision", activity: serializeActivity(newer) });
  }
  const files = attachmentsFor(req, ticket, body.attachmentIds);
  try {
    const activity = await replies.send(req.org, ticket, {
      text: body.body,
      template: body.template || null,
      mediaUrl: files[0] ? publicFileUrl(files[0]) : null,
      by: actor(req),
    });
    if (files.length) activity.meta.attachmentIds = files.map((f) => f.id);
    if (body.status) {
      const error = changeStatus(req, ticket, body.status, null);
      if (error) activity.meta.statusError = error;
    }
    automations.runTriggers(req.org, ticket, "updated");
    save();
    res.status(201).json({ activity: serializeActivity(activity), ticket: out(req, ticket) });
  } catch (err) {
    if (err instanceof replies.ReplyError) return res.status(err.status).json({ message: err.message, code: err.code });
    upstream(res, err);
  }
});

router.post("/crm/tickets/:code/notes", (req, res) => {
  if (!req.apiClient && !can(req, "ticket:note")) return res.status(403).json({ message: "Your role doesn't allow this (ticket:note)." });
  const ticket = loadTicket(req, res);
  if (!ticket) return;
  const text = String((req.body || {}).body || "").trim();
  if (!text) return res.status(400).json({ message: "A note can't be empty." });
  const mentions = mentionsIn(req, (req.body || {}).mentions);
  const files = attachmentsFor(req, ticket, (req.body || {}).attachmentIds);
  const activity = logActivity(ticket, "note", { ...actor(req), body: text, meta: { mentions, attachmentIds: files.map((f) => f.id) } });
  notifyMentions(req, ticket, mentions, text);
  touch(ticket);
  save();
  res.status(201).json(serializeActivity(activity));
});

// ---- Conversation (I1) ------------------------------------------------------------------

router.get("/crm/tickets/:code/conversation", async (req, res) => {
  const ticket = loadTicket(req, res);
  if (!ticket) return;
  // Messages kept here (inbound email, replies) for SRs without a scraperAI conversation.
  const local = db()
    .activities.filter((a) => a.ticketId === ticket.id && (a.type === "message_in" || a.type === "reply_sent"))
    .map((a) => ({
      id: `a${a.id}`,
      sender: a.type === "message_in" ? "customer" : "agent",
      type: "text",
      text: a.body,
      agentName: a.agentId ? (findOrgAgent(req.org.id, a.agentId) || {}).name || null : null,
      source: "scraperdesk",
      delivery: a.meta ? a.meta.delivery : null,
      at: a.createdAt,
    }));
  if (!ticket.conversationRef) return res.json({ connected: scraperai.connected(req.org), chat: null, messages: local, windowOpen: true });
  try {
    const { chat, messages } = await scraperai.getConversation(req.org, ticket.conversationRef);
    const last = [...messages].reverse().find((m) => m.sender === "customer");
    if (last && (!ticket.lastCustomerMessageAt || new Date(last.at) > new Date(ticket.lastCustomerMessageAt))) {
      ticket.lastCustomerMessageAt = new Date(last.at).toISOString();
      save();
    }
    // Replies still queued here aren't in scraperAI yet.
    const pending = local.filter((m) => m.delivery === "queued" || m.delivery === "failed");
    res.json({ connected: true, chat, messages: messages.concat(pending), windowOpen: !scraperai.outsideWhatsappWindow(ticket) });
  } catch (err) {
    if (err instanceof scraperai.NotConnected) return res.json({ connected: false, chat: null, messages: local, windowOpen: true });
    res.json({ connected: true, error: err.message, chat: null, messages: local, windowOpen: true });
  }
});

router.get("/crm/whatsapp/templates", async (req, res) => {
  try {
    res.json({ templates: (await scraperai.listTemplates(req.org)) || [] });
  } catch (err) {
    upstream(res, err);
  }
});

// ---- Collision (I6) -------------------------------------------------------------------------

router.post("/crm/tickets/:code/view", (req, res) => {
  const ticket = loadTicket(req, res);
  if (!ticket) return;
  if (req.apiClient) return res.json({ viewers: [] });
  const { typing = false, leaving = false } = req.body || {};
  const viewers = realtime.view(req.org.id, ticket.code, req.agent, { typing: !!typing, leaving: !!leaving });
  res.json({ viewers });
});

// ---- Bulk (T8) -------------------------------------------------------------------------------

const BULK_ACTIONS = ["assign", "status", "priority", "tags_add", "tags_remove", "team", "close", "snooze"];

router.post("/crm/tickets/bulk", requirePerm("ticket:bulk", "ticket:update"), (req, res) => {
  const { codes, action, value } = req.body || {};
  if (!Array.isArray(codes) || !codes.length) return res.status(400).json({ message: "Pick at least one SR." });
  if (codes.length > 500) return res.status(400).json({ message: "At most 500 SRs at a time." });
  if (!BULK_ACTIONS.includes(action)) return res.status(400).json({ message: `Action must be one of ${BULK_ACTIONS.join(", ")}.` });
  const by = actor(req);
  const results = [];
  for (const code of codes) {
    const ticket = findTicket(req.org.id, code);
    if (!ticket || !canSeeTicket(req, ticket)) {
      results.push({ code, ok: false, message: "Not found." });
      continue;
    }
    let error = null;
    if (action === "assign") {
      const agent = value ? findOrgAgent(req.org.id, value === "me" ? req.agent.id : value) : null;
      if (value && (!agent || agent.status !== 1 || agent.seatType === "light")) error = "Agent not found.";
      else if (value && agent.id !== req.agent.id && !can(req, "ticket:assign")) error = "Your role can only assign SRs to yourself.";
      else if ((agent ? agent.id : null) !== ticket.assignedAgentId) {
        logActivity(ticket, "assigned", { ...by, meta: { from: ticket.assignedAgentId, to: agent ? agent.id : null, bulk: true } });
        ticket.assignedAgentId = agent ? agent.id : null;
        if (agent && ticket.status === "new") ticket.status = "open";
        events.queue(req.org, "ticket.assigned", { ticket: desk.eventTicket(ticket) });
      }
    } else if (action === "status" || action === "close") {
      error = changeStatus(req, ticket, action === "close" ? "closed" : value, null);
    } else if (action === "priority") {
      if (!PRIORITIES.includes(value)) error = "Pick a priority.";
      else automations.applyActions(req.org, ticket, [{ type: "priority", value }], by, { source: "bulk" });
    } else if (action === "tags_add" || action === "tags_remove") {
      const tags = cleanTags(Array.isArray(value) ? value : [value]) || [];
      automations.applyActions(req.org, ticket, tags.map((t) => ({ type: action === "tags_add" ? "tag_add" : "tag_remove", value: t })), by, { source: "bulk" });
    } else if (action === "team") {
      const team = value ? db().teams.find((t) => t.orgId === req.org.id && String(t.id) === String(value)) : null;
      if (value && !team) error = "Team not found.";
      else {
        ticket.teamId = team ? team.id : null;
        sla.applySla(ticket);
      }
    } else if (action === "snooze") {
      const at = new Date(value).getTime();
      if (!Number.isFinite(at) || at <= Date.now()) error = "Snooze until a time in the future.";
      else if (isActive(ticket)) {
        ticket.snoozedUntil = new Date(at).toISOString();
        logActivity(ticket, "snoozed", { ...by, meta: { until: ticket.snoozedUntil, bulk: true } });
      }
    }
    if (!error) touch(ticket);
    results.push({ code: ticket.code, ok: !error, message: error });
  }
  save();
  res.json({ results, updated: results.filter((r) => r.ok).length });
});

// ---- Merge and split (T6) ------------------------------------------------------------------

const sameRequester = (a, b) => (a.contactMobile && a.contactMobile === b.contactMobile) || (a.contactEmail && a.contactEmail === b.contactEmail);

router.post("/crm/tickets/:code/merge", requirePerm("ticket:merge"), (req, res) => {
  const source = loadTicket(req, res);
  if (!source) return;
  const target = findTicket(req.org.id, (req.body || {}).into);
  if (!target || !canSeeTicket(req, target)) return res.status(404).json({ message: "The SR to merge into wasn't found." });
  if (target.id === source.id) return res.status(400).json({ message: "Pick a different SR." });
  if (!sameRequester(source, target)) return res.status(400).json({ message: "Only SRs of the same customer (mobile or email) can be merged." });
  if (target.status === "closed") return res.status(400).json({ message: `${target.code} is closed.` });
  const by = actor(req);
  target.tags = [...new Set([...(target.tags || []), ...(source.tags || [])])];
  target.customFields = { ...(source.customFields || {}), ...(target.customFields || {}) };
  if (!target.conversationRef && source.conversationRef) target.conversationRef = source.conversationRef;
  if (!target.contactEmail && source.contactEmail) target.contactEmail = source.contactEmail;
  db()
    .attachments.filter((a) => a.ticketId === source.id)
    .forEach((a) => (a.ticketId = target.id));
  logActivity(target, "merged", { ...by, body: source.title, meta: { from: source.code } });
  logActivity(source, "merged", { ...by, meta: { into: target.code } });
  source.mergedInto = target.code;
  desk.setStatus(req.org, source, "closed", by, { reason: `Merged into ${target.code}`, quiet: true });
  touch(target);
  save();
  res.json({ source: out(req, source), target: out(req, target) });
});

router.post("/crm/tickets/:code/split", requirePerm("ticket:merge"), (req, res) => {
  const source = loadTicket(req, res);
  if (!source) return;
  const text = String((req.body || {}).text || "").trim();
  if (!text) return res.status(400).json({ message: "Pick the message to split off." });
  const title = String((req.body || {}).title || "").trim() || text.slice(0, 80);
  const pipeline = db().pipelines.find((p) => p.id === source.pipelineId);
  const by = actor(req);
  const ticket = desk.createTicket(
    req.org,
    pipeline,
    {
      title,
      priority: source.priority,
      contactName: source.contactName,
      contactMobile: source.contactMobile,
      contactEmail: source.contactEmail,
      channel: source.channel,
      teamId: source.teamId,
      conversationRef: source.conversationRef,
      followUpOf: source.code,
      note: `Split from ${source.code}:\n${text}`,
    },
    by
  );
  logActivity(source, "split", { ...by, body: title, meta: { into: ticket.code } });
  save();
  res.status(201).json(out(req, ticket));
});

// ---- Macros (P1a) ----------------------------------------------------------------------------

router.post("/crm/tickets/:code/macros/:id", requirePerm("ticket:update"), (req, res) => {
  const ticket = loadTicket(req, res);
  if (!ticket) return;
  const macro = db().macros.find((m) => m.orgId === req.org.id && String(m.id) === String(req.params.id) && (!m.agentId || m.agentId === req.agent.id));
  if (!macro) return res.status(404).json({ message: "Macro not found." });
  const agent = req.apiClient ? null : req.agent;
  const body = automations.renderPlaceholders(macro.body, req.org, ticket, agent);
  // Status changes wait for the reply (the web app sends them with it); everything else applies now.
  const actions = (macro.actions || []).filter((a) => a.type !== "status" && a.type !== "reply");
  const statusAction = (macro.actions || []).find((a) => a.type === "status");
  const changed = automations.applyActions(req.org, ticket, actions, actor(req), { source: `macro:${macro.id}` });
  macro.usageCount = (macro.usageCount || 0) + 1;
  if (changed.length) logActivity(ticket, "macro_applied", { ...actor(req), body: macro.name, meta: { macroId: macro.id, changed } });
  save();
  res.json({ body, status: statusAction ? statusAction.value : null, changed, ticket: out(req, ticket) });
});

// ---- AI copilot (C1–C4, C6) ---------------------------------------------------------------------

async function conversationFor(org, ticket) {
  const notes = db()
    .activities.filter((a) => a.ticketId === ticket.id && ["comment", "note"].includes(a.type) && a.body)
    .map((a) => a.body);
  let messages = db()
    .activities.filter((a) => a.ticketId === ticket.id && ["message_in", "reply_sent"].includes(a.type))
    .map((a) => ({ sender: a.type === "message_in" ? "customer" : "agent", text: a.body, at: a.createdAt }));
  if (ticket.conversationRef && scraperai.connected(org)) {
    try {
      messages = (await scraperai.getConversation(org, ticket.conversationRef)).messages;
    } catch (err) {
      // The SR alone still gives the model something.
    }
  }
  if (!messages.length) messages = [{ sender: "customer", text: ticket.title }];
  return { messages, notes };
}

// C4, after create when the org switched it on: tags, priority and language, without blocking the response.
function autoClassify(org, ticket) {
  if (!ai.configured()) return;
  conversationFor(org, ticket)
    .then(({ messages }) => ai.classify(ticket, messages))
    .then((r) => {
      const actions = (r.tags || []).map((t) => ({ type: "tag_add", value: String(t).toLowerCase() }));
      if (PRIORITIES.indexOf(r.priority) > PRIORITIES.indexOf(ticket.priority)) actions.push({ type: "priority", value: r.priority });
      automations.applyActions(org, ticket, actions, desk.SYSTEM, { source: "ai" });
      if (r.language && !ticket.language) ticket.language = r.language;
      logActivity(ticket, "ai_classified", { ...desk.SYSTEM, body: r.reason, meta: { tags: r.tags, priority: r.priority, language: r.language } });
      save();
    })
    .catch((err) => console.error(`AI classify ${ticket.code}: ${err.message}`));
}

// C1, for hand-overs that came without scraperAI's summary (org.ai.autoSummary).
function autoSummarize(org, ticket) {
  if (!ai.configured() || ticket.aiSummary || !(org.ai && org.ai.autoSummary)) return;
  conversationFor(org, ticket)
    .then(({ messages, notes }) => ai.summarize(ticket, messages, notes))
    .then((summary) => {
      ticket.aiSummary = summary;
      ticket.aiSummaryAt = now();
      save();
      realtime.publish(org.id, "ticket.updated", { code: ticket.code });
    })
    .catch((err) => console.error(`AI summary ${ticket.code}: ${err.message}`));
}

router.post("/crm/tickets/:code/ai/:task", async (req, res) => {
  const ticket = loadTicket(req, res);
  if (!ticket) return;
  const task = req.params.task;
  try {
    if (task === "rewrite") {
      const { text, mode, language } = req.body || {};
      if (!String(text || "").trim()) return res.status(400).json({ message: "Write something to rewrite first." });
      return res.json({ text: await ai.rewrite(String(text), { mode, language: language || ticket.language }) });
    }
    const { messages, notes } = await conversationFor(req.org, ticket);
    if (task === "summary") {
      ticket.aiSummary = await ai.summarize(ticket, messages, notes);
      ticket.aiSummaryAt = now();
      save();
      return res.json({ summary: ticket.aiSummary, at: ticket.aiSummaryAt });
    }
    if (task === "draft") {
      if (!can(req, "ticket:reply")) return res.status(403).json({ message: "Your role doesn't allow replies." });
      // scraperAI's assistant knows the client's knowledge and cites it; fall back to Claude here.
      if (ticket.conversationRef && scraperai.connected(req.org)) {
        try {
          const d = await scraperai.draftReply(req.org, { chatId: ticket.conversationRef.chatId, conversationId: ticket.conversationRef.conversationId, ticket: desk.eventTicket(ticket), notes });
          if (d && d.text) return res.json({ text: d.text, sources: d.sources || [], by: "scraperai" });
        } catch (err) {
          // fall through
        }
      }
      let customer = null;
      if (ticket.conversationRef && scraperai.connected(req.org)) customer = await scraperai.customerPanel(req.org, ticket.conversationRef.chatId).catch(() => null);
      const text = await ai.draftReply(ticket, messages, notes, { customer, agentName: req.apiClient ? null : req.agent.name, orgName: req.org.name });
      return res.json({ text, sources: [{ type: "conversation", label: "This conversation" }].concat(customer ? [{ type: "customer", label: "Customer account data" }] : []), by: "claude" });
    }
    if (task === "classify") {
      const r = await ai.classify(ticket, messages);
      if ((req.body || {}).apply) {
        if (!can(req, "ticket:update")) return res.status(403).json({ message: "Your role doesn't allow this (ticket:update)." });
        const actions = (r.tags || []).map((t) => ({ type: "tag_add", value: String(t).toLowerCase() })).concat([{ type: "priority", value: r.priority }]);
        automations.applyActions(req.org, ticket, actions, actor(req), { source: "ai" });
        if (r.language) ticket.language = r.language;
        save();
      }
      return res.json({ ...r, ticket: out(req, ticket) });
    }
    if (task === "faq") {
      if (!DONE_STATUSES.includes(ticket.status)) return res.status(400).json({ message: "Solve the SR first." });
      const faq = (req.body || {}).question && (req.body || {}).answer ? { question: req.body.question, answer: req.body.answer } : await ai.faqFrom(ticket, messages);
      if ((req.body || {}).send) {
        events.queue(req.org, "knowledge.suggested", { faq, ticket: desk.eventTicket(ticket), by: req.apiClient ? null : req.agent.name });
        logActivity(ticket, "faq_suggested", { ...actor(req), body: faq.question });
        save();
        return res.json({ faq, sent: true });
      }
      return res.json({ faq, sent: false });
    }
    res.status(404).json({ message: `Unknown AI task ${task}.` });
  } catch (err) {
    upstream(res, err);
  }
});

// ---- The client's actions from the SR (C5) -------------------------------------------------

router.get("/crm/actions", requirePerm("ticket:reply"), async (req, res) => {
  try {
    res.json({ actions: await scraperai.listActions(req.org) });
  } catch (err) {
    upstream(res, err);
  }
});

router.post("/crm/tickets/:code/actions/:id", requirePerm("ticket:reply"), async (req, res) => {
  const ticket = loadTicket(req, res);
  if (!ticket) return;
  try {
    const result = await scraperai.runAction(req.org, req.params.id, {
      chatId: ticket.conversationRef ? ticket.conversationRef.chatId : null,
      phone: ticket.contactMobile,
      inputs: (req.body || {}).inputs || {},
      source: "scraperdesk",
      ticket: ticket.code,
    });
    logActivity(ticket, "action_run", { ...actor(req), body: (req.body || {}).name || String(req.params.id), meta: { actionId: req.params.id, result } });
    save();
    res.json({ result });
  } catch (err) {
    upstream(res, err);
  }
});

// ---- Attachments (I7) ------------------------------------------------------------------------

// Checked by content, not by the name: PNG, JPEG, GIF, WebP and PDF.
function sniff(buf) {
  const hex = buf.subarray(0, 12).toString("hex");
  if (hex.startsWith("89504e47")) return "image/png";
  if (hex.startsWith("ffd8ff")) return "image/jpeg";
  if (hex.startsWith("47494638")) return "image/gif";
  if (hex.startsWith("52494646") && buf.subarray(8, 12).toString() === "WEBP") return "image/webp";
  if (hex.startsWith("25504446")) return "application/pdf";
  return null;
}

const FILE_SECRET = process.env.JWT_SECRET || "dev-only-secret-change-me";
function fileSig(att) {
  return crypto.createHmac("sha256", FILE_SECRET).update(`file:${att.id}:${att.path}`).digest("base64url").slice(0, 32);
}

// A link scraperAI can fetch to send the file to the customer.
function publicFileUrl(att) {
  const base = (process.env.PUBLIC_API_URL || "").replace(/\/+$/, "");
  return base ? `${base}/public/files/${att.id}/${fileSig(att)}` : null;
}

router.post("/crm/tickets/:code/attachments", requirePerm("ticket:note"), express.raw({ type: () => true, limit: MAX_UPLOAD }), (req, res) => {
  const ticket = loadTicket(req, res);
  if (!ticket) return;
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ message: "The file is empty." });
  const mime = sniff(buf);
  if (!mime) return res.status(400).json({ message: "Only images (PNG, JPEG, GIF, WebP) and PDFs can be attached." });
  const filename = String(req.query.filename || "file").replace(/[^\w.\- ()]+/g, "_").slice(0, 120) || "file";
  const dir = path.join(UPLOAD_DIR, String(req.org.id));
  fs.mkdirSync(dir, { recursive: true });
  const stored = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
  fs.writeFileSync(path.join(dir, stored), buf);
  const att = { id: nextId("attachments"), orgId: req.org.id, ticketId: ticket.id, filename, mime, size: buf.length, path: path.join(String(req.org.id), stored), agentId: req.agent.id, createdAt: now() };
  db().attachments.push(att);
  save();
  res.status(201).json(att);
});

router.get("/crm/tickets/:code/attachments", (req, res) => {
  const ticket = loadTicket(req, res);
  if (!ticket) return;
  res.json({ attachments: db().attachments.filter((a) => a.orgId === req.org.id && a.ticketId === ticket.id) });
});

router.get("/crm/attachments/:id", (req, res) => {
  const att = db().attachments.find((a) => a.orgId === req.org.id && String(a.id) === String(req.params.id));
  const ticket = att && db().tickets.find((t) => t.id === att.ticketId);
  if (!att || !ticket || !canSeeTicket(req, ticket)) return res.status(404).json({ message: "File not found." });
  res.setHeader("Content-Type", att.mime);
  res.setHeader("Content-Disposition", `inline; filename="${att.filename.replace(/"/g, "")}"`);
  res.sendFile(path.join(UPLOAD_DIR, att.path));
});

// ---- Delete --------------------------------------------------------------------------------------

function deleteTickets(ids) {
  const d = db();
  const set = new Set(ids);
  d.attachments.filter((a) => set.has(a.ticketId)).forEach((a) => fs.rm(path.join(UPLOAD_DIR, a.path), { force: true }, () => {}));
  d.tickets = d.tickets.filter((t) => !set.has(t.id));
  d.activities = d.activities.filter((a) => !set.has(a.ticketId));
  d.attachments = d.attachments.filter((a) => !set.has(a.ticketId));
}

router.delete("/crm/tickets/:code", requirePerm("ticket:delete"), (req, res, next) => {
  if (req.params.code === "export.csv") return next();
  const ticket = loadTicket(req, res);
  if (!ticket) return;
  deleteTickets([ticket.id]);
  audit(req, "ticket.deleted", ticket.code, { title: ticket.title });
  save();
  res.json({ ok: true });
});

// ---- Export (RP7) --------------------------------------------------------------------------------

// Quote what needs it, and neutralise spreadsheet formulas (titles and names come from customers).
const csvCell = (v) => {
  const raw = v === null || v === undefined ? "" : String(v);
  const s = /^[=+\-@\t\r]/.test(raw) && !/^-?\d/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

router.get("/crm/tickets/export.csv", requirePerm("report:export"), (req, res) => {
  const { rows, error } = filterTickets(req);
  if (error) return res.status(400).json({ message: error });
  const mask = !can(req, "customer:contact");
  const fields = db().customFields.filter((f) => f.orgId === req.org.id && f.active !== false);
  const head = ["Code", "Title", "Status", "Priority", "Funnel", "Disposition", "Channel", "Team", "Assignee", "Customer", "Mobile", "Email", "Tags", "Created", "First response", "Solved", "SLA", "CSAT", ...fields.map((f) => f.label)];
  const lines = [head.map(csvCell).join(",")];
  rows.forEach((t) => {
    const s = out(req, t);
    lines.push(
      [
        s.code, s.title, s.status, s.priority, s.pipeline && s.pipeline.name, s.stage && s.stage.name, s.channel, s.team && s.team.name,
        s.assignee && s.assignee.name, s.contactName, mask ? s.contactMobile : t.contactMobile, mask ? s.contactEmail : t.contactEmail,
        (t.tags || []).join(" "), t.createdAt, t.firstRespondedAt, t.solvedAt, s.slaState ? s.slaState.state : "", t.csat ? t.csat.score : "",
        ...fields.map((f) => (t.customFields || {})[f.key]),
      ]
        .map(csvCell)
        .join(",")
    );
  });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="srs-${req.org.slug}-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(`﻿${lines.join("\n")}`);
});

// ---- Customer 360 (I4) and erasure ---------------------------------------------------------------

function customerTickets(req) {
  const mobile = req.query.mobile ? normalizeMobile(req.query.mobile) : null;
  const email = req.query.email ? normalizeEmail(req.query.email) : null;
  if (!(mobile && mobile.length === 10) && !email) return { error: "Pass a 10-digit mobile or an email." };
  const rows = orgTickets(req.org.id).filter((t) => (mobile && t.contactMobile === mobile) || (email && t.contactEmail === email));
  return { mobile, email, rows };
}

router.get("/crm/customers", async (req, res) => {
  const { mobile, email, rows, error } = customerTickets(req);
  if (error) return res.status(400).json({ message: error });
  const visible = rows.filter((t) => canSeeTicket(req, t)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const latest = visible[0] || null;
  const result = {
    profile: latest
      ? { name: latest.contactName, mobile: latest.contactMobile, email: latest.contactEmail, language: latest.language }
      : { name: null, mobile, email, language: null },
    tickets: visible.slice(0, 50).map((t) => out(req, t)),
    stats: { total: visible.length, open: visible.filter(isActive).length, csat: avg(visible.filter((t) => t.csat).map((t) => t.csat.score)) },
    chats: [],
    account: null,
    summary: null,
    connected: scraperai.connected(req.org),
  };
  if (!can(req, "customer:contact")) {
    result.profile.mobile = result.tickets[0] ? result.tickets[0].contactMobile : null;
    result.profile.email = result.tickets[0] ? result.tickets[0].contactEmail : null;
  }
  if (result.connected) {
    const chatId = (req.query.chatId || (visible.find((t) => t.conversationRef) || {}).conversationRef || {}).chatId || req.query.chatId;
    const [chats, account] = await Promise.all([
      mobile ? scraperai.customerChats(req.org, { phone: mobile }).catch(() => []) : [],
      chatId ? scraperai.customerPanel(req.org, chatId).catch(() => null) : null,
    ]);
    result.chats = chats;
    result.account = account;
    const withSummary = visible.find((t) => t.aiSummary);
    result.summary = withSummary ? { code: withSummary.code, text: withSummary.aiSummary } : null;
  }
  res.json(result);
});

function avg(list) {
  return list.length ? Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10 : null;
}

router.delete("/crm/customers", requirePerm("ticket:delete", "customer:contact"), (req, res) => {
  const { mobile, email, rows, error } = customerTickets(req);
  if (error) return res.status(400).json({ message: error });
  deleteTickets(rows.map((t) => t.id));
  audit(req, "customer.erased", mobile || email, { tickets: rows.map((t) => t.code) });
  save();
  res.json({ deleted: rows.length });
});

// ---- My day (P1d) ----------------------------------------------------------------------------------

router.get("/crm/my-day", (req, res) => {
  if (req.apiClient) return res.status(400).json({ message: "This needs an agent login." });
  const me = req.agent.id;
  const end = endOfToday(req.org);
  const nowMs = Date.now();
  const mine = orgTickets(req.org.id).filter((t) => t.assignedAgentId === me);
  const followUps = mine
    .filter((t) => t.outcome === "open" && t.nextFollowUpAt && new Date(t.nextFollowUpAt).getTime() <= end)
    .sort((a, b) => a.nextFollowUpAt.localeCompare(b.nextFollowUpAt));
  const snoozes = mine.filter((t) => t.snoozedUntil && new Date(t.snoozedUntil).getTime() <= end).sort((a, b) => a.snoozedUntil.localeCompare(b.snoozedUntil));
  const slaRisk = mine.filter((t) => isActive(t) && t.sla && ["at_risk", "breached"].includes((sla.slaState(t) || {}).state));
  const waiting = mine.filter((t) => isActive(t) && !t.snoozedUntil && t.lastCustomerMessageAt && (!t.lastAgentReplyAt || t.lastCustomerMessageAt > t.lastAgentReplyAt));
  const solvedToday = mine.filter((t) => t.solvedAt && new Date(t.solvedAt).getTime() > end - 24 * 3600 * 1000).length;
  res.json({
    followUps: followUps.map((t) => ({ ...out(req, t), overdue: new Date(t.nextFollowUpAt).getTime() <= nowMs })),
    snoozes: snoozes.map((t) => out(req, t)),
    slaRisk: slaRisk.map((t) => out(req, t)),
    waiting: waiting.map((t) => out(req, t)),
    stats: { active: mine.filter(isActive).length, solvedToday },
  });
});

module.exports = router;
module.exports.autoClassify = autoClassify;
module.exports.autoSummarize = autoSummarize;
module.exports.fileSig = fileSig;
module.exports.UPLOAD_DIR = UPLOAD_DIR;
