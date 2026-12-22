// Replies to the customer from an SR (PRD I2). An SR with a scraperAI
// conversation replies on it (scraperAI keeps the WhatsApp 24 h window, email
// threading, the bot's pause and "[Sent by our team]"); outside WhatsApp's
// window only an approved template can go. An SR with only an email address
// is emailed from here. Anything else is stored as not sent, with the reason.
//
// A reply that couldn't reach scraperAI is kept as `queued` and retried by
// the sweeper (PRD Availability: scraperDesk keeps working when the link is down).
const { db, save, now } = require("../db");
const { logActivity, touch, agentRef } = require("../model");
const scraperai = require("./scraperai");
const email = require("./email");
const sla = require("./sla");
const events = require("./events");

class ReplyError extends Error {
  constructor(message, code, status = 400, extra = {}) {
    super(message);
    this.code = code;
    this.status = status;
    Object.assign(this, extra);
  }
}

async function deliver(org, ticket, activity) {
  const m = activity.meta;
  const agent = activity.agentId ? agentRef(activity.agentId) : null;
  if (ticket.conversationRef && scraperai.connected(org)) {
    if (m.template) await scraperai.sendTemplate(org, ticket.conversationRef, m.template);
    else await scraperai.sendReply(org, ticket.conversationRef, { text: activity.body, agentName: agent ? agent.name : null, mediaUrl: m.mediaUrl || null });
    return "sent";
  }
  if (ticket.contactEmail && email.configured()) {
    const ok = await email.send({
      to: ticket.contactEmail,
      subject: `Re: [${ticket.code}] ${ticket.title}`,
      text: activity.body,
      fromName: org.name,
      headers: { "X-ScraperDesk-Ticket": ticket.code },
    });
    if (!ok) throw new Error("The email couldn't be sent.");
    return "sent";
  }
  return "not_sent";
}

// { text, template?: { name, language, params }, mediaUrl?, by, source? } → activity.
async function send(org, ticket, { text, template = null, mediaUrl = null, by, source = "agent" }) {
  const body = String(text || "").trim();
  if (!body && !template) throw new ReplyError("The reply is empty.", "empty");
  if (!template && scraperai.outsideWhatsappWindow(ticket) && scraperai.connected(org)) {
    throw new ReplyError("It's been over 24 hours since the customer's last WhatsApp message, so only an approved template can be sent.", "whatsapp_window", 409);
  }
  const activity = logActivity(ticket, "reply_sent", {
    ...by,
    body: body || `Template: ${template.name}`,
    meta: { channel: ticket.conversationRef ? ticket.conversationRef.platform : ticket.contactEmail ? "email" : null, template, mediaUrl, source, delivery: "sending" },
  });
  sla.onReply(ticket, { bot: false });
  if (ticket.status === "new") ticket.status = "open";
  touch(ticket);
  try {
    activity.meta.delivery = await deliver(org, ticket, activity);
    if (activity.meta.delivery === "not_sent") activity.meta.reason = "This SR has no conversation or email to reply on. Contact the customer another way.";
  } catch (err) {
    if (err instanceof scraperai.UpstreamError && (err.status === 0 || err.status >= 500 || err.status === 429)) {
      activity.meta.delivery = "queued";
      activity.meta.reason = err.message;
      activity.meta.attempts = 1;
    } else {
      activity.meta.delivery = "failed";
      activity.meta.reason = err.message;
    }
  }
  events.queue(org, "ticket.reply", { code: ticket.code, delivery: activity.meta.delivery, agentId: by.agentId || null });
  save();
  return activity;
}

// Sweeper: retry queued replies (up to 10 tries).
async function retryQueued() {
  const queued = db().activities.filter((a) => a.type === "reply_sent" && a.meta && a.meta.delivery === "queued");
  for (const a of queued) {
    const ticket = db().tickets.find((t) => t.id === a.ticketId);
    const org = ticket && db().orgs.find((o) => o.id === ticket.orgId);
    if (!org) continue;
    try {
      a.meta.delivery = await deliver(org, ticket, a);
      a.meta.reason = null;
      a.meta.sentAt = now();
    } catch (err) {
      a.meta.attempts = (a.meta.attempts || 1) + 1;
      a.meta.reason = err.message;
      if (a.meta.attempts >= 10) a.meta.delivery = "failed";
    }
  }
  if (queued.length) save();
}

module.exports = { ReplyError, send, retryQueued };
