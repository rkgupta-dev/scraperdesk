// Live updates from the API (GET /desk/stream, Server-Sent Events): lists and
// the open SR refresh when an SR changes, notifications arrive, and the SR
// page shows who else is viewing or typing (I6). MainLayout connects once per
// page load; components subscribe with onLive(type, fn).
import Vue from "vue";
import { HTTP } from "@/services/axios";
import { emitTicketsChanged } from "@/services/srTickets";

export const liveState = Vue.observable({ connected: false, viewers: {} });

const listeners = new Map(); // type → Set(fn)
let source = null;
let retry = 1000;
let retryTimer = null;

export function onLive(type, fn) {
  if (!listeners.has(type)) listeners.set(type, new Set());
  listeners.get(type).add(fn);
  return () => listeners.get(type).delete(fn);
}

function emit(type, data) {
  (listeners.get(type) || []).forEach((fn) => fn(data));
}

function streamUrl(token, orgId) {
  const base = HTTP.defaults.baseURL.replace(/\/+$/, "");
  const params = new URLSearchParams({ token });
  // EventSource can't send headers: a super admin's org goes in the query too.
  if (orgId) params.set("orgId", orgId);
  return `${base}/desk/stream?${params}`;
}

export function connectLive(token) {
  if (source || !token || typeof EventSource === "undefined") return;
  const orgId = HTTP.defaults.headers["X-Org-Id"];
  source = new EventSource(streamUrl(token, orgId));
  source.onopen = () => {
    liveState.connected = true;
    retry = 1000;
  };
  source.onerror = () => {
    liveState.connected = false;
    // The browser retries by itself while the stream is CONNECTING; a closed one we reopen with backoff.
    if (source && source.readyState === EventSource.CLOSED) {
      source = null;
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => connectLive(token), retry);
      retry = Math.min(retry * 2, 30000);
    }
  };
  ["ticket.updated", "ticket.created", "ticket.message"].forEach((type) =>
    source.addEventListener(type, (e) => {
      const data = JSON.parse(e.data);
      emitTicketsChanged();
      emit(type, data);
      emit("ticket", data);
    })
  );
  source.addEventListener("viewers", (e) => {
    const data = JSON.parse(e.data);
    Vue.set(liveState.viewers, data.code, data.viewers);
    emit("viewers", data);
  });
  ["notification", "presence"].forEach((type) => source.addEventListener(type, (e) => emit(type, JSON.parse(e.data))));
}

export function disconnectLive() {
  clearTimeout(retryTimer);
  if (source) source.close();
  source = null;
  liveState.connected = false;
}
