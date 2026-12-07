<template>
  <div class="login-wrap">
    <b-form class="sr-card login-card p-4" @submit.prevent="login">
      <h1 class="mb-2">
        <img :src="logo" alt="scraperDesk" class="login-logo" />
      </h1>
      <p class="login-tagline">Ticketing System Management</p>
      <p class="sr-meta mb-4">Sign in with your work email or username.</p>
      <b-form-group label="Email or username" label-for="login-id" label-size="sm">
        <b-form-input
          id="login-id"
          v-model.trim="employeeId"
          placeholder="you@company.com"
          autocomplete="username"
          inputmode="email"
          autocapitalize="none"
          autocorrect="off"
          spellcheck="false"
          autofocus
        ></b-form-input>
      </b-form-group>
      <b-form-group label="Password" label-size="sm">
        <b-form-input
          v-model="password"
          type="password"
          autocomplete="current-password"
        ></b-form-input>
      </b-form-group>
      <b-alert :show="!!error" variant="danger" class="small py-2">{{
        error
      }}</b-alert>
      <b-button
        type="submit"
        variant="primary"
        block
        :disabled="loading || !employeeId || !password"
      >
        <b-spinner v-if="loading" small class="mr-1"></b-spinner>Sign in
      </b-button>
    </b-form>
  </div>
</template>

<script>
import { errorMessage } from "@/services/srTickets";
import logo from "@/assets/brand/logo.png";

export default {
  name: "LoginView",
  data() {
    return { logo, employeeId: "", password: "", loading: false, error: "" };
  },
  methods: {
    // No organization field: logins (the API's employeeId) are unique across orgs, so the API finds the org.
    async login() {
      this.loading = true;
      this.error = "";
      try {
        await this.$store.dispatch("authRequest", {
          employeeId: this.employeeId,
          password: this.password,
        });
        const redirect = this.$route.query.redirect;
        // A super admin with no org is redirected to /orgs by the guard; that rejection isn't an error.
        this.$router
          .replace(
            typeof redirect === "string" && redirect.startsWith("/")
              ? redirect
              : "/",
          )
          .catch(() => {});
      } catch (error) {
        this.error = errorMessage(error, "Couldn't reach the server.");
      } finally {
        this.loading = false;
      }
    },
  },
};
</script>

<style scoped>
.login-wrap {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
.login-card {
  width: 100%;
  max-width: 360px;
}
.login-logo {
  display: block;
  width: 220px;
  max-width: 100%;
  height: auto;
}
.login-tagline {
  margin-bottom: var(--sr-space-4);
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-semibold);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--sr-text-secondary);
}
</style>
