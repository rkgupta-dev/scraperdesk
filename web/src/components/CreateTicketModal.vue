<template>
  <b-modal
    :visible="visible"
    title="New service request"
    centered
    @hidden="$emit('update:visible', false)"
    @ok.prevent="submit"
    ok-title="Create SR"
    :ok-disabled="saving || !valid"
  >
    <b-form @submit.prevent="submit">
      <b-form-group label="Funnel" label-size="sm">
        <b-form-select v-model="pipelineId" size="sm" :options="pipelineOptions">
          <template #first><b-form-select-option :value="null" disabled>Pick a funnel</b-form-select-option></template>
        </b-form-select>
      </b-form-group>

      <b-form-group label="What's the issue?" label-size="sm">
        <b-form-input v-model.trim="title" size="sm" maxlength="200" placeholder="e.g. Brake noise on Activa"></b-form-input>
      </b-form-group>

      <b-form-row>
        <b-col sm="6">
          <b-form-group label="Customer mobile" label-size="sm" :description="contactEmail ? 'Optional with an email' : null">
            <b-form-input
              v-model="contactMobile"
              size="sm"
              inputmode="tel"
              placeholder="10-digit mobile"
              :state="contactMobile && !validMobile ? false : null"
            ></b-form-input>
          </b-form-group>
        </b-col>
        <b-col sm="6">
          <b-form-group label="Customer name" label-size="sm">
            <b-form-input v-model.trim="contactName" size="sm" placeholder="Optional"></b-form-input>
          </b-form-group>
        </b-col>
      </b-form-row>

      <b-form-row>
        <b-col sm="6">
          <b-form-group label="Customer email" label-size="sm" description="A mobile or an email is needed.">
            <b-form-input v-model.trim="contactEmail" size="sm" type="email" placeholder="Optional" :state="contactEmail && !validEmail ? false : null"></b-form-input>
          </b-form-group>
        </b-col>
        <b-col sm="6">
          <b-form-group label="Came in by" label-size="sm">
            <b-form-select v-model="channel" size="sm" :options="channels"></b-form-select>
          </b-form-group>
        </b-col>
      </b-form-row>

      <b-form-row>
        <b-col sm="6">
          <b-form-group label="Reference" label-size="sm" description="Booking ID, vehicle no., etc.">
            <b-form-input v-model.trim="reference" size="sm" placeholder="Optional"></b-form-input>
          </b-form-group>
        </b-col>
        <b-col sm="6">
          <b-form-group label="Priority" label-size="sm">
            <b-form-select v-model="priority" size="sm" :options="priorities"></b-form-select>
          </b-form-group>
        </b-col>
      </b-form-row>

      <b-form-row>
        <b-col v-if="teams.length" sm="6">
          <b-form-group label="Team" label-size="sm" description="Empty: the funnel's team.">
            <b-form-select v-model="teamId" size="sm" :options="teamOptions"></b-form-select>
          </b-form-group>
        </b-col>
        <b-col :sm="teams.length ? 6 : 12">
          <b-form-group label="Tags" label-size="sm">
            <b-form-tags v-model="tags" size="sm" separator=" ," remove-on-delete placeholder="Optional"></b-form-tags>
          </b-form-group>
        </b-col>
      </b-form-row>

      <b-form-group label="First note" label-size="sm">
        <b-form-textarea v-model="note" rows="2" size="sm" placeholder="Optional"></b-form-textarea>
      </b-form-group>

      <!-- Super admins aren't agents of the org, so they can't take SRs. -->
      <b-form-checkbox v-if="!$store.getters.isSuperAdmin" v-model="assignToMe" size="sm">Assign to me</b-form-checkbox>

      <b-alert :show="!!existingCode" variant="warning" class="small mt-3 mb-0">
        {{ conflictMessage }}
        <router-link :to="ticketPath(existingCode || '')" @click.native="$emit('update:visible', false)">Open {{ existingCode }}</router-link>
      </b-alert>
      <!-- Enter submits -->
      <button type="submit" class="d-none"></button>
    </b-form>
  </b-modal>
</template>

<script>
import toast from "@/toast";
import { srApi, srState, loadPipelines, emitTicketsChanged, PRIORITIES, CHANNELS, deskState, ticketPath, errorMessage, navigate } from "@/services/srTickets";

export default {
  name: "CreateTicketModal",
  props: {
    visible: { type: Boolean, default: false },
    presetPipelineId: { type: Number, default: null },
  },
  data() {
    return this.initialState();
  },
  computed: {
    pipelineOptions() {
      return srState.pipelines.filter((p) => p.active !== false).map((p) => ({ value: p.id, text: p.name }));
    },
    priorities() {
      return PRIORITIES.map((p) => ({ value: p.value, text: p.text }));
    },
    validMobile() {
      return /^(\+?91)?\d{10}$/.test(this.contactMobile.replace(/[\s-]/g, ""));
    },
    validEmail() {
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.contactEmail);
    },
    // A mobile, an email, or both; whatever is filled in must be valid.
    validContact() {
      const mobileOk = !this.contactMobile || this.validMobile;
      const emailOk = !this.contactEmail || this.validEmail;
      return mobileOk && emailOk && (this.validMobile || this.validEmail);
    },
    valid() {
      return !!this.pipelineId && !!this.title && this.validContact;
    },
    channels() {
      return CHANNELS.filter((c) => c.value !== "api").map((c) => ({ value: c.value, text: c.value === "manual" ? "In person / other" : c.text }));
    },
    teams() {
      return deskState.teams;
    },
    teamOptions() {
      return [{ value: null, text: "The funnel's team" }, ...this.teams.map((t) => ({ value: t.id, text: t.name }))];
    },
  },
  watch: {
    visible(open) {
      if (!open) return;
      Object.assign(this.$data, this.initialState());
      loadPipelines()
        .then(() => {
          if (!this.pipelineId && this.pipelineOptions.length === 1) this.pipelineId = this.pipelineOptions[0].value;
        })
        .catch(() => {});
    },
  },
  methods: {
    ticketPath,
    initialState() {
      return {
        pipelineId: this.presetPipelineId || null,
        title: "",
        contactMobile: "",
        contactEmail: "",
        channel: "voice",
        teamId: null,
        tags: [],
        contactName: "",
        reference: "",
        priority: "normal",
        note: "",
        assignToMe: true,
        saving: false,
        existingCode: null,
        conflictMessage: "",
      };
    },
    async submit() {
      if (!this.valid || this.saving) return;
      const body = {
        pipeline: this.pipelineId,
        title: this.title,
        priority: this.priority,
        channel: this.channel,
      };
      if (this.contactMobile) body.contactMobile = this.contactMobile.replace(/[\s-]/g, "");
      if (this.contactEmail) body.contactEmail = this.contactEmail;
      if (this.teamId) body.teamId = this.teamId;
      if (this.tags.length) body.tags = this.tags;
      if (this.contactName) body.contactName = this.contactName;
      if (this.reference) body.reference = this.reference;
      if (this.note.trim()) body.note = this.note.trim();
      if (this.assignToMe && !this.$store.getters.isSuperAdmin) body.assignedAgentId = "me";

      this.saving = true;
      this.existingCode = null;
      try {
        // 409 (already open for this number) is shown in the form, not toasted.
        const { data: ticket } = await srApi.create(body, { suppressErrorToast: true });
        toast.success(`${ticket.code} created`);
        emitTicketsChanged();
        this.$emit("update:visible", false);
        navigate(this.$router, ticketPath(ticket.code));
      } catch (error) {
        const data = error.response && error.response.data;
        if (error.response && error.response.status === 409 && data && data.code) {
          this.existingCode = data.code;
          this.conflictMessage = data.message;
        } else {
          toast.error(errorMessage(error, "Couldn't create the SR"));
        }
      } finally {
        this.saving = false;
      }
    },
  },
};
</script>
