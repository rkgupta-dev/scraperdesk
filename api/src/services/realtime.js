// Live updates for the web app (PRD "Real time"): one Server-Sent Events
// stream per signed-in tab (GET /api/desk/stream), scoped to an org. Events:
//   ticket.updated { code }   ticket.created { code }   ticket.message { code }
//   presence { agentId, presence }   viewers { code, viewers: [{ id, name, typing }] }
//   notification { … }
// Viewers and typing are memory only (they expire on their own). Single
// process, like the store; several processes would need a shared bus.
const clients = new Map(); // id → { orgId, agentId, res }
let nextClientId = 1;

// "orgId:code" (codes are unique only within an org) → Map(agentId → { name, until, typingUntil })
const viewers = new Map();
const VIEW_TTL = 30 * 1000;
const TYPING_TTL = 6 * 1000;

function connect(req, res, { orgId, agentId }) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no", // nginx: don't buffer the stream
  });
  res.write(": connected\n\n");
  const id = nextClientId++;
  clients.set(id, { orgId, agentId, res });
  const ping = setInterval(() => res.write(": ping\n\n"), 25 * 1000);
  req.on("close", () => {
    clearInterval(ping);
    clients.delete(id);
  });
  return id;
}

function send(res, type, data) {
  res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
}

// To every tab of the org (or only one agent's tabs).
function publish(orgId, type, data, { agentId } = {}) {
  for (const c of clients.values()) {
    if (c.orgId !== orgId) continue;
    if (agentId && c.agentId !== agentId) continue;
    send(c.res, type, data);
  }
}

function isConnected(agentId) {
  for (const c of clients.values()) if (c.agentId === agentId) return true;
  return false;
}

function currentViewers(orgId, code) {
  const map = viewers.get(`${orgId}:${code}`);
  if (!map) return [];
  const t = Date.now();
  for (const [id, v] of map) if (v.until < t) map.delete(id);
  return [...map.entries()].map(([id, v]) => ({ id, name: v.name, typing: v.typingUntil > t }));
}

// I6: who has the ticket open, and who is typing.
function view(orgId, code, agent, { typing = false, leaving = false } = {}) {
  const key = `${orgId}:${code}`;
  if (!viewers.has(key)) viewers.set(key, new Map());
  const map = viewers.get(key);
  if (leaving) map.delete(agent.id);
  else {
    const prev = map.get(agent.id) || {};
    map.set(agent.id, { name: agent.name, until: Date.now() + VIEW_TTL, typingUntil: typing ? Date.now() + TYPING_TTL : prev.typingUntil || 0 });
  }
  const list = currentViewers(orgId, code);
  publish(orgId, "viewers", { code, viewers: list });
  return list;
}

module.exports = { connect, publish, isConnected, view, currentViewers };
