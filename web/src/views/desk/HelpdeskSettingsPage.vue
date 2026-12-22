<template>
  <!-- The org's helpdesk rules: reopening, SLAs and the bot, customer
       notifications (AU3), CSAT (Q1), the AI copilot, presence, and privacy
       (retention and erasing a customer's data, DPDP). -->
  <div>
    <page-header title="Helpdesk settings" subtitle="How SRs reopen, who gets told what, and how long data is kept."></page-header>
    <div v-if="!form" class="sr-card sr-card-body"><b-skeleton width="50%"></b-skeleton></div>
    <b-form v-else class="settings" @submit.prevent="save">
      <section class="sr-card sr-card-body">
        <h2 class="section-title">SRs and SLAs</h2>
        <b-form-group label="A solved SR reopens on a customer reply within (days)" label-for="hs-reopen" description="After that it's closed, and a reply makes a follow-up SR.">
          <b-form-input id="hs-reopen" v-model.number="form.reopenDays" type="number" min="0" max="90" class="narrow"></b-form-input>
        </b-form-group>
        <b-form-group label="Default business hours" label-for="hs-hours">
          <b-form-select id="hs-hours" v-model="form.businessHoursId" :options="hoursOptions" class="wide"></b-form-select>
        </b-form-group>
        <b-form-checkbox v-model="form.botCountsAsFirstResponse" switch>A bot reply counts as the first response (unless a policy says otherwise)</b-form-checkbox>
      </section>

      <section class="sr-card sr-card-body">
        <h2 class="section-title">Customer notifications</h2>
        <p class="sr-meta">Sent on the customer's channel by scraperAI (a WhatsApp template, a web chat card, an email), or by email here for SRs without a chat.</p>
        <b-form-checkbox v-model="form.customerNotifications.created">When an SR is created (with its number)</b-form-checkbox>
        <b-form-checkbox v-model="form.customerNotifications.solved">When it's solved</b-form-checkbox>
        <b-form-checkbox v-model="form.customerNotifications.reopened">When it's reopened</b-form-checkbox>
        <b-form-checkbox v-model="form.csatEnabled" class="mt-3">Ask for a 1–5 rating when an SR is solved</b-form-checkbox>
      </section>

      <section class="sr-card sr-card-body">
        <h2 class="section-title">Agents</h2>
        <b-form-checkbox v-model="form.notifyByEmail" switch>Email agents their alerts too (SLA, mentions, assignments)</b-form-checkbox>
        <b-form-group label="Show an agent as away after (minutes without activity)" label-for="hs-away" class="mt-3 mb-0">
          <b-form-input id="hs-away" v-model.number="form.awayAfterMinutes" type="number" min="1" max="240" class="narrow"></b-form-input>
        </b-form-group>
      </section>

      <section class="sr-card sr-card-body">
        <h2 class="section-title">AI copilot</h2>
        <p v-if="!form.ai.available" class="sr-meta text-warning">The AI isn't set up on this server (ANTHROPIC_API_KEY), so these do nothing yet.</p>
        <b-form-checkbox v-model="form.ai.autoTag" switch>Tag and prioritise new SRs from their content</b-form-checkbox>
        <b-form-checkbox v-model="form.ai.autoSummary" switch>Summarise hand-overs at the top of the SR</b-form-checkbox>
      </section>

      <section class="sr-card sr-card-body">
        <h2 class="section-title">Privacy</h2>
        <b-form-group label="Delete closed SRs after (months)" label-for="hs-retention" description="Empty: keep them. Runs once a day.">
          <b-form-input id="hs-retention" v-model="form.retentionMonths" type="number" min="1" max="120" class="narrow" placeholder="Keep"></b-form-input>
        </b-form-group>
        <div class="erase">
          <b-form-group label="Erase a customer's data" label-for="hs-erase" description="Every SR and its activity for this mobile or email, for good." class="mb-0 flex-grow-1">
            <b-form-input id="hs-erase" v-model="eraseKey" placeholder="10-digit mobile or email"></b-form-input>
          </b-form-group>
          <b-button variant="outline-danger" :disabled="!eraseKey.trim()" @click="erase">Erase</b-button>
        </div>
      </section>

      <div class="save-bar">
        <b-button type="submit" variant="primary" :disabled="saving">Save settings</b-button>
      </div>
    </b-form>
  </div>
</template>

<script>
import toast from "@/toast";
import PageHeader from "@/components/ui/PageHeader.vue";
import { confirmDialog } from "@/components/ui/confirm";
import { srApi, asArray } from "@/services/srTickets";

export default {
  name: "HelpdeskSettingsPage",
  components: { PageHeader },
  data() {
    return { form: null, hours: [], saving: false, eraseKey: "" };
  },
  computed: {
    hoursOptions() {
      return [{ value: null, text: "None (24 × 7)" }, ...this.hours.map((h) => ({ value: h.id, text: h.name }))];
    },
  },
  created() {
    this.load();
  },
  methods: {
    async load() {
      try {
        const [s, h] = await Promise.all([srApi.deskSettings(), srApi.list("business-hours")]);
        this.form = { ...s.data, retentionMonths: s.data.retentionMonths === null ? "" : s.data.retentionMonths };
        this.hours = asArray(h.data, "businessHours");
      } catch (e) {
        // toasted
      }
    },
    async save() {
      const f = this.form;
      this.saving = true;
      try {
        await srApi.updateDeskSettings({
          reopenDays: f.reopenDays,
          businessHoursId: f.businessHoursId,
          botCountsAsFirstResponse: f.botCountsAsFirstResponse,
          customerNotifications: f.customerNotifications,
          csatEnabled: f.csatEnabled,
          notifyByEmail: f.notifyByEmail,
          awayAfterMinutes: f.awayAfterMinutes,
          ai: { autoTag: f.ai.autoTag, autoSummary: f.ai.autoSummary },
          retentionMonths: f.retentionMonths === "" ? null : Number(f.retentionMonths),
        });
        toast.success("Settings saved");
      } catch (e) {
        // toasted
      } finally {
        this.saving = false;
      }
    },
    async erase() {
      const key = this.eraseKey.trim();
      const params = key.includes("@") ? { email: key } : { mobile: key };
      if (!(await confirmDialog(this, { title: `Erase ${key}?`, message: "Every SR for this customer is deleted for good. This is logged in the audit log.", okTitle: "Erase", danger: true }))) return;
      try {
        const { data } = await srApi.eraseCustomer(params);
        toast.success(`${data.deleted} SR${data.deleted === 1 ? "" : "s"} erased`);
        this.eraseKey = "";
      } catch (e) {
        // toasted
      }
    },
  },
};
</script>

<style scoped>
.settings {
  display: flex;
  flex-direction: column;
  gap: var(--sr-space-4);
  max-width: 760px;
}
.section-title {
  font-size: var(--sr-text-md);
  font-weight: var(--sr-weight-semibold);
}
.narrow {
  max-width: 140px;
}
.wide {
  max-width: 360px;
}
.erase {
  display: flex;
  align-items: flex-start;
  gap: var(--sr-space-3);
}
.erase .btn {
  margin-top: 30px;
}
.save-bar {
  position: sticky;
  bottom: 0;
  padding: var(--sr-space-3) 0;
  background: linear-gradient(transparent, var(--sr-surface) 40%);
}
</style>
