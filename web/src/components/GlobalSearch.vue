<template>
  <!-- Global search (scraperAI's palette): SRs by code, title, contact or
       mobile, and the pages this user can open. Opened by the shell ("/",
       Ctrl/⌘ K, the top bar pill, the icon column). Full screen on phones. -->
  <b-modal
    :visible="visible"
    hide-header
    hide-footer
    scrollable
    dialog-class="gs-dialog"
    content-class="gs-content"
    body-class="gs-body"
    @shown="focus"
    @hidden="reset"
    @change="$emit('update:visible', $event)"
  >
    <div class="gs-head">
      <app-icon name="search" :size="18" class="gs-head-icon"></app-icon>
      <input
        ref="input"
        v-model="query"
        type="text"
        autocomplete="off"
        spellcheck="false"
        class="gs-input"
        :placeholder="`Search SRs and pages — ${prefix}12, title, name, mobile`"
        aria-label="Search SRs and pages"
        role="combobox"
        aria-autocomplete="list"
        aria-controls="gs-results"
        :aria-expanded="String(rows.length > 0)"
        :aria-activedescendant="rows[cursor] ? `gs-row-${cursor}` : null"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
        @keydown.enter.prevent="choose(rows[cursor])"
        @keydown.esc.prevent="close"
      />
      <b-spinner v-if="loading" small class="gs-spinner" label="Searching"></b-spinner>
      <button v-if="query" type="button" class="gs-clear" aria-label="Clear search" @click="clear">
        <app-icon name="x" :size="16"></app-icon>
      </button>
      <button type="button" class="gs-cancel d-md-none" @click="close">Cancel</button>
      <kbd class="sr-kbd d-none d-md-inline-flex">Esc</kbd>
    </div>

    <div id="gs-results" ref="list" class="gs-results" role="listbox" aria-label="Results">
      <template v-for="group in groups">
        <div :key="`h-${group.id}`" class="gs-group">
          {{ group.label }}<span v-if="group.note" class="gs-group-note"> · {{ group.note }}</span>
        </div>
        <div
          v-for="row in group.rows"
          :id="`gs-row-${row.index}`"
          :key="row.key"
          :ref="`row-${row.index}`"
          class="gs-row"
          :class="{ active: row.index === cursor }"
          role="option"
          :aria-selected="String(row.index === cursor)"
          @click="choose(row)"
          @mousemove="cursor = row.index"
        >
          <!-- An SR -->
          <template v-if="row.type === 'sr'">
            <span class="gs-icon"><app-icon name="ticket" :size="18"></app-icon></span>
            <span class="gs-text">
              <span class="gs-title">
                <span class="sr-code">{{ row.ticket.code }}</span>
                <span class="text-truncate">{{ row.ticket.title }}</span>
              </span>
              <span class="gs-caption text-truncate">{{ srCaption(row.ticket) }}</span>
            </span>
            <stage-chip :stage="row.ticket.stage" class="gs-chip"></stage-chip>
          </template>
          <!-- "See all results" -->
          <template v-else-if="row.type === 'all'">
            <span class="gs-icon"><app-icon name="list" :size="18"></app-icon></span>
            <span class="gs-text">
              <span class="gs-title">See all {{ total }} SRs matching “{{ query.trim() }}”</span>
            </span>
            <app-icon name="arrow-right" :size="16" class="gs-go"></app-icon>
          </template>
          <!-- A page -->
          <template v-else>
            <span class="gs-icon"><app-icon :name="row.icon" :size="18"></app-icon></span>
            <span class="gs-text">
              <span class="gs-title">{{ row.label }}</span>
            </span>
            <span class="gs-section">{{ row.area }}</span>
          </template>
        </div>
      </template>

      <div v-if="!rows.length" class="gs-empty">
        <app-icon name="search-x" :size="22"></app-icon>
        <div class="gs-empty-title">{{ searched ? "Nothing matches" : "Type to search" }}</div>
        <div class="sr-meta">
          {{ searched ? "Try an SR code, part of the title, the contact's name or mobile." : "SR codes, titles, contacts, mobiles and pages." }}
        </div>
      </div>
    </div>

    <div class="gs-foot d-none d-md-flex">
      <span><kbd class="sr-kbd">↑</kbd> <kbd class="sr-kbd">↓</kbd> to move</span>
      <span><kbd class="sr-kbd">Enter</kbd> to open</span>
      <span><kbd class="sr-kbd">Esc</kbd> to close</span>
    </div>
  </b-modal>
</template>

<script>
import StageChip from "@/components/StageChip.vue";
import { srApi, asArray, formatRelativeTime, ticketCodeFrom } from "@/services/srTickets";

const SR_LIMIT = 6;
const DEBOUNCE_MS = 250;

export default {
  name: "GlobalSearch",
  components: { StageChip },
  props: {
    visible: { type: Boolean, default: false },
    // [{ key, label, icon, to, area }] — every page this user can open
    pages: { type: Array, default: () => [] },
    // The org's SR code prefix (SR, NW…)
    prefix: { type: String, default: "SR" },
  },
  data: () => ({
    query: "",
    tickets: [],
    total: 0,
    loading: false,
    // A search has come back for the current text
    searched: false,
    cursor: 0,
    requestId: 0,
  }),
  computed: {
    term() {
      return this.query.trim();
    },
    matchedPages() {
      const t = this.term.toLowerCase();
      if (!t) return this.pages;
      return this.pages.filter((p) => `${p.label} ${p.area}`.toLowerCase().includes(t));
    },
    // Groups for display, with a running index for the keyboard cursor
    groups() {
      let index = 0;
      const out = [];
      const srRows = this.tickets.map((ticket) => ({ type: "sr", key: `sr-${ticket.id}`, ticket, index: index++ }));
      if (this.term && this.total > this.tickets.length) {
        srRows.push({ type: "all", key: "all", index: index++ });
      }
      if (srRows.length) {
        out.push({ id: "sr", label: "Service requests", note: this.total ? String(this.total) : "", rows: srRows });
      }
      const pageRows = this.matchedPages.map((p) => ({ ...p, type: "page", key: `pg-${p.key}`, index: index++ }));
      if (pageRows.length) out.push({ id: "pages", label: "Pages", rows: pageRows });
      return out;
    },
    rows() {
      return this.groups.flatMap((g) => g.rows);
    },
  },
  watch: {
    query() {
      this.cursor = 0;
      this.searched = false;
      clearTimeout(this.timer);
      if (!this.term) {
        this.requestId++;
        this.tickets = [];
        this.total = 0;
        this.loading = false;
        this.searched = false;
        return;
      }
      this.timer = setTimeout(this.searchTickets, DEBOUNCE_MS);
    },
  },
  beforeDestroy() {
    clearTimeout(this.timer);
  },
  methods: {
    async searchTickets() {
      const id = ++this.requestId;
      this.loading = true;
      try {
        const { data } = await srApi.tickets(
          { q: this.term, outcome: "all", sort: "updated", limit: SR_LIMIT },
          { suppressErrorToast: true },
        );
        // A newer search went out meanwhile: drop this one
        if (id !== this.requestId) return;
        this.tickets = asArray(data, "tickets");
        this.total = Number(data && data.total) || this.tickets.length;
      } catch (e) {
        if (id !== this.requestId) return;
        this.tickets = [];
        this.total = 0;
      } finally {
        if (id === this.requestId) {
          this.loading = false;
          this.searched = true;
        }
      }
    },
    srCaption(t) {
      return [t.contactName, t.contactMobile, t.pipeline && t.pipeline.name, formatRelativeTime(t.createdAt)]
        .filter(Boolean)
        .join(" · ");
    },
    move(step) {
      if (!this.rows.length) return;
      this.cursor = (this.cursor + step + this.rows.length) % this.rows.length;
      this.$nextTick(() => {
        const el = this.$refs[`row-${this.cursor}`];
        const node = Array.isArray(el) ? el[0] : el;
        if (node) node.scrollIntoView({ block: "nearest" });
      });
    },
    choose(row) {
      // Enter with nothing highlighted: an exact SR code opens it, anything
      // else lists every match
      if (!row) {
        if (!this.term) return;
        const code = ticketCodeFrom(this.term, this.prefix);
        this.go(code ? `/dashboard/t/${code}` : { path: "/dashboard/tickets", query: { q: this.term, outcome: "all" } });
        return;
      }
      if (row.type === "sr") this.go(`/dashboard/t/${row.ticket.code}`);
      else if (row.type === "all") this.go({ path: "/dashboard/tickets", query: { q: this.term, outcome: "all" } });
      else this.go(row.to);
    },
    go(to) {
      this.$router.push(to).catch(() => {});
      this.close();
    },
    close() {
      this.$emit("update:visible", false);
    },
    clear() {
      this.query = "";
      this.focus();
    },
    focus() {
      this.$nextTick(() => this.$refs.input && this.$refs.input.focus());
    },
    reset() {
      this.query = "";
    },
  },
};
</script>

<style>
/* The modal's own wrappers render outside this component, so these aren't
   scoped. Near the top of the screen, like scraperAI's palette. */
.gs-dialog {
  max-width: 640px;
  margin-top: 10vh;
}
.gs-content {
  overflow: hidden;
  border-radius: var(--sr-radius-xl);
}
.gs-body {
  display: flex;
  flex-direction: column;
  padding: 0;
}
@media (max-width: 767.98px) {
  .gs-dialog {
    max-width: none;
    height: 100%;
    margin: 0;
  }
  .gs-content {
    height: 100%;
    border-radius: 0;
  }
}
</style>

<style scoped>

.gs-head {
  display: flex;
  align-items: center;
  gap: var(--sr-space-3);
  padding: 14px 20px;
  border-bottom: 1px solid var(--sr-border);
}
.gs-head-icon {
  flex-shrink: 0;
  color: var(--sr-text-muted);
}
.gs-input {
  flex: 1;
  min-width: 0;
  height: 32px;
  font-size: var(--sr-text-md);
  color: var(--sr-text);
  background: transparent;
  border: 0;
  outline: none;
}
.gs-input::placeholder {
  color: var(--sr-text-disabled);
}
.gs-spinner {
  flex-shrink: 0;
  color: var(--sr-text-muted);
}
.gs-clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  padding: 0;
  color: var(--sr-text-muted);
  background: none;
  border: 0;
  border-radius: 50%;
}
.gs-clear:hover {
  color: var(--sr-text);
  background: var(--sr-hover);
}
.gs-cancel {
  flex-shrink: 0;
  padding: 0 4px;
  font-size: var(--sr-text-base);
  font-weight: var(--sr-weight-medium);
  color: var(--sr-primary);
  background: none;
  border: 0;
}

.gs-results {
  max-height: min(60vh, 520px);
  overflow-y: auto;
  padding: 6px 10px 10px;
}
.gs-group {
  padding: 10px 10px 6px;
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-medium);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--sr-text-muted);
}
.gs-group-note {
  text-transform: none;
  font-weight: var(--sr-weight-regular);
}
.gs-row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 48px;
  padding: 8px 10px;
  border-radius: var(--sr-radius);
  cursor: pointer;
}
.gs-row.active {
  background: var(--sr-primary-soft);
}
.gs-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 34px;
  height: 34px;
  color: var(--sr-text-secondary);
  background: var(--sr-surface-2);
  border-radius: var(--sr-radius-sm);
}
.gs-row.active .gs-icon {
  color: var(--sr-primary);
  background: var(--sr-surface);
}
.gs-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}
.gs-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  font-size: var(--sr-text-base);
  font-weight: var(--sr-weight-medium);
  color: var(--sr-text);
}
.gs-caption {
  font-size: var(--sr-text-sm);
  color: var(--sr-text-muted);
}
.gs-chip {
  flex-shrink: 0;
  max-width: 140px;
}
.gs-section {
  flex-shrink: 0;
  padding: 2px 10px;
  font-size: var(--sr-text-xs);
  color: var(--sr-text-secondary);
  background: var(--sr-surface-2);
  border-radius: var(--sr-radius-pill);
}
.gs-go {
  flex-shrink: 0;
  color: var(--sr-text-muted);
}
.gs-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 36px 16px;
  text-align: center;
  color: var(--sr-text-muted);
}
.gs-empty-title {
  margin-top: 6px;
  font-weight: var(--sr-weight-semibold);
  color: var(--sr-text);
}
.gs-foot {
  align-items: center;
  gap: 18px;
  padding: 10px 20px;
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
  border-top: 1px solid var(--sr-border);
}

/* Phones: full screen */
@media (max-width: 767.98px) {
  .gs-head {
    padding: 10px 12px;
  }
  .gs-results {
    flex: 1;
    max-height: none;
  }
  .gs-chip {
    display: none;
  }
}
</style>
