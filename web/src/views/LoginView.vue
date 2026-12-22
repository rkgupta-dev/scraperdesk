<template>
  <!-- scraperAI's sign-in: a pale blue sky, one frosted glass card, a
       Montserrat headline, the brand colour only on the main action. -->
  <div class="login">
    <div class="login-sky" aria-hidden="true">
      <span class="cloud cloud-1"></span>
      <span class="cloud cloud-2"></span>
      <span class="cloud cloud-3"></span>
      <span class="grid"></span>
    </div>

    <header class="login-bar">
      <router-link to="/" class="login-brand" aria-label="scraperDesk home">
        <img :src="logo" alt="scraperDesk" class="login-logo" />
      </router-link>
    </header>

    <main class="login-main">
      <p class="login-tagline">Ticketing System Management</p>
      <h1 class="headline">Welcome back</h1>
      <p class="lede">Sign in with your work email or username.</p>

      <b-form class="glass" @submit.prevent="login">
        <b-form-group label="Email or username" label-for="login-id">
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
        <b-form-group label="Password" label-for="login-password">
          <b-form-input
            id="login-password"
            v-model="password"
            type="password"
            placeholder="Your password"
            autocomplete="current-password"
          ></b-form-input>
        </b-form-group>
        <b-alert :show="!!error" variant="danger" class="small py-2">{{ error }}</b-alert>
        <b-button type="submit" variant="primary" block class="send" :disabled="loading || !employeeId || !password">
          <b-spinner v-if="loading" small class="mr-1"></b-spinner>
          <template v-else>Sign in<app-icon name="arrow-right" :size="16"></app-icon></template>
        </b-button>
      </b-form>
    </main>

    <footer class="login-foot">© {{ year }} scraperDesk</footer>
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
  computed: {
    year() {
      return new Date().getFullYear();
    },
  },
  // One login (A1): scraperAI opens /login?sso=<short-lived token>; the API trades it for a desk session.
  async created() {
    const token = this.$route.query.sso;
    if (typeof token !== "string" || !token) return;
    this.loading = true;
    try {
      await this.$store.dispatch("ssoRequest", token);
      this.goOn();
    } catch (error) {
      this.error = errorMessage(error, "Couldn't sign you in from scraperAI.");
      this.$router.replace({ query: { ...this.$route.query, sso: undefined } }).catch(() => {});
    } finally {
      this.loading = false;
    }
  },
  methods: {
    goOn() {
      const redirect = this.$route.query.redirect;
      this.$router.replace(typeof redirect === "string" && redirect.startsWith("/dashboard") ? redirect : "/dashboard").catch(() => {});
    },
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
            typeof redirect === "string" && redirect.startsWith("/dashboard")
              ? redirect
              : "/dashboard",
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
.login {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  overflow: hidden;
  background: var(--sr-bg);
}

/* Sky: soft blue clouds over a faint grid */
.login-sky {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background: linear-gradient(180deg, #dfe8f6 0%, #eef3fa 45%, var(--sr-bg) 85%);
}
.cloud {
  position: absolute;
  border-radius: 50%;
  background: #becfea;
  filter: blur(80px);
  opacity: 0.9;
}
.cloud-1 {
  top: -12%;
  left: -8%;
  width: 52vw;
  height: 46vh;
}
.cloud-2 {
  top: 4%;
  right: -12%;
  width: 46vw;
  height: 52vh;
  opacity: 0.75;
}
.cloud-3 {
  top: 34%;
  left: 28%;
  width: 40vw;
  height: 30vh;
  background: #d3def1;
  opacity: 0.8;
}
.grid {
  position: absolute;
  inset: 0;
  background-image: linear-gradient(rgba(21, 36, 67, 0.045) 1px, transparent 1px),
    linear-gradient(90deg, rgba(21, 36, 67, 0.045) 1px, transparent 1px);
  background-size: 48px 48px;
  -webkit-mask-image: linear-gradient(180deg, #000 0%, rgba(0, 0, 0, 0.6) 55%, transparent 90%);
  mask-image: linear-gradient(180deg, #000 0%, rgba(0, 0, 0, 0.6) 55%, transparent 90%);
}

.login-bar {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 1136px;
  margin: 0 auto;
  padding: 20px 24px;
}
.login-brand {
  display: inline-flex;
}
.login-logo {
  display: block;
  height: 32px;
  width: auto;
}

.login-main {
  position: relative;
  z-index: 1;
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  padding: 40px 20px 48px;
  text-align: center;
}
.login-tagline {
  margin: 0 0 16px;
  font-size: 15px;
  color: var(--sr-text-muted);
}
.headline {
  margin: 0;
  font-family: var(--sr-font-display);
  font-size: 50px;
  font-weight: 400;
  line-height: 1.3;
  letter-spacing: 0;
  color: var(--sr-heading);
}
.lede {
  margin: 8px 0 32px;
  font-size: var(--sr-text-md);
  color: var(--sr-text-secondary);
}

/* Glass card */
.glass {
  width: 100%;
  max-width: 440px;
  padding: 28px 28px 24px;
  text-align: left;
  background: rgba(235, 242, 249, 0.72);
  border: 2px solid rgba(0, 0, 0, 0.06);
  border-radius: var(--sr-radius-xl);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
}
.glass ::v-deep label {
  font-size: var(--sr-text-base);
  color: var(--sr-text);
}
.glass ::v-deep .form-control {
  height: 48px;
  padding: 0 16px;
  font-size: 15px;
  background: var(--sr-surface);
  border-color: var(--sr-border-strong);
}
.send {
  min-height: 46px;
  margin-top: 8px;
  font-size: 15px;
}

.login-foot {
  position: relative;
  z-index: 1;
  padding: 16px;
  font-size: var(--sr-text-sm);
  text-align: center;
  color: var(--sr-text-muted);
}

@media (max-width: 575.98px) {
  .login-main {
    padding-top: 16px;
  }
  .headline {
    font-size: 36px;
  }
  .glass {
    padding: 22px 18px 18px;
  }
}
</style>
