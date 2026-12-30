// src/ads/adConfig.js
//
// One switch for the site's ad network (user, 2026-12-15: Homage is out;
// Raptive or AdSense — undecided). Everything ad-related reads from here, so
// picking one is a config change, not a rebuild of every page.
//
//   REACT_APP_AD_PROVIDER = "none" (default) | "adsense" | "raptive" | "mediavine"
//
// "none" changes nothing on the live site: no script, no ad boxes, and the
// old Homage spots keep rendering until the cutover removes them.
//
// Preview without a network: ?ads=preview shows dashed placeholder boxes in
// every slot (sized like the real units), and ?anchor=90 adds a fake 90px
// sticky footer so the layouts can be checked against one. ?ads=off /
// ?anchor=0 turn them off again. Both stick for the browser tab
// (sessionStorage).

// Mediavine LIVE (user, 2026-12-23 — Keyanna Mayfield, launch day). Set
// REACT_APP_AD_PROVIDER=none to switch every network ad off again.
export const AD_PROVIDER = (process.env.REACT_APP_AD_PROVIDER || "mediavine").toLowerCase();

// AdSense: the publisher id (ca-pub-…) and one ad unit id per slot, from
// AdSense → Ads → By ad unit. Auto ads stay OFF in the AdSense account (no
// anchor, vignette, side rail or auto-placed ads) — every ad is a slot below.
export const ADSENSE_CLIENT = process.env.REACT_APP_ADSENSE_CLIENT || "";
export const ADSENSE_UNITS = {
  // slot name → ad unit id, filled in once the account exists
};

// Raptive: the site id from the snippet Raptive sends at onboarding
// (ads.adthrive.com/sites/{id}/ads.min.js). Raptive's team targets our slot
// boxes by their [data-wd-ad="…"] attribute.
export const RAPTIVE_SITE_ID = process.env.REACT_APP_RAPTIVE_SITE_ID || "";

// Mediavine (approved 2026-12-16): the site tag id from the script tag
// Mediavine sent (scripts.mediavine.com/tags/{id}.js). Mediavine places its
// own units; our slot boxes ([data-wd-ad="…"]) are there for them to target
// where they support it — confirm placements with them at onboarding.
export const MEDIAVINE_TAG_ID = process.env.REACT_APP_MEDIAVINE_TAG_ID || "458c273c-614f-4422-b229-6cebdd41b977";

// Slot sizes. `h` is the space reserved before the ad arrives (label
// included), so nothing below jumps when it fills.
export const SLOT_SIZES = {
  rect: { w: 300, h: 250 },      // in-content, phone and desktop
  banner: { w: 728, h: 90 },     // in-content, wide desktop columns
  sidebar: { w: 300, h: 600 },   // desktop sidebar (sticky)
  sidebarSm: { w: 300, h: 250 }, // desktop sidebar, short columns
  skyscraper: { w: 160, h: 600 }, // desktop margin, narrow gutters (MarginSlots)
};
export const LABEL_H = 18;

// Pages that never load ads (tools, members-only, frames for OBS, private
// and legal pages). Matched against location.pathname.
export const NO_AD_ROUTES = [
  /^\/admin/, /^\/plus/, /^\/x(\/|$)/, /^\/terminal/, /^\/voice/, /^\/u(\/|$)/,
  /^\/offseasonsim/, /^\/map(\/|$)/, /^\/live(\/|$)/, /^\/broadcast/, /^\/draftsim\/live/,
  /^\/sim(\/|$)/, /^\/draft-tracker/, /^\/film/, /^\/whiteboard/, /^\/profile/,
  /^\/shop\/success/, /^\/support\/thanks/, /^\/creators\/join/,
  /^\/(terms|privacy|guidelines|cookies)(\/|$)/,
  // The writers' kits (pages/PressKit.jsx — user, 2026-12-26: no ads).
  /^\/press(\/|$)/,
  // We-Draft Hoops (src/hoops), while it's closed to the public.
  /^\/hoops(\/|$)/,
];

export const routeAllowsAds = (pathname) => !NO_AD_ROUTES.some((re) => re.test(pathname || "/"));

// Search/social bots are rendered through Prerender (middleware.js →
// api/bot-render.js) running the full app — never load ads there. (Not
// Lighthouse/PageSpeed: their scores should include the ads' real cost.)
export const IS_BOT = typeof navigator !== "undefined"
  && /prerender|headlesschrome|googlebot|bingbot|applebot|yandex|baiduspider|facebookexternalhit|twitterbot|slurp/i.test(navigator.userAgent || "");
