<template>
  <!-- The SR's most urgent SLA target: "First response · 12 min left". -->
  <span v-if="target" class="sla-chip" :class="`tone-${tone}`" :title="title">
    <app-icon :name="state === 'paused' ? 'pause' : 'timer'" :size="13"></app-icon>
    <span v-if="!compact">{{ label }} · </span>{{ text }}
  </span>
</template>

<script>
import { SLA_TARGETS, slaText, slaTone, formatTime } from "@/services/srTickets";

const RANK = { breached: 3, at_risk: 2, ok: 1, paused: 0 };

export default {
  name: "SlaChip",
  props: {
    slaState: { type: Object, default: null },
    compact: { type: Boolean, default: false },
  },
  computed: {
    // The worst open target; ties go to the soonest due.
    entry() {
      const targets = (this.slaState && this.slaState.targets) || {};
      return Object.entries(targets).sort(([, a], [, b]) => RANK[b.state] - RANK[a.state] || a.remainingMs - b.remainingMs)[0] || null;
    },
    target() {
      return this.entry ? this.entry[1] : null;
    },
    state() {
      return this.target ? this.target.state : null;
    },
    label() {
      const t = SLA_TARGETS.find((x) => x.key === this.entry[0]);
      return t ? t.text : "SLA";
    },
    text() {
      return slaText(this.target);
    },
    tone() {
      return slaTone(this.state);
    },
    title() {
      return `${this.label} due ${formatTime(this.target.dueAt)} (${this.slaState.policyName})`;
    },
  },
};
</script>

<style scoped>
.sla-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 var(--sr-space-2);
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-medium);
  white-space: nowrap;
  border-radius: var(--sr-radius-pill);
}
.tone-quiet {
  color: var(--sr-text-secondary);
  background: var(--sr-gray-100);
}
.tone-warning {
  color: var(--sr-warning);
  background: var(--sr-warning-bg);
}
.tone-danger {
  color: var(--sr-danger);
  background: var(--sr-danger-bg);
}
.tone-neutral {
  color: var(--sr-text-muted);
  background: var(--sr-gray-50);
}
</style>
