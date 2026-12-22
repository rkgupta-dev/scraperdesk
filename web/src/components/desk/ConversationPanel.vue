<template>
  <!-- The customer conversation behind the SR (I1): scraperAI's chat, live,
       with the customer, the bot and the team marked; the AI summary on top
       (C1); and the reply box underneath. -->
  <section class="conv sr-card" aria-labelledby="conv-heading">
    <header class="conv-head">
      <h3 id="conv-heading" class="sr-overline mb-0">Conversation</h3>
      <span v-if="chat" class="conv-channel">
        <app-icon :name="channel.icon" :size="14"></app-icon>{{ channel.text }}
        <template v-if="chat.aiEnabled === false"> · bot off</template>
      </span>
      <span v-if="viewersText" class="conv-viewers" :title="viewersText">
        <app-icon name="eye" :size="14"></app-icon>{{ viewersText }}
      </span>
      <icon-button icon="refresh-cw" label="Refresh conversation" size="sm" class="ml-auto" :disabled="loading" @click="load"></icon-button>
    </header>

    <div v-if="ticket.aiSummary || canSummarize" class="conv-summary">
      <div class="conv-summary-head">
        <app-icon name="sparkles" :size="14"></app-icon>
        <span class="sr-overline mb-0">Summary</span>
        <b-button v-if="canSummarize" variant="link" size="sm" class="ml-auto p-0" :disabled="summarizing" @click="summarize">
          <b-spinner v-if="summarizing" small></b-spinner>{{ ticket.aiSummary ? "Refresh" : "Summarize" }}
        </b-button>
      </div>
      <p v-if="ticket.aiSummary" class="conv-summary-text">{{ ticket.aiSummary }}</p>
      <p v-else class="conv-summary-text text-muted">No summary yet.</p>
    </div>

    <div ref="scroller" class="conv-body" :aria-busy="String(loading)">
      <div v-if="loading && !messages.length" class="conv-loading">
        <b-skeleton width="60%" height="38px"></b-skeleton>
        <b-skeleton width="45%" height="38px" class="ml-auto mt-2"></b-skeleton>
      </div>
      <p v-else-if="error" class="conv-empty"><app-icon name="circle-alert" :size="16"></app-icon>{{ error }}</p>
      <p v-else-if="!messages.length" class="conv-empty">
        <template v-if="!ticket.conversationRef">No chat is linked to this SR. Replies and the customer's emails show here.</template>
        <template v-else>No messages yet.</template>
      </p>
      <ol v-else class="conv-list">
        <li v-for="(m, i) in messages" :key="m.id || i" class="msg" :class="`from-${m.sender}`">
          <div class="msg-bubble">
            <div class="msg-who">
              {{ who(m) }}
              <span v-if="m.delivery && m.delivery !== 'sent'" class="msg-delivery">· {{ deliveryText(m.delivery) }}</span>
            </div>
            <div v-if="m.text" class="msg-text">{{ m.text }}</div>
            <a v-if="m.mediaUrl" :href="m.mediaUrl" target="_blank" rel="noopener" class="msg-media">
              <app-icon name="paperclip" :size="13"></app-icon>{{ m.filename || m.type }}
            </a>
            <time class="msg-time" :datetime="m.at" :title="formatTime(m.at)">{{ formatRelativeTime(m.at) }}</time>
          </div>
          <div v-if="canSplit && m.sender === 'customer' && m.text" class="msg-actions">
            <b-button variant="link" size="sm" class="p-0" @click="$emit('split', m.text)">
              <app-icon name="scissors" :size="13"></app-icon>New SR from this
            </b-button>
          </div>
        </li>
      </ol>
    </div>

    <div class="conv-reply">
      <reply-box
        ref="reply"
        :ticket="ticket"
        :agents="agents"
        :window-open="windowOpen"
        :connected="connected"
        @sent="onSent"
        @changed="$emit('changed')"
      ></reply-box>
    </div>
  </section>
</template>

<script>
import toast from "@/toast";
import IconButton from "@/components/ui/IconButton.vue";
import ReplyBox from "./ReplyBox.vue";
import { srApi, can, channelMeta, formatTime, formatRelativeTime, errorMessage } from "@/services/srTickets";
import { liveState, onLive } from "@/services/live";

const VIEW_PING_MS = 20 * 1000;

export default {
  name: "ConversationPanel",
  components: { IconButton, ReplyBox },
  props: {
    ticket: { type: Object, required: true },
    agents: { type: Array, default: () => [] },
  },
  data() {
    return { messages: [], chat: null, connected: false, windowOpen: true, loading: false, error: null, summarizing: false };
  },
  computed: {
    me() {
      return this.$store.getters.getLoggedInUser;
    },
    channel() {
      const p = this.chat ? this.chat.platform : null;
      return channelMeta(p === "web" ? "webchat" : p);
    },
    canSummarize() {
      return can("ticket:note");
    },
    canSplit() {
      return can("ticket:merge");
    },
    viewersText() {
      const others = (liveState.viewers[this.ticket.code] || []).filter((v) => !this.me || v.id !== this.me.id);
      return others.length ? `${others.map((v) => v.name).join(", ")} also viewing` : "";
    },
  },
  watch: {
    "ticket.code"() {
      this.messages = [];
      this.load();
    },
  },
  created() {
    this.load();
    this.offLive = onLive("ticket.message", (d) => d.code === this.ticket.code && this.load());
  },
  mounted() {
    this.ping();
    this.pinger = setInterval(this.ping, VIEW_PING_MS);
  },
  beforeDestroy() {
    this.offLive();
    clearInterval(this.pinger);
    srApi.view(this.ticket.code, { leaving: true }).catch(() => {});
  },
  methods: {
    formatTime,
    formatRelativeTime,
    // I6: tell the others this SR is open here.
    ping() {
      srApi
        .view(this.ticket.code)
        .then(({ data }) => this.$set(liveState.viewers, this.ticket.code, data.viewers))
        .catch(() => {});
    },
    async load() {
      this.loading = true;
      try {
        const { data } = await srApi.conversation(this.ticket.code, { suppressErrorToast: true });
        this.messages = data.messages || [];
        this.chat = data.chat;
        this.connected = !!data.connected;
        this.windowOpen = data.windowOpen !== false;
        this.error = data.error ? `Couldn't load the chat from scraperAI: ${data.error}` : null;
        this.$nextTick(() => {
          const el = this.$refs.scroller;
          if (el) el.scrollTop = el.scrollHeight;
        });
      } catch (e) {
        this.error = errorMessage(e, "Couldn't load the conversation.");
      } finally {
        this.loading = false;
      }
    },
    async summarize() {
      this.summarizing = true;
      try {
        await srApi.ai(this.ticket.code, "summary");
        toast.success("Summary updated");
        this.$emit("changed");
      } catch (e) {
        // toasted
      } finally {
        this.summarizing = false;
      }
    },
    onSent() {
      this.load();
      this.$emit("changed");
    },
    focusReply(mode) {
      this.$refs.reply.focus(mode);
    },
    who(m) {
      if (m.sender === "customer") return this.ticket.contactName || "Customer";
      if (m.sender === "bot") return "Bot";
      if (m.sender === "system") return "System";
      const via = m.source && m.source !== "scraperdesk" ? ` (via ${m.source})` : "";
      return `${m.agentName || "Team"}${via}`;
    },
    deliveryText(d) {
      return { queued: "queued", failed: "not sent", not_sent: "not sent", sending: "sending" }[d] || d;
    },
  },
};
</script>

<style scoped>
.conv {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.conv-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sr-space-3);
  padding: var(--sr-space-3) var(--sr-space-4);
  border-bottom: 1px solid var(--sr-border);
}
.conv-channel,
.conv-viewers {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
}
.conv-viewers {
  color: var(--sr-warning);
}
.conv-summary {
  padding: var(--sr-space-3) var(--sr-space-4);
  background: var(--sr-tone-purple-bg);
  border-bottom: 1px solid var(--sr-border);
}
.conv-summary-head {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
  color: var(--sr-tone-purple);
}
.conv-summary-text {
  margin: var(--sr-space-1) 0 0;
  font-size: var(--sr-text-sm);
  white-space: pre-line;
}
.conv-body {
  max-height: 460px;
  min-height: 120px;
  overflow-y: auto;
  padding: var(--sr-space-4);
  background: var(--sr-gray-50);
}
.conv-empty {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
  margin: 0;
  font-size: var(--sr-text-sm);
  color: var(--sr-text-muted);
}
.conv-list {
  display: flex;
  flex-direction: column;
  gap: var(--sr-space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}
.msg {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  max-width: 82%;
}
.msg.from-bot,
.msg.from-agent {
  align-self: flex-end;
  align-items: flex-end;
}
.msg.from-system {
  align-self: center;
  align-items: center;
  max-width: 90%;
}
.msg-bubble {
  padding: var(--sr-space-2) var(--sr-space-3);
  background: var(--sr-surface);
  border: 1px solid var(--sr-border);
  border-radius: var(--sr-radius-lg);
}
.from-agent .msg-bubble {
  background: var(--sr-primary-soft);
  border-color: var(--sr-primary-soft-hover);
}
.from-bot .msg-bubble {
  background: var(--sr-tone-purple-bg);
  border-color: transparent;
}
.from-system .msg-bubble {
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
  background: transparent;
  border-style: dashed;
}
.msg-who {
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-semibold);
  color: var(--sr-text-secondary);
}
.msg-delivery {
  color: var(--sr-danger);
  font-weight: var(--sr-weight-regular);
}
.msg-text {
  margin-top: 2px;
  font-size: var(--sr-text-sm);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.msg-media {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: var(--sr-space-1);
  font-size: var(--sr-text-xs);
}
.msg-time {
  display: block;
  margin-top: 2px;
  font-size: 11px;
  color: var(--sr-text-muted);
}
.msg-actions {
  margin-top: 2px;
  font-size: var(--sr-text-xs);
}
.conv-reply {
  padding: var(--sr-space-3);
  border-top: 1px solid var(--sr-border);
}
.conv-reply .reply-box {
  border-radius: var(--sr-radius);
}
@media (max-width: 575.98px) {
  .msg {
    max-width: 92%;
  }
  .conv-body {
    max-height: 60vh;
  }
}
</style>
