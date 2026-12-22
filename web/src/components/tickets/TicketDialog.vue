<template>
  <!-- An SR in a dialog over the list. "Expand" opens the full page. -->
  <b-modal
    :visible="!!code"
    size="xl"
    scrollable
    hide-footer
    :aria-label="shownCode ? `SR ${shownCode}` : 'SR'"
    dialog-class="td-dialog"
    content-class="td-content"
    header-class="td-header"
    body-class="td-body"
    @hidden="$emit('close')"
  >
    <template #modal-header="{ close }">
      <span class="sr-code td-code">{{ shownCode }}</span>
      <div class="td-actions">
        <b-button :to="shownCode ? `/dashboard/t/${shownCode}` : '/dashboard/tickets'" variant="outline-primary" size="sm">
          <app-icon name="external-link" :size="15"></app-icon>Expand
        </b-button>
        <b-button variant="outline-secondary" size="sm" @click="close()">
          <app-icon name="x" :size="15"></app-icon>Close
        </b-button>
      </div>
    </template>
    <ticket-detail v-if="shownCode" :code="shownCode" in-dialog @open-ticket="$emit('open', $event)" @next="$emit('next')"></ticket-detail>
  </b-modal>
</template>

<script>
import TicketDetail from "@/components/tickets/TicketDetail.vue";

export default {
  name: "TicketDialog",
  components: { TicketDetail },
  props: {
    // SR code to show; null closes the dialog.
    code: { type: String, default: null },
  },
  data() {
    // Kept while the dialog animates closed, so the content doesn't blank out.
    return { shownCode: this.code };
  },
  watch: {
    code(code) {
      if (code) this.shownCode = code;
    },
  },
};
</script>

<style>
/* b-modal renders outside this component, so these aren't scoped. */
.td-dialog {
  max-width: min(1240px, calc(100vw - 48px));
}
.td-content {
  overflow: hidden;
}
.td-header {
  display: flex;
  align-items: center;
  gap: var(--sr-space-3);
  padding: var(--sr-space-3) var(--sr-space-4) var(--sr-space-3) var(--sr-space-6);
  border-bottom: 1px solid var(--sr-border);
}
.td-code {
  font-size: var(--sr-text-base);
}
.td-actions {
  display: flex;
  gap: var(--sr-space-2);
  margin-left: auto;
}
.td-body {
  padding: var(--sr-space-6);
  background: var(--sr-gray-50);
}
@media (max-width: 575.98px) {
  .td-dialog,
  .modal-dialog-scrollable.td-dialog {
    max-width: none;
    height: 100%;
    max-height: 100%;
    margin: 0;
  }
  .td-dialog .td-content {
    height: 100%;
    max-height: 100%;
    border-radius: 0;
  }
  .td-header {
    padding: var(--sr-space-2) var(--sr-space-2) var(--sr-space-2) var(--sr-space-4);
  }
  .td-body {
    padding: var(--sr-space-4);
  }
}
</style>
