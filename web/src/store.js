// Session only — same shape as outreach's auth module (token + logged-in agent),
// plus the org (client) the session works in. A super admin has no org of its
// own; it picks one, which is sent as X-Org-Id on every request.
import Vue from "vue";
import Vuex from "vuex";
import { HTTP } from "@/services/axios";
import { setUtcOffset } from "@/services/srTickets";
import { applyTabBranding } from "@/services/branding";
import { BRAND_VARS, brandPalette } from "@/services/color";

Vue.use(Vuex);

const TOKEN_KEY = "srAgentToken";
const ACTIVE_ORG_KEY = "srActiveOrg";
// An org on one of these hasn't picked a colour (the current default and the
// old violet one), so it gets scraperAI's own palette from theme.css.
const DEFAULT_ACCENTS = ["#4176e6", "#4e44d8"];

// localStorage can throw (private mode, blocked storage); the session still works.
const storage = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  },
  set(key, value) {
    try {
      if (value === null || value === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch (e) {
      // ignore
    }
  },
};

// Brand colour, tab title, favicon and timezone follow the org.
function applyOrg(org) {
  const accent =
    org && /^#[0-9a-f]{6}$/i.test(org.brandColor) && !DEFAULT_ACCENTS.includes(org.brandColor.toLowerCase())
      ? org.brandColor
      : null;
  const root = document.documentElement.style;
  BRAND_VARS.forEach((name) => root.removeProperty(name));
  if (accent)
    Object.entries(brandPalette(accent)).forEach(([name, value]) =>
      root.setProperty(name, value),
    );
  applyTabBranding(org);
  setUtcOffset(org ? org.utcOffsetMinutes : 330);
}

function setOrgHeader(orgId) {
  if (orgId) HTTP.defaults.headers["X-Org-Id"] = String(orgId);
  else delete HTTP.defaults.headers["X-Org-Id"];
}

export default new Vuex.Store({
  state: {
    token: null,
    currentUserLoggedIn: null,
    org: null,
  },
  getters: {
    token: (state) => state.token,
    getLoggedInUser: (state) => state.currentUserLoggedIn,
    org: (state) => state.org,
    isSuperAdmin: (state) =>
      !!state.currentUserLoggedIn &&
      state.currentUserLoggedIn.role === "SUPER_ADMIN",
    isAdmin: (state) =>
      !!state.currentUserLoggedIn &&
      ["ADMIN", "SUPER_ADMIN"].includes(state.currentUserLoggedIn.role),
  },
  mutations: {
    UPDATE_TOKEN(state, token) {
      state.token = token;
      HTTP.defaults.headers.Authorization = `Bearer ${token}`;
      storage.set(TOKEN_KEY, token);
    },
    UPDATE_LOGIN(state, user) {
      // The org lives in state.org (UPDATE_ORG), not on the agent.
      const agent = user ? { ...user } : null;
      if (agent) delete agent.org;
      state.currentUserLoggedIn = agent;
    },
    UPDATE_ORG(state, org) {
      state.org = org || null;
      applyOrg(state.org);
    },
    // Super admin: which org requests act in (null = none picked).
    SET_ACTIVE_ORG(state, orgId) {
      setOrgHeader(orgId);
      storage.set(ACTIVE_ORG_KEY, orgId ? String(orgId) : null);
    },
    END_SESSION(state) {
      delete HTTP.defaults.headers.Authorization;
      setOrgHeader(null);
      state.token = null;
      state.currentUserLoggedIn = null;
      state.org = null;
      applyOrg(null);
      storage.set(TOKEN_KEY, null);
      storage.set(ACTIVE_ORG_KEY, null);
    },
  },
  actions: {
    // On boot: restore the saved session, dropping it if the API rejects it.
    async initializeSession({ commit }) {
      const token = storage.get(TOKEN_KEY);
      if (!token) return;
      commit("UPDATE_TOKEN", token);
      setOrgHeader(storage.get(ACTIVE_ORG_KEY));
      const loadInfo = () =>
        HTTP.get("/outreach/user/loggedin/info", { suppressErrorToast: true });
      try {
        let response;
        try {
          response = await loadInfo();
        } catch (error) {
          // A super admin's saved org no longer exists: forget it and retry.
          if (!(error.response && error.response.status === 404)) throw error;
          commit("SET_ACTIVE_ORG", null);
          response = await loadInfo();
        }
        commit("UPDATE_LOGIN", response.data);
        commit("UPDATE_ORG", response.data.org);
      } catch (error) {
        if (error.response && error.response.status === 401)
          commit("END_SESSION");
      }
    },
    // Every sign-in answers { userData } or, when it opens several
    // organizations, { choose, selectionToken, accounts }. → the user, or that choice.
    openSession({ commit }, data) {
      if (data.choose) return data;
      const user = data.userData;
      commit("UPDATE_TOKEN", user.token);
      commit("UPDATE_LOGIN", user);
      // A super admin who signed in through an org's login starts in that org; nobody else sends one.
      commit("SET_ACTIVE_ORG", user.role === "SUPER_ADMIN" && user.org ? user.org.id : null);
      commit("UPDATE_ORG", user.org);
      return user;
    },
    async authRequest({ dispatch }, { employeeId, password, org }) {
      const body = { employeeId, password };
      if (org) body.org = org;
      const { data } = await HTTP.post("/profile/agent/v2/login", body, { suppressErrorToast: true });
      return dispatch("openSession", data);
    },
    async googleRequest({ dispatch }, credential) {
      const { data } = await HTTP.post("/auth/google", { credential }, { suppressErrorToast: true });
      return dispatch("openSession", data);
    },
    async selectAccount({ dispatch }, { selectionToken, agentId }) {
      const { data } = await HTTP.post("/auth/select", { selectionToken, agentId }, { suppressErrorToast: true });
      return dispatch("openSession", data);
    },
    // Another organization of the same person. Callers reload the app (as for switchOrg).
    async switchAccount({ dispatch }, agentId) {
      const { data } = await HTTP.post("/auth/switch", { agentId });
      return dispatch("openSession", data);
    },
    // One login from scraperAI (A1): the same session as a password sign-in.
    async ssoRequest({ dispatch }, token) {
      const { data } = await HTTP.post("/auth/scraperai", { token }, { suppressErrorToast: true });
      return dispatch("openSession", data);
    },
    // Super admin: switch org. Callers reload the app so no cached data from
    // the previous org survives.
    switchOrg({ commit }, orgId) {
      commit("SET_ACTIVE_ORG", orgId);
    },
    AUTH_LOGOUT({ commit }) {
      commit("END_SESSION");
    },
  },
});
