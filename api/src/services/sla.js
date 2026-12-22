// SLAs and business hours (PRD S1–S7).
//
// Business hours: { utcOffsetMinutes, schedule: { 0..6: [{ start: "09:00", end: "18:00" }] }
// (0 = Sunday), holidays: ["YYYY-MM-DD"] } in a fixed UTC offset, like the
// org's "today" (no DST). An org has a default (org.businessHoursId); a team
// can use its own.
//
// A policy (slaPolicies) matches a ticket by its conditions, first by `order`,
// and gives targets in minutes per priority: firstResponse, nextResponse,
// resolution. The clock runs in business minutes when `businessHours` is set,
// else calendar minutes, and stops while the ticket is in one of the policy's
// pauseStatuses. Pausing is kept as a running total (ticket.sla.pausedMinutes)
// that pushes every open target back, so a due time is always
//   add(start, target + pausedMinutes)
// in the policy's clock.
const { db, now } = require("../db");

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const AT_RISK_SHARE = 0.25; // S4: under 25% of the time left

const DEFAULT_SCHEDULE = {
  0: [],
  1: [{ start: "09:00", end: "18:00" }],
  2: [{ start: "09:00", end: "18:00" }],
  3: [{ start: "09:00", end: "18:00" }],
  4: [{ start: "09:00", end: "18:00" }],
  5: [{ start: "09:00", end: "18:00" }],
  6: [],
};

const TARGET_KEYS = ["firstResponse", "nextResponse", "resolution"];
const DUE_FIELD = { firstResponse: "firstResponseDueAt", nextResponse: "nextResponseDueAt", resolution: "resolutionDueAt" };

const hm = (s) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};

function validSchedule(schedule) {
  if (!schedule || typeof schedule !== "object") return "Schedule is required.";
  for (let d = 0; d <= 6; d++) {
    const ranges = schedule[d] || [];
    if (!Array.isArray(ranges)) return "Each day needs a list of hours.";
    for (const r of ranges) {
      const a = hm(r.start);
      const b = hm(r.end);
      if (!(a >= 0 && b <= 24 * 60 && a < b)) return "Hours must be HH:MM with the start before the end.";
    }
  }
  return null;
}

// Working intervals [startMs, endMs) of the local day that contains `ms`.
function dayIntervals(bh, ms) {
  const offset = bh.utcOffsetMinutes * MINUTE;
  const local = new Date(ms + offset);
  const dayStartLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const ymd = new Date(dayStartLocal).toISOString().slice(0, 10);
  const dayStart = dayStartLocal - offset;
  if ((bh.holidays || []).includes(ymd)) return { dayStart, intervals: [] };
  const ranges = (bh.schedule || {})[local.getUTCDay()] || [];
  const intervals = ranges
    .map((r) => [dayStart + hm(r.start) * MINUTE, dayStart + hm(r.end) * MINUTE])
    .filter(([a, b]) => a < b)
    .sort((x, y) => x[0] - y[0]);
  return { dayStart, intervals };
}

function hasAnyHours(bh) {
  return Object.values(bh.schedule || {}).some((r) => Array.isArray(r) && r.length);
}

// startMs + `minutes` of working time → ms.
function addBusinessMinutes(bh, startMs, minutes) {
  if (!hasAnyHours(bh)) return startMs + minutes * MINUTE;
  let left = minutes * MINUTE;
  let cursor = startMs;
  for (let guard = 0; guard < 3660; guard++) {
    const { dayStart, intervals } = dayIntervals(bh, cursor);
    for (const [a, b] of intervals) {
      if (b <= cursor) continue;
      const from = Math.max(a, cursor);
      if (from + left <= b) return from + left;
      left -= b - from;
      cursor = b;
    }
    cursor = dayStart + DAY;
  }
  return cursor;
}

// Working minutes between two times.
function businessMinutesBetween(bh, fromMs, toMs) {
  if (toMs <= fromMs) return 0;
  if (!hasAnyHours(bh)) return (toMs - fromMs) / MINUTE;
  let total = 0;
  let cursor = fromMs;
  for (let guard = 0; guard < 3660 && cursor < toMs; guard++) {
    const { dayStart, intervals } = dayIntervals(bh, cursor);
    for (const [a, b] of intervals) {
      const from = Math.max(a, cursor);
      const to = Math.min(b, toMs);
      if (to > from) total += to - from;
    }
    cursor = dayStart + DAY;
  }
  return total / MINUTE;
}

function isWithinHours(bh, ms) {
  if (!hasAnyHours(bh)) return true;
  return dayIntervals(bh, ms).intervals.some(([a, b]) => ms >= a && ms < b);
}

// ---- Which hours apply ---------------------------------------------------------

function findOrg(orgId) {
  return db().orgs.find((o) => o.id === orgId) || null;
}

function findBusinessHours(orgId, id) {
  return id ? db().businessHours.find((b) => b.orgId === orgId && b.id === id) || null : null;
}

// The policy's own hours, else the ticket's team's, else the org's default.
// Null (no hours set up anywhere) = round the clock.
function hoursFor(ticket, policy) {
  const team = ticket.teamId ? db().teams.find((t) => t.id === ticket.teamId) : null;
  const org = findOrg(ticket.orgId);
  return (
    findBusinessHours(ticket.orgId, policy && policy.businessHoursId) ||
    findBusinessHours(ticket.orgId, team && team.businessHoursId) ||
    findBusinessHours(ticket.orgId, org && org.businessHoursId)
  );
}

// The clock a policy runs on: business hours, or 24×7.
function clockFor(ticket, policy) {
  const bh = policy && policy.businessHours ? hoursFor(ticket, policy) : null;
  return bh || { utcOffsetMinutes: 0, schedule: {}, holidays: [] };
}

// ---- Policies ------------------------------------------------------------------

function matches(policy, ticket) {
  const c = policy.conditions || {};
  const any = (list, v) => !list || !list.length || list.includes(v);
  if (!any(c.priorities, ticket.priority)) return false;
  if (!any(c.pipelineIds, ticket.pipelineId)) return false;
  if (!any(c.channels, ticket.channel)) return false;
  if (!any(c.teamIds, ticket.teamId)) return false;
  if (c.tags && c.tags.length && !c.tags.some((t) => (ticket.tags || []).includes(t))) return false;
  return true;
}

function policyFor(ticket) {
  return (
    db()
      .slaPolicies.filter((p) => p.orgId === ticket.orgId && p.active !== false)
      .sort((a, b) => (a.order || 0) - (b.order || 0) || a.id - b.id)
      .find((p) => matches(p, ticket)) || null
  );
}

function policyById(ticket) {
  return ticket.sla ? db().slaPolicies.find((p) => p.id === ticket.sla.policyId) || null : null;
}

function targetsFor(policy, priority) {
  const t = (policy.targets || {})[priority] || {};
  const out = {};
  TARGET_KEYS.forEach((k) => (out[k] = Number(t[k]) > 0 ? Number(t[k]) : null));
  return out;
}

// Pick the policy and work out the due times. Call after anything a policy's
// conditions look at changes (create, priority, funnel, channel, team, tags).
function applySla(ticket) {
  const policy = policyFor(ticket);
  if (!policy) {
    ticket.sla = null;
    return;
  }
  const prev = ticket.sla && ticket.sla.policyId === policy.id ? ticket.sla : null;
  ticket.sla = {
    policyId: policy.id,
    policyName: policy.name,
    targets: targetsFor(policy, ticket.priority),
    pausedMinutes: prev ? prev.pausedMinutes : 0,
    pausedAt: prev ? prev.pausedAt : null,
    nextStartAt: prev ? prev.nextStartAt : null,
    nextStartPaused: prev ? prev.nextStartPaused : 0,
    breached: prev ? prev.breached : [],
    atRiskNotified: prev ? prev.atRiskNotified : [],
    firstResponseDueAt: null,
    nextResponseDueAt: null,
    resolutionDueAt: null,
  };
  if ((policy.pauseStatuses || []).includes(ticket.status) && !ticket.sla.pausedAt) ticket.sla.pausedAt = now();
  recompute(ticket);
}

function recompute(ticket) {
  const sla = ticket.sla;
  if (!sla) return;
  const policy = policyById(ticket);
  const clock = clockFor(ticket, policy);
  const due = (startIso, minutes, paused) =>
    startIso && minutes ? new Date(addBusinessMinutes(clock, new Date(startIso).getTime(), minutes + paused)).toISOString() : null;
  sla.firstResponseDueAt = ticket.firstRespondedAt ? null : due(ticket.createdAt, sla.targets.firstResponse, sla.pausedMinutes);
  sla.nextResponseDueAt = sla.nextStartAt ? due(sla.nextStartAt, sla.targets.nextResponse, sla.pausedMinutes - (sla.nextStartPaused || 0)) : null;
  sla.resolutionDueAt = ticket.solvedAt ? null : due(ticket.createdAt, sla.targets.resolution, sla.pausedMinutes);
  // The old single SLA field follows the resolution target, so existing lists and counts keep working.
  if (sla.targets.resolution) ticket.slaDueAt = sla.resolutionDueAt;
}

// Status changed: stop or restart the clock.
function onStatusChange(ticket) {
  const sla = ticket.sla;
  if (!sla) return;
  const policy = policyById(ticket);
  const pauses = (policy && policy.pauseStatuses) || ["pending", "on_hold"];
  const shouldPause = pauses.includes(ticket.status);
  if (shouldPause && !sla.pausedAt) sla.pausedAt = now();
  if (!shouldPause && sla.pausedAt) {
    const clock = clockFor(ticket, policy);
    sla.pausedMinutes += businessMinutesBetween(clock, new Date(sla.pausedAt).getTime(), Date.now());
    sla.pausedAt = null;
  }
  recompute(ticket);
}

// A customer wrote: the next-response clock starts (if nobody's waiting on us already).
function onCustomerMessage(ticket, atIso) {
  ticket.lastCustomerMessageAt = atIso || now();
  if (!ticket.sla) return;
  if (!ticket.sla.nextStartAt && ticket.firstRespondedAt) {
    ticket.sla.nextStartAt = ticket.lastCustomerMessageAt;
    ticket.sla.nextStartPaused = ticket.sla.pausedMinutes;
  }
  recompute(ticket);
}

// Somebody answered the customer. Bot replies count only when the policy
// (or else the org) says so (S7).
function onReply(ticket, { bot = false } = {}) {
  const org = findOrg(ticket.orgId);
  const policy = policyById(ticket);
  const botCounts =
    policy && typeof policy.botCountsAsFirstResponse === "boolean" ? policy.botCountsAsFirstResponse : !!(org && org.botCountsAsFirstResponse);
  if (bot && !botCounts) return;
  const at = now();
  if (!ticket.firstRespondedAt) ticket.firstRespondedAt = at;
  if (!bot) ticket.lastAgentReplyAt = at;
  if (ticket.sla) {
    ticket.sla.nextStartAt = null;
    recompute(ticket);
  }
}

// ---- State for the UI and the sweeper -----------------------------------------

// Per target: { dueAt, remainingMs, state: ok | at_risk | breached | paused }, plus the worst.
function slaState(ticket, nowMs = Date.now()) {
  const sla = ticket.sla;
  if (!sla) return null;
  const targets = {};
  let worst = null;
  const rank = { ok: 1, paused: 0, at_risk: 2, breached: 3 };
  TARGET_KEYS.forEach((k) => {
    const dueAt = sla[DUE_FIELD[k]];
    if (!dueAt) return;
    const due = new Date(dueAt).getTime();
    const start = k === "nextResponse" ? new Date(sla.nextStartAt).getTime() : new Date(ticket.createdAt).getTime();
    const total = Math.max(due - start, 1);
    const remainingMs = due - nowMs;
    let state = "ok";
    if (remainingMs <= 0 || (sla.breached || []).includes(k)) state = "breached";
    else if (sla.pausedAt) state = "paused";
    else if (remainingMs / total < AT_RISK_SHARE) state = "at_risk";
    targets[k] = { dueAt, remainingMs, state };
    if (!worst || rank[state] > rank[worst]) worst = state;
  });
  return { policyId: sla.policyId, policyName: sla.policyName, targets, state: worst, paused: !!sla.pausedAt };
}

// Targets met within their time, for reports: { firstResponse: true|false|null, resolution: … }.
function compliance(ticket) {
  const sla = ticket.sla;
  if (!sla) return null;
  const breached = sla.breached || [];
  return {
    firstResponse: sla.targets.firstResponse ? (ticket.firstRespondedAt ? !breached.includes("firstResponse") : null) : null,
    resolution: sla.targets.resolution ? (ticket.solvedAt ? !breached.includes("resolution") : null) : null,
  };
}

module.exports = {
  DEFAULT_SCHEDULE,
  TARGET_KEYS,
  DUE_FIELD,
  validSchedule,
  addBusinessMinutes,
  businessMinutesBetween,
  isWithinHours,
  hoursFor,
  clockFor,
  policyFor,
  applySla,
  recompute,
  onStatusChange,
  onCustomerMessage,
  onReply,
  slaState,
  compliance,
};
