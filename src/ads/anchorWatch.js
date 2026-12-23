// src/ads/anchorWatch.js
//
// Sticky footer ads ("anchor" / "adhesion" units — Raptive's footer,
// AdSense's anchor) sit fixed over the bottom of the screen. This watches
// for one and publishes its height as the CSS variable --wd-anchor on <html>
// (0px when there's none), plus the class wd-has-anchor. Every piece of our
// own UI pinned to the bottom of the screen — docks, sticky buttons, bottom
// sheets, the full-screen sim layers — sits above var(--wd-anchor), and the
// page gets that much extra room at its end, so the ad never covers
// anything of ours (user, 2026-12-15).
//
// Network-neutral: it doesn't rely on one network's class names. An anchor
// is any element the network adds outside our app (#root) that's fixed to
// the bottom edge, wide, and short. Known selectors are checked first.

import { getPageScale } from "../utils/pageZoom";

const KNOWN = [
  ".adthrive-footer",                              // Raptive (confirm at onboarding)
  "ins.adsbygoogle[data-anchor-status='displayed']", // AdSense anchor
  "[data-wd-fake-anchor]",                          // ?anchor=N preview
  // Mediavine (2026-12-21): the adhesion unit sits inside a tall, mostly
  // empty fixed box (#fixed_container_bottom, ~400px, room for the video
  // player), which the generic check rejects as too tall — measure the
  // unit's own wrapper instead (it isn't fixed itself; its box is).
  "#adhesion_mobile_wrapper",
  "#adhesion_desktop_wrapper",
];

let started = false;
let current = -1;
let lastScale = 1;

// insideFixed: a known unit that's pinned by a fixed ancestor, not itself.
function visibleBottomHeight(el, insideFixed = false) {
  const cs = getComputedStyle(el);
  const pinned = cs.position === "fixed" || (insideFixed && pinnedByAncestor(el));
  if (!pinned || cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return 0;
  const r = el.getBoundingClientRect();
  const vh = window.innerHeight, vw = window.innerWidth;
  if (r.height < 20 || r.height > vh * 0.35 || r.width < vw * 0.5) return 0;
  if (r.bottom < vh - 4 || r.top >= vh) return 0; // not on the bottom edge (or slid off it)
  return Math.round(vh - Math.max(0, r.top));
}

function pinnedByAncestor(el) {
  for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (s.display === "none" || s.visibility === "hidden") return false;
    if (s.position === "fixed") return true;
  }
  return false;
}

function measure() {
  const root = document.getElementById("root");
  let h = 0;
  for (const sel of KNOWN) for (const el of document.querySelectorAll(sel)) h = Math.max(h, visibleBottomHeight(el, true));
  // Anything else injected straight into <body>/<html> by an ad script.
  const loose = [...document.body.children, ...document.documentElement.children];
  for (const el of loose) {
    if (el === root || el === document.body || el.tagName === "SCRIPT" || el.tagName === "STYLE" || el.tagName === "LINK" || el.tagName === "HEAD") continue;
    if (el.hasAttribute("data-wd-own")) continue;
    // Our own React portals (sheets, toasts) also land in <body>: only count
    // what actually holds an ad — an <ins> or an ad iframe.
    if (el.tagName !== "INS" && !el.querySelector("iframe, ins")) continue;
    h = Math.max(h, visibleBottomHeight(el));
  }
  const scale = getPageScale() || 1;
  if (h !== current || scale !== lastScale) {
    current = h;
    lastScale = scale;
    const html = document.documentElement;
    // CSS px: under the page zoom (utils/pageZoom.js) a px value in CSS renders
    // zoom-times smaller than the screen px measured here.
    html.style.setProperty("--wd-anchor", Math.ceil(h / scale) + "px");
    html.classList.toggle("wd-has-anchor", h > 0);
    window.dispatchEvent(new CustomEvent("wd-anchor", { detail: h }));
  }
}

let raf = 0;
const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; measure(); }); };

// Start once ads are live for this visitor. Cheap: a child-list observer on
// <body>/<html> (where networks add their anchors), resize, and a slow poll
// for anchors that animate in, collapse, or get closed by the visitor.
export function startAnchorWatch() {
  if (started || typeof document === "undefined") return;
  started = true;
  const mo = new MutationObserver(schedule);
  mo.observe(document.body, { childList: true });
  mo.observe(document.documentElement, { childList: true });
  window.addEventListener("resize", schedule, { passive: true });
  window.addEventListener("pagezoomchange", schedule);
  setInterval(() => { if (!document.hidden) measure(); }, 1500);
  measure();
}

// Read the current height (for code that can't use the CSS variable).
export const anchorHeight = () => Math.max(0, current);
