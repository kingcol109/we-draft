// src/utils/mobileV2.js
//
// The phone-first redesigns (player page — components/player/
// PlayerMobileLayout.jsx — and the community board — components/board/
// BoardMobile.jsx). ON for everyone since 2026-12-03 (user: "we will use new
// mobile player and board views"). ?mobile=old still switches this device
// back to the classic layouts (remembered), ?mobile=new returns.
const KEY = "wd_player_mobile";

export function readMobileV2() {
  try {
    const q = new URLSearchParams(window.location.search).get("mobile");
    if (q === "new" || q === "old") localStorage.setItem(KEY, q);
    return (q || localStorage.getItem(KEY)) !== "old";
  } catch {
    return typeof window === "undefined" || new URLSearchParams(window.location.search).get("mobile") !== "old";
  }
}
