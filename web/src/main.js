import Vue from "vue";
import { BootstrapVue } from "bootstrap-vue";
import "bootstrap/dist/css/bootstrap.css";
import "bootstrap-vue/dist/bootstrap-vue.css";
import "@/assets/theme.css";
import "@/assets/app.css";
import "@/icons";

import App from "./App.vue";
import router from "./router";
import store from "./store";
import { HTTP } from "@/services/axios";

Vue.use(BootstrapVue);
Vue.config.productionTip = false;

// An expired/revoked session anywhere sends the agent back to login.
HTTP.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response && error.response.status;
    if (status === 401 && store.getters.token) {
      store.dispatch("AUTH_LOGOUT");
      if (router.currentRoute.path !== "/login") {
        router.push({ path: "/login", query: { redirect: router.currentRoute.fullPath } }).catch(() => {});
      }
    }
    return Promise.reject(error);
  }
);

store.dispatch("initializeSession").finally(() => {
  new Vue({ router, store, render: (h) => h(App) }).$mount("#app");
});
