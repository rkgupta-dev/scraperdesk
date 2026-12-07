<template>
  <!-- "Nothing here" with a reason and, ideally, a next step (default slot). -->
  <div class="empty-state" :class="{ compact }" role="status">
    <div class="empty-icon" aria-hidden="true">
      <app-icon :name="icon" :size="22"></app-icon>
    </div>
    <p class="empty-title">{{ title }}</p>
    <p v-if="description" class="empty-description">{{ description }}</p>
    <div v-if="$slots.default" class="empty-actions">
      <slot></slot>
    </div>
  </div>
</template>

<script>
export default {
  name: "EmptyState",
  props: {
    icon: { type: String, default: "inbox" },
    title: { type: String, required: true },
    description: { type: String, default: "" },
    compact: { type: Boolean, default: false },
  },
};
</script>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: var(--sr-space-12) var(--sr-space-6);
  text-align: center;
}
.empty-state.compact {
  padding: var(--sr-space-8) var(--sr-space-4);
}
.empty-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  margin-bottom: var(--sr-space-4);
  color: var(--sr-gray-500);
  background: var(--sr-gray-100);
  border-radius: var(--sr-radius-pill);
}
.empty-title {
  margin: 0;
  font-size: var(--sr-text-md);
  font-weight: var(--sr-weight-semibold);
  color: var(--sr-text);
}
.empty-description {
  max-width: 360px;
  margin: var(--sr-space-1) 0 0;
  color: var(--sr-text-muted);
}
.empty-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--sr-space-2);
  margin-top: var(--sr-space-5);
}
</style>
