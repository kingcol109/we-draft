// src/ads/MarginSlots.jsx
//
// Network ads in the desktop margins (user, 2026-12-16) — the gutters the
// Homage rails (components/MarginAds.js) used, one tall unit a side, fixed in
// view below the navbar. 300×600 when the gutter has room, else 160×600, and
// nothing when it's narrower than that (or on phones). Each unit is an AdSlot,
// so members, bots and no-ad pages get nothing and ?ads=preview / ?ads=sample
// show it. Slot names: "margin-left" / "margin-right".
//
// Footer swap (user, 2026-12-16): while the margin units are on screen the
// desktop sticky footer stands down — wide screens get the margins, everyone
// else (laptops, phones, pages without margins) keeps the footer. Published
// as the class wd-margin-ads on <html> + a "wd-margin-ads" event.
import { useEffect, useState } from "react";
import AdSlot from "./AdSlot";
import { useAdsState } from "./adRuntime";
import { setMarginAds } from "./marginState";
import { LABEL_H } from "./adConfig";
import { cssRect, viewportCssWidth } from "../utils/pageZoom";

const PAD = 16;

export default function MarginSlots({ contentRef, horizontalPadding = 0, isMobile, watch = [] }) {
  const [g, setG] = useState(null); // { left, right, top } or null
  useEffect(() => {
    const measure = () => {
      if (isMobile || !contentRef?.current) { setG(null); return; }
      const r = cssRect(contentRef.current);
      const left = Math.max(0, r.left + horizontalPadding);
      const right = Math.max(0, viewportCssWidth() - (r.right - horizontalPadding));
      const nav = document.querySelector("nav");
      const top = (nav ? Math.max(0, Math.round(cssRect(nav).bottom)) : 0) + 16;
      if (Math.min(left, right) < 160 + 2 * PAD) { setG(null); return; }
      setG((p) => (p && p.left === left && p.right === right && p.top === top ? p : { left, right, top }));
    };
    measure();
    const t1 = setTimeout(measure, 300), t2 = setTimeout(measure, 1200);
    window.addEventListener("resize", measure);
    window.addEventListener("pagezoomchange", measure);
    return () => { clearTimeout(t1); clearTimeout(t2); window.removeEventListener("resize", measure); window.removeEventListener("pagezoomchange", measure); };
  }, [isMobile, contentRef, horizontalPadding, ...watch]); // eslint-disable-line react-hooks/exhaustive-deps

  const { live, preview } = useAdsState();
  const on = !!g && (live || preview);
  useEffect(() => {
    if (!on) return undefined;
    setMarginAds(1);
    return () => setMarginAds(-1);
  }, [on]);

  if (!on) return null;
  const size = Math.min(g.left, g.right) >= 300 + 2 * PAD ? "sidebar" : "skyscraper";
  const w = size === "sidebar" ? 300 : 160;
  const box = (side) => ({
    position: "fixed", top: g.top, [side]: Math.max(PAD, (g[side] - w) / 2), width: w, zIndex: 5,
    maxHeight: `calc(100vh - ${g.top}px - var(--wd-anchor, 0px))`, overflow: "hidden",
  });
  return (
    <>
      <div style={box("left")}><AdSlot name="margin-left" size={size} style={{ minHeight: 600 + LABEL_H }} /></div>
      <div style={box("right")}><AdSlot name="margin-right" size={size} style={{ minHeight: 600 + LABEL_H }} /></div>
    </>
  );
}
