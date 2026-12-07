// Analytics page report. One call returns every section so the page's filters
// (period, funnel) stay consistent across them:
//   GET /crm/analytics/report?from&to&pipeline
//     from, to   YYYY-MM-DD, org days, inclusive (default: last 30 days)
//     pipeline   funnel id or slug (default: every funnel)
//
// Times are in ms. "Period" sections (trend, resolution, first response, agents,
// flow, close reasons) look at SRs created or closed in the range; backlog
// ageing is always "right now". Built from tickets plus the activity log, so it
// works on existing data with no extra tracking.
const express = require("express");
const { db } = require("../db");
const { requireAuth, requireOrg } = require("../auth");
const { orgAgents, orgTickets, orgPipelines, findPipeline, stagesOf, startOfDay } = require("../model");

const router = express.Router();
router.use("/crm/analytics", requireAuth, requireOrg);

const DAY = 24 * 3600 * 1000;
const MAX_DAYS = 366 * 2;
// First response: the first agent/API action after creation. Notes and
// follow-ups saved in the create request itself land within this window.
const CREATE_WINDOW = 2000;
const RESPONSE_TYPES = ["stage_changed", "reopened", "comment", "follow_up_set", "follow_up_done"];
const AGE_BUCKETS = [
  { key: "lt1d", label: "Under 1 day", max: DAY },
  { key: "1to3d", label: "1–3 days", max: 3 * DAY },
  { key: "3to7d", label: "3–7 days", max: 7 * DAY },
  { key: "7to30d", label: "7–30 days", max: 30 * DAY },
  { key: "30dplus", label: "30+ days", max: Infinity },
];

const ms = (iso) => (iso ? new Date(iso).getTime() : NaN);

function stats(values) {
  if (!values.length) return { count: 0, avgMs: null, medianMs: null };
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { count: values.length, avgMs: Math.round(values.reduce((s, v) => s + v, 0) / values.length), medianMs: Math.round(median) };
}

function ymd(org, t) {
  return new Date(t + org.utcOffsetMinutes * 60 * 1000).toISOString().slice(0, 10);
}

router.get("/crm/analytics/report", (req, res) => {
  const org = req.org;
  const nowMs = Date.now();
  const todayStart = startOfDay(org, ymd(org, nowMs));
  const to = req.query.to ? startOfDay(org, req.query.to) + DAY : todayStart + DAY;
  const from = req.query.from ? startOfDay(org, req.query.from) : to - 30 * DAY;
  if (Number.isNaN(from) || Number.isNaN(to)) return res.status(400).json({ message: "from and to must be YYYY-MM-DD." });
  if (from >= to) return res.status(400).json({ message: "from must be on or before to." });
  if (to - from > MAX_DAYS * DAY) return res.status(400).json({ message: "Pick a range of two years or less." });

  let pipeline = null;
  if (req.query.pipeline) {
    pipeline = findPipeline(org.id, req.query.pipeline);
    if (!pipeline) return res.status(404).json({ message: "Funnel not found." });
  }
  const pipelines = pipeline ? [pipeline] : orgPipelines(org.id);
  const tickets = orgTickets(org.id).filter((t) => !pipeline || t.pipelineId === pipeline.id);
  const inRange = (t) => t >= from && t < to;

  // Activity log per ticket, oldest first.
  const ticketIds = new Set(tickets.map((t) => t.id));
  const actsByTicket = new Map();
  db().activities.forEach((a) => {
    if (!ticketIds.has(a.ticketId)) return;
    if (!actsByTicket.has(a.ticketId)) actsByTicket.set(a.ticketId, []);
    actsByTicket.get(a.ticketId).push(a);
  });
  actsByTicket.forEach((list) => list.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id));
  const actsOf = (t) => actsByTicket.get(t.id) || [];

  const created = tickets.filter((t) => inRange(ms(t.createdAt)));
  const closed = tickets.filter((t) => t.outcome !== "open" && inRange(ms(t.closedAt)));
  const open = tickets.filter((t) => t.outcome === "open");
  const resolutionMs = (t) => ms(t.closedAt) - ms(t.createdAt);

  // First response for each SR created in the period: { ms, agentId } or null.
  const firstResponse = new Map();
  created.forEach((t) => {
    const start = ms(t.createdAt);
    const hit = actsOf(t).find((a) => {
      if (!RESPONSE_TYPES.includes(a.type) || (!a.agentId && !a.apiClientId)) return false;
      return a.type === "stage_changed" || ms(a.createdAt) - start > CREATE_WINDOW;
    });
    firstResponse.set(t.id, hit ? { ms: ms(hit.createdAt) - start, agentId: hit.agentId } : null);
  });
  const responseTimes = (list) => list.map((t) => firstResponse.get(t.id)).filter(Boolean).map((r) => r.ms);

  // ---- Summary ----
  const won = closed.filter((t) => t.outcome === "won").length;
  const summary = {
    created: created.length,
    closed: closed.length,
    won,
    lost: closed.filter((t) => t.outcome === "lost").length,
    closedOther: closed.filter((t) => t.outcome === "closed").length,
    resolutionRate: closed.length ? won / closed.length : null,
    open: open.length,
    resolution: stats(closed.map(resolutionMs)),
    firstResponse: { ...stats(responseTimes(created)), awaiting: created.filter((t) => !firstResponse.get(t.id)).length },
  };

  // ---- Trend: daily buckets, weekly past ~2 months ----
  const bucket = to - from > 62 * DAY ? "week" : "day";
  const step = bucket === "week" ? 7 * DAY : DAY;
  const trend = [];
  for (let start = from; start < to; start += step) {
    const end = Math.min(start + step, to);
    const within = (t) => t >= start && t < end;
    trend.push({
      date: ymd(org, start),
      created: tickets.filter((t) => within(ms(t.createdAt))).length,
      closed: tickets.filter((t) => t.outcome !== "open" && within(ms(t.closedAt))).length,
      // Open at the end of the bucket (a reopened SR counts from its latest close only).
      backlog: tickets.filter((t) => ms(t.createdAt) < end && (t.outcome === "open" || ms(t.closedAt) >= end)).length,
    });
  }

  // ---- Per funnel ----
  const funnels = pipelines.map((p) => {
    const pCreated = created.filter((t) => t.pipelineId === p.id);
    const pClosed = closed.filter((t) => t.pipelineId === p.id);
    const pWon = pClosed.filter((t) => t.outcome === "won").length;
    return {
      pipelineId: p.id,
      name: p.name,
      slug: p.slug,
      created: pCreated.length,
      closed: pClosed.length,
      won: pWon,
      resolutionRate: pClosed.length ? pWon / pClosed.length : null,
      open: open.filter((t) => t.pipelineId === p.id).length,
      resolution: stats(pClosed.map(resolutionMs)),
      firstResponse: stats(responseTimes(pCreated)),
    };
  });

  // ---- Agents ----
  const agents = orgAgents(org.id)
    .map((a) => {
      const mineClosed = closed.filter((t) => t.assignedAgentId === a.id);
      const mineWon = mineClosed.filter((t) => t.outcome === "won").length;
      const mineOpen = open.filter((t) => t.assignedAgentId === a.id);
      const touched = new Set();
      let followUpsDone = 0;
      actsByTicket.forEach((list, ticketId) =>
        list.forEach((x) => {
          if (x.agentId !== a.id || !inRange(ms(x.createdAt))) return;
          if (x.type !== "assigned") touched.add(ticketId);
          if (x.type === "follow_up_done") followUpsDone++;
        })
      );
      const responses = created.map((t) => firstResponse.get(t.id)).filter((r) => r && r.agentId === a.id).map((r) => r.ms);
      return {
        agentId: a.id,
        name: a.name,
        status: a.status,
        handled: touched.size,
        closed: mineClosed.length,
        won: mineWon,
        resolutionRate: mineClosed.length ? mineWon / mineClosed.length : null,
        resolution: stats(mineClosed.map(resolutionMs)),
        firstResponse: stats(responses),
        open: mineOpen.length,
        followUpsDone,
        followUpsOverdue: mineOpen.filter((t) => t.nextFollowUpAt && ms(t.nextFollowUpAt) <= nowMs).length,
      };
    })
    .filter((a) => a.status === 1 || a.handled || a.closed || a.open);

  // ---- Disposition flow, for SRs created in the period ----
  // Each SR's path: [{ stageId, at }] from "created" and every stage change.
  const paths = new Map();
  created.forEach((t) => {
    const path = [];
    actsOf(t).forEach((a) => {
      if ((a.type === "created" || a.type === "stage_changed" || a.type === "reopened") && a.toStageId) {
        path.push({ stageId: a.toStageId, at: ms(a.createdAt) });
      }
    });
    if (!path.length) path.push({ stageId: t.stageId, at: ms(t.createdAt) });
    paths.set(t.id, path);
  });
  const flow = pipelines.map((p) => {
    const cohort = created.filter((t) => t.pipelineId === p.id);
    const stages = stagesOf(p.id).map((s) => {
      const reached = new Set();
      const durations = [];
      const next = new Map();
      cohort.forEach((t) => {
        const path = paths.get(t.id);
        path.forEach((step, i) => {
          if (step.stageId !== s.id) return;
          reached.add(t.id);
          const after = path[i + 1];
          if (after) {
            durations.push(after.at - step.at);
            next.set(after.stageId, (next.get(after.stageId) || 0) + 1);
          } else if (s.outcome === "open" && t.outcome === "open") {
            durations.push(nowMs - step.at); // still sitting here
          }
        });
      });
      const nextRefs = [...next.entries()]
        .map(([stageId, count]) => {
          const target = db().stages.find((x) => x.id === stageId);
          return { stageId, name: target ? target.name : "Deleted", outcome: target ? target.outcome : null, count };
        })
        .sort((a, b) => b.count - a.count);
      return {
        stageId: s.id,
        name: s.name,
        color: s.color,
        outcome: s.outcome,
        reached: reached.size,
        current: open.filter((t) => t.pipelineId === p.id && t.stageId === s.id).length,
        timeIn: s.outcome === "open" ? stats(durations) : null,
        next: nextRefs,
      };
    });
    return { pipelineId: p.id, name: p.name, slug: p.slug, cohort: cohort.length, stages };
  });

  // ---- Close reasons (SRs closed in the period) ----
  const reasons = new Map();
  closed.forEach((t) => {
    if (!t.outcomeReason || !String(t.outcomeReason).trim()) return;
    const text = String(t.outcomeReason).trim();
    const key = `${t.stageId}|${text.toLowerCase()}`;
    if (!reasons.has(key)) {
      const s = db().stages.find((x) => x.id === t.stageId);
      reasons.set(key, { stageId: t.stageId, stage: s ? s.name : "Deleted", outcome: t.outcome, reason: text, count: 0 });
    }
    reasons.get(key).count++;
  });
  const closeReasons = [...reasons.values()].sort((a, b) => b.count - a.count).slice(0, 20);
  const withoutReason = closed.filter((t) => t.outcome !== "won" && !String(t.outcomeReason || "").trim()).length;

  // ---- Backlog ageing (right now) ----
  const ageing = AGE_BUCKETS.map((b) => ({ key: b.key, label: b.label, count: 0, byPriority: {} }));
  open.forEach((t) => {
    const age = nowMs - ms(t.createdAt);
    const i = AGE_BUCKETS.findIndex((b) => age < b.max);
    ageing[i].count++;
    ageing[i].byPriority[t.priority] = (ageing[i].byPriority[t.priority] || 0) + 1;
  });
  const agentById = new Map(orgAgents(org.id).map((a) => [a.id, a]));
  const oldest = [...open]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(0, 10)
    .map((t) => {
      const s = db().stages.find((x) => x.id === t.stageId);
      const a = agentById.get(t.assignedAgentId);
      return {
        code: t.code,
        title: t.title,
        priority: t.priority,
        ageMs: nowMs - ms(t.createdAt),
        stage: s ? { id: s.id, name: s.name, color: s.color } : null,
        assignee: a ? { id: a.id, name: a.name } : null,
      };
    });

  res.json({
    from: ymd(org, from),
    to: ymd(org, to - DAY),
    pipeline: pipeline ? { id: pipeline.id, name: pipeline.name, slug: pipeline.slug } : null,
    bucket,
    summary,
    trend,
    funnels,
    agents,
    flow,
    closeReasons: { items: closeReasons, withoutReason },
    ageing: { buckets: ageing, oldest },
  });
});

module.exports = router;
