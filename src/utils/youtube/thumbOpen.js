// src/utils/youtube/thumbOpen.js
//
// The Game Review open's hype graphic is his saved thumbnail, animated (user,
// 2026-12-01: "make the graphic an animated version of the thumb we have
// saved for him"). His newest saved Game Review thumbnail (ytThumbnails,
// template "gamereview") is drawn a piece at a time (gamereview.js
// input.only) — the ground, him, each line of his name, each line of the
// headline, the We-Draft logo — once, each to its own full-frame image, and
// gameReviewFrame.js drawIntro puts them together moving (drawThumbHype).
//
// Black Lives / Milker are this computer's own fonts (localFonts.js): when
// this browser doesn't have them, there are no layers (null) and the open
// falls back to its own hype graphic.
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../../firebase";
import { GR_HEAD_FONT, GR_NAME_FONT, gameReview, gameReviewImageUrls, gameReviewLayout, halftoneSpec, showBadge } from "./gamereview";
import { localFontCss } from "./localFonts";

// How far past the thumbnail's edges his layer is drawn (right, top): at the open's 0.82 the screen reaches 1920 / 0.82 across.
const PHOTO_PAD = { r: 520, t: 260 };
const measureCtx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
function grMeasure(text, size, which) {
  measureCtx.font = which === "plain" ? `800 ${size}px Arial, sans-serif` : `${size}px "${which === "name" ? GR_NAME_FONT : GR_HEAD_FONT}", "Arial Black", sans-serif`;
  return measureCtx.measureText(String(text)).width;
}

/** His Game Review thumbnail (its design): preferId if it's his (the one the draft is tied to),
 *  else his newest saved one, or null. */
export async function savedReviewThumb(playerId, preferId = null) {
  if (!playerId) return null;
  const snap = await getDocs(query(collection(db, "ytThumbnails"), where("playerId", "==", playerId)));
  const ms = (x) => x?.toMillis?.() || 0;
  const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => x.template === "gamereview" && x.design)
    .sort((a, b) => ms(b.updatedAt) - ms(a.updatedAt));
  return (preferId && docs.find((x) => x.id === preferId)) || docs[0] || null;
}

// The thumbnail editor's input, from a saved design (AdminYouTubeGraphics builds the same).
export function thumbInput(design, brandLogo) {
  const g = design.gr || {};
  return {
    name: `${design.first || ""} ${design.last || ""}`.trim(), headline: g.headline, color: g.color, accent: g.accent, headColor: g.headColor,
    dotColor: g.dotColor, dots: g.dots, texture: g.texture, mesh: g.mesh, featureName: !!g.featureName, nameColor: g.nameColor,
    photo: design.photo || "", adjust: design.adjust, brandLogo, logoWhite: g.logoWhite, photoBehind: g.photoBehind, layout: g.layout, badge: g.badge,
  };
}

const svgImage = (svg) => new Promise((res) => {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  const im = new Image();
  im.onload = () => { URL.revokeObjectURL(url); res(im); };
  im.onerror = () => { URL.revokeObjectURL(url); res(null); };
  im.src = url;
});
// Drawn once to a canvas (an SVG image re-rasterizes on every draw — too slow for 30 fps).
const toCanvas = (im) => { if (!im) return null; const c = document.createElement("canvas"); c.width = 1920; c.height = 1080; c.getContext("2d").drawImage(im, 0, 0, 1920, 1080); return c; };

/** The layers: { ground, photo, logo, name: [..], headline: [..], L (the layout), photoBehind, accent },
 *  { needFonts: true } when Black Lives / Milker aren't in this browser yet, or null.
 *  loaders: { loadFeatureImage, loadDataImage } (SocialMakerKit); fontsIn: the page's { css, missing } if it has them. */
export async function thumbLayers(saved, brandLogo, { loadFeatureImage, loadDataImage }, fontsIn = null) {
  if (!saved?.design) return null;
  const fonts = fontsIn?.css && !fontsIn.missing?.length ? fontsIn : await localFontCss().catch(() => ({ css: "", missing: ["fonts"] }));
  if (fonts.missing?.length) return { needFonts: true };
  await document.fonts?.ready;
  const input = thumbInput(saved.design, brandLogo);
  const urls = gameReviewImageUrls(input);
  const loaded = await Promise.all(urls.map((u) => (u === input.photo ? loadFeatureImage(u, saved.design.cutout !== false) : loadDataImage(u)).catch(() => null)));
  const images = Object.fromEntries(urls.map((u, i) => [u, loaded[i]]).filter(([, v]) => v));
  const env = { measure: grMeasure, fontCss: fonts.css, images };
  const L = gameReviewLayout(input, env);
  const one = async (only) => toCanvas(await svgImage(gameReview({ ...input, only }, env)));
  // Him: past the thumbnail's right and top edges too (PHOTO_PAD), so shrunk in the open he isn't cut off.
  const PAD = PHOTO_PAD;
  const wide = async () => {
    const svg = gameReview({ ...input, only: "photo" }, env)
      .replace(`width="1920" height="1080" viewBox="0 0 1920 1080"`, `width="${1920 + PAD.r}" height="${1080 + PAD.t}" viewBox="0 ${-PAD.t} ${1920 + PAD.r} ${1080 + PAD.t}"`);
    const im = await svgImage(svg);
    if (!im) return null;
    const c = document.createElement("canvas");
    c.width = 1920 + PAD.r;
    c.height = 1080 + PAD.t;
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    return c;
  };
  const [ground, photo, logo, name, headline] = await Promise.all([
    one("ground"), wide(), one("logo"),
    Promise.all(L.name.lines.map((_, i) => one(`name:${i}`))),
    Promise.all(L.headline.lines.map((_, i) => one(`headline:${i}`))),
  ]);
  if (!ground) return null;
  // The dots drawn live (a wave through them on each hit): the ground's color and vignette apart.
  const dots = halftoneSpec(input);
  const badge = showBadge(input) ? await one("badge") : null;
  const [base, vig] = dots ? await Promise.all([one("base"), one("vig")]) : [null, null];
  return { ground, base, vig, dots: base && vig ? dots : null, badge, photo, photoTop: -PHOTO_PAD.t, logo, name, headline, L, photoBehind: !!input.photoBehind, accent: input.accent || "#ffffff", color: input.color || "" };
}
