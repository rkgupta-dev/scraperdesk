<template>
  <!-- One funnel's dispositions, for the SRs created in the period: how many
       reached each, how long they sat there and where they went next. -->
  <div class="flow">
    <b-table :items="funnel.stages" :fields="fields" small responsive class="mb-0" primary-key="stageId">
      <template #cell(name)="{ item }">
        <router-link :to="{ path: '/dashboard/tickets', query: { pipeline: funnel.slug, stage: String(item.stageId), outcome: item.outcome === 'open' ? undefined : 'all' } }">
          <stage-chip :stage="item"></stage-chip>
        </router-link>
      </template>
      <template #cell(reached)="{ item }">
        <div class="reach">
          <div class="reach-track" aria-hidden="true">
            <div class="reach-bar" :style="{ width: reachWidth(item.reached), background: item.color || 'var(--sr-chart-1)' }"></div>
          </div>
          <span class="sr-num">{{ item.reached }}</span>
          <span class="sr-meta sr-num reach-pct">{{ percentOf(item.reached) }}</span>
        </div>
      </template>
      <template #cell(current)="{ item }">
        <span v-if="item.outcome === 'open'" class="sr-num">{{ item.current }}</span>
        <span v-else class="sr-meta">—</span>
      </template>
      <template #cell(timeIn)="{ item }">
        <template v-if="item.timeIn && item.timeIn.count">
          <span class="sr-num">{{ duration(item.timeIn.medianMs) }}</span>
          <span class="sr-meta d-block">avg {{ duration(item.timeIn.avgMs) }}</span>
        </template>
        <span v-else class="sr-meta">—</span>
      </template>
      <template #cell(next)="{ item }">
        <span v-if="!item.next.length" class="sr-meta">—</span>
        <ul v-else class="next-list">
          <li v-for="n in item.next.slice(0, 3)" :key="n.stageId">
            <app-icon name="arrow-right" :size="12" class="text-muted"></app-icon>
            {{ n.name }} <span class="sr-meta sr-num">{{ n.count }}</span>
          </li>
          <li v-if="item.next.length > 3" class="sr-meta">+{{ item.next.length - 3 }} more</li>
        </ul>
      </template>
    </b-table>
  </div>
</template>

<script>
import StageChip from "@/components/StageChip.vue";
import { formatDuration, formatPercent } from "@/services/srTickets";

export default {
  name: "DispositionFlow",
  components: { StageChip },
  props: {
    // flow[] entry of GET /crm/analytics/report
    funnel: { type: Object, required: true },
  },
  data() {
    return {
      fields: [
        { key: "name", label: "Disposition" },
        { key: "reached", label: "Reached", thStyle: { minWidth: "180px" } },
        { key: "current", label: "Open now", class: "text-right" },
        { key: "timeIn", label: "Time in disposition", class: "text-nowrap" },
        { key: "next", label: "Moved on to" },
      ],
    };
  },
  methods: {
    duration: formatDuration,
    percentOf(n) {
      return this.funnel.cohort ? formatPercent(n / this.funnel.cohort) : "";
    },
    reachWidth(n) {
      return this.funnel.cohort && n ? `${Math.max(2, Math.round((n / this.funnel.cohort) * 100))}%` : "0";
    },
  },
};
</script>

<style scoped>
.reach {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
}
.reach-track {
  flex: 1;
  min-width: 60px;
  height: 8px;
  background: var(--sr-gray-100);
  border-radius: var(--sr-radius-pill);
  overflow: hidden;
}
.reach-bar {
  height: 100%;
  border-radius: var(--sr-radius-pill);
}
.reach-pct {
  min-width: 36px;
  text-align: right;
}
.next-list {
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--sr-text-sm);
  white-space: nowrap;
}
</style>
