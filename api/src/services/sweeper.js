// The once-a-minute job: SLA at-risk and breach alerts and escalation (S4–S6),
// snoozes coming back (P1c), solved SRs closing after reopenDays (T2),
// presence going away/offline (A4) and reassigning an idle agent's SRs (R5),
// time rules (AU2), delivering events and queued replies, and data retention
// (once a day). Single process, like the store.
const { db, save, now } = require("../db");
const { DONE_STATUSES, PRIORITIES, logActivity, touch } = require("../model");
const sla = require("./sla");
const routing = require("./routing");
const realtime = require("./realtime");
const events = require("./events");
const { notify } = require("./notify");

const INTERVAL_MS = 60 * 1000;
const OFFLINE_AFTER_MINUTES = 30;
const LABEL = { firstResponse: "first response", nextResponse: "next response", resolution: "resolution" };
const SYSTEM = { agentId: null, apiClientId: null };

function leadsOf(ticket) {
  const team = ticket.teamId ? db().teams.find((t) => t.id === ticket.teamId) : null;
  return routing.teamLeads(team).map((a) => a.id);
}

function checkSla(org, ticket) {
  const state = sla.slaState(ticket);
  if (!state || state.paused) return false;
  let changed = false;
  const s = ticket.sla;
  for (const [key, t] of Object.entries(state.targets)) {
    if (t.state === "breached" && !(s.breached || []).includes(key)) {
      s.breached = [...(s.breached || []), key];
      logActivity(ticket, "sla_breached", { ...SYSTEM, body: `${LABEL[key]} target missed`, meta: { target: key, dueAt: t.dueAt, policyId: s.policyId } });
      notify(org, [ticket.assignedAgentId, ...leadsOf(ticket)], { type: "sla_breached", title: `${ticket.code} breached its ${LABEL[key]} SLA`, body: ticket.title, ticketCode: ticket.code });
      escalate(org, ticket);
      changed = true;
    } else if (t.state === "at_risk" && !(s.atRiskNotified || []).includes(key)) {
      s.atRiskNotified = [...(s.atRiskNotified || []), key];
      const mins = Math.max(1, Math.round(t.remainingMs / 60000));
      notify(org, [ticket.assignedAgentId, ...leadsOf(ticket)], { type: "sla_at_risk", title: `${ticket.code}: ${mins} min left for ${LABEL[key]}`, body: ticket.title, ticketCode: ticket.code });
      changed = true;
    }
  }
  return changed;
}

// S6: on breach, raise the priority one step and/or hand the SR to a team lead.
function escalate(org, ticket) {
  const policy = db().slaPolicies.find((p) => p.id === ticket.sla.policyId);
  const esc = (policy && policy.escalation) || {};
  if (esc.raisePriority) {
    const i = PRIORITIES.indexOf(ticket.priority);
    if (i >= 0 && i < PRIORITIES.length - 1) {
      const to = PRIORITIES[i + 1];
      logActivity(ticket, "priority_changed", { ...SYSTEM, body: "SLA breached", meta: { from: ticket.priority, to, source: "escalation" } });
      ticket.priority = to;
    }
  }
  if (esc.reassignToLead) {
    const lead = leadsOf(ticket).find((id) => id !== ticket.assignedAgentId);
    if (lead) {
      logActivity(ticket, "assigned", { ...SYSTEM, body: "SLA breached", meta: { from: ticket.assignedAgentId, to: lead, source: "escalation" } });
      ticket.assignedAgentId = lead;
    }
  }
  touch(ticket);
}

function sweepTickets(org) {
  let changed = false;
  const reopenMs = (org.reopenDays || 7) * 24 * 3600 * 1000;
  const desk = require("./desk");
  for (const t of db().tickets) {
    if (t.orgId !== org.id) continue;
    if (t.snoozedUntil && new Date(t.snoozedUntil).getTime() <= Date.now()) {
      t.snoozedUntil = null;
      logActivity(t, "unsnoozed", { ...SYSTEM });
      notify(org, [t.assignedAgentId], { type: "snooze", title: `${t.code} is back from snooze`, body: t.title, ticketCode: t.code, slackToo: false });
      touch(t);
      changed = true;
    }
    if (t.status === "solved" && t.solvedAt && Date.now() - new Date(t.solvedAt).getTime() > reopenMs) {
      desk.setStatus(org, t, "closed", SYSTEM, { reason: `Solved for ${org.reopenDays || 7} days`, quiet: true });
      changed = true;
    }
    if (t.sla && !DONE_STATUSES.includes(t.status) && checkSla(org, t)) changed = true;
  }
  return changed;
}

function sweepPresence(org) {
  let changed = false;
  const awayMs = (org.awayAfterMinutes || 10) * 60 * 1000;
  for (const a of db().agents) {
    if (a.orgId !== org.id || a.status !== 1) continue;
    const idle = a.lastSeenAt ? Date.now() - new Date(a.lastSeenAt).getTime() : Infinity;
    let next = a.presence;
    if (a.presence === "online" && idle > awayMs) next = "away";
    if (a.presence !== "offline" && idle > OFFLINE_AFTER_MINUTES * 60 * 1000 && !realtime.isConnected(a.id)) next = "offline";
    if (next !== a.presence) {
      a.presence = next;
      a.presenceAuto = true; // set by inactivity: activity brings it back (auth.js)
      a.presenceChangedAt = now();
      realtime.publish(org.id, "presence", { agentId: a.id, presence: next });
      changed = true;
    }
  }
  // R5: a team's SRs held by someone away/offline for longer than its reassignIdleMinutes go to someone else.
  for (const team of db().teams) {
    if (team.orgId !== org.id || !team.reassignIdleMinutes) continue;
    const limit = team.reassignIdleMinutes * 60 * 1000;
    for (const t of db().tickets) {
      if (t.orgId !== org.id || t.teamId !== team.id || !t.assignedAgentId || DONE_STATUSES.includes(t.status) || t.outcome !== "open") continue;
      if (["pending", "on_hold"].includes(t.status) || t.snoozedUntil) continue;
      const a = db().agents.find((x) => x.id === t.assignedAgentId);
      if (!a || a.presence === "online") continue;
      const since = a.presenceChangedAt || a.lastSeenAt;
      if (since && Date.now() - new Date(since).getTime() < limit) continue;
      const pick = routing.pickAgent(team, t, { exclude: [a.id] });
      if (!pick) continue;
      logActivity(t, "assigned", { ...SYSTEM, body: `${a.name} is ${a.presence}`, meta: { from: a.id, to: pick.id, source: "idle" } });
      t.assignedAgentId = pick.id;
      team.lastAssignedAgentId = pick.id;
      notify(org, [pick.id], { type: "assigned", title: `${t.code} was reassigned to you`, body: t.title, ticketCode: t.code, slackToo: false });
      touch(t);
      changed = true;
    }
  }
  return changed;
}

// Privacy: SRs closed longer than org.retentionMonths ago are deleted with their activity.
function sweepRetention(org) {
  if (!org.retentionMonths) return false;
  const cutoff = Date.now() - org.retentionMonths * 30 * 24 * 3600 * 1000;
  const doomed = new Set(
    db()
      .tickets.filter((t) => t.orgId === org.id && t.status === "closed" && new Date(t.closedStatusAt || t.updatedAt).getTime() < cutoff)
      .map((t) => t.id)
  );
  if (!doomed.size) return false;
  const d = db();
  d.tickets = d.tickets.filter((t) => !doomed.has(t.id));
  d.activities = d.activities.filter((a) => !doomed.has(a.ticketId));
  d.attachments = d.attachments.filter((a) => !doomed.has(a.ticketId));
  console.log(`Retention: deleted ${doomed.size} closed SRs of ${org.slug}.`);
  return true;
}

let lastRetentionDay = null;

async function tick() {
  let changed = false;
  const today = new Date().toISOString().slice(0, 10);
  const retention = lastRetentionDay !== today;
  for (const org of db().orgs) {
    if (!org.active) continue;
    try {
      if (sweepTickets(org)) changed = true;
      if (sweepPresence(org)) changed = true;
      if (require("./automations").runTimeRules(org)) changed = true;
      if (retention && sweepRetention(org)) changed = true;
    } catch (err) {
      console.error(`Sweeper (${org.slug}): ${err.stack || err.message}`);
    }
  }
  if (retention) lastRetentionDay = today;
  if (changed) save();
  await events.deliverDue().catch((err) => console.error(`Event delivery: ${err.message}`));
  await require("./replies")
    .retryQueued()
    .catch((err) => console.error(`Reply retries: ${err.message}`));
}

let timer = null;
function start() {
  if (timer) return;
  timer = setInterval(() => tick().catch((err) => console.error(`Sweeper: ${err.message}`)), INTERVAL_MS);
  timer.unref();
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = { start, stop, tick, checkSla };
