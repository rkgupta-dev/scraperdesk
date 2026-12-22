<template>
  <!-- The team lead's live board (RP6): the backlog, at-risk and breached
       SRs per team, and who's online with how much on their plate. -->
  <div>
    <page-header title="Live" subtitle="Updates as SRs change.">
      <span class="live-dot" :class="{ on: live.connected }" aria-hidden="true"></span>
      <span class="sr-meta">{{ live.connected ? "Live" : "Refreshing every 30 s" }}</span>
    </page-header>
    <div v-if="data" class="tiles">
      <router-link v-for="t in tiles" :key="t.key" :to="t.to" class="sr-card tile" :class="`tone-${t.tone}`">
        <span class="tile-num sr-num">{{ t.value }}</span>
        <span class="tile-label">{{ t.label }}</span>
      </router-link>
    </div>
    <div v-if="data" class="live-grid">
      <section class="sr-card" aria-labelledby="live-teams">
        <h2 id="live-teams" class="block-title">Teams</h2>
        <b-table :items="data.byTeam" :fields="teamFields" small class="mb-0">
          <template #cell(breached)="{ item }"><span :class="{ 'text-danger font-weight-bold': item.breached }">{{ item.breached }}</span></template>
          <template #cell(atRisk)="{ item }"><span :class="{ 'text-warning font-weight-bold': item.atRisk }">{{ item.atRisk }}</span></template>
        </b-table>
      </section>
      <section class="sr-card" aria-labelledby="live-agents">
        <h2 id="live-agents" class="block-title">Agents</h2>
        <b-table :items="agentsSorted" :fields="agentFields" small class="mb-0">
          <template #cell(name)="{ item }">
            <span class="presence-dot" :class="`is-${item.presence}`" :title="item.presence"></span>{{ item.name }}
            <b-badge v-if="item.seatType === 'light'" variant="light" class="ml-1">Light</b-badge>
          </template>
          <template #cell(open)="{ item }">
            <span class="sr-num">{{ item.open }}</span><span v-if="item.capacity" class="text-muted"> / {{ item.capacity }}</span>
          </template>
          <template #cell(lastSeenAt)="{ item }">{{ item.lastSeenAt ? formatRelativeTime(item.lastSeenAt) : "—" }}</template>
        </b-table>
      </section>
    </div>
  </div>
</template>

<script>
import PageHeader from "@/components/ui/PageHeader.vue";
import { srApi, formatRelativeTime } from "@/services/srTickets";
import { liveState, onLive } from "@/services/live";

const ORDER = { online: 0, away: 1, offline: 2 };

export default {
  name: "LivePage",
  components: { PageHeader },
  data() {
    return {
      data: null,
      live: liveState,
      teamFields: [
        { key: "name", label: "Team" },
        { key: "open", label: "Open" },
        { key: "unassigned", label: "Unassigned" },
        { key: "atRisk", label: "At risk" },
        { key: "breached", label: "Breached" },
      ],
      agentFields: [
        { key: "name", label: "Agent" },
        { key: "open", label: "Open SRs" },
        { key: "lastSeenAt", label: "Last active" },
      ],
    };
  },
  computed: {
    tiles() {
      const d = this.data;
      const list = (query) => ({ path: "/dashboard/tickets", query: { status: "active", ...query } });
      return [
        { key: "open", label: "Open", value: d.open, tone: "primary", to: list({}) },
        { key: "unassigned", label: "Unassigned", value: d.unassigned, tone: d.unassigned ? "warning" : "quiet", to: list({ assignee: "unassigned" }) },
        { key: "atRisk", label: "SLA at risk", value: d.atRisk, tone: d.atRisk ? "warning" : "quiet", to: list({ sla: "at_risk", sort: "sla" }) },
        { key: "breached", label: "SLA breached", value: d.breached, tone: d.breached ? "danger" : "quiet", to: list({ sla: "breached", sort: "sla" }) },
        { key: "waiting", label: "Waiting on us", value: d.waitingOnUs, tone: "quiet", to: list({}) },
        { key: "online", label: "Agents online", value: d.agentsOnline, tone: "success", to: "/dashboard/live" },
        { key: "solved", label: "Solved (24 h)", value: d.solvedToday, tone: "quiet", to: { path: "/dashboard/tickets", query: { status: "done" } } },
      ];
    },
    agentsSorted() {
      return this.data.agents.slice().sort((a, b) => ORDER[a.presence] - ORDER[b.presence] || b.open - a.open);
    },
  },
  created() {
    this.load();
    this.timer = setInterval(this.load, 30000);
    const soon = () => {
      clearTimeout(this.t);
      this.t = setTimeout(this.load, 800);
    };
    this.offs = [onLive("ticket", soon), onLive("presence", soon)];
  },
  beforeDestroy() {
    clearInterval(this.timer);
    clearTimeout(this.t);
    this.offs.forEach((off) => off());
  },
  methods: {
    formatRelativeTime,
    async load() {
      try {
        const { data } = await srApi.liveReport({ suppressErrorToast: true });
        this.data = data;
      } catch (e) {
        // keep the last numbers
      }
    },
  },
};
</script>

<style scoped>
.live-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--sr-gray-400);
}
.live-dot.on {
  background: var(--sr-success);
  box-shadow: 0 0 0 4px var(--sr-success-bg);
}
.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: var(--sr-space-3);
  margin-bottom: var(--sr-space-5);
}
.tile {
  display: flex;
  flex-direction: column;
  padding: var(--sr-space-4);
  color: var(--sr-text);
}
.tile:hover {
  color: var(--sr-text);
  text-decoration: none;
  border-color: var(--sr-border-strong);
}
.tile-num {
  font-size: var(--sr-text-2xl, 28px);
  font-weight: var(--sr-weight-semibold);
  line-height: 1.1;
}
.tile-label {
  font-size: var(--sr-text-sm);
  color: var(--sr-text-muted);
}
.tone-danger .tile-num {
  color: var(--sr-danger);
}
.tone-warning .tile-num {
  color: var(--sr-warning);
}
.tone-primary .tile-num {
  color: var(--sr-primary);
}
.tone-success .tile-num {
  color: var(--sr-success);
}
.live-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(360px, 1fr));
  gap: var(--sr-space-4);
}
.block-title {
  margin: 0;
  padding: var(--sr-space-3) var(--sr-space-4);
  font-size: var(--sr-text-base);
  font-weight: var(--sr-weight-semibold);
  border-bottom: 1px solid var(--sr-border);
}
.presence-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 6px;
  border-radius: 50%;
  background: var(--sr-gray-400);
}
.presence-dot.is-online {
  background: var(--sr-success);
}
.presence-dot.is-away {
  background: var(--sr-warning);
}
@media (max-width: 575.98px) {
  .live-grid {
    grid-template-columns: 1fr;
  }
}
</style>
