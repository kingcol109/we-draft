// src/components/player/PlayerMobileLayout.jsx
//
// The phone-first player page (opt-in while it's being tried out — see
// PlayerProfile.js's mobileV2: ?mobile=new turns it on and remembers it,
// ?mobile=old goes back to the classic layout). Same content and functions
// as the desktop page, laid out for a thumb instead of shrunk from a
// three-column grid:
//
//   MobileHero       full-bleed team-color poster: on phones the headshot
//                    centered with the name in its own section below him;
//                    wider/landscape, the name over a dark fade beside him
//   MobileStatStrip  community grade + position/class ranks, overlapping the
//                    hero's bottom edge — the numbers people come for, up top
//   MobileTabBar     segmented Info / Scouting / My Eval / Stats, sticky
//                    under the navbar
//   SwipePanel       swipe left/right on the open tab to move between tabs
//   MobileScouting   the community report as full-width rows (one item per
//                    row), NFL fits in a row, measurements in a sideways
//                    scroller, bio and Find Comparison below
//   MobileDock       a floating action bar at the bottom: Watch (or Follow
//                    Live), Evaluate, Share — the hero toolbar's buttons,
//                    where a thumb can reach them
//
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

const NAV_H = 66; // the fixed navbar on phones (index.css body padding)

// The last name on one line, as big as fits (max — 48px by default — down to 22px): measured,
// so a long name shrinks instead of breaking mid-word.
function FitName({ first, last, max = 48 }) {
  const ref = useRef(null);
  const [size, setSize] = useState(max);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => {
      let px = max;
      el.style.fontSize = px + "px";
      while (px > 22 && el.scrollWidth > el.clientWidth) { px -= 2; el.style.fontSize = px + "px"; }
      setSize(px);
    };
    fit();
    // Refit only when the width changes (the font size changes the height,
    // which would otherwise re-trigger the observer in a loop), a frame later.
    let lastW = el.clientWidth, raf = 0;
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => {
      if (el.clientWidth === lastW) return;
      lastW = el.clientWidth;
      cancelAnimationFrame(raf); raf = requestAnimationFrame(fit);
    }) : null;
    ro?.observe(el);
    document.fonts?.ready?.then(() => requestAnimationFrame(fit));
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); };
  }, [last, max]);
  return (
    <h1 ref={ref} className="wdmh-rise" style={{ margin: "2px 0 0", color: "#fff", fontWeight: 900, textTransform: "uppercase", lineHeight: 0.95,
      fontSize: size, letterSpacing: "0.01em", textShadow: "0 3px 14px rgba(0,0,0,0.7)", whiteSpace: "nowrap", overflow: "hidden", animationDelay: ".05s" }}>
      <span className="sr-only">{first} </span>{last}
    </h1>
  );
}

// How the hero is laid out on this device (updates on resize / rotation):
//   phone, portrait (< 431 wide —  STACKED: the photo stage on top (his
//   most phones are 360–430)       headshot centered, filling it), then the
//                                  name in its own section below him — no
//                                  name over the photo (user, 2026-12-03)
//   big phone / foldable /         OVERLAY: name left over the photo, photo
//   small tablet (431–767)         right, height grows with the width
//   landscape phone (short)        OVERLAY, compact: ~60% of the screen's
//                                  height, the photo narrower
function useHeroSize() {
  const read = () => (typeof window === "undefined" ? { w: 390, h: 800 } : { w: window.innerWidth, h: window.innerHeight });
  const [vp, setVp] = useState(read);
  useEffect(() => {
    const f = () => setVp(read());
    window.addEventListener("resize", f);
    window.addEventListener("orientationchange", f);
    return () => { window.removeEventListener("resize", f); window.removeEventListener("orientationchange", f); };
  }, []);
  const { w, h } = vp;
  const clamp = (lo, v, hi) => Math.max(lo, Math.min(hi, v));
  const landscape = w > h && h < 520;
  const stacked = !landscape && w < 431;
  return {
    landscape, stacked,
    // Stacked: the photo stage's height. Overlay: the whole hero's.
    minHeight: stacked ? clamp(200, Math.round(w * 0.64), 280)
      : landscape ? clamp(220, Math.round(h * 0.62), 320) : clamp(270, Math.round(w * 0.6), 380),
    nameMax: stacked ? clamp(36, Math.round(w * 0.135), 56) : landscape ? 44 : clamp(44, Math.round(w * 0.13), 72),
    firstSize: stacked ? clamp(14, Math.round(w * 0.042), 18) : landscape ? 16 : clamp(15, Math.round(w * 0.048), 24),
    infoSize: stacked ? clamp(12, Math.round(w * 0.035), 15) : landscape ? 13 : clamp(13, Math.round(w * 0.036), 17),
    // Overlay: the photo fills the hero's height (his head up by the
    // buttons, not under a band of empty color); the name may overlap him.
    photoH: landscape ? "96%" : "94%",
    photoMaxW: landscape ? "50%" : "80%",
    textMaxW: landscape ? "58%" : "60%",
  };
}

export function MobileHero({
  first, last, color1, color2, headshot, logo, number, position, school, schoolHref, classLabel,
  topRight, onBack, banners, trendTags, draftLine, classLine, onClassLine,
}) {
  const sz = useHeroSize();
  const { stacked } = sz;
  const center = stacked ? "center" : "flex-start";
  const buttons = (
    <div style={{ position: stacked ? "absolute" : "relative", top: 0, left: 0, right: 0, zIndex: 5, display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 12px 0" }}>
      <button type="button" onClick={onBack} aria-label="Back" style={roundBtn}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
      </button>
      <div style={{ display: "flex", gap: 8 }}>{topRight}</div>
    </div>
  );
  const photo = headshot ? (
    <img src={headshot} alt={`${first || ""} ${last || ""}`.trim()} className="wdmh-rise"
      style={stacked
        // Centered on the stage, standing on its bottom edge.
        ? { position: "absolute", bottom: 0, left: 0, right: 0, margin: "0 auto", height: "92%", width: "auto", maxWidth: "92%", objectFit: "contain",
          objectPosition: "bottom", zIndex: 2, pointerEvents: "none", filter: "drop-shadow(0 8px 24px rgba(0,0,0,0.35))" }
        : { position: "absolute", bottom: 0, right: "-4%", height: sz.photoH, width: "auto", maxWidth: sz.photoMaxW, objectFit: "contain",
          objectPosition: "bottom right", zIndex: 2, pointerEvents: "none", filter: "drop-shadow(0 8px 24px rgba(0,0,0,0.35))" }}
      onError={(e) => { e.currentTarget.style.display = "none"; }} />
  ) : logo && (
    <Link to={schoolHref} aria-label={school} style={stacked
      ? { position: "absolute", left: 0, right: 0, top: "22%", height: "56%", zIndex: 2, display: "flex", justifyContent: "center" }
      : { position: "absolute", right: 18, top: "26%", height: "40%", zIndex: 2, display: "flex" }}>
      <img src={logo} alt={school} style={{ height: "100%", width: "auto", maxWidth: 150, objectFit: "contain", filter: "drop-shadow(0 6px 18px rgba(0,0,0,0.45))" }}
        onError={(e) => { e.currentTarget.style.display = "none"; }} />
    </Link>
  );
  // The team logo, faded, behind the headshot.
  const watermark = logo && headshot && (
    <img src={logo} alt="" aria-hidden="true" style={stacked
      ? { position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -46%)", height: "84%", width: "auto", maxWidth: "86%", objectFit: "contain", opacity: 0.14, zIndex: 0, pointerEvents: "none" }
      : { position: "absolute", top: "50%", right: "31%", transform: "translate(50%, -50%)", height: "78%", width: "auto", maxWidth: "70%", objectFit: "contain", opacity: 0.14, zIndex: 0, pointerEvents: "none" }}
      onError={(e) => { e.currentTarget.style.display = "none"; }} />
  );
  const nameBlock = (
    <div style={stacked
      // Its own section under the photo: a darker band, centered.
      ? { position: "relative", zIndex: 4, padding: "12px 16px 18px", textAlign: "center", background: "rgba(0,0,0,0.32)", borderTop: "1px solid rgba(255,255,255,0.14)",
        display: "flex", flexDirection: "column", alignItems: "stretch" }
      : { position: "relative", zIndex: 4, padding: "0 16px 22px", maxWidth: headshot ? sz.textMaxW : "100%" }}>
      {banners}
      <div className="wdmh-rise" style={{ color: "rgba(255,255,255,0.9)", fontWeight: 800, fontSize: sz.firstSize, letterSpacing: "0.06em", textTransform: "uppercase",
        textShadow: "0 2px 8px rgba(0,0,0,0.45)", lineHeight: 1.05 }}>{first}</div>
      <FitName first={first} last={last} max={sz.nameMax} />
      {/* Position · school · class · number — one plain line, like desktop. */}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: center, columnGap: 7, rowGap: 2, marginTop: 8, color: "#fff", fontWeight: 800,
        fontSize: sz.infoSize, letterSpacing: "0.03em", textShadow: "0 1px 4px rgba(0,0,0,0.5)" }}>
        {[
          <span key="p">{position}</span>,
          <a key="s" href={schoolHref} style={{ color: "#fff", textDecoration: "none" }}>{school}</a>,
          classLabel && <span key="c" style={{ color: "rgba(255,255,255,0.8)" }}>{classLabel}</span>,
          number && <span key="n" style={{ color: "rgba(255,255,255,0.8)" }}>#{number}</span>,
        ].filter(Boolean).flatMap((x, i) => (i ? [<span key={"d" + i} aria-hidden="true" style={{ color: "rgba(255,255,255,0.45)" }}>·</span>, x] : [x]))}
      </div>
      {draftLine}
      {/* His class, as a quiet line of the header's own text — opens the
          class list in a bottom sheet (MobileSheet). */}
      {classLine && (
        <button type="button" onClick={onClassLine} style={{ display: "inline-flex", alignSelf: center, alignItems: "center", gap: 7, marginTop: 9, padding: "2px 0",
          background: "none", border: "none", cursor: "pointer", fontFamily: "inherit", color: "rgba(255,255,255,0.88)", fontWeight: 900,
          fontSize: 11.5, letterSpacing: "0.12em", textTransform: "uppercase", textShadow: "0 1px 4px rgba(0,0,0,0.5)" }}>
          <span aria-hidden="true" style={{ width: 14, height: 2, borderRadius: 1, background: color2 }} />
          {classLine}
          <span aria-hidden="true" style={{ color: color2, fontSize: 15, lineHeight: 1, marginTop: -1 }}>›</span>
        </button>
      )}
      {trendTags && <div style={{ display: "flex", flexWrap: "wrap", justifyContent: center, gap: 6, marginTop: 10 }}>{trendTags}</div>}
    </div>
  );
  return (
    <div style={{ position: "relative", overflow: "hidden", minHeight: stacked ? 0 : sz.minHeight, display: "flex", flexDirection: "column",
      paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)",
      background: [
        `radial-gradient(circle 260px at ${stacked ? "50% 30%" : "85% 20%"}, ${color2}66, transparent 100%)`,
        "linear-gradient(rgba(0,0,0,0.35), rgba(0,0,0,0.35))",
        `linear-gradient(160deg, ${color1} 0%, ${color1} 55%, ${color2} 130%)`,
      ].join(", ") }}>
      <style>{`
        @keyframes wdmhDrift { from { transform: translateX(0); } to { transform: translateX(-56px); } }
        @keyframes wdmhRise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
        .wdmh-rise { animation: wdmhRise .45s ease-out both; }
        @media (prefers-reduced-motion: reduce) { .wdmh-drift, .wdmh-rise { animation: none !important; } }
      `}</style>
      {/* Stripe texture, drifting — the desktop hero's, at phone scale. */}
      <div aria-hidden="true" className="wdmh-drift" style={{ position: "absolute", inset: "-10% -20%", zIndex: 0, pointerEvents: "none",
        background: "repeating-linear-gradient(115deg, rgba(255,255,255,0.05) 0px, rgba(255,255,255,0.05) 2px, transparent 2px, transparent 28px)",
        animation: "wdmhDrift 14s linear infinite" }} />
      {stacked ? (
        <>
          {/* The photo stage: buttons on top, him centered, nothing over him. */}
          <div style={{ position: "relative", height: sz.minHeight }}>
            {watermark}
            {photo}
            {buttons}
          </div>
          {nameBlock}
        </>
      ) : (
        <>
          {watermark}
          {photo}
          {/* Dark fade along the bottom so the name always reads. */}
          <div aria-hidden="true" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "62%", zIndex: 3, pointerEvents: "none",
            background: "linear-gradient(to top, rgba(0,0,0,0.72), rgba(0,0,0,0.35) 55%, transparent)" }} />
          {buttons}
          <div style={{ flex: 1, minHeight: 8 }} />
          {nameBlock}
        </>
      )}
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 4, background: color2, zIndex: 4 }} />
    </div>
  );
}

const roundBtn = {
  width: 38, height: 38, borderRadius: "50%", border: "1.5px solid rgba(255,255,255,0.55)", background: "rgba(0,0,0,0.32)",
  backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center",
  cursor: "pointer", padding: 0,
};
export const mobileRoundBtn = roundBtn;

// grade: { short, bg, border, label } · ranks: [{ rank, of, label }]
export function MobileStatStrip({ grade, ranks, color }) {
  const cells = ranks.length + 1;
  return (
    <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #e5e9ef",
      boxShadow: "0 2px 8px rgba(15,23,42,0.04)", display: "grid", gridTemplateColumns: `repeat(${cells}, 1fr)` }}>
      <div style={cell}>
        <div style={{ minWidth: 52, height: 44, padding: "0 8px", borderRadius: 10, background: grade.bg, border: `2px solid ${grade.border}`, color: "#fff",
          display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, fontWeight: 900, letterSpacing: "-0.02em" }}>{grade.short}</div>
        <div style={label}>Community Grade</div>
      </div>
      {ranks.map((r, i) => (
        <div key={r.label} style={{ ...cell, borderLeft: "1px solid #eef0f3" }}>
          <div style={{ fontSize: 26, fontWeight: 900, color, lineHeight: 1, display: "flex", alignItems: "baseline", gap: 2 }}>
            <span style={{ fontSize: 15, opacity: 0.7 }}>#</span>{r.rank}
          </div>
          <div style={{ fontSize: 11, fontWeight: 800, color: "#94a3b8", marginTop: 3 }}>of {r.of}</div>
          <div style={label}>{r.label}</div>
        </div>
      ))}
    </div>
  );
}
const cell = { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "12px 6px 10px", textAlign: "center", minWidth: 0 };
const label = { marginTop: 6, fontSize: 9.5, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: "#64748b", lineHeight: 1.2 };

// tabs: [[key, label]]
export function MobileTabBar({ tabs, active, onChange, color }) {
  return (
    <div style={{ position: "sticky", top: NAV_H, zIndex: 20, padding: "10px 12px", background: "rgba(244,246,249,0.92)",
      backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)" }}>
      <div role="tablist" style={{ display: "flex", background: "#e6ebf1", borderRadius: 999, padding: 4, gap: 2 }}>
        {tabs.map(([key, text]) => {
          const on = key === active;
          return (
            <button key={key} type="button" role="tab" aria-selected={on} onClick={() => onChange(key)}
              style={{ flex: 1, border: "none", borderRadius: 999, padding: "9px 4px", cursor: "pointer", fontFamily: "inherit",
                background: on ? color : "transparent", color: on ? "#fff" : "#526077", fontWeight: 900, fontSize: 12.5,
                letterSpacing: "0.05em", textTransform: "uppercase", whiteSpace: "nowrap",
                boxShadow: on ? "0 3px 10px rgba(0,0,0,0.18)" : "none", transition: "background .18s ease, color .18s ease" }}>
              {text}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Swipe sideways on the open tab to move to the next/previous one. Mostly-
// horizontal swipes only, so scrolling the page never flips a tab; and
// never from inside a sideways scroller (the measurements row) or a form.
export function SwipePanel({ keys, active, onChange, children }) {
  const start = useRef(null);
  const onTouchStart = (e) => {
    const t = e.touches[0];
    const skip = e.target.closest?.("[data-noswipe], input, textarea, select, details");
    start.current = skip ? null : { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e) => {
    const s = start.current; start.current = null;
    if (!s) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s.x, dy = t.clientY - s.y;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
    const i = keys.indexOf(active);
    const next = keys[i + (dx < 0 ? 1 : -1)];
    if (next) onChange(next);
  };
  return <div onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} key={active} className="wdmh-rise" style={{ animationDuration: ".25s" }}>{children}</div>;
}

// strengths / weaknesses: [{ term, pct }] · showBars: the community's share
// bars (5+ evaluations) · fits: [{ key, to, logo, title, wd }] ·
// pills: rendered measurement pills · bio: rendered bio or null.
export function MobileScouting({ summary, strengths, weaknesses, showBars, barPct, fits, pills, bio, bioOpen, onBio, updated, compare, color, preview }) {
  return (
    <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 12 }}>
      {preview}
      {summary}
      {/* Measurements first, above the strengths and weaknesses (user, 2026-12-03). */}
      {/* data-nosnippet: Google was quoting the pills as his description. */}
      {pills.length > 0 && (
        <div data-nosnippet=""><Card title="Measurements" note="Tap for percentile" color={color}>
          <div data-noswipe className="wdmh-scroll" style={{ display: "flex", gap: 7, overflowX: "auto", margin: "0 -14px", padding: "2px 14px 4px", scrollbarWidth: "none" }}>
            <style>{".wdmh-scroll::-webkit-scrollbar { display: none; } .wdmh-scroll > * { flex-shrink: 0; }"}</style>
            {pills}
          </div>
        </Card></div>
      )}
      <TraitCard title="Top Strengths" items={strengths} showBars={showBars} barPct={barPct} accent="#16a34a" empty="No strengths yet" color={color} />
      <TraitCard title="Top Weaknesses" items={weaknesses} showBars={showBars} barPct={barPct} accent="#dc2626" empty="No weaknesses yet" color={color} />
      {fits.length > 0 && (
        <Card title="NFL Fits" color={color}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-around", gap: 8, padding: "6px 0 2px" }}>
            {fits.map((f) => {
              const img = f.logo
                ? <img src={f.logo} alt={f.title} style={{ width: 58, height: 58, objectFit: "contain" }} loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                : <span style={{ fontSize: 12, fontWeight: 900, color: "#64748b" }}>{f.title}</span>;
              return f.to
                ? <Link key={f.key} to={f.to} title={f.wd ? `We-Draft.com fit: ${f.title}` : f.title} style={{ display: "flex" }}>{img}</Link>
                : <span key={f.key} title={f.title} style={{ display: "flex" }}>{img}</span>;
            })}
          </div>
        </Card>
      )}
      {bio && (
        <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #e5e9ef", overflow: "hidden" }}>
          <button type="button" onClick={onBio} aria-expanded={bioOpen} style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center",
            background: "none", border: "none", padding: "13px 14px", cursor: "pointer", fontFamily: "inherit", color, fontWeight: 900, fontSize: 13,
            letterSpacing: "0.1em", textTransform: "uppercase" }}>
            Bio <span style={{ transform: bioOpen ? "rotate(180deg)" : "none", transition: "transform .2s ease" }}>▾</span>
          </button>
          {bioOpen && <div style={{ padding: "0 14px 14px", fontSize: 15, fontWeight: 600, color: "#1a1a1a", lineHeight: 1.65 }}>{bio}</div>}
        </div>
      )}
      {compare}
      {updated && <div data-nosnippet="" style={{ textAlign: "center", fontSize: 11, fontWeight: 700, color: "#9aa5b4", fontStyle: "italic" }}>{updated}</div>}
    </div>
  );
}

function Card({ title, note, color, children }) {
  return (
    <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #e5e9ef", padding: "12px 14px", boxShadow: "0 2px 8px rgba(15,23,42,0.04)" }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 8 }}>
        <h3 style={{ margin: 0, color, fontWeight: 900, fontSize: 13, letterSpacing: "0.12em", textTransform: "uppercase" }}>{title}</h3>
        {note && <span style={{ fontSize: 10.5, fontWeight: 700, color: "#9aa5b4" }}>{note}</span>}
      </div>
      {children}
    </div>
  );
}

function TraitCard({ title, items, showBars, barPct, accent, empty, color }) {
  return (
    <Card title={title} color={color}>
      {items.length ? items.map((s, i) => (
        <div key={s.term} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderTop: i ? "1px solid #f1f3f6" : "none" }}>
          <span style={{ flexShrink: 0, width: 24, height: 24, borderRadius: "50%", background: `${accent}1a`, color: accent, fontSize: 12, fontWeight: 900,
            display: "flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 900, fontSize: 14, color: "#1f2937", textTransform: "uppercase", letterSpacing: "0.04em" }}>{s.term}</div>
            {showBars && (
              <div style={{ height: 4, background: "#eef0f3", borderRadius: 2, marginTop: 5, overflow: "hidden" }}>
                <div style={{ width: `${barPct(s.pct)}%`, height: "100%", background: accent, borderRadius: 2 }} />
              </div>
            )}
          </div>
        </div>
      )) : <p style={{ margin: 0, fontStyle: "italic", color: "#9aa5b4", fontSize: 13 }}>{empty}</p>}
    </Card>
  );
}

// A section heading for the rest of the page (feed, videos, news …).
export function MobileSection({ title, color, children }) {
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {title && <h2 style={{ margin: "0 2px", color, fontWeight: 900, fontSize: 17, letterSpacing: "0.08em", textTransform: "uppercase" }}>{title}</h2>}
      {children}
    </section>
  );
}

// A sheet that slides up from the bottom (the class list). Tap the backdrop
// or the handle to close; the page behind doesn't scroll while it's open.
export function MobileSheet({ open, onClose, title, color, children }) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => { if (e.key === "Escape") closeRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [open]);
  if (!open) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label={title} style={{ position: "fixed", inset: "0 0 var(--wd-anchor, 0px) 0", zIndex: 10050 }}>
      <style>{`
        @keyframes wdmsUp { from { transform: translateY(100%); } to { transform: none; } }
        @keyframes wdmsFade { from { opacity: 0; } to { opacity: 1; } }
        @media (prefers-reduced-motion: reduce) { .wdms-panel, .wdms-back { animation: none !important; } }
      `}</style>
      <div className="wdms-back" onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(8,15,28,0.55)", animation: "wdmsFade .2s ease-out" }} />
      <div className="wdms-panel" style={{ position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "78vh", display: "flex", flexDirection: "column",
        background: "#fff", borderRadius: "20px 20px 0 0", boxShadow: "0 -10px 40px rgba(0,0,0,0.3)", animation: "wdmsUp .28s cubic-bezier(.2,.8,.2,1)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
        <button type="button" onClick={onClose} aria-label="Close" style={{ background: "none", border: "none", padding: "10px 0 4px", cursor: "pointer", display: "flex", justifyContent: "center" }}>
          <span style={{ width: 44, height: 5, borderRadius: 3, background: "#cbd5e1" }} />
        </button>
        <div style={{ padding: "4px 18px 12px", color, fontWeight: 900, fontSize: 18, letterSpacing: "0.06em", textTransform: "uppercase" }}>{title}</div>
        <div style={{ overflowY: "auto", WebkitOverflowScrolling: "touch", borderTop: "1px solid #eef0f3" }}>{children}</div>
      </div>
    </div>
  );
}

// The floating action bar. children: the buttons, left to right.
export function MobileDock({ color1, color2, children }) {
  return (
    <div style={{ position: "fixed", left: 12, right: 12, bottom: "calc(12px + max(env(safe-area-inset-bottom, 0px), var(--wd-anchor, 0px)))", zIndex: 50,
      display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "8px 10px", borderRadius: 999,
      background: color1, border: `2px solid ${color2}`, boxShadow: "0 12px 32px rgba(0,0,0,0.32)" }}>
      {children}
    </div>
  );
}
