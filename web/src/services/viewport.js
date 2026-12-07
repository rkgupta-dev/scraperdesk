// Reactive "is this a phone-width screen?" for components that render a
// different layout there (cards instead of tables). Matches the md breakpoint.
import Vue from "vue";

const query = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(max-width: 767.98px)") : null;

export const viewport = Vue.observable({ narrow: query ? query.matches : false });

if (query) {
  const update = (e) => (viewport.narrow = e.matches);
  if (query.addEventListener) query.addEventListener("change", update);
  else query.addListener(update);
}
