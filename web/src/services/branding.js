// The org's icon and logo. The browser tab and the square at the top left show
// its icon: `iconUrl`, else a square logo, else its initial on its brand
// colour (a wide wordmark is unreadable that small, so it's shown at a
// readable size in the sidebar instead: `brandState.wideLogo`).
import Vue from "vue";

const DEFAULT_TITLE = "scraperDesk · Ticketing System Management";
const DEFAULT_ICON = `${process.env.BASE_URL}logo-mark.png`;
const MAX_ICON_RATIO = 1.4; // wider than this isn't an icon

export const brandState = Vue.observable({ icon: DEFAULT_ICON, wideLogo: null });

// Corner radius as a share of the logo's height
const CORNERS = { square: 0, rounded: 0.22, circle: 0.5 };
export function logoCorner(shape) {
  return shape in CORNERS ? CORNERS[shape] : CORNERS.rounded;
}

export function initialIcon({ name, brandColor, logoShape }) {
  const color = /^#[0-9a-f]{6}$/i.test(brandColor) ? brandColor : "#4176e6";
  // Dark text on light brand colours
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const ink = r * 0.299 + g * 0.587 + b * 0.114 > 170 ? "#1c1c1c" : "#ffffff";
  const letter = (Array.from(String(name || "").trim())[0] || "S").toUpperCase().replace(/[&<>]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="${64 * logoCorner(logoShape)}" fill="${color}"/><text x="32" y="33" dy=".35em" text-anchor="middle" font-family="sans-serif" font-size="40" font-weight="600" fill="${ink}">${letter}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// → width / height (1 when the image doesn't say, e.g. some SVGs), or null when it doesn't load
function ratioOf(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// { name, brandColor, logoUrl, iconUrl } → { icon, wideLogo }
export async function resolveBrand(org) {
  const [icon, logo] = await Promise.all([ratioOf(org.iconUrl), ratioOf(org.logoUrl)]);
  const wide = logo !== null && logo > MAX_ICON_RATIO;
  return {
    icon: icon !== null ? org.iconUrl : logo !== null && !wide ? org.logoUrl : initialIcon(org),
    wideLogo: wide ? org.logoUrl : null,
  };
}

function setIcon(href) {
  document.querySelectorAll('link[rel~="icon"]').forEach((el) => el.remove());
  // A new element: browsers don't reliably pick up a changed href.
  const link = document.createElement("link");
  link.rel = "icon";
  link.href = href;
  document.head.appendChild(link);
}

function show({ icon, wideLogo }) {
  brandState.icon = icon;
  brandState.wideLogo = wideLogo;
  setIcon(icon);
}

let wanted = 0;

// org: null for scraperDesk's own title and icon.
export async function applyTabBranding(org, title) {
  const turn = ++wanted;
  // Used by the shell's and the rating page's logos: calc(var(--sr-logo-corner) * <height>)
  document.documentElement.style.setProperty("--sr-logo-corner", org ? logoCorner(org.logoShape) : 0);
  document.title = title || (org ? org.name : DEFAULT_TITLE);
  if (!org) return show({ icon: DEFAULT_ICON, wideLogo: null });
  show({ icon: initialIcon(org), wideLogo: null }); // until the images load
  const brand = await resolveBrand(org);
  if (turn === wanted) show(brand);
}
