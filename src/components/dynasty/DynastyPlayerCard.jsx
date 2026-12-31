// src/components/dynasty/DynastyPlayerCard.jsx
//
// A player's fantasy card, over the dynasty rankings (user, 2026-12-31: no
// dynasty player pages — "the popups can be fantasy focused"): his rank in
// Superflex and 1QB, this season's stats and PPR points, the community's
// strengths and weaknesses, and the NFL teams that draft him in the Draft
// Sim (compSnapshots/simPlayers_{year}, as percentages). Links to his player
// page and the dynasty sim.
//
// Reads, on open: his playerPhotos and players docs, the community grades
// snapshot and the class's sim snapshot (each cached for the session).
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import PopLayer, { popMaxHeight } from "../portalSim/PopLayer";
import { exactAge } from "../player/PlayerQuickFacts";
import { formatHeight } from "../boardKit";
import { useSchools } from "../DraftArchiveList";
import { loadPhotosDoc, loadPlayerDoc } from "../../utils/photoDocs";
import { communityFor } from "../../utils/communityGrades";
import { getSiteSnapshot } from "../../utils/siteSnapshots";
import { simPlayersDoc } from "../../utils/draftSim/insights";
import { fetchNflBranding } from "../../utils/draftProfileData";
import { FORMATS, STAT_COLS, statText } from "../../utils/dynasty/rankings";
import { DYNASTY_META_YEARS, dynastyPath } from "../../utils/dynastySim/meta";
import { NFL_TEAMS } from "../../utils/coachHistory";

const BODY = "Arial, sans-serif";
const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const INK = "#0f1b2d";
const MUTED = "#5b6b84";
// Fewer drafts than this say nothing about who likes him.
const MIN_DRAFTS = 20;

function dark(...cs) {
  for (const c of cs) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(c || "").trim());
    if (m) {
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
      if (0.299 * r + 0.587 * g + 0.114 * b < 150) return `#${m[1]}`;
    }
  }
  return "#0b2a4d";
}
const H = ({ children, note }) => (
  <div style={{ display: "flex", alignItems: "baseline", gap: 8, margin: "20px 0 8px" }}>
    <h3 style={{ margin: 0, fontSize: 14, fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.04em" }}>{children}</h3>
    {note && <span style={{ marginLeft: "auto", fontFamily: BODY, fontSize: 12, color: MUTED }}>{note}</span>}
  </div>
);
const Traits = ({ title, list, color, bg }) => (
  <div style={{ flex: 1, minWidth: 200 }}>
    <div style={{ fontSize: 12, fontWeight: 900, color, marginBottom: 6 }}>{title}</div>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {list.length ? list.map((t) => <span key={t} style={{ padding: "5px 10px", borderRadius: 7, background: bg, color, fontFamily: BODY, fontSize: 13, fontWeight: 700 }}>{t}</span>)
        : <span style={{ fontFamily: BODY, fontSize: 13, color: MUTED }}>None yet</span>}
    </div>
  </div>
);

export default function DynastyPlayerCard({ p, year, hasPage = true, rankName = "rank", season, ranks, format, isMobile, onClose }) {
  const [info, setInfo] = useState(null); // { photo, player, scout, sim, nfl }
  const [shotOk, setShotOk] = useState(true);
  const school = useSchools([p.school])[p.school];
  const closeRef = useRef(null);
  useEffect(() => {
    let live = true;
    Promise.all([
      loadPhotosDoc(p.id), loadPlayerDoc(p.id), communityFor([p.id]).then((c) => c[p.id]).catch(() => null),
      getSiteSnapshot(simPlayersDoc(year)).catch(() => null), fetchNflBranding().catch(() => ({})),
    ]).then(([photo, player, scout, sim, nfl]) => live && setInfo({ photo: photo?.headshot?.url || "", player, scout, sim: sim?.players?.[p.id] || null, nfl: nfl || {} }));
    return () => { live = false; };
  }, [p.id, year]);
  // Escape closes; the page behind stays put; focus goes back where it was.
  useEffect(() => {
    const before = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const key = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); document.body.style.overflow = overflow; before?.focus?.(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const c1 = dark(school?.Color1, school?.Color2);
  const age = info?.player?.Birthday ? exactAge(info.player.Birthday) : null;
  const facts = [p.height ? formatHeight(p.height) : "", p.weight ? `${p.weight} lbs` : "", age ? `Age ${age}` : ""].filter(Boolean).join(" · ");
  const sim = info?.sim;
  const teams = sim && sim.n >= MIN_DRAFTS ? sim.t.slice(0, 5).map(({ t, n }) => ({ t, pct: Math.round((100 * n) / sim.n) })).filter((x) => x.pct > 0) : [];
  const max = teams[0]?.pct || 1;
  const cell = { textAlign: "center", padding: "10px 6px", borderRadius: 10, background: "#f4f7fb" };
  const button = (bg, color) => ({ flex: 1, minWidth: 180, textAlign: "center", padding: "12px 16px", borderRadius: 999, background: bg, color, fontSize: 14, fontWeight: 900, textDecoration: "none" });

  return (
    <PopLayer>
      <div onClick={onClose} style={{ position: "fixed", inset: "0 0 var(--wd-anchor, 0px) 0", zIndex: 20000, background: "rgba(6,14,28,0.65)", display: "flex", alignItems: isMobile ? "flex-end" : "center", justifyContent: "center", padding: isMobile ? 0 : 20, fontFamily: "'Arial Black', Arial, sans-serif", color: INK }}>
        <div role="dialog" aria-modal="true" aria-label={`${p.name}: dynasty profile`} onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 640, maxHeight: popMaxHeight(isMobile ? 30 : 40), overflowY: "auto", overscrollBehavior: "contain", background: "#fff", borderRadius: isMobile ? "18px 18px 0 0" : 18, boxShadow: "0 24px 60px rgba(0,0,0,0.4)" }}>
          <div style={{ position: "relative", display: "flex", alignItems: "flex-end", gap: 12, background: c1, color: "#fff", padding: isMobile ? "14px 14px 0" : "18px 20px 0", minHeight: isMobile ? 104 : 124 }}>
            <div style={{ width: isMobile ? 112 : 150, height: isMobile ? 84 : 110, flexShrink: 0, display: "grid", placeItems: "center" }}>
              {info?.photo && shotOk ? <img src={info.photo} alt={p.name} onError={() => setShotOk(false)} style={{ width: "100%", height: "100%", objectFit: "contain", objectPosition: "bottom" }} />
                : p.logoDark ? <img src={p.logoDark} alt="" style={{ width: 72, height: 72, objectFit: "contain", marginBottom: 10 }} /> : null}
            </div>
            <div style={{ flex: 1, minWidth: 0, paddingBottom: 14, paddingRight: 34 }}>
              <h2 style={{ margin: 0, fontSize: isMobile ? 21 : 28, fontWeight: 900, lineHeight: 1.05, textTransform: "uppercase", overflowWrap: "anywhere" }}>{p.name}</h2>
              <div style={{ marginTop: 5, display: "flex", alignItems: "center", gap: 7, fontFamily: BODY, fontSize: 14, fontWeight: 700 }}>
                {p.logoDark && info?.photo && shotOk && <img src={p.logoDark} alt="" style={{ width: 22, height: 22, objectFit: "contain" }} />}{p.pos} · {p.school}
              </div>
              {facts && <div style={{ marginTop: 3, fontFamily: BODY, fontSize: 13, color: "rgba(255,255,255,0.88)" }}>{facts}</div>}
            </div>
            <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" style={{ position: "absolute", top: 10, right: 10, width: 36, height: 36, borderRadius: "50%", border: "none", background: "rgba(0,0,0,0.35)", color: "#fff", fontSize: 17, fontWeight: 900, cursor: "pointer" }}>✕</button>
          </div>

          <div style={{ padding: isMobile ? "14px 14px 20px" : "16px 20px 22px" }}>
            {ranks ? (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {FORMATS.map((f) => (
                  <div key={f.key} style={{ ...cell, border: `2px solid ${f.key === format ? GOLD : "transparent"}` }}>
                    <div style={{ fontFamily: BODY, fontSize: 12, fontWeight: 700, color: MUTED }}>{f.label} {rankName}</div>
                    <div style={{ fontSize: 26, fontWeight: 900, color: BLUE, lineHeight: 1.15 }}>#{ranks[f.key].rank}</div>
                    <div style={{ fontFamily: BODY, fontSize: 13, fontWeight: 700 }}>{p.pos}{ranks[f.key].posRank}{ranks[f.key].devyRank ? ` · #${ranks[f.key].devyRank} devy` : ""}</div>
                  </div>
                ))}
              </div>
            ) : <div style={{ ...cell, fontFamily: BODY, fontSize: 14 }}>Not ranked yet. He needs a community grade first.</div>}

            <H note={p.ppr != null ? `${statText(p.ppr)} PPR points` : ""}>{season} stats</H>
            {p.stats ? (
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${isMobile ? Math.min(3, STAT_COLS[p.pos].length === 4 ? 2 : 3) : STAT_COLS[p.pos].length}, 1fr)`, gap: 8 }}>
                {STAT_COLS[p.pos].map((c) => <div key={c.key} style={cell}><div style={{ fontSize: 19, fontWeight: 900 }}>{statText(c.get(p.stats))}</div><div style={{ fontFamily: BODY, fontSize: 12, color: MUTED }}>{c.label}</div></div>)}
              </div>
            ) : <div style={{ fontFamily: BODY, fontSize: 14, color: MUTED }}>{year === "2030" ? "He's a high school senior, so no college stats yet." : `No ${season} stats on file.`}</div>}

            <H>What the community says</H>
            {!info ? <div style={{ fontFamily: BODY, fontSize: 14, color: MUTED }}>Loading…</div>
              : <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}><Traits title="Strengths" list={info.scout?.strengths || []} color="#14663a" bg="#e6f5ec" /><Traits title="Weaknesses" list={info.scout?.weaknesses || []} color="#a12a1e" bg="#fdecea" /></div>}

            <H note={teams.length ? isMobile ? "In our Draft Sim" : "Share of the drafts he's picked in" : ""}>NFL teams drafting him</H>
            {!info ? <div style={{ fontFamily: BODY, fontSize: 14, color: MUTED }}>Loading…</div>
              : teams.length ? (
                <>
                  <div style={{ display: "grid", gap: 7 }}>
                    {teams.map(({ t, pct }) => {
                      const b = info.nfl[t] || {};
                      return (
                        <div key={t} style={{ display: "grid", gridTemplateColumns: `28px ${isMobile ? 104 : 196}px 1fr 40px`, gap: 9, alignItems: "center", fontSize: 14, fontWeight: 800 }}>
                          {b.Logo1 ? <img src={b.Logo1} alt="" style={{ width: 26, height: 26, objectFit: "contain" }} /> : <span />}
                          <Link to={`/nfl/${t.toLowerCase()}`} style={{ color: INK, textDecoration: "none" }}>{isMobile ? b.Team || t : NFL_TEAMS[t] || t}</Link>
                          <span style={{ height: 10, borderRadius: 5, background: "#eef2f7", overflow: "hidden" }}><span style={{ display: "block", width: `${(100 * pct) / max}%`, height: "100%", background: b.Color1 || BLUE }} /></span>
                          <span style={{ textAlign: "right" }}>{pct}%</span>
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ marginTop: 9, fontFamily: BODY, fontSize: 13, color: MUTED }}>Fans usually take him {sim.lo === sim.hi ? `at pick ${sim.lo}` : `between picks ${sim.lo} and ${sim.hi}`} in the NFL Draft Simulator.</div>
                </>
              ) : <div style={{ fontFamily: BODY, fontSize: 14, color: MUTED }}>Not enough Draft Simulator picks yet.</div>}

            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 22 }}>
              {hasPage && <Link to={`/player/${p.slug}`} style={button(BLUE, "#fff")}>Full scouting profile</Link>}
              {DYNASTY_META_YEARS.includes(year) && <Link to={dynastyPath(year)} style={button(GOLD, INK)}>Run a dynasty mock</Link>}
            </div>
          </div>
        </div>
      </div>
    </PopLayer>
  );
}
