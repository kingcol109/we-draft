// src/ads/bodyClasses.js
//
// The <body> classes the ad network reads (Mediavine, Ben, 2026-12-21):
//
//   wd-no-ads    no ads at all, the video player and adhesion included —
//                We-Draft+ members, bots, and the no-ad pages (adConfig.js
//                NO_AD_ROUTES)
//   wd-no-video  no Universal Video Player — the sims and the live draft
//
// "Because your pages change without a full reload, the class needs to be on
// the body before each page change, not added after the new page loads." So
// the classes for a page are set as its URL is pushed (history.pushState /
// replaceState are wrapped below), before React renders it, and on back /
// forward. The first page's are set by the inline script at the top of
// <body> in public/index.html, before the network's script can read them —
// keep its two patterns in step with NO_AD_ROUTES and NO_VIDEO_ROUTES here.
//
// Members: the ad-free answer comes from auth, which resolves after the
// page loads, so the last known answer is kept in localStorage (wdAdFree)
// and used until it does — a member gets no ads from the first paint, and
// everyone else isn't held back waiting for auth.
import { IS_BOT, routeAllowsAds } from "./adConfig";

// /tv: We-Draft TV plays YouTube big — Mediavine's floating player would play over it (user, 2026-12-26).
export const NO_VIDEO_ROUTES = [/^\/draftsim(\/|$)/, /^\/portalsim(\/|$)/, /^\/draft(\/|$)/, /^\/tv(\/|$)/];

const CACHE = "wdAdFree";
let adFreeNow = null; // null until auth resolves; then the member answer
// A recording stage is up (Draft Sim Video Mode / Creator Sim): no ads, even
// with ?ads=on (user, 2026-12-23). See setStageAdFree.
let stageOn = false;

export function cachedAdFree() {
  try { return localStorage.getItem(CACHE) === "1"; } catch { return false; }
}

// Called by AdRuntime once auth has resolved, and whenever it changes.
export function setAdFree(v) {
  adFreeNow = !!v;
  try { if (adFreeNow) localStorage.setItem(CACHE, "1"); else localStorage.removeItem(CACHE); } catch { /* private mode */ }
}

// The Draft Sim video stage (components/draftSim/VideoMode.jsx) mounts and
// unmounts: no ads while it is up. A network unit already on the screen is
// hidden by index.css (body.wd-video-stage) — the visitor is a member or
// admin here, recording.
export function setStageAdFree(on) {
  stageOn = !!on;
  applyBodyClasses();
}

export function bodyClassesFor(pathname) {
  const adFree = adFreeNow == null ? cachedAdFree() : adFreeNow;
  return {
    "wd-no-ads": IS_BOT || adFree || stageOn || !routeAllowsAds(pathname),
    "wd-video-stage": stageOn,
    "wd-no-video": NO_VIDEO_ROUTES.some((re) => re.test(pathname || "/")),
  };
}

export function applyBodyClasses(pathname = typeof window !== "undefined" ? window.location.pathname : "/") {
  if (typeof document === "undefined" || !document.body) return;
  Object.entries(bodyClassesFor(pathname)).forEach(([c, on]) => document.body.classList.toggle(c, on));
}

const pathOf = (url) => {
  try { return new URL(url, window.location.href).pathname; } catch { return window.location.pathname; }
};

// Once, at startup (adRuntime.js imports this module before the app renders).
let installed = false;
export function installBodyClassHooks() {
  if (installed || typeof window === "undefined" || !window.history) return;
  installed = true;
  ["pushState", "replaceState"].forEach((fn) => {
    const orig = window.history[fn];
    window.history[fn] = function wdBodyClasses(state, title, url) {
      if (url != null) applyBodyClasses(pathOf(url));
      return orig.apply(this, arguments);
    };
  });
  // Back / forward: the URL has already changed when popstate fires.
  window.addEventListener("popstate", () => applyBodyClasses());
  applyBodyClasses();
}
