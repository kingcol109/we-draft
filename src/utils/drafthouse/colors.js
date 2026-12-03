// src/utils/drafthouse/colors.js
//
// NFL Drafthouse's accent color: a team's second color, unless it's too dark
// to read on the dark boxes (the Jets' black) — then their first if that's
// light enough, else white. Video mode's screens and the studio's graphics both use it.

// Relative luminance, 0–1, of "#rrggbb".
export function lum(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!m) return 0;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
// brand: { c1, c2 } ("#rrggbb").
export function accentOf(brand) {
  if (brand.c2 && lum(brand.c2) > 0.12) return brand.c2;
  if (brand.c1 && lum(brand.c1) > 0.25) return brand.c1;
  return "#ffffff";
}

