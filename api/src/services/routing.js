// Teams and assignment (PRD R1–R5).
//
// A team maps to funnels and channels; a new SR goes to the team that
// matches both, else the funnel, else the channel. Its assignment mode:
//   manual        nobody is picked
//   round_robin   the next online member after the last one picked
//   least_loaded  the online member with the fewest active SRs
// Members at their capacity (agent.capacity active SRs) are skipped (R3), and
// members whose skills match the SR's tags or language are preferred (R4).
const { db } = require("../db");
const { isActive } = require("../model");

function orgTeams(orgId) {
  return db().teams.filter((t) => t.orgId === orgId);
}

function teamForTicket(ticket) {
  const teams = orgTeams(ticket.orgId);
  const byPipeline = (t) => (t.pipelineIds || []).includes(ticket.pipelineId);
  const byChannel = (t) => (t.channels || []).includes(ticket.channel);
  return teams.find((t) => byPipeline(t) && byChannel(t)) || teams.find(byPipeline) || teams.find(byChannel) || null;
}

function activeLoad(agentId) {
  return db().tickets.filter((t) => t.assignedAgentId === agentId && isActive(t)).length;
}

function teamLeads(team) {
  return (team && team.leadIds ? team.leadIds : []).map((id) => db().agents.find((a) => a.id === id)).filter((a) => a && a.status === 1);
}

// Who could take it now: active, full seat, online, under capacity.
function candidates(team, ticket, { exclude = [] } = {}) {
  const wanted = new Set([...(ticket.tags || []), ticket.language].filter(Boolean).map((s) => String(s).toLowerCase()));
  const list = (team.memberIds || [])
    .map((id) => db().agents.find((a) => a.id === id))
    .filter((a) => a && a.orgId === ticket.orgId && a.status === 1 && a.seatType !== "light" && a.presence === "online" && !exclude.includes(a.id))
    .filter((a) => !a.capacity || activeLoad(a.id) < a.capacity);
  const skilled = list.filter((a) => (a.skills || []).some((s) => wanted.has(String(s).toLowerCase())));
  return skilled.length ? skilled : list;
}

// The agent to give `ticket` to, or null (manual team, nobody online, all full).
function pickAgent(team, ticket, opts) {
  if (!team || !team.assignmentMode || team.assignmentMode === "manual") return null;
  const list = candidates(team, ticket, opts);
  if (!list.length) return null;
  if (team.assignmentMode === "least_loaded") {
    return list.map((a) => ({ a, load: activeLoad(a.id) })).sort((x, y) => x.load - y.load || x.a.id - y.a.id)[0].a;
  }
  // round_robin, in the team's member order
  const order = (team.memberIds || []).filter((id) => list.some((a) => a.id === id));
  const lastIdx = order.indexOf(team.lastAssignedAgentId);
  const nextId = order[(lastIdx + 1) % order.length];
  return list.find((a) => a.id === nextId);
}

// Sets ticket.teamId (when it has none) and, for an unassigned SR, picks an
// agent. Returns the agent picked, or null. The caller logs and saves.
function route(ticket, opts = {}) {
  if (!ticket.teamId) {
    const team = teamForTicket(ticket);
    if (team) ticket.teamId = team.id;
  }
  if (ticket.assignedAgentId || !ticket.teamId) return null;
  const team = db().teams.find((t) => t.id === ticket.teamId);
  const agent = pickAgent(team, ticket, opts);
  if (!agent) return null;
  ticket.assignedAgentId = agent.id;
  team.lastAssignedAgentId = agent.id;
  return agent;
}

module.exports = { orgTeams, teamForTicket, activeLoad, teamLeads, pickAgent, route };
