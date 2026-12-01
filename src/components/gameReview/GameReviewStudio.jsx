// src/components/gameReview/GameReviewStudio.jsx
//
// Admin → Videos → Packages → Game Review (user, 2026-11-30): a PLAYER's game
// review, recorded live — the film, the face and the voice — with no OBS and
// no graphics yet (those come after: the recording goes into the graphics
// package). Borrowed from the Film Manager's Viewer, rebuilt as its own screen:
//
//   Player   pick him (anyone with film, or HS film tied to him): his plays
//            (Film Manager — his cut of each, washed where it has a wash, his
//            circle / arrow), and his HS film (Film Manager → HS Film), whole.
//   Film     the screen is the film and nothing else — drawn at 1920×1080
//            (FilmPlayer hiRes), ✏️ drawings from the iPad on it.
//   Under it the scrub bar, then the big controls: HOLD ◀◀ / ▶▶ (fast
//            back / forward), HOLD 🐢 ◀ / 🐢 ▶ (slow back / forward), ± 1 s,
//            frame by frame, play / pause, speeds, last / next play — then
//            every play as a tile: its number, the opponent's logo, the year
//            (the iPad remote's layout), filtered by game (or HS).
//   Record   camera + mic, a folder, REC: the film (the player's canvas,
//            1080p) + the mic, and the face cam + the mic, as two files —
//            same audio, so they line up — and a log of which play came up
//            when (utils/film/recorder.js). REC / pause / stop here or on the iPad.
//   iPad     /film/remote drives this screen the way it drives the Viewer
//            (keep the Viewer closed meanwhile — both would take its taps):
//            play / pause, hold fast / slow, last / next / any play, washed,
//            marks, ✏️ Draw, and REC.
//
// Round 2 (user, 2026-11-30):
//   Package  it opens from the Game Review package (Outline / Thumbnail /
//            RECORD / EDIT) with the package's player — AdminYouTubeGraphics.
//   Run      ✎ Pick & order: which plays the review shows, and in what order
//            (kept per player); the tiles, N / P and the iPad follow it.
//   Holds    let go of slow-mo / fast and the film keeps playing if it was.
//   Takes    no folder to pick: they go straight into Live Drop\{player}
//            (utils/film/liveDrop.js). ↻ Redo take throws the last one away
//            and records it again from the same play.
//   Live Editor  a pop-out (LiveEditor.jsx): both cameras, the sound, a
//            timeline — order, trim, split, remove, ↻ re-record one play.
//            The edit is saved into Live Drop; the package's EDIT plays it.
//
// Keys: Space play / pause · N / P next / last play · ← / → 1 s · , / . a
// frame · R restart · W washed · M marks · F full screen (the film alone).
import { useEffect, useMemo, useRef, useState } from "react";
import FilmPlayer from "../film/FilmPlayer";
import { ScrubBar, useFastMotion } from "../film/Scrub";
import { filmPeople, LABEL_COLORS, listGames, person, playsForPlayer } from "../../utils/film/data";
import { filmName } from "../../utils/film/schedule";
import { seasonOf } from "../../utils/film/library";
import { hsFor, loadHs } from "../../utils/film/hsFilm";
import useFilmRoot from "../../utils/film/useFilmRoot";
import { hostDraw, putPlay, putState, watchCmds } from "../../utils/film/remote";
import { listDevices, openCamera, recordSupport, startTake, stopStream } from "../../utils/film/recorder";
import { dropInRun, moveRun, orderMarkers, readSections, runOf, sectionMap, SECTIONS_KEY, toggleRun } from "../../utils/film/liveEdit";
import { deleteTake } from "../../utils/film/liveDrop";
import { loadPlan, PLAN_AT_KEY, savePlan } from "../../utils/film/reviewPlan";
import useLiveDrop from "./useLiveDrop";
import LiveEditor from "./LiveEditor";
import { useSchools } from "../DraftArchiveList";

const BG = "#0b1220";
const CARD = "#141c2b";
const LINE = "#263247";
const MUTED = "#8494ad";
const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const RED = "#c0262d";
const LAST_KEY = "wd.gameReview.player";
const PREF_KEY = "wd.gameReview.prefs";
const RUN_KEY = (k) => `wd.gameReview.run.${k}`;
const GUINEA_PIG = "Keisean Henderson"; // the first one (user, 2026-11-30)

const clock = (s) => { const t = Math.max(0, s || 0); const m = Math.floor(t / 60); return `${m}:${(t % 60).toFixed(1).padStart(4, "0")}`; };
const longClock = (ms) => { const t = Math.max(0, Math.floor((ms || 0) / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
const yy = (y) => (y ? `'${String(y).slice(-2)}` : "");
const teamKey = (s) => String(s || "").toLowerCase().replace(/[^a-z]/g, "");
const sidesOf = (g) => (g?.home && g?.away ? [g.away, g.home] : [g?.offense, g?.defense].filter(Boolean));
const oppOf = (g, team) => { const s = sidesOf(g); const t = teamKey(team); return t && s.some((x) => teamKey(x) === t) ? s.find((x) => teamKey(x) !== t) || "" : ""; };
const seasonFor = (g) => String(g?.season || seasonOf(g?.folder) || (String(g?.file || "").match(/\b(20\d\d)\b/) || [])[1] || "");
const markOf = (tg) => (tg?.spot ? { ...tg.spot, kind: tg.spot.kind || (tg.legacy?.mark === "arrow" ? "arrow" : "circle") } : null);
const isTyping = (e) => ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName);
const big = (on = false, color = BLUE) => ({ minHeight: 58, borderRadius: 12, border: `1px solid ${on ? color : "#334058"}`, background: on ? color : "#1b2538", color: "#fff", fontSize: 17, fontWeight: 900, cursor: "pointer", padding: "0 12px", touchAction: "none", userSelect: "none" });
const chip = (on, color = BLUE) => ({ border: `1px solid ${on ? color : "#334058"}`, background: on ? color : "#1b2538", color: on ? "#fff" : "#e8edf5", borderRadius: 999, padding: "4px 11px", fontSize: 12, fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap" });
const field = { minWidth: 0, border: "1px solid #334058", borderRadius: 8, padding: "7px 10px", fontSize: 14, boxSizing: "border-box", background: "#0f1726", color: "#e8edf5", colorScheme: "dark" };
const head = { fontSize: 11, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.6, color: "#9fb0c8" };
const card = { background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, padding: 12, display: "grid", gap: 10, minWidth: 0 };

// A button that works while it's held (down starts it, up — or a lost touch — stops it).
function HoldBtn({ onStart, onEnd, style, title, children }) {
  const on = useRef(false);
  const end = () => { if (!on.current) return; on.current = false; onEnd(); };
  return (
    <button type="button" title={title}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); if (on.current) return; on.current = true; onStart(); }}
      onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onContextMenu={(e) => e.preventDefault()} style={style}>
      {children}
    </button>
  );
}

// The scrub bar — it owns the clock, so the film's time ticks redraw only this row.
function Scrubber({ api, timeSub, range }) {
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  useEffect(() => {
    timeSub.current = (x) => { setT(x); const d = api.current?.duration?.() || 0; setDur((o) => (Math.abs(o - d) > 0.2 ? d : o)); };
    return () => { timeSub.current = null; };
  }, [api, timeSub]);
  const min = range ? range.in : 0;
  const max = range ? range.out : dur || 1;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <span style={{ fontSize: 15, fontWeight: 900, fontVariantNumeric: "tabular-nums", width: 64 }}>{clock(t - min)}</span>
      <ScrubBar apiRef={api} min={min} max={max} t={t} />
      <span style={{ fontSize: 15, fontWeight: 900, fontVariantNumeric: "tabular-nums", color: MUTED, width: 64, textAlign: "right" }}>{clock(max - min)}</span>
    </div>
  );
}

// The webcam, live (the face cam preview — it's recorded on its own, never over the film).
function CamPreview({ stream }) {
  const ref = useRef(null);
  useEffect(() => { const v = ref.current; if (v) { v.srcObject = stream; v.play?.().catch(() => {}); } }, [stream]);
  return <video ref={ref} muted playsInline autoPlay style={{ width: 192, height: 108, objectFit: "cover", borderRadius: 10, background: "#000", border: `2px solid ${GOLD}`, flexShrink: 0 }} />;
}

// A play's traits (user, 2026-11-30: "make sure traits show with the plays"), as small pills.
function TraitPills({ traits, max = 3, size = 11 }) {
  if (!traits?.length) return null;
  const shown = traits.slice(0, max);
  return (
    <span style={{ display: "flex", gap: 4, flexWrap: "wrap", minWidth: 0 }}>
      {shown.map((t) => <span key={t} style={{ fontSize: size, fontWeight: 800, color: "#cfe0ff", background: "#1d3a66", borderRadius: 999, padding: "1px 7px", whiteSpace: "nowrap" }}>{t}</span>)}
      {traits.length > max && <span style={{ fontSize: size, fontWeight: 800, color: MUTED }}>+{traits.length - max}</span>}
    </span>
  );
}

// ✎ Pick & order: the review's plays in order (drag, ↑ ↓, ✕), and the rest to
// add (click). Sections (user, 2026-11-30): numbers only — drag the ⚑ marker
// onto the play a section starts at; drag a marker to move it, ✕ to drop it.
function RunPicker({ items, run, setRun, markers, setMarkers, grp, Logo, HsBadge, curId, onJump, stacked = false }) {
  const inList = runOf(items, run);
  const inIds = new Set(inList.map((x) => x.id));
  const pool = items.filter((x) => !inIds.has(x.id) && (grp === "all" || x.grp === grp));
  const drag = useRef(null); // { kind: "play" | "marker", id }
  const [over, setOver] = useState(null);
  const secs = sectionMap(inList.map((x) => x.id), markers);
  const tag = (x) => (x.kind === "hs" ? `HS ${yy(x.year)}` : `${x.opp || x.name} ${yy(x.year)}`);
  const row = { display: "flex", gap: 8, alignItems: "center", padding: "4px 8px", borderRadius: 9, background: "#0f1726", border: `1px solid ${LINE}`, minHeight: 44 };
  const small = { ...chip(false), padding: "2px 8px" };
  // A drop (user, 2026-11-30: into another section = added there, never a swap):
  // on a play → right before it, in its section (on a section's first play,
  // the new first); on a ⚑ bar → the end of the section before; below the
  // list → the end. Sections stay put (dropInRun).
  const dropOn = (x, asStart = true) => {
    const d = drag.current;
    drag.current = null;
    setOver(null);
    if (!d) return;
    if (d.kind === "play") {
      const r = dropInRun(inList.map((y) => y.id), markers, d.id, x ? x.id : null, asStart);
      setRun(r.ids);
      setMarkers(r.markers, r.ids);
    } else if (x) setMarkers([...markers.filter((m) => m !== d.id && m !== x.id), x.id]); // a marker onto this play (moved, or new)
  };
  return (
    <div style={{ display: "grid", gridTemplateColumns: stacked ? "minmax(0, 1fr)" : "minmax(0, 1.2fr) minmax(0, 1fr)", gap: 12 }}>
      <div style={{ display: "grid", gap: 6, alignContent: "start" }}>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <span style={head}>In the review · in order ({inList.length})</span>
          <span draggable onDragStart={() => { drag.current = { kind: "marker", id: null }; }} onDragEnd={() => { drag.current = null; setOver(null); }}
            title="Drag onto the play a section starts at" style={{ ...chip(true, GOLD), color: "#00264d", cursor: "grab" }}>⚑ Section marker</span>
          {markers.length > 0 && <button type="button" style={small} onClick={() => setMarkers([])}>No sections</button>}
          <span style={{ flex: 1 }} />
          <button type="button" style={small} onClick={() => setRun(null)} title="Every play, in game order">All, game order</button>
          <button type="button" style={small} onClick={() => setRun([])}>Clear</button>
        </div>
        <div style={{ display: "grid", gap: 4, maxHeight: stacked ? "calc(62vh - 120px)" : 380, overflowY: "auto" }}>
          {!inList.length && <div style={{ color: MUTED, fontWeight: 800, fontSize: 13 }}>Nothing in yet — click plays on the right to add them in the order you want.</div>}
          {inList.map((x, i) => {
            const mk = markers.indexOf(x.id);
            return (
              <div key={x.id} style={{ display: "grid", gap: 3 }}
                onDragOver={(e) => { e.preventDefault(); setOver({ i, bar: false }); }} onDrop={(e) => { e.preventDefault(); dropOn(x, true); }}>
                {mk >= 0 && (
                  <div draggable onDragStart={(e) => { e.stopPropagation(); drag.current = { kind: "marker", id: x.id }; }} onDragEnd={() => { drag.current = null; setOver(null); }}
                    onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setOver({ i, bar: true }); }}
                    onDrop={(e) => { e.preventDefault(); e.stopPropagation(); if (drag.current?.kind === "play") dropOn(x, false); else dropOn(x, true); }}
                    title="Drag to move where this section starts · drop a play here = the end of the section above"
                    style={{ display: "flex", gap: 8, alignItems: "center", background: GOLD, color: "#00264d", borderRadius: 7, padding: "3px 10px", fontWeight: 900, fontSize: 14, cursor: "grab", marginTop: i ? 6 : 0, boxShadow: over?.i === i && over.bar ? "0 -4px 0 #6fb1ff" : "none" }}>
                    ⚑ {secs[x.id]}
                    <span style={{ flex: 1 }} />
                    <button type="button" onClick={() => setMarkers(markers.filter((m) => m !== x.id))} style={{ border: "none", background: "none", color: "#00264d", fontWeight: 900, cursor: "pointer" }} title="Remove this marker">✕</button>
                  </div>
                )}
                <div draggable onDragStart={() => { drag.current = { kind: "play", id: x.id }; }} onDragEnd={() => { drag.current = null; setOver(null); }}
                  style={{ ...row, cursor: "grab", borderColor: x.id === curId ? GOLD : over?.i === i && !over.bar ? "#6fb1ff" : LINE, borderTopWidth: over?.i === i && !over.bar ? 3 : 1 }}>
                  <span style={{ color: MUTED }}>⋮⋮</span>
                  <span style={{ width: 24, fontWeight: 900, color: GOLD, fontVariantNumeric: "tabular-nums" }}>{i + 1}</span>
                  {secs[x.id] > 0 && <span title={`Section ${secs[x.id]}`} style={{ minWidth: 20, textAlign: "center", fontSize: 11, fontWeight: 900, color: "#00264d", background: "#f6c66b", borderRadius: 5, padding: "1px 4px" }}>{secs[x.id]}</span>}
                  {x.kind === "hs" ? <HsBadge size={28} /> : <Logo name={x.opp} size={28} />}
                  <button type="button" onClick={() => onJump(x.id)} style={{ flex: 1, minWidth: 0, textAlign: "left", background: "none", border: "none", color: "#e8edf5", fontWeight: 900, fontSize: 14, cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {tag(x)}{x.label ? <span style={{ color: LABEL_COLORS[x.label] || MUTED, fontSize: 12 }}> · {x.label}</span> : null}
                    {x.traits?.length > 0 && <span style={{ display: "block", marginTop: 2 }}><TraitPills traits={x.traits} max={4} /></span>}
                  </button>
                  <button type="button" style={small} disabled={i === 0} onClick={() => setRun(moveRun(items, run, x.id, i - 1))}>↑</button>
                  <button type="button" style={small} disabled={i === inList.length - 1} onClick={() => setRun(moveRun(items, run, x.id, i + 1))}>↓</button>
                  <button type="button" style={{ ...small, color: "#ff9b8f" }} onClick={() => setRun(toggleRun(items, run, x.id))} title="Take it out">✕</button>
                </div>
              </div>
            );
          })}
          {/* Below the last play: the end of the last section. */}
          {inList.length > 0 && (
            <div onDragOver={(e) => { e.preventDefault(); setOver({ i: "end" }); }} onDrop={(e) => { e.preventDefault(); dropOn(null); }}
              style={{ minHeight: 34, borderRadius: 9, border: `2px dashed ${over?.i === "end" ? "#6fb1ff" : LINE}`, color: MUTED, fontSize: 12, fontWeight: 800, display: "grid", placeItems: "center" }}>
              Drop here = the end
            </div>
          )}
        </div>
      </div>
      <div style={{ display: "grid", gap: 6, alignContent: "start" }}>
        <span style={head}>Not in ({pool.length}) — click to add to the end, or drag into a section</span>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", gap: 6, maxHeight: stacked ? "28vh" : 380, overflowY: "auto" }}>
          {pool.map((x) => (
            <button key={x.id} type="button" onClick={() => setRun(toggleRun(items, run, x.id))} title={[x.name, ...(x.traits || [])].join(" · ")}
              draggable onDragStart={() => { drag.current = { kind: "play", id: x.id }; }} onDragEnd={() => { drag.current = null; setOver(null); }}
              style={{ ...row, cursor: "pointer", color: "#e8edf5", opacity: 0.85, flexWrap: "wrap" }}>
              <span style={{ color: "#4ade80", fontWeight: 900 }}>＋</span>
              {x.kind === "hs" ? <HsBadge size={26} /> : <Logo name={x.opp} size={26} />}
              <span style={{ marginLeft: "auto", fontWeight: 900 }}>{yy(x.year)}</span>
              {x.traits?.length > 0 && <span style={{ flexBasis: "100%" }}><TraitPills traits={x.traits} max={2} size={10} /></span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** props (all optional): player — a We-Draft players doc (the package's pick) to open on; onClose — back to the package. */
export default function GameReviewStudio({ player = null, onClose = null }) {
  const lib = useFilmRoot();
  const prefs = useMemo(() => { try { return JSON.parse(localStorage.getItem(PREF_KEY) || "{}"); } catch { return {}; } }, []);
  const [games, setGames] = useState([]);
  const [pool, setPool] = useState([]);
  const [hsFilms, setHsFilms] = useState({});
  const [q, setQ] = useState("");
  const [who, setWho] = useState(null);
  const [plays, setPlays] = useState(null);
  const [grp, setGrp] = useState("all"); // "all" | "hs" | a game id
  const [at, setAt] = useState(0);
  const [washed, setWashed] = useState(prefs.washed ?? true);
  const [marks, setMarks] = useState(prefs.marks ?? true);
  const [file, setFile] = useState(null);
  const api = useRef(null);
  const inkRef = useRef({ strokes: [], cur: null });
  const timeSub = useRef(null);
  const motion = useFastMotion(api, 3);

  useEffect(() => {
    listGames().then(setGames).catch(() => {});
    filmPeople().then(setPool).catch(() => {});
    loadHs().then(setHsFilms).catch(() => {});
  }, []);
  // Everyone to pick from: anyone with film, and anyone with HS film.
  const people = useMemo(() => {
    const m = new Map();
    [...pool, ...Object.values(hsFilms).flatMap((f) => f.players || [])].forEach((p) => { if (p?.key && !m.has(p.key)) m.set(p.key, p); });
    return [...m.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }, [pool, hsFilms]);
  // Opening: the last one picked here, else the guinea pig.
  useEffect(() => {
    if (who) return;
    if (player?.id) { pick({ wd: player.id, name: `${player.First || ""} ${player.Last || ""}`.trim(), pos: player.Position || "", team: player.School || "" }); return; }
    if (!people.length) return;
    let last = null;
    try { last = JSON.parse(localStorage.getItem(LAST_KEY) || "null"); } catch { /* private window */ }
    const p = (last && people.find((x) => x.key === last.key)) || people.find((x) => x.name === GUINEA_PIG);
    if (p) pick(p);
  }, [people, player?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  function pick(p) {
    const np = person(p);
    setWho(np);
    setPlays(null);
    setGrp("all");
    setAt(0);
    setQ("");
    try { localStorage.setItem(LAST_KEY, JSON.stringify(np)); } catch { /* private window */ }
  }
  useEffect(() => {
    if (!who) return undefined;
    let c = false;
    playsForPlayer(who.key).then((ps) => { if (!c) setPlays(ps); }).catch(() => { if (!c) setPlays([]); });
    return () => { c = true; };
  }, [who?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { localStorage.setItem(PREF_KEY, JSON.stringify({ ...prefs, washed, marks })); } catch { /* private window */ } }, [washed, marks]); // eslint-disable-line react-hooks/exhaustive-deps

  // His film: HS tape first (oldest first), then his plays in order — game by game.
  const gameById = useMemo(() => Object.fromEntries(games.map((g) => [g.id, g])), [games]);
  const items = useMemo(() => {
    if (!who) return [];
    const hs = hsFor(hsFilms, who.key).slice().reverse().map((e) => ({
      kind: "hs", id: e.id, e, year: e.year || "", opp: "", label: "", traits: [], wash: [], mark: null, range: null, fileKey: `h:${e.id}`, grp: "hs", name: e.label || e.file,
    }));
    const ps = (plays || []).map((p) => {
      const g = gameById[p.gameId] || { id: p.gameId, file: p.file };
      const tag = p.players?.[who.key] || {};
      return {
        kind: "play", id: p.id, p, g, year: seasonFor(g), opp: oppOf(g, who.team), label: tag.label || "", traits: Array.isArray(tag.traits) ? tag.traits.filter(Boolean) : [], wash: tag.wash?.keys || [], mark: markOf(tag),
        range: { in: tag.trim?.in ?? p.in, out: tag.trim?.out ?? p.out }, fileKey: g.clips ? `c:${p.id}` : `g:${p.gameId}`, grp: p.gameId, name: filmName(g), date: g.date || seasonFor(g),
      };
    }).sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.grp).localeCompare(String(b.grp)) || a.p.in - b.p.in);
    return [...hs, ...ps];
  }, [who, plays, hsFilms, gameById]);
  // The game filter: his games (opponent + year), HS.
  const groups = useMemo(() => {
    const out = [];
    items.forEach((x) => { if (!out.some((g) => g.key === x.grp)) out.push({ key: x.grp, opp: x.opp, year: x.year, n: 0, hs: x.kind === "hs", name: x.kind === "hs" ? "HS film" : x.name }); out.find((g) => g.key === x.grp).n += 1; });
    return out;
  }, [items]);
  // The run (user, 2026-11-30): which plays the review shows, in what order — per player.
  // The run and the section markers live on his draft (utils/film/reviewPlan.js
  // — videoSaves/gamereview_{id}), this browser's copy too; the newer wins.
  const [runIds, setRunState] = useState(null);
  const plan = useRef({ run: null, sections: [] });
  const planT = useRef(null);
  const planSoon = (patch) => {
    plan.current = { ...plan.current, ...patch };
    try { if (who) localStorage.setItem(PLAN_AT_KEY(who.key), String(Date.now())); } catch { /* private window */ }
    clearTimeout(planT.current);
    const w = who;
    planT.current = setTimeout(() => { savePlan(w, plan.current).catch(() => {}); }, 800);
  };
  useEffect(() => () => clearTimeout(planT.current), []);
  useEffect(() => {
    if (!who) return undefined;
    let localRun = null;
    let localAt = 0;
    try { localRun = JSON.parse(localStorage.getItem(RUN_KEY(who.key)) || "null"); localAt = Number(localStorage.getItem(PLAN_AT_KEY(who.key))) || 0; } catch { /* private window */ }
    setRunState(localRun);
    plan.current = { run: localRun, sections: readSections(who.key) };
    let c = false;
    loadPlan(who.wd).then((cl) => {
      if (c || !cl || cl.at <= localAt) return;
      setRunState(cl.run);
      setMarkersRaw(cl.sections);
      plan.current = { run: cl.run, sections: cl.sections };
      try {
        localStorage.setItem(RUN_KEY(who.key), JSON.stringify(cl.run));
        localStorage.setItem(SECTIONS_KEY(who.key), JSON.stringify(cl.sections));
        localStorage.setItem(PLAN_AT_KEY(who.key), String(cl.at));
      } catch { /* private window */ }
    });
    return () => { c = true; };
  }, [who?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const setRun = (r) => { setRunState(r); try { if (who) localStorage.setItem(RUN_KEY(who.key), JSON.stringify(r)); } catch { /* private window */ } planSoon({ run: r }); };
  const [picking, setPicking] = useState(false);
  const runItems = useMemo(() => runOf(items, runIds), [items, runIds]);
  // Section markers (numbers only): the plays sections start at, in order.
  const [markersRaw, setMarkersRaw] = useState([]);
  useEffect(() => { if (who) setMarkersRaw(readSections(who.key)); }, [who?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const markers = useMemo(() => orderMarkers(runItems.map((x) => x.id), markersRaw), [runItems, markersRaw]);
  const setMarkers = (m, ids = null) => { const o = orderMarkers(ids || runItems.map((x) => x.id), m); setMarkersRaw(o); try { if (who) localStorage.setItem(SECTIONS_KEY(who.key), JSON.stringify(o)); } catch { /* private window */ } planSoon({ sections: o }); };
  const secOf = useMemo(() => sectionMap(runItems.map((x) => x.id), markers), [runItems, markers]);
  const shown = grp === "all" ? runItems : runItems.filter((x) => x.grp === grp);
  const idx = shown.length ? Math.min(at, shown.length - 1) : 0;
  const cur = shown[idx] || null;
  const brands = useSchools([...new Set(items.map((x) => x.opp).filter(Boolean))]);

  // The film file: a new game / clip / tape loads; another play in the same game just seeks.
  useEffect(() => {
    if (!cur) return undefined;
    let c = false;
    (cur.kind === "hs" ? lib.hsFile(cur.e) : lib.fileFor(cur.g, cur.p)).then((f) => { if (!c && f) setFile(f); });
    return () => { c = true; };
  }, [cur?.fileKey, lib.access]); // eslint-disable-line react-hooks/exhaustive-deps
  // A new play: a clean slate for the drawings.
  useEffect(() => { inkRef.current = { strokes: [], cur: null }; }, [cur?.id]);

  const go = (d) => { if (shown.length) setAt((x) => Math.max(0, Math.min(shown.length - 1, Math.min(x, shown.length - 1) + d))); };
  const restart = () => { const a = api.current; if (!a) return; a.seek(cur?.range ? cur.range.in : 0); a.play(); };
  // Hold 🐢: ½× forward, or backward; let go = paused, back at 1×.
  // Let go: back at the speed it was, and still playing if it was playing (user, 2026-11-30).
  const slowStop = useRef(null);
  const slowWas = useRef(null);
  const slowEnd = () => {
    const a = api.current;
    const was = slowWas.current;
    slowStop.current?.();
    slowStop.current = null;
    slowWas.current = null;
    if (!a || !was) return;
    a.setRate(was.rate);
    if (was.playing) a.play(); else a.pause();
  };
  const slowStart = (dir) => {
    const a = api.current;
    if (!a) return;
    slowStop.current?.();
    if (!slowWas.current) slowWas.current = { playing: !a.paused(), rate: a.rate() || 1 };
    if (dir > 0) { slowStop.current = null; a.setRate(0.5); a.play(); } else slowStop.current = a.rewind(0.5);
  };
  const [rate, setRateUi] = useState(1);
  const setRate = (r) => { api.current?.setRate(r); setRateUi(r); if (api.current?.paused()) api.current.play(); };

  // ── Record ──
  const sup = useMemo(() => recordSupport(), []);
  const [camStream, setCamStream] = useState(null);
  const camRef = useRef(null);
  camRef.current = camStream;
  const [devs, setDevs] = useState({ cams: [], mics: [] });
  const [camId, setCamId] = useState(prefs.camId || "");
  const [micId, setMicId] = useState(prefs.micId || "");
  // The takes go into Live Drop\{player} (no folder to pick — user, 2026-11-30).
  const drop = useLiveDrop(lib, who);
  const folder = drop.dir && drop.write ? drop.dir : null;
  const allowDrop = async () => { const d = await drop.open(true); setRecMsg(d ? "" : "Chrome didn't allow writing to Live Drop — click Allow Live Drop and pick “Allow on every visit”."); return d; };
  const [redo, setRedo] = useState(null); // a Live Editor clip to record again: its take replaces it
  const [editorOn, setEditorOn] = useState(false);
  const takeRef = useRef(null);
  const [rec, setRec] = useState(null); // { n, on, paused, t0, el, saving, files }
  const [recMsg, setRecMsg] = useState("");
  useEffect(() => { try { localStorage.setItem(PREF_KEY, JSON.stringify({ ...prefs, washed, marks, camId, micId })); } catch { /* private window */ } }, [camId, micId]); // eslint-disable-line react-hooks/exhaustive-deps
  const startCam = async (cid = camId, mid = micId) => {
    try {
      const st = await openCamera({ camId: cid, micId: mid });
      stopStream(camRef.current);
      setCamStream(st);
      setDevs(await listDevices());
      setRecMsg("");
    } catch (e) { setRecMsg(`Couldn't open the camera / mic: ${e.message}`); }
  };
  const logPlay = (x, i) => takeRef.current?.log("play", { n: i + 1, id: x.id, kind: x.kind, name: x.name, year: x.year, opp: x.opp, in: x.range?.in ?? null, out: x.range?.out ?? null });
  async function recStart() {
    if (takeRef.current) return;
    const dir = folder || (await allowDrop());
    if (!dir) return;
    const canvas = api.current?.canvas?.();
    if (!canvas) { setRecMsg("No film up yet."); return; }
    try {
      const filmTrack = canvas.captureStream(30).getVideoTracks()[0];
      const take = await startTake({
        dir, name: `${who?.name || "Player"} Game Review`, frameTrack: filmTrack, camStream, iso: !!camStream,
        meta: {
          player: who, plays: shown.map((x, i) => ({ n: i + 1, id: x.id, kind: x.kind, name: x.name, year: x.year, opp: x.opp, sec: secOf[x.id] || 0, in: x.range?.in ?? null, out: x.range?.out ?? null })),
          sections: markers,
          ...(redo ? { replace: redo.id, only: redo.playId } : {}),
        },
      });
      takeRef.current = take;
      if (cur) logPlay(cur, idx);
      take.firstPlay = cur?.id || null;
      setRec({ n: take.n, on: true, paused: false, t0: Date.now(), el: 0 });
      setRecMsg(camStream ? "" : "Recording the film only — no camera or mic, so no sound.");
    } catch (e) { setRecMsg(`Couldn't start recording: ${e.message}`); }
  }
  const recPause = () => { const t = takeRef.current; if (!t || t.paused) return; t.pause(); setRec((r) => ({ ...r, paused: true, el: t.elapsed() })); };
  const recResume = () => { const t = takeRef.current; if (!t || !t.paused) return; t.resume(); setRec((r) => ({ ...r, paused: false, t0: Date.now() - t.elapsed() })); };
  async function recStop() {
    const t = takeRef.current;
    if (!t) return;
    takeRef.current = null;
    setRec((r) => ({ ...r, on: false, paused: false, el: t.elapsed(), saving: true }));
    // Into the Live Editor now (a redo takes its clip's place); the files finish behind it.
    const done = t.stop();
    drop.addPending(t.final);
    setRedo(null);
    try {
      const { files, ms } = await done;
      console.info(`Game Review: take ${t.n} saved in ${(ms / 1000).toFixed(1)} s`);
      setRec((r) => ({ ...r, saving: false, files, stem: t.stem, firstPlay: t.firstPlay || null }));
      drop.saved(t.final);
    } catch (e) {
      setRecMsg(`Couldn't finish the take: ${e.message}`);
      setRec((r) => ({ ...r, saving: false }));
      drop.saved(t.final, false);
    }
  }
  // ↻ Redo take: the last take is thrown away and recorded again from the play it started on.
  const redoNext = useRef(false);
  async function redoTake() {
    if (!rec?.stem || takeRef.current || !drop.dir) return;
    if (!window.confirm(`Throw away take ${rec.n} and record it again?`)) return;
    const t = (drop.takes || []).find((x) => x.stem === rec.stem) || { stem: rec.stem, film: rec.files?.[0], face: rec.files?.find((f) => / facecam\./.test(f)) };
    await deleteTake(drop.dir, t).catch(() => {});
    await drop.refresh();
    setRec(null);
    const i = rec.firstPlay ? shown.findIndex((x) => x.id === rec.firstPlay) : -1;
    redoNext.current = true;
    if (i >= 0 && i !== idx) setAt(i); else { restart(); redoNext.current = false; recStart(); }
  }
  // (After the jump: the film's up on that play — restart it and record.)
  useEffect(() => {
    if (!redoNext.current || !file) return undefined;
    redoNext.current = false;
    const id = setTimeout(() => { restart(); recStart(); }, 500);
    return () => clearTimeout(id);
  }, [cur?.id, file]); // eslint-disable-line react-hooks/exhaustive-deps
  // From the Live Editor: record one play again — jump to it, then REC; the take replaces that clip.
  function rerecord(clip) {
    if (takeRef.current) return;
    let i = shown.findIndex((x) => x.id === clip.playId);
    if (i < 0) { i = runItems.findIndex((x) => x.id === clip.playId); if (i >= 0) setGrp("all"); }
    if (i < 0) { setRecMsg("That play isn't in the review's plays any more (✎ Pick & order)."); return; }
    setAt(i);
    setRedo(clip);
    window.focus();
    setRecMsg("");
  }
  // A new play while recording: noted in the log.
  useEffect(() => { if (cur) logPlay(cur, idx); }, [cur?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Leaving: the take finishes and saves; the camera lets go.
  useEffect(() => () => { takeRef.current?.stop().catch(() => {}); stopStream(camRef.current); }, []);
  const [, tick] = useState(0);
  useEffect(() => { if (!rec?.on || rec.paused) return undefined; const id = setInterval(() => tick((x) => x + 1), 500); return () => clearInterval(id); }, [rec?.on, rec?.paused]);
  const recMs = rec ? (rec.on && !rec.paused ? Date.now() - rec.t0 : rec.el) : 0;

  // ── Keys ──
  useEffect(() => {
    const onKey = (e) => {
      if (isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const a = api.current;
      const k = e.key;
      if (k === " ") { e.preventDefault(); a?.toggle(); }
      else if (k === "n" || k === "N") go(1);
      else if (k === "p" || k === "P") go(-1);
      else if (k === "ArrowRight") { e.preventDefault(); a?.nudge(1); }
      else if (k === "ArrowLeft") { e.preventDefault(); a?.nudge(-1); }
      else if (k === ".") a?.step(1);
      else if (k === ",") a?.step(-1);
      else if (k === "r" || k === "R") restart();
      else if (k === "w" || k === "W") setWashed((x) => !x);
      else if (k === "m" || k === "M") setMarks((x) => !x);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ── The iPad remote (/film/remote): its commands run here; what's up and the playback go back to it. ──
  const run = useRef(null);
  const ackQ = useRef(0); // the remote's last command run (its q), echoed in the playback report
  const reportNow = useRef(null);
  run.current = (c) => {
    const a = api.current;
    const x = c.args || {};
    if (Number(x.q) > ackQ.current) { ackQ.current = Number(x.q); clearTimeout(reportNow.t); reportNow.t = setTimeout(() => reportNow.current?.(), 60); }
    switch (c.type) {
      case "pickPlayer": if (x.person?.key) pick(x.person); break;
      case "toggle": a?.toggle(); break;
      case "play": a?.play(); break;
      case "pause": a?.pause(); break;
      case "next": go(1); break;
      case "prev": go(-1); break;
      case "jump": {
        const i = shown.findIndex((p) => p.id === x.id);
        if (i >= 0) setAt(i);
        else { const j = runItems.findIndex((p) => p.id === x.id); if (j >= 0) { setGrp("all"); setAt(j); } }
        break;
      }
      case "restart": restart(); break;
      case "skip": a?.nudge(Number(x.s) || 0); break;
      case "step": a?.pause(); a?.step(Number(x.d) < 0 ? -1 : 1); break;
      case "seek": {
        const R = cur?.range;
        const t0 = Math.max(0, Number(x.t) || 0);
        a?.seek(R ? Math.min(R.out - 0.08, Math.max(R.in, t0)) : t0);
        break;
      }
      case "rate": setRate(Number(x.r) || 1); break;
      case "washed": setWashed(!!x.on); break;
      case "marks": setMarks(!!x.on); break;
      case "fast": motion.start(Number(x.dir) < 0 ? -1 : 1); break;
      case "fastEnd": motion.end(); break;
      case "slow": slowStart(Number(x.dir) < 0 ? -1 : 1); break;
      case "slowEnd": slowEnd(); break;
      case "draw": drawOn(x.on ? String(x.sid || "") : ""); break;
      case "rec": { const v = String(x.v || ""); if (v === "start") recStart(); else if (v === "pause") recPause(); else if (v === "resume") recResume(); else if (v === "stop") recStop(); break; }
      default: break;
    }
  };
  const [remoteSt, setRemoteSt] = useState({ ok: false, error: "", last: null });
  useEffect(() => watchCmds((c) => run.current?.(c), setRemoteSt), []);
  // Leaving: the remote goes back to its usual screen.
  useEffect(() => () => { Promise.resolve(putState({ mode: null, review: false })).catch(() => {}); }, []);
  // ✏️ Draw: the film streams to the iPad and its strokes come back onto the film (and into the recording).
  const drawStop = useRef(null);
  const [drawSt, setDrawSt] = useState("");
  function drawOn(sid) {
    drawStop.current?.();
    drawStop.current = null;
    inkRef.current = { strokes: [], cur: null };
    if (!sid) { setDrawSt(""); return; }
    setDrawSt("connecting");
    drawStop.current = hostDraw(sid, {
      getCanvas: () => api.current?.canvas?.() || null,
      onStatus: setDrawSt,
      onMsg: (m) => {
        if (m.t === "all") inkRef.current = { strokes: Array.isArray(m.strokes) ? m.strokes : [], cur: null };
        else if (m.t === "cur") inkRef.current = { ...inkRef.current, cur: m.s || null };
        else if (m.t === "cmd" && m.type !== "draw") run.current?.({ type: m.type, args: m.args || {} });
      },
    });
  }
  useEffect(() => () => drawStop.current?.(), []);
  // What's up, for the remote (its player view).
  const stateKey = JSON.stringify({
    mode: who ? "player" : null,
    // The remote's Game Review screen (user, 2026-11-30): the film to draw on, the plays in this order — nothing else.
    review: true,
    who: who ? { key: who.key, name: who.name || "", pos: who.pos || "", team: who.team || "", wd: who.wd || null, cfbd: who.cfbd || null } : null,
    game: null, cut: null, loading: !!who && plays === null,
    list: runItems.slice(0, 400).map((x) => ({ id: x.id, m: markers.includes(x.id) ? markers.indexOf(x.id) + 1 : 0, g: x.kind === "hs" ? `HS · ${x.name}` : x.name || "", o: x.opp || "", y: x.year || "", l: x.label || "", w: x.wash.length > 0, t: Math.round(x.range?.in || 0) })),
    curId: cur?.id || null, idx: Math.max(0, runItems.findIndex((x) => x.id === cur?.id)), count: runItems.length,
    washed, marks, layout: "youtube", labelF: "all", side: "stats", center: "film", cam: true,
    display: "film", dGame: null, dWeek: null, canBg: false, shots: 0, shot: 0, feat: null, featOptions: [], ticks: [],
    rec: { can: sup.ok, armed: !!folder || !!drop.dir, on: !!rec?.on, paused: !!rec?.paused, t0: rec?.t0 || 0, el: rec?.el || 0, n: rec?.n || 0, cam: !!camStream },
  });
  const sent = useRef("");
  useEffect(() => {
    if (stateKey === sent.current) return undefined;
    const id = setTimeout(() => { sent.current = stateKey; putState(JSON.parse(stateKey)); }, 150);
    return () => clearTimeout(id);
  }, [stateKey]);
  const playRef = useRef({});
  playRef.current = { curId: cur?.id || null, range: cur?.range || null };
  useEffect(() => {
    let last = null;
    const report = () => {
      const a = api.current;
      const now = Date.now();
      const p = a ? { playing: !a.paused(), t: Math.round((a.time() || 0) * 10) / 10, rate: a.rate() || 1, dur: Math.round((a.duration() || 0) * 10) / 10 } : { playing: false, t: 0, rate: 1, dur: 0 };
      const { curId, range: r } = playRef.current;
      const predicted = last ? last.t + (last.playing ? ((now - last.ms) / 1000) * last.rate : 0) : null;
      const q = ackQ.current;
      const changed = !last || last.q !== q || last.playing !== p.playing || last.rate !== p.rate || Math.abs(last.dur - p.dur) > 0.5 || last.curId !== curId || Math.abs(predicted - p.t) > 0.75 || now - last.ms > 5000;
      if (!changed) return;
      last = { ...p, curId, q, ms: now };
      putPlay({ ...p, curId, q, rin: r?.in ?? null, rout: r?.out ?? null, ms: now });
    };
    reportNow.current = report;
    const id = setInterval(report, 400);
    return () => { clearInterval(id); clearTimeout(reportNow.t); reportNow.current = null; };
  }, []);

  // ── The finder ──
  const ql = q.trim().toLowerCase();
  const found = ql.length < 2 ? [] : people.filter((p) => `${p.name} ${p.team} ${p.pos}`.toLowerCase().includes(ql)).slice(0, 10);
  const Logo = ({ name, size = 40 }) => {
    const b = brands[name];
    const src = b?.LogoDark || b?.Logo1 || "";
    return src ? <img src={src} alt={name} title={name} style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} />
      : <span title={name} style={{ width: size, height: size, borderRadius: "50%", background: "#26324a", display: "inline-grid", placeItems: "center", fontSize: size * 0.3, fontWeight: 900, color: "#9fb0c8", flexShrink: 0 }}>{String(name || "?").slice(0, 3).toUpperCase()}</span>;
  };
  const HsBadge = ({ size = 40 }) => <span style={{ width: size, height: size, borderRadius: 10, background: "#3a2a0c", border: `2px solid ${GOLD}`, color: GOLD, display: "inline-grid", placeItems: "center", fontSize: size * 0.34, fontWeight: 900, flexShrink: 0 }}>HS</span>;

  return (
    <div style={{ display: "grid", gap: 12, background: BG, color: "#e8edf5", padding: 14, borderRadius: 14, colorScheme: "dark", fontFamily: "Arial, sans-serif" }}>
      {/* Top: the player, the library, the remote */}
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        {onClose && <button type="button" style={chip(false)} onClick={onClose} disabled={!!rec?.on} title="Back to the Game Review package">← Package</button>}
        <span style={{ fontSize: 18, fontWeight: 900 }}>🎬 Game Review</span>
        {who && <span style={{ fontSize: 18, fontWeight: 900, color: GOLD }}>{who.name}</span>}
        {who && <span style={{ fontSize: 13, fontWeight: 800, color: MUTED }}>{[who.pos, who.team].filter(Boolean).join(" · ")} · {plays === null ? "loading…" : `${items.length} clip${items.length === 1 ? "" : "s"}`}</span>}
        <div style={{ position: "relative", marginLeft: "auto" }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pick a player…" style={{ ...field, width: 260 }} />
          {found.length > 0 && (
            <div style={{ position: "absolute", right: 0, top: "calc(100% + 4px)", zIndex: 5, width: 320, display: "grid", gap: 3, background: CARD, border: `1px solid ${LINE}`, borderRadius: 10, padding: 6, boxShadow: "0 10px 30px rgba(0,0,0,0.5)" }}>
              {found.map((p) => (
                <button key={p.key} type="button" onClick={() => pick(p)} style={{ textAlign: "left", border: "none", background: "#0f1726", color: "#e8edf5", borderRadius: 8, padding: "6px 9px", cursor: "pointer", fontSize: 14, fontWeight: 900 }}>
                  {p.name} <span style={{ fontSize: 12, color: MUTED, fontWeight: 700 }}>{[p.pos, p.team].filter(Boolean).join(" · ")}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <button type="button" style={{ ...chip(editorOn, GOLD), fontSize: 13, padding: "6px 14px" }} onClick={() => setEditorOn((x) => !x)} disabled={!who}
          title="The Live Editor: both cameras, the sound and a timeline — the order, trims, re-records. Opens in its own window.">✂ Live Editor{drop.edit?.clips?.length ? ` · ${drop.edit.clips.length}` : ""}</button>
        <span title="Open we-draft.com/film/remote on the iPad (keep the Film Manager's Viewer closed)" style={{ fontSize: 11, fontWeight: 800, color: remoteSt.error ? "#ff9b8f" : remoteSt.ok ? "#4ade80" : MUTED }}>
          📱 {remoteSt.error ? "Remote error" : remoteSt.ok ? "iPad ready" : "iPad connecting…"}{drawSt ? ` · ✏️ ${drawSt}` : ""}
        </span>
      </div>
      {lib.msg && <div style={{ fontSize: 12, fontWeight: 700, color: "#f6c66b" }}>{lib.msg}</div>}
      {editorOn && who && (
        <LiveEditor drop={drop} who={who} recording={!!rec?.on} onRerecord={rerecord}
          onClose={(why) => { setEditorOn(false); if (why === "blocked") setRecMsg("The pop-up was blocked — allow pop-ups for this site, then ✂ Live Editor again."); }} />
      )}

      {/* ✎ Pick & order (user, 2026-11-30): the plays move to a column on the
          LEFT, beside the film, so picking and ordering is easy to manage. */}
      <div style={picking ? { display: "grid", gridTemplateColumns: "minmax(360px, 500px) minmax(0, 1fr)", gap: 12, alignItems: "start" } : { display: "grid", gap: 12 }}>
      <div style={{ display: "grid", gap: 12, minWidth: 0, order: 2 }}>
      {/* The film — nothing else on it. */}
      <FilmPlayer file={file} gate={lib.gate} apiRef={api} inkRef={inkRef} autoPlay hiRes hud={false}
        fitHeight="calc(100vh - 330px)" range={cur?.range || null}
        mode={washed && cur?.wash.length ? "wash" : "original"} editWash={false} washKeys={cur?.wash || []}
        spots={marks && cur?.mark ? [{ ...cur.mark, color: GOLD }] : []}
        onTime={(x) => timeSub.current?.(x)} />

      {/* Moving around in it */}
      <div style={card}>
        <Scrubber api={api} timeSub={timeSub} range={cur?.range || null} />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 0.8fr 0.8fr 0.6fr 0.6fr 1.3fr 0.6fr 0.6fr 0.8fr 0.8fr 1fr", gap: 8 }}>
          <button type="button" style={{ ...big(), fontSize: 15 }} onClick={() => go(-1)} disabled={idx === 0} title="Last play (P)">⏮ Last</button>
          <HoldBtn title="Hold: fast backward" onStart={() => motion.start(-1)} onEnd={motion.end} style={big()}>◀◀</HoldBtn>
          <HoldBtn title="Hold: slow motion backward" onStart={() => slowStart(-1)} onEnd={slowEnd} style={big()}>🐢◀</HoldBtn>
          <button type="button" style={big()} onClick={() => api.current?.step(-1)} title="Back a frame ( , )">‹</button>
          <button type="button" style={big()} onClick={() => api.current?.nudge(-1)} title="Back 1 s (←)">-1s</button>
          <button type="button" style={{ ...big(true, GOLD), color: "#00264d", fontSize: 22 }} onClick={() => api.current?.toggle()} title="Space">▶ / ❚❚</button>
          <button type="button" style={big()} onClick={() => api.current?.nudge(1)} title="Ahead 1 s (→)">+1s</button>
          <button type="button" style={big()} onClick={() => api.current?.step(1)} title="Ahead a frame ( . )">›</button>
          <HoldBtn title="Hold: slow motion" onStart={() => slowStart(1)} onEnd={slowEnd} style={big()}>🐢▶</HoldBtn>
          <HoldBtn title="Hold: fast forward" onStart={() => motion.start(1)} onEnd={motion.end} style={big()}>▶▶</HoldBtn>
          <button type="button" style={{ ...big(), fontSize: 15 }} onClick={() => go(1)} disabled={idx >= shown.length - 1} title="Next play (N)">Next ⏭</button>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <span style={head}>Speed</span>
          {[0.25, 0.5, 1, 2].map((r) => <button key={r} type="button" style={chip(Math.abs(rate - r) < 0.01, GOLD)} onClick={() => setRate(r)}>{r === 0.25 ? "¼×" : r === 0.5 ? "½×" : `${r}×`}</button>)}
          <button type="button" style={chip(false)} onClick={restart} title="R">↺ Restart</button>
          <span style={{ ...head, marginLeft: 10 }}>Film</span>
          <button type="button" style={chip(washed)} onClick={() => setWashed((x) => !x)} title="W">{washed ? "Washed" : "Original"}</button>
          <button type="button" style={chip(marks)} onClick={() => setMarks((x) => !x)} title="M">Marks {marks ? "on" : "off"}</button>
          <span style={{ flex: 1 }} />
          <span style={{ fontSize: 11, fontWeight: 700, color: MUTED }}>Space · N/P plays · ←/→ 1s · , . frame · R · W · M · F film full screen</span>
        </div>
      </div>
      </div>

      {/* His plays: the number, the opponent's logo, the year */}
      <div style={{ ...card, order: picking ? 1 : 3, ...(picking ? { position: "sticky", top: 8 } : null) }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <span style={head}>Plays</span>
          <button type="button" style={{ ...chip(picking, "#15803d"), fontSize: 13 }} onClick={() => setPicking((x) => !x)} disabled={!items.length}
            title="Which plays the review shows, and in what order">{picking ? "✓ Done" : "✎ Pick & order"}</button>
          {Array.isArray(runIds) && <span style={{ fontSize: 12, fontWeight: 800, color: "#4ade80" }}>{runItems.length} of {items.length} in the review</span>}
          <span style={{ width: 8 }} />
          <button type="button" style={chip(grp === "all", GOLD)} onClick={() => { setGrp("all"); setAt(0); }}>All {runItems.length}</button>
          {groups.map((g) => (
            <button key={g.key} type="button" title={g.name} style={{ ...chip(grp === g.key, GOLD), display: "inline-flex", gap: 6, alignItems: "center" }} onClick={() => { setGrp(g.key); setAt(0); }}>
              {g.hs ? <HsBadge size={18} /> : <Logo name={g.opp} size={18} />}{g.hs ? "HS" : g.opp || g.name} {yy(g.year)} <span style={{ opacity: 0.7 }}>{g.n}</span>
            </button>
          ))}
        </div>
        {picking && who && plays !== null ? (
          <RunPicker stacked items={items} run={runIds} setRun={setRun} markers={markers} setMarkers={setMarkers} grp={grp} Logo={Logo} HsBadge={HsBadge} curId={cur?.id}
            onJump={(id) => { const i = shown.findIndex((x) => x.id === id); if (i >= 0) setAt(i); }} />
        ) : !who ? <div style={{ color: MUTED, fontWeight: 800 }}>Pick a player.</div>
          : plays === null ? <div style={{ color: MUTED, fontWeight: 800 }}>Loading his plays…</div>
            : !shown.length ? <div style={{ color: MUTED, fontWeight: 800 }}>{items.length ? "No plays in the review here — ✎ Pick & order to add some." : "No film for him yet — cut his plays in the Film Manager, or tie HS film to him (Film Manager → HS Film)."}</div>
              : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8, maxHeight: 300, overflowY: "auto" }}>
                  {shown.map((x, i) => {
                    const on = i === idx;
                    return (
                      <button key={x.id} type="button" onClick={() => setAt(i)} title={x.kind === "hs" ? x.name : [x.name, x.label, ...(x.traits || [])].filter(Boolean).join(" · ")}
                        style={{ position: "relative", minHeight: 60, borderRadius: 12, border: `2px solid ${on ? GOLD : LINE}`, background: on ? "#2a2410" : "#0f1726", color: "#e8edf5", padding: "6px 10px", cursor: "pointer", display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", alignContent: "center", minWidth: 0 }}>
                        <span style={{ fontSize: 14, fontWeight: 900, color: MUTED, width: 22, flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{i + 1}</span>
                        {x.kind === "hs" ? <HsBadge size={38} /> : <Logo name={x.opp} size={38} />}
                        <span style={{ fontSize: 20, fontWeight: 900, color: on ? GOLD : "#e8edf5", marginLeft: "auto" }}>{yy(x.year)}</span>
                        {x.label && <span style={{ position: "absolute", top: 5, right: 6, width: 8, height: 8, borderRadius: 4, background: LABEL_COLORS[x.label] || "#56637a" }} />}
                        {x.wash.length > 0 && <span style={{ position: "absolute", bottom: 3, right: 6, fontSize: 9, fontWeight: 900, color: "#6fb1ff" }}>W</span>}
                        {x.traits?.length > 0 && <span style={{ flexBasis: "100%", textAlign: "left" }}><TraitPills traits={x.traits} max={2} size={10} /></span>}
                      </button>
                    );
                  })}
                </div>
              )}
      </div>
      </div>

      {/* Record: the film + the face (+ the mic on both) */}
      <div style={{ ...card, borderColor: rec?.on ? RED : LINE }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          {camStream ? <CamPreview stream={camStream} /> : null}
          <div style={{ display: "grid", gap: 8, flex: 1, minWidth: 280 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <span style={{ ...head, color: rec?.on ? "#ff8a80" : "#9fb0c8" }}>Record</span>
              {!sup.ok ? <span style={{ fontSize: 12, fontWeight: 800, color: "#ff9b8f" }}>This browser can&apos;t record — use Chrome on the PC.</span> : (
                <>
                  {camStream
                    ? <button type="button" style={chip(true, "#15803d")} onClick={() => { stopStream(camStream); setCamStream(null); }} disabled={!!rec?.on}>📷 Camera + mic on</button>
                    : <button type="button" style={chip(false)} onClick={() => startCam()}>📷 Camera + mic</button>}
                  {camStream && devs.cams.length > 1 && (
                    <select value={camId} onChange={(e) => { setCamId(e.target.value); startCam(e.target.value, micId); }} disabled={!!rec?.on} style={{ ...field, padding: "3px 6px", fontSize: 12, maxWidth: 200 }}>
                      <option value="">Default camera</option>
                      {devs.cams.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || "Camera"}</option>)}
                    </select>
                  )}
                  {camStream && devs.mics.length > 1 && (
                    <select value={micId} onChange={(e) => { setMicId(e.target.value); startCam(camId, e.target.value); }} disabled={!!rec?.on} style={{ ...field, padding: "3px 6px", fontSize: 12, maxWidth: 200 }}>
                      <option value="">Default mic</option>
                      {devs.mics.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || "Mic"}</option>)}
                    </select>
                  )}
                  {folder
                    ? <span title={`C:\\KC Holdings\\KC Entertainment\\Live Drop\\${drop.dir?.name || ""}`} style={{ ...chip(true, "#15803d"), cursor: "default" }}>📁 Live Drop \ {drop.dir?.name}</span>
                    : <button type="button" style={chip(false, GOLD)} onClick={allowDrop} disabled={!!rec?.on || lib.access !== "granted"}
                      title="The takes save straight into C:\KC Holdings\KC Entertainment\Live Drop — Chrome asks once to let the site write there">📁 Allow Live Drop</button>}
                </>
              )}
            </div>
            <div style={{ fontSize: 12, fontWeight: 700, color: MUTED }}>
              {rec?.saving ? `Saving take ${rec.n} — it's already in the Live Editor; it plays there once saved.`
                : rec?.files ? `Saved take ${rec.n} to Live Drop — it's in the Live Editor.`
                  : "Records the film (1080p) and your face cam as two files, your mic on both so they line up, plus a log of which play came up when — straight into Live Drop. REC here or on the iPad."}
              {recMsg && <span style={{ color: "#ff9b8f" }}> {recMsg}</span>}
            </div>
          </div>
          {sup.ok && (
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {rec?.on && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 20, fontWeight: 900, color: rec.paused ? "#f6c66b" : "#ff6b5b", fontVariantNumeric: "tabular-nums" }}>
                  <span style={{ width: 12, height: 12, borderRadius: 6, background: rec.paused ? "#f6c66b" : "#ff3b30" }} />{rec.paused ? "PAUSED" : "REC"} {longClock(recMs)}
                </span>
              )}
              {redo && !rec?.on && (
                <span style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 13, fontWeight: 900, color: "#f6c66b" }}>
                  ↻ Redo play {shown.findIndex((x) => x.id === redo.playId) + 1}
                  <button type="button" style={chip(false)} onClick={() => setRedo(null)}>✕</button>
                </span>
              )}
              {!rec?.on && rec?.stem && !rec.saving && !redo && (
                <button type="button" style={{ ...big(), fontSize: 14 }} onClick={redoTake} disabled={!file} title={`Throw take ${rec.n} away and record it again from the play it started on`}>↻ Redo take {rec.n}</button>
              )}
              {!rec?.on
                ? <button type="button" style={{ ...big(true, RED), minWidth: 140 }} onClick={recStart} disabled={lib.access !== "granted" || !file || rec?.saving}
                  title={folder ? "Record" : "Record — Chrome asks once to let the site write to Live Drop"}>● REC{redo ? " redo" : ""}</button>
                : <>
                  <button type="button" style={big()} onClick={rec.paused ? recResume : recPause}>{rec.paused ? "▶ Resume" : "❚❚ Pause"}</button>
                  <button type="button" style={big(true, RED)} onClick={recStop}>■ Stop</button>
                </>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
