<template>
  <div class="tickets-page">
    <page-header :eyebrow="eyebrow" :subtitle="subtitle">
      <template #title>
        {{ heading }}
        <span class="count-pill sr-num" aria-live="polite">{{ countText }}</span>
      </template>
      <b-button v-if="hasClearable" variant="outline-danger" class="clear-btn" @click="clearFilters">
        <app-icon name="x" :size="16"></app-icon>Clear filters
      </b-button>
      <segmented-control v-model="view" :options="viewOptions" label="View" class="view-switch"></segmented-control>
    </page-header>

    <!-- ---- Filters (all in the URL, so every view is linkable) ---- -->
    <div class="toolbar">
      <b-form class="toolbar-search" role="search" @submit.prevent="applySearch">
        <label for="list-search" class="sr-visually-hidden">Search this list</label>
        <app-icon name="search" :size="16" class="field-icon"></app-icon>
        <b-form-input id="list-search" v-model="qInput" type="search" autocomplete="off" placeholder="Search code or mobile" @input="searchSoon"></b-form-input>
      </b-form>

      <template v-if="!narrow">
        <b-form-select :value="f.pipeline" :options="pipelineOptions" aria-label="Funnel" @change="setFilter('pipeline', $event, { stage: null })"></b-form-select>
        <template v-if="view === 'list'">
          <b-form-select
            v-if="pipeline"
            :value="f.stage"
            :options="stageOptions"
            aria-label="Disposition"
            @change="setFilter('stage', $event)"
          ></b-form-select>
          <b-form-select :value="f.outcome" :options="outcomeOptions" aria-label="Status" @change="setFilter('outcome', $event === 'open' ? null : $event)"></b-form-select>
        </template>
        <b-form-select :value="f.assignee" :options="assigneeOptions" aria-label="Assignee" @change="setFilter('assignee', $event)"></b-form-select>
        <b-form-select :value="f.followUp" :options="followUpOptions" aria-label="Follow-up" @change="setFilter('followUp', $event)"></b-form-select>
        <div class="sort-field">
          <app-icon name="arrow-up-down" :size="16" class="field-icon"></app-icon>
          <b-form-select :value="f.sort" :options="sortOptions" aria-label="Sort by" @change="setFilter('sort', $event === defaultSort ? null : $event)"></b-form-select>
        </div>
      </template>
      <b-button v-else variant="outline-secondary" class="filters-btn" @click="filtersOpen = true">
        <app-icon name="list-filter" :size="18"></app-icon>Filters
        <span v-if="activeFilterCount" class="filters-count">{{ activeFilterCount }}</span>
      </b-button>
    </div>

    <!-- ---- List ---- -->
    <template v-if="view === 'list'">
      <stage-tiles v-if="tiles.length" :tiles="tiles" class="mb-4" @select="selectTile"></stage-tiles>

      <empty-state
        v-if="!loading && !tickets.length"
        class="sr-card"
        :icon="empty.icon"
        :title="empty.title"
        :description="empty.description"
      >
        <b-button v-if="empty.action" variant="outline-secondary" @click="empty.action.run">{{ empty.action.label }}</b-button>
      </empty-state>

      <div v-else-if="!narrow" class="sr-card">
        <ticket-table :tickets="tickets" :loading="loading" :sort="f.sort" :show-pipeline="!f.pipeline" :caption="heading" @sort="sortBy" @open="openTicket"></ticket-table>
      </div>

      <div v-else class="card-list" :class="{ 'is-refreshing': loading && tickets.length }">
        <template v-if="loading && !tickets.length">
          <div v-for="n in 4" :key="n" class="sr-card p-3">
            <b-skeleton width="35%"></b-skeleton>
            <b-skeleton width="90%" class="mt-2"></b-skeleton>
            <b-skeleton width="60%" class="mt-2"></b-skeleton>
          </div>
        </template>
        <template v-else>
          <ticket-card v-for="t in tickets" :key="t.id" :ticket="t" show-stage :show-pipeline="!f.pipeline" @open="openTicket"></ticket-card>
        </template>
      </div>

      <div v-if="total > 0" class="list-footer">
        <span class="sr-meta sr-num">Showing {{ rangeText }} of {{ total }}</span>
        <b-pagination
          v-if="pageCount > 1"
          :value="f.page"
          :total-rows="total"
          :per-page="PAGE_SIZE"
          :limit="narrow ? 3 : 7"
          :hide-goto-end-buttons="narrow"
          align="right"
          aria-label="Pages"
          @change="setFilter('page', $event === 1 ? null : String($event))"
        >
          <template #prev-text><app-icon name="chevron-left" :size="16" label="Previous page"></app-icon></template>
          <template #next-text><app-icon name="chevron-right" :size="16" label="Next page"></app-icon></template>
        </b-pagination>
      </div>
    </template>

    <!-- ---- Board ---- -->
    <template v-else>
      <empty-state v-if="!boardColumns.length" class="sr-card" icon="funnel" title="No dispositions to show" description="Pick a funnel that has dispositions."></empty-state>
      <ticket-board
        v-else
        :columns="boardColumns"
        :params="boardParams"
        :show-pipeline="!f.pipeline"
        :refresh-key="refreshKey"
        @totals="boardTotal = $event"
        @open="openTicket"
      ></ticket-board>
    </template>

    <ticket-dialog :code="openCode" @open="openTicket" @close="closeTicket"></ticket-dialog>

    <!-- ---- Filters sheet (phones) ---- -->
    <b-modal v-model="filtersOpen" title="Filters" centered scrollable ok-only ok-title="Show results" ok-variant="primary">
      <b-form-group label="Funnel" label-for="f-funnel">
        <b-form-select id="f-funnel" :value="f.pipeline" :options="pipelineOptions" @change="setFilter('pipeline', $event, { stage: null })"></b-form-select>
      </b-form-group>
      <template v-if="view === 'list'">
        <b-form-group v-if="pipeline" label="Disposition" label-for="f-stage">
          <b-form-select id="f-stage" :value="f.stage" :options="stageOptions" @change="setFilter('stage', $event)"></b-form-select>
        </b-form-group>
        <b-form-group label="Status" label-for="f-status">
          <b-form-select id="f-status" :value="f.outcome" :options="outcomeOptions" @change="setFilter('outcome', $event === 'open' ? null : $event)"></b-form-select>
        </b-form-group>
      </template>
      <b-form-group label="Assignee" label-for="f-assignee">
        <b-form-select id="f-assignee" :value="f.assignee" :options="assigneeOptions" @change="setFilter('assignee', $event)"></b-form-select>
      </b-form-group>
      <b-form-group label="Follow-up" label-for="f-followup">
        <b-form-select id="f-followup" :value="f.followUp" :options="followUpOptions" @change="setFilter('followUp', $event)"></b-form-select>
      </b-form-group>
      <b-form-group label="Sort by" label-for="f-sort" class="mb-0">
        <b-form-select id="f-sort" :value="f.sort" :options="sortOptions" @change="setFilter('sort', $event === defaultSort ? null : $event)"></b-form-select>
      </b-form-group>
      <template #modal-footer="{ ok }">
        <b-button v-if="hasClearable" variant="ghost" @click="clearFilters">Clear all</b-button>
        <b-button variant="primary" @click="ok()">Show results</b-button>
      </template>
    </b-modal>
  </div>
</template>

<script>
import PageHeader from "@/components/ui/PageHeader.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import TicketTable from "@/components/tickets/TicketTable.vue";
import TicketCard from "@/components/tickets/TicketCard.vue";
import TicketBoard from "@/components/tickets/TicketBoard.vue";
import StageTiles from "@/components/tickets/StageTiles.vue";
import TicketDialog from "@/components/tickets/TicketDialog.vue";
import { viewport } from "@/services/viewport";
import {
  srApi,
  srState,
  loadPipelines,
  findPipeline,
  activeAgents,
  onTicketsChanged,
  OUTCOMES,
  navigate,
  asArray,
} from "@/services/srTickets";

const PAGE_SIZE = 25;
const SORTS = [
  { value: "stageChanged", text: "Recently moved" },
  { value: "recent", text: "Newest first" },
  { value: "updated", text: "Recently updated" },
  { value: "followUp", text: "Follow-up soonest" },
  { value: "sla", text: "SLA due soonest" },
];
const OUTCOME_ORDER = ["open", "won", "lost", "closed"];

// List or board, remembered per viewer.
const VIEW_KEY = "srTicketsView";
function savedView() {
  try {
    return localStorage.getItem(VIEW_KEY) === "board" ? "board" : "list";
  } catch (e) {
    return "list";
  }
}

export default {
  name: "TicketsPage",
  components: { PageHeader, EmptyState, SegmentedControl, TicketTable, TicketCard, TicketBoard, StageTiles, TicketDialog },
  data() {
    return {
      PAGE_SIZE,
      tickets: [],
      total: 0,
      loading: false,
      agents: [],
      qInput: this.$route.query.q || "",
      defaultSort: "stageChanged",
      view: savedView(),
      viewOptions: [
        { value: "list", label: "List", icon: "list" },
        { value: "board", label: "Board", icon: "chart-column" },
      ],
      filtersOpen: false,
      tileCounts: {},
      boardTotal: null,
      refreshKey: 0,
      viewport,
    };
  },
  computed: {
    narrow() {
      return this.viewport.narrow;
    },
    // Current filters from the URL, with defaults.
    f() {
      const q = this.$route.query;
      return {
        pipeline: q.pipeline || null,
        stage: q.stage ? Number(q.stage) : null,
        outcome: q.outcome || "open",
        assignee: q.assignee || null,
        followUp: q.followUp || null,
        sort: q.sort || this.defaultSort,
        q: q.q || null,
        page: Math.max(Number(q.page) || 1, 1),
      };
    },
    // The SR open in the dialog (?sr=CODE): linkable, and Back closes it.
    openCode() {
      return typeof this.$route.query.sr === "string" ? this.$route.query.sr : null;
    },
    // Everything that changes the result set (not the dialog).
    filterKey() {
      return JSON.stringify(this.f);
    },
    pipeline() {
      return this.f.pipeline ? findPipeline(this.f.pipeline) : null;
    },
    heading() {
      if (this.f.followUp) return this.f.assignee === "me" ? "My follow-ups due" : "Follow-ups due";
      if (this.f.assignee === "me") return "My SRs";
      if (this.f.assignee === "unassigned") return "Unassigned SRs";
      if (this.f.q) return `Search: “${this.f.q}”`;
      return this.pipeline ? this.pipeline.name : "All SRs";
    },
    eyebrow() {
      if (!this.pipeline) return "Service requests";
      const category = (this.pipeline.category || "").trim();
      return category && category.toLowerCase() !== "service" ? `Service · ${category}` : "Service";
    },
    subtitle() {
      if (this.pipeline && this.heading !== this.pipeline.name) return this.pipeline.name;
      return this.pipeline && this.pipeline.slaHours ? `SLA ${this.pipeline.slaHours} hours from creation` : "";
    },
    countText() {
      if (this.view === "board") return this.boardTotal === null ? "…" : `${this.boardTotal} total`;
      const label = { open: "open", done: "closed", all: "total" }[this.f.outcome] || OUTCOMES.find((o) => o.value === this.f.outcome).text.toLowerCase();
      return `${this.total} ${label}`;
    },
    pipelineOptions() {
      return [{ value: null, text: "All funnels" }, ...srState.pipelines.map((p) => ({ value: p.slug, text: p.name }))];
    },
    stageOptions() {
      const stages = this.pipeline ? this.pipeline.stages : [];
      return [{ value: null, text: "Any disposition" }, ...stages.map((s) => ({ value: s.id, text: s.name }))];
    },
    outcomeOptions() {
      return [
        ...OUTCOMES.map((o) => ({ value: o.value, text: o.value === "open" ? "Open" : `Closed: ${o.text}` })),
        { value: "done", text: "All closed" },
        { value: "all", text: "Open + closed" },
      ];
    },
    assigneeOptions() {
      return [
        { value: null, text: "Anyone" },
        { value: "me", text: "Me" },
        { value: "unassigned", text: "Unassigned" },
        ...this.agents.map((a) => ({ value: String(a.id), text: a.name })),
      ];
    },
    followUpOptions() {
      return [
        { value: null, text: "Any follow-up" },
        { value: "today", text: "Follow-up due today" },
        { value: "overdue", text: "Follow-up overdue" },
      ];
    },
    sortOptions() {
      return SORTS;
    },
    // Filters other than the funnel and sort that "Clear" removes.
    hasClearable() {
      const f = this.f;
      return !!(f.q || f.stage || f.outcome !== "open" || f.assignee || f.followUp);
    },
    activeFilterCount() {
      const f = this.f;
      return [f.pipeline, f.stage, f.outcome !== "open", f.assignee, f.followUp, f.sort !== this.defaultSort].filter(Boolean).length;
    },
    pageCount() {
      return Math.max(Math.ceil(this.total / PAGE_SIZE), 1);
    },
    rangeText() {
      const start = (this.f.page - 1) * PAGE_SIZE + 1;
      return `${start}–${Math.min(start + this.tickets.length - 1, this.total)}`;
    },
    // Filters shared by the board's columns and the tile counts.
    scopeParams() {
      const { pipeline, assignee, followUp, q, sort } = this.f;
      const params = { pipeline, assignee, followUp, q, sort };
      Object.keys(params).forEach((k) => params[k] === null && delete params[k]);
      return params;
    },
    boardParams() {
      return this.scopeParams;
    },
    // One column per disposition. With no funnel picked, dispositions that
    // share a name across funnels share a column.
    boardColumns() {
      const pipelines = this.pipeline ? [this.pipeline] : srState.pipelines.filter((p) => p.active !== false);
      const byName = new Map();
      pipelines.forEach((p) =>
        (p.stages || []).forEach((s, index) => {
          const key = s.name.trim().toLowerCase();
          const col = byName.get(key) || { key, name: s.name, color: s.color, outcome: s.outcome, stageIds: [], order: index };
          col.stageIds.push(s.id);
          col.order = Math.min(col.order, index);
          byName.set(key, col);
        })
      );
      return Array.from(byName.values()).sort(
        (a, b) => OUTCOME_ORDER.indexOf(a.outcome) - OUTCOME_ORDER.indexOf(b.outcome) || a.order - b.order
      );
    },
    // Disposition tiles over the list, for one funnel.
    tiles() {
      if (!this.pipeline || !(this.pipeline.stages || []).length) return [];
      const stages = this.pipeline.stages;
      const loaded = stages.every((s) => this.tileCounts[s.id] !== undefined);
      const openSum = stages.filter((s) => s.outcome === "open").reduce((sum, s) => sum + (this.tileCounts[s.id] || 0), 0);
      return [
        ...stages.map((s) => ({
          key: s.id,
          stage: s,
          label: s.name,
          color: s.color,
          count: this.tileCounts[s.id] === undefined ? null : this.tileCounts[s.id],
          active: this.f.stage === s.id,
        })),
        { key: "all", label: "All open", color: "var(--sr-primary)", count: loaded ? openSum : null, active: !this.f.stage && this.f.outcome === "open" },
      ];
    },
    empty() {
      const f = this.f;
      if (f.q) return { icon: "search-x", title: `Nothing matches “${f.q}”`, description: "Check the SR code or mobile number, or clear the search.", action: { label: "Clear search", run: () => this.clearSearch() } };
      if (f.stage || f.outcome !== "open" || (f.assignee && !["me", "unassigned"].includes(f.assignee))) {
        return { icon: "search-x", title: "No SRs match these filters", description: "Try a different combination, or clear the filters.", action: { label: "Clear filters", run: () => this.clearFilters() } };
      }
      if (f.followUp) return { icon: "alarm-clock", title: "You're all caught up", description: "No follow-ups are due right now." };
      if (f.assignee === "me") return { icon: "inbox", title: "Nothing assigned to you", description: "Open SRs assigned to you will show up here.", action: { label: "See unassigned SRs", run: () => navigate(this.$router, { path: "/dashboard/tickets", query: { assignee: "unassigned" } }) } };
      if (f.assignee === "unassigned") return { icon: "user-check", title: "Every open SR has an owner", description: "New SRs without an assignee will show up here." };
      return { icon: "inbox", title: "No open SRs", description: "New service requests will show up here.", action: { label: "Show closed SRs", run: () => this.setFilter("outcome", "all") } };
    },
  },
  watch: {
    filterKey() {
      this.qInput = this.$route.query.q || "";
      this.refresh();
    },
    view(view) {
      try {
        localStorage.setItem(VIEW_KEY, view);
      } catch (e) {
        // ignore
      }
      this.boardTotal = null;
      this.refresh();
    },
  },
  created() {
    loadPipelines()
      .then(() => this.loadTileCounts())
      .catch(() => {});
    activeAgents()
      .then((agents) => (this.agents = agents))
      .catch(() => {});
    this.refresh();
    this.stopListening = onTicketsChanged(() => {
      this.refreshKey++;
      this.refresh();
    });
  },
  beforeDestroy() {
    this.stopListening();
    clearTimeout(this.searchTimer);
  },
  methods: {
    setFilter(key, value, also = {}) {
      const query = { ...this.$route.query, [key]: value, ...also };
      delete query.sr;
      if (key !== "page") delete query.page; // new filters start from page 1
      Object.keys(query).forEach((k) => (query[k] === null || query[k] === "" || query[k] === undefined) && delete query[k]);
      navigate(this.$router, { path: "/dashboard/tickets", query });
      if (key === "page") {
        // On desktop the page scrolls inside the layout's card (#main), not the window
        const main = document.getElementById("main");
        const scroller = main && main.scrollHeight > main.clientHeight ? main : window;
        scroller.scrollTo({ top: 0, behavior: "smooth" });
      }
    },
    // The board loads itself; the list and the tiles load here.
    refresh() {
      if (this.view !== "list") return;
      this.load();
      this.loadTileCounts();
    },
    async load() {
      const params = { ...this.f, limit: PAGE_SIZE, offset: (this.f.page - 1) * PAGE_SIZE };
      delete params.page;
      Object.keys(params).forEach((k) => params[k] === null && delete params[k]);
      this.loading = true;
      // Drop answers to stale filter sets.
      const token = (this.requestToken = {});
      try {
        const { data } = await srApi.tickets(params);
        if (token !== this.requestToken) return;
        this.tickets = asArray(data, "tickets");
        this.total = Number(data.total) || 0;
      } catch (e) {
        // toasted by the interceptor
      } finally {
        if (token === this.requestToken) this.loading = false;
      }
    },
    // One count per disposition (limit=1 requests: only `total` is used).
    async loadTileCounts() {
      if (!this.pipeline || this.view !== "list") return;
      const stages = this.pipeline.stages || [];
      const token = (this.tileToken = {});
      try {
        const results = await Promise.all(
          stages.map((s) =>
            srApi.tickets({ ...this.scopeParams, stage: s.id, outcome: "all", limit: 1 }, { suppressErrorToast: true }).then(({ data }) => [s.id, Number(data.total) || 0])
          )
        );
        if (token === this.tileToken) this.tileCounts = Object.fromEntries(results);
      } catch (e) {
        // the list itself reports errors
      }
    },
    openTicket(code) {
      navigate(this.$router, { path: "/dashboard/tickets", query: { ...this.$route.query, sr: code } });
    },
    // Closing (X, Esc, backdrop) drops ?sr; Back already did if that's how it closed.
    closeTicket() {
      if (!this.openCode) return;
      const query = { ...this.$route.query };
      delete query.sr;
      navigate(this.$router, { path: "/dashboard/tickets", query });
    },
    selectTile(tile) {
      if (tile.key === "all") this.setFilter("stage", null, { outcome: null });
      else this.setFilter("stage", tile.key, { outcome: tile.stage.outcome === "open" ? null : "all" });
    },
    sortBy(sort) {
      this.setFilter("sort", sort === this.defaultSort ? null : sort);
    },
    searchSoon() {
      clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(this.applySearch, 400);
    },
    applySearch() {
      clearTimeout(this.searchTimer);
      const q = this.qInput.trim() || null;
      if (q !== this.f.q) this.setFilter("q", q);
    },
    clearSearch() {
      this.qInput = "";
      this.setFilter("q", null);
    },
    clearFilters() {
      this.qInput = "";
      const query = {};
      if (this.f.pipeline) query.pipeline = this.f.pipeline;
      if (this.$route.query.sort) query.sort = this.$route.query.sort;
      navigate(this.$router, { path: "/dashboard/tickets", query });
    },
  },
};
</script>

<style scoped>
.count-pill {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 var(--sr-space-3);
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-semibold);
  letter-spacing: 0;
  color: var(--sr-on-primary);
  background: var(--sr-primary);
  border-radius: var(--sr-radius-pill);
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sr-space-3);
  margin-bottom: var(--sr-space-5);
}
.toolbar > .custom-select {
  flex: 1 1 0;
  width: auto;
  min-width: 128px;
  max-width: 210px;
}
.toolbar-search {
  position: relative;
  flex: 1.6 1 0;
  min-width: 180px;
  max-width: 340px;
}
.toolbar-search .form-control {
  padding-left: 36px;
}
.field-icon {
  position: absolute;
  top: 50%;
  left: 12px;
  z-index: 1;
  color: var(--sr-text-muted);
  transform: translateY(-50%);
  pointer-events: none;
}
.sort-field {
  position: relative;
  flex: 1.2 1 0;
  min-width: 176px;
  max-width: 220px;
}
.sort-field .custom-select {
  padding-left: 36px;
}
.clear-btn {
  white-space: nowrap;
}
.filters-btn {
  position: relative;
}
.filters-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-semibold);
  color: var(--sr-on-primary);
  background: var(--sr-primary);
  border-radius: var(--sr-radius-pill);
}

.card-list {
  display: flex;
  flex-direction: column;
  gap: var(--sr-space-3);
}
.card-list.is-refreshing {
  opacity: 0.55;
}

.list-footer {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--sr-space-3);
  margin-top: var(--sr-space-4);
}

@media (max-width: 767.98px) {
  .toolbar {
    flex-wrap: nowrap;
    gap: var(--sr-space-2);
    margin-bottom: var(--sr-space-4);
  }
  .toolbar-search {
    flex: 1;
    min-width: 0;
    max-width: none;
  }
  .list-footer {
    justify-content: center;
  }
  .view-switch {
    flex: 1;
  }
}
</style>
