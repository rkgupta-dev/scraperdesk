<template>
  <div class="overview">
    <!-- Header: greeting, today's date, period -->
    <header class="ov-head">
      <div class="ov-head-text">
        <h1 class="sr-page-title">Overview</h1>
        <p class="ov-sub">{{ greeting }}<template v-if="firstName">, {{ firstName }}</template>. Here's your desk for {{ todayLabel }}.</p>
      </div>
      <segmented-control v-model="period" :options="periodOptions" label="Period"></segmented-control>
    </header>

    <!-- Loading: the page's shape -->
    <template v-if="!data">
      <div class="kpis mb-4">
        <div v-for="n in 4" :key="n" class="sr-card kpi">
          <b-skeleton type="avatar" width="36px" height="36px"></b-skeleton>
          <span class="kpi-text">
            <b-skeleton width="36px" height="22px"></b-skeleton>
            <b-skeleton width="70%" class="mt-1 mb-0"></b-skeleton>
          </span>
        </div>
      </div>
      <div class="sr-card p-4 mb-4"><b-skeleton-img no-aspect height="120px"></b-skeleton-img></div>
    </template>

    <template v-else>
      <!-- Right now: what needs the team -->
      <div class="ov-label">Right now</div>
      <div class="kpis mb-4">
        <router-link
          v-for="s in nowStats"
          :key="s.label"
          :to="s.to"
          class="sr-card kpi kpi-link"
          :class="{ 'is-alert': s.alert && s.value }"
        >
          <span class="kpi-icon" :class="`tone-${s.value || !s.alert ? s.tone : 'green'}`">
            <app-icon :name="s.icon" :size="18"></app-icon>
          </span>
          <span class="kpi-text">
            <span class="kpi-value sr-num">{{ s.value }}</span>
            <span class="kpi-label">{{ s.label }}</span>
          </span>
          <span
            v-if="s.alert"
            class="kpi-note"
            :class="s.value ? 'is-bad' : 'is-good'"
            :title="s.value ? 'Needs attention' : 'All clear'"
          >
            <app-icon :name="s.value ? 'triangle-alert' : 'check'" :size="12"></app-icon>
            <span class="sr-visually-hidden">{{ s.value ? "Needs attention" : "All clear" }}</span>
          </span>
          <app-icon v-else name="arrow-right" :size="16" class="kpi-go"></app-icon>
        </router-link>
      </div>

      <!-- The period: activity and how SRs closed -->
      <section class="sr-card activity mb-4">
        <div class="activity-head">
          <div>
            <h2 class="ov-title">Activity</h2>
            <div class="sr-meta">{{ periodLabel }}</div>
          </div>
        </div>
        <div class="activity-body">
          <div class="activity-stats">
            <div v-for="s in periodStats" :key="s.label" class="act">
              <span class="act-icon" :class="`tone-${s.tone}`"><app-icon :name="s.icon" :size="16"></app-icon></span>
              <div>
                <div class="act-value sr-num">{{ s.value }}</div>
                <div class="act-label">{{ s.label }}</div>
              </div>
            </div>
          </div>

          <div class="rate">
            <div class="rate-top">
              <span class="act-label">Resolution rate</span>
              <span class="rate-value sr-num">{{ resolution.rate === null ? "—" : `${resolution.rate}%` }}</span>
            </div>
            <div class="rate-bar" role="img" :aria-label="resolution.aria">
              <span v-for="seg in resolution.segments" :key="seg.key" :class="`seg-${seg.key}`" :style="{ width: seg.width }"></span>
            </div>
            <div class="rate-legend">
              <span v-for="seg in resolution.legend" :key="seg.key"><i :class="`dot seg-${seg.key}`"></i>{{ seg.label }} {{ seg.value }}</span>
            </div>
            <div v-if="resolution.rate === null" class="sr-meta mt-1">Nothing closed {{ periodLabel.toLowerCase() === "today" ? "today" : "in this period" }} yet.</div>
          </div>
        </div>
      </section>

      <div class="ov-grid">
        <!-- Open SRs, funnel by funnel -->
        <section class="sr-card panel">
          <div class="panel-head">
            <h2 class="ov-title">Open SRs by funnel</h2>
            <router-link to="/dashboard/tickets" class="panel-link">All SRs<app-icon name="arrow-right" :size="14"></app-icon></router-link>
          </div>
          <div v-if="!funnels.length" class="panel-empty sr-meta">No funnels yet.</div>
          <div v-for="p in funnels" :key="p.id" class="funnel">
            <div class="funnel-top">
              <router-link :to="{ path: '/dashboard/tickets', query: { pipeline: p.slug } }" class="funnel-name">{{ p.name }}</router-link>
              <span class="funnel-count sr-num">{{ p.openTickets || 0 }} open</span>
            </div>
            <div class="stack" role="img" :aria-label="stackLabel(p)">
              <span
                v-for="s in p.openStages.filter((x) => x.openTickets)"
                :key="s.id"
                :style="{ width: barWidth(s.openTickets, p.openTickets), background: s.color }"
                :title="`${s.name}: ${s.openTickets}`"
              ></span>
              <span v-if="!p.openTickets" class="stack-empty"></span>
            </div>
            <div class="legend">
              <router-link
                v-for="s in p.openStages"
                :key="s.id"
                :to="{ path: '/dashboard/tickets', query: { pipeline: p.slug, stage: s.id } }"
                class="legend-item"
                :class="{ 'is-zero': !s.openTickets }"
              >
                <i class="dot" :style="{ background: s.color }"></i>{{ s.name }}<b class="sr-num">{{ s.openTickets }}</b>
              </router-link>
            </div>
          </div>
        </section>

        <!-- Agents: who holds what -->
        <section class="sr-card panel">
          <div class="panel-head">
            <h2 class="ov-title">Agents</h2>
            <router-link to="/dashboard/agents" class="panel-link">Team<app-icon name="arrow-right" :size="14"></app-icon></router-link>
          </div>
          <div v-if="!agentRows.length" class="panel-empty sr-meta">No agents yet.</div>
          <router-link
            v-for="a in agentRows"
            :key="a.agentId"
            :to="{ path: '/dashboard/tickets', query: { assignee: String(a.agentId) } }"
            class="agent"
            :class="{ 'is-inactive': a.status !== 1 }"
          >
            <span class="agent-avatar" aria-hidden="true">{{ initials(a.name) }}</span>
            <span class="agent-main">
              <span class="agent-top">
                <span class="agent-name text-truncate">{{ a.name }}</span>
                <span class="agent-open sr-num">{{ a.open }} open</span>
              </span>
              <span class="load"><span :style="{ width: barWidth(a.open, maxOpen) }"></span></span>
              <span class="agent-meta">{{ a.closed }} closed · {{ a.won }} resolved</span>
            </span>
          </router-link>
        </section>
      </div>
    </template>
  </div>
</template>

<script>
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import { srApi, srState, loadPipelines, onTicketsChanged, PERIOD_PRESETS, presetRange, formatTime } from "@/services/srTickets";

export default {
  name: "OverviewPage",
  components: { SegmentedControl },
  data() {
    return {
      period: "today",
      data: null,
    };
  },
  computed: {
    periodOptions() {
      return PERIOD_PRESETS.map((p) => ({ value: p.key, label: p.label }));
    },
    periodLabel() {
      return PERIOD_PRESETS.find((p) => p.key === this.period).label;
    },
    firstName() {
      const user = this.$store.getters.getLoggedInUser;
      return user && user.name ? String(user.name).trim().split(/\s+/)[0] : "";
    },
    // In the org's timezone, like every other time on the desk
    greeting() {
      const h = Number(formatTime(new Date(), "H"));
      return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    },
    todayLabel() {
      return formatTime(new Date(), "dddd, D MMMM");
    },
    nowStats() {
      const t = this.data.totals;
      return [
        { label: "Open SRs", value: t.open, icon: "ticket", tone: "blue", to: "/dashboard/tickets" },
        {
          label: "Unassigned",
          value: t.unassigned,
          icon: "user-x",
          tone: "orange",
          alert: true,
          to: { path: "/dashboard/tickets", query: { assignee: "unassigned" } },
        },
        {
          label: "Follow-ups overdue",
          value: t.followUpsOverdue,
          icon: "alarm-clock",
          tone: "red",
          alert: true,
          to: { path: "/dashboard/tickets", query: { followUp: "overdue", sort: "followUp" } },
        },
        { label: "SLA breached", value: t.slaBreached, icon: "timer", tone: "purple", alert: true, to: { path: "/dashboard/tickets", query: { sort: "sla" } } },
      ];
    },
    periodStats() {
      const t = this.data.totals;
      return [
        { label: "Created", value: t.created, icon: "plus", tone: "blue" },
        { label: "Closed", value: t.closed, icon: "check", tone: "purple" },
        { label: "Resolved", value: t.won, icon: "circle-check", tone: "green" },
        { label: "Unresolved", value: t.lost, icon: "circle-x", tone: "red" },
      ];
    },
    // Of the SRs closed in the period: resolved / unresolved / closed otherwise
    resolution() {
      const t = this.data.totals;
      const closed = t.closed || 0;
      const other = Math.max(0, t.closedOther != null ? t.closedOther : closed - t.won - t.lost);
      const parts = [
        { key: "won", label: "Resolved", value: t.won || 0 },
        { key: "lost", label: "Unresolved", value: t.lost || 0 },
        { key: "other", label: "Other", value: other },
      ];
      return {
        rate: closed ? Math.round(((t.won || 0) / closed) * 100) : null,
        segments: closed ? parts.filter((p) => p.value).map((p) => ({ ...p, width: `${(p.value / closed) * 100}%` })) : [],
        legend: parts,
        aria: closed ? parts.map((p) => `${p.label} ${p.value}`).join(", ") : "Nothing closed",
      };
    },
    funnels() {
      return srState.pipelines.map((p) => ({ ...p, openStages: p.stages.filter((s) => s.outcome === "open") }));
    },
    agentRows() {
      return this.data.agents.filter((a) => a.status === 1 || a.open || a.closed).sort((a, b) => b.open - a.open || b.closed - a.closed);
    },
    maxOpen() {
      return Math.max(1, ...this.agentRows.map((a) => a.open));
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
      return total && n ? `${Math.max(3, Math.round((n / total) * 100))}%` : "0";
    },
    stackLabel(p) {
      const parts = p.openStages.filter((s) => s.openTickets).map((s) => `${s.name} ${s.openTickets}`);
      return parts.length ? `${p.name}: ${parts.join(", ")}` : `${p.name}: nothing open`;
    },
    initials(name) {
      const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
      return ((parts[0] || "")[0] || "").concat((parts[1] || "")[0] || "").toUpperCase() || "?";
    },
  },
};
</script>

<style scoped>
/* ---- Header ---- */
.ov-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--sr-space-4);
  margin-bottom: var(--sr-space-6);
}
.ov-head-text {
  min-width: 0;
}
.ov-sub {
  margin: var(--sr-space-1) 0 0;
  font-size: 15px;
  color: var(--sr-text-secondary);
}
.ov-label {
  margin-bottom: var(--sr-space-3);
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-medium);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--sr-text-muted);
}
.ov-title {
  margin: 0;
  font-size: 17px;
  font-weight: var(--sr-weight-medium);
  letter-spacing: -0.01em;
  color: var(--sr-text);
}

/* ---- Tones (icon tiles) ---- */
.tone-blue {
  color: var(--sr-tone-blue);
  background: var(--sr-tone-blue-bg);
}
.tone-orange {
  color: var(--sr-tone-orange);
  background: var(--sr-tone-orange-bg);
}
.tone-red {
  color: var(--sr-tone-red);
  background: var(--sr-tone-red-bg);
}
.tone-purple {
  color: var(--sr-tone-purple);
  background: var(--sr-tone-purple-bg);
}
.tone-green {
  color: var(--sr-tone-green);
  background: var(--sr-tone-green-bg);
}

/* ---- KPI cards: compact, one row each ---- */
.kpis {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: var(--sr-space-3);
}
.kpi {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  color: inherit;
}
.kpi-link {
  transition: border-color var(--sr-duration) var(--sr-ease), box-shadow var(--sr-duration) var(--sr-ease);
}
.kpi-link:hover {
  color: inherit;
  text-decoration: none;
  border-color: var(--sr-border-strong);
  box-shadow: var(--sr-shadow-sm);
}
.kpi-link:focus-visible {
  outline: 2px solid var(--sr-primary);
  outline-offset: 2px;
}
.kpi-icon {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: var(--sr-radius-sm);
}
.kpi-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}
.kpi-value {
  font-family: var(--sr-font-display);
  font-size: 22px;
  font-weight: 400;
  line-height: 1.15;
  color: var(--sr-heading);
}
.kpi.is-alert .kpi-value {
  color: var(--sr-danger);
}
.kpi-label {
  font-size: var(--sr-text-sm);
  line-height: 1.3;
  color: var(--sr-text-secondary);
}
/* Status dot: needs attention / clear */
.kpi-note {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
}
.kpi-note.is-bad {
  color: var(--sr-danger);
  background: var(--sr-danger-bg);
}
.kpi-note.is-good {
  color: var(--sr-success);
  background: var(--sr-success-bg);
}
.kpi-go {
  flex-shrink: 0;
  color: var(--sr-text-disabled);
  transition: color var(--sr-duration) var(--sr-ease), transform var(--sr-duration) var(--sr-ease);
}
.kpi-link:hover .kpi-go {
  color: var(--sr-text-secondary);
  transform: translateX(2px);
}

/* ---- Activity ---- */
.activity {
  overflow: hidden;
}
.activity-head {
  padding: 18px 20px 0;
}
.activity-body {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: var(--sr-space-6);
  align-items: center;
  padding: 16px 20px 20px;
}
.activity-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.act {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 4px 16px;
}
.act:first-child {
  padding-left: 0;
}
.act + .act {
  border-left: 1px solid var(--sr-border);
}
.act-icon {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: var(--sr-radius-sm);
}
.act-value {
  font-family: var(--sr-font-display);
  font-size: 24px;
  line-height: 1.15;
  color: var(--sr-heading);
}
.act-label {
  font-size: var(--sr-text-sm);
  color: var(--sr-text-muted);
}
.rate {
  padding: 14px 16px;
  background: var(--sr-surface-2);
  border-radius: var(--sr-radius);
}
.rate-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}
.rate-value {
  font-family: var(--sr-font-display);
  font-size: 22px;
  color: var(--sr-heading);
}
.rate-bar {
  display: flex;
  gap: 2px;
  height: 8px;
  margin: 8px 0 10px;
  overflow: hidden;
  background: var(--sr-gray-200);
  border-radius: var(--sr-radius-pill);
}
.rate-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  font-size: var(--sr-text-xs);
  color: var(--sr-text-secondary);
}
.seg-won {
  background: var(--sr-tone-green);
}
.seg-lost {
  background: var(--sr-tone-red);
}
.seg-other {
  background: var(--sr-gray-400);
}
.dot {
  display: inline-block;
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  margin-right: 6px;
  border-radius: 50%;
}

/* ---- Funnels and agents ---- */
.ov-grid {
  display: grid;
  grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
  gap: var(--sr-space-4);
  align-items: start;
}
.panel {
  padding: 18px 20px 8px;
}
.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.panel-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-medium);
}
.panel-link:hover {
  text-decoration: none;
}
.panel-empty {
  padding: 16px 0 20px;
}

.funnel {
  padding: 14px 0;
}
.funnel + .funnel {
  border-top: 1px solid var(--sr-border);
}
.funnel-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.funnel-name {
  font-size: 15px;
  font-weight: var(--sr-weight-medium);
  color: var(--sr-text);
}
.funnel-name:hover {
  color: var(--sr-primary);
  text-decoration: none;
}
.funnel-count {
  flex-shrink: 0;
  font-size: var(--sr-text-sm);
  color: var(--sr-text-muted);
}
.stack {
  display: flex;
  gap: 2px;
  height: 10px;
  overflow: hidden;
  background: var(--sr-gray-100);
  border-radius: var(--sr-radius-pill);
}
.stack span {
  height: 100%;
}
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  margin-top: 10px;
}
.legend-item {
  display: inline-flex;
  align-items: center;
  font-size: var(--sr-text-sm);
  color: var(--sr-text-secondary);
}
.legend-item b {
  margin-left: 6px;
  font-weight: var(--sr-weight-medium);
  color: var(--sr-text);
}
.legend-item:hover {
  color: var(--sr-text);
  text-decoration: none;
}
.legend-item.is-zero {
  color: var(--sr-text-disabled);
}
.legend-item.is-zero b {
  color: var(--sr-text-disabled);
}

.agent {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0 -10px;
  padding: 10px;
  color: inherit;
  border-radius: var(--sr-radius);
  transition: background-color var(--sr-duration) var(--sr-ease);
}
.agent:hover {
  color: inherit;
  text-decoration: none;
  background: var(--sr-hover);
}
.agent + .agent {
  margin-top: 2px;
}
.agent-avatar {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-medium);
  color: var(--sr-primary);
  background: var(--sr-primary-soft);
  border-radius: 50%;
}
.agent-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}
.agent-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.agent-name {
  font-size: var(--sr-text-base);
  font-weight: var(--sr-weight-medium);
}
.agent-open {
  flex-shrink: 0;
  font-size: var(--sr-text-sm);
  color: var(--sr-text-secondary);
}
.load {
  display: block;
  height: 6px;
  margin: 6px 0 4px;
  overflow: hidden;
  background: var(--sr-gray-100);
  border-radius: var(--sr-radius-pill);
}
.load span {
  display: block;
  height: 100%;
  background: var(--sr-primary);
  border-radius: var(--sr-radius-pill);
}
.agent-meta {
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
}
.agent.is-inactive {
  opacity: 0.55;
}

/* ---- Smaller screens ---- */
@media (max-width: 1199.98px) {
  .activity-body {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 991.98px) {
  .ov-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 575.98px) {
  .activity-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: 12px;
  }
  .act:nth-child(3) {
    padding-left: 0;
    border-left: 0;
  }
  .kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--sr-space-2);
  }
  .kpi {
    gap: 10px;
    padding: 10px 12px;
  }

}
</style>
