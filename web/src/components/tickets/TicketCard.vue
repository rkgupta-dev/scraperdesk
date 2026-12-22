<template>
  <!-- One SR as a card (board columns, phone-width lists). The SR code link
       stretches over the whole card: a plain click emits "open" (the list's
       dialog), Cmd/Ctrl-click opens the page in a new tab. The phone link sits above it. -->
  <article class="ticket-card" :class="{ 'is-closed': ticket.active === false }">
    <div class="tc-top">
      <a :href="href" class="sr-code tc-link" @click="onLinkClick">
        {{ ticket.code }}<span class="sr-visually-hidden">: {{ ticket.title }}</span>
      </a>
      <span class="tc-time" :title="`Updated ${formatTime(ticket.updatedAt)}`">{{ formatRelativeTime(ticket.updatedAt) }}</span>
    </div>

    <p class="tc-title">{{ ticket.title }}</p>

    <div class="tc-contact">
      <app-icon name="user" :size="14" class="tc-muted-icon"></app-icon>
      <span class="tc-name">{{ ticket.contactName || "Unknown" }}</span>
      <a v-if="ticket.contactMobile && !ticket.masked" :href="`tel:${ticket.contactMobile}`" class="tc-phone" :aria-label="`Call ${ticket.contactName || 'customer'} on ${ticket.contactMobile}`">
        <app-icon name="phone" :size="14"></app-icon>{{ ticket.contactMobile }}
      </a>
      <span v-else class="tc-phone">{{ ticket.contactMobile || ticket.contactEmail }}</span>
    </div>

    <div v-if="showStage || hasChips || ticket.status" class="tc-chips">
      <status-badge v-if="ticket.status" :status="ticket.status"></status-badge>
      <stage-chip v-if="showStage" :stage="ticket.stage"></stage-chip>
      <span v-if="ticket.outcome === 'open' && ticket.nextFollowUpAt" class="chip" :class="isPast(ticket.nextFollowUpAt) ? 'chip-danger' : 'chip-neutral'">
        <app-icon name="alarm-clock" :size="13"></app-icon>{{ formatRelativeTime(ticket.nextFollowUpAt) }}
      </span>
      <sla-chip v-if="ticket.slaState && ticket.active" :sla-state="ticket.slaState" compact></sla-chip>
      <span v-else-if="slaBreached" class="chip chip-danger"><app-icon name="timer" :size="13"></app-icon>SLA breached</span>
      <b-badge v-if="ticket.priority !== 'normal'" :variant="priorityMeta(ticket.priority).variant">{{ priorityMeta(ticket.priority).text }}</b-badge>
    </div>

    <div class="tc-foot">
      <span v-if="showPipeline && ticket.pipeline" class="tc-pipeline">{{ ticket.pipeline.name }}</span>
      <span class="tc-assignee" :class="{ 'is-empty': !ticket.assignee }">
        <app-icon :name="ticket.assignee ? 'user-check' : 'user-x'" :size="14"></app-icon>
        {{ ticket.assignee ? ticket.assignee.name : "Unassigned" }}
      </span>
    </div>
  </article>
</template>

<script>
import StageChip from "@/components/StageChip.vue";
import StatusBadge from "@/components/desk/StatusBadge.vue";
import SlaChip from "@/components/desk/SlaChip.vue";
import { ticketPath, formatTime, formatRelativeTime, isPast, priorityMeta } from "@/services/srTickets";

export default {
  name: "TicketCard",
  components: { StageChip, StatusBadge, SlaChip },
  props: {
    ticket: { type: Object, required: true },
    showStage: { type: Boolean, default: false },
    showPipeline: { type: Boolean, default: false },
  },
  computed: {
    slaBreached() {
      return this.ticket.outcome === "open" && this.ticket.slaDueAt && isPast(this.ticket.slaDueAt);
    },
    href() {
      return this.$router.resolve(ticketPath(this.ticket.code)).href;
    },
    hasChips() {
      const t = this.ticket;
      return (t.outcome === "open" && t.nextFollowUpAt) || this.slaBreached || t.priority !== "normal";
    },
  },
  methods: {
    formatTime,
    formatRelativeTime,
    isPast,
    priorityMeta,
    onLinkClick(event) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      this.$emit("open", this.ticket.code);
    },
  },
};
</script>

<style scoped>
.ticket-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--sr-space-2);
  padding: var(--sr-space-3) var(--sr-space-4) var(--sr-space-3);
  background: var(--sr-surface);
  border: 1px solid var(--sr-border);
  border-radius: var(--sr-radius-lg);
  box-shadow: var(--sr-shadow-xs);
  transition: border-color var(--sr-duration) var(--sr-ease), box-shadow var(--sr-duration) var(--sr-ease),
    transform var(--sr-duration) var(--sr-ease);
}
.ticket-card:hover {
  border-color: var(--sr-border-strong);
  box-shadow: var(--sr-shadow-md);
}
.ticket-card:focus-within {
  border-color: var(--sr-primary);
}
.tc-top {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
}
.tc-link::after {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 1;
  border-radius: inherit;
}
.tc-link:focus-visible {
  outline: none;
}
.tc-link:focus-visible::after {
  outline: 2px solid var(--sr-primary);
  outline-offset: 2px;
}
.tc-time {
  margin-left: auto;
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
  white-space: nowrap;
}
.tc-title {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  font-size: var(--sr-text-base);
  font-weight: var(--sr-weight-semibold);
  line-height: 1.4;
  color: var(--sr-text);
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow-wrap: anywhere;
}
.is-closed .tc-title {
  color: var(--sr-text-secondary);
}
.tc-contact {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sr-space-1) var(--sr-space-2);
  font-size: var(--sr-text-sm);
  color: var(--sr-text-secondary);
}
.tc-muted-icon {
  color: var(--sr-text-muted);
}
.tc-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tc-phone {
  position: relative;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: var(--sr-space-1);
  min-height: 28px;
  padding: 0 var(--sr-space-2);
  margin: -4px 0;
  font-weight: var(--sr-weight-medium);
  color: var(--sr-success);
  background: var(--sr-success-bg);
  border-radius: var(--sr-radius-pill);
  font-variant-numeric: tabular-nums;
}
.tc-phone:hover {
  color: #085d3a;
  text-decoration: none;
  background: #d1fadf;
}
.tc-chips {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sr-space-1) var(--sr-space-2);
}
.chip {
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
.chip-neutral {
  color: var(--sr-gray-700);
  background: var(--sr-gray-100);
}
.chip-danger {
  color: var(--sr-danger);
  background: var(--sr-danger-bg);
}
.tc-foot {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
  padding-top: var(--sr-space-2);
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
  border-top: 1px solid var(--sr-gray-100);
}
.tc-pipeline {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tc-assignee {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  font-weight: var(--sr-weight-medium);
  color: var(--sr-text-secondary);
  white-space: nowrap;
}
.tc-assignee.is-empty {
  font-weight: var(--sr-weight-regular);
  color: var(--sr-text-muted);
}
</style>
