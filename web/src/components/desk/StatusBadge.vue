<template>
  <!-- An SR's helpdesk status (new, open, pending, on hold, solved, closed). -->
  <span class="status-badge" :class="`tone-${meta.tone}`" :title="meta.hint">
    <span class="status-dot" aria-hidden="true"></span>{{ meta.text }}
  </span>
</template>

<script>
import { statusMeta } from "@/services/srTickets";

export default {
  name: "StatusBadge",
  props: { status: { type: String, default: "open" } },
  computed: {
    meta() {
      return statusMeta(this.status);
    },
  },
};
</script>

<style scoped>
.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 22px;
  padding: 0 var(--sr-space-2);
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-semibold);
  white-space: nowrap;
  border-radius: var(--sr-radius-pill);
}
.status-dot {
  width: 6px;
  height: 6px;
  background: currentColor;
  border-radius: 50%;
}
.tone-info {
  color: var(--sr-info);
  background: var(--sr-info-bg);
}
.tone-primary {
  color: var(--sr-primary);
  background: var(--sr-primary-soft);
}
.tone-warning {
  color: var(--sr-warning);
  background: var(--sr-warning-bg);
}
.tone-neutral {
  color: var(--sr-gray-700);
  background: var(--sr-gray-100);
}
.tone-success {
  color: var(--sr-success);
  background: var(--sr-success-bg);
}
.tone-dark {
  color: var(--sr-gray-50);
  background: var(--sr-gray-700);
}
</style>
