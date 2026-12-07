<template>
  <!-- Icon-only button. `label` is required: it's the accessible name and the tooltip. -->
  <b-button
    :variant="variant"
    :size="size"
    :disabled="disabled"
    :aria-label="label"
    :title="label"
    :aria-expanded="expanded === null ? null : String(expanded)"
    :aria-controls="controls"
    class="icon-btn"
    v-bind="$attrs"
    v-on="$listeners"
  >
    <app-icon :name="icon" :size="size === 'sm' ? 16 : 18"></app-icon>
  </b-button>
</template>

<script>
export default {
  name: "IconButton",
  inheritAttrs: false,
  props: {
    icon: { type: String, required: true },
    label: { type: String, required: true },
    variant: { type: String, default: "ghost" },
    size: { type: String, default: null },
    disabled: { type: Boolean, default: false },
    expanded: { type: Boolean, default: null },
    controls: { type: String, default: null },
  },
};
</script>

<style scoped>
.icon-btn {
  width: var(--sr-control-h);
  padding: 0;
}
.icon-btn.btn-sm {
  width: var(--sr-control-h-sm);
}
</style>
