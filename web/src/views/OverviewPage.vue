<template>
  <div>
    <div class="d-flex align-items-center flex-wrap mb-3">
      <h1 class="h5 mb-0 mr-3">Overview</h1>
      <b-button-group size="sm">
        <b-button
          v-for="p in presets"
          :key="p.key"
          :variant="period === p.key ? 'primary' : 'outline-primary'"
          @click="period = p.key"
        >{{ p.label }}</b-button>
      </b-button-group>
    </div>

    <div v-if="!data" class="text-center text-muted my-5"><b-spinner small class="mr-2"></b-spinner>Loading…</div>
    <template v-else>
      <div class="sr-overline mb-2">Right now</div>
      <div class="stats mb-4">
        <router-link v-for="s in nowStats" :key="s.label" :to="s.to" class="stat sr-card">
          <div class="stat-value" :class="{ 'text-overdue': s.alert && s.value }">{{ s.value }}</div>
          <div class="sr-meta">{{ s.label }}</div>
        </router-link>
      </div>

      <div class="sr-overline mb-2">{{ periodLabel }}</div>
      <div class="stats mb-4">
        <div v-for="s in periodStats" :key="s.label" class="stat sr-card">
          <div class="stat-value">{{ s.value }}</div>
          <div class="sr-meta">{{ s.label }}</div>
        </div>
      </div>

      <b-row>
        <b-col lg="7" class="mb-3">
          <div class="sr-card p-3 h-100">
            <div class="sr-overline mb-2">Open SRs by disposition</div>
            <div v-for="p in funnels" :key="p.id" class="mb-3">
              <div class="small font-weight-bold mb-1">{{ p.name }} <span class="sr-meta">· {{ p.openTickets }} open</span></div>
              <div v-for="s in p.openStages" :key="s.id" class="bar-row">
                <router-link :to="{ path: '/tickets', query: { pipeline: p.slug, stage: s.id } }" class="bar-label small text-truncate">{{ s.name }}</router-link>
                <div class="bar-track">
                  <div class="bar" :style="{ width: barWidth(s.openTickets, p.openTickets), background: s.color }"></div>
                </div>
                <span class="small text-muted bar-count">{{ s.openTickets }}</span>
              </div>
            </div>
          </div>
        </b-col>
        <b-col lg="5" class="mb-3">
          <div class="sr-card p-3 h-100">
            <div class="sr-overline mb-2">Agents</div>
            <b-table :items="agentRows" :fields="agentFields" small borderless class="mb-0">
              <template #cell(name)="{ item }">
                <router-link :to="{ path: '/tickets', query: { assignee: String(item.agentId) } }">{{ item.name }}</router-link>
              </template>
            </b-table>
          </div>
        </b-col>
      </b-row>
    </template>
  </div>
</template>

<script>
import { srApi, srState, loadPipelines, onTicketsChanged, PERIOD_PRESETS, presetRange } from "@/services/srTickets";

export default {
  name: "OverviewPage",
  data() {
    return {
      period: "today",
      presets: PERIOD_PRESETS,
      data: null,
      agentFields: [
        { key: "name", label: "Agent" },
        { key: "open", label: "Open" },
        { key: "closed", label: "Closed" },
        { key: "won", label: "Resolved" },
      ],
    };
  },
  computed: {
    periodLabel() {
      return PERIOD_PRESETS.find((p) => p.key === this.period).label;
    },
    nowStats() {
      const t = this.data.totals;
      return [
        { label: "Open", value: t.open, to: "/tickets" },
        { label: "Unassigned", value: t.unassigned, to: { path: "/tickets", query: { assignee: "unassigned" } }, alert: true },
        { label: "Follow-ups overdue", value: t.followUpsOverdue, to: { path: "/tickets", query: { followUp: "overdue", sort: "followUp" } }, alert: true },
        { label: "SLA breached", value: t.slaBreached, to: { path: "/tickets", query: { sort: "sla" } }, alert: true },
      ];
    },
    periodStats() {
      const t = this.data.totals;
      return [
        { label: "Created", value: t.created },
        { label: "Closed", value: t.closed },
        { label: "Resolved", value: t.won },
        { label: "Unresolved", value: t.lost },
      ];
    },
    funnels() {
      return srState.pipelines.map((p) => ({ ...p, openStages: p.stages.filter((s) => s.outcome === "open") }));
    },
    agentRows() {
      return this.data.agents.filter((a) => a.status === 1 || a.open || a.closed).sort((a, b) => b.open - a.open || b.closed - a.closed);
    },
  },
  watch: {
    period() {
      this.load();
    },
  },
  created() {
    this.load();
    this.stopListening = onTicketsChanged(() => this.load());
  },
  beforeDestroy() {
    this.stopListening();
  },
  methods: {
    async load() {
      loadPipelines({ force: true }).catch(() => {});
      try {
        const { data } = await srApi.analytics(presetRange(this.period));
        this.data = data;
      } catch (e) {
        // toasted by the interceptor
      }
    },
    barWidth(n, total) {
      return total ? `${Math.max(2, Math.round((n / total) * 100))}%` : "0";
    },
  },
};
</script>

<style scoped>
.stats {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 12px;
}
.stat {
  display: block;
  padding: 12px 14px;
  color: inherit;
}
a.stat:hover {
  text-decoration: none;
  border-color: var(--sr-accent);
}
.stat-value {
  font-size: 24px;
  font-weight: 700;
  line-height: 1.2;
}
.bar-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.bar-label {
  width: 140px;
  flex-shrink: 0;
  color: var(--sr-ink);
}
.bar-track {
  flex: 1;
  height: 8px;
  background: var(--sr-bg);
  border-radius: 4px;
  overflow: hidden;
}
.bar {
  height: 100%;
  border-radius: 4px;
}
.bar-count {
  width: 28px;
  text-align: right;
}
</style>
