// Email out through Postmark's HTTP API, when POSTMARK_SERVER_TOKEN and
// POSTMARK_FROM_EMAIL are set: agent alerts (S5) and customer emails for SRs
// that have no scraperAI conversation (AU3, Q1). Without them, send() does
// nothing and says so (returns false).
const TOKEN = process.env.POSTMARK_SERVER_TOKEN;
const FROM = process.env.POSTMARK_FROM_EMAIL;

function configured() {
  return !!(TOKEN && FROM);
}

async function send({ to, subject, text, fromName, replyTo, headers }) {
  if (!configured() || !to) return false;
  try {
    const res = await fetch("https://api.postmarkapp.com/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-Postmark-Server-Token": TOKEN },
      body: JSON.stringify({
        From: fromName ? `${fromName.replace(/[<>"]/g, "")} <${FROM}>` : FROM,
        To: to,
        Subject: subject,
        TextBody: text,
        ReplyTo: replyTo || undefined,
        Headers: headers ? Object.entries(headers).map(([Name, Value]) => ({ Name, Value })) : undefined,
        MessageStream: "outbound",
      }),
    });
    if (!res.ok) console.error(`Postmark refused an email to ${to}: HTTP ${res.status}`);
    return res.ok;
  } catch (err) {
    console.error(`Postmark unreachable: ${err.message}`);
    return false;
  }
}

module.exports = { configured, send };
