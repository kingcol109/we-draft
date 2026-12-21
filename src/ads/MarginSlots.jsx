// src/ads/MarginSlots.jsx
//
// The desktop margin units (wd-ad-margin-left / -right, 2026-12-16) are
// retired (Mediavine, Ben, 2026-12-21): "We can run either sidebar ads or
// rail ads, which we call dual edge ads, but not both on the same page …
// we'll use dual edge ads in the open space on each side of your content,
// which can show more ad sizes than your 160x600 margin containers. Either
// way, you can remove the wd-ad-margin-left and wd-ad-margin-right
// containers." The network places its own rails now; this renders nothing.
// Kept as a component so the pages that mount it (MarginAds.js once Homage
// is retired, PlayerProfile.js, PortalSim.jsx) need no change. The earlier
// version (fixed 300×600 / 160×600 units, footer swap via marginState.js)
// is in git history.
export default function MarginSlots() {
  return null;
}
