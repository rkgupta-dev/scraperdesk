// Derives the --sr-brand-* variables (theme.css maps them onto --sr-primary*)
// from an org's brand colour, for light and dark. Whatever colour a client
// picks, primary buttons and links keep at least 4.5:1 contrast (WCAG AA):
// against white in light (too-light colours are darkened) and against the
// dark surface in dark (too-dark colours are lightened).

function parse(hex) {
  const n = parseInt(String(hex).replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex([r, g, b]) {
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
}

// amount 0..1 towards `target` (255 = white, 0 = black)
function mix(rgb, target, amount) {
  return rgb.map((c) => c + (target - c) * amount);
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastWithWhite(rgb) {
  return 1.05 / (luminance(rgb) + 0.05);
}

// The dark theme's surface (theme.css --sr-surface, #0f0f0f)
const DARK_SURFACE = luminance([15, 15, 15]);
function contrastWithDark(rgb) {
  return (luminance(rgb) + 0.05) / (DARK_SURFACE + 0.05);
}

// Every variable brandPalette may set, so a reset can clear them all
export const BRAND_VARS = [
  "--sr-brand-primary",
  "--sr-brand-primary-hover",
  "--sr-brand-primary-active",
  "--sr-brand-primary-soft",
  "--sr-brand-primary-soft-hover",
  "--sr-brand-primary-ring",
  "--sr-brand-on-primary",
  "--sr-brand-primary-dark",
  "--sr-brand-primary-dark-hover",
  "--sr-brand-primary-dark-active",
  "--sr-brand-primary-dark-soft",
  "--sr-brand-primary-dark-soft-hover",
  "--sr-brand-primary-dark-ring",
  "--sr-brand-on-primary-dark",
];

export function brandPalette(hex) {
  const base = parse(hex);

  let rgb = base;
  for (let i = 0; i < 20 && contrastWithWhite(rgb) < 4.5; i++) rgb = mix(rgb, 0, 0.08);
  const [r, g, b] = rgb.map(Math.round);

  // Dark: light enough to read on the near-black surface; dark text on it
  let dk = base;
  for (let i = 0; i < 20 && contrastWithDark(dk) < 6; i++) dk = mix(dk, 255, 0.1);
  const [br, bg, bb] = base.map(Math.round);

  return {
    "--sr-brand-primary": toHex(rgb),
    "--sr-brand-primary-hover": toHex(mix(rgb, 0, 0.14)),
    "--sr-brand-primary-active": toHex(mix(rgb, 0, 0.26)),
    "--sr-brand-primary-soft": toHex(mix(rgb, 255, 0.91)),
    "--sr-brand-primary-soft-hover": toHex(mix(rgb, 255, 0.83)),
    "--sr-brand-primary-ring": `rgba(${r}, ${g}, ${b}, 0.28)`,
    "--sr-brand-on-primary": "#ffffff",
    "--sr-brand-primary-dark": toHex(dk),
    "--sr-brand-primary-dark-hover": toHex(mix(dk, 255, 0.15)),
    "--sr-brand-primary-dark-active": toHex(mix(dk, 255, 0.28)),
    "--sr-brand-primary-dark-soft": `rgba(${br}, ${bg}, ${bb}, 0.18)`,
    "--sr-brand-primary-dark-soft-hover": `rgba(${br}, ${bg}, ${bb}, 0.28)`,
    "--sr-brand-primary-dark-ring": `rgba(${br}, ${bg}, ${bb}, 0.45)`,
    "--sr-brand-on-primary-dark": "#0a0a0a",
  };
}
