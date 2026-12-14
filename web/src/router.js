import Vue from "vue";
import VueRouter from "vue-router";
import store from "@/store";
import { setInApp } from "@/services/theme";

Vue.use(VueRouter);

const MainLayout = () => import("@/views/MainLayout.vue");

// "/" is the public landing page; the app lives under /dashboard.
const router = new VueRouter({
  mode: "history",
  routes: [
    { path: "/", name: "Landing", component: () => import("@/views/LandingPage.vue") },
    { path: "/login", name: "Login", component: () => import("@/views/LoginView.vue") },
    {
      path: "/dashboard",
      component: MainLayout,
      meta: { requiresAuth: true },
      children: [
        { path: "", name: "Overview", component: () => import("@/views/OverviewPage.vue") },
        // Period, funnel and custom dates live in the query string.
        { path: "analytics", name: "Analytics", component: () => import("@/views/AnalyticsPage.vue") },
        // One list; the sidebar's "My SRs", "Follow-ups due", funnels etc. are query presets.
        { path: "tickets", name: "Tickets", component: () => import("@/views/TicketsPage.vue") },
        { path: "t/:code", name: "Ticket", component: () => import("@/views/TicketPage.vue"), props: true },
        { path: "agents", name: "Agents", component: () => import("@/views/AgentsPage.vue") },
        { path: "settings", name: "Settings", component: () => import("@/views/SettingsPage.vue"), meta: { admin: true } },
        { path: "api-clients", name: "ApiClients", component: () => import("@/views/ApiClientsPage.vue"), meta: { admin: true } },
        { path: "organization", name: "Organization", component: () => import("@/views/OrgSettingsPage.vue"), meta: { admin: true } },
        // Super admin: every client org. The only page usable before picking an org.
        { path: "orgs", name: "Orgs", component: () => import("@/views/OrgsPage.vue"), meta: { superAdmin: true, noOrg: true } },
      ],
    },
    // The app's pages before they moved under /dashboard (bookmarks, old links)
    ...["analytics", "tickets", "agents", "settings", "api-clients", "organization", "orgs"].map((page) => ({
      path: `/${page}`,
      redirect: (to) => ({ path: `/dashboard/${page}`, query: to.query }),
    })),
    { path: "/t/:code", redirect: (to) => `/dashboard/t/${to.params.code}` },
    { path: "*", redirect: "/" },
  ],
});

router.beforeEach((to, from, next) => {
  const authed = !!store.getters.token;
  // Every app route needs a login; the landing page and sign-in don't.
  if (to.matched.some((r) => r.meta.requiresAuth) && !authed) {
    return next({ path: "/login", query: { redirect: to.fullPath } });
  }
  if (to.path === "/login" && authed) return next("/dashboard");
  if (to.matched.some((r) => r.meta.admin) && !store.getters.isAdmin) return next("/dashboard");
  if (to.matched.some((r) => r.meta.superAdmin) && !store.getters.isSuperAdmin) return next("/dashboard");
  // A super admin works inside one org at a time; until one is picked, only the org list.
  if (authed && store.getters.isSuperAdmin && !store.getters.org && to.matched.some((r) => r.meta.requiresAuth) && !to.matched.some((r) => r.meta.noOrg)) {
    return next("/dashboard/orgs");
  }
  next();
});

// Dark mode is for the app (/dashboard); the landing page and sign-in stay light.
// Set before the page renders, so it does not flash.
router.beforeResolve((to, from, next) => {
  setInApp(!!store.getters.token && to.path.startsWith("/dashboard"));
  next();
});

export default router;
