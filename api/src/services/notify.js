// Agent notifications (PRD S5, I3, Q2, P1c): always in the app (stored and
// pushed live), plus Slack (org.slackWebhookUrl) and email (org.notifyByEmail
// and the agent has an email) when the org set them up.
const { db, nextId, now } = require("../db");
const realtime = require("./realtime");
const email = require("./email");

const APP_URL = (process.env.APP_URL || "").replace(/\/+$/, "");

function ticketLink(code) {
  return APP_URL ? `${APP_URL}/dashboard/t/${code}` : null;
}

async function slack(url, text) {
  try {
    await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
  } catch (err) {
    console.error(`Slack webhook failed: ${err.message}`);
  }
}

// agentIds: who gets it (duplicates and inactive agents are dropped).
function notify(org, agentIds, { type, title, body = null, ticketCode = null, slackToo = true }) {
  const ids = [...new Set(agentIds.filter(Boolean))];
  const agents = ids.map((id) => db().agents.find((a) => a.id === id)).filter((a) => a && a.status === 1);
  agents.forEach((a) => {
    const n = { id: nextId("notifications"), orgId: org.id, agentId: a.id, type, title, body, ticketCode, read: false, createdAt: now() };
    db().notifications.push(n);
    realtime.publish(org.id, "notification", n, { agentId: a.id });
    if (org.notifyByEmail && a.email) {
      const link = ticketCode ? ticketLink(ticketCode) : null;
      email.send({ to: a.email, subject: `[${org.name}] ${title}`, text: [body, link].filter(Boolean).join("\n\n"), fromName: "scraperDesk" });
    }
  });
  if (slackToo && org.slackWebhookUrl && agents.length) {
    const link = ticketCode ? ticketLink(ticketCode) : null;
    const who = agents.map((a) => a.name).join(", ");
    slack(org.slackWebhookUrl, `*${title}*${body ? `\n${body}` : ""}\nFor: ${who}${link ? `\n${link}` : ""}`);
  }
}

module.exports = { notify, ticketLink };
