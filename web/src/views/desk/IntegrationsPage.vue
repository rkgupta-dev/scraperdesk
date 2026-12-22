<template>
  <!-- How the desk connects: scraperAI (conversations, replies, events both
       ways), inbound email, Slack alerts, outbound webhooks (AU4) and the
       event log between the two products. -->
  <div>
    <page-header title="Integrations" subtitle="scraperAI keeps the conversations; scraperDesk works the SRs. These settings link the two."></page-header>

    <div v-if="!s" class="sr-card sr-card-body"><b-skeleton width="60%"></b-skeleton><b-skeleton width="40%" class="mt-2"></b-skeleton></div>
    <template v-else>
      <section class="sr-card sr-card-body mb-4" aria-labelledby="sai-heading">
        <div class="d-flex align-items-center mb-3">
          <h2 id="sai-heading" class="section-title mb-0">scraperAI</h2>
          <b-badge :variant="s.scraperai.connected ? 'success' : 'light'" class="ml-2">{{ s.scraperai.connected ? "Connected" : "Not connected" }}</b-badge>
          <span v-if="s.scraperai.backlog.pending || s.scraperai.backlog.failed" class="ml-auto sr-meta text-warning">
            {{ s.scraperai.backlog.pending }} events waiting · {{ s.scraperai.backlog.failed }} failed
          </span>
        </div>
        <b-form @submit.prevent="saveScraperai">
          <b-form-row>
            <b-col md="6"><b-form-group label="scraperAI address" label-for="sai-url" description="e.g. https://api.scraperai.in"><b-form-input id="sai-url" v-model="sai.baseUrl" type="url"></b-form-input></b-form-group></b-col>
            <b-col md="6">
              <b-form-group label="Service token" label-for="sai-token" description="A scraperAI service token with chat:read and chat:reply.">
                <b-form-input id="sai-token" v-model="sai.apiToken" type="password" autocomplete="off" :placeholder="s.scraperai.apiTokenConfigured ? 'Saved (leave as is to keep it)' : ''"></b-form-input>
              </b-form-group>
            </b-col>
            <b-col md="6"><b-form-group label="scraperAI client id" label-for="sai-client" description="Links scraperAI sign-ins to this organization (one login)."><b-form-input id="sai-client" v-model="sai.clientId"></b-form-input></b-form-group></b-col>
            <b-col md="6"><b-form-group label="Where desk events go" label-for="sai-events" description="scraperAI's endpoint for status changes, replies and customer notifications."><b-form-input id="sai-events" v-model="sai.eventsUrl" type="url"></b-form-input></b-form-group></b-col>
            <b-col md="6">
              <b-form-group label="Hand-over funnel" label-for="sai-funnel" description="Where the bot's hand-overs and inbound emails become SRs.">
                <b-form-select id="sai-funnel" v-model="sai.handoffPipelineId" :options="funnelOptions"></b-form-select>
              </b-form-group>
            </b-col>
          </b-form-row>
          <div class="d-flex flex-wrap gap-2">
            <b-button type="submit" variant="primary" :disabled="saving">Save</b-button>
            <b-button variant="outline-secondary" :disabled="saving" @click="rotate">New signing secret</b-button>
          </div>
        </b-form>
        <div class="endpoint mt-4">
          <div class="sr-overline">scraperAI sends events to</div>
          <code class="endpoint-url">{{ apiOrigin }}{{ s.scraperai.inboundUrl }}</code>
          <p class="sr-meta mb-0">
            Signed with <code>X-ScraperAI-Signature: sha256=…</code> (HMAC of the body with the signing secret). Types:
            <code>handover</code>, <code>message.created</code>, <code>conversation.closed</code>, <code>csat.received</code>.
          </p>
          <b-alert v-if="secret" show variant="warning" class="mt-3 mb-0">
            Signing secret (shown once, copy it into scraperAI): <code class="secret">{{ secret }}</code>
          </b-alert>
        </div>
      </section>

      <section class="sr-card sr-card-body mb-4" aria-labelledby="email-heading">
        <h2 id="email-heading" class="section-title">Inbound email</h2>
        <p class="sr-meta">Point your mail provider's inbound webhook (Postmark's JSON) here: every email becomes an SR, and replies to an SR's emails land on it.</p>
        <code class="endpoint-url">{{ apiOrigin }}{{ s.inboundEmailUrl }}</code>
      </section>

      <section class="sr-card sr-card-body mb-4" aria-labelledby="slack-heading">
        <h2 id="slack-heading" class="section-title">Slack alerts</h2>
        <b-form class="d-flex flex-wrap gap-2 align-items-end" @submit.prevent="saveSlack">
          <b-form-group label="Incoming webhook URL" label-for="slack-url" class="flex-grow-1 mb-0" description="SLA breaches, at-risk SRs and low ratings are posted here too.">
            <b-form-input id="slack-url" v-model="slack" type="url" placeholder="https://hooks.slack.com/services/…"></b-form-input>
          </b-form-group>
          <b-button type="submit" variant="outline-primary" class="mb-4">Save</b-button>
        </b-form>
      </section>

      <section class="sr-card sr-card-body mb-4" aria-labelledby="wh-heading">
        <div class="d-flex align-items-center mb-2">
          <h2 id="wh-heading" class="section-title mb-0">Webhooks to your systems</h2>
          <b-button size="sm" variant="outline-secondary" class="ml-auto" @click="webhooks.push({ url: '', events: [], active: true })"><app-icon name="plus" :size="14"></app-icon>Add webhook</b-button>
        </div>
        <p class="sr-meta">Each SR event is POSTed as JSON, signed with <code>X-ScraperDesk-Signature: sha256=…</code> using the webhook's secret, and retried until it succeeds.</p>
        <div v-for="(w, i) in webhooks" :key="w.id || `new${i}`" class="webhook">
          <b-form-input v-model="w.url" type="url" placeholder="https://…" aria-label="Webhook URL"></b-form-input>
          <b-form-checkbox-group v-model="w.events" :options="eventOptions" class="wh-events" aria-label="Events (none = all)"></b-form-checkbox-group>
          <b-form-checkbox v-model="w.active" switch>On</b-form-checkbox>
          <icon-button icon="trash-2" label="Remove webhook" size="sm" @click="webhooks.splice(i, 1)"></icon-button>
        </div>
        <b-button size="sm" variant="primary" @click="saveWebhooks">Save webhooks</b-button>
      </section>

      <section aria-labelledby="log-heading">
        <div class="d-flex align-items-center mb-2">
          <h2 id="log-heading" class="sr-overline mb-0">Event log</h2>
          <b-button size="sm" variant="outline-secondary" class="ml-auto mr-2" @click="loadLog">Refresh</b-button>
          <b-button size="sm" variant="outline-secondary" :disabled="!backlog.failed" @click="retry">Retry failed</b-button>
        </div>
        <div class="sr-card">
          <b-table :items="log" :fields="logFields" small responsive show-empty empty-text="No events yet." class="mb-0">
            <template #cell(direction)="{ item }">{{ item.direction === "in" ? "In" : "Out" }}</template>
            <template #cell(status)="{ item }">
              <b-badge :variant="{ delivered: 'success', processed: 'success', pending: 'warning', failed: 'danger' }[item.status] || 'light'">{{ item.status }}</b-badge>
              <div v-if="item.lastError" class="sr-meta">{{ item.lastError }}</div>
            </template>
            <template #cell(target)="{ item }"><span class="text-truncate d-inline-block target">{{ item.target || "—" }}</span></template>
            <template #cell(createdAt)="{ item }">{{ formatRelativeTime(item.createdAt) }}</template>
          </b-table>
        </div>
      </section>
    </template>
  </div>
</template>

<script>
import toast from "@/toast";
import PageHeader from "@/components/ui/PageHeader.vue";
import IconButton from "@/components/ui/IconButton.vue";
import { HTTP } from "@/services/axios";
import { srApi, srState, loadPipelines, formatRelativeTime } from "@/services/srTickets";

const OUT_EVENTS = ["ticket.created", "ticket.status_changed", "ticket.solved", "ticket.assigned", "ticket.reopened", "ticket.reply", "csat.requested"];

export default {
  name: "IntegrationsPage",
  components: { PageHeader, IconButton },
  data() {
    return {
      s: null,
      sai: { baseUrl: "", apiToken: "", clientId: "", eventsUrl: "", handoffPipelineId: null },
      slack: "",
      webhooks: [],
      secret: null,
      saving: false,
      log: [],
      backlog: { pending: 0, failed: 0 },
      eventOptions: OUT_EVENTS.map((e) => ({ value: e, text: e.replace("ticket.", "") })),
      logFields: [
        { key: "createdAt", label: "When" },
        { key: "direction", label: "" },
        { key: "type", label: "Event" },
        { key: "target", label: "To" },
        { key: "attempts", label: "Tries" },
        { key: "status", label: "Status" },
      ],
    };
  },
  computed: {
    // Where the API lives, for the URLs other systems call.
    apiOrigin() {
      return HTTP.defaults.baseURL.replace(/\/api\/?$/, "");
    },
    funnelOptions() {
      return [{ value: null, text: "The first funnel" }, ...srState.pipelines.map((p) => ({ value: p.id, text: p.name }))];
    },
  },
  created() {
    loadPipelines().catch(() => {});
    this.load();
    this.loadLog();
  },
  methods: {
    formatRelativeTime,
    apply(s) {
      this.s = s;
      this.sai = { baseUrl: s.scraperai.baseUrl, apiToken: "", clientId: s.scraperai.clientId, eventsUrl: s.scraperai.eventsUrl, handoffPipelineId: s.scraperai.handoffPipelineId };
      this.slack = s.slackWebhookUrl || "";
      this.webhooks = JSON.parse(JSON.stringify(s.webhooks || []));
      if (s.scraperai.webhookSecret) this.secret = s.scraperai.webhookSecret;
    },
    async load() {
      try {
        const { data } = await srApi.deskSettings();
        this.apply(data);
      } catch (e) {
        // toasted
      }
    },
    async loadLog() {
      try {
        const { data } = await srApi.eventLog();
        this.log = data.events;
        this.backlog = data.backlog;
      } catch (e) {
        // toasted
      }
    },
    async patch(body, message) {
      this.saving = true;
      try {
        const { data } = await srApi.updateDeskSettings(body);
        this.apply(data);
        toast.success(message);
      } catch (e) {
        // toasted
      } finally {
        this.saving = false;
      }
    },
    saveScraperai() {
      const x = { ...this.sai };
      if (!x.apiToken) delete x.apiToken;
      return this.patch({ scraperai: x }, "scraperAI settings saved");
    },
    rotate() {
      return this.patch({ scraperai: { rotateSecret: true } }, "New signing secret made");
    },
    saveSlack() {
      return this.patch({ slackWebhookUrl: this.slack.trim() || null }, "Slack webhook saved");
    },
    saveWebhooks() {
      return this.patch({ webhooks: this.webhooks.filter((w) => w.url.trim()) }, "Webhooks saved");
    },
    async retry() {
      try {
        const { data } = await srApi.retryEvents();
        toast.success(`Retrying ${data.retrying} events`);
        this.loadLog();
      } catch (e) {
        // toasted
      }
    },
  },
};
</script>

<style scoped>
.section-title {
  font-size: var(--sr-text-md);
  font-weight: var(--sr-weight-semibold);
}
.gap-2 {
  gap: var(--sr-space-2);
}
.endpoint-url,
.secret {
  display: inline-block;
  max-width: 100%;
  margin-bottom: var(--sr-space-2);
  padding: var(--sr-space-1) var(--sr-space-2);
  overflow-wrap: anywhere;
  background: var(--sr-gray-50);
  border-radius: var(--sr-radius);
}
.webhook {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sr-space-3);
  margin-bottom: var(--sr-space-3);
  padding-bottom: var(--sr-space-3);
  border-bottom: 1px solid var(--sr-border);
}
.webhook .form-control {
  flex: 1 1 280px;
}
.wh-events {
  font-size: var(--sr-text-sm);
}
.target {
  max-width: 220px;
}
</style>
