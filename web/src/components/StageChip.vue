<template>
  <span
    v-if="stage"
    class="stage-chip"
    :style="{ background: stage.color || '#6c757d', color: textColor }"
    >{{ stage.name }}</span
  >
</template>

<script>
import { textColorFor } from "@/services/srTickets";

export default {
  name: "StageChip",
  props: {
    stage: { type: Object, default: null },
  },
  computed: {
    textColor() {
      return textColorFor(this.stage && this.stage.color);
    },
  },
};
</script>

<style scoped>
.stage-chip {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  height: 22px;
  padding: 0 10px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border-radius: var(--sr-radius-pill);
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-semibold);
  line-height: 22px;
  vertical-align: middle;
}
</style>
