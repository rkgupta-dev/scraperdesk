<template>
  <!-- Board view: one column per disposition. Each column loads its own SRs
       with the list API (stage filter), PAGE at a time, with "Load more". -->
  <div class="board-wrap">
    <div ref="scroller" class="board" tabindex="0" role="region" aria-label="SR board, scroll sideways for more dispositions" @scroll="updateEdges">
      <section
        v-for="col in columns"
        :key="col.key"
        class="board-col"
        :style="{ '--col-color': col.color }"
        :aria-label="`${col.name}: ${countText(col)}`"
      >
        <header class="col-head">
          <stage-chip :stage="{ name: col.name, color: col.color }"></stage-chip>
          <span class="col-count sr-num">{{ countText(col) }}</span>
          <span v-if="col.outcome !== 'open'" class="col-outcome">{{ outcomeMeta(col.outcome).text }}</span>
        </header>

        <div class="col-body">
          <template v-if="state(col).loading && !state(col).tickets.length">
            <div v-for="n in 3" :key="n" class="card-skeleton">
              <b-skeleton width="40%"></b-skeleton>
              <b-skeleton width="90%" class="mt-2"></b-skeleton>
              <b-skeleton width="60%" class="mt-2"></b-skeleton>
            </div>
          </template>
          <template v-else>
            <ticket-card v-for="t in state(col).tickets" :key="t.id" :ticket="t" :show-pipeline="showPipeline" @open="$emit('open', $event)"></ticket-card>
            <p v-if="!state(col).tickets.length" class="col-empty">No SRs</p>
            <b-button
              v-if="state(col).tickets.length < state(col).total"
              variant="ghost"
              size="sm"
              block
              :disabled="state(col).loading"
              @click="loadColumn(col, true)"
            >
              <b-spinner v-if="state(col).loading" small></b-spinner>
              Load {{ Math.min(PAGE, state(col).total - state(col).tickets.length) }} more
            </b-button>
          </template>
        </div>
      </section>
    </div>

    <icon-button
      v-if="canScroll.left"
      icon="chevron-left"
      label="Scroll board left"
      variant="outline-secondary"
      class="edge-btn edge-left d-none d-md-inline-flex"
      @click="scrollBy(-1)"
    ></icon-button>
    <icon-button
      v-if="canScroll.right"
      icon="chevron-right"
      label="Scroll board right"
      variant="outline-secondary"
      class="edge-btn edge-right d-none d-md-inline-flex"
      @click="scrollBy(1)"
    ></icon-button>
  </div>
</template>

<script>
import StageChip from "@/components/StageChip.vue";
import TicketCard from "@/components/tickets/TicketCard.vue";
import IconButton from "@/components/ui/IconButton.vue";
import { srApi, asArray, outcomeMeta } from "@/services/srTickets";

const PAGE = 20;

// Same orders as the API's ?sort, to merge columns made of several dispositions.
const byDesc = (k) => (a, b) => (b[k] || "").localeCompare(a[k] || "");
const byAsc = (k) => (a, b) => (a[k] || "~").localeCompare(b[k] || "~");
const SORTS = {
  recent: byDesc("createdAt"),
  updated: byDesc("updatedAt"),
  stageChanged: byDesc("stageChangedAt"),
  followUp: byAsc("nextFollowUpAt"),
  sla: byAsc("slaDueAt"),
};

export default {
  name: "TicketBoard",
  components: { StageChip, TicketCard, IconButton },
  props: {
    // [{ key, name, color, outcome, stageIds: [] }]
    columns: { type: Array, required: true },
    // List filters other than stage/outcome (pipeline, assignee, followUp, q, sort)
    params: { type: Object, required: true },
    showPipeline: { type: Boolean, default: false },
    refreshKey: { type: Number, default: 0 },
  },
  data() {
    return { PAGE, cols: {}, canScroll: { left: false, right: false } };
  },
  computed: {
    // Reload when anything that changes the result set changes.
    signature() {
      return JSON.stringify([this.params, this.columns.map((c) => c.stageIds), this.refreshKey]);
    },
  },
  watch: {
    signature: { handler: "loadAll", immediate: true },
  },
  mounted() {
    window.addEventListener("resize", this.updateEdges);
  },
  beforeDestroy() {
    window.removeEventListener("resize", this.updateEdges);
  },
  methods: {
    outcomeMeta,
    state(col) {
      return this.cols[col.key] || { tickets: [], total: 0, loading: true, offsets: {} };
    },
    countText(col) {
      const s = this.state(col);
      return s.loading && !s.tickets.length ? "…" : String(s.total);
    },
    loadAll() {
      const fresh = {};
      this.columns.forEach((c) => (fresh[c.key] = { tickets: [], total: 0, loading: true, offsets: {}, totals: {} }));
      this.cols = fresh;
      this.generation = (this.generation || 0) + 1;
      this.columns.forEach((c) => this.loadColumn(c, false));
      this.$nextTick(this.updateEdges);
    },
    // A column can span several dispositions (same name in different funnels):
    // fetch the next page of each and merge them in the list's sort order.
    async loadColumn(col, more) {
      const generation = this.generation;
      const s = this.cols[col.key];
      if (!s) return;
      s.loading = true;
      const ids = more ? col.stageIds.filter((id) => (s.offsets[id] || 0) < (s.totals[id] || 0)) : col.stageIds;
      try {
        const results = await Promise.all(
          ids.map((id) =>
            srApi.tickets({ ...this.params, stage: id, outcome: "all", limit: PAGE, offset: more ? s.offsets[id] || 0 : 0 }).then(({ data }) => ({ id, data }))
          )
        );
        if (generation !== this.generation) return;
        let rows = more ? s.tickets.slice() : [];
        results.forEach(({ id, data }) => {
          const page = asArray(data, "tickets");
          rows = rows.concat(page);
          s.offsets[id] = (more ? s.offsets[id] || 0 : 0) + page.length;
          s.totals[id] = Number(data.total) || 0;
        });
        s.tickets = rows.sort(SORTS[this.params.sort] || SORTS.stageChanged);
        s.total = col.stageIds.reduce((sum, id) => sum + (s.totals[id] || 0), 0);
        this.$emit("totals", this.grandTotal());
      } catch (e) {
        // toasted by the interceptor
      } finally {
        if (generation === this.generation) s.loading = false;
      }
    },
    grandTotal() {
      return Object.values(this.cols).reduce((sum, s) => sum + (s.total || 0), 0);
    },
    updateEdges() {
      const el = this.$refs.scroller;
      if (!el) return;
      this.canScroll = { left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 };
    },
    scrollBy(direction) {
      const el = this.$refs.scroller;
      el.scrollBy({ left: direction * Math.max(320, el.clientWidth * 0.8), behavior: "smooth" });
    },
  },
};
</script>

<style scoped>
.board-wrap {
  position: relative;
}
.board {
  display: flex;
  align-items: flex-start;
  gap: var(--sr-space-4);
  overflow-x: auto;
  padding-bottom: var(--sr-space-3);
  scroll-snap-type: x proximity;
  scroll-padding: 0 var(--sr-space-1);
  overscroll-behavior-x: contain;
}
.board:focus-visible {
  outline-offset: 4px;
  border-radius: var(--sr-radius-lg);
}
.board-col {
  display: flex;
  flex-direction: column;
  flex: 0 0 312px;
  max-height: calc(100vh - 290px);
  min-height: 200px;
  background: var(--sr-gray-100);
  border-top: 3px solid var(--col-color, var(--sr-gray-400));
  border-radius: var(--sr-radius-lg);
  scroll-snap-align: start;
}
.col-head {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
  padding: var(--sr-space-3) var(--sr-space-3) var(--sr-space-2);
}
.col-count {
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-semibold);
  color: var(--sr-text-secondary);
}
.col-outcome {
  margin-left: auto;
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
}
.col-body {
  display: flex;
  flex-direction: column;
  gap: var(--sr-space-2);
  padding: 0 var(--sr-space-2) var(--sr-space-2);
  overflow-y: auto;
}
.col-empty {
  margin: 0;
  padding: var(--sr-space-6) 0;
  font-size: var(--sr-text-sm);
  text-align: center;
  color: var(--sr-text-muted);
}
.card-skeleton {
  padding: var(--sr-space-4);
  background: var(--sr-surface);
  border-radius: var(--sr-radius-lg);
}
.edge-btn {
  position: absolute;
  top: 50%;
  z-index: 3;
  width: 36px !important;
  height: 36px;
  border-radius: var(--sr-radius-pill);
  box-shadow: var(--sr-shadow-md);
}
.edge-left {
  left: -14px;
}
.edge-right {
  right: -14px;
}

@media (max-width: 767.98px) {
  .board {
    margin: 0 calc(var(--sr-space-4) * -1);
    padding: 0 var(--sr-space-4) var(--sr-space-3);
    scroll-snap-type: x mandatory;
    scroll-padding: 0 var(--sr-space-4);
  }
  .board-col {
    flex-basis: calc(100vw - 56px);
    max-height: calc(100vh - 240px);
  }
}
</style>
