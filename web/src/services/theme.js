// Light / dark mode, as in scraperAI. The viewer picks Light, Dark or System
// (follows the OS); the choice is a per-browser preference in localStorage,
// guarded because storage can be blocked, and defaults to Light. Only the
// signed-in app goes dark: the landing page and sign-in always stay light.
// Dark is data-theme="dark" on <html> (theme.css :root[data-theme="dark"]).
import Vue from "vue";

const KEY = "srTheme";
export const THEME_PREFS = ["light", "dark", "system"];

const media = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

function readPref() {
  try {
    const value = localStorage.getItem(KEY);
    return THEME_PREFS.includes(value) ? value : "light";
  } catch (e) {
    return "light";
  }
}

export const themeState = Vue.observable({
  pref: readPref(),
  systemDark: !!(media && media.matches),
  // Whether the current page is part of the signed-in app
  inApp: false,
});

export const isDark = () =>
  themeState.inApp && (themeState.pref === "dark" || (themeState.pref === "system" && themeState.systemDark));

function apply() {
  const root = document.documentElement;
  if (isDark()) root.setAttribute("data-theme", "dark");
  else root.removeAttribute("data-theme");
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", isDark() ? "#0a0a0a" : "#f9f8f8");
}

if (media) {
  const onChange = (e) => {
    themeState.systemDark = e.matches;
    apply();
  };
  if (media.addEventListener) media.addEventListener("change", onChange);
  else if (media.addListener) media.addListener(onChange);
}

export function setThemePref(pref) {
  if (!THEME_PREFS.includes(pref)) return;
  themeState.pref = pref;
  try {
    localStorage.setItem(KEY, pref);
  } catch (e) {
    // storage unavailable: the choice lasts until reload
  }
  apply();
}

// Called on every navigation (router.js): the app follows the preference,
// public pages stay light.
export function setInApp(inApp) {
  themeState.inApp = inApp;
  apply();
}
