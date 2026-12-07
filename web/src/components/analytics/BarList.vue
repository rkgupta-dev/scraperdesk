<template>
  <!-- Labelled horizontal bars, scaled to the largest value (or `max`). -->
  <ul class="bar-list">
    <li v-for="item in items" :key="item.key" class="bar-row">
      <component :is="item.to ? 'router-link' : 'span'" :to="item.to" class="bar-label text-truncate" :title="item.label">
        {{ item.label }}
        <span v-if="item.hint" class="sr-meta">· {{ item.hint }}</span>
      </component>
      <div class="bar-track" aria-hidden="true">
        <div class="bar" :style="{ width: width(item.value), background: item.color || 'var(--sr-chart-1)' }"></div>
      </div>
      <span class="bar-value sr-num">{{ item.display !== undefined ? item.display : item.value }}</span>
    </li>
  </ul>
</template>

<script>
export default {
  name: "BarList",
  props: {
    // [{ key, label, value, hint?, display?, color?, to? }]
    items: { type: Array, required: true },
    max: { type: Number, default: null },
  },
  computed: {
    scale() {
      return this.max || Math.max(0, ...this.items.map((i) => i.value));
    },
  },
  methods: {
    width(value) {
      if (!this.scale || !value) return "0";
      return `${Math.max(2, Math.round((value / this.scale) * 100))}%`;
    },
  },
};
</script>

<style scoped>
.bar-list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.bar-row {
  display: flex;
  align-items: center;
  gap: var(--sr-space-3);
  min-height: 28px;
}
.bar-label {
  flex: 0 0 38%;
  max-width: 220px;
  font-size: var(--sr-text-sm);
  color: var(--sr-text);
}
a.bar-label:hover {
  color: var(--sr-primary);
  text-decoration: none;
}
.bar-track {
  flex: 1;
  height: 8px;
  background: var(--sr-gray-100);
  border-radius: var(--sr-radius-pill);
  overflow: hidden;
}
.bar {
  height: 100%;
  border-radius: var(--sr-radius-pill);
}
.bar-value {
  flex: 0 0 auto;
  min-width: 32px;
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-medium);
  text-align: right;
}
</style>
