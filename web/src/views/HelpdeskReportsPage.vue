<template>
  <!-- Helpdesk reports (RP1–RP5, RP7): volume, response and resolution times
       in business hours, SLA compliance, agents, CSAT, bot vs human. Every
       block exports to CSV. Period and filters live in the URL. -->
  <div>
    <page-header title="Helpdesk reports" :subtitle="report ? `${formatDay(report.from)} – ${formatDay(report.to)}` : ''">
      <segmented-control :value="period" :options="periodOptions" label="Period" @input="setQuery({ period: $event })"></segmented-control>
    </page-header>

    <div class="toolbar mb-4">
      <b-form-select :value="$route.query.team || null" :options="teamOptions" aria-label="Team" @change="setQuery({ team: $event })"></b-form-select>
      <b-form-select :value="$route.query.pipeline || null" :options="funnelOptions" aria-label="Funnel" @change="setQuery({ pipeline: $event })"></b-form-select>
    </div>

    <div v-if="!report" class="sr-card sr-card-body"><b-skeleton width="40%"></b-skeleton><b-skeleton height="160px" class="mt-3"></b-skeleton></div>
    <template v-else>
      <section class="kpis mb-4" aria-label="Summary">
        <div v-for="k in kpis" :key="k.label" class="kpi sr-card">
          <div class="kpi-label">{{ k.label }}</div>
          <div class="kpi-value sr-num">{{ k.value }}</div>
          <div class="sr-meta">{{ k.sub }}</div>
        </div>
      </section>

      <section class="sr-card sr-card-body mb-4" aria-labelledby="rp-trend">
        <header class="block-head">
          <h2 id="rp-trend" class="block-title">Created and solved</h2>
          <b-button size="sm" variant="ghost" @click="csv('created-solved', dayCols, report.overview.byDay)"><app-icon name="download" :size="15"></app-icon>CSV</b-button>
        </header>
        <trend-chart :points="trendPoints" :series="trendSeries" caption="SRs created and solved per day"></trend-chart>
      </section>

      <div class="grid-2 mb-4">
        <section v-for="b in breakdowns" :key="b.key" class="sr-card sr-card-body" :aria-labelledby="`rp-${b.key}`">
          <header class="block-head">
            <h2 :id="`rp-${b.key}`" class="block-title">{{ b.title }}</h2>
            <b-button size="sm" variant="ghost" @click="csv(b.key, breakdownCols, b.rows)"><app-icon name="download" :size="15"></app-icon>CSV</b-button>
          </header>
          <bar-list :items="b.rows.map((r) => ({ key: String(r.key), label: r.name, value: r.created, display: `${r.created} created · ${r.solved} solved · ${r.backlog} open` }))"></bar-list>
        </section>
      </div>

      <section class="sr-card mb-4" aria-labelledby="rp-sla">
        <header class="block-head pad">
          <h2 id="rp-sla" class="block-title">SLA compliance</h2>
          <span class="sr-meta">{{ pct(report.sla.overall.percent) }} of {{ report.sla.overall.total }} targets met</span>
          <b-button size="sm" variant="ghost" class="ml-auto" @click="csv('sla', slaCols, slaRows)"><app-icon name="download" :size="15"></app-icon>CSV</b-button>
        </header>
        <b-table :items="slaRows" :fields="slaFields" small responsive class="mb-0">
          <template #cell(percent)="{ item }"><span :class="toneFor(item.percent)">{{ pct(item.percent) }}</span></template>
        </b-table>
      </section>

      <section class="sr-card mb-4" aria-labelledby="rp-agents">
        <header class="block-head pad">
          <h2 id="rp-agents" class="block-title">Agents</h2>
          <b-button size="sm" variant="ghost" class="ml-auto" @click="csv('agents', agentCols, report.agents)"><app-icon name="download" :size="15"></app-icon>CSV</b-button>
        </header>
        <b-table :items="report.agents" :fields="agentFields" small responsive class="mb-0">
          <template #cell(firstResponse)="{ item }">{{ minutes(item.firstResponse) }}</template>
          <template #cell(handleMinutes)="{ item }">{{ minutes(item.handleMinutes) }}</template>
          <template #cell(csat)="{ item }">{{ item.csat === null ? "—" : `${item.csat} (${item.ratings})` }}</template>
          <template #cell(slaPercent)="{ item }"><span :class="toneFor(item.slaPercent)">{{ pct(item.slaPercent) }}</span></template>
        </b-table>
      </section>

      <div class="grid-2">
        <section class="sr-card sr-card-body" aria-labelledby="rp-csat">
          <header class="block-head">
            <h2 id="rp-csat" class="block-title">Customer ratings</h2>
            <b-button size="sm" variant="ghost" @click="csv('csat', [{ key: 'score', label: 'Score' }, { key: 'count', label: 'Ratings' }], report.csat.distribution)"><app-icon name="download" :size="15"></app-icon>CSV</b-button>
          </header>
          <p class="sr-meta">
            Agents: <strong>{{ report.csat.average === null ? "—" : `${report.csat.average} / 5` }}</strong> from {{ report.csat.responses }} ratings ·
            Bot only: <strong>{{ report.csat.bot.average === null ? "—" : `${report.csat.bot.average} / 5` }}</strong> from {{ report.csat.bot.responses }}
          </p>
          <bar-list :items="report.csat.distribution.slice().reverse().map((d) => ({ key: String(d.score), label: `${d.score} ★`, value: d.count }))"></bar-list>
        </section>
        <section class="sr-card sr-card-body" aria-labelledby="rp-bot">
          <header class="block-head">
            <h2 id="rp-bot" class="block-title">Bot and people</h2>
            <b-button size="sm" variant="ghost" @click="csv('bot', botCols, [report.bot])"><app-icon name="download" :size="15"></app-icon>CSV</b-button>
          </header>
          <p v-if="!report.bot.conversations" class="sr-meta mb-0">
            {{ report.bot.connected ? "No conversations reported by scraperAI in this period." : "Connect scraperAI to compare the bot with your team." }}
          </p>
          <dl v-else class="facts">
            <dt>Conversations</dt>
            <dd class="sr-num">{{ report.bot.conversations }}</dd>
            <dt>Resolved by the bot</dt>
            <dd class="sr-num">{{ pct(report.bot.botResolvedPercent) }} ({{ report.bot.botResolved }})</dd>
            <dt>Handed to a person</dt>
            <dd class="sr-num">{{ pct(report.bot.handoverPercent) }} ({{ report.bot.handovers }})</dd>
            <dt>SRs per 100 conversations</dt>
            <dd class="sr-num">{{ report.bot.ticketsPer100Conversations === null ? "—" : report.bot.ticketsPer100Conversations }}</dd>
          </dl>
        </section>
      </div>
    </template>
  </div>
</template>

<script>
import moment from "moment";
import PageHeader from "@/components/ui/PageHeader.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import TrendChart from "@/components/analytics/TrendChart.vue";
import BarList from "@/components/analytics/BarList.vue";
import { downloadCsv } from "@/services/csv";
import { srApi, presetRange, formatDuration, loadPipelines, srState, deskState, loadDesk, channelMeta } from "@/services/srTickets";

const PERIODS = [
  { value: "last7", label: "7 days" },
  { value: "last30", label: "30 days" },
  { value: "last90", label: "90 days" },
  { value: "month", label: "This month" },
];

export default {
  name: "HelpdeskReportsPage",
  components: { PageHeader, SegmentedControl, TrendChart, BarList },
  data() {
    return {
      report: null,
      periodOptions: PERIODS,
      trendSeries: [
        { key: "created", label: "Created", color: "var(--sr-chart-1)" },
        { key: "solved", label: "Solved", color: "var(--sr-chart-2)" },
      ],
      dayCols: [
        { key: "day", label: "Day" },
        { key: "created", label: "Created" },
        { key: "solved", label: "Solved" },
      ],
      breakdownCols: [
        { key: "name", label: "Name" },
        { key: "created", label: "Created" },
        { key: "solved", label: "Solved" },
        { key: "backlog", label: "Open now" },
      ],
      slaFields: [
        { key: "group", label: "By" },
        { key: "name", label: "" },
        { key: "met", label: "Met" },
        { key: "total", label: "Targets" },
        { key: "percent", label: "Compliance" },
      ],
      slaCols: [
        { key: "group", label: "By" },
        { key: "name", label: "Name" },
        { key: "met", label: "Met" },
        { key: "total", label: "Targets" },
        { key: "percent", label: "Compliance %" },
      ],
      agentFields: [
        { key: "name", label: "Agent" },
        { key: "solved", label: "Solved" },
        { key: "replies", label: "Replies" },
        { key: "open", label: "Open now" },
        { key: "firstResponse", label: "First reply (median)" },
        { key: "handleMinutes", label: "Handle time (median)" },
        { key: "csat", label: "CSAT" },
        { key: "slaPercent", label: "SLA" },
      ],
      agentCols: [
        { key: "name", label: "Agent" },
        { key: "solved", label: "Solved" },
        { key: "replies", label: "Replies" },
        { key: "open", label: "Open now" },
        { key: "firstResponse", label: "First reply median (business min)" },
        { key: "handleMinutes", label: "Handle time median (business min)" },
        { key: "csat", label: "CSAT" },
        { key: "ratings", label: "Ratings" },
        { key: "slaPercent", label: "SLA %" },
      ],
      botCols: [
        { key: "conversations", label: "Conversations" },
        { key: "botResolved", label: "Resolved by bot" },
        { key: "handovers", label: "Handed over" },
        { key: "botResolvedPercent", label: "Bot %" },
        { key: "handoverPercent", label: "Hand-over %" },
        { key: "ticketsPer100Conversations", label: "SRs per 100 conversations" },
      ],
    };
  },
  computed: {
    period() {
      return this.$route.query.period || "last30";
    },
    params() {
      const { from, to } = presetRange(this.period);
      const p = { from, to };
      if (this.$route.query.team) p.team = this.$route.query.team;
      if (this.$route.query.pipeline) p.pipeline = this.$route.query.pipeline;
      return p;
    },
    teamOptions() {
      return [{ value: null, text: "All teams" }, ...deskState.teams.map((t) => ({ value: String(t.id), text: t.name }))];
    },
    funnelOptions() {
      return [{ value: null, text: "All funnels" }, ...srState.pipelines.map((p) => ({ value: String(p.id), text: p.name }))];
    },
    kpis() {
      const r = this.report;
      return [
        { label: "Created", value: r.overview.created, sub: `${r.overview.backlog} open now · ${r.overview.unassigned} unassigned` },
        { label: "Solved", value: r.overview.solved, sub: "in the period" },
        { label: "First reply", value: this.minutes(r.firstResponse.median), sub: `median · 90% within ${this.minutes(r.firstResponse.p90)}` },
        { label: "Resolution", value: this.minutes(r.resolution.median), sub: `median · 90% within ${this.minutes(r.resolution.p90)}` },
        { label: "SLA met", value: this.pct(r.sla.overall.percent), sub: `${r.sla.overall.met} of ${r.sla.overall.total} targets` },
        { label: "CSAT", value: r.csat.average === null ? "—" : `${r.csat.average}/5`, sub: `${r.csat.responses} ratings` },
      ];
    },
    trendPoints() {
      return this.report.overview.byDay.map((d) => ({ date: d.day, created: d.created, solved: d.solved }));
    },
    breakdowns() {
      const o = this.report.overview;
      return [
        { key: "channel", title: "By channel", rows: o.byChannel.map((r) => ({ ...r, name: channelMeta(r.key).text })) },
        { key: "funnel", title: "By funnel", rows: o.byFunnel },
        { key: "team", title: "By team", rows: o.byTeam },
      ];
    },
    slaRows() {
      const s = this.report.sla;
      return [
        ...s.byPolicy.map((r) => ({ ...r, group: "Policy" })),
        ...s.byTeam.map((r) => ({ ...r, group: "Team" })),
        ...s.byAgent.map((r) => ({ ...r, group: "Agent" })),
      ];
    },
  },
  watch: {
    params: {
      deep: true,
      handler() {
        this.load();
      },
    },
  },
  created() {
    loadPipelines().catch(() => {});
    loadDesk().catch(() => {});
    this.load();
  },
  methods: {
    async load() {
      try {
        const { data } = await srApi.helpdeskReport(this.params);
        this.report = data;
      } catch (e) {
        // toasted
      }
    },
    setQuery(patch) {
      const query = { ...this.$route.query, ...patch };
      Object.keys(query).forEach((k) => (query[k] === null || query[k] === "") && delete query[k]);
      this.$router.replace({ query }).catch(() => {});
    },
    minutes(m) {
      return m === null || m === undefined ? "—" : formatDuration(m * 60000);
    },
    pct(p) {
      return p === null || p === undefined ? "—" : `${p}%`;
    },
    toneFor(p) {
      if (p === null || p === undefined) return "";
      return p >= 90 ? "text-success" : p >= 75 ? "text-warning" : "text-danger";
    },
    formatDay(ymd) {
      return moment(ymd).format("DD MMM YYYY");
    },
    csv(name, columns, rows) {
      downloadCsv(`helpdesk-${name}-${this.params.from}-${this.params.to}`, columns, rows);
    },
  },
};
</script>

<style scoped>
.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sr-space-3);
}
.toolbar .custom-select {
  max-width: 220px;
}
.kpis {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
  gap: var(--sr-space-3);
}
.kpi {
  padding: var(--sr-space-4);
}
.kpi-label {
  font-size: var(--sr-text-sm);
  color: var(--sr-text-muted);
}
.kpi-value {
  margin: var(--sr-space-1) 0;
  font-size: var(--sr-text-xl);
  font-weight: var(--sr-weight-semibold);
}
.block-head {
  display: flex;
  align-items: center;
  gap: var(--sr-space-3);
  margin-bottom: var(--sr-space-3);
}
.block-head.pad {
  margin: 0;
  padding: var(--sr-space-3) var(--sr-space-4);
  border-bottom: 1px solid var(--sr-border);
}
.block-head .btn {
  margin-left: auto;
}
.block-title {
  margin: 0;
  font-size: var(--sr-text-base);
  font-weight: var(--sr-weight-semibold);
}
.grid-2 {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: var(--sr-space-4);
}
.facts {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: var(--sr-space-2) var(--sr-space-4);
  margin: 0;
  font-size: var(--sr-text-sm);
}
.facts dt {
  font-weight: var(--sr-weight-regular);
  color: var(--sr-text-muted);
}
.facts dd {
  margin: 0;
  font-weight: var(--sr-weight-semibold);
}
@media (max-width: 575.98px) {
  .grid-2 {
    grid-template-columns: 1fr;
  }
}
</style>
