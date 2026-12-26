// src/utils/navTuck.js
//
// Tuck the desktop navbar away while a sim screen is up (user, 2026-12-23:
// "when starting one of these the header should collapse automatically" —
// the UDFA Frenzy and the Portal Sim). Navbar.js listens for "wd-nav-tuck"
// and tucks it the same way scrolling down does; only its ▼ tab
// brings it back (scrolling leaves it be). Phones have their own (wd-sim-navhide).
//
// pull: a page that doesn't scroll (the frenzy's frame) also takes back the
// navbar's 66px of body padding while it's tucked (index.css wd-nav-pull).
// Navbar.js fires "wd-nav-change" after it moves, for frames that measure.
import { useEffect } from "react";

export function useNavTuck(on, { pull = false } = {}) {
  useEffect(() => {
    if (!on) return undefined;
    const html = document.documentElement;
    if (pull) html.classList.add("wd-nav-pull");
    window.dispatchEvent(new CustomEvent("wd-nav-tuck", { detail: true }));
    return () => {
      if (pull) html.classList.remove("wd-nav-pull");
      window.dispatchEvent(new CustomEvent("wd-nav-tuck", { detail: false }));
    };
  }, [on, pull]);
}
