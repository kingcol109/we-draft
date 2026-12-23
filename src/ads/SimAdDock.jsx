// src/ads/SimAdDock.jsx
//
// The Draft Sim's two ads, the way Mediavine fills them (Ben, 2026-12-21):
// "Our script can only fill containers that are already on the page when the
// page loads … render both containers every time the Draft Sim page loads and
// only switch the wd-ad-hidden class. Don't render them conditionally, and
// don't change their key … Never remove these containers from the page and
// add them again."
//
// So the containers live here, rendered once at the top of the sim page
// (DraftSim.jsx, DynastySim.jsx) from its first render and never re-created:
//
//   <div class="wd-ad wd-ad-sim-desk wd-ad-hidden">     the Desk, the user on the clock
//   <div class="wd-ad wd-ad-sim-results wd-ad-hidden">  the results screen
//
// The spots they show in are mounted and unmounted as the draft goes (the
// Desk feed mid-draft, the results at the end), so each one renders a
// <DockSpot name=…> — an empty box the ad's size — and the container is laid
// over it: wd-ad-hidden comes off while a spot is on the page, and goes back
// on when it leaves. The spot grows with the ad (no fixed height), and the
// container is clipped to what's visible of the spot (the Desk scrolls).
//
// Members: the containers stay on the page and stay hidden (wd-no-ads keeps
// them empty anyway). Fullscreen Draft Sim (desktop) shows no Desk ad — the
// fullscreen element is the run's own wrapper, which this isn't inside.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAdsState } from "./adRuntime";
import { SLOT_SIZES, LABEL_H } from "./adConfig";
import { cssRect, getPageScale } from "../utils/pageZoom";

export const DOCK_NAMES = ["sim-desk", "sim-results"];
// The Portal Sim reuses the Draft Sim's Desk container for the Wire's newest
// ad post (user, 2026-12-22: "the same basically" — Mediavine already fills
// wd-ad-sim-desk, so no new container to set up). PortalSim.jsx renders
// <SimAdDock names={PORTAL_DOCK_NAMES} />.
export const PORTAL_DOCK_NAMES = ["sim-desk"];

// ── Which spot each container goes over (one at a time per name) ──
const spots = {};
const subs = new Set();
const emit = () => subs.forEach((f) => f());
function setSpot(name, el) { spots[name] = el; emit(); }
function clearSpot(name, el) { if (spots[name] === el) { spots[name] = null; emit(); } }
const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
const useSpot = (name) => useSyncExternalStore(subscribe, () => spots[name] || null, () => null);
// Pages without the dock (Dynasty) get no spot at all.
let docks = 0;
const useDocked = () => useSyncExternalStore(subscribe, () => docks > 0, () => false);

// Whether this visitor gets the dock's ads at all (a network live for them,
// or the network's own ?test=placeholders preview).
const useDockOn = () => {
  const { live, containers, mount } = useAdsState();
  return { render: mount || containers, show: live || containers };
};

const LABEL_STYLE = {
  height: LABEL_H, lineHeight: `${LABEL_H}px`, fontSize: 10, fontWeight: 700, letterSpacing: ".08em",
  textTransform: "uppercase", color: "#9aa3b2", fontFamily: "Arial, sans-serif", textAlign: "center",
};

// Where an ad shows: its label and an empty box the container is laid over.
// Renders nothing for visitors who don't get the ad.
export function DockSpot({ name, size = "rect", style }) {
  const docked = useDocked();
  const show = useDockOn().show && docked;
  const box = useRef(null);
  const [h, setH] = useState(0);
  useLayoutEffect(() => {
    if (!show || !box.current) return undefined;
    const el = box.current;
    setSpot(name, el);
    return () => clearSpot(name, el);
  }, [name, show]);
  // The container's height, as the ad comes in, pushes what's below down.
  useEffect(() => {
    if (!show) return undefined;
    const on = (e) => { if (e.detail?.name === name) setH(e.detail.h); };
    window.addEventListener("wd-dock-size", on);
    return () => window.removeEventListener("wd-dock-size", on);
  }, [name, show]);
  if (!show) return null;
  const { h: min } = SLOT_SIZES[size] || SLOT_SIZES.rect;
  return (
    <div style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center", ...style }} aria-label="Advertisement" role="complementary">
      <div style={LABEL_STYLE}>Advertisement</div>
      <div ref={box} data-wd-dock={name} data-wd-min={min} style={{ width: "100%", minHeight: Math.max(min, h) }} />
    </div>
  );
}

// Something on top of the spot (a sheet, a dialog, the pick takeover): the
// ad stands aside rather than float over it. Hit-tests the middle of what's
// visible of the spot, looking past the ad itself.
function covered(spot, box, clip) {
  if (!document.elementsFromPoint) return false;
  const k = getPageScale();
  const x = ((clip.left + clip.right) / 2) * k, y = ((clip.top + clip.bottom) / 2) * k;
  const top = document.elementsFromPoint(x, y).find((n) => !box.contains(n));
  return !!top && !spot.contains(top) && !top.contains(spot);
}

// The visible part of el: its rect cut down by every ancestor that clips.
function visibleRect(el) {
  const r = cssRect(el);
  let { left, top, right, bottom } = r;
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (cs.overflowY !== "visible" || cs.overflowX !== "visible") {
      const q = cssRect(p);
      left = Math.max(left, q.left); top = Math.max(top, q.top);
      right = Math.min(right, q.right); bottom = Math.min(bottom, q.bottom);
    }
  }
  return { r, clip: { left, top, right, bottom } };
}

function DockBox({ name, show, outline }) {
  const spot = useSpot(name);
  const el = useRef(null);
  const on = show && !!spot;
  useEffect(() => {
    const box = el.current;
    if (!box) return undefined;
    // The one switch Mediavine asked for: the class, nothing else.
    box.classList.toggle("wd-ad-hidden", !on);
    if (!on) return undefined;
    let frame = 0;
    let last = "";
    const root = box.parentElement;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      if (!spot.isConnected) return;
      const { r, clip } = visibleRect(spot);
      const o = cssRect(root);
      const left = r.left - o.left, top = r.top - o.top;
      const inset = [clip.top - r.top, r.right - clip.right, r.bottom - clip.bottom, clip.left - r.left].map((v) => Math.max(0, Math.round(v)));
      const gone = clip.bottom <= clip.top || clip.right <= clip.left || covered(spot, box, clip);
      const key = `${Math.round(left)},${Math.round(top)},${Math.round(r.width)},${inset.join(",")},${gone}`;
      if (key === last) return;
      last = key;
      box.style.left = `${Math.round(left)}px`;
      box.style.top = `${Math.round(top)}px`;
      box.style.width = `${Math.round(r.width)}px`;
      box.style.minHeight = `${spot.dataset.wdMin || 0}px`; // min only — the ad can make it taller
      box.style.clipPath = inset.some(Boolean) ? `inset(${inset.map((v) => `${v}px`).join(" ")})` : "";
      box.style.visibility = gone ? "hidden" : "";
    };
    tick();
    // Its height back to the spot, so the page makes room as the ad grows.
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => {
      window.dispatchEvent(new CustomEvent("wd-dock-size", { detail: { name, h: box.offsetHeight } }));
    }) : null;
    ro?.observe(box);
    return () => { cancelAnimationFrame(frame); ro?.disconnect(); };
  }, [on, spot, name]);
  // Rendered once and never re-keyed; only the class above changes.
  return <div ref={el} className={`wd-ad wd-ad-${name} wd-ad-hidden`} data-wd-ad={name}
    title={outline ? `wd-ad-${name}` : undefined}
    style={{ position: "absolute", left: 0, top: 0, width: 300, zIndex: 51, display: "flex", justifyContent: "center", boxSizing: "border-box",
      // ?test=placeholders: outlined like the other slots (AdSlot.jsx).
      ...(outline ? { outline: "2px dashed #f6a21d", outlineOffset: -2 } : null) }} />;
}

// At the top of the sim page, rendered on every load (not conditionally).
// names: the page's containers (the Draft Sim's two by default).
export default function SimAdDock({ names = DOCK_NAMES }) {
  const { render, show } = useDockOn();
  const { containers } = useAdsState();
  useLayoutEffect(() => {
    if (!render) return undefined;
    docks += 1; emit();
    return () => { docks -= 1; emit(); };
  }, [render]);
  if (!render) return null;
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: 0, height: 0 }}>
      {names.map((n) => <DockBox key={n} name={n} show={show} outline={containers} />)}
    </div>
  );
}
