<template>
  <!-- Apply a disposition (move the SR to a stage). Simplified from outreach's StageChangeModal. -->
  <b-modal
    :visible="!!stage"
    :title="stage ? `Mark as ${stage.name}` : ''"
    centered
    @hidden="$emit('close')"
    @ok.prevent="submit"
    :ok-title="okTitle"
    :ok-disabled="saving || !valid"
    :ok-variant="okVariant"
  >
    <div v-if="stage">
      <p class="small text-muted mb-2">
        <template v-if="stage.outcome !== 'open'">
          This closes the SR as <strong>{{ outcomeText }}</strong>.
        </template>
        <template v-else>The SR stays open.</template>
      </p>

      <b-form-group v-if="showReason" :label="stage.requiresReason ? 'Reason' : 'Reason (optional)'" label-size="sm">
        <b-form-textarea
          v-model="reason"
          rows="2"
          size="sm"
          :state="reasonTouched && stage.requiresReason && !reason.trim() ? false : null"
          placeholder="Why this disposition?"
          @input="reasonTouched = true"
        ></b-form-textarea>
      </b-form-group>

      <b-form-group
        v-if="stage.outcome === 'open'"
        :label="stage.requiresFollowUp ? 'Follow up on' : 'Follow up on (optional)'"
        label-size="sm"
        description="Shown in your local time."
      >
        <div class="mb-1">
          <b-button
            v-for="q in quickTimes"
            :key="q.key"
            size="sm"
            pill
            :variant="quickKey === q.key ? 'primary' : 'outline-primary'"
            class="mr-1 mb-1"
            @click="pickFollowUp(q)"
          >{{ q.label }}</b-button>
        </div>
        <input v-model="followUpAt" type="datetime-local" class="form-control form-control-sm" :min="nowLocal" @input="quickKey = null" />
        <b-form-input
          v-if="followUpAt"
          v-model.trim="followUpNote"
          size="sm"
          class="mt-1"
          maxlength="200"
          placeholder="What's it about? e.g. call after 5pm (optional)"
        ></b-form-input>
      </b-form-group>

      <b-form-group label="Comment (optional)" label-size="sm" class="mb-0">
        <b-form-textarea v-model="comment" rows="2" size="sm" placeholder="Anything else?"></b-form-textarea>
      </b-form-group>

      <p v-if="blockReason" class="small text-danger mt-2 mb-0">{{ blockReason }}</p>
    </div>
  </b-modal>
</template>

<script>
import moment from "moment";
import { defaultFollowUpLocal, outcomeMeta, FOLLOW_UP_QUICK } from "@/services/srTickets";

const LOCAL_FORMAT = "YYYY-MM-DDTHH:mm";

export default {
  name: "DispositionModal",
  props: {
    // Target stage; the modal is open while this is set.
    stage: { type: Object, default: null },
    saving: { type: Boolean, default: false },
  },
  data() {
    return {
      reason: "",
      reasonTouched: false,
      followUpAt: "",
      followUpNote: "",
      comment: "",
      quickKey: null,
      quickTimes: FOLLOW_UP_QUICK,
    };
  },
  computed: {
    nowLocal() {
      return moment().format(LOCAL_FORMAT);
    },
    showReason() {
      return this.stage.requiresReason || this.stage.outcome !== "open";
    },
    outcomeText() {
      return outcomeMeta(this.stage.outcome).text.toLowerCase();
    },
    okTitle() {
      if (!this.stage) return "Save";
      return this.stage.outcome === "open" ? "Save" : `Close as ${this.outcomeText}`;
    },
    okVariant() {
      return this.stage ? outcomeMeta(this.stage.outcome).variant : "primary";
    },
    blockReason() {
      if (!this.stage) return "";
      if (this.stage.requiresReason && !this.reason.trim()) return this.reasonTouched ? "Add a reason for this disposition." : "";
      if (this.stage.requiresFollowUp && !this.followUpAt) return "Set a follow-up time for this disposition.";
      return "";
    },
    valid() {
      if (!this.stage) return false;
      if (this.stage.requiresReason && !this.reason.trim()) return false;
      if (this.stage.requiresFollowUp && !this.followUpAt) return false;
      return true;
    },
  },
  watch: {
    stage(stage) {
      this.reason = "";
      this.reasonTouched = false;
      this.followUpAt = stage && stage.requiresFollowUp ? defaultFollowUpLocal() : "";
      this.followUpNote = "";
      this.comment = "";
      this.quickKey = null;
    },
  },
  methods: {
    pickFollowUp(q) {
      this.followUpAt = q.at().format(LOCAL_FORMAT);
      this.quickKey = q.key;
    },
    submit() {
      this.reasonTouched = true;
      if (!this.valid) return;
      const body = { stageId: this.stage.id };
      if (this.reason.trim()) body.reason = this.reason.trim();
      if (this.followUpAt && this.stage.outcome === "open") {
        body.followUpAt = new Date(this.followUpAt).toISOString();
        if (this.followUpNote) body.followUpNote = this.followUpNote;
      }
      if (this.comment.trim()) body.comment = this.comment.trim();
      this.$emit("submit", body);
    },
  },
};
</script>
