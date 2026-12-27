// src/components/portal/PortalShell.jsx
//
// The portal's WX pages (Portal News, and every team's portal page) in the
// mock pages' frame (components/MockDraftKit.jsx MockPageShell — user,
// 2026-12-27: "our mock infrastructure is awesome, fit the portal into
// that"): one side column on the left — the page's video on top, then the
// Portal Sim and the live portal — and the content beside it. The whole
// frame is wd-content, so Mediavine's rails (dual edge) build in the open
// space on both sides of it.
//
// The frame is the same width with or without a video (the column is 100px
// wider with one, the content that much narrower), so the space left for the
// rails never changes. No room for the column (phones, small windows): it's
// dropped, and the page puts its video in the content (onRail tells it).
import { useEffect, useState } from "react";
import { viewportCssWidth } from "../../utils/pageZoom";
import { PortalBoardRailCard, PortalSimRailCard } from "../PortalPromo";

const RAIL = 220;
const VIDEO_EXTRA = 100;
const GAP = 16;
export const PORTAL_WIDTH = 1000;
const TOTAL = PORTAL_WIDTH + RAIL + GAP;
const fits = () => typeof window !== "undefined" && viewportCssWidth() >= TOTAL + 32;

export function usePortalRail(isMobile) {
  const [fit, setFit] = useState(fits);
  useEffect(() => {
    const f = () => setFit(fits());
    window.addEventListener("resize", f);
    window.addEventListener("pagezoomchange", f);
    return () => { window.removeEventListener("resize", f); window.removeEventListener("pagezoomchange", f); };
  }, []);
  return fit && !isMobile;
}

// rail: usePortalRail's answer; video: the player for the top of the column (null for none).
export default function PortalShell({ rail, video = null, isMobile, children, style }) {
  const side = RAIL + (video ? VIDEO_EXTRA : 0);
  return (
    <div className="wd-content" style={{ position: "relative", maxWidth: rail ? TOTAL : PORTAL_WIDTH, margin: "0 auto", padding: rail ? `0 0 0 ${side + GAP}px` : 0, boxSizing: "border-box", ...style }}>
      {rail && (
        <div style={{ position: "absolute", top: 10, bottom: 60, left: 0, width: side }}>
          <div className="wd-sticky-fit" style={{ position: "sticky", top: "calc(var(--wd-nav-offset, 66px) + 14px)", "--sf-top": "calc(var(--wd-nav-offset, 66px) + 14px)", transition: "top .25s ease", display: "grid", gap: 14 }}>
            {video}
            <PortalSimRailCard />
            <PortalBoardRailCard />
          </div>
        </div>
      )}
      <div style={{ padding: isMobile ? "4px 10px 60px" : "10px 24px 60px" }}>{children}</div>
    </div>
  );
}
