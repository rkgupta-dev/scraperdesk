// Derives the theme's --sr-primary* variables from an org's brand colour.
// Whatever colour a client picks, primary buttons and links keep at least
// 4.5:1 contrast against white (WCAG AA): too-light colours are darkened.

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

export function brandPalette(hex) {
  let rgb = parse(hex);
  for (let i = 0; i < 20 && contrastWithWhite(rgb) < 4.5; i++) rgb = mix(rgb, 0, 0.08);
  const [r, g, b] = rgb.map(Math.round);
  return {
    "--sr-primary": toHex(rgb),
    "--sr-primary-hover": toHex(mix(rgb, 0, 0.14)),
    "--sr-primary-active": toHex(mix(rgb, 0, 0.26)),
    "--sr-primary-soft": toHex(mix(rgb, 255, 0.91)),
    "--sr-primary-soft-hover": toHex(mix(rgb, 255, 0.83)),
    "--sr-primary-ring": `rgba(${r}, ${g}, ${b}, 0.28)`,
    "--sr-on-primary": "#ffffff",
  };
}
