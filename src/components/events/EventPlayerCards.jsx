// src/components/events/EventPlayerCards.jsx
//
// The event pages' player lists as mini player cards (user, 2026-12-04):
// Draft Declarations, the Combine's invites, the Senior Bowl and East-West
// rosters. One full-width card per row (never side by side): his headshot on
// his school's colors, name, position, school, height / weight, and his
// community rank in the class; an event's own tags (declared date, seasons
// left, a 40 time) at the end.
//
// Reads: the class's community lists (compSnapshots/class_{year}_{pos}, one
// per position, cached for the session) for rank / height / weight; each
// headshot (playerPhotos, utils/photoDocs.js — cached) only once his card
// nears the screen, so a long list costs only what's scrolled to.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useSchools } from "../DraftArchiveList";
import { getSiteSnapshot } from "../../utils/siteSnapshots";
import { loadPhotosDoc } from "../../utils/photoDocs";
import { playerHref, schoolHref } from "../../utils/events";
import { gradeLabel } from "../../utils/gradeScale";
import { BODY_FONT } from "./EventKit";

const SNAPSHOT_POSITIONS = ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "DB", "CB", "S", "K", "P"];
const hex = (c, fb) => { const s = String(c || "").trim(); return !s ? fb : s.startsWith("#") || s.startsWith("rgb") ? s : `#${s}`; };
const feetInches = (n) => (n ? `${Math.floor(n / 12)}'${Math.round(n % 12)}"` : "");

// The class's community board: id → { cr (overall), pr (position), pos, g, ht, wt }.
const classCache = {};
function loadClass(year) {
  const y = String(year);
  if (!classCache[y]) {
    classCache[y] = Promise.all(SNAPSHOT_POSITIONS.map((pos) => getSiteSnapshot(`class_${y}_${pos}`).catch(() => null))).then((snaps) => {
      const out = {};
      snaps.forEach((sd, i) => {
        const pos = SNAPSHOT_POSITIONS[i];
        (sd?.rows || []).forEach((r, idx) => { out[r.i] = { cr: r.cr ?? null, pr: idx + 1, pos, g: r.g ?? null, ht: r.ht || null, wt: r.wt || null }; });
        // Hidden from the boards: his size only, no rank.
        Object.entries(sd?.hidden || {}).forEach(([id, h]) => { if (!out[id]) out[id] = { cr: null, pr: null, pos, g: null, ht: h.ht || null, wt: h.wt || null }; });
      });
      return out;
    }).catch(() => ({}));
  }
  return classCache[y];
}
function useClassBoard(year) {
  const [board, setBoard] = useState(null); // null until loaded
  useEffect(() => {
    let live = true;
    if (year) loadClass(year).then((b) => live && setBoard(b));
    return () => { live = false; };
  }, [year]);
  return board;
}

// His headshot, once his card is within a screen of view.
function useHeadshot(id, ref) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const el = ref.current;
    if (!id || String(id).startsWith("m-") || !el) return undefined;
    let live = true;
    const load = () => loadPhotosDoc(id).then((d) => live && setUrl(d?.headshot?.url || ""));
    if (typeof IntersectionObserver === "undefined") { load(); return () => { live = false; }; }
    const io = new IntersectionObserver((ents) => { if (ents.some((e) => e.isIntersecting)) { io.disconnect(); load(); } }, { rootMargin: "600px 0px" });
    io.observe(el);
    return () => { live = false; io.disconnect(); };
  }, [id, ref]);
  return url;
}

/**
 * people: [{ id, name, position, school, slug, ... }]
 * year:   the draft class (community ranks)
 * tagsFor(p) → [{ label, tone: "gold" | "blue" | "gray", title? }] — the event's own tags
 * byRank: best on the class's community board first (unranked last, in the
 *         order given); else the order given
 */
export default function EventPlayerCards({ people, year, isMobile, tagsFor, byRank, accent = "#0055a5" }) {
  const brands = useSchools(people.map((p) => p.school));
  const board = useClassBoard(year);
  // Wait for the ranks rather than reshuffle the list under the reader.
  if (byRank && year && !board) return <div style={{ padding: 30, textAlign: "center", color: "#8a94a6", fontWeight: 800 }}>Loading…</div>;
  const rank = (p) => board?.[p.id]?.cr ?? Infinity;
  const list = byRank ? [...people].sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b))) : people;
  return (
    <div style={{ display: "grid", gap: isMobile ? 8 : 10 }}>
      {list.map((p) => <PlayerCard key={p.id} p={p} brand={brands[p.school]} info={board?.[p.id]} tags={tagsFor ? tagsFor(p) : []} isMobile={isMobile} accent={accent} />)}
    </div>
  );
}

const TONES = {
  gold: { bg: "#fff4d6", fg: "#8a5a00" },
  blue: { bg: "#e6f0fb", fg: "#0055a5" },
  green: { bg: "#e3f5ea", fg: "#15803d" },
  gray: { bg: "#eef2f7", fg: "#3a4352" },
};
const Tag = ({ t }) => {
  const c = TONES[t.tone] || TONES.gray;
  return <span title={t.title} style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.03em", color: c.fg, background: c.bg, borderRadius: 6, padding: "3px 8px", whiteSpace: "nowrap" }}>{t.label}</span>;
};

function PlayerCard({ p, brand, info, tags, isMobile, accent }) {
  const ref = useRef(null);
  const shot = useHeadshot(p.id, ref);
  const [shotOk, setShotOk] = useState(true);
  useEffect(() => setShotOk(true), [shot]);
  const href = playerHref(p);
  const c1 = hex(brand?.Color1, "#1c2a44");
  const c2 = hex(brand?.Color2, accent);
  const dark = brand?.LogoDark || brand?.Logo1 || "";
  const logo = brand?.Logo1 || brand?.LogoDark || "";
  const size = [feetInches(info?.ht), info?.wt ? `${Math.round(info.wt)} lbs` : ""].filter(Boolean).join(" · ");
  const pos = p.position || info?.pos || "";
  const ranked = info?.cr != null;
  const label = info?.g != null ? gradeLabel(info.g) : "";
  const photo = isMobile ? 68 : 92;
  const name = (
    <span style={{ display: "block", fontSize: isMobile ? 17 : 23, fontWeight: 900, lineHeight: 1.05, color: "#1c2330", textTransform: "uppercase", ...(isMobile ? { overflowWrap: "anywhere" } : { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }) }}>{p.name}</span>
  );
  return (
    <article ref={ref} style={{ position: "relative", display: "flex", alignItems: "stretch", gap: isMobile ? 10 : 16, background: "#fff", border: "1px solid #e2e7ef", borderRadius: 14, overflow: "hidden", boxShadow: "0 3px 12px rgba(0,30,70,0.05)", padding: isMobile ? "8px 10px 8px 8px" : "10px 16px 10px 10px" }}>
      <span aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 5, background: `linear-gradient(180deg, ${c1}, ${c2})` }} />
      {/* His picture on his school's colors — the school's dark logo until (or instead of) a headshot. */}
      <div style={{ position: "relative", width: photo, height: photo, flexShrink: 0, marginLeft: 4, borderRadius: 12, overflow: "hidden", background: `radial-gradient(circle at 50% 35%, ${c2} -40%, ${c1} 55%, #0b1220 140%)` }}>
        {dark && <img src={dark} alt="" loading="lazy" style={{ position: "absolute", inset: shot && shotOk ? "-8%" : "16%", width: shot && shotOk ? "116%" : "68%", height: shot && shotOk ? "116%" : "68%", objectFit: "contain", opacity: shot && shotOk ? 0.18 : 1 }} />}
        {shot && shotOk && <img src={shot} alt={p.name} loading="lazy" onError={() => setShotOk(false)} style={{ position: "absolute", left: 0, right: 0, bottom: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 15%" }} />}
      </div>
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center", gap: isMobile ? 3 : 5 }}>
        {href ? <Link to={href} style={{ color: "inherit", textDecoration: "none", minWidth: 0 }}>{name}</Link> : name}
        <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, fontSize: isMobile ? 12 : 14, fontWeight: 800, color: "#5a6475", fontFamily: BODY_FONT }}>
          {pos && <span style={{ fontSize: isMobile ? 10.5 : 11, fontWeight: 900, color: "#fff", background: c1, borderRadius: 5, padding: "2px 6px", flexShrink: 0 }}>{pos}</span>}
          {logo && <img src={logo} alt="" loading="lazy" style={{ width: isMobile ? 18 : 22, height: isMobile ? 18 : 22, objectFit: "contain", flexShrink: 0 }} />}
          {p.school ? <Link to={schoolHref(p.school)} style={{ color: "inherit", textDecoration: "none", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.school}</Link> : <span>—</span>}
        </div>
        {(size || tags.length > 0) && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 12, fontWeight: 800, color: "#6b7685", fontFamily: BODY_FONT }}>
            {size && <span style={{ whiteSpace: "nowrap" }}>{size}</span>}
            {tags.map((t) => <Tag key={t.label} t={t} />)}
          </div>
        )}
      </div>
      {/* His place on the community board. */}
      {ranked && (
        <div style={{ flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minWidth: isMobile ? 48 : 92, textAlign: "center", paddingLeft: isMobile ? 6 : 14, borderLeft: "1px solid #eef1f5" }}>
          <div style={{ fontSize: isMobile ? 9 : 10, fontWeight: 900, letterSpacing: "0.08em", color: "#8a94a6", textTransform: "uppercase" }}>{isMobile ? "Rank" : "Community"}</div>
          <div style={{ fontSize: isMobile ? 20 : 30, fontWeight: 900, lineHeight: 1, color: accent, fontVariantNumeric: "tabular-nums" }}>#{info.cr}</div>
          {info.pr && <div style={{ fontSize: isMobile ? 10 : 11, fontWeight: 900, color: "#5a6475", marginTop: 2 }}>{info.pos}{info.pr}</div>}
          {!isMobile && label && <div style={{ fontSize: 10, fontWeight: 800, color: "#8a94a6", marginTop: 2, whiteSpace: "nowrap" }}>{label}</div>}
        </div>
      )}
      {!isMobile && href && (
        <div style={{ flexShrink: 0, display: "flex", alignItems: "center" }}>
          <Link to={href} aria-label={`${p.name}'s profile`} style={{ padding: "8px 12px", borderRadius: 999, border: `2px solid ${accent}`, color: accent, textDecoration: "none", fontSize: 11, fontWeight: 900, letterSpacing: "0.05em", textTransform: "uppercase", whiteSpace: "nowrap" }}>Profile →</Link>
        </div>
      )}
    </article>
  );
}
