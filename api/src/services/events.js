// The event log (PRD "EventLog"): every event in from scraperAI and every
// event out (to scraperAI's eventsUrl, and to the org's own webhooks, AU4).
//
// Out: queue() stores the event; the sweeper delivers it (POST JSON, signed
// "X-ScraperDesk-Signature: sha256=<hmac of the body>"), retrying with
// backoff up to MAX_ATTEMPTS. The receiver dedupes by `id`.
// In: accept() verifies the signature and records the event id once, so a
// retried event is answered 200 without being processed again.
const crypto = require("crypto");
const { db, save, nextId, now } = require("../db");

const MAX_ATTEMPTS = 8;
const OUT_EVENTS = ["ticket.created", "ticket.status_changed", "ticket.solved", "ticket.assigned", "ticket.reopened", "ticket.reply", "csat.requested", "knowledge.suggested", "customer.notify"];

function sign(secret, body) {
  return `sha256=${crypto.createHmac("sha256", String(secret || "")).update(body).digest("hex")}`;
}

function verify(secret, body, header) {
  if (!secret || !header) return false;
  const expected = Buffer.from(sign(secret, body));
  const got = Buffer.from(String(header));
  return expected.length === got.length && crypto.timingSafeEqual(expected, got);
}

function eventId() {
  return `evt_${crypto.randomBytes(12).toString("hex")}`;
}

// Out to scraperAI (when connected with an eventsUrl) and to every matching org webhook.
function queue(org, type, payload) {
  const targets = [];
  const s = org.scraperai;
  if (s && s.eventsUrl) targets.push({ url: s.eventsUrl, secret: s.webhookSecret });
  (org.webhooks || []).filter((w) => w.active !== false && (!w.events || !w.events.length || w.events.includes(type))).forEach((w) => targets.push({ url: w.url, secret: w.secret }));
  const id = eventId();
  targets.forEach((t) =>
    db().eventLog.push({
      id: nextId("eventLog"),
      orgId: org.id,
      direction: "out",
      eventId: id,
      type,
      target: t.url,
      secret: t.secret || null,
      payload: { id, type, orgId: org.id, org: org.slug, at: now(), data: payload },
      attempts: 0,
      status: "pending",
      lastError: null,
      nextAttemptAt: now(),
      createdAt: now(),
    })
  );
  return id;
}

let delivering = false;

// Called by the sweeper: one pass over what's due.
async function deliverDue() {
  if (delivering) return;
  delivering = true;
  try {
    const due = db().eventLog.filter((e) => e.direction === "out" && e.status === "pending" && new Date(e.nextAttemptAt).getTime() <= Date.now()).slice(0, 50);
    for (const e of due) {
      const body = JSON.stringify(e.payload);
      e.attempts++;
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        const res = await fetch(e.target, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-ScraperDesk-Event": e.type, "X-ScraperDesk-Signature": sign(e.secret, body) },
          body,
          signal: ctrl.signal,
        }).finally(() => clearTimeout(timer));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        e.status = "delivered";
        e.lastError = null;
      } catch (err) {
        e.lastError = err.message;
        if (e.attempts >= MAX_ATTEMPTS) e.status = "failed";
        else e.nextAttemptAt = new Date(Date.now() + Math.min(3600, 15 * 2 ** e.attempts) * 1000).toISOString();
      }
    }
    if (due.length) save();
  } finally {
    delivering = false;
  }
}

// Inbound: null when it's new (and records it), else the earlier record.
function seenBefore(orgId, id) {
  return db().eventLog.find((e) => e.orgId === orgId && e.direction === "in" && e.eventId === id) || null;
}

function recordIn(orgId, evt, status, lastError = null) {
  const row = {
    id: nextId("eventLog"),
    orgId,
    direction: "in",
    eventId: evt.id,
    type: evt.type,
    target: null,
    payload: evt,
    attempts: 1,
    status,
    lastError,
    nextAttemptAt: null,
    createdAt: now(),
  };
  db().eventLog.push(row);
  return row;
}

// Observability: what's stuck (PRD: alert on webhook backlog).
function backlog(orgId) {
  const rows = db().eventLog.filter((e) => e.orgId === orgId && e.direction === "out");
  return { pending: rows.filter((e) => e.status === "pending").length, failed: rows.filter((e) => e.status === "failed").length };
}

module.exports = { OUT_EVENTS, sign, verify, queue, deliverDue, seenBefore, recordIn, backlog };
