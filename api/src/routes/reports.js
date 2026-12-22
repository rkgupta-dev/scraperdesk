// Helpdesk reports (PRD RP1–RP6), for report:view:
//   GET /crm/reports/helpdesk ?from&to (YYYY-MM-DD, org days) &team &pipeline
//     overview (created, solved, backlog; by channel, funnel, team, day), first response and
//     resolution times (median, p90, business minutes), SLA compliance (policy, team, agent),
//     agents (solved, replies, handle time, CSAT), CSAT, bot vs human.
//   GET /crm/reports/live   open, unassigned, at risk, breached, agents online (RP6)
// CSV export of each block is done by the web app (services/csv.js); the SR list has its own (RP7).
const express = require("express");
const { db } = require("../db");
const { requireAuth, requireOrg } = require("../auth");
const { isActive, startOfDay, orgTickets, orgAgents, orgPipelines, DONE_STATUSES } = require("../model");
const { requirePerm } = require("../services/rbac");
const sla = require("../services/sla");
const routing = require("../services/routing");

const router = express.Router();
router.use("/crm/reports", requireAuth, requireOrg, requirePerm("report:view"));

const DAY = 24 * 3600 * 1000;

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[i]);
}

function timing(list) {
  const s = list.filter((x) => x != null).sort((a, b) => a - b);
  return { count: s.length, median: percentile(s, 50), p90: percentile(s, 90) };
}

// Working minutes between two times on the SR's clock (its team's or the org's hours; 24×7 without).
function businessMinutes(ticket, fromIso, toIso) {
  if (!fromIso || !toIso) return null;
  const bh = sla.hoursFor(ticket, null) || { utcOffsetMinutes: 0, schedule: {}, holidays: [] };
  return sla.businessMinutesBetween(bh, new Date(fromIso).getTime(), new Date(toIso).getTime());
}

function pct(met, total) {
  return total ? Math.round((met / total) * 1000) / 10 : null;
}

function countBy(rows, key) {
  const m = new Map();
  rows.forEach((r) => {
    const k = key(r);
    m.set(k, (m.get(k) || 0) + 1);
  });
  return m;
}

router.get("/crm/reports/helpdesk", (req, res) => {
  const org = req.org;
  const today = new Date(Date.now() + org.utcOffsetMinutes * 60000).toISOString().slice(0, 10);
  const fromYmd = req.query.from || new Date(Date.now() + org.utcOffsetMinutes * 60000 - 29 * DAY).toISOString().slice(0, 10);
  const toYmd = req.query.to || today;
  const from = startOfDay(org, fromYmd);
  const to = startOfDay(org, toYmd) + DAY;
  if (Number.isNaN(from) || Number.isNaN(to) || to <= from) return res.status(400).json({ message: "from and to must be YYYY-MM-DD, from before to." });
  if (to - from > 400 * DAY) return res.status(400).json({ message: "Pick at most 400 days." });
  const inRange = (iso) => {
    const t = iso ? new Date(iso).getTime() : NaN;
    return t >= from && t < to;
  };

  let all = orgTickets(org.id).filter((t) => !t.mergedInto);
  if (req.query.team) all = all.filter((t) => String(t.teamId) === String(req.query.team));
  if (req.query.pipeline) all = all.filter((t) => String(t.pipelineId) === String(req.query.pipeline));
  const created = all.filter((t) => inRange(t.createdAt));
  const solved = all.filter((t) => t.solvedAt && inRange(t.solvedAt));
  const backlog = all.filter(isActive);

  const teams = routing.orgTeams(org.id);
  const pipelines = orgPipelines(org.id);
  const agents = orgAgents(org.id);
  const nameOf = (list, id, none) => (list.find((x) => x.id === id) || {}).name || none;

  // RP1
  const days = [];
  for (let d = from; d < to; d += DAY) {
    const ymd = new Date(d + org.utcOffsetMinutes * 60000).toISOString().slice(0, 10);
    days.push({ day: ymd, created: 0, solved: 0 });
  }
  const dayIdx = (iso) => Math.floor((new Date(iso).getTime() - from) / DAY);
  created.forEach((t) => days[dayIdx(t.createdAt)] && days[dayIdx(t.createdAt)].created++);
  solved.forEach((t) => days[dayIdx(t.solvedAt)] && days[dayIdx(t.solvedAt)].solved++);
  const breakdown = (key, label) => {
    const c = countBy(created, key);
    const s = countBy(solved, key);
    const b = countBy(backlog, key);
    return [...new Set([...c.keys(), ...s.keys(), ...b.keys()])].map((k) => ({ key: k, name: label(k), created: c.get(k) || 0, solved: s.get(k) || 0, backlog: b.get(k) || 0 })).sort((x, y) => y.created - x.created);
  };

  // RP2: in business minutes.
  const frt = created.filter((t) => t.firstRespondedAt).map((t) => businessMinutes(t, t.createdAt, t.firstRespondedAt));
  const resolution = solved.map((t) => businessMinutes(t, t.createdAt, t.solvedAt));

  // RP3: targets that came due (or were met) in the period.
  const slaRows = created.filter((t) => t.sla);
  const compliance = (rows) => {
    let met = 0;
    let total = 0;
    rows.forEach((t) => {
      const c = sla.compliance(t);
      if (!c) return;
      [c.firstResponse, c.resolution].forEach((v) => {
        if (v === null) return;
        total++;
        if (v) met++;
      });
      // A target already missed counts even before the SR is answered or solved.
      (t.sla.breached || []).forEach((k) => {
        if ((k === "firstResponse" && !t.firstRespondedAt) || (k === "resolution" && !t.solvedAt)) total++;
      });
    });
    return { met, total, percent: pct(met, total) };
  };
  const group = (rows, key, label) => {
    const m = new Map();
    rows.forEach((t) => {
      const k = key(t);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(t);
    });
    return [...m.entries()].map(([k, list]) => ({ key: k, name: label(k), ...compliance(list) })).sort((a, b) => b.total - a.total);
  };

  // RP4
  const replies = db().activities.filter((a) => a.type === "reply_sent" && a.agentId && inRange(a.createdAt));
  const ticketIds = new Set(all.map((t) => t.id));
  const agentRows = agents
    .filter((a) => a.status === 1 || solved.some((t) => t.assignedAgentId === a.id))
    .map((a) => {
      const mineSolved = solved.filter((t) => t.assignedAgentId === a.id);
      const rated = all.filter((t) => t.csat && t.csat.agentId === a.id && inRange(t.csat.at));
      return {
        agentId: a.id,
        name: a.name,
        presence: a.presence,
        solved: mineSolved.length,
        replies: replies.filter((r) => r.agentId === a.id && ticketIds.has(r.ticketId)).length,
        open: backlog.filter((t) => t.assignedAgentId === a.id).length,
        // Handle time: business minutes from creation to solve, the median of the agent's SRs.
        handleMinutes: timing(mineSolved.map((t) => businessMinutes(t, t.createdAt, t.solvedAt))).median,
        firstResponse: timing(mineSolved.filter((t) => t.firstRespondedAt).map((t) => businessMinutes(t, t.createdAt, t.firstRespondedAt))).median,
        csat: rated.length ? Math.round((rated.reduce((s, t) => s + t.csat.score, 0) / rated.length) * 10) / 10 : null,
        ratings: rated.length,
        slaPercent: compliance(slaRows.filter((t) => t.assignedAgentId === a.id)).percent,
      };
    })
    .sort((x, y) => y.solved - x.solved);

  // CSAT (Q2, Q3)
  const rated = all.filter((t) => t.csat && inRange(t.csat.at));
  const dist = [1, 2, 3, 4, 5].map((s) => ({ score: s, count: rated.filter((t) => t.csat.score === s).length }));
  const botRated = db().botCsat.filter((r) => r.orgId === org.id && inRange(r.createdAt));
  const avgOf = (list) => (list.length ? Math.round((list.reduce((s, x) => s + x, 0) / list.length) * 10) / 10 : null);

  // RP5
  const stats = db().conversationStats.filter((r) => r.orgId === org.id && r.day >= fromYmd && r.day <= toYmd);
  const conversations = stats.reduce((s, r) => s + r.conversations, 0);
  const botResolved = stats.reduce((s, r) => s + r.botResolved, 0);
  const handovers = stats.reduce((s, r) => s + r.handovers, 0);
  const botTickets = created.filter((t) => ["whatsapp", "webchat", "voice"].includes(t.channel) || t.conversationRef).length;

  res.json({
    from: fromYmd,
    to: toYmd,
    overview: {
      created: created.length,
      solved: solved.length,
      backlog: backlog.length,
      unassigned: backlog.filter((t) => !t.assignedAgentId).length,
      byDay: days,
      byChannel: breakdown((t) => t.channel || "manual", (k) => k),
      byFunnel: breakdown((t) => t.pipelineId, (k) => nameOf(pipelines, k, "Unknown")),
      byTeam: breakdown((t) => t.teamId || null, (k) => nameOf(teams, k, "No team")),
    },
    firstResponse: timing(frt),
    resolution: timing(resolution),
    sla: {
      overall: compliance(slaRows),
      byPolicy: group(slaRows, (t) => t.sla.policyId, (k) => (db().slaPolicies.find((p) => p.id === k) || {}).name || "Removed policy"),
      byTeam: group(slaRows, (t) => t.teamId || null, (k) => nameOf(teams, k, "No team")),
      byAgent: group(slaRows.filter((t) => t.assignedAgentId), (t) => t.assignedAgentId, (k) => nameOf(agents, k, "Removed agent")),
    },
    agents: agentRows,
    csat: { average: avgOf(rated.map((t) => t.csat.score)), responses: rated.length, distribution: dist, bot: { average: avgOf(botRated.map((r) => r.score)), responses: botRated.length } },
    bot: {
      conversations,
      botResolved,
      handovers,
      botResolvedPercent: pct(botResolved, conversations),
      handoverPercent: pct(handovers, conversations),
      ticketsPer100Conversations: conversations ? Math.round((botTickets / conversations) * 1000) / 10 : null,
      connected: !!(org.scraperai && org.scraperai.baseUrl),
    },
  });
});

router.get("/crm/reports/live", (req, res) => {
  const active = orgTickets(req.org.id).filter((t) => isActive(t) && !t.snoozedUntil);
  const state = (t) => (sla.slaState(t) || {}).state;
  const teams = routing.orgTeams(req.org.id);
  const byTeam = [{ id: null, name: "No team" }, ...teams].map((team) => {
    const rows = active.filter((t) => (t.teamId || null) === team.id);
    return {
      teamId: team.id,
      name: team.name,
      open: rows.length,
      unassigned: rows.filter((t) => !t.assignedAgentId).length,
      atRisk: rows.filter((t) => state(t) === "at_risk").length,
      breached: rows.filter((t) => state(t) === "breached").length,
    };
  }).filter((r) => r.teamId !== null || r.open);
  const agents = orgAgents(req.org.id)
    .filter((a) => a.status === 1)
    .map((a) => ({ id: a.id, name: a.name, presence: a.presence || "offline", seatType: a.seatType, capacity: a.capacity, open: active.filter((t) => t.assignedAgentId === a.id).length, lastSeenAt: a.lastSeenAt }));
  res.json({
    open: active.length,
    unassigned: active.filter((t) => !t.assignedAgentId).length,
    atRisk: active.filter((t) => state(t) === "at_risk").length,
    breached: active.filter((t) => state(t) === "breached").length,
    pending: orgTickets(req.org.id).filter((t) => t.status === "pending").length,
    waitingOnUs: active.filter((t) => t.lastCustomerMessageAt && (!t.lastAgentReplyAt || t.lastCustomerMessageAt > t.lastAgentReplyAt)).length,
    agentsOnline: agents.filter((a) => a.presence === "online").length,
    byTeam,
    agents,
    solvedToday: orgTickets(req.org.id).filter((t) => t.solvedAt && DONE_STATUSES.includes(t.status) && Date.now() - new Date(t.solvedAt).getTime() < DAY).length,
  });
});

module.exports = router;
