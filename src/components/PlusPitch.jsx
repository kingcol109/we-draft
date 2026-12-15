// src/components/PlusPitch.jsx — "Get more with Plus" (user, 2026-12-05):
// the player page's button under Share Evaluation for anyone not on
// We-Draft+, and the pop-up it opens — the product information (Profile →
// Plus's PlusTab: the trial offer and the slides). Shown only when
// utils/membership.js showsPlusPitch says so (King Cold sees it for now).
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import PlusTab from "./profileHub/PlusTab";
import { PLAN_PRICE, TRIAL_DAYS } from "../utils/membership";

const NAVY = "#0b2545";
const GOLD = "#f6a21d";

const CSS = `
.wd-plus-cta { position: relative; overflow: hidden; isolation: isolate; }
.wd-plus-cta::before { content: ""; position: absolute; inset: -2px; z-index: -2; border-radius: inherit;
  background: conic-gradient(from var(--wd-a, 0deg), ${GOLD}, #ffe3a3, ${GOLD} 25%, #0b2545 40%, #0b2545 60%, ${GOLD} 75%, #ffe3a3, ${GOLD});
  animation: wdPlusSpin 4s linear infinite; }
.wd-plus-cta::after { content: ""; position: absolute; inset: 2px; z-index: -1; border-radius: inherit;
  background: linear-gradient(120deg, #0b2545 0%, #133b70 55%, #0b2545 100%); }
.wd-plus-cta .wd-plus-shine { position: absolute; top: 0; left: -60%; width: 40%; height: 100%; pointer-events: none;
  background: linear-gradient(110deg, transparent, rgba(255,227,163,.35), transparent); transform: skewX(-20deg);
  animation: wdPlusShine 3.2s ease-in-out infinite; }
.wd-plus-cta .wd-plus-mark { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 50%;
  background: ${GOLD}; color: ${NAVY}; font-size: 18px; font-weight: 900; line-height: 1; box-shadow: 0 0 0 0 rgba(246,162,29,.6); animation: wdPlusPulse 2.4s ease-out infinite; }
.wd-plus-cta:hover { transform: translateY(-1px); }
@property --wd-a { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
@keyframes wdPlusSpin { to { --wd-a: 360deg; } }
@keyframes wdPlusShine { 0%, 55% { left: -60%; } 100% { left: 130%; } }
@keyframes wdPlusPulse { 0% { box-shadow: 0 0 0 0 rgba(246,162,29,.6); } 70%, 100% { box-shadow: 0 0 0 9px rgba(246,162,29,0); } }
@media (prefers-reduced-motion: reduce) { .wd-plus-cta::before, .wd-plus-cta .wd-plus-shine, .wd-plus-cta .wd-plus-mark { animation: none; } }
`;

export function PlusModal({ uid, profile, isMobile, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: "0 0 var(--wd-anchor, 0px) 0", zIndex: 3000, background: "rgba(5,12,25,.7)", overflowY: "auto", padding: isMobile ? "12px 10px" : "40px 20px" }}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-label="We-Draft+" style={{ position: "relative", maxWidth: 880, margin: "0 auto", background: "#f3f5f9", borderRadius: 20, padding: isMobile ? 10 : 16 }}>
        <button type="button" aria-label="Close" onClick={onClose}
          style={{ position: "absolute", top: isMobile ? 18 : 26, right: isMobile ? 18 : 28, zIndex: 2, width: 34, height: 34, borderRadius: "50%", border: "none", background: "rgba(255,255,255,.14)", color: "#fff", fontSize: 16, cursor: "pointer" }}>✕</button>
        <PlusTab uid={uid} profile={profile} isMobile={isMobile} onDone={onClose} />
      </div>
    </div>
  );
}

// The mini ad after a Save Evaluation (utils/plusNudge.js decides when: ~1 in
// 5 saves, at most once a week). A small card in the corner — never blocks
// the page; "See what's in Plus" opens the same pop-up as the button. The
// price is always on it. Someone whose trial is used (plusUntil set) is
// offered the subscription, not the trial.
export function PlusNudge({ uid, profile, isMobile, onClose }) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  useEffect(() => { const t = setTimeout(() => setShown(true), 30); return () => clearTimeout(t); }, []);
  const trialUsed = !!profile?.plusUntil;
  if (open) return <PlusModal uid={uid} profile={profile} isMobile={isMobile} onClose={onClose} />;
  return createPortal(
    <>
      <style>{CSS}</style>
      <div role="complementary" aria-label="We-Draft+"
        style={{
          position: "fixed", zIndex: 2900, right: isMobile ? 10 : 22, left: isMobile ? 10 : "auto", bottom: `calc(${isMobile ? 12 : 22}px + var(--wd-anchor, 0px))`, width: isMobile ? "auto" : 350,
          borderRadius: 16, overflow: "hidden", color: "#fff", boxShadow: "0 18px 44px rgba(5,12,25,.35)",
          background: "linear-gradient(130deg, #0b2545 0%, #133b70 60%, #0b2545 100%)", border: `1px solid ${GOLD}55`,
          transform: shown ? "translateY(0)" : "translateY(30px)", opacity: shown ? 1 : 0, transition: "transform .35s ease, opacity .35s ease",
        }}>
        <button type="button" aria-label="Close" onClick={onClose}
          style={{ position: "absolute", top: 8, right: 8, width: 28, height: 28, borderRadius: "50%", border: "none", background: "rgba(255,255,255,.12)", color: "#fff", fontSize: 13, cursor: "pointer" }}>✕</button>
        <div style={{ padding: "16px 18px 16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 900, letterSpacing: "0.12em", color: GOLD, textTransform: "uppercase" }}>
            <span className="wd-plus-cta" style={{ display: "inline-flex", borderRadius: "50%" }}><span className="wd-plus-mark" aria-hidden="true">+</span></span>
            We-Draft+
          </div>
          <div style={{ fontWeight: 900, fontSize: 18, lineHeight: 1.2, marginTop: 8, paddingRight: 24 }}>Saved. Want more from your evaluations?</div>
          <div style={{ fontSize: 13.5, lineHeight: 1.45, color: "rgba(255,255,255,.82)", marginTop: 6 }}>
            Grade with your own traits, watch how your grade moves over time, and evaluate while you watch film. No ads.
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 14, flexWrap: "wrap" }}>
            <button type="button" onClick={() => setOpen(true)}
              style={{ padding: "10px 16px", borderRadius: 8, border: "none", background: GOLD, color: NAVY, fontWeight: 900, fontSize: 13, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", fontFamily: "inherit" }}>
              See what's in Plus
            </button>
            <span style={{ fontSize: 12.5, color: "rgba(255,255,255,.75)", fontWeight: 700 }}>
              {trialUsed ? `$${PLAN_PRICE.plus}/month` : `Free for ${TRIAL_DAYS} days, then $${PLAN_PRICE.plus}/month`}
            </span>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}

export default function GetMorePlus({ uid, profile, isMobile }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <style>{CSS}</style>
      <button type="button" className="wd-plus-cta w-full" onClick={() => setOpen(true)}
        style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, padding: "12px 14px", borderRadius: 8, border: "none", cursor: "pointer",
          color: "#fff", fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", fontSize: 14, transition: "transform .2s", fontFamily: "inherit" }}>
        <span className="wd-plus-shine" />
        <span className="wd-plus-mark" aria-hidden="true">+</span>
        <span>Get more with <span style={{ color: GOLD }}>Plus</span></span>
      </button>
      {open && <PlusModal uid={uid} profile={profile} isMobile={isMobile} onClose={() => setOpen(false)} />}
    </>
  );
}
