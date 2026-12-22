<template>
  <!-- Everything about the customer (I4): past SRs for the number/email,
       their chats in scraperAI, account data from the client's system, and
       the bot's summary of earlier conversations. -->
  <section class="sr-card sr-card-body cust" aria-labelledby="cust-heading">
    <h3 id="cust-heading" class="sr-overline">Customer history</h3>
    <div v-if="loading && !data" class="mt-2"><b-skeleton width="70%"></b-skeleton><b-skeleton width="50%" class="mt-2"></b-skeleton></div>
    <template v-else-if="data">
      <div class="cust-stats">
        <span><strong class="sr-num">{{ data.stats.total }}</strong> SRs</span>
        <span><strong class="sr-num">{{ data.stats.open }}</strong> open</span>
        <span v-if="data.stats.csat !== null"><app-icon name="star" :size="13"></app-icon><strong class="sr-num">{{ data.stats.csat }}</strong>/5</span>
      </div>

      <div v-if="data.summary" class="cust-summary">
        <app-icon name="bot" :size="14"></app-icon>
        <span>{{ data.summary.text }}</span>
      </div>

      <ul v-if="others.length" class="cust-list">
        <li v-for="t in others" :key="t.id">
          <a :href="href(t.code)" class="cust-link" @click="open(t.code, $event)">
            <span class="cust-top">
              <span class="sr-code">{{ t.code }}</span>
              <status-badge :status="t.status"></status-badge>
            </span>
            <span class="cust-title">{{ t.title }}</span>
            <span class="sr-meta">{{ formatRelativeTime(t.createdAt) }}<template v-if="t.pipeline"> · {{ t.pipeline.name }}</template></span>
          </a>
        </li>
      </ul>
      <p v-else class="sr-meta mb-0">No other SRs for this customer.</p>

      <template v-if="data.chats && data.chats.length">
        <h4 class="cust-sub">Chats in scraperAI</h4>
        <ul class="cust-chats">
          <li v-for="c in data.chats" :key="c.chatId">
            <app-icon :name="chatIcon(c.platform)" :size="14"></app-icon>
            <span class="text-truncate">{{ c.lastMessage || c.chatId }}</span>
            <span class="sr-meta ml-auto">{{ formatRelativeTime(c.lastMessageAt) }}</span>
          </li>
        </ul>
      </template>

      <template v-if="accountRows.length">
        <h4 class="cust-sub">Account</h4>
        <dl class="cust-account">
          <template v-for="r in accountRows">
            <dt :key="`k-${r.key}`">{{ r.key }}</dt>
            <dd :key="`v-${r.key}`">{{ r.value }}</dd>
          </template>
        </dl>
      </template>
      <p v-else-if="!data.connected" class="sr-meta mt-3 mb-0">Connect scraperAI (Settings → Integrations) to see the customer's chats and account here.</p>
    </template>
  </section>
</template>

<script>
import StatusBadge from "./StatusBadge.vue";
import { srApi, formatRelativeTime, ticketPath } from "@/services/srTickets";

export default {
  name: "CustomerPanel",
  components: { StatusBadge },
  props: { ticket: { type: Object, required: true } },
  data() {
    return { data: null, loading: false };
  },
  computed: {
    others() {
      return ((this.data && this.data.tickets) || []).filter((t) => t.code !== this.ticket.code).slice(0, 8);
    },
    // The client's customer API answer, flattened to a few lines.
    accountRows() {
      const a = this.data && this.data.account;
      if (!a || typeof a !== "object") return [];
      const src = a.customer || a.account || a.data || a;
      return Object.entries(src)
        .filter(([, v]) => v !== null && v !== "" && typeof v !== "object")
        .slice(0, 12)
        .map(([k, v]) => ({ key: k.replace(/[_-]+/g, " "), value: String(v) }));
    },
  },
  watch: {
    "ticket.code"() {
      this.load();
    },
  },
  created() {
    this.load();
  },
  methods: {
    formatRelativeTime,
    async load() {
      const t = this.ticket;
      const params = {};
      // Masked contacts (no customer:contact) can't be looked up: fall back to the SR's own chat.
      if (t.contactMobile && !t.masked) params.mobile = t.contactMobile;
      if (t.contactEmail && !t.masked) params.email = t.contactEmail;
      if (t.conversationRef) params.chatId = t.conversationRef.chatId;
      if (!params.mobile && !params.email) return;
      this.loading = true;
      try {
        const { data } = await srApi.customer(params, { suppressErrorToast: true });
        this.data = data;
      } catch (e) {
        this.data = null;
      } finally {
        this.loading = false;
      }
    },
    href(code) {
      return this.$router.resolve(ticketPath(code)).href;
    },
    open(code, e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      this.$emit("open-ticket", code);
    },
    chatIcon(platform) {
      return { whatsapp: "message-circle", email: "mail", voice: "phone" }[platform] || "messages-square";
    },
  },
};
</script>

<style scoped>
.cust-stats {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sr-space-3);
  margin-bottom: var(--sr-space-3);
  font-size: var(--sr-text-sm);
  color: var(--sr-text-secondary);
}
.cust-stats span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.cust-summary {
  display: flex;
  gap: var(--sr-space-2);
  margin-bottom: var(--sr-space-3);
  padding: var(--sr-space-2) var(--sr-space-3);
  font-size: var(--sr-text-sm);
  background: var(--sr-tone-purple-bg);
  border-radius: var(--sr-radius);
}
.cust-summary .app-icon {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--sr-tone-purple);
}
.cust-list,
.cust-chats {
  display: flex;
  flex-direction: column;
  gap: var(--sr-space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}
.cust-link {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0 calc(var(--sr-space-2) * -1);
  padding: var(--sr-space-2);
  color: var(--sr-text);
  border-radius: var(--sr-radius);
}
.cust-link:hover {
  color: var(--sr-text);
  text-decoration: none;
  background: var(--sr-gray-50);
}
.cust-top {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
}
.cust-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--sr-text-sm);
}
.cust-sub {
  margin: var(--sr-space-4) 0 var(--sr-space-2);
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-semibold);
  color: var(--sr-text-muted);
}
.cust-chats li {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
  min-width: 0;
  font-size: var(--sr-text-sm);
}
.cust-account {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: var(--sr-space-1) var(--sr-space-3);
  margin: 0;
  font-size: var(--sr-text-sm);
}
.cust-account dt {
  font-weight: var(--sr-weight-regular);
  color: var(--sr-text-muted);
  text-transform: capitalize;
}
.cust-account dd {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>
