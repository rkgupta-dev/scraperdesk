<template>
  <!-- The same header on every page: optional back link, title, subtitle, actions. -->
  <header class="page-header">
    <router-link v-if="back" :to="back.to" class="page-back">
      <app-icon name="arrow-left" :size="16"></app-icon>{{ back.label }}
    </router-link>
    <div class="page-header-row">
      <div class="page-header-text">
        <div v-if="eyebrow" class="page-eyebrow">{{ eyebrow }}</div>
        <h1 class="page-title">
          <slot name="title">{{ title }}</slot>
        </h1>
        <p v-if="subtitle || $slots.subtitle" class="page-subtitle">
          <slot name="subtitle">{{ subtitle }}</slot>
        </p>
      </div>
      <div v-if="$slots.default" class="page-actions">
        <slot></slot>
      </div>
    </div>
  </header>
</template>

<script>
export default {
  name: "PageHeader",
  props: {
    title: { type: String, default: "" },
    subtitle: { type: String, default: "" },
    eyebrow: { type: String, default: "" },
    // { to, label }
    back: { type: Object, default: null },
  },
};
</script>

<style scoped>
.page-header {
  margin-bottom: var(--sr-space-6);
}
.page-back {
  display: inline-flex;
  align-items: center;
  gap: var(--sr-space-1);
  min-height: 32px;
  margin-bottom: var(--sr-space-1);
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-medium);
  color: var(--sr-text-muted);
}
.page-back:hover {
  color: var(--sr-text);
  text-decoration: none;
}
.page-header-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sr-space-3) var(--sr-space-4);
}
.page-header-text {
  flex: 1 1 240px;
  min-width: 0;
}
.page-eyebrow {
  margin-bottom: var(--sr-space-1);
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-semibold);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--sr-text-muted);
}
.page-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sr-space-2) var(--sr-space-3);
  margin: 0;
  /* scraperAI's page title: Montserrat 400, headline navy */
  font-family: var(--sr-font-display);
  font-size: 30px;
  font-weight: 400;
  line-height: 40px;
  letter-spacing: -0.01em;
  color: var(--sr-heading);
  overflow-wrap: anywhere;
}
.page-subtitle {
  margin: var(--sr-space-1) 0 0;
  font-size: 15px;
  line-height: 24px;
  color: var(--sr-text-secondary);
}
.page-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sr-space-2);
}
@media (max-width: 575.98px) {
  .page-header {
    margin-bottom: var(--sr-space-4);
  }
  .page-eyebrow {
  margin-bottom: var(--sr-space-1);
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-semibold);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--sr-text-muted);
}
.page-title {
    font-size: 24px;
    line-height: 32px;
  }
  .page-actions {
    width: 100%;
  }
  .page-actions > :only-child {
    flex: 1;
  }
}
</style>
