// src/ads/adRuntime.js
//
// Decides, per visitor and page, whether ads run, and loads the network's
// script — late, once, and never for We-Draft+ members, bots, or the
// no-ad pages (adConfig.js). See adConfig.js for the provider switch and
// the ?ads=preview / ?anchor=N preview.
//
// Performance (user, 2026-12-15: "very wary about impacting site
// performance"):
//  • Nothing loads before auth has resolved (members never get a flash of
//    ads; profile is loaded by then — AuthContext authReady).
//  • AdSense loads after the page is idle (~2.5 s after load) or on the
//    first scroll/tap, whichever comes first — or straight away if a slot
//    is about to scroll into view. Its units only fill near the viewport
//    (AdSlot.jsx).
//  • Raptive's / Mediavine's script loads once auth resolves (their script
//    lazy-loads its own units); it never loads for members at all.
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useAdFree } from "../utils/adFree";
import { AD_PROVIDER, ADSENSE_CLIENT, RAPTIVE_SITE_ID, MEDIAVINE_TAG_ID, IS_BOT, routeAllowsAds } from "./adConfig";
import { startAnchorWatch } from "./anchorWatch";
import { SampleAnchor } from "./SampleAd";
import { installBodyClassHooks, applyBodyClasses, setAdFree, cachedAdFree } from "./bodyClasses";

// The ad network's <body> classes follow every URL change from the start.
installBodyClassHooks();

// ── Preview flags (sessionStorage, so they survive in-site navigation) ──
function readFlag(param, key) {
  try {
    const q = new URLSearchParams(window.location.search).get(param);
    if (q != null) {
      if (q === "off" || q === "0") sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, q);
    }
    return sessionStorage.getItem(key);
  } catch { return null; }
}
// ?ads=preview → dashed boxes; ?ads=sample → made-up ad creatives in every
// slot plus a sticky footer (user, 2026-12-16: "see how the site would look
// with ads") — local review only, the creatives are fake brands.
const previewOn = () => { const v = readFlag("ads", "wdAdsPreview"); return v === "preview" || v === "sample"; };
// ?test=placeholders is the network's own preview flag (Mediavine,
// 2026-12-21: "add ?test=placeholders to the end of any URL"). Before launch
// our slot containers only exist once a provider is switched on, so their
// team couldn't see them; with the flag, every slot renders its real
// container (wd-ad wd-ad-{name}, empty) for them to map — visitors without
// it see nothing new.
export const containerPreviewOn = () => typeof window !== "undefined" && readFlag("test", "wdNetworkTest") === "placeholders";
// The whole site in ad preview (user, 2026-12-21: "view entire website with
// ads on it"): once ?test=placeholders is on for the tab, every page keeps it
// in its URL, so the network's own preview carries across in-site clicks and
// reloads too. ?test=off on any page ends it.
function keepNetworkTestInUrl() {
  if (!containerPreviewOn()) return;
  const url = new URL(window.location.href);
  if (url.searchParams.get("test") === "placeholders") return;
  url.searchParams.set("test", "placeholders");
  window.history.replaceState(window.history.state, "", url.toString());
}
export const sampleOn = () => typeof window !== "undefined" && readFlag("ads", "wdAdsPreview") === "sample";
const fakeAnchorPx = () => {
  const set = readFlag("anchor", "wdAnchorPreview");
  if (set == null && sampleOn()) return window.innerWidth < 768 ? 50 : 90;
  return Math.min(200, Math.max(0, Number(set) || 0));
};

// Homage is retired the moment a network is picked (or while previewing):
// its rails, cards and banners render nothing and fetch nothing, and the
// AdSlots in their spots take over.
export const homageRetired = () => AD_PROVIDER !== "none" || (typeof window !== "undefined" && (previewOn() || containerPreviewOn()));

// ── The one question every slot asks ──
// live:    a real network runs for this visitor on this page
// preview: placeholder boxes (no network) — ?ads=preview, any visitor,
//          members included, so the site's own account can check layouts
export function useAdsState() {
  const { pathname } = useLocation();
  const { authReady } = useAuth() || {};
  const adFree = useAdFree();
  const containers = typeof window !== "undefined" && containerPreviewOn();
  const preview = typeof window !== "undefined" && (previewOn() || containers);
  const allowed = routeAllowsAds(pathname) && !IS_BOT;
  const live = AD_PROVIDER !== "none" && !!authReady && !adFree && allowed;
  // mount: a managed network (Mediavine, Raptive) is switched on and this
  // page can carry ads — the slot containers go on the page straight away,
  // before auth resolves (Mediavine, 2026-12-21: their script "can only fill
  // containers that are already on the page when the page loads"). Members
  // get them too, hidden; wd-no-ads keeps them empty (bodyClasses.js).
  const mount = (AD_PROVIDER === "mediavine" || AD_PROVIDER === "raptive") && allowed;
  // hold: mounted but kept out of sight — a member (or, before auth, the
  // last visitor on this browser was one). Everyone else's spot shows from
  // the start, so nothing jumps when the ad arrives.
  const hold = mount && !live && (authReady ? true : cachedAdFree());
  return { live, mount, hold, preview: !live && preview && allowed, containers: !live && containers && allowed, provider: AD_PROVIDER, pathname };
}

// ── Script loading ──
let scriptPromise = null;
function injectScript(src, attrs = {}) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.async = true;
    s.src = src;
    Object.entries(attrs).forEach(([k, v]) => s.setAttribute(k, v));
    s.onload = resolve;
    s.onerror = reject; // ad blockers — slots stay collapsed, nothing breaks
    document.head.appendChild(s);
  });
}

// Load the network script now (idempotent). AdSlot calls this when a slot
// nears the viewport before the idle timer has fired.
export function ensureAdScript() {
  if (scriptPromise || AD_PROVIDER === "none") return scriptPromise;
  if (AD_PROVIDER === "adsense" && ADSENSE_CLIENT) {
    scriptPromise = injectScript(
      `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ADSENSE_CLIENT)}`,
      { crossorigin: "anonymous" }
    ).catch(() => null);
  } else if (AD_PROVIDER === "raptive" && RAPTIVE_SITE_ID) {
    // Replace with the exact snippet Raptive sends at onboarding if it differs.
    window.adthrive = window.adthrive || {};
    window.adthrive.cmd = window.adthrive.cmd || [];
    window.adthrive.host = "ads.adthrive.com";
    scriptPromise = injectScript(`https://ads.adthrive.com/sites/${encodeURIComponent(RAPTIVE_SITE_ID)}/ads.min.js`, { "data-no-optimize": "1" }).catch(() => null);
  } else if (AD_PROVIDER === "mediavine" && MEDIAVINE_TAG_ID) {
    // The tag Mediavine sent at onboarding (2026-12-16), with its attributes.
    // It's also in public/index.html's <head> (Mediavine's recommended spot
    // and what their Verify Script checks) — never load it twice.
    if (document.querySelector('script[src*="scripts.mediavine.com/tags/"]')) return (scriptPromise = Promise.resolve());
    scriptPromise = injectScript(`https://scripts.mediavine.com/tags/${encodeURIComponent(MEDIAVINE_TAG_ID)}.js`, { "data-noptimize": "1", "data-cfasync": "false" }).catch(() => null);
  }
  return scriptPromise;
}

// After load + idle, or on the first scroll/tap — whichever is first.
function loadWhenIdle() {
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    ["scroll", "pointerdown", "keydown"].forEach((e) => window.removeEventListener(e, go));
    ensureAdScript();
  };
  ["scroll", "pointerdown", "keydown"].forEach((e) => window.addEventListener(e, go, { once: true, passive: true }));
  const idle = () => (window.requestIdleCallback ? window.requestIdleCallback(go, { timeout: 2000 }) : setTimeout(go, 500));
  if (document.readyState === "complete") setTimeout(idle, 2500);
  else window.addEventListener("load", () => setTimeout(idle, 2500), { once: true });
}

// ── Mounted once in App.js MainLayout ──
export function AdRuntime() {
  const { live, preview, pathname } = useAdsState();
  // Re-checked when only the query changes too: a page that rewrites its own
  // URL in place (the comparison page's canonical slug) drops ?test=placeholders
  // (Mediavine, 2026-12-22).
  const { search } = useLocation();
  useEffect(() => { keepNetworkTestInUrl(); }, [pathname, search]);
  const [anchorPx] = useState(() => (typeof window !== "undefined" ? fakeAnchorPx() : 0));

  useEffect(() => {
    if (!live) return;
    startAnchorWatch();
    // Managed networks (Raptive, Mediavine) lazy-load their own units: their
    // script loads once auth resolves. AdSense waits for idle.
    if (AD_PROVIDER === "raptive" || AD_PROVIDER === "mediavine") ensureAdScript();
    else loadWhenIdle();
  }, [live]);

  // Ad-free body class (Raptive 2026-12-18, Mediavine 2026-12-21): wd-no-ads
  // and wd-no-video, set on every URL change before the page renders
  // (bodyClasses.js). Here: auth's member answer once it's in, and again on
  // joining Plus — a network script already on the page stands down too.
  // Set whatever the provider switch says: the Mediavine tag in index.html
  // runs (pre-launch preview included) regardless of it.
  const { authReady } = useAuth() || {};
  const adFree = useAdFree();
  useEffect(() => {
    if (authReady) setAdFree(adFree);
    applyBodyClasses(pathname);
    // Raptive's own documented class as a backup — confirm at onboarding.
    if (AD_PROVIDER === "raptive") document.body.classList.toggle("adthrive-disable-all", !live);
  }, [authReady, adFree, live, pathname]);

  useEffect(() => { if (preview || anchorPx) startAnchorWatch(); }, [preview, anchorPx]);
  // A network tag hard-coded in index.html (Mediavine's, in <head>) can serve
  // a sticky footer before our provider switch is flipped — keep our UI above
  // it regardless (members included: the watch only measures, it adds nothing).
  useEffect(() => {
    if (document.querySelector('script[src*="scripts.mediavine.com"], script[src*="ads.adthrive.com"]')) startAnchorWatch();
  }, []);

  if (anchorPx > 0 && sampleOn()) return <SampleAnchor h={anchorPx} />;
  return anchorPx > 0 ? (
    <div data-wd-fake-anchor="" style={{
      position: "fixed", left: 0, right: 0, bottom: 0, height: anchorPx, zIndex: 2147483000,
      background: "repeating-linear-gradient(45deg,#e9edf3,#e9edf3 10px,#dfe4ec 10px,#dfe4ec 20px)",
      borderTop: "1px solid #c5ccd8", display: "flex", alignItems: "center", justifyContent: "center",
      font: "700 12px Arial, sans-serif", color: "#56627a", letterSpacing: ".06em", textTransform: "uppercase",
    }}>Sticky footer ad preview · {anchorPx}px</div>
  ) : null;
}
