<template>
  <!-- Per-disposition counts for one funnel; picking a tile filters the list. -->
  <div class="tiles" role="group" aria-label="Filter by disposition">
    <button
      v-for="t in tiles"
      :key="t.key"
      type="button"
      class="tile"
      :class="{ active: t.active }"
      :style="{ '--tile-color': t.color }"
      :aria-pressed="String(t.active)"
      @click="$emit('select', t)"
    >
      <span class="tile-label">{{ t.label }}</span>
      <span class="tile-count sr-num">
        <b-skeleton v-if="t.count === null" width="32px" height="20px"></b-skeleton>
        <template v-else>{{ t.count }}</template>
      </span>
    </button>
  </div>
</template>

<script>
export default {
  name: "StageTiles",
  props: {
    // [{ key, label, color, count (null while loading), active }]
    tiles: { type: Array, required: true },
  },
};
</script>

<style scoped>
.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(156px, 1fr));
  gap: var(--sr-space-3);
}
.tile {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-height: 72px;
  padding: var(--sr-space-3) var(--sr-space-4);
  text-align: left;
  background: var(--sr-surface);
  border: 1px solid var(--sr-border);
  border-left: 4px solid var(--tile-color, var(--sr-gray-400));
  border-radius: var(--sr-radius);
  box-shadow: var(--sr-shadow-xs);
  transition: border-color var(--sr-duration) var(--sr-ease), box-shadow var(--sr-duration) var(--sr-ease),
    background-color var(--sr-duration) var(--sr-ease);
}
.tile:hover {
  box-shadow: var(--sr-shadow-md);
}
.tile.active {
  background: var(--sr-primary-soft);
  border-color: var(--sr-primary);
  border-left-color: var(--tile-color, var(--sr-primary));
  box-shadow: 0 0 0 1px var(--sr-primary);
}
.tile-label {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-semibold);
  color: var(--sr-text-secondary);
}
.tile-count {
  font-size: var(--sr-text-lg);
  font-weight: var(--sr-weight-semibold);
  line-height: 1.3;
  color: var(--sr-text);
}
@media (max-width: 767.98px) {
  .tiles {
    display: flex;
    margin: 0 calc(var(--sr-space-4) * -1);
    padding: 2px var(--sr-space-4);
    overflow-x: auto;
    scroll-snap-type: x proximity;
    scroll-padding: 0 var(--sr-space-4);
  }
  .tile {
    flex: 0 0 140px;
    scroll-snap-align: start;
  }
}
</style>
