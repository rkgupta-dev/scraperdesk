// The browser tab belongs to the organization: its name as the title and its
// logo as the favicon (without a logo, its initial on its brand colour).
const DEFAULT_TITLE = "scraperDesk · Ticketing System Management";
const DEFAULT_ICON = `${process.env.BASE_URL}logo-mark.png`;

function initialIcon(org) {
  const color = /^#[0-9a-f]{6}$/i.test(org.brandColor) ? org.brandColor : "#4176e6";
  // Dark text on light brand colours
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const ink = r * 0.299 + g * 0.587 + b * 0.114 > 170 ? "#1c1c1c" : "#ffffff";
  const letter = (Array.from(String(org.name || "").trim())[0] || "S").toUpperCase().replace(/[&<>]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${color}"/><text x="32" y="33" dy=".35em" text-anchor="middle" font-family="sans-serif" font-size="40" font-weight="600" fill="${ink}">${letter}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function setIcon(href) {
  document.querySelectorAll('link[rel~="icon"]').forEach((el) => el.remove());
  // A new element: browsers don't reliably pick up a changed href.
  const link = document.createElement("link");
  link.rel = "icon";
  link.href = href;
  document.head.appendChild(link);
}

let wanted = 0;

// org: { name, logoUrl, brandColor }, or null for scraperDesk's own.
export function applyTabBranding(org, title) {
  const turn = ++wanted;
  document.title = title || (org ? org.name : DEFAULT_TITLE);
  if (!org) return setIcon(DEFAULT_ICON);
  setIcon(initialIcon(org));
  if (!org.logoUrl) return;
  // Only a logo that loads replaces the initial.
  const img = new Image();
  img.onload = () => turn === wanted && setIcon(org.logoUrl);
  img.src = org.logoUrl;
}
