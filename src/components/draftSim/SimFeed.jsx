// src/components/draftSim/SimFeed.jsx
//
// Draft Sim's live feed — the analyst desk's posts (utils/draftSim/
// analysts.js) as a social timeline, newest on top, plus the desk lineup
// with anyone not live yet marked "coming soon". We-Draft.com's pick posts
// carry the pick as a graphic in the picking team's colors (ProfileShot).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSimPickCard, useHasPlacedShot } from "../FirstPickGraphic";
import { ANALYSTS } from "../../utils/draftSim/analysts";
import { gradeLook } from "../../utils/communityGrades";
import { useHeadshot } from "./simHeadshots";
import { isReadable, textOn } from "../../utils/teamColors";
import { DockSpot } from "../../ads/SimAdDock";

const FILTERS = [["all", "All"], ["mine", "My Picks"], ["trade", "Trades"]];

export function Avatar({ analyst, size = 38 }) {
  if (analyst.avatar) {
    return <img src={analyst.avatar} alt="" style={{ flexShrink: 0, width: size, height: size, borderRadius: "50%", objectFit: "cover" }} />;
  }
  return (
    <span style={{
      flexShrink: 0, width: size, height: size, borderRadius: "50%", background: `linear-gradient(140deg, ${analyst.color}, #111a2e)`,
      color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: size * 0.36, letterSpacing: "0.02em",
    }}>{analyst.initials}</span>
  );
}

export const Verified = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" aria-label="Verified" style={{ flexShrink: 0 }}>
    <path fill="#1d9bf0" d="M12 1.5l2.6 2.1 3.3-.4 1.1 3.1 3 1.6-.9 3.2.9 3.2-3 1.6-1.1 3.1-3.3-.4L12 22.5l-2.6-2.1-3.3.4-1.1-3.1-3-1.6.9-3.2-.9-3.2 3-1.6 1.1-3.1 3.3.4z" />
    <path fill="#fff" d="M10.6 15.6l-3.2-3.2 1.3-1.3 1.9 1.9 4.7-4.7 1.3 1.3z" />
  </svg>
);

const SITE_BLUE = "#0055a5";
const GOLD_HEX = "#f6a21d";
// The accent: gold, or a sister site's own (We-Draft Hoops' orange).
const GOLD = "var(--wd-sim-accent, #f6a21d)";
const inchesText = (h) => (typeof h === "number" ? `${Math.floor(h / 12)}'${h % 12}"` : h || "");

// One stat in the card's strip: small label over the value, hairline
// dividers between (the first has none).
function StatCell({ label, children, first = false }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", justifyContent: "center", gap: 3, minWidth: 0, padding: first ? "0 10px 0 0" : "0 10px", borderLeft: first ? "none" : "1px solid rgba(255,255,255,0.1)" }}>
      <span style={{ fontSize: 7.5, fontWeight: 900, letterSpacing: "0.14em", color: "rgba(255,255,255,0.5)", textTransform: "uppercase", whiteSpace: "nowrap" }}>{label}</span>
      {children}
    </div>
  );
}
const STAT_VALUE = { fontFamily: "'Arial Black', Arial, sans-serif", fontWeight: 900, fontSize: 14, lineHeight: 1, color: "#fff", whiteSpace: "nowrap" };

// Text widths for fitting the name: Arial Black capitals at 100px, measured
// on one shared canvas (the -0.01em letter spacing taken off).
let measureCtx = null;
function nameWidth100(text) {
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  measureCtx.font = "900 100px 'Arial Black', Arial, sans-serif";
  const t = String(text).toUpperCase();
  return measureCtx.measureText(t).width - t.length;
}

// The pick as a card in the picking team's colors: the hero (round · pick,
// his name, position and school logo — no school name — with his headshot
// on the right over the team's color glow and its logo faint behind), then
// a stat strip (grade, board and position rank, size) and his top
// strengths as tags. brand: the team's (data.branding[team]); without one,
// the site's colors.
function ProfileShot({ card, brand = {} }) {
  const headshot = useHeadshot(card.id);
  const look = card.badge || (card.grade ? gradeLook(card.grade) : null);
  const c1 = brand.Color1 || SITE_BLUE;
  const c2 = brand.Color2 || GOLD_HEX;
  const teamLogo = brand.LogoDark || brand.Logo1 || "";
  // The accent on dark: whichever team color reads there, primary first.
  const accent = [c1, c2].find((c) => isReadable(c, "#0b1220", 3)) || "#ffffff";
  const accentInk = textOn(accent, "#0b1220");
  // The name, first over last — a hyphenated last name breaks after its
  // hyphen ("COLEMAN-" / "WILLIAMS") — the last name as big as the room
  // beside his headshot allows (measured, so MESTEMAKER isn't cut off).
  const lastLines = String(card.last || "").split(/(?<=-)/).filter(Boolean);
  const nameBox = useRef(null);
  const [nameRoom, setNameRoom] = useState(0);
  useLayoutEffect(() => {
    const el = nameBox.current;
    if (!el) return undefined;
    const update = () => setNameRoom(el.clientWidth);
    update();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const longest = Math.max(...lastLines.map(nameWidth100), 1);
  const nameSize = nameRoom
    ? Math.max(12, Math.min(30, Math.floor(((nameRoom - 4) / longest) * 100)))
    : Math.max(12, Math.min(30, Math.floor((headshot ? 160 : 260) / (Math.max(...lastLines.map((l) => l.length), 4) * 0.95))));
  const size = [card.height && inchesText(card.height), card.weight && `${card.weight}`].filter(Boolean).join(" · ");
  const fade = "linear-gradient(90deg, transparent 0%, #000 30%)";
  return (
    <div style={{ marginTop: 8, borderRadius: 14, overflow: "hidden", border: "1px solid rgba(255,255,255,0.09)", background: "#0b1220", fontFamily: "Arial, sans-serif", boxShadow: "0 8px 22px rgba(0,0,0,0.35)" }}>
      <div style={{ position: "relative", height: 132, overflow: "hidden", background: `linear-gradient(120deg, ${c1} 0%, ${c1} 50%, ${c2} 140%)` }}>
        {/* Dark wash from the left so the name reads, the team's color
            glowing behind him on the right. */}
        <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: "linear-gradient(90deg, rgba(8,12,22,0.78) 0%, rgba(8,12,22,0.45) 55%, rgba(8,12,22,0.1) 100%)" }} />
        {teamLogo && <img src={teamLogo} alt="" aria-hidden="true" style={{ position: "absolute", right: -18, top: "50%", transform: "translateY(-50%)", height: 150, maxWidth: 190, objectFit: "contain", opacity: 0.18, pointerEvents: "none" }} />}
        <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, transparent 62%, rgba(11,18,32,0.85) 100%)" }} />
        {headshot && (
          <div aria-hidden="true" style={{ position: "absolute", right: -14, bottom: 0, height: 124, aspectRatio: "600 / 436", WebkitMaskImage: fade, maskImage: fade }}>
            <img src={headshot} alt="" style={{ width: "100%", height: "100%", maxWidth: "none", objectFit: "contain", objectPosition: "bottom", filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.45))" }} />
          </div>
        )}
        <span style={{ position: "absolute", top: 9, left: 10, display: "inline-flex", alignItems: "center", gap: 5, background: "rgba(8,12,22,0.55)", border: "1px solid rgba(255,255,255,0.14)", borderRadius: 999, padding: "2px 8px", color: "#fff", fontSize: 9, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", whiteSpace: "nowrap", backdropFilter: "blur(4px)", WebkitBackdropFilter: "blur(4px)" }}>
          <span style={{ width: 5, height: 5, borderRadius: 999, background: accent }} />
          {card.round ? `Rd ${card.round} · ` : ""}Pick {card.pick}{card.via ? ` · via ${card.via}` : ""}
        </span>
        <div ref={nameBox} style={{ position: "absolute", left: 12, right: headshot ? 104 : 12, bottom: 11, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2 }}>
          <span style={{ maxWidth: "100%", color: "rgba(255,255,255,0.75)", fontSize: 10, fontWeight: 900, letterSpacing: "0.18em", textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{card.first}</span>
          <div style={{ color: "#fff", fontFamily: "'Arial Black', Arial, sans-serif", fontWeight: 900, fontSize: nameSize, lineHeight: 0.95, letterSpacing: "-0.01em", whiteSpace: "nowrap", textTransform: "uppercase" }}>
            {lastLines.map((l, i) => <div key={i}>{l}</div>)}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 5 }}>
            <span style={{ background: accent, color: accentInk, borderRadius: 4, padding: "1px 6px", fontSize: 10, fontWeight: 900, letterSpacing: "0.06em", lineHeight: 1.4 }}>{card.pos}</span>
            {card.logo && <img src={card.logo} alt={card.school || ""} title={card.school || ""} style={{ width: 18, height: 18, objectFit: "contain", filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.5))" }} />}
          </div>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "stretch", padding: "10px 12px", borderTop: `2px solid ${accent}` }}>
        <StatCell label="Grade" first>
          {look ? (
            <span style={{ display: "inline-flex", alignItems: "baseline", gap: 3, borderRadius: 5, background: look.bg, border: `1.5px solid ${look.border}`, color: look.fg || "#fff", padding: "2px 6px", lineHeight: 1 }}>
              {look.qualifier && <span style={{ fontSize: 7, fontWeight: 900, letterSpacing: "0.04em" }}>{look.qualifier}</span>}
              <b style={{ fontSize: 12, fontFamily: "'Arial Black', Arial, sans-serif" }}>{look.short}</b>
            </span>
          ) : <span style={{ ...STAT_VALUE, fontSize: 12, color: "rgba(255,255,255,0.45)" }}>—</span>}
        </StatCell>
        {card.rank && <StatCell label="Board"><span style={STAT_VALUE}>#{card.rank}</span></StatCell>}
        {card.posRank && <StatCell label={card.posRankOf || card.pos}><span style={STAT_VALUE}>#{card.posRank}</span></StatCell>}
        {size && <StatCell label="Size"><span style={{ ...STAT_VALUE, fontSize: 12 }}>{size}</span></StatCell>}
      </div>

      {card.strengths?.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 5, padding: "0 12px 12px" }}>
          {card.strengths.map((t) => (
            <span key={t} style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 999, padding: "3px 9px", color: "#e6edf7", fontSize: 9.5, fontWeight: 800, letterSpacing: "0.04em", textTransform: "uppercase", whiteSpace: "nowrap" }}>
              <span aria-hidden="true" style={{ width: 4, height: 4, borderRadius: 999, background: accent }} />{t}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// A user's pick as his pick graphic (FirstPickGraphic.jsx — drawn in the
// browser, nothing on the server), tap for full size. A player without a
// placed shot keeps the usual card. With one, the card's room is held from
// the start (the team's colors and its dark logo) and the graphic fades in —
// drawn only once the post is near the screen, one at a time.
function UserPickShot({ card, brand, year }) {
  const has = useHasPlacedShot(card.id);
  const box = useRef(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || near) return undefined;
    if (typeof IntersectionObserver === "undefined") { setNear(true); return undefined; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setNear(true); }, { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [has, near]);
  const src = useSimPickCard(has ? { ...card, year: card.year || year } : null, near);
  const [loaded, setLoaded] = useState(false);
  const [big, setBig] = useState(false);
  if (has !== true) return <ProfileShot card={card} brand={brand} />;
  const c1 = brand?.Color1 || SITE_BLUE;
  const c2 = brand?.Color2 || GOLD_HEX;
  return (
    <>
      <button ref={box} type="button" onClick={() => src && setBig(true)} title={src ? "See the card full size" : undefined} style={{
        position: "relative", display: "block", width: "100%", marginTop: 8, padding: 0, border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12, overflow: "hidden",
        cursor: src ? "zoom-in" : "default", boxShadow: "0 6px 18px rgba(0,0,0,0.35)", aspectRatio: "1080 / 1350",
        background: `radial-gradient(circle at 50% 40%, ${c2} 0%, ${c1} 60%, #0b1220 100%)`,
      }}>
        {(brand?.LogoDark || brand?.Logo1) && <img src={brand.LogoDark || brand.Logo1} alt="" aria-hidden="true" style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -50%)", width: "58%", height: "58%", objectFit: "contain", opacity: loaded ? 0 : 1, transition: "opacity .35s" }} />}
        {src && <img src={src} alt={`${card.first} ${card.last}, ${card.teamName || card.team}'s pick — No. ${card.pick}`} onLoad={() => setLoaded(true)}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", objectFit: "cover", opacity: loaded ? 1 : 0, transition: "opacity .35s" }} />}
      </button>
      {big && (
        <div role="dialog" aria-label={`${card.first} ${card.last}, the pick`} onClick={() => setBig(false)} style={{ position: "fixed", inset: "0 0 var(--wd-anchor, 0px) 0", zIndex: 20000, background: "rgba(0,0,0,0.82)", display: "grid", placeItems: "center", padding: 16, cursor: "zoom-out" }}>
          <img src={src} alt="" style={{ maxWidth: "min(540px, 100%)", maxHeight: "calc(92vh - var(--wd-anchor, 0px))", borderRadius: 12, display: "block", boxShadow: "0 20px 50px rgba(0,0,0,0.5)" }} />
        </div>
      )}
    </>
  );
}

// branding: the teams' (data.branding) — each pick card is in its team's colors.
// cardPick: { teams, year } — the user's teams: each of their picks' posts
// shows his pick graphic (UserPickShot).
// filters: [key, label] tabs (default All / My Picks / Trades — the Portal
// Sim passes its own; "mine" = posts flagged userInvolved).
// The Desk's ad: its own neutral card (no team colors, logos or names on
// or around it — user, 2026-12-15, unlicensed team marks), labeled.
// One spot, while the user's on the clock: the page's one sim-desk container
// (ads/SimAdDock.jsx — Mediavine fills only containers there from page load)
// is laid over it.
function DeskAd() {
  return <DockSpot name="sim-desk" style={{ padding: "12px 14px", borderBottom: "1px solid #18233a", boxSizing: "border-box" }} />;
}

// deskAd: { onClock: overall | null, done: [overall…] } — the ad team's
// picks (SimBroadcast deskAdOf); none on other feeds (Portal Sim).
// title / lineup / adName: the Portal Sim's Wire (user, 2026-12-16) — its
// own name, no analyst lineup, its own ad slot name.
export default function SimFeed({ feed, height, isMobile, branding = {}, filters = FILTERS, cardPick = null, deskAd = null, title = "THE DESK", lineup = true, adName = "sim-desk", className }) {
  const [filter, setFilter] = useState("all");
  // An item with `ad` (the Portal Wire's, user 2026-12-16) is an ad that
  // arrived in the feed like a post — shown under every filter, never moved.
  const shown = feed.filter((p) => p.ad != null || filter === "all" || (filter === "mine" ? p.userInvolved : p.kind === "trade"));

  // One ad per pick of the user's ad team (deskAd, from SimBroadcast): while
  // that team is on the clock it's the top of the feed; once the pick's
  // posts land it sits right under them (below the oldest), so the pick's
  // info is always above it and it scrolls down with the feed. One flat
  // keyed list, and posts only ever arrive above or below an ad — never
  // move one — so an ad that's loaded is never reloaded. Not on Trades.
  const flat = [];
  if (deskAd && filter !== "trade") {
    const oldest = new Map(); // overall → index of its oldest shown post
    shown.forEach((p, i) => { if (p.overall != null) oldest.set(p.overall, i); });
    // The on-the-clock pick only (Mediavine, 2026-12-21: one container,
    // shown while the user is on the clock) — none left behind in the feed.
    const ads = deskAd.onClock != null ? [deskAd.onClock] : [];
    const top = ads.filter((n) => !oldest.has(n)).sort((x, y) => y - x);
    top.forEach((n) => flat.push({ ad: n }));
    const after = new Map();
    ads.forEach((n) => { if (oldest.has(n)) after.set(oldest.get(n), n); });
    shown.forEach((p, i) => { flat.push({ p }); if (after.has(i)) flat.push({ ad: after.get(i) }); });
  } else shown.forEach((p) => flat.push({ p }));
  // The Portal Wire: its one container (wd-ad-sim-desk, on the page from
  // load — ads/SimAdDock.jsx) sits over the NEWEST ad post; older ones drop
  // out of the feed, so the ad rides on top with each new cycle.
  const newestAd = shown.reduce((m, p) => (p.ad != null && p.ad > m ? p.ad : m), -Infinity);

  const renderPost = (p) => (
          <article key={p.id} className="wd-sim-post" style={{
            display: "flex", gap: 10, padding: "12px 14px", borderBottom: "1px solid #18233a",
            background: p.userInvolved ? "rgba(var(--wd-sim-accent-rgb, 246, 162, 29), 0.07)" : "transparent",
          }}>
            <Avatar analyst={p.analyst} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", lineHeight: 1.2 }}>
                <span style={{ color: "#fff", fontWeight: 900, fontSize: 13 }}>{p.analyst.name}</span>
                {p.analyst.verified && <Verified />}
                <span style={{ color: "#6f7f99", fontSize: 12, fontFamily: "Arial, sans-serif" }}>{p.analyst.handle}</span>
              </div>
              {/* A profile card post reads like a tweet with a graphic:
                  the selection as its headline, the facts under it, then
                  the card. */}
              {p.card ? (
                <>
                  <div style={{ marginTop: 4, color: "#fff", fontSize: 13.5, fontWeight: 900, lineHeight: 1.35, textTransform: "uppercase", letterSpacing: "0.02em", overflowWrap: "anywhere" }}>
                    <span style={{ color: GOLD }}>Pick {p.card.pick}</span> {p.card.teamName} — {p.card.first} {p.card.last}
                  </div>
                  {p.lines?.length > 0 && (
                    <div style={{ marginTop: 4, color: "#c9d4e5", fontSize: 13, lineHeight: 1.45, fontFamily: "Arial, sans-serif", overflowWrap: "anywhere" }}>
                      {p.lines.join(" ")}
                    </div>
                  )}
                  {(cardPick?.teams || []).includes(p.card.team)
                    ? <UserPickShot card={p.card} brand={branding[p.card.team]} year={cardPick.year} />
                    : <ProfileShot card={p.card} brand={branding[p.card.team]} />}
                </>
              ) : (
                <div style={{ marginTop: 4, color: p.lines ? "#fff" : "#dbe4f0", fontSize: 13.5, fontWeight: p.lines ? 800 : 400, lineHeight: 1.5, fontFamily: "Arial, sans-serif", whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
                  {p.text}
                </div>
              )}
              {/* We-Draft.com's facts under the pick. */}
              {!p.card && p.lines?.length > 0 && (
                <ul style={{ margin: "6px 0 0", padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 5 }}>
                  {p.lines.map((l, i) => (
                    <li key={i} style={{ display: "flex", gap: 7, color: "#c9d4e5", fontSize: 13, lineHeight: 1.45, fontFamily: "Arial, sans-serif" }}>
                      <span aria-hidden="true" style={{ color: p.analyst.id === "wedraft" ? GOLD : p.analyst.color, fontWeight: 900 }}>›</span>
                      <span style={{ overflowWrap: "anywhere" }}>{l}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </article>
  );

  // Mobile: it sits under the console's own "The Desk" tab, so just the
  // posts — no title, lineup or filters, and no frame of its own.
  return (
    <div className={className} style={{ display: "flex", flexDirection: "column", height, minHeight: 0, background: "#0e1626", ...(isMobile ? {} : { borderRadius: 16, border: "1px solid #1f2b42" }), overflow: "hidden" }}>
      {!isMobile && <div style={{ padding: "12px 14px 10px", borderBottom: "1px solid #1f2b42" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <span className="wd-sim-live-dot" />
          <span style={{ color: "#fff", fontWeight: 900, fontSize: 13, letterSpacing: "0.12em" }}>{title}</span>
          {lineup && <span style={{ marginLeft: "auto", display: "flex" }}>
            {ANALYSTS.map((a, i) => (
              <span key={a.id} title={a.enabled ? `${a.name} — ${a.role}` : `${a.name} — coming soon`} style={{ marginLeft: i ? -8 : 0, opacity: a.enabled ? 1 : 0.35, filter: a.enabled ? "none" : "grayscale(1)" }}>
                <Avatar analyst={a} size={24} />
              </span>
            ))}
          </span>}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {filters.map(([k, label]) => (
            <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k} style={{
              border: "none", borderRadius: 999, padding: "4px 10px", cursor: "pointer", fontFamily: "inherit", fontSize: 11, fontWeight: 900, letterSpacing: "0.04em",
              background: filter === k ? GOLD : "#1a2438", color: filter === k ? "#111" : "#9fb0c8",
            }}>{label}</button>
          ))}
        </div>
      </div>}

      <div className="wd-sim-scroll" style={{ flex: 1, overflowY: "auto", minHeight: 0 }}>
        {shown.length === 0 && (
          <div style={{ padding: 24, textAlign: "center", color: "#6f7f99", fontSize: 13, fontFamily: "Arial, sans-serif" }}>Nothing here yet.</div>
        )}
        {flat.map((it) => (it.ad != null ? <DeskAd key={`ad-${it.ad}`} />
          // The Portal Wire's ad posts: the newest one is the spot (newestAd).
          : it.p.ad != null ? (it.p.ad === newestAd ? <DockSpot key={`wire-ad-${it.p.ad}`} name={adName} style={{ padding: "12px 14px", borderBottom: "1px solid #18233a", boxSizing: "border-box" }} /> : null)
            : renderPost(it.p)))}
      </div>
    </div>
  );
}
