<template>
  <div class="analytics-page">
    <page-header title="Analytics" :subtitle="subtitle">
      <b-dropdown variant="outline-secondary" right :disabled="!report" no-caret>
        <template #button-content><app-icon name="download" :size="16"></app-icon>Export</template>
        <b-dropdown-header>CSV for this period</b-dropdown-header>
        <b-dropdown-item-button @click="exportTrend">Trend</b-dropdown-item-button>
        <b-dropdown-item-button @click="exportFunnels">Funnels</b-dropdown-item-button>
        <b-dropdown-item-button @click="exportAgents">Agents</b-dropdown-item-button>
        <b-dropdown-item-button @click="exportFlow">Dispositions</b-dropdown-item-button>
        <b-dropdown-item-button @click="exportReasons">Close reasons</b-dropdown-item-button>
      </b-dropdown>
      <icon-button icon="refresh-cw" label="Refresh" variant="outline-secondary" :disabled="loading" @click="load"></icon-button>
    </page-header>

    <!-- ---- Filters (in the URL, so a view is linkable) ---- -->
    <div class="toolbar">
      <b-form-select :value="period" :options="periodOptions" aria-label="Period" class="period-select" @change="setPeriod"></b-form-select>
      <template v-if="period === 'custom'">
        <b-form-input :value="range.from" type="date" :max="range.to" aria-label="From" class="date-input" @change="setDates({ from: $event })"></b-form-input>
        <span class="sr-meta">to</span>
        <b-form-input :value="range.to" type="date" :min="range.from" :max="today" aria-label="To" class="date-input" @change="setDates({ to: $event })"></b-form-input>
      </template>
      <b-form-select :value="$route.query.pipeline || null" :options="pipelineOptions" aria-label="Funnel" class="funnel-select" @change="setQuery({ pipeline: $event })"></b-form-select>
      <b-spinner v-if="loading && report" small class="text-muted" label="Updating"></b-spinner>
    </div>

    <div v-if="!report && loading" class="text-center text-muted my-5"><b-spinner small class="mr-2"></b-spinner>Loading…</div>
    <empty-state v-else-if="!report" class="sr-card" icon="circle-alert" title="Couldn't load analytics" description="Check your connection and try again.">
      <b-button variant="outline-secondary" @click="load">Try again</b-button>
    </empty-state>

    <div v-else :class="{ stale: loading }">
      <!-- ---- KPIs ---- -->
      <section class="kpis mb-4" aria-label="Summary">
        <div v-for="k in kpis" :key="k.label" class="kpi sr-card">
          <div class="kpi-head">
            <span class="kpi-icon" :style="{ color: k.tone, background: k.toneBg }" aria-hidden="true"><app-icon :name="k.icon" :size="16"></app-icon></span>
            <span class="sr-meta">{{ k.label }}</span>
          </div>
          <div class="kpi-value sr-num">{{ k.value }}</div>
          <div class="sr-meta kpi-sub">{{ k.sub }}</div>
        </div>
      </section>

      <!-- ---- Trend ---- -->
      <section class="sr-card mb-4">
        <div class="sr-card-header">
          <h2 class="sr-card-title">{{ trendMode === "volume" ? "Created vs closed" : "Open backlog" }}</h2>
          <span class="sr-meta">{{ report.bucket === "week" ? "per week" : "per day" }}</span>
          <segmented-control v-model="trendMode" :options="trendModes" label="Trend" class="ml-auto"></segmented-control>
        </div>
        <div class="sr-card-body">
          <trend-chart
            :points="report.trend"
            :series="trendSeries"
            :bucket="report.bucket"
            :caption="trendMode === 'volume' ? 'SRs created and closed' : 'Open SRs at the end of each period'"
          ></trend-chart>
        </div>
      </section>

      <b-row>
        <!-- ---- Funnels ---- -->
        <b-col v-if="!report.pipeline" xl="7" class="mb-4">
          <section class="sr-card h-100">
            <div class="sr-card-header"><h2 class="sr-card-title">Funnels</h2></div>
            <b-table :items="report.funnels" :fields="funnelFields" small responsive sort-icon-left class="mb-0" primary-key="pipelineId">
              <template #cell(name)="{ item }">
                <a href="#" @click.prevent="setQuery({ pipeline: item.slug })">{{ item.name }}</a>
              </template>
              <template #cell(resolutionRate)="{ value }">{{ percent(value) }}</template>
              <template #cell(resolution)="{ value }">{{ duration(value.medianMs) }}</template>
              <template #cell(firstResponse)="{ value }">{{ duration(value.medianMs) }}</template>
              <template #cell(open)="{ item }">
                <router-link :to="{ path: '/dashboard/tickets', query: { pipeline: item.slug } }">{{ item.open }}</router-link>
              </template>
            </b-table>
          </section>
        </b-col>

        <!-- ---- Backlog ageing ---- -->
        <b-col :xl="report.pipeline ? 12 : 5" class="mb-4">
          <section class="sr-card h-100">
            <div class="sr-card-header">
              <h2 class="sr-card-title">Backlog age</h2>
              <span class="sr-meta">open right now · {{ report.summary.open }}</span>
            </div>
            <div class="sr-card-body">
              <bar-list :items="ageingItems"></bar-list>
            </div>
          </section>
        </b-col>
      </b-row>

      <!-- ---- Agents ---- -->
      <section class="sr-card mb-4">
        <div class="sr-card-header">
          <h2 class="sr-card-title">Agents</h2>
          <span class="sr-meta">closed counts the SR's current assignee</span>
        </div>
        <empty-state v-if="!report.agents.length" compact icon="users" title="No agent activity in this period"></empty-state>
        <b-table
          v-else
          :items="report.agents"
          :fields="agentFields"
          small
          responsive
          sort-icon-left
          sort-by="closed"
          sort-desc
          class="mb-0"
          primary-key="agentId"
        >
          <template #cell(name)="{ item }">
            <router-link :to="{ path: '/dashboard/tickets', query: { assignee: String(item.agentId) } }" :class="{ 'text-muted': item.status !== 1 }">{{ item.name }}</router-link>
            <b-badge v-if="item.status !== 1" variant="light" class="ml-1">Inactive</b-badge>
          </template>
          <template #cell(resolutionRate)="{ value }">{{ percent(value) }}</template>
          <template #cell(resolution)="{ value }">{{ duration(value.medianMs) }}</template>
          <template #cell(firstResponse)="{ value }">{{ duration(value.medianMs) }}</template>
          <template #cell(followUpsOverdue)="{ value }">
            <span :class="{ 'text-overdue': value }">{{ value }}</span>
          </template>
        </b-table>
      </section>

      <!-- ---- Disposition flow ---- -->
      <section v-for="f in report.flow" :key="f.pipelineId" class="sr-card mb-4">
        <div class="sr-card-header">
          <h2 class="sr-card-title">{{ report.flow.length > 1 ? `${f.name} · dispositions` : "Dispositions" }}</h2>
          <span class="sr-meta">{{ f.cohort }} SR{{ f.cohort === 1 ? "" : "s" }} created in the period</span>
        </div>
        <empty-state v-if="!f.cohort" compact icon="funnel" title="No SRs created in this funnel in this period"></empty-state>
        <disposition-flow v-else :funnel="f"></disposition-flow>
      </section>

      <b-row>
        <!-- ---- Close reasons ---- -->
        <b-col lg="6" class="mb-4">
          <section class="sr-card h-100">
            <div class="sr-card-header"><h2 class="sr-card-title">Close reasons</h2></div>
            <div class="sr-card-body">
              <empty-state v-if="!reasonItems.length" compact icon="message-square" title="No reasons recorded" description="Reasons show up here when a disposition asks for one."></empty-state>
              <bar-list v-else :items="reasonItems"></bar-list>
              <p v-if="report.closeReasons.withoutReason" class="sr-meta mt-3 mb-0">
                {{ report.closeReasons.withoutReason }} unresolved or closed SR{{ report.closeReasons.withoutReason === 1 ? "" : "s" }} had no reason.
              </p>
            </div>
          </section>
        </b-col>

        <!-- ---- Oldest open ---- -->
        <b-col lg="6" class="mb-4">
          <section class="sr-card h-100">
            <div class="sr-card-header"><h2 class="sr-card-title">Oldest open SRs</h2></div>
            <empty-state v-if="!report.ageing.oldest.length" compact icon="circle-check" title="No open SRs"></empty-state>
            <b-table v-else :items="report.ageing.oldest" :fields="oldestFields" small responsive class="mb-0" primary-key="code">
              <template #cell(code)="{ item }">
                <router-link :to="ticketPath(item.code)" class="sr-code">{{ item.code }}</router-link>
                <div class="sr-meta text-truncate oldest-title">{{ item.title }}</div>
              </template>
              <template #cell(stage)="{ item }"><stage-chip :stage="item.stage"></stage-chip></template>
              <template #cell(assignee)="{ item }">
                <span v-if="item.assignee">{{ item.assignee.name }}</span>
                <span v-else class="sr-meta">Unassigned</span>
              </template>
              <template #cell(ageMs)="{ value }"><span class="sr-num text-nowrap">{{ duration(value) }}</span></template>
            </b-table>
          </section>
        </b-col>
      </b-row>
    </div>
  </div>
</template>

<script>
import moment from "moment";
import PageHeader from "@/components/ui/PageHeader.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import IconButton from "@/components/ui/IconButton.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import StageChip from "@/components/StageChip.vue";
import TrendChart from "@/components/analytics/TrendChart.vue";
import BarList from "@/components/analytics/BarList.vue";
import DispositionFlow from "@/components/analytics/DispositionFlow.vue";
import { downloadCsv } from "@/services/csv";
import {
  srApi,
  srState,
  loadPipelines,
  presetRange,
  todayInOrg,
  formatDuration,
  formatPercent,
  ticketPath,
  navigate,
} from "@/services/srTickets";

const PERIODS = [
  { value: "last7", text: "Last 7 days" },
  { value: "last30", text: "Last 30 days" },
  { value: "last90", text: "Last 90 days" },
  { value: "month", text: "This month" },
  { value: "prevMonth", text: "Last month" },
  { value: "custom", text: "Custom range…" },
];
const DEFAULT_PERIOD = "last30";
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const sortStat = (key) => (value, k, item) => (item[key].medianMs === null ? Infinity : item[key].medianMs);

export default {
  name: "AnalyticsPage",
  components: { PageHeader, EmptyState, IconButton, SegmentedControl, StageChip, TrendChart, BarList, DispositionFlow },
  data() {
    return {
      report: null,
      loading: false,
      trendMode: "volume",
      trendModes: [
        { value: "volume", label: "Volume" },
        { value: "backlog", label: "Backlog" },
      ],
      periodOptions: PERIODS,
      today: todayInOrg(),
      funnelFields: [
        { key: "name", label: "Funnel", sortable: true },
        { key: "created", label: "Created", sortable: true, class: "text-right" },
        { key: "closed", label: "Closed", sortable: true, class: "text-right" },
        { key: "resolutionRate", label: "Resolved", sortable: true, class: "text-right" },
        { key: "resolution", label: "Resolution", sortable: true, sortByFormatted: true, formatter: sortStat("resolution"), class: "text-right text-nowrap" },
        { key: "firstResponse", label: "1st response", sortable: true, sortByFormatted: true, formatter: sortStat("firstResponse"), class: "text-right text-nowrap" },
        { key: "open", label: "Open now", sortable: true, class: "text-right" },
      ],
      agentFields: [
        { key: "name", label: "Agent", sortable: true },
        { key: "handled", label: "Handled", sortable: true, class: "text-right", headerTitle: "SRs the agent acted on in the period" },
        { key: "closed", label: "Closed", sortable: true, class: "text-right" },
        { key: "resolutionRate", label: "Resolved", sortable: true, class: "text-right" },
        { key: "resolution", label: "Resolution", sortable: true, sortByFormatted: true, formatter: sortStat("resolution"), class: "text-right text-nowrap" },
        { key: "firstResponse", label: "1st response", sortable: true, sortByFormatted: true, formatter: sortStat("firstResponse"), class: "text-right text-nowrap" },
        { key: "open", label: "Open now", sortable: true, class: "text-right" },
        { key: "followUpsDone", label: "Follow-ups done", sortable: true, class: "text-right" },
        { key: "followUpsOverdue", label: "Overdue", sortable: true, class: "text-right" },
      ],
      oldestFields: [
        { key: "code", label: "SR" },
        { key: "stage", label: "Disposition" },
        { key: "assignee", label: "Assignee" },
        { key: "ageMs", label: "Age", class: "text-right" },
      ],
    };
  },
  computed: {
    period() {
      const q = this.$route.query;
      if (q.from || q.to) return "custom";
      return PERIODS.some((p) => p.value === q.period && p.value !== "custom") ? q.period : DEFAULT_PERIOD;
    },
    // { from, to } YYYY-MM-DD in the org's timezone.
    range() {
      if (this.period !== "custom") return presetRange(this.period);
      const q = this.$route.query;
      const fallback = presetRange(DEFAULT_PERIOD);
      const to = YMD.test(q.to || "") ? q.to : fallback.to;
      const from = YMD.test(q.from || "") ? q.from : moment(to).subtract(29, "days").format("YYYY-MM-DD");
      return { from, to };
    },
    pipelineOptions() {
      return [{ value: null, text: "All funnels" }, ...srState.pipelines.map((p) => ({ value: p.slug, text: p.name }))];
    },
    subtitle() {
      const { from, to } = this.report || this.range;
      const fmt = (d) => moment(d).format(moment(d).isSame(moment(), "year") ? "D MMM" : "D MMM YYYY");
      const dates = from === to ? fmt(from) : `${fmt(from)} – ${fmt(to)}`;
      const funnel = this.report && this.report.pipeline ? this.report.pipeline.name : "All funnels";
      return `${dates} · ${funnel}`;
    },
    kpis() {
      const s = this.report.summary;
      return [
        { label: "Created", icon: "plus", value: s.created, sub: `${s.open} open right now`, tone: "var(--sr-tone-blue)", toneBg: "var(--sr-tone-blue-bg)" },
        {
          label: "Closed",
          icon: "circle-check",
          value: s.closed,
          sub: `${s.won} resolved · ${s.lost} unresolved${s.closedOther ? ` · ${s.closedOther} other` : ""}`,
          tone: "var(--sr-tone-green)",
          toneBg: "var(--sr-tone-green-bg)",
        },
        {
          label: "Resolution rate",
          icon: "trending-up",
          value: formatPercent(s.resolutionRate),
          sub: "of closed SRs resolved",
          tone: "var(--sr-tone-purple)",
          toneBg: "var(--sr-tone-purple-bg)",
        },
        {
          label: "Time to close",
          icon: "hourglass",
          value: formatDuration(s.resolution.medianMs),
          sub: s.resolution.count ? `median · avg ${formatDuration(s.resolution.avgMs)}` : "nothing closed yet",
          tone: "var(--sr-tone-orange)",
          toneBg: "var(--sr-tone-orange-bg)",
        },
        {
          label: "First response",
          icon: "timer",
          value: formatDuration(s.firstResponse.medianMs),
          sub: s.firstResponse.awaiting ? `median · ${s.firstResponse.awaiting} still waiting` : "median",
          tone: "var(--sr-tone-red)",
          toneBg: "var(--sr-tone-red-bg)",
        },
      ];
    },
    trendSeries() {
      return this.trendMode === "volume"
        ? [
            { key: "created", label: "Created", color: "var(--sr-chart-1)" },
            { key: "closed", label: "Closed", color: "var(--sr-chart-2)" },
          ]
        : [{ key: "backlog", label: "Open", color: "var(--sr-chart-1)" }];
    },
    ageingItems() {
      return this.report.ageing.buckets.map((b) => {
        const urgent = (b.byPriority.urgent || 0) + (b.byPriority.high || 0);
        return { key: b.key, label: b.label, value: b.count, hint: urgent ? `${urgent} high/urgent` : "" };
      });
    },
    reasonItems() {
      return this.report.closeReasons.items.map((r, i) => ({
        key: `${r.stageId}-${i}`,
        label: r.reason,
        hint: r.stage,
        value: r.count,
        color: r.outcome === "won" ? "var(--sr-success)" : "var(--sr-chart-2)",
      }));
    },
  },
  watch: {
    "$route.query"() {
      this.load();
    },
  },
  created() {
    loadPipelines().catch(() => {});
    this.load();
  },
  methods: {
    duration: formatDuration,
    percent: formatPercent,
    ticketPath,
    async load() {
      const seq = (this.seq = (this.seq || 0) + 1);
      this.loading = true;
      this.today = todayInOrg();
      try {
        const params = { ...this.range };
        if (this.$route.query.pipeline) params.pipeline = this.$route.query.pipeline;
        const { data } = await srApi.analyticsReport(params);
        if (seq === this.seq) this.report = data;
      } catch (e) {
        // toasted by the interceptor; keep showing the last report if there is one
      } finally {
        if (seq === this.seq) this.loading = false;
      }
    },
    setQuery(patch) {
      const query = { ...this.$route.query, ...patch };
      Object.keys(query).forEach((k) => (query[k] === null || query[k] === undefined || query[k] === "") && delete query[k]);
      navigate(this.$router, { path: this.$route.path, query });
    },
    setPeriod(value) {
      if (value === "custom") this.setQuery({ period: null, ...this.range });
      else this.setQuery({ period: value === DEFAULT_PERIOD ? null : value, from: null, to: null });
    },
    setDates(patch) {
      const next = { ...this.range, ...patch };
      if (!YMD.test(next.from) || !YMD.test(next.to)) return;
      if (next.from > next.to) {
        if (patch.from) next.to = next.from;
        else next.from = next.to;
      }
      this.setQuery({ period: null, ...next });
    },

    // ---- CSV ----
    fileName(what) {
      const r = this.report;
      return `analytics-${what}-${r.pipeline ? `${r.pipeline.slug}-` : ""}${r.from}-to-${r.to}`;
    },
    hours(ms) {
      return ms === null || ms === undefined ? "" : (ms / 3600000).toFixed(1);
    },
    rate(ratio) {
      return ratio === null || ratio === undefined ? "" : Math.round(ratio * 1000) / 10;
    },
    exportTrend() {
      downloadCsv(
        this.fileName("trend"),
        [
          { key: "date", label: this.report.bucket === "week" ? "Week starting" : "Date" },
          { key: "created", label: "Created" },
          { key: "closed", label: "Closed" },
          { key: "backlog", label: "Open at end" },
        ],
        this.report.trend
      );
    },
    statColumns() {
      return [
        { label: "Resolved %", value: (r) => this.rate(r.resolutionRate) },
        { label: "Median resolution (h)", value: (r) => this.hours(r.resolution.medianMs) },
        { label: "Avg resolution (h)", value: (r) => this.hours(r.resolution.avgMs) },
        { label: "Median first response (h)", value: (r) => this.hours(r.firstResponse.medianMs) },
        { label: "Avg first response (h)", value: (r) => this.hours(r.firstResponse.avgMs) },
      ];
    },
    exportFunnels() {
      downloadCsv(
        this.fileName("funnels"),
        [
          { key: "name", label: "Funnel" },
          { key: "created", label: "Created" },
          { key: "closed", label: "Closed" },
          { key: "won", label: "Resolved" },
          ...this.statColumns(),
          { key: "open", label: "Open now" },
        ],
        this.report.funnels
      );
    },
    exportAgents() {
      downloadCsv(
        this.fileName("agents"),
        [
          { key: "name", label: "Agent" },
          { label: "Active", value: (r) => (r.status === 1 ? "Yes" : "No") },
          { key: "handled", label: "Handled" },
          { key: "closed", label: "Closed" },
          { key: "won", label: "Resolved" },
          ...this.statColumns(),
          { key: "open", label: "Open now" },
          { key: "followUpsDone", label: "Follow-ups done" },
          { key: "followUpsOverdue", label: "Follow-ups overdue" },
        ],
        this.report.agents
      );
    },
    exportFlow() {
      const rows = this.report.flow.flatMap((f) =>
        f.stages.map((s) => ({ ...s, funnel: f.name, cohort: f.cohort }))
      );
      downloadCsv(
        this.fileName("dispositions"),
        [
          { key: "funnel", label: "Funnel" },
          { key: "name", label: "Disposition" },
          { key: "outcome", label: "Outcome" },
          { key: "reached", label: "Reached" },
          { label: "Reached %", value: (r) => (r.cohort ? this.rate(r.reached / r.cohort) : "") },
          { key: "current", label: "Open now" },
          { label: "Median time in (h)", value: (r) => (r.timeIn ? this.hours(r.timeIn.medianMs) : "") },
          { label: "Avg time in (h)", value: (r) => (r.timeIn ? this.hours(r.timeIn.avgMs) : "") },
          { label: "Moved on to", value: (r) => r.next.map((n) => `${n.name} (${n.count})`).join("; ") },
        ],
        rows
      );
    },
    exportReasons() {
      downloadCsv(
        this.fileName("close-reasons"),
        [
          { key: "stage", label: "Disposition" },
          { key: "reason", label: "Reason" },
          { key: "count", label: "SRs" },
        ],
        this.report.closeReasons.items
      );
    },
  },
};
</script>

<style scoped>
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sr-space-3);
  margin-bottom: var(--sr-space-5);
}
.period-select,
.funnel-select {
  flex: 0 1 200px;
  width: auto;
  min-width: 150px;
}
.date-input {
  flex: 0 1 170px;
  width: auto;
  min-width: 140px;
}
.stale {
  opacity: 0.6;
  transition: opacity var(--sr-duration) var(--sr-ease);
}

.kpis {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: var(--sr-space-3);
}
.kpi {
  padding: var(--sr-space-4);
  min-width: 0;
}
.kpi-head {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
}
.kpi-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--sr-radius-sm);
  flex-shrink: 0;
}
.kpi-value {
  margin-top: var(--sr-space-3);
  font-size: var(--sr-text-xl);
  font-weight: var(--sr-weight-semibold);
  line-height: var(--sr-leading-tight);
}
.kpi-sub {
  margin-top: var(--sr-space-1);
  font-size: var(--sr-text-xs);
}
.sr-card-header {
  flex-wrap: wrap;
}
.oldest-title {
  max-width: 220px;
}
@media (max-width: 575.98px) {
  .period-select,
  .funnel-select,
  .date-input {
    flex: 1 1 140px;
  }
}
</style>
