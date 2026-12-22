<template>
  <!-- An org's settings. v-model is the whole settings object. -->
  <div>
    <b-form-row>
      <b-col :md="superAdmin ? 7 : 12">
        <b-form-group label="Name" label-size="sm">
          <b-form-input :value="value.name" size="sm" placeholder="e.g. Northwind Logistics" @input="set('name', $event)"></b-form-input>
        </b-form-group>
      </b-col>
      <b-col v-if="superAdmin" md="5">
        <b-form-group label="Login code" label-size="sm" description="Agents type this to sign in.">
          <b-form-input :value="value.slug" size="sm" placeholder="northwind" @input="set('slug', $event.toLowerCase())"></b-form-input>
        </b-form-group>
      </b-col>
    </b-form-row>
    <b-form-row>
      <b-col md="4">
        <b-form-group label="SR code prefix" label-size="sm" :description="`New SRs: ${(value.codePrefix || 'SR').toUpperCase()}000001`">
          <b-form-input :value="value.codePrefix" size="sm" maxlength="6" @input="set('codePrefix', $event.toUpperCase())"></b-form-input>
        </b-form-group>
      </b-col>
      <b-col md="8">
        <b-form-group label="Timezone" label-size="sm" description="Used for “today”, follow-ups due and reports. No daylight saving.">
          <b-form-select :value="value.utcOffsetMinutes" size="sm" :options="timezones" @input="set('utcOffsetMinutes', $event)"></b-form-select>
        </b-form-group>
      </b-col>
    </b-form-row>
    <b-form-row>
      <b-col md="4">
        <b-form-group label="Brand colour" label-size="sm">
          <b-form-input :value="value.brandColor" size="sm" type="color" @input="set('brandColor', $event)"></b-form-input>
        </b-form-group>
      </b-col>
      <b-col md="8">
        <b-form-group label="Logo URL" label-size="sm" description="Optional. An https link; a wide logo shows in the sidebar.">
          <b-form-input :value="value.logoUrl" size="sm" type="url" placeholder="https://…" @input="set('logoUrl', $event)"></b-form-input>
        </b-form-group>
      </b-col>
    </b-form-row>
    <b-form-group label="Icon URL" label-size="sm" description="Optional. An https link to a square image, for the browser tab and the top-left corner. Empty: a square logo, else the organization's initial.">
      <b-form-input :value="value.iconUrl" size="sm" type="url" placeholder="https://…" @input="set('iconUrl', $event)"></b-form-input>
    </b-form-group>
    <b-form-group label="Logo corners" label-size="sm" description="Shows on logos with a filled background; a transparent one has no corners to round. An image used as the browser tab icon keeps its own shape.">
      <div class="corners">
        <segmented-control :value="value.logoShape || 'rounded'" :options="shapes" label="Logo corners" @input="set('logoShape', $event)"></segmented-control>
        <img :src="preview" alt="Logo preview" class="corners-preview" :style="{ borderRadius: `${40 * corner}px` }" />
      </div>
    </b-form-group>
    <b-form-checkbox v-if="superAdmin && showActive" :checked="value.active" switch @input="set('active', $event)">
      Active (inactive orgs can't sign in)
    </b-form-checkbox>
  </div>
</template>

<script>
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import { initialIcon, logoCorner } from "@/services/branding";
import { TIMEZONE_OPTIONS } from "@/services/srTickets";

export default {
  name: "OrgForm",
  components: { SegmentedControl },
  props: {
    value: { type: Object, required: true },
    // Super admins also set the login code and active flag.
    superAdmin: { type: Boolean, default: false },
    showActive: { type: Boolean, default: true },
  },
  data() {
    return {
      timezones: TIMEZONE_OPTIONS,
      shapes: [
        { value: "square", label: "Square" },
        { value: "rounded", label: "Rounded" },
        { value: "circle", label: "Circle" },
      ],
    };
  },
  computed: {
    corner() {
      return logoCorner(this.value.logoShape);
    },
    preview() {
      return this.value.iconUrl || this.value.logoUrl || initialIcon(this.value);
    },
  },
  methods: {
    set(key, val) {
      this.$emit("input", { ...this.value, [key]: val });
    },
  },
};
</script>

<style scoped>
.corners {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sr-space-4);
  align-items: center;
}
.corners-preview {
  max-width: 200px;
  height: 40px;
  object-fit: contain;
}
</style>
