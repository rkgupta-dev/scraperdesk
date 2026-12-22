<template>
  <!-- The customer's rating page (Q1), from the link in the "how did we do?" message. No login. -->
  <main class="rate-page">
    <div class="rate-card sr-card sr-card-body">
      <div v-if="loading" aria-busy="true"><b-skeleton width="60%"></b-skeleton><b-skeleton width="80%" class="mt-3"></b-skeleton></div>
      <template v-else-if="error">
        <h1 class="rate-title">This link doesn't work</h1>
        <p class="sr-meta mb-0">{{ error }}</p>
      </template>
      <template v-else-if="done || info.rated">
        <img v-if="info.org.logoUrl" :src="info.org.logoUrl" alt="" class="rate-logo" />
        <h1 class="rate-title">Thank you!</h1>
        <p class="mb-0">Your rating helps {{ info.org.name }} get better.</p>
      </template>
      <template v-else>
        <img v-if="info.org.logoUrl" :src="info.org.logoUrl" alt="" class="rate-logo" />
        <p class="sr-meta mb-1">{{ info.org.name }} · {{ info.code }}</p>
        <h1 class="rate-title">How did we do?</h1>
        <p class="rate-sub">{{ info.title }}</p>
        <div class="stars" role="radiogroup" aria-label="Rating from 1 to 5">
          <button
            v-for="n in 5"
            :key="n"
            type="button"
            role="radio"
            class="star"
            :class="{ on: n <= (hover || score) }"
            :aria-checked="String(n === score)"
            :aria-label="`${n} out of 5`"
            @mouseenter="hover = n"
            @mouseleave="hover = 0"
            @click="score = n"
          >
            <app-icon name="star" :size="34"></app-icon>
          </button>
        </div>
        <label for="rate-comment" class="sr-overline mt-3">Anything to add? (optional)</label>
        <b-form-textarea id="rate-comment" v-model="comment" rows="3" maxlength="2000"></b-form-textarea>
        <b-button variant="primary" block class="mt-3" :disabled="!score || sending" @click="send">Send rating</b-button>
      </template>
    </div>
  </main>
</template>

<script>
import { applyTabBranding } from "@/services/branding";
import { srApi, errorMessage } from "@/services/srTickets";

export default {
  name: "RatePage",
  props: { token: { type: String, required: true } },
  data() {
    return { info: null, loading: true, error: null, score: 0, hover: 0, comment: "", sending: false, done: false };
  },
  async created() {
    try {
      const { data } = await srApi.csat(this.token);
      this.info = data;
      applyTabBranding(data.org, `Rate ${data.org.name}`);
      const preset = Number(this.$route.query.score);
      if (preset >= 1 && preset <= 5) this.score = preset;
    } catch (e) {
      this.error = errorMessage(e, "The link may have expired.");
    } finally {
      this.loading = false;
    }
  },
  methods: {
    async send() {
      this.sending = true;
      try {
        await srApi.rate(this.token, this.score, this.comment.trim() || null);
        this.done = true;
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
.rate-page {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  padding: var(--sr-space-4);
  background: var(--sr-gray-50);
}
.rate-card {
  width: 100%;
  max-width: 440px;
  text-align: center;
}
.rate-logo {
  max-height: 40px;
  border-radius: calc(var(--sr-logo-corner, 0) * 40px);
  margin-bottom: var(--sr-space-3);
}
.rate-title {
  font-family: var(--sr-font-display);
  font-size: var(--sr-text-xl);
  font-weight: 400;
}
.rate-sub {
  color: var(--sr-text-secondary);
}
.stars {
  display: flex;
  justify-content: center;
  gap: var(--sr-space-1);
}
.star {
  padding: var(--sr-space-1);
  color: var(--sr-gray-300);
  background: none;
  border: 0;
}
.star.on {
  color: var(--sr-tone-orange);
}
.star.on ::v-deep svg {
  fill: currentColor;
}
.rate-card .sr-overline {
  display: block;
  text-align: left;
}
</style>
