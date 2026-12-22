<template>
  <!-- Desktop SR list. A row click emits "open" (the list shows a dialog);
       Cmd/Ctrl-click opens the full page in a new tab. The SR code link is the
       keyboard target. Sortable headers map to the API's sorts. -->
  <div class="table-responsive">
    <table class="table ticket-table" :class="{ 'is-refreshing': loading && tickets.length }" :aria-busy="String(loading)">
      <caption class="sr-visually-hidden">{{ caption }}</caption>
      <thead>
        <tr>
          <th v-if="selectable" scope="col" class="col-check">
            <b-form-checkbox :checked="allChecked" :indeterminate="someChecked" aria-label="Select all on this page" @change="toggleAll"></b-form-checkbox>
          </th>
          <th v-for="c in columns" :key="c.key" scope="col" :class="c.class" :aria-sort="ariaSort(c)">
            <button v-if="c.sort" type="button" class="th-sort" :class="{ active: sort === c.sort }" @click="$emit('sort', c.sort)">
              {{ c.label }}
              <app-icon :name="sort === c.sort ? (c.asc ? 'arrow-up' : 'arrow-down') : 'arrow-up-down'" :size="13"></app-icon>
            </button>
            <template v-else>{{ c.label }}</template>
          </th>
        </tr>
      </thead>
      <tbody v-if="loading && !tickets.length">
        <tr v-for="n in 6" :key="n" class="skeleton-row">
          <td v-if="selectable"></td>
          <td><b-skeleton width="72px"></b-skeleton></td>
          <td><b-skeleton width="80%"></b-skeleton><b-skeleton width="40%" class="mt-2"></b-skeleton></td>
          <td><b-skeleton width="70%"></b-skeleton></td>
          <td><b-skeleton width="90px" height="22px" class="rounded-pill"></b-skeleton></td>
          <td><b-skeleton width="56px"></b-skeleton></td>
          <td><b-skeleton width="80px"></b-skeleton></td>
          <td><b-skeleton width="90px"></b-skeleton></td>
        </tr>
      </tbody>
      <tbody v-else>
        <tr v-for="t in tickets" :key="t.id" :class="{ 'is-closed': t.active === false, 'is-selected': selected.includes(t.code) }" @click="openRow(t, $event)">
          <td v-if="selectable" class="col-check" @click.stop>
            <b-form-checkbox :checked="selected.includes(t.code)" :aria-label="`Select ${t.code}`" @change="toggle(t.code, $event)"></b-form-checkbox>
          </td>
          <td class="col-code">
            <a :href="hrefFor(t.code)" class="sr-code" @click="onLinkClick(t, $event)">{{ t.code }}</a>
          </td>
          <td class="col-title">
            <div class="row-title">{{ t.title }}</div>
            <div v-if="chipsFor(t).length || (showPipeline && t.pipeline)" class="row-chips">
              <span v-for="c in chipsFor(t)" :key="c.key" class="chip" :class="c.class">
                <app-icon :name="c.icon" :size="13"></app-icon>{{ c.text }}
              </span>
              <span v-if="showPipeline && t.pipeline" class="row-pipeline">{{ t.pipeline.name }}</span>
            </div>
          </td>
          <td class="col-contact">
            <div class="contact-name">{{ t.contactName || "Unknown" }}</div>
            <a v-if="t.contactMobile && !t.masked" :href="`tel:${t.contactMobile}`" class="contact-phone" :aria-label="`Call ${t.contactName || 'customer'} on ${t.contactMobile}`">
              <app-icon name="phone" :size="13"></app-icon>{{ t.contactMobile }}
            </a>
            <span v-else-if="t.contactMobile" class="contact-phone">{{ t.contactMobile }}</span>
            <span v-else-if="t.contactEmail" class="contact-phone"><app-icon name="mail" :size="13"></app-icon>{{ t.contactEmail }}</span>
          </td>
          <td>
            <div class="status-cell">
              <status-badge :status="t.status"></status-badge>
              <stage-chip :stage="t.stage"></stage-chip>
            </div>
          </td>
          <td>
            <b-badge :variant="priorityMeta(t.priority).variant">{{ priorityMeta(t.priority).text }}</b-badge>
          </td>
          <td class="col-assignee">
            <span v-if="t.assignee">{{ t.assignee.name }}</span>
            <span v-else class="text-muted">Unassigned</span>
          </td>
          <td class="col-time">
            <span :title="formatTime(t.updatedAt)">{{ formatRelativeTime(t.updatedAt) }}</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script>
import StageChip from "@/components/StageChip.vue";
import StatusBadge from "@/components/desk/StatusBadge.vue";
import { ticketPath, formatTime, formatRelativeTime, isPast, priorityMeta, slaText, SLA_TARGETS, channelMeta } from "@/services/srTickets";

const COLUMNS = [
  { key: "code", label: "SR", sort: "recent", class: "col-code" },
  { key: "title", label: "Issue" },
  { key: "contact", label: "Customer" },
  { key: "stage", label: "Status", sort: "stageChanged" },
  { key: "priority", label: "Priority", sort: "priority" },
  { key: "assignee", label: "Assignee" },
  { key: "updated", label: "Updated", sort: "updated" },
];

export default {
  name: "TicketTable",
  components: { StageChip, StatusBadge },
  props: {
    // Checkboxes for bulk actions; `selected` is the list of checked codes.
    selectable: { type: Boolean, default: false },
    selected: { type: Array, default: () => [] },
    tickets: { type: Array, default: () => [] },
    loading: { type: Boolean, default: false },
    sort: { type: String, default: null },
    showPipeline: { type: Boolean, default: false },
    caption: { type: String, default: "Service requests" },
  },
  data() {
    return { columns: COLUMNS };
  },
  computed: {
    allChecked() {
      return this.tickets.length > 0 && this.tickets.every((t) => this.selected.includes(t.code));
    },
    someChecked() {
      return !this.allChecked && this.tickets.some((t) => this.selected.includes(t.code));
    },
  },
  methods: {
    toggle(code, on) {
      const next = this.selected.filter((c) => c !== code);
      if (on) next.push(code);
      this.$emit("update:selected", next);
    },
    toggleAll(on) {
      const codes = this.tickets.map((t) => t.code);
      const rest = this.selected.filter((c) => !codes.includes(c));
      this.$emit("update:selected", on ? rest.concat(codes) : rest);
    },
    ticketPath,
    formatTime,
    formatRelativeTime,
    priorityMeta,
    ariaSort(c) {
      if (!c.sort) return null;
      return this.sort === c.sort ? (c.asc ? "ascending" : "descending") : "none";
    },
    chipsFor(t) {
      const chips = [];
      if (t.outcome === "open" && t.nextFollowUpAt) {
        chips.push({ key: "fu", icon: "alarm-clock", text: formatRelativeTime(t.nextFollowUpAt), class: isPast(t.nextFollowUpAt) ? "chip-danger" : "chip-neutral" });
      }
      if (t.slaState && t.active) {
        // The most urgent target (S4): at risk under 25% left, breached past due.
        const rank = { breached: 3, at_risk: 2, ok: 1, paused: 0 };
        const [key, target] = Object.entries(t.slaState.targets).sort(([, a], [, b]) => rank[b.state] - rank[a.state] || a.remainingMs - b.remainingMs)[0] || [];
        if (target) {
          const name = (SLA_TARGETS.find((x) => x.key === key) || {}).text || "SLA";
          const cls = { breached: "chip-danger", at_risk: "chip-warning", paused: "chip-quiet", ok: "chip-quiet" }[target.state];
          chips.push({ key: "sla", icon: target.state === "paused" ? "pause" : "timer", text: `${name} ${slaText(target)}`, class: cls });
        }
      } else if (t.outcome === "open" && t.slaDueAt && t.active !== false) {
        const breached = isPast(t.slaDueAt);
        chips.push({ key: "sla", icon: "timer", text: breached ? "SLA breached" : `SLA ${formatRelativeTime(t.slaDueAt)}`, class: breached ? "chip-danger" : "chip-quiet" });
      }
      if (t.snoozedUntil) chips.push({ key: "snz", icon: "pause", text: `Snoozed · ${formatRelativeTime(t.snoozedUntil)}`, class: "chip-quiet" });
      if (t.channel && !["manual", "api"].includes(t.channel)) chips.push({ key: "ch", icon: channelMeta(t.channel).icon, text: channelMeta(t.channel).text, class: "chip-quiet" });
      (t.tags || []).slice(0, 3).forEach((tag) => chips.push({ key: `tag-${tag}`, icon: "tag", text: tag, class: "chip-quiet" }));
      return chips;
    },
    hrefFor(code) {
      return this.$router.resolve(ticketPath(code)).href;
    },
    // Whole-row click, except on the row's own links and buttons.
    openRow(t, event) {
      if (event.target.closest("a, button")) return;
      if (window.getSelection && String(window.getSelection())) return; // selecting text
      if (event.metaKey || event.ctrlKey) window.open(this.hrefFor(t.code), "_blank");
      else this.$emit("open", t.code);
    },
    // The code link: plain click opens the dialog, modified clicks act as a normal link.
    onLinkClick(t, event) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      this.$emit("open", t.code);
    },
  },
};
</script>

<style scoped>
.ticket-table {
  min-width: 960px;
}
.ticket-table thead th {
  height: 44px;
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-semibold);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.th-sort {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin: -4px -6px;
  padding: 4px 6px;
  font: inherit;
  letter-spacing: inherit;
  text-transform: inherit;
  color: inherit;
  background: transparent;
  border: 0;
  border-radius: var(--sr-radius-sm);
  transition: background-color var(--sr-duration) var(--sr-ease), color var(--sr-duration) var(--sr-ease);
}
.th-sort:hover {
  color: var(--sr-text);
  background: var(--sr-gray-100);
}
.th-sort.active {
  color: var(--sr-primary);
}
.ticket-table tbody tr {
  cursor: pointer;
  transition: background-color var(--sr-duration) var(--sr-ease);
}
.ticket-table tbody tr:hover {
  background: var(--sr-gray-50);
}
.ticket-table tbody .skeleton-row {
  cursor: default;
}
.ticket-table tbody td {
  padding-top: var(--sr-space-4);
  padding-bottom: var(--sr-space-4);
  vertical-align: top;
}
.ticket-table tbody td > .stage-chip,
.ticket-table tbody td > .badge {
  margin-top: 1px;
}
.is-refreshing tbody {
  opacity: 0.55;
  transition: opacity var(--sr-duration) var(--sr-ease);
}
.col-code {
  width: 110px;
  white-space: nowrap;
}
.col-title {
  min-width: 280px;
  max-width: 460px;
}
.row-title {
  display: -webkit-box;
  overflow: hidden;
  font-weight: var(--sr-weight-semibold);
  line-height: 1.45;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow-wrap: anywhere;
}
.is-closed .row-title {
  color: var(--sr-text-secondary);
}
.row-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sr-space-1) var(--sr-space-2);
  margin-top: var(--sr-space-2);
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
.chip-quiet {
  color: var(--sr-text-muted);
  background: transparent;
  padding: 0;
}
.chip-warning {
  color: var(--sr-warning);
  background: var(--sr-warning-bg);
}
.col-check {
  width: 40px;
  padding-right: 0 !important;
}
.status-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}
tr.is-selected td {
  background: var(--sr-primary-soft);
}
.chip-danger {
  color: var(--sr-danger);
  background: var(--sr-danger-bg);
}
.row-pipeline {
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
}
.col-contact {
  min-width: 170px;
}
.contact-name {
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--sr-text);
}
.contact-phone {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 2px;
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-medium);
  color: var(--sr-text-secondary);
  font-variant-numeric: tabular-nums;
}
.contact-phone:hover {
  color: var(--sr-success);
  text-decoration: none;
}
.col-assignee {
  white-space: nowrap;
}
.col-time {
  white-space: nowrap;
  font-size: var(--sr-text-sm);
  color: var(--sr-text-muted);
}
</style>
