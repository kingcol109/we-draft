// src/ads/AdSlot.jsx
//
// One ad spot. Same component for every network (adConfig.js AD_PROVIDER):
//
//   <AdSlot name="player-top" size="rect" />
//
// • Members, bots, no-ad pages, and "none" provider → renders nothing at
//   all (no box, no gap) — unless ?ads=preview, which shows a dashed
//   placeholder the size of the real unit.
// • The box reserves the unit's height (+ the "Advertisement" label) before
//   anything loads, so content below never jumps.
// • AdSense: the unit is only created once the box is within ~one screen of
//   the viewport, and the box collapses if Google sends no ad.
// • Raptive: renders the empty target [data-wd-ad="{name}"] that Raptive's
//   team points their placement at; their script fills it.
// • Remounts per page (keyed by pathname): this is a single-page app, so a
//   new page needs a fresh unit, not the last page's.
//
// name: stable slot id, e.g. "player-top", "mock-list", "teammock-end",
//       "sidebar". Repeated spots on one page (every 12 picks) share a
//       name and pass `index`.
// size: key of SLOT_SIZES — "rect" (300×250), "banner", "sidebar", "sidebarSm".
// sticky: desktop sidebar unit that stays in view (vertical only, one per
//         screen — AdSense and Raptive rules); `top` is its offset.
// quiet: a spot the network hasn't been asked to fill yet (or may not on
//         every page): it takes no room, label included, until an ad is
//         really in it — no empty "Advertisement" boxes down a list.
import { useEffect, useRef, useState } from "react";
import { useAdsState, ensureAdScript, sampleOn } from "./adRuntime";
import SampleAd from "./SampleAd";
import { SLOT_SIZES, LABEL_H, ADSENSE_CLIENT, ADSENSE_UNITS } from "./adConfig";

const LABEL_STYLE = {
  height: LABEL_H, lineHeight: `${LABEL_H}px`, fontSize: 10, fontWeight: 700, letterSpacing: ".08em",
  textTransform: "uppercase", color: "#9aa3b2", fontFamily: "Arial, sans-serif", textAlign: "center",
};

// Is there an ad in the box yet? (quiet spots only)
function useFilled(on, pathname) {
  const ref = useRef(null);
  const [filled, setFilled] = useState(false);
  useEffect(() => {
    setFilled(false);
    const el = ref.current?.querySelector(".wd-ad");
    if (!on || !el || typeof MutationObserver === "undefined") return undefined;
    const check = () => setFilled(el.childElementCount > 0 && el.scrollHeight > 20);
    const mo = new MutationObserver(check);
    mo.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class"] });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(check) : null;
    ro?.observe(el);
    check();
    return () => { mo.disconnect(); ro?.disconnect(); };
  }, [on, pathname]);
  return [ref, filled];
}

function useNearView(ref, margin = "600px 0px") {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return undefined;
    if (typeof IntersectionObserver === "undefined") { setNear(true); return undefined; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, near, margin]);
  return near;
}

function AdSenseUnit({ name, w, h, onUnfilled }) {
  const box = useRef(null);
  const ins = useRef(null);
  const near = useNearView(box);
  const unit = ADSENSE_UNITS[name];
  const unfilledRef = useRef(onUnfilled);
  unfilledRef.current = onUnfilled;
  const pushed = useRef(false);

  useEffect(() => {
    if (!near || !unit || !ins.current || pushed.current) return undefined;
    pushed.current = true; // one push per <ins>, ever — a second one throws
    ensureAdScript();
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch { /* blocked */ }
    // Google marks the <ins> data-ad-status="unfilled" when it has no ad.
    const el = ins.current;
    const mo = new MutationObserver(() => { if (el.getAttribute("data-ad-status") === "unfilled") unfilledRef.current(); });
    mo.observe(el, { attributes: true, attributeFilter: ["data-ad-status"] });
    return () => mo.disconnect();
  }, [near, unit]);

  if (!unit) return null;
  return (
    <div ref={box} style={{ width: w, height: h, maxWidth: "100%" }}>
      {near && (
        <ins ref={ins} className="adsbygoogle"
          style={{ display: "inline-block", width: w, height: h, maxWidth: "100%" }}
          data-ad-client={ADSENSE_CLIENT} data-ad-slot={unit} data-full-width-responsive="false" />
      )}
    </div>
  );
}

export default function AdSlot({ name, size = "rect", index, sticky = false, top = 86, quiet = false, style, className }) {
  const { live, mount, hold, preview, containers, provider, pathname } = useAdsState();
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { setCollapsed(false); }, [pathname]);
  // A managed network's container is on the page from the first render
  // (useAdsState mount) — before auth resolves, and for members too, where
  // it's hidden (display:none, still on the page) and wd-no-ads keeps it empty.
  const held = hold && !preview;
  const quietly = quiet && !preview && !containers;
  const [quietRef, filled] = useFilled(quietly && (live || mount), pathname);
  const bare = quietly && !filled;
  if ((!live && !preview && !mount) || collapsed) return null;

  const { w, h } = SLOT_SIZES[size] || SLOT_SIZES.rect;
  const outer = {
    width: "100%", minHeight: quietly ? 0 : h + LABEL_H, display: "flex", flexDirection: "column", alignItems: "center",
    ...(sticky ? { position: "sticky", top } : null),
    ...style,
    ...(bare ? { margin: 0 } : null),
    ...(held ? { display: "none" } : null),
  };
  // The network's container: never a fixed size — min-height only, the full
  // width it's given (Mediavine, 2026-12-21: "they grow slightly to fit our ads").
  const box = { width: "100%", minHeight: quietly ? 0 : h };

  let body;
  const container = <div key={pathname} className={`wd-ad wd-ad-${name}`} data-wd-ad={name} data-wd-ad-index={index} style={box} />;
  if (containers) {
    // ?test=placeholders: the real container, for the network to target —
    // outlined (outline takes no room, so their fill isn't affected) and
    // named, so our own spots show while previewing the site.
    body = <div key={pathname} className={`wd-ad wd-ad-${name}`} data-wd-ad={name} data-wd-ad-index={index} title={`wd-ad-${name}`} style={{ ...box, outline: "2px dashed #f6a21d", outlineOffset: -2 }} />;
  } else if (live && provider === "adsense") {
    body = <AdSenseUnit key={pathname} name={name} w={w} h={h} onUnfilled={() => setCollapsed(true)} />;
  } else if (live || mount) {
    // The same element before and after auth resolves — never replaced.
    body = container;
  } else if (sampleOn()) {
    body = <SampleAd w={w} h={h} seed={`${name}${index ?? ""}`} />;
  } else {
    body = (
      <div style={{ width: w, maxWidth: "100%", height: h, border: "2px dashed #b9c3d3", borderRadius: 8, background: "rgba(185,195,211,0.12)",
        display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "#7b879b", fontFamily: "Arial, sans-serif" }}>
        <div style={{ fontSize: 13, fontWeight: 700 }}>{w}×{h}</div>
        <div style={{ fontSize: 11, marginTop: 2 }}>{name}{index != null ? ` #${index + 1}` : ""}</div>
      </div>
    );
  }

  return (
    <div ref={quietRef} className={className} style={outer} aria-label={bare ? undefined : "Advertisement"} aria-hidden={bare || undefined} role={bare ? undefined : "complementary"}>
      {!bare && <div style={LABEL_STYLE}>Advertisement</div>}
      {body}
    </div>
  );
}
