<template>
  <!-- Reply to the customer on their channel, or add an internal note (I2, I3).
       "/" opens macros (P1b), "@" mentions a teammate in a note, the AI drafts
       and rewrites (C2, C3). Outside WhatsApp's 24 h window only a template
       can be sent. -->
  <div class="reply-box" :class="`mode-${mode}`">
    <div class="rb-tabs" role="tablist" aria-label="Write">
      <button
        v-if="canReply"
        type="button"
        role="tab"
        class="rb-tab"
        :class="{ active: mode === 'reply' }"
        :aria-selected="String(mode === 'reply')"
        @click="mode = 'reply'"
      >
        <app-icon name="send" :size="15"></app-icon>Reply<span v-if="channelText" class="rb-tab-hint"> · {{ channelText }}</span>
      </button>
      <button
        type="button"
        role="tab"
        class="rb-tab"
        :class="{ active: mode === 'note' }"
        :aria-selected="String(mode === 'note')"
        @click="mode = 'note'"
      >
        <app-icon name="sticky-note" :size="15"></app-icon>Internal note
      </button>
      <span v-if="typingText" class="rb-typing" aria-live="polite">{{ typingText }}</span>
    </div>

    <div v-if="mode === 'reply' && !windowOpen" class="rb-banner" role="status">
      <app-icon name="clock" :size="15"></app-icon>
      <span>Over 24 hours since the customer's last WhatsApp message: only an approved template can be sent.</span>
    </div>
    <div v-else-if="mode === 'reply' && !hasChannel" class="rb-banner rb-banner-quiet" role="status">
      <app-icon name="info" :size="15"></app-icon>
      <span>This SR has no chat or email to reply on. Your reply is saved on the SR; contact the customer another way.</span>
    </div>

    <!-- Template picker (WhatsApp outside the window) -->
    <div v-if="mode === 'reply' && !windowOpen" class="rb-templates">
      <label for="rb-template" class="sr-overline">Template</label>
      <b-form-select id="rb-template" v-model="templateName" :options="templateOptions"></b-form-select>
    </div>

    <div class="rb-input">
      <label :for="inputId" class="sr-visually-hidden">{{ mode === "reply" ? "Reply to the customer" : "Internal note" }}</label>
      <b-form-textarea
        :id="inputId"
        ref="input"
        v-model="text"
        rows="3"
        max-rows="14"
        :disabled="mode === 'reply' && !windowOpen"
        :placeholder="placeholder"
        @input="onInput"
        @keydown="onKeydown"
      ></b-form-textarea>

      <!-- "/" macros and "@" mentions -->
      <ul v-if="suggestions.length" class="rb-suggest" role="listbox" :aria-label="suggestKind === 'macro' ? 'Macros' : 'Teammates'">
        <li
          v-for="(s, i) in suggestions"
          :key="s.key"
          role="option"
          class="rb-suggest-item"
          :class="{ active: i === suggestIndex }"
          :aria-selected="String(i === suggestIndex)"
          @mousedown.prevent="pickSuggestion(s)"
        >
          <app-icon :name="suggestKind === 'macro' ? 'zap' : 'at-sign'" :size="14"></app-icon>
          <span class="rb-suggest-label">{{ s.label }}</span>
          <span v-if="s.hint" class="rb-suggest-hint">{{ s.hint }}</span>
        </li>
      </ul>
    </div>

    <div v-if="files.length" class="rb-files">
      <span v-for="f in files" :key="f.id" class="rb-file">
        <app-icon name="paperclip" :size="13"></app-icon>{{ f.filename }}
        <button type="button" class="rb-file-x" :aria-label="`Remove ${f.filename}`" @click="files = files.filter((x) => x.id !== f.id)">
          <app-icon name="x" :size="12"></app-icon>
        </button>
      </span>
    </div>

    <div v-if="sources.length" class="rb-sources">
      <span class="sr-meta">Drafted from:</span>
      <span v-for="(s, i) in sources" :key="i" class="rb-source">{{ s.label || s.title || s.url }}</span>
    </div>

    <div class="rb-foot">
      <div class="rb-tools">
        <icon-button icon="zap" label="Macros (type /)" size="sm" @click="openMacros"></icon-button>
        <icon-button icon="paperclip" label="Attach an image or PDF" size="sm" :disabled="uploading" @click="$refs.file.click()"></icon-button>
        <input ref="file" type="file" accept="image/png,image/jpeg,image/gif,image/webp,application/pdf" class="d-none" @change="upload" />
        <template v-if="mode === 'reply'">
          <b-button variant="ghost" size="sm" :disabled="aiBusy" @click="draft">
            <b-spinner v-if="aiBusy === 'draft'" small></b-spinner><app-icon v-else name="sparkles" :size="15"></app-icon>Draft
          </b-button>
          <b-dropdown variant="ghost" size="sm" :disabled="!text.trim() || !!aiBusy" toggle-class="rb-ai-toggle" no-flip>
            <template #button-content><app-icon name="wand-sparkles" :size="15"></app-icon>Rewrite</template>
            <b-dropdown-item @click="rewrite('tone')">Warmer tone</b-dropdown-item>
            <b-dropdown-item @click="rewrite('shorten')">Shorter</b-dropdown-item>
            <b-dropdown-item @click="rewrite('fix')">Fix grammar</b-dropdown-item>
            <b-dropdown-divider></b-dropdown-divider>
            <b-dropdown-header>Translate</b-dropdown-header>
            <b-dropdown-item v-for="l in languages" :key="l" @click="rewrite('translate', l)">{{ l }}</b-dropdown-item>
          </b-dropdown>
        </template>
      </div>
      <span class="sr-meta d-none d-md-inline rb-kbd"><kbd class="sr-kbd">Ctrl</kbd> + <kbd class="sr-kbd">Enter</kbd></span>
      <b-button-group v-if="mode === 'reply'">
        <b-button variant="primary" :disabled="!canSend" @click="send(pendingStatus)">
          <b-spinner v-if="sending" small></b-spinner><app-icon v-else name="send" :size="15"></app-icon>{{ sendLabel }}
        </b-button>
        <b-dropdown right variant="primary" :disabled="!canSend" aria-label="Send and set a status" toggle-class="rb-split">
          <b-dropdown-item @click="send('pending')">Send and set Pending</b-dropdown-item>
          <b-dropdown-item @click="send('on_hold')">Send and set On hold</b-dropdown-item>
          <b-dropdown-item @click="send('solved')">Send and Solve</b-dropdown-item>
          <b-dropdown-item v-if="pendingStatus" @click="send(null)">Send without changing the status</b-dropdown-item>
        </b-dropdown>
      </b-button-group>
      <b-button v-else variant="primary" class="rb-note-btn" :disabled="!text.trim() || sending" @click="addNote">
        <b-spinner v-if="sending" small></b-spinner><app-icon v-else name="sticky-note" :size="15"></app-icon>Add note
      </b-button>
    </div>
  </div>
</template>

<script>
import toast from "@/toast";
import IconButton from "@/components/ui/IconButton.vue";
import { confirmDialog } from "@/components/ui/confirm";
import { srApi, asArray, can, channelMeta, statusMeta, mentionedIds, errorMessage } from "@/services/srTickets";
import { liveState } from "@/services/live";

const LANGUAGES = ["Hindi", "Hinglish", "English", "Kannada", "Tamil", "Telugu", "Marathi", "Bengali"];

export default {
  name: "ReplyBox",
  components: { IconButton },
  props: {
    ticket: { type: Object, required: true },
    agents: { type: Array, default: () => [] },
    windowOpen: { type: Boolean, default: true },
    connected: { type: Boolean, default: false },
  },
  data() {
    return {
      mode: can("ticket:reply") ? "reply" : "note",
      text: "",
      files: [],
      sources: [],
      uploading: false,
      sending: false,
      aiBusy: null,
      macros: null,
      templates: [],
      templateName: null,
      pendingStatus: null,
      suggestKind: null,
      suggestQuery: "",
      suggestIndex: 0,
      languages: LANGUAGES,
    };
  },
  computed: {
    me() {
      return this.$store.getters.getLoggedInUser;
    },
    canReply() {
      return can("ticket:reply");
    },
    inputId() {
      return `reply-${this.ticket.code}`;
    },
    hasChannel() {
      return !!(this.ticket.conversationRef || this.ticket.contactEmail);
    },
    channelText() {
      if (this.ticket.conversationRef) return channelMeta(this.ticket.conversationRef.platform === "web" ? "webchat" : this.ticket.conversationRef.platform).text;
      return this.ticket.contactEmail ? "Email" : "";
    },
    placeholder() {
      return this.mode === "reply" ? "Reply to the customer… (type / for macros)" : "Only your team sees notes. @name to mention someone.";
    },
    lastActivityId() {
      return (this.ticket.activities || []).reduce((m, a) => Math.max(m, a.id), 0);
    },
    canSend() {
      if (this.sending) return false;
      if (!this.windowOpen) return !!this.templateName;
      return !!this.text.trim();
    },
    sendLabel() {
      return this.pendingStatus ? `Send · ${statusMeta(this.pendingStatus).text}` : "Send";
    },
    templateOptions() {
      return [{ value: null, text: this.templates.length ? "Pick a template" : "No approved templates" }, ...this.templates.map((t) => ({ value: t.name, text: t.label || t.name }))];
    },
    suggestions() {
      const q = this.suggestQuery.toLowerCase();
      if (this.suggestKind === "macro") {
        return (this.macros || [])
          .filter((m) => m.name.toLowerCase().includes(q))
          .slice(0, 8)
          .map((m) => ({ key: m.id, label: m.name, hint: m.shared ? "Shared" : "Mine", macro: m }));
      }
      if (this.suggestKind === "mention") {
        return this.agents
          .filter((a) => a.status === 1 && (!this.me || a.id !== this.me.id) && a.name.toLowerCase().includes(q))
          .slice(0, 8)
          .map((a) => ({ key: a.id, label: a.name, agent: a }));
      }
      return [];
    },
    typingText() {
      const others = (liveState.viewers[this.ticket.code] || []).filter((v) => v.typing && (!this.me || v.id !== this.me.id));
      return others.length ? `${others.map((v) => v.name).join(", ")} ${others.length > 1 ? "are" : "is"} typing…` : "";
    },
  },
  watch: {
    windowOpen: {
      immediate: true,
      handler(open) {
        if (!open && this.connected && !this.templates.length) this.loadTemplates();
      },
    },
    mode() {
      this.closeSuggest();
    },
  },
  methods: {
    focus(mode) {
      if (mode && (mode !== "reply" || this.canReply)) this.mode = mode;
      this.$nextTick(() => this.$refs.input && this.$refs.input.focus());
    },
    async loadMacros() {
      if (this.macros) return;
      try {
        const { data } = await srApi.list("macros", { suppressErrorToast: true });
        this.macros = asArray(data, "macros");
      } catch (e) {
        this.macros = [];
      }
    },
    async loadTemplates() {
      try {
        const { data } = await srApi.templates({ suppressErrorToast: true });
        this.templates = asArray(data, "templates");
      } catch (e) {
        this.templates = [];
      }
    },
    // ---- "/" and "@" ----
    onInput() {
      const el = this.$refs.input && this.$refs.input.$el;
      const pos = el ? el.selectionStart : this.text.length;
      const before = this.text.slice(0, pos);
      const slash = /(^|\s)\/([\w -]{0,30})$/.exec(before);
      const at = this.mode === "note" && /(^|\s)@([\w .-]{0,30})$/.exec(before);
      if (slash) {
        this.loadMacros();
        this.openSuggest("macro", slash[2]);
      } else if (at) {
        this.openSuggest("mention", at[2]);
      } else this.closeSuggest();
      this.pingTyping();
    },
    openSuggest(kind, query) {
      this.suggestKind = kind;
      this.suggestQuery = query;
      this.suggestIndex = 0;
    },
    closeSuggest() {
      this.suggestKind = null;
      this.suggestQuery = "";
    },
    openMacros() {
      this.loadMacros();
      this.text = `${this.text}${this.text && !/\s$/.test(this.text) ? " " : ""}/`;
      this.openSuggest("macro", "");
      this.focus();
    },
    onKeydown(e) {
      if (this.suggestions.length) {
        if (e.key === "ArrowDown") return e.preventDefault(), (this.suggestIndex = (this.suggestIndex + 1) % this.suggestions.length);
        if (e.key === "ArrowUp") return e.preventDefault(), (this.suggestIndex = (this.suggestIndex - 1 + this.suggestions.length) % this.suggestions.length);
        if (e.key === "Enter" || e.key === "Tab") return e.preventDefault(), this.pickSuggestion(this.suggestions[this.suggestIndex]);
        if (e.key === "Escape") return e.preventDefault(), this.closeSuggest();
      }
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (this.mode === "reply") this.canSend && this.send(this.pendingStatus);
        else this.addNote();
      }
    },
    // Replace the "/query" or "@query" just typed.
    replaceToken(replacement) {
      const el = this.$refs.input && this.$refs.input.$el;
      const pos = el ? el.selectionStart : this.text.length;
      const before = this.text.slice(0, pos).replace(/(^|\s)[/@][\w .-]{0,30}$/, (m, sp) => sp + replacement);
      this.text = before + this.text.slice(pos);
    },
    async pickSuggestion(s) {
      if (this.suggestKind === "mention") {
        this.replaceToken(`@${s.agent.name} `);
        this.closeSuggest();
        return this.focus();
      }
      this.closeSuggest();
      try {
        const { data } = await srApi.applyMacro(this.ticket.code, s.macro.id);
        this.replaceToken("");
        this.text = this.text.trim() ? `${this.text.trim()}\n\n${data.body}` : data.body;
        if (data.status) this.pendingStatus = data.status;
        if (data.changed && data.changed.length) this.$emit("changed");
        s.macro.usageCount = (s.macro.usageCount || 0) + 1;
        this.focus();
      } catch (e) {
        // toasted
      }
    },
    pingTyping() {
      const now = Date.now();
      if (this.lastPing && now - this.lastPing < 3000) return;
      this.lastPing = now;
      srApi.view(this.ticket.code, { typing: true }).catch(() => {});
    },
    // ---- AI ----
    async draft() {
      this.aiBusy = "draft";
      try {
        const { data } = await srApi.ai(this.ticket.code, "draft");
        this.text = data.text;
        this.sources = data.sources || [];
        this.focus();
      } catch (e) {
        // toasted
      } finally {
        this.aiBusy = null;
      }
    },
    async rewrite(mode, language) {
      this.aiBusy = "rewrite";
      try {
        const { data } = await srApi.ai(this.ticket.code, "rewrite", { text: this.text, mode, language });
        this.text = data.text;
        this.focus();
      } catch (e) {
        // toasted
      } finally {
        this.aiBusy = null;
      }
    },
    // ---- Files ----
    async upload(e) {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      if (file.size > 10 * 1024 * 1024) return toast.error("Files can be up to 10 MB.");
      this.uploading = true;
      try {
        const { data } = await srApi.upload(this.ticket.code, file);
        this.files.push(data);
      } catch (err) {
        // toasted
      } finally {
        this.uploading = false;
      }
    },
    // ---- Send ----
    reset() {
      this.text = "";
      this.files = [];
      this.sources = [];
      this.pendingStatus = null;
      this.templateName = null;
    },
    async send(status, force = false) {
      if (!this.canSend && !force) return;
      this.sending = true;
      const body = {
        body: this.text.trim(),
        status: status || undefined,
        attachmentIds: this.files.map((f) => f.id),
        lastSeenActivityId: this.lastActivityId,
        force,
      };
      if (!this.windowOpen && this.templateName) body.template = { name: this.templateName, language: this.ticket.language || "en", params: [this.ticket.contactName || "", this.ticket.code] };
      try {
        const { data } = await srApi.reply(this.ticket.code, body, { suppressErrorToast: true });
        const d = data.activity.meta.delivery;
        if (d === "sent") toast.success("Reply sent");
        else if (d === "queued") toast.error("scraperAI is unreachable; the reply is queued and will be retried.", "Not sent yet");
        else if (d === "failed") toast.error(data.activity.meta.reason || "The reply couldn't be sent.", "Not sent");
        else toast.success("Reply saved (no channel to send it on)");
        if (data.activity.meta.statusError) toast.error(data.activity.meta.statusError);
        this.reset();
        this.$emit("sent");
      } catch (error) {
        const res = error.response && error.response.data;
        if (res && res.code === "collision") {
          this.sending = false;
          const who = res.activity && res.activity.agent ? res.activity.agent.name : "Someone";
          const ok = await confirmDialog(this, { title: `${who} just replied`, message: `"${(res.activity && res.activity.body) || ""}". Send yours as well?`, okTitle: "Send anyway" });
          this.$emit("changed");
          if (ok) return this.send(status, true);
          return;
        }
        toast.error(errorMessage(error, "The reply couldn't be sent."));
      } finally {
        this.sending = false;
      }
    },
    async addNote() {
      const text = this.text.trim();
      if (!text || this.sending) return;
      this.sending = true;
      try {
        await srApi.note(this.ticket.code, text, mentionedIds(text, this.agents), this.files.map((f) => f.id));
        this.reset();
        this.$emit("sent");
      } catch (e) {
        // toasted
      } finally {
        this.sending = false;
      }
    },
  },
};
</script>

<style scoped>
.reply-box {
  position: relative;
  background: var(--sr-surface);
  border: 1px solid var(--sr-border);
  border-radius: var(--sr-radius-lg);
}
.mode-note {
  background: var(--sr-tone-orange-bg);
  border-color: var(--sr-warning-border);
}
.rb-tabs {
  display: flex;
  align-items: center;
  gap: var(--sr-space-1);
  padding: var(--sr-space-2) var(--sr-space-3) 0;
}
.rb-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 var(--sr-space-3);
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-medium);
  color: var(--sr-text-muted);
  background: transparent;
  border: 0;
  border-radius: var(--sr-radius-pill);
}
.rb-tab.active {
  color: var(--sr-text);
  background: var(--sr-gray-100);
}
.mode-note .rb-tab.active {
  background: var(--sr-surface);
}
.rb-tab-hint {
  color: var(--sr-text-muted);
  font-weight: var(--sr-weight-regular);
}
.rb-typing {
  margin-left: auto;
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
}
.rb-banner {
  display: flex;
  gap: var(--sr-space-2);
  margin: var(--sr-space-2) var(--sr-space-3) 0;
  padding: var(--sr-space-2) var(--sr-space-3);
  font-size: var(--sr-text-sm);
  color: var(--sr-warning);
  background: var(--sr-warning-bg);
  border-radius: var(--sr-radius);
}
.rb-banner-quiet {
  color: var(--sr-text-secondary);
  background: var(--sr-gray-50);
}
.rb-banner .app-icon {
  flex-shrink: 0;
  margin-top: 2px;
}
.rb-templates {
  margin: var(--sr-space-2) var(--sr-space-3) 0;
}
.rb-input {
  position: relative;
  padding: var(--sr-space-2) var(--sr-space-3) 0;
}
.rb-input .form-control {
  border: 0;
  box-shadow: none;
  padding: var(--sr-space-2) 0;
  background: transparent;
  resize: none;
}
.rb-suggest {
  position: absolute;
  bottom: 100%;
  left: var(--sr-space-3);
  z-index: 20;
  min-width: 260px;
  max-width: calc(100% - 24px);
  margin: 0 0 var(--sr-space-1);
  padding: var(--sr-space-1);
  list-style: none;
  background: var(--sr-surface);
  border: 1px solid var(--sr-border);
  border-radius: var(--sr-radius);
  box-shadow: var(--sr-shadow-lg);
}
.rb-suggest-item {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
  padding: var(--sr-space-2);
  font-size: var(--sr-text-sm);
  border-radius: var(--sr-radius-sm, 6px);
  cursor: pointer;
}
.rb-suggest-item.active {
  background: var(--sr-primary-soft);
}
.rb-suggest-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rb-suggest-hint {
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
}
.rb-files,
.rb-sources {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sr-space-2);
  padding: 0 var(--sr-space-3) var(--sr-space-2);
}
.rb-file,
.rb-source {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px var(--sr-space-2);
  font-size: var(--sr-text-xs);
  background: var(--sr-gray-100);
  border-radius: var(--sr-radius-pill);
}
.rb-file-x {
  display: inline-flex;
  padding: 0;
  color: var(--sr-text-muted);
  background: none;
  border: 0;
}
.rb-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sr-space-2);
  padding: var(--sr-space-2) var(--sr-space-3) var(--sr-space-3);
  border-top: 1px solid var(--sr-border);
}
.rb-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sr-space-1);
  margin-right: auto;
}
.rb-kbd {
  margin-right: var(--sr-space-2);
}
</style>
