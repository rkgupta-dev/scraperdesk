<template>
  <!-- A small set of mutually exclusive options (List / Board, Today / 7 days…). Arrow keys move between them. -->
  <div class="segmented" role="radiogroup" :aria-label="label">
    <button
      v-for="(o, i) in options"
      :key="o.value"
      ref="items"
      type="button"
      role="radio"
      class="segment"
      :class="{ active: o.value === value }"
      :aria-checked="String(o.value === value)"
      :tabindex="o.value === value ? 0 : -1"
      @click="$emit('input', o.value)"
      @keydown.right.prevent="move(i, 1)"
      @keydown.down.prevent="move(i, 1)"
      @keydown.left.prevent="move(i, -1)"
      @keydown.up.prevent="move(i, -1)"
    >
      <app-icon v-if="o.icon" :name="o.icon" :size="16"></app-icon>
      <span :class="{ 'sr-visually-hidden': iconOnly && o.icon }">{{ o.label }}</span>
    </button>
  </div>
</template>

<script>
export default {
  name: "SegmentedControl",
  props: {
    value: { type: [String, Number], default: null },
    // [{ value, label, icon? }]
    options: { type: Array, required: true },
    label: { type: String, required: true },
    iconOnly: { type: Boolean, default: false },
  },
  methods: {
    move(index, step) {
      const next = (index + step + this.options.length) % this.options.length;
      this.$emit("input", this.options[next].value);
      this.$nextTick(() => this.$refs.items[next] && this.$refs.items[next].focus());
    },
  },
};
</script>

<style scoped>
/* scraperAI's pill switch */
.segmented {
  display: inline-flex;
  padding: 3px;
  gap: 2px;
  background: var(--sr-surface-2);
  border-radius: var(--sr-radius-pill);
}
.segment {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--sr-space-2);
  min-height: calc(var(--sr-control-h) - 6px);
  padding: 0 var(--sr-space-3);
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-medium);
  color: var(--sr-text-secondary);
  white-space: nowrap;
  background: transparent;
  border: 0;
  border-radius: var(--sr-radius-pill);
  transition: background-color var(--sr-duration) var(--sr-ease), color var(--sr-duration) var(--sr-ease),
    box-shadow var(--sr-duration) var(--sr-ease);
}
.segment:hover {
  color: var(--sr-text);
}
.segment.active {
  color: var(--sr-primary);
  background: var(--sr-surface);
  box-shadow: var(--sr-shadow-sm);
}
</style>
