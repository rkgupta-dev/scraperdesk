// Endpoints other systems call (no agent login):
//   POST /integrations/scraperai/:org/events   scraperAI → desk events, signed
//        "X-ScraperAI-Signature: sha256=<hmac(body, org.scraperai.webhookSecret)>", idempotent by event id.
//        Types: message.created, handover, conversation.closed, csat.received.
//   POST /integrations/email/:org/:key         inbound email (Postmark's inbound JSON) → SR or reply (T4)
//   POST /auth/scraperai                       { token } one login from scraperAI (A1) → the login response
//   GET  /public/csat/:token, POST { score, comment }   the customer's rating page (Q1)
//   GET  /public/files/:id/:sig                an attachment for scraperAI to send to the customer (I7)
const express = require("express");
const path = require("path");
const jwt = require("jsonwebtoken");
const { db, save, nextId, now } = require("../db");
const { findOrg, publicOrg, findPipeline, orgPipelines, logActivity, touch, DONE_STATUSES } = require("../model");
const { signToken, publicAgent, hashPassword } = require("../auth");
const crypto = require("crypto");
const desk = require("../services/desk");
const sla = require("../services/sla");
const events = require("../services/events");
const rbac = require("../services/rbac");
const routing = require("../services/routing");
const { notify } = require("../services/notify");

const router = express.Router();

const CHANNEL_OF = { whatsapp: "whatsapp", web: "webchat", webchat: "webchat", website: "webchat", email: "email", voice: "voice", call: "voice" };

function tenDigits(phone) {
  const d = String(phone || "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) return d.slice(2);
  if (d.length === 11 && d.startsWith("0")) return d.slice(1);
  return d.length === 10 ? d : null;
}

// The SR that holds this chat: the newest one not merged away, active first.
function ticketForChat(orgId, chatId) {
  const rows = db()
    .tickets.filter((t) => t.orgId === orgId && t.conversationRef && t.conversationRef.chatId === String(chatId) && !t.mergedInto)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return rows.find((t) => !DONE_STATUSES.includes(t.status)) || rows[0] || null;
}

function handoffPipeline(org) {
  const s = org.scraperai || {};
  return (s.handoffPipelineId && findPipeline(org.id, s.handoffPipelineId)) || orgPipelines(org.id).filter((p) => p.active).sort((a, b) => a.sort - b.sort)[0] || null;
}

// R6: the hand-over's priority from what happened in the conversation.
function handoverPriority(d) {
  if (["low", "normal", "high", "urgent"].includes(d.priority)) return d.priority;
  if (d.reason === "serious_complaint" || d.seriousComplaint) return "urgent";
  if (["checkout", "purchase", "buying", "payment"].includes(d.intent)) return "high";
  return "high";
}

// ---- scraperAI events --------------------------------------------------------------------

const HANDLERS = {
  "message.created": (org, d) => {
    const ticket = ticketForChat(org.id, d.chatId);
    if (!ticket) return "no_ticket";
    const m = d.message || {};
    const at = m.timestamp ? new Date(m.timestamp).toISOString() : now();
    if (m.sender === "user") desk.customerMessage(org, ticket, { text: m.text || null, at });
    else if (m.sender === "bot") sla.onReply(ticket, { bot: true });
    else if ((m.sender === "client" || m.sender === "agent") && m.source !== "scraperdesk") {
      // The team answered somewhere else (scraperAI's inbox, Gmail, KwikEngage): still a response.
      sla.onReply(ticket, { bot: false });
      logActivity(ticket, "reply_elsewhere", { agentId: null, apiClientId: null, body: m.text || null, meta: { source: m.source || null } });
    }
    touch(ticket);
    require("../services/realtime").publish(org.id, "ticket.message", { code: ticket.code });
    return "ok";
  },

  handover: (org, d) => {
    if (!d.chatId) throw new Error("A hand-over needs a chatId.");
    const customer = d.customer || {};
    const mobile = tenDigits(customer.phone);
    const email = customer.email ? String(customer.email).toLowerCase() : null;
    const ref = { chatId: String(d.chatId), conversationId: d.conversationId ? String(d.conversationId) : null, platform: d.platform || null };
    const note = [d.reason ? `Hand-over: ${d.reason}` : "Hand-over from the bot", d.lastMessage ? `Last message: ${d.lastMessage}` : null].filter(Boolean).join("\n");
    // Already has an active SR on this chat (or this number in the hand-over funnel): add to it.
    const pipeline = handoffPipeline(org);
    let ticket = ticketForChat(org.id, d.chatId);
    if (ticket && DONE_STATUSES.includes(ticket.status)) ticket = null;
    if (!ticket && mobile && pipeline) ticket = db().tickets.find((t) => t.orgId === org.id && t.pipelineId === pipeline.id && t.contactMobile === mobile && require("../model").isActive(t)) || null;
    if (ticket) {
      if (!ticket.conversationRef) ticket.conversationRef = ref;
      if (d.summary) ticket.aiSummary = String(d.summary).slice(0, 4000);
      logActivity(ticket, "comment", { agentId: null, apiClientId: null, body: note, meta: { handover: true, chatId: ref.chatId } });
      const p = handoverPriority(d);
      if (["high", "urgent"].includes(p) && ["low", "normal"].includes(ticket.priority)) {
        logActivity(ticket, "priority_changed", { agentId: null, apiClientId: null, meta: { from: ticket.priority, to: p, source: "handover" } });
        ticket.priority = p;
        sla.applySla(ticket);
      }
      desk.customerMessage(org, ticket, { at: now() });
      return { ticket: ticket.code, created: false };
    }
    if (!pipeline) throw new Error("This organization has no active funnel for hand-overs.");
    ticket = desk.createTicket(org, pipeline, {
      title: String(d.title || `Customer asked for a person (${ref.platform || "chat"})`).slice(0, 200),
      priority: handoverPriority(d),
      contactName: customer.name || null,
      contactMobile: mobile,
      contactEmail: email,
      channel: CHANNEL_OF[ref.platform] || "api",
      conversationRef: ref,
      aiSummary: d.summary ? String(d.summary).slice(0, 4000) : null,
      language: d.language || null,
      tags: Array.isArray(d.tags) ? d.tags.map((t) => String(t).toLowerCase()) : [],
      lastCustomerMessageAt: now(),
      note,
    });
    const copilot = require("./ticketActions");
    if (org.ai && org.ai.autoTag) copilot.autoClassify(org, ticket);
    copilot.autoSummarize(org, ticket);
    return { ticket: ticket.code, created: true };
  },

  // RP5: bot vs human, per org day.
  "conversation.closed": (org, d) => {
    const day = new Date(Date.now() + org.utcOffsetMinutes * 60000).toISOString().slice(0, 10);
    let row = db().conversationStats.find((r) => r.orgId === org.id && r.day === day);
    if (!row) {
      row = { id: nextId("conversationStats"), orgId: org.id, day, conversations: 0, botResolved: 0, handovers: 0 };
      db().conversationStats.push(row);
    }
    row.conversations++;
    if (d.handedOver) row.handovers++;
    else if (d.resolvedBy === "bot" || !d.resolvedBy) row.botResolved++;
    return "ok";
  },

  "csat.received": (org, d) => {
    const score = Math.round(Number(d.score));
    if (!(score >= 1 && score <= 5)) throw new Error("score must be 1–5.");
    const ticket = d.ticketCode ? db().tickets.find((t) => t.orgId === org.id && t.code === String(d.ticketCode).toUpperCase()) : d.chatId ? ticketForChat(org.id, d.chatId) : null;
    if (ticket) {
      recordCsat(org, ticket, score, d.comment);
      return { ticket: ticket.code };
    }
    // Q3: a bot-only conversation.
    db().botCsat.push({ id: nextId("botCsat"), orgId: org.id, chatId: d.chatId || null, conversationId: d.conversationId || null, score, comment: d.comment || null, createdAt: now() });
    return "bot";
  },
};

// Q2: on the ticket (and so the agent); low ratings alert the team leads.
function recordCsat(org, ticket, score, comment) {
  ticket.csat = { score, comment: comment ? String(comment).slice(0, 2000) : null, at: now(), agentId: ticket.assignedAgentId };
  logActivity(ticket, "csat", { agentId: null, apiClientId: null, body: ticket.csat.comment, meta: { score } });
  if (score <= 2) {
    const team = ticket.teamId ? db().teams.find((t) => t.id === ticket.teamId) : null;
    const leads = routing.teamLeads(team).map((a) => a.id);
    const admins = leads.length ? [] : db().agents.filter((a) => a.orgId === org.id && a.role === "ADMIN" && a.status === 1).map((a) => a.id);
    notify(org, [...leads, ...admins], { type: "csat_low", title: `${ticket.code} was rated ${score}/5`, body: comment || ticket.title, ticketCode: ticket.code });
  }
  touch(ticket);
}

router.post("/integrations/scraperai/:org/events", (req, res) => {
  const org = findOrg(req.params.org);
  if (!org || !org.active || !org.scraperai || !org.scraperai.webhookSecret) return res.status(404).json({ message: "Not connected." });
  const raw = req.rawBody ? req.rawBody.toString("utf8") : JSON.stringify(req.body || {});
  if (!events.verify(org.scraperai.webhookSecret, raw, req.headers["x-scraperai-signature"])) return res.status(401).json({ message: "Bad signature." });
  const evt = req.body || {};
  if (!evt.id || !evt.type) return res.status(400).json({ message: "An event needs an id and a type." });
  const before = events.seenBefore(org.id, evt.id);
  if (before) return res.json({ ok: true, duplicate: true, status: before.status });
  const handler = HANDLERS[evt.type];
  if (!handler) {
    events.recordIn(org.id, evt, "ignored");
    save();
    return res.json({ ok: true, ignored: true });
  }
  try {
    const result = handler(org, evt.data || {});
    events.recordIn(org.id, evt, "processed");
    save();
    res.json({ ok: true, result });
  } catch (err) {
    events.recordIn(org.id, evt, "failed", err.message);
    save();
    res.status(422).json({ message: err.message });
  }
});

// ---- Inbound email (T4) ----------------------------------------------------------------------

router.post("/integrations/email/:org/:key", (req, res) => {
  const org = findOrg(req.params.org);
  const key = String(req.params.key || "");
  if (!org || !org.active || !org.inboundEmailKey || key.length !== org.inboundEmailKey.length || !crypto.timingSafeEqual(Buffer.from(key), Buffer.from(org.inboundEmailKey))) {
    return res.status(404).json({ message: "Not found." });
  }
  const b = req.body || {};
  const from = String((b.FromFull && b.FromFull.Email) || b.From || "").replace(/^.*<|>.*$/g, "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+$/.test(from)) return res.status(400).json({ message: "No sender address." });
  const subject = String(b.Subject || "(no subject)").slice(0, 200);
  const text = String(b.StrippedTextReply || b.TextBody || "").trim().slice(0, 20000);
  const header = (b.Headers || []).find((h) => /^x-scraperdesk-ticket$/i.test(h.Name));
  const codeMatch = (header && header.Value) || (/\[([A-Z]{1,6}\d{6,})\]/.exec(subject) || [])[1];
  const existing = codeMatch && db().tickets.find((t) => t.orgId === org.id && t.code === String(codeMatch).toUpperCase() && t.contactEmail === from);
  if (existing) {
    const t = desk.customerMessage(org, existing, { text, at: now(), logIt: true });
    if (t !== existing) logActivity(t, "message_in", { agentId: null, apiClientId: null, body: text });
    save();
    return res.json({ ok: true, ticket: t.code, created: t !== existing });
  }
  const pipeline = handoffPipeline(org);
  if (!pipeline) return res.status(422).json({ message: "No active funnel." });
  const ticket = desk.createTicket(org, pipeline, {
    title: subject,
    contactName: String((b.FromFull && b.FromFull.Name) || b.FromName || "").trim() || null,
    contactEmail: from,
    channel: "email",
    lastCustomerMessageAt: now(),
  });
  if (text) logActivity(ticket, "message_in", { agentId: null, apiClientId: null, body: text });
  save();
  res.json({ ok: true, ticket: ticket.code, created: true });
});

// ---- One login with scraperAI (A1) ----------------------------------------------------------
//
// scraperAI signs a short-lived HS256 token with SCRAPERAI_SSO_SECRET:
//   { sub: userId, clientId, email, name, role?: "owner" | …, aud: "scraperdesk", exp }
// The org is the one connected to that clientId (org.scraperai.clientId). The
// agent is the one linked to that identity, else the one whose login is that
// email (now linked), else a new agent if a seat is free (a seat = a user with desk access).

const { loginTaken } = require("../services/accounts");
const SSO_SECRET = process.env.SCRAPERAI_SSO_SECRET;

router.post("/auth/scraperai", (req, res) => {
  if (!SSO_SECRET) return res.status(404).json({ message: "Sign-in with scraperAI isn't set up on this server." });
  let claims;
  try {
    claims = jwt.verify(String((req.body || {}).token || ""), SSO_SECRET, { algorithms: ["HS256"], audience: "scraperdesk", maxAge: "10m" });
  } catch (err) {
    return res.status(401).json({ message: "That scraperAI sign-in link has expired. Open the desk from scraperAI again." });
  }
  const org = db().orgs.find((o) => o.active && o.scraperai && o.scraperai.clientId && String(o.scraperai.clientId) === String(claims.clientId));
  if (!org) return res.status(403).json({ message: "Your scraperAI account isn't connected to a desk." });
  const sub = String(claims.sub || "");
  const email = String(claims.email || "").toLowerCase();
  if (!sub) return res.status(401).json({ message: "The sign-in token has no user." });
  let agent = db().agents.find((a) => a.orgId === org.id && a.identityId === sub);
  if (!agent && email) {
    agent = db().agents.find((a) => a.orgId === org.id && (a.employeeId.toLowerCase() === email || (a.email || "").toLowerCase() === email));
    if (agent) agent.identityId = sub;
  }
  if (!agent) {
    const seat = rbac.seatError(org, "full");
    if (seat) return res.status(403).json({ message: seat });
    const login = email || `scraperai-${sub}`;
    if (loginTaken(login, org.id)) return res.status(409).json({ message: `${login} is already used by another desk account.` });
    agent = {
      id: nextId("agents"),
      orgId: org.id,
      name: String(claims.name || email || "Agent").slice(0, 80),
      employeeId: login,
      email: email || null,
      mobile: null,
      role: claims.role === "owner" ? "ADMIN" : "AGENT",
      status: 1,
      // Signs in through scraperAI only; nobody knows this password.
      passwordHash: hashPassword(crypto.randomBytes(24).toString("hex")),
      createdAt: now(),
      identityId: sub,
      googleSub: null,
      roleId: null,
      presence: "online",
      capacity: null,
      skills: [],
      seatType: "full",
      lastSeenAt: now(),
    };
    db().agents.push(agent);
  }
  if (agent.status !== 1) return res.status(401).json({ message: "Account is inactive." });
  if (agent.presence === "offline") agent.presence = "online";
  save();
  res.json({ userData: { ...publicAgent(agent), org: publicOrg(org), token: signToken(agent) } });
});

// ---- The customer's rating page (Q1) -------------------------------------------------------------

function ticketByCsatToken(token) {
  const t = String(token || "");
  return t.length >= 16 ? db().tickets.find((x) => x.csatToken === t) || null : null;
}

router.get("/public/csat/:token", (req, res) => {
  const ticket = ticketByCsatToken(req.params.token);
  if (!ticket) return res.status(404).json({ message: "This rating link isn't valid any more." });
  const org = findOrg(ticket.orgId);
  res.json({ org: { name: org.name, logoUrl: org.logoUrl, iconUrl: org.iconUrl, logoShape: org.logoShape, brandColor: org.brandColor }, code: ticket.code, title: ticket.title, rated: ticket.csat ? ticket.csat.score : null });
});

router.post("/public/csat/:token", (req, res) => {
  const ticket = ticketByCsatToken(req.params.token);
  if (!ticket) return res.status(404).json({ message: "This rating link isn't valid any more." });
  const score = Math.round(Number((req.body || {}).score));
  if (!(score >= 1 && score <= 5)) return res.status(400).json({ message: "Pick a rating from 1 to 5." });
  recordCsat(findOrg(ticket.orgId), ticket, score, (req.body || {}).comment);
  save();
  res.json({ ok: true });
});

router.get("/public/files/:id/:sig", (req, res) => {
  const att = db().attachments.find((a) => String(a.id) === String(req.params.id));
  const { fileSig, UPLOAD_DIR } = require("./ticketActions");
  if (!att || fileSig(att) !== req.params.sig) return res.status(404).json({ message: "File not found." });
  res.setHeader("Content-Type", att.mime);
  res.sendFile(path.join(UPLOAD_DIR, att.path));
});

module.exports = router;
module.exports.recordCsat = recordCsat;
