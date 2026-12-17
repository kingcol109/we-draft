// src/ads/marginState.js
//
// Whether the desktop margin ads (MarginSlots.jsx) are on screen — the sticky
// footer stands down while they are (user, 2026-12-16). Its own module so
// the footer code and MarginSlots don't import each other.
import { useEffect, useState } from "react";

// How many MarginSlots are showing (normally 0 or 1). Footer code reads
// marginAdsOn() and listens for the event.
let showing = 0;
export function setMarginAds(d) {
  showing = Math.max(0, showing + d);
  document.documentElement.classList.toggle("wd-margin-ads", showing > 0);
  window.dispatchEvent(new Event("wd-margin-ads"));
}
export const marginAdsOn = () => showing > 0;
export function useMarginAdsOn() {
  const [v, setV] = useState(marginAdsOn);
  useEffect(() => { const f = () => setV(marginAdsOn()); window.addEventListener("wd-margin-ads", f); f(); return () => window.removeEventListener("wd-margin-ads", f); }, []);
  return v;
}
