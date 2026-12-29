// src/components/prospectSim/ui.jsx — the Prospect Sim's look: serious
// (dark navy, gold, Bebas) but game-like — soft glows, rounded panels,
// progress bars, big week titles. Phone-first: every row is full width,
// buttons are full width on a phone, touch targets ≥ 48px, inputs 16px
// (no iOS zoom), no hover-only effects.
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { GOLD, LINE, MUTED, SOFT, BODY, BEBAS } from "../draftSim/simKit";
import { execFromMeter } from "../../utils/prospectSim/drills";

export { GOLD, LINE, MUTED, SOFT, BODY, BEBAS };
export const BG = "radial-gradient(1200px 600px at 20% -10%, #14254a 0%, #070d18 55%), #070d18";
export const PANEL_BG = "linear-gradient(180deg, #111c33 0%, #0c1528 100%)";
export const GOOD = "#5fd39a";
export const BAD = "#ff8a7a";
export const BLUE = "#4b8bd6";
// The bottom offset fixed things sit above (a sticky anchor ad, when one shows).
export const ANCHOR = "var(--wd-anchor, 0px)";

// The site's header is fixed to the top of the screen (Navbar.js, ~66px):
// anything sticky sits under it. The page measures it into --ps-nav.
export const NAV = "var(--ps-nav, 66px)";
export const GAME_BAR = 58; // the phone's sticky game bar (Hud.jsx MobileBar)
export function useNavHeight() {
  const [h, setH] = useState(66);
  useLayoutEffect(() => {
    const read = () => {
      const nav = document.querySelector(".wd-navbar-wrap") || document.querySelector("nav");
      const b = nav?.getBoundingClientRect();
      setH(b && b.bottom > 0 ? Math.round(b.bottom) : 0);
    };
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  return h;
}

// Phone layout flag for every screen (the page provides it).
export const MobileCtx = createContext(false);
export const useMobile = () => useContext(MobileCtx);

export const CSS = `
  .ps-root, .ps-root * { box-sizing: border-box; }
  .ps-root button { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
  @keyframes psPop { from { opacity: 0; transform: translateY(8px) scale(.98); } to { opacity: 1; transform: none; } }
  .ps-pop { animation: psPop .35s cubic-bezier(.2,.8,.2,1) both; }
  @keyframes psToast { 0% { opacity: 0; transform: translateY(-10px); } 8%, 88% { opacity: 1; transform: none; } 100% { opacity: 0; transform: translateY(-6px); } }
  .ps-toast { animation: psToast 5s ease both; }
  @keyframes psGlow { 0%, 100% { box-shadow: 0 0 0 0 rgba(246,162,29,0); } 50% { box-shadow: 0 0 0 5px rgba(246,162,29,.18); } }
  .ps-glow { animation: psGlow 2s ease-in-out infinite; }
  @keyframes psSheet { from { transform: translateY(100%); } to { transform: none; } }
  .ps-sheet { animation: psSheet .28s cubic-bezier(.2,.8,.2,1) both; }
  @keyframes psClock { from { width: 100%; } to { width: 0%; } }
  @keyframes psFade { from { opacity: 0; } to { opacity: 1; } }
  .ps-fade { animation: psFade .2s ease both; }
  .ps-choice { transition: transform .12s ease, border-color .12s ease, background .12s ease; }
  .ps-choice:active { transform: scale(.985); }
  @media (hover: hover) { .ps-choice:hover { transform: translateY(-1px); border-color: ${GOLD} !important; background: #15223d !important; } }
  .ps-scroll { scrollbar-width: thin; scrollbar-color: #2a3b5e transparent; -webkit-overflow-scrolling: touch; }
  .ps-noscroll { scrollbar-width: none; } .ps-noscroll::-webkit-scrollbar { display: none; }
  @media (prefers-reduced-motion: reduce) { .ps-pop, .ps-toast, .ps-glow, .ps-sheet, .ps-fade { animation: none; } .ps-choice, .ps-choice:active { transform: none; } }
`;

export const H = { fontFamily: BEBAS, color: "#fff", letterSpacing: "0.03em", margin: 0, fontWeight: 400 };
export const label = { color: MUTED, fontSize: 11, fontWeight: 900, letterSpacing: "0.1em" };

export function Panel({ children, style, glow, className = "", ...rest }) {
  const m = useMobile();
  return (
    <div className={`${glow ? "ps-glow " : ""}${className}`} style={{ background: PANEL_BG, border: `1px solid ${glow ? GOLD : LINE}`, borderRadius: m ? 16 : 18, padding: m ? 14 : 18, boxShadow: "0 10px 30px rgba(0,0,0,.25)", minWidth: 0, ...style }} {...rest}>
      {children}
    </div>
  );
}
// block: full width (always on a phone unless block === false).
export function Btn({ children, primary = true, disabled, onClick, style, block }) {
  const m = useMobile();
  const full = block ?? m;
  return (
    <button disabled={disabled} onClick={onClick} style={{
      border: primary ? "none" : `1px solid ${GOLD}`, borderRadius: 999, padding: m ? "14px 20px" : "11px 24px", minHeight: 48, cursor: disabled ? "default" : "pointer",
      background: primary ? `linear-gradient(180deg, #ffb53d, ${GOLD})` : "transparent", color: primary ? "#111" : "#fff",
      fontFamily: BEBAS, fontSize: m ? 21 : 20, letterSpacing: "0.06em", opacity: disabled ? 0.4 : 1, boxShadow: primary && !disabled ? "0 6px 18px rgba(246,162,29,.25)" : "none",
      width: full ? "100%" : "auto", ...style,
    }}>{children}</button>
  );
}
// A full-width choice row (one item per row). sub: a second, muted line.
export function Choice({ children, sub, on, onClick, disabled, right, left, style }) {
  const m = useMobile();
  return (
    <button className="ps-choice" disabled={disabled} onClick={onClick} style={{
      textAlign: "left", width: "100%", minHeight: 52, border: `1px solid ${on ? GOLD : LINE}`, background: on ? "rgba(246,162,29,0.12)" : "#0b1426",
      color: "#fff", borderRadius: 14, padding: m ? "12px 13px" : "13px 16px", cursor: disabled ? "default" : "pointer", fontFamily: BODY, fontSize: m ? 15 : 14, fontWeight: 700,
      display: "flex", alignItems: "center", gap: m ? 10 : 12, opacity: disabled ? 0.45 : 1, lineHeight: 1.3, ...style,
    }}>
      {left != null && <span style={{ flexShrink: 0, display: "flex" }}>{left}</span>}
      <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
        {children}
        {sub && <span style={{ display: "block", color: MUTED, fontWeight: 600, fontSize: m ? 13 : 12.5, marginTop: 2 }}>{sub}</span>}
      </span>
      {right != null && <span style={{ flexShrink: 0 }}>{right}</span>}
    </button>
  );
}
export function Tag({ children, color = BLUE }) {
  return <span style={{ display: "inline-block", fontSize: 10, fontWeight: 900, letterSpacing: "0.1em", padding: "3px 8px", borderRadius: 999, background: `${color}22`, color, border: `1px solid ${color}55`, whiteSpace: "nowrap" }}>{children}</span>;
}
// A labeled meter bar.
export function Bar({ name, value, color, style }) {
  const c = color || (value >= 60 ? GOOD : value >= 30 ? GOLD : BAD);
  return (
    <div style={{ minWidth: 0, flex: 1, maxWidth: 220, ...style }}>
      <div style={{ display: "flex", justifyContent: "space-between", ...label, fontSize: 10 }}><span>{name}</span><span style={{ color: "#fff" }}>{Math.round(value)}</span></div>
      <div style={{ height: 7, borderRadius: 99, background: "#0a1222", border: `1px solid ${LINE}`, marginTop: 4, overflow: "hidden" }}>
        <div style={{ width: `${value}%`, height: "100%", background: c, borderRadius: 99, transition: "width .5s ease" }} />
      </div>
    </div>
  );
}
export function Avatar({ initials, color = "#1b3156", size = 36, src = "" }) {
  if (src) return <img src={src} alt="" width={size} height={size} style={{ width: size, height: size, borderRadius: 999, objectFit: "cover", flexShrink: 0, background: color, display: "block" }} />;
  return <div style={{ width: size, height: size, borderRadius: 999, background: color, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: BEBAS, fontSize: size * 0.45, color: "#fff", flexShrink: 0 }}>{initials}</div>;
}
export function Logo({ src, size = 28 }) {
  if (!src) return null;
  return <img src={src} alt="" style={{ width: size, height: size, objectFit: "contain", display: "block", flexShrink: 0 }} onError={(e) => { e.currentTarget.style.display = "none"; }} />;
}

// The timing meter: a needle sweeps; tap the bar (or the button) near the
// middle for the best rep. The whole bar is the tap target on a phone.
export function Meter({ onStop, speed = 1.3, cta = "TAP TO GO" }) {
  const m = useMobile();
  const [pos, setPos] = useState(0);
  const [stopped, setStopped] = useState(null);
  const raf = useRef(0);
  useEffect(() => {
    if (stopped != null) return undefined;
    const t0 = performance.now();
    const tick = (t) => { setPos((Math.sin(((t - t0) / 1000) * speed * Math.PI) + 1) / 2); raf.current = requestAnimationFrame(tick); };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [stopped, speed]);
  const stop = () => { if (stopped != null) return; setStopped(pos); onStop(execFromMeter(pos)); };
  const p = stopped ?? pos;
  const ex = stopped != null ? execFromMeter(stopped) : null;
  return (
    <div>
      <div role="button" aria-label="Stop the meter" onPointerDown={stop} style={{ position: "relative", height: m ? 56 : 40, borderRadius: 999, background: "linear-gradient(90deg,#3a1616,#3d3315 30%,#1d4a2c 44%,#2f8a4b 50%,#1d4a2c 56%,#3d3315 70%,#3a1616)", cursor: "pointer", border: `1px solid ${LINE}`, touchAction: "manipulation", userSelect: "none", WebkitUserSelect: "none" }}>
        <div style={{ position: "absolute", left: "50%", top: 6, bottom: 6, width: 2, marginLeft: -1, background: "rgba(255,255,255,.18)" }} />
        <div style={{ position: "absolute", left: `calc(${p * 100}% - 3px)`, top: -5, bottom: -5, width: 6, borderRadius: 3, background: "#fff", boxShadow: "0 0 10px #fff" }} />
      </div>
      {stopped == null
        ? <Btn style={{ marginTop: 12 }} onClick={stop}>{cta}</Btn>
        : <div style={{ ...H, fontSize: 24, marginTop: 12, textAlign: m ? "center" : "left", color: ex > 0.8 ? GOOD : ex > 0.45 ? GOLD : BAD }}>{ex > 0.8 ? "PERFECT REP" : ex > 0.45 ? "GOOD REP" : "OFF REP"}</div>}
    </div>
  );
}

// A bottom sheet (phone): the Desk / Phone, a team's call. Backdrop tap or
// the handle closes it unless `locked`.
export function Sheet({ children, onClose, locked, tall = true }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);
  return (
    <div className="ps-fade" role="presentation" onClick={locked ? undefined : onClose} style={{ position: "fixed", inset: `0 0 ${ANCHOR} 0`, zIndex: 10001, background: "rgba(3,8,18,.72)", display: "flex", alignItems: "flex-end" }}>
      <div className="ps-sheet" role="dialog" onClick={(e) => e.stopPropagation()} style={{
        width: "100%", maxHeight: tall ? "86vh" : "70vh", display: "flex", flexDirection: "column", background: "#0c1528", borderTop: `1px solid ${GOLD}55`,
        borderRadius: "20px 20px 0 0", boxShadow: "0 -12px 40px rgba(0,0,0,.5)", paddingBottom: "env(safe-area-inset-bottom)",
      }}>
        {!locked && (
          <button aria-label="Close" onClick={onClose} style={{ border: "none", background: "transparent", padding: "10px 0 4px", cursor: "pointer", display: "flex", justifyContent: "center", flexShrink: 0 }}>
            <span style={{ width: 44, height: 5, borderRadius: 99, background: "#3a4a6b" }} />
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

// Phone: keep the thing you're about to tap in view when a screen changes
// under you (a meter moving down as results stack up, a new step). Wraps
// its children; scrolls them into view whenever `dep` changes.
export function KeepInView({ dep, children, block = "nearest" }) {
  const m = useMobile();
  const ref = useRef(null);
  useEffect(() => {
    if (!m || !ref.current?.scrollIntoView) return;
    const t = setTimeout(() => ref.current?.scrollIntoView({ block, behavior: "smooth" }), 60);
    return () => clearTimeout(t);
  }, [dep, m]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={ref} style={{ scrollMarginTop: `calc(${NAV} + ${GAME_BAR + 14}px)`, scrollMarginBottom: 16 }}>{children}</div>;
}
