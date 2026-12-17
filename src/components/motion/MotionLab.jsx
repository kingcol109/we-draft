// src/components/motion/MotionLab.jsx
//
// Admin → Motion Lab (user, 2026-12-15): watch and tag the player movement the local film -> motion
// pipeline (C:\Tools\video-ai\pose\capture) pulls out of All-22 film. LOCAL ONLY: the data, the film
// and the tags stay on this PC; everything comes through scripts/motion-lab/api.cjs, which only runs
// under `npm start` (src/setupProxy.js). On the live site this tab just says so.
//
//   Play by play  a game's film one play at a time: click players to clip, IDs made on the spot; untracked plays
//            get tracked in the background (PlayByPlay.jsx, track_queue.py)
//   Viewer   a plain mannequin per player (own art, built from the 17 tracked joints) on a 3D field;
//            orbit / zoom / follow, play at any speed, the film frame beside it with the player boxed.
//   Tagging  click a player, pick a position, then an action; In / Out set the stretch of the play.
//            Actions you type are saved into that position's list and come back next time.
//   Library  every tag, filtered by position / action; click one to replay it.
//   Animation tester  drive one player through a drill (RB read & explode, QB dropback, DB backpedal & break …),
//            replay it slow from any angle, save the take with notes (AnimTester.jsx, src/sim/anim/takes.js)
//   Animations what the 3D sim animates with, position by position (PositionEditor.jsx + sim/anim/simAnims.js): stances, the mocap
//            body, code-built layers; film tags listed under each as reference only (id + timestamp)
//   Process  run the film -> motion pipeline on a whole game from here (only recommended, high-quality films),
//            with a progress bar and time left. One film at a time — it uses the whole GPU.
//   Names    a player can be named from his team's CFBD roster; the name sticks to him in the film (anchored
//            like tags), and tags made on him carry it.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { drawScene, frameIndex, jumpFrames, speeds, teamColors, topSpeed, YD_S_TO_MPH } from "../../utils/motion/scene";

const PositionEditor = lazy(() => import("./PositionEditor"));
const AnimTester = lazy(() => import("./AnimTester"));
const PlayByPlay = lazy(() => import("./PlayByPlay"));

export const UI_BLUE = "#0055a5";
export const UI_GOLD = "#f6a21d";
export const btn = (primary) => ({ border: `1px solid ${primary ? UI_BLUE : "#334058"}`, background: primary ? UI_BLUE : "#1b2538", color: primary ? "#fff" : "#e8edf5", borderRadius: 8, padding: "6px 12px", fontSize: 13, fontWeight: 700, cursor: "pointer" });
export const mini = { ...btn(false), padding: "2px 8px", fontSize: 11 };
export const field = { minWidth: 0, border: "1px solid #334058", borderRadius: 8, padding: "6px 9px", fontSize: 13, boxSizing: "border-box", background: "#0f1726", color: "#e8edf5", colorScheme: "dark" };
export const head = { fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#9fb0c8" };
export const panel = { display: "grid", gap: 8, padding: 12, border: "1px solid #263247", borderRadius: 10, background: "#141c2b", minWidth: 0 };
export const chip = (on, color = UI_BLUE) => ({ border: `1px solid ${on ? color : "#334058"}`, background: on ? color : "#1b2538", color: on ? "#fff" : "#e8edf5", borderRadius: 999, padding: "3px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer" });
const RATES = [0.1, 0.25, 0.5, 1];
const VIEWS = {
  sideline: { yaw: -90, pitch: 26, dist: 48 },
  endzone: { yaw: 180, pitch: 16, dist: 34 },
  top: { yaw: -90, pitch: 84, dist: 75 },
  close: { yaw: -120, pitch: 12, dist: 11 },
};
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const api = async (url, opts) => {
  const r = await fetch(url, opts);
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error((j && j.error) || `HTTP ${r.status}`);
  return j;
};
const playLabel = (p) => {
  const c = p.cfbd;
  const what = c ? `${c.kind || ""}${c.down ? ` · ${c.down}&${c.distance}` : ""}` : (p.ball || "");
  return `Play ${p.play}${what ? ` · ${what}` : ""}${p.tags ? ` · 🏷 ${p.tags}` : ""}`;
};
const gameLabel = (g, plays) => { const p = plays.find((q) => q.game === g); return p ? `${p.offense || "?"} O vs ${p.defense || "?"} (${g})` : g; };

export default function MotionLab() {
  const [tab, setTab] = useState("pbp");
  const [pbpAt, setPbpAt] = useState(null);             // { game, play } to open in Play by play
  const [plays, setPlays] = useState(null);
  const [listErr, setListErr] = useState(null);
  const [game, setGame] = useState("");
  const [playNo, setPlayNo] = useState(null);
  const [doc, setDoc] = useState(null);
  const [docErr, setDocErr] = useState(null);
  const [store, setStore] = useState(null);            // { vocab, positions, tags }
  const [saveNote, setSaveNote] = useState("");
  const [pending, setPending] = useState(null);         // { game, play, pid, f0 } from the library
  // Fullscreen (user, 2026-12-15: "easier to tag"): the whole lab goes full screen; the field grows to the
  // screen's height and the right column scrolls on its own. Esc leaves (browser default).
  const rootRef = useRef(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === rootRef.current);
    document.addEventListener("fullscreenchange", on); return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (rootRef.current && rootRef.current.requestFullscreen) rootRef.current.requestFullscreen().catch((e) => setSaveNote(`Fullscreen blocked: ${e.message}`));
  };

  // ---------------------------------------------------------------- data
  const loadList = useCallback(() => {
    api("/api/motion/plays").then((j) => { setPlays(j.plays || []); setListErr(j.error || null); }).catch((e) => setListErr(e.message));
  }, []);
  useEffect(() => {
    loadList();
    api("/api/motion/tags").then((t) => setStore({ people: [], swaps: [], ...t })).catch(() => setStore({ vocab: {}, positions: [], tags: [], people: [] }));
  }, [loadList]);
  const games = useMemo(() => Array.from(new Set((plays || []).map((p) => p.game))), [plays]);
  useEffect(() => { if (!game && games.length) setGame(games[games.length - 1]); }, [games, game]);
  const gamePlays = useMemo(() => (plays || []).filter((p) => p.game === game), [plays, game]);
  useEffect(() => { if (gamePlays.length && !gamePlays.some((p) => p.play === playNo)) setPlayNo(gamePlays[0].play); }, [gamePlays, playNo]);
  useEffect(() => {
    if (!game || playNo == null) return;
    let live = true; setDoc(null); setDocErr(null);
    api(`/api/motion/play?game=${encodeURIComponent(game)}&play=${playNo}`).then((d) => { if (live) setDoc(d); }).catch((e) => live && setDocErr(e.message));
    return () => { live = false; };
  }, [game, playNo]);

  const saveStore = useCallback((next) => {
    setStore(next); setSaveNote("saving…");
    api("/api/motion/tags", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vocab: next.vocab, tags: next.tags, people: next.people || [], swaps: next.swaps || [] }) })
      .then((j) => { setSaveNote(`saved ${new Date(j.saved).toLocaleTimeString()}`); loadList(); })
      .catch((e) => setSaveNote(`NOT saved: ${e.message}`));
  }, [loadList]);

  const openTag = (t) => {
    if (t.pid == null) { setPbpAt({ game: t.game, play: t.play }); setTab("pbp"); return; }   // a clip still waiting for its play to be tracked
    setGame(t.game); setPlayNo(t.play); setPending({ game: t.game, play: t.play, pid: t.pid, f0: t.f0 }); setTab("viewer"); };

  if (listErr && !plays) {
    return (
      <div style={{ ...panel, color: "#e8edf5" }}>
        <div style={head}>Motion Lab</div>
        <div>Motion Lab only works on the admin PC with the site running locally (<code>npm start</code>) — the movement data and film never leave that computer.</div>
        <div style={{ color: "#9fb0c8", fontSize: 12 }}>({listErr})</div>
      </div>
    );
  }
  return (
    <div ref={rootRef} style={{ display: "grid", gap: 12, color: "#e8edf5", alignContent: "start", ...(full ? { background: "#0b1220", padding: 12, overflowY: "auto", boxSizing: "border-box" } : {}) }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ fontWeight: 900, fontSize: 18 }}>🦴 Motion Lab</span>
        <button style={chip(tab === "pbp")} onClick={() => setTab("pbp")}>▶ Play by play</button>
        <button style={chip(tab === "viewer")} onClick={() => setTab("viewer")}>Viewer + tagging</button>
        <button style={chip(tab === "library")} onClick={() => setTab("library")}>Tag library{store ? ` (${store.tags.length})` : ""}</button>
        <button style={chip(tab === "positions")} onClick={() => setTab("positions")}>Animations (library)</button>
        <button style={chip(tab === "tester")} onClick={() => setTab("tester")}>🎮 Animation tester</button>
        <button style={chip(tab === "process")} onClick={() => setTab("process")}>⚙ Process film</button>
        <span style={{ color: "#9fb0c8", fontSize: 12, marginLeft: "auto" }}>{saveNote || "Local only · nothing leaves this PC"}</span>
        <button style={chip(full)} title="Full screen (Esc leaves)" onClick={toggleFull}>{full ? "✕ Exit full screen" : "⛶ Full screen"}</button>
      </div>
      {tab === "pbp" ? (
        <Suspense fallback={<div style={{ color: "#9fb0c8" }}>Loading…</div>}><PlayByPlay store={store} saveStore={saveStore} openAt={pbpAt} clearOpenAt={() => setPbpAt(null)} /></Suspense>
      ) : tab === "process" ? (
        <ProcessFilm onPlaysChanged={loadList} />
      ) : tab === "tester" ? (
        <Suspense fallback={<div style={{ color: "#9fb0c8" }}>Loading…</div>}><AnimTester /></Suspense>
      ) : tab === "positions" ? (
        <Suspense fallback={<div style={{ color: "#9fb0c8" }}>Loading…</div>}><PositionEditor onOpenTag={(c) => openTag({ game: c.game, play: c.play, pid: c.pid, f0: c.f0 })} /></Suspense>
      ) : tab === "library" ? (
        <Library store={store} plays={plays || []} onOpen={openTag} onDelete={(id) => saveStore({ ...store, tags: store.tags.filter((t) => t.id !== id) })} />
      ) : (
        <>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <select style={{ ...field, maxWidth: 420 }} value={game} onChange={(e) => setGame(e.target.value)}>
              {games.map((g) => <option key={g} value={g}>{gameLabel(g, plays || [])}</option>)}
            </select>
            <button style={mini} onClick={() => { const i = gamePlays.findIndex((p) => p.play === playNo); if (i > 0) setPlayNo(gamePlays[i - 1].play); }}>◀</button>
            <select style={{ ...field, maxWidth: 360 }} value={playNo ?? ""} onChange={(e) => setPlayNo(Number(e.target.value))}>
              {gamePlays.map((p) => <option key={p.play} value={p.play}>{playLabel(p)}</option>)}
            </select>
            <button style={mini} onClick={() => { const i = gamePlays.findIndex((p) => p.play === playNo); if (i >= 0 && i < gamePlays.length - 1) setPlayNo(gamePlays[i + 1].play); }}>▶</button>
            {plays && !plays.length && <span style={{ color: "#9fb0c8" }}>No play files yet.</span>}
          </div>
          {docErr && <div style={{ color: "#ff8a8a" }}>{docErr}</div>}
          {!doc && !docErr && playNo != null && <div style={{ color: "#9fb0c8" }}>Loading play…</div>}
          {doc && store && (
            <Viewer key={`${doc.game}/${doc.play}`} doc={doc} store={store} saveStore={saveStore} full={full}
              pending={pending && pending.game === doc.game && pending.play === doc.play ? pending : null} clearPending={() => setPending(null)} />
          )}
        </>
      )}
    </div>
  );
}

// ==================================================================== tag anchoring + grades
// A tag names a player by the tracker's id, and reprocessing a play can renumber players. So each tag also
// keeps where that player was IN THE FILM (his box in the wide / end-zone view at a few frames across the
// tag). The film never changes, so after a reprocess the tag re-attaches to whoever now sits in those boxes;
// if nobody clearly does, it's flagged for the admin to check — never guessed.
export const GRADES = [
  { key: "Great", color: "#1f9d55" }, { key: "Good", color: "#5cb85c" }, { key: "Neutral", color: "#6b7a90" },
  { key: "Bad", color: "#d9822b" }, { key: "Awful", color: "#c0392b" },
];
export const gradeColor = (g) => (GRADES.find((x) => x.key === g) || {}).color || "#6b7a90";
const GradeBadge = ({ g }) => (g ? <span style={{ background: gradeColor(g), color: "#fff", borderRadius: 999, padding: "0 7px", fontSize: 11, fontWeight: 800, marginLeft: 4 }}>{g}</span> : null);
export function anchorsFor(p, f0, f1, n = 6) {
  if (!p || !p.frames) return [];
  const out = [];
  for (let k = 0; k < n; k++) {
    const f = Math.round(f0 + ((f1 - f0) * k) / (n - 1));
    const i = frameIndex(p.frames, f);
    if (i < 0) continue;
    const w = (p.boxWide && p.boxWide[i]) || null, e = (p.boxEz && p.boxEz[i]) || null;
    if (w || e) out.push({ f, w, e });
  }
  return out;
}
const iou = (a, b) => {
  if (!a || !b) return null;
  const ix = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])), iy = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const I = ix * iy, U = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - I;
  return U > 0 ? I / U : 0;
};
function anchorScore(p, anchors) {
  let sum = 0, n = 0;
  for (const A of anchors) {
    const i = frameIndex(p.frames, A.f);
    if (i < 0) continue;
    for (const [mine, saved] of [[p.boxWide && p.boxWide[i], A.w], [p.boxEz && p.boxEz[i], A.e]]) {
      const v = iou(mine, saved);
      if (v != null) { sum += v; n++; }
    }
  }
  return n ? sum / n : 0;
}
const parseMade = (m) => (m ? new Date(String(m).replace(" ", "T")).getTime() : null);
// Re-check every tag on this play against the film. Returns the changed tags (or null).
function relinkTags(tags, doc, players) {
  const made = parseMade(doc.made);
  const changed = [];
  for (const t of tags) {
    if (t.game !== doc.game || t.play !== doc.play || t.pid == null) continue;   // Play by play clips still waiting to be linked
    const cur = players.find((p) => p.id === t.pid);
    if (!t.anchors || !t.anchors.length) {
      // Older tag with no film anchor: safe to anchor it now only if the play file predates the tag (its
      // player ids are the ones the tag was made with).
      const fresh = made == null || (t.made && new Date(t.made).getTime() >= made);
      if (fresh && cur) { const anchors = anchorsFor(cur, t.f0, t.f1); if (anchors.length) changed.push({ ...t, anchors, check: null }); }
      else if (!t.check) changed.push({ ...t, check: "This play was reprocessed after the tag was made — check it's the right player." });
      continue;
    }
    const mine = cur ? anchorScore(cur, t.anchors) : 0;
    if (mine >= 0.5) { if (t.check) changed.push({ ...t, check: null }); continue; }
    const ranked = players.map((p) => ({ id: p.id, s: anchorScore(p, t.anchors) })).sort((a, b) => b.s - a.s);
    const [best, second] = ranked;
    if (best && best.s >= 0.5 && best.s - ((second && second.s) || 0) >= 0.15) {
      changed.push({ ...t, pid: best.id, relinked: { from: t.pid, at: new Date().toISOString() }, check: null });
    } else if (!t.check) changed.push({ ...t, check: "Couldn't find this player in the film boxes after reprocessing — pick him and move the tag." });
  }
  return changed.length ? changed : null;
}

// ==================================================================== names from the roster
// CFBD roster positions -> tag positions (OL splits by spot, so only the roster's own OT/OG/C carry over).
export const POS_FROM_ROSTER = { QB: "QB", RB: "RB", FB: "RB", WR: "WR", TE: "TE", OT: "OT", T: "OT", OG: "OG", G: "OG", C: "C",
  DL: "DL", DE: "EDGE", DT: "DL", NT: "DL", EDGE: "EDGE", LB: "LB", ILB: "LB", OLB: "LB", MLB: "LB", DB: "DB", CB: "DB", S: "DB", FS: "DB", SS: "DB" };
const whoOf = (q) => ({ name: q.name, jersey: q.jersey, team: q.team, cfbdId: q.cfbdId, rosterPos: q.rosterPos });
const rosterCache = new Map();
function useRoster(team, year) {
  const ck = `${year}|${team}`;
  const [st, setSt] = useState(() => rosterCache.get(ck) || null);
  useEffect(() => {
    if (!team) return;
    if (rosterCache.has(ck)) { setSt(rosterCache.get(ck)); return; }
    let live = true; setSt(null);
    api(`/api/motion/roster?team=${encodeURIComponent(team)}&year=${year}`).then((j) => { const v = { players: j.players }; rosterCache.set(ck, v); if (live) setSt(v); })
      .catch((e) => live && setSt({ error: e.message, players: [] }));
    return () => { live = false; };
  }, [team, year, ck]);
  return st;
}
// Name search (user, 2026-12-15): a search bar under the tag note; nothing listed until he types, and only his
// side's roster (offense film team for an offensive player, the defense for a defender). Players named earlier
// in this game rank first among the matches.
function RosterPick({ doc, side, current, recent, onPick }) {
  const teams = side === "offense" ? [doc.offenseTeam] : side === "defense" ? [doc.defenseTeam] : [doc.offenseTeam, doc.defenseTeam];
  const year = Number(String(doc.game || "").slice(0, 4)) || 2026;      // game ids start with the season
  const A = useRoster(teams[0], year), B = useRoster(teams[1] || null, year);
  const [q, setQ] = useState("");
  const curId = current ? current.cfbdId : null;
  useEffect(() => { setQ(""); }, [side, curId]);
  const qq = q.trim().toLowerCase();
  const all = [...((A && A.players) || []), ...((teams[1] && B && B.players) || [])];
  const match = (r) => (/^\d+$/.test(qq) ? String(r.jersey) === qq || String(r.jersey).startsWith(qq) : r.name.toLowerCase().includes(qq) || String(r.pos || "").toLowerCase() === qq);
  const before = new Set(recent.map((r) => String(r.cfbdId)));
  const list = !qq ? [] : all.filter(match).sort((a, b) => (before.has(String(b.id)) - before.has(String(a.id))) || (String(a.jersey) === qq ? -1 : 0) - (String(b.jersey) === qq ? -1 : 0));
  const err = (A && A.error) || (B && teams[1] && B.error);
  const loading = !A || (teams[1] && !B);
  return (
    <div style={{ display: "grid", gap: 4 }}>
      <div style={{ fontSize: 12, color: "#9fb0c8" }}>
        Who is he? {current ? <b style={{ color: "#e8edf5" }}>#{current.jersey ?? "?"} {current.name} · {current.rosterPos}</b> : "(optional)"}
        {current && <button style={{ ...mini, marginLeft: 6 }} onClick={() => onPick(null)}>Clear</button>}
      </div>
      <input autoComplete="off" style={field} placeholder={`Search ${teams.join(" / ")} ${year} — jersey # or name`} value={q} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && list.length) { e.preventDefault(); onPick(list[0]); } }} />
      {qq && (loading ? <span style={{ fontSize: 12, color: "#9fb0c8" }}>Loading the roster…</span> : err ? <span style={{ fontSize: 12, color: "#ff8a8a" }}>{err}</span> : (
        <div style={{ display: "grid", gap: 3, maxHeight: 180, overflowY: "auto" }}>
          {list.slice(0, 30).map((r) => (
            <button key={`${r.team}${r.id}`} style={{ ...mini, textAlign: "left", display: "flex", gap: 8 }} onClick={() => onPick(r)}>
              <b style={{ minWidth: 26 }}>#{r.jersey ?? "?"}</b><span style={{ flex: 1 }}>{r.name}</span><span style={{ color: "#9fb0c8" }}>{r.pos}{teams.length > 1 ? ` · ${r.team}` : ""}</span>
            </button>
          ))}
          {!list.length && <span style={{ fontSize: 12, color: "#9fb0c8" }}>Nobody matches.</span>}
        </div>
      ))}
    </div>
  );
}

// ==================================================================== track swaps
// The tracker sometimes trades two players' identities where they cross (QB / RB at the mesh). A swap says: from
// frame `from` on, player a's track is b's and b's is a's. Applied here on load — the play file is not changed, so
// a swap can be undone; the pipeline can read the same list later (motion-tags.json "swaps").
const PER_FRAME = ["frames", "ground", "joints", "flag", "boxWide", "boxEz"];
const firstAt = (frames, F) => { let i = 0; while (i < frames.length && frames[i] < F) i++; return i; };
function swapFrom(A, B, F) {
  const ia = firstAt(A.frames, F), ib = firstAt(B.frames, F);
  const mix = (P, i, Q, j) => {
    const out = { ...P };
    PER_FRAME.forEach((k) => {
      const head = P[k] ? P[k].slice(0, i) : new Array(i).fill(null);
      const tail = Q[k] ? Q[k].slice(j) : new Array(Q.frames.length - j).fill(null);
      if (P[k] || Q[k]) out[k] = head.concat(tail);
    });
    return out;
  };
  return [mix(A, ia, B, ib), mix(B, ib, A, ia)];
}
export function applySwaps(players, swaps) {
  if (!swaps.length) return players;
  let list = players.slice();
  swaps.slice().sort((x, y) => x.from - y.from).forEach((w) => {
    const ia = list.findIndex((p) => p.id === w.a), ib = list.findIndex((p) => p.id === w.b);
    if (ia < 0 || ib < 0) return;
    const [na, nb] = swapFrom(list[ia], list[ib], w.from);
    list[ia] = na; list[ib] = nb;
  });
  return list;
}

// "Swap from here": the players nearest the selected one at the playhead (the one he traded with is almost always
// within a couple of yards at the crossing), click one to trade tracks from this frame on.
function SwapTool({ selP, players, frame, tLabel, nameOf, swaps, onSwap, onUndo }) {
  const [open, setOpen] = useState(false);
  const mine = swaps.filter((w) => w.a === selP.id || w.b === selP.id);
  const me = frameIndex(selP.frames, frame);
  const near = !open || me < 0 ? [] : players.filter((p) => p.id !== selP.id).map((p) => {
    const i = frameIndex(p.frames, frame); if (i < 0 || !p.ground[i]) return null;
    const a = selP.ground[me], b = p.ground[i];
    return { p, d: Math.hypot(a[0] - b[0], a[1] - b[1]) };
  }).filter(Boolean).sort((x, y) => x.d - y.d).slice(0, 5);
  const label = (p) => { const n = nameOf(p.id); return n ? `#${n.jersey ?? "?"} ${n.name}` : `${p.pos || p.side || "?"} · track ${p.id}`; };
  const other = (w) => players.find((p) => p.id === (w.a === selP.id ? w.b : w.a));
  return (
    <div style={{ display: "grid", gap: 4 }}>
      {mine.map((w) => (
        <div key={w.id} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, color: "#9fb0c8" }}>
          <span style={{ flex: 1 }}>⇄ Swapped with {other(w) ? label(other(w)) : `track ${w.a === selP.id ? w.b : w.a}`} from {tLabel(w.from)}</span>
          <button style={mini} onClick={() => onUndo(w.id)}>Undo</button>
        </div>
      ))}
      {!open ? (
        <button style={{ ...mini, justifySelf: "start" }} title="Two players traded tracks (e.g. QB and RB at the mesh): put the playhead where it happens, then pick the other player" onClick={() => setOpen(true)}>⇄ Swap tracks from here…</button>
      ) : (
        <div style={{ display: "grid", gap: 3, border: "1px solid #334058", borderRadius: 8, padding: 6 }}>
          <div style={{ fontSize: 12, color: "#c9d4e5" }}>From {tLabel(frame)} on, trade tracks with (nearest first):</div>
          {near.map(({ p, d }) => (
            <button key={p.id} style={{ ...mini, textAlign: "left", display: "flex", gap: 8 }} onClick={() => { onSwap(p.id); setOpen(false); }}>
              <span style={{ flex: 1 }}>{label(p)}</span><span style={{ color: "#9fb0c8" }}>{d.toFixed(1)} yd</span>
            </button>
          ))}
          {!near.length && <span style={{ fontSize: 12, color: "#9fb0c8" }}>He isn't tracked at this frame — move the playhead.</span>}
          <button style={{ ...mini, justifySelf: "start" }} onClick={() => setOpen(false)}>Cancel</button>
        </div>
      )}
    </div>
  );
}

// ==================================================================== viewer
function Viewer({ doc, store, saveStore, pending, clearPending, full }) {
  const fps = doc.fps || 59.94;
  const playSwaps = useMemo(() => (store.swaps || []).filter((w) => w.game === doc.game && w.play === doc.play), [store.swaps, doc.game, doc.play]);
  const players = useMemo(() => applySwaps(doc.players || [], playSwaps), [doc.players, playSwaps]);
  const [minF, maxF] = useMemo(() => {
    let a = Infinity, b = -Infinity;
    players.forEach((p) => { if (p.frames && p.frames.length) { a = Math.min(a, p.frames[0]); b = Math.max(b, p.frames[p.frames.length - 1]); } });
    return Number.isFinite(a) ? [a, b] : [0, 0];
  }, [players]);
  const spd = useMemo(() => Object.fromEntries(players.map((p) => [p.id, speeds(p, fps)])), [players, fps]);
  const jumps = useMemo(() => Object.fromEntries(players.map((p) => [p.id, jumpFrames(p)])), [players]);
  const ballY = (doc.formation && doc.formation.ballY) || 26.67;
  const los = doc.sides ? doc.sides.los : null;
  const faces = doc.sides && doc.sides.offenseFaces === "-X" ? -1 : 1;

  const [frame, setFrame] = useState(() => Math.max(minF, (doc.snapFrame || minF) - 30));
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(0.5);
  const [sel, setSel] = useState(null);
  const [follow, setFollow] = useState(false);
  const [showAll, setShowAll] = useState(true);
  const [showQuality, setShowQuality] = useState(true);
  const [labels, setLabels] = useState("all");
  const [cam, setCam] = useState(() => ({ target: [los ?? 0, ballY, 0.8], ...VIEWS.sideline }));
  const [filmView, setFilmView] = useState("wide");
  const [filmBig, setFilmBig] = useState(false);

  // a tag opened from the library: select its player and jump to its start (no looping — user, 2026-12-15)
  useEffect(() => {
    if (!pending) return;
    setSel(pending.pid); setPlaying(false); setFrame(pending.f0); clearPending();
  }, [pending, clearPending]);

  // playback
  const frameRef = useRef(frame); frameRef.current = frame;
  useEffect(() => {
    if (!playing) return;
    let raf, last = performance.now(), acc = frameRef.current;
    const tick = (now) => {
      acc += ((now - last) / 1000) * fps * rate; last = now;
      if (acc >= maxF) { setFrame(maxF); setPlaying(false); return; }
      setFrame(Math.round(acc));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, rate, minF, maxF, fps]);

  const selP = players.find((p) => p.id === sel) || null;
  const selIdx = selP ? frameIndex(selP.frames, frame) : -1;

  // camera follow
  const camNow = useMemo(() => {
    if (follow && selP && selIdx >= 0) { const g = selP.ground[selIdx]; return { ...cam, target: [g[0], g[1], 0.9] }; }
    return cam;
  }, [cam, follow, selP, selIdx]);

  // ---------------------------------------------------------------- canvas
  const wrapRef = useRef(null), canvasRef = useRef(null), hitsRef = useRef([]);
  const [size, setSize] = useState({ w: 900, h: 520 });
  useEffect(() => {
    const el = wrapRef.current; if (!el) return;
    // full screen: the field takes the screen height minus the top bars + transport (~220 px)
    const fit = () => setSize({ w: Math.max(320, el.clientWidth), h: full ? Math.max(420, window.innerHeight - 230) : 520 });
    const ro = new ResizeObserver(fit); ro.observe(el); window.addEventListener("resize", fit); fit();
    return () => { ro.disconnect(); window.removeEventListener("resize", fit); };
  }, [full]);
  useEffect(() => {
    const cv = canvasRef.current; if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== size.w * dpr) { cv.width = size.w * dpr; cv.height = size.h * dpr; }
    const ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const list = [];
    players.forEach((p) => {
      if (!showAll && p.id !== sel) return;
      const idx = frameIndex(p.frames, frame); if (idx < 0) return;
      list.push({ p, idx, colors: teamColors(p.role, p.side), selected: p.id === sel });
    });
    let trail = null;
    if (selP && selIdx >= 0) {
      const lo = Math.max(0, selIdx - Math.round(fps * 4));
      trail = { pts: selP.ground.slice(lo, selIdx + 1), spd: spd[selP.id].slice(lo, selIdx + 1) };
    }
    hitsRef.current = drawScene(ctx, size.w, size.h, camNow, { players: list, los, trail, showQuality, labels });
  }, [frame, camNow, size, players, sel, selP, selIdx, showAll, showQuality, labels, los, spd, fps]);

  // mouse: drag = orbit, shift/right drag = pan, wheel = zoom, click = pick a player
  const drag = useRef(null);
  const onDown = (e) => { e.preventDefault(); drag.current = { x: e.clientX, y: e.clientY, cam, pan: e.shiftKey || e.button === 2, moved: false }; };
  const onMove = (e) => {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    if (!d.moved) return;
    if (d.pan) {
      const th = (d.cam.yaw * Math.PI) / 180, k = d.cam.dist / 600;
      const rx = -Math.sin(th), ry = Math.cos(th);            // camera right on the ground
      const fx = -Math.cos(th), fy = -Math.sin(th);           // camera forward on the ground
      setFollow(false);                                       // grab the field: it moves with the mouse
      setCam({ ...d.cam, target: [d.cam.target[0] - dx * rx * k + dy * fx * k, d.cam.target[1] - dx * ry * k + dy * fy * k, d.cam.target[2]] });
    } else {
      setCam({ ...d.cam, yaw: d.cam.yaw - dx * 0.35, pitch: Math.max(3, Math.min(88, d.cam.pitch + dy * 0.3)) });
    }
  };
  const onUp = (e) => {
    const d = drag.current; drag.current = null;
    if (!d || d.moved) return;
    const r = canvasRef.current.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null;
    hitsRef.current.forEach((h) => {
      [h.foot, h.top].forEach((q) => { if (!q) return; const dd = Math.hypot(q[0] - x, q[1] - y); if (dd < 40 && (!best || dd < best.d)) best = { d: dd, id: h.id }; });
      if (h.foot && h.top) {                                     // anywhere along the body
        const t = Math.max(0, Math.min(1, ((x - h.foot[0]) * (h.top[0] - h.foot[0]) + (y - h.foot[1]) * (h.top[1] - h.foot[1])) / ((h.top[0] - h.foot[0]) ** 2 + (h.top[1] - h.foot[1]) ** 2 || 1)));
        const px = h.foot[0] + t * (h.top[0] - h.foot[0]), py = h.foot[1] + t * (h.top[1] - h.foot[1]);
        const dd = Math.hypot(px - x, py - y); if (dd < 18 && (!best || dd < best.d)) best = { d: dd, id: h.id };
      }
    });
    setSel(best ? best.id : null);
  };
  const onWheel = (e) => { setCam((c) => ({ ...c, dist: Math.max(4, Math.min(160, c.dist * (e.deltaY > 0 ? 1.1 : 0.9))) })); };
  useEffect(() => {                                             // wheel without scrolling the page
    const cv = canvasRef.current; if (!cv) return;
    const stop = (e) => e.preventDefault(); cv.addEventListener("wheel", stop, { passive: false });
    return () => cv.removeEventListener("wheel", stop);
  }, []);
  const preset = (k) => {
    const v = VIEWS[k];
    const tgt = selP && selIdx >= 0 ? [selP.ground[selIdx][0], selP.ground[selIdx][1], 0.9] : [los ?? 0, ballY, 0.8];
    setCam({ target: tgt, ...v, yaw: k === "endzone" ? (faces > 0 ? 180 : 0) : v.yaw });
  };

  // ---------------------------------------------------------------- tags
  const playTags = useMemo(() => store.tags.filter((t) => t.game === doc.game && t.play === doc.play), [store.tags, doc.game, doc.play]);
  // Re-attach this play's tags to the film once when it opens (see relinkTags).
  const storeRef = useRef(store); storeRef.current = store;
  // Names (store.people) are anchored the same way, so they re-attach too.
  useEffect(() => {
    const st = storeRef.current;
    const ct = relinkTags(st.tags, doc, players), cp = relinkTags(st.people || [], doc, players);
    if (!ct && !cp) return;
    const byId = Object.fromEntries([...(ct || []), ...(cp || [])].map((t) => [t.id, t]));
    saveStore({ ...st, tags: st.tags.map((t) => byId[t.id] || t), people: (st.people || []).map((t) => byId[t.id] || t) });
  }, [doc, players, saveStore]);
  const people = useMemo(() => (store.people || []).filter((q) => q.game === doc.game && q.play === doc.play), [store.people, doc.game, doc.play]);
  const nameOf = (pid) => people.find((q) => q.pid === pid) || null;
  const selName = selP ? nameOf(selP.id) : null;
  const setName = (r) => {                                      // r = a roster row, or null to clear
    const rest = (store.people || []).filter((q) => !(q.game === doc.game && q.play === doc.play && q.pid === selP.id));
    if (!r) { saveStore({ ...store, people: rest }); return; }
    const f0 = selP.frames[0], f1 = selP.frames[selP.frames.length - 1];
    const entry = { id: newId(), game: doc.game, play: doc.play, pid: selP.id, f0, f1, made: new Date().toISOString(), anchors: anchorsFor(selP, f0, f1, 8),
      name: r.name, jersey: r.jersey, rosterPos: r.pos, team: r.team, cfbdId: r.id };
    // tags already on him on this play pick up the name too
    const tags = store.tags.map((t) => (t.game === doc.game && t.play === doc.play && t.pid === selP.id ? { ...t, who: whoOf(entry) } : t));
    saveStore({ ...store, tags, people: [...rest, entry] });
    setDraft((d) => (d.pos ? d : { ...d, pos: POS_FROM_ROSTER[r.pos] || "" }));
  };
  const [editNote, setEditNote] = useState(null);             // { id, text } while a tag's note is being edited
  const updateTag = (id, patch) => saveStore({ ...store, tags: store.tags.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
  const [draft, setDraft] = useState({ pos: "", action: "", f0: null, f1: null, note: "", grade: "" });
  // Pre-pick his position only when it's one of the tag positions (the pipeline's "OL" / "?" aren't — then
  // no action list would show and Save could never light up).
  useEffect(() => { setDraft((d) => ({ ...d, pos: selP && store.positions.includes(selP.pos) ? selP.pos : (selP && nameOf(selP.id) && POS_FROM_ROSTER[nameOf(selP.id).rosterPos]) || "", action: "", f0: null, f1: null, note: "", grade: "" })); }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps
  const [newAction, setNewAction] = useState("");
  const addAction = () => {
    const a = newAction.trim(); if (!a || !draft.pos) return;
    const list = store.vocab[draft.pos] || [];
    const vocab = { ...store.vocab, [draft.pos]: list.includes(a) ? list : [...list, a] };
    saveStore({ ...store, vocab, positions: store.positions.includes(draft.pos) ? store.positions : [...store.positions, draft.pos] });
    setDraft((d) => ({ ...d, action: a })); setNewAction("");
  };
  // In / Out can be marked in either order; they just can't be the same frame.
  const lo = draft.f0 != null && draft.f1 != null ? Math.min(draft.f0, draft.f1) : null;
  const hi = draft.f0 != null && draft.f1 != null ? Math.max(draft.f0, draft.f1) : null;
  // In / Out are optional: none = his whole play, only one = from there to his end (or his start to there).
  const pStart = selP ? selP.frames[0] : null, pEnd = selP ? selP.frames[selP.frames.length - 1] : null;
  const span = !selP ? null : lo != null ? [lo, hi] : draft.f0 != null ? [draft.f0, pEnd] : draft.f1 != null ? [pStart, draft.f1] : [pStart, pEnd];
  const whole = !!selP && draft.f0 == null && draft.f1 == null;
  const missing = [!draft.pos && "pick a position", draft.pos && !draft.action && "pick an action", span && span[0] >= span[1] && "In is after Out: move the playhead"].filter(Boolean);
  const canSave = !!selP && missing.length === 0;
  const saveTag = () => {
    if (!canSave) return;
    const t = { id: newId(), game: doc.game, play: doc.play, pid: selP.id, side: selP.side, pipelinePos: selP.pos || null, pos: draft.pos, action: draft.action,
      f0: span[0], f1: span[1], whole: whole || undefined, snapFrame: doc.snapFrame, fps, note: draft.note.trim(), grade: draft.grade || null, made: new Date().toISOString(),
      anchors: anchorsFor(selP, span[0], span[1]), who: selName ? whoOf(selName) : undefined };
    saveStore({ ...store, tags: [...store.tags, t] });
    setDraft((d) => ({ ...d, action: "", f0: null, f1: null, note: "", grade: "" }));
  };

  // keys: space play/pause; D / → forward and A / ← back one frame, W forward and S back 10 frames (shift = 10 on
  // any of them); tap the same key twice quickly = skip half a second (30 frames) that way. I / O = in / out, Enter = save.
  const lastTap = useRef({ k: null, t: 0 });
  const step = (dir, n) => { setPlaying(false); setFrame((f) => Math.max(minF, Math.min(maxF, f + dir * n))); };
  useEffect(() => {
    const onKey = (e) => {
      const tg = e.target && e.target.tagName;
      if (tg === "INPUT" || tg === "TEXTAREA" || tg === "SELECT") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const dir = { ArrowRight: 1, d: 1, w: 1, ArrowLeft: -1, a: -1, s: -1 }[k];
      if (dir) {
        e.preventDefault();
        const base = e.shiftKey || k === "w" || k === "s" ? 10 : 1;
        const now = performance.now(), L = lastTap.current;
        const dbl = !e.repeat && L.k === k && now - L.t < 300;
        lastTap.current = { k: dbl ? null : k, t: now };
        step(dir, dbl ? Math.max(0, 30 - base) : base);         // the 2nd tap tops the first up to 30 frames
        return;
      }
      if (e.code === "Space") { e.preventDefault(); setPlaying((p) => !p); }
      else if (e.key === "i" || e.key === "I") setDraft((d) => ({ ...d, f0: frameRef.current }));
      else if (e.key === "o" || e.key === "O") setDraft((d) => ({ ...d, f1: frameRef.current }));
      else if (e.key === "Enter") saveTag();
    };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  });

  const secs = (f) => ((f - (doc.snapFrame || minF)) / fps);
  const tLabel = (f) => { const s = secs(f); return `${s >= 0 ? "+" : "−"}${Math.abs(s).toFixed(2)}s`; };
  const mph = selP && selIdx >= 0 && spd[selP.id][selIdx] != null ? spd[selP.id][selIdx] * YD_S_TO_MPH : null;
  const quality = selP ? Math.round((100 * selP.flag.filter((fl) => fl && fl.filter((v) => v === 2).length >= 9).length) / Math.max(1, selP.flag.length)) : null;
  const ofPlayer = (pid) => players.find((p) => p.id === pid);

  return (
    <div style={{ display: "grid", gridTemplateColumns: `minmax(0, 1fr) ${filmBig ? 640 : 380}px`, gap: 12, alignItems: "start" }}>
      <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
        <div ref={wrapRef} style={{ position: "relative", borderRadius: 10, overflow: "hidden", border: "1px solid #263247", userSelect: "none" }}>
          <canvas ref={canvasRef} style={{ width: size.w, height: size.h, display: "block", cursor: "grab" }}
            onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={() => { drag.current = null; }} onWheel={onWheel} onContextMenu={(e) => e.preventDefault()} />
          <div style={{ position: "absolute", left: 10, top: 8, display: "flex", gap: 6, flexWrap: "wrap" }}>
            {Object.keys(VIEWS).map((k) => <button key={k} style={mini} onClick={() => preset(k)}>{k === "endzone" ? "End zone" : k[0].toUpperCase() + k.slice(1)}</button>)}
            <button style={{ ...mini, ...(follow ? { background: UI_BLUE, borderColor: UI_BLUE } : {}) }} onClick={() => setFollow((f) => !f)} disabled={!selP}>Follow</button>
          </div>
          <div style={{ position: "absolute", right: 10, top: 8, display: "flex", gap: 6 }}>
            <button style={mini} onClick={() => setShowAll((s) => !s)}>{showAll ? "Only selected" : "Show all"}</button>
            <button style={mini} onClick={() => setShowQuality((s) => !s)}>{showQuality ? "Quality: on" : "Quality: off"}</button>
            <button style={mini} onClick={() => setLabels((l) => (l === "all" ? "selected" : l === "selected" ? null : "all"))}>Labels: {labels || "off"}</button>
          </div>
          <div style={{ position: "absolute", left: 10, bottom: 8, fontSize: 11, color: "#9fb0c8" }}>
            drag = orbit · shift-drag = pan · wheel = zoom · click a player · A/D frame, W/S 10 frames, tap twice = ½ s · faded limbs = guessed (no camera saw them)
          </div>
        </div>
        {/* transport — no text selection: scrubbing used to highlight "frame … from snap" (user, 2026-12-15) */}
        <div style={{ ...panel, gap: 6, userSelect: "none" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button style={btn(true)} onClick={() => setPlaying((p) => !p)}>{playing ? "❚❚ Pause" : "▶ Play"}</button>
            <button style={mini} title="Back a frame (A / ←) · double-click = back half a second" onClick={() => step(-1, 1)} onDoubleClick={() => step(-1, 28)}>−1</button>
            <button style={mini} title="Forward a frame (D / →) · double-click = forward half a second" onClick={() => step(1, 1)} onDoubleClick={() => step(1, 28)}>+1</button>
            <button style={mini} onClick={() => { setPlaying(false); setFrame(doc.snapFrame || minF); }}>Snap</button>
            {RATES.map((r) => <button key={r} style={chip(rate === r)} onClick={() => setRate(r)}>{r}×</button>)}
            <span style={{ marginLeft: "auto", fontVariantNumeric: "tabular-nums", color: "#9fb0c8", fontSize: 13 }}>frame {frame} · {tLabel(frame)} from snap</span>
          </div>
          <Timeline minF={minF} maxF={maxF} frame={frame} snap={doc.snapFrame} end={doc.endFrame} tags={playTags} sel={sel} draft={draft}
            speed={selP ? spd[selP.id] : null} selFrames={selP ? selP.frames : null} jumps={selP ? jumps[selP.id] : null}
            onSeek={(f) => { setPlaying(false); setFrame(f); }} />
          {doc.cfbd && doc.cfbd.text && <div style={{ fontSize: 12, color: "#9fb0c8" }}>CFBD: {doc.cfbd.text}</div>}
        </div>
      </div>

      {/* right column */}
      <div style={{ display: "grid", gap: 10, minWidth: 0, alignContent: "start", ...(full ? { maxHeight: "calc(100vh - 80px)", overflowY: "auto", position: "sticky", top: 0, paddingRight: 4 } : {}) }}>
        <FilmFrame doc={doc} frame={frame} setFrame={setFrame} playing={playing} setPlaying={setPlaying} rate={rate} minF={minF} maxF={maxF} view={filmView} setView={setFilmView} player={selP} idx={selIdx} big={filmBig} setBig={setFilmBig} />
        <div style={panel}>
          <div style={head}>Player</div>
          {!selP ? <div style={{ color: "#9fb0c8", fontSize: 13 }}>Click a player on the field.</div> : (
            <>
              <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                <span style={{ fontWeight: 900, fontSize: 16 }}>{selName ? `#${selName.jersey ?? "?"} ${selName.name}` : `${selP.pos || (selP.role === "ref" ? "Ref" : "Player")} · track ${selP.id}`}</span>
                {selName && <span style={{ color: "#9fb0c8", fontSize: 12 }}>{selName.rosterPos} · track {selP.id}{selName.check ? " · ⚠ check" : ""}</span>}
                <span style={{ color: "#9fb0c8", fontSize: 12 }}>{selP.side || selP.role}{selP.side === "offense" ? ` · ${doc.offenseTeam}` : selP.side === "defense" ? ` · ${doc.defenseTeam}` : ""}</span>
              </div>
              <div style={{ display: "flex", gap: 14, fontSize: 13 }}>
                <span>Speed <b>{mph != null ? `${mph.toFixed(1)} mph` : "—"}</b></span>
                <span title="95th percentile of the smoothed speed">Top ≈ <b>{topSpeed(spd[selP.id]) != null ? (topSpeed(spd[selP.id]) * YD_S_TO_MPH).toFixed(1) : "—"} mph</b></span>
                <span title="share of frames where most joints were seen by both cameras">Seen well <b>{quality}%</b></span>
              </div>
              {jumps[selP.id].length > 0 && (
                <div style={{ fontSize: 12, color: "#ff8a8a" }}>
                  ⚠ Track jumps {jumps[selP.id].length}× (red ticks on the timeline) — a swap with another player or a bad spot. If two players traded tracks, fix it with Swap below.
                </div>
              )}
              <SwapTool key={selP.id} selP={selP} players={players} frame={frame} tLabel={tLabel} nameOf={nameOf}
                swaps={playSwaps} onSwap={(b) => saveStore({ ...store, swaps: [...(store.swaps || []), { id: newId(), game: doc.game, play: doc.play, a: selP.id, b, from: frame, made: new Date().toISOString(), fileMade: doc.made || null }] })}
                onUndo={(id) => saveStore({ ...store, swaps: (store.swaps || []).filter((w) => w.id !== id) })} />
            </>
          )}
        </div>
        <div style={panel}>
          <div style={head}>Tag a movement</div>
          {!selP ? <div style={{ color: "#9fb0c8", fontSize: 13 }}>Pick a player first.</div> : (
            <>
              <div style={{ fontSize: 12, color: "#9fb0c8" }}>1 · Position</div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                {store.positions.map((p) => <button key={p} style={chip(draft.pos === p)} onClick={() => setDraft((d) => ({ ...d, pos: p, action: "" }))}>{p}</button>)}
              </div>
              {draft.pos && (
                <>
                  <div style={{ fontSize: 12, color: "#9fb0c8" }}>2 · Action</div>
                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                    {(store.vocab[draft.pos] || []).map((a) => <button key={a} style={chip(draft.action === a, "#2f7d4a")} onClick={() => setDraft((d) => ({ ...d, action: a }))}>{a}</button>)}
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input autoComplete="off" style={{ ...field, flex: 1 }} placeholder={`New ${draft.pos} action…`} value={newAction} onChange={(e) => setNewAction(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addAction(); }} />
                    <button style={mini} onClick={addAction} disabled={!newAction.trim()}>+ Add</button>
                  </div>
                </>
              )}
              <div style={{ fontSize: 12, color: "#9fb0c8" }}>3 · When — optional: leave empty for his whole play (I / O keys at the playhead)</div>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <button style={mini} onClick={() => setDraft((d) => ({ ...d, f0: frame }))}>In {draft.f0 != null ? tLabel(draft.f0) : "—"}</button>
                <button style={mini} onClick={() => setDraft((d) => ({ ...d, f1: frame }))}>Out {draft.f1 != null ? tLabel(draft.f1) : "—"}</button>
                {(draft.f0 != null || draft.f1 != null) && <button style={mini} onClick={() => setDraft((d) => ({ ...d, f0: null, f1: null }))}>Clear</button>}
              </div>
              <div style={{ fontSize: 12, color: "#9fb0c8" }}>4 · How did it go for him? (optional)</div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                {GRADES.map((g) => <button key={g.key} style={chip(draft.grade === g.key, g.color)} onClick={() => setDraft((d) => ({ ...d, grade: d.grade === g.key ? "" : g.key }))}>{g.key}</button>)}
              </div>
              <input autoComplete="off" style={field} placeholder="Note (optional)" value={draft.note} onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))} />
              {selP.role !== "ref" && (
                <RosterPick key={selP.id} doc={doc} side={selP.side} current={selName} recent={(store.people || []).filter((q) => q.game === doc.game)} onPick={setName} />
              )}
              <button style={{ ...btn(true), opacity: canSave ? 1 : 0.5 }} disabled={!canSave} onClick={saveTag}>
                Save tag{draft.pos && draft.action ? `: ${draft.pos} · ${draft.action}` : ""}{whole ? " (whole play)" : ""}
              </button>
              {missing.length > 0 && <div style={{ fontSize: 12, color: UI_GOLD }}>To save: {missing.join(" · ")}</div>}
            </>
          )}
        </div>
        <div style={panel}>
          <div style={head}>Tags on this play ({playTags.length})</div>
          {!playTags.length && <div style={{ color: "#9fb0c8", fontSize: 13 }}>None yet.</div>}
          {playTags.map((t) => (
            <div key={t.id} style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", fontSize: 13, background: t.pid === sel ? "#1f2b42" : "transparent", borderRadius: 6, padding: "2px 4px" }}>
              <button style={{ ...mini, flex: 1, textAlign: "left" }} onClick={() => { setSel(t.pid); setPlaying(false); setFrame(t.f0); }}>
                <b>{t.pos}</b> · {t.action}<GradeBadge g={t.grade} /> <span style={{ color: "#9fb0c8" }}>{t.who ? `#${t.who.jersey ?? "?"} ${t.who.name}` : `track ${t.pid}`} {t.whole ? "whole play" : `${tLabel(t.f0)}→${tLabel(t.f1)}`}{t.note ? ` · ${t.note}` : ""}{ofPlayer(t.pid) ? "" : " (player gone)"}{t.relinked ? ` · re-linked from #${t.relinked.from}` : ""}</span>
                {t.check && <div style={{ color: UI_GOLD, fontSize: 11, marginTop: 2 }}>⚠ {t.check}</div>}
              </button>
              {t.check && ofPlayer(t.pid) && <button style={mini} title="He's the right player — re-anchor the tag to him" onClick={() => updateTag(t.id, { check: null, anchors: anchorsFor(ofPlayer(t.pid), t.f0, t.f1) })}>✓ Right player</button>}
              {selP && sel !== t.pid && <button style={mini} title={`Move this tag to #${sel}`} onClick={() => updateTag(t.id, { pid: sel, check: null, relinked: { from: t.pid, at: new Date().toISOString(), manual: true }, anchors: anchorsFor(selP, t.f0, t.f1), who: selName ? whoOf(selName) : null })}>→ {selName ? `#${selName.jersey ?? "?"}` : `track ${sel}`}</button>}
              <button style={mini} title="Edit this tag's note" onClick={() => setEditNote({ id: t.id, text: t.note || "" })}>✎</button>
              <select style={{ ...field, padding: "2px 4px", fontSize: 11 }} value={t.grade || ""} title="How did it go for him?" onChange={(e) => updateTag(t.id, { grade: e.target.value || null })}>
                <option value="">grade…</option>
                {GRADES.map((g) => <option key={g.key} value={g.key}>{g.key}</option>)}
              </select>
              <button style={mini} title="Delete tag" onClick={() => saveStore({ ...store, tags: store.tags.filter((x) => x.id !== t.id) })}>✕</button>
              {editNote && editNote.id === t.id && (
                <div style={{ display: "flex", gap: 6, width: "100%" }}>
                  <input autoComplete="off" autoFocus style={{ ...field, flex: 1 }} placeholder="Note (empty = no note)" value={editNote.text}
                    onChange={(e) => setEditNote({ id: t.id, text: e.target.value })}
                    onKeyDown={(e) => { if (e.key === "Enter") { updateTag(t.id, { note: editNote.text.trim() }); setEditNote(null); } else if (e.key === "Escape") setEditNote(null); }} />
                  <button style={mini} onClick={() => { updateTag(t.id, { note: editNote.text.trim() }); setEditNote(null); }}>Save</button>
                  <button style={mini} onClick={() => setEditNote(null)}>Cancel</button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ==================================================================== timeline + speed
function Timeline({ minF, maxF, frame, snap, end, tags, sel, draft, speed, selFrames, jumps, onSeek }) {
  const ref = useRef(null);
  const W = 1000, H = 56;
  const xOf = (f) => ((f - minF) / Math.max(1, maxF - minF)) * W;
  const seekAt = (e) => { if (!ref.current) return; const r = ref.current.getBoundingClientRect(); const u = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); onSeek(Math.round(minF + u * (maxF - minF))); };
  const dragging = useRef(false);
  let path = "";
  if (speed && selFrames) {
    const top = 12;                                             // 12 yd/s ~ 24.5 mph at the top
    speed.forEach((v, i) => { if (v == null) return; const x = xOf(selFrames[i]); const y = H - 4 - (Math.min(v, top) / top) * (H - 18); path += `${path ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`; });
  }
  // Only the selected player's tags, drawn thin at the top and never clickable: the bar is for moving the
  // playhead (user, 2026-12-15 — other tags, esp. whole-play ones, were catching the clicks).
  const lanes = sel == null ? [] : tags.filter((t) => t.pid === sel && !t.whole);
  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ width: "100%", height: H, background: "#0f1726", borderRadius: 6, cursor: "pointer", display: "block" }}
      onMouseDown={(e) => {
        // scrub: keep following the mouse even off the bar, until the button comes up
        e.preventDefault(); dragging.current = true; seekAt(e);
        const move = (ev) => { if (dragging.current) seekAt(ev); };
        const up = () => { dragging.current = false; window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
        window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
      }}>
      {lanes.map((t, i) => (
        <rect key={t.id} x={xOf(t.f0)} y={2 + (i % 2) * 5} width={Math.max(2, xOf(t.f1) - xOf(t.f0))} height={4} rx={2}
          fill={UI_GOLD} opacity={0.7} style={{ pointerEvents: "none" }} />
      ))}
      {draft && draft.f0 != null && (() => { const e = draft.f1 != null ? draft.f1 : frame; const a = Math.min(draft.f0, e); const z = Math.max(draft.f0, e); return <rect x={xOf(a)} y={12} width={Math.max(2, xOf(z) - xOf(a))} height={H - 14} fill="rgba(47,125,74,0.25)" />; })()}
      {(jumps || []).map((f) => <line key={`j${f}`} x1={xOf(f)} x2={xOf(f)} y1={H - 12} y2={H} stroke="#ff4d4d" strokeWidth={2} vectorEffect="non-scaling-stroke" />)}
      {path && <path d={path} fill="none" stroke="#5fd0ff" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
      {snap != null && <line x1={xOf(snap)} x2={xOf(snap)} y1={0} y2={H} stroke="#3d8bff" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
      {end != null && end <= maxF && <line x1={xOf(end)} x2={xOf(end)} y1={0} y2={H} stroke="#ff6b6b" strokeWidth={1.5} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />}
      <line x1={xOf(frame)} x2={xOf(frame)} y1={0} y2={H} stroke="#ffd25a" strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// ==================================================================== film frame
// The real film, as video. Two ways to play it:
//   • follow the 3D viewer — its Play / scrub drives the film (kept within a few frames of it);
//   • "Play film" — the film plays on its own through the play at the chosen speed, and the viewer follows
//     it (setFrame from the video's clock), so the 3D view and the player's box stay in step.
// Frame numbers are frames of the source video; the end-zone angle is the same moment + ezOffsetFrames.
const FILM_RATES = [0.25, 0.5, 1];
//   Zoom + pan: wheel zooms at the mouse, drag slides the film left / right (and up / down), double-click resets;
//   "Follow" keeps the selected player's box in the middle. ⤢ makes the panel wider.
function FilmFrame({ doc, frame, setFrame, playing, setPlaying, rate, minF, maxF, view, setView, player, idx, big, setBig }) {
  const boxRef = useRef(null);
  const [zoom, setZoom] = useState({ z: 1, x: 0, y: 0 });     // scale + top-left offset in px of the frame box
  const [followBox, setFollowBox] = useState(false);
  const dragF = useRef(null);
  const dims = () => { const el = boxRef.current; return el ? { w: el.clientWidth, h: el.clientHeight } : { w: 1, h: 1 }; };
  const clampZ = (v) => { const { w, h } = dims(); return { z: v.z, x: Math.min(0, Math.max(w - w * v.z, v.x)), y: Math.min(0, Math.max(h - h * v.z, v.y)) }; };
  const zoomAt = (nz, cx, cy) => setZoom((v) => { const z = Math.max(1, Math.min(6, nz)); return clampZ({ z, x: cx - ((cx - v.x) * z) / v.z, y: cy - ((cy - v.y) * z) / v.z }); });
  useEffect(() => {                                           // wheel = zoom, without scrolling the page
    const el = boxRef.current; if (!el) return;
    const onWheel = (e) => { e.preventDefault(); const r = el.getBoundingClientRect(); setFollowBox(false); setZoom((v) => { const z = Math.max(1, Math.min(6, v.z * (e.deltaY > 0 ? 0.85 : 1.18))); const cx = e.clientX - r.left, cy = e.clientY - r.top; return clampZ({ z, x: cx - ((cx - v.x) * z) / v.z, y: cy - ((cy - v.y) * z) / v.z }); }); };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });
  const vref = useRef(null);
  const [nat, setNat] = useState({ w: 1280, h: 720 });
  const [err, setErr] = useState(null);
  const [filmPlaying, setFilmPlaying] = useState(false);
  const [filmRate, setFilmRate] = useState(1);
  const fps = doc.fps || 59.94;
  const off = view === "ez" ? doc.ezOffsetFrames || 0 : 0;
  const src = doc.hasVideo ? `/api/motion/video?game=${encodeURIComponent(doc.game)}&play=${doc.play}` : null;
  const frameRef = useRef(frame); frameRef.current = frame;

  // The viewer's own Play takes over from the film's.
  useEffect(() => { if (playing) setFilmPlaying(false); }, [playing]);

  // Following the viewer (not playing the film on its own).
  useEffect(() => {
    const v = vref.current;
    if (!v || filmPlaying || view === "off") return;
    const want = (frame + off) / fps;
    if (playing) {
      v.playbackRate = rate;
      if (Math.abs(v.currentTime - want) * fps > 6) v.currentTime = want;
      if (v.paused) v.play().catch(() => {});
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - want) * fps > 0.5) v.currentTime = want;
    }
  }, [frame, playing, rate, filmPlaying, off, fps, view]);

  // Playing the film on its own: the video is the clock, the viewer follows.
  useEffect(() => {
    const v = vref.current;
    if (!v || !filmPlaying) return;
    let raf;
    v.playbackRate = filmRate;
    if (frameRef.current >= maxF - 1) v.currentTime = (minF + off) / fps;
    else v.currentTime = (frameRef.current + off) / fps;
    v.play().catch((e) => { setErr(e.message); setFilmPlaying(false); });
    const tick = () => {
      const f = Math.round(v.currentTime * fps) - off;
      if (f >= maxF) {
        v.pause(); setFrame(maxF); setFilmPlaying(false); return;
      } else setFrame(Math.max(minF, f));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); v.pause(); };
  }, [filmPlaying, filmRate, minF, maxF, off, fps, setFrame]);

  const toggleFilm = () => { setPlaying(false); setErr(null); setFilmPlaying((p) => !p); };
  const box = player && idx >= 0 ? (view === "ez" ? player.boxEz : player.boxWide)?.[idx] : null;
  // follow: centre the selected player's box (zooming in to 2.5× if not zoomed yet)
  useEffect(() => {
    if (!followBox || !box || box[0] == null) return;
    const { w, h } = dims();
    const bx = (((box[0] + box[2]) / 2) / nat.w) * w, by = (((box[1] + box[3]) / 2) / nat.h) * h;
    setZoom((v) => { const z = v.z < 1.5 ? 2.5 : v.z; return clampZ({ z, x: w / 2 - bx * z, y: h / 2 - by * z }); });
  }, [followBox, box && box[0], box && box[1], nat.w, nat.h]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setZoom((v) => clampZ(v)); }, [big]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div style={panel}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <span style={head}>Film</span>
        {["wide", "ez", "off"].map((v) => <button key={v} style={chip(view === v)} onClick={() => setView(v)}>{v === "ez" ? "End zone" : v === "wide" ? "Wide" : "Off"}</button>)}
        <button style={chip(big)} title="Bigger film panel" onClick={() => setBig((b) => !b)}>⤢</button>
        {doc.hasVideo && view !== "off" && (
          <span style={{ display: "inline-flex", gap: 4, alignItems: "center", marginLeft: "auto" }}>
            <button style={{ ...mini, ...(filmPlaying ? { background: UI_BLUE, borderColor: UI_BLUE } : {}) }} onClick={toggleFilm}>{filmPlaying ? "❚❚ Film" : "▶ Play film"}</button>
            {FILM_RATES.map((r) => <button key={r} style={chip(filmRate === r)} onClick={() => setFilmRate(r)}>{r}×</button>)}
          </span>
        )}
      </div>
      {!doc.hasVideo ? <div style={{ color: "#9fb0c8", fontSize: 13 }}>The film file isn't on this PC.</div> : view !== "off" && (
        <>
        <div ref={boxRef} style={{ position: "relative", width: "100%", aspectRatio: `${nat.w} / ${nat.h}`, background: "#0b1220", borderRadius: 6, overflow: "hidden", cursor: zoom.z > 1 ? "grab" : "zoom-in", userSelect: "none" }}
          onMouseDown={(e) => { e.preventDefault(); dragF.current = { x: e.clientX, y: e.clientY, v: zoom }; }}
          onMouseMove={(e) => { const d = dragF.current; if (!d) return; setFollowBox(false); setZoom(clampZ({ ...d.v, x: d.v.x + e.clientX - d.x, y: d.v.y + e.clientY - d.y })); }}
          onMouseUp={() => { dragF.current = null; }} onMouseLeave={() => { dragF.current = null; }}
          onDoubleClick={() => { setFollowBox(false); setZoom({ z: 1, x: 0, y: 0 }); }}>
          <div style={{ position: "absolute", inset: 0, transformOrigin: "0 0", transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.z})` }}>
            <video ref={vref} src={src} muted playsInline preload="auto" style={{ width: "100%", height: "100%", display: "block" }}
              onLoadedMetadata={(e) => { setNat({ w: e.target.videoWidth || 1280, h: e.target.videoHeight || 720 }); e.target.currentTime = (frameRef.current + off) / fps; }}
              onError={() => setErr("Couldn't load the film")} />
            {box && box[0] != null && (
              <div style={{ position: "absolute", left: `${(box[0] / nat.w) * 100}%`, top: `${(box[1] / nat.h) * 100}%`, width: `${((box[2] - box[0]) / nat.w) * 100}%`, height: `${((box[3] - box[1]) / nat.h) * 100}%`, border: `${2 / zoom.z}px solid #ffd25a`, borderRadius: 3, boxSizing: "border-box" }} />
            )}
          </div>
          {zoom.z > 1 && (() => {                                  // where we are across the frame
            const { w } = dims(); const vw = 1 / zoom.z, vx = -zoom.x / (w * zoom.z);
            return <div style={{ position: "absolute", left: 8, right: 8, bottom: 6, height: 4, background: "rgba(0,0,0,0.5)", borderRadius: 2 }}><div style={{ position: "absolute", left: `${vx * 100}%`, width: `${vw * 100}%`, top: 0, bottom: 0, background: "#ffd25a", borderRadius: 2 }} /></div>;
          })()}
          {err && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "#ff8a8a", fontSize: 12 }}>{err}</div>}
        </div>
        <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
          <button style={mini} onClick={() => { const { w, h } = dims(); setFollowBox(false); zoomAt(zoom.z / 1.4, w / 2, h / 2); }}>−</button>
          <span style={{ fontSize: 12, color: "#9fb0c8", minWidth: 34, textAlign: "center" }}>{zoom.z.toFixed(1)}×</span>
          <button style={mini} onClick={() => { const { w, h } = dims(); setFollowBox(false); zoomAt(zoom.z * 1.4, w / 2, h / 2); }}>+</button>
          <button style={mini} title="Slide left" onClick={() => { const { w } = dims(); setFollowBox(false); setZoom((v) => clampZ({ ...v, x: v.x + w * 0.35 })); }} disabled={zoom.z <= 1}>◀</button>
          <button style={mini} title="Slide right" onClick={() => { const { w } = dims(); setFollowBox(false); setZoom((v) => clampZ({ ...v, x: v.x - w * 0.35 })); }} disabled={zoom.z <= 1}>▶</button>
          <button style={chip(followBox)} disabled={!player} title="Keep the selected player in the middle" onClick={() => setFollowBox((f) => !f)}>Follow player</button>
          <button style={mini} onClick={() => { setFollowBox(false); setZoom({ z: 1, x: 0, y: 0 }); }}>Reset</button>
          <span style={{ fontSize: 11, color: "#9fb0c8" }}>wheel = zoom · drag = slide</span>
        </div>
        </>
      )}
    </div>
  );
}

// ==================================================================== process film
// Runs C:\Tools\video-ai\pose\capture\process_game.py on a whole game (scripts/motion-lab/api.cjs starts it).
// Only recommended films can be started: 720p or 1080p at 60 fps. The rest are listed, greyed, on request.
const fmtDur = (sec) => {
  if (sec == null || !Number.isFinite(sec)) return "—";
  const m = Math.round(sec / 60); if (m < 1) return "under a minute"; if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
};
const STEP_ICON = { done: "✓", running: "●", waiting: "○", skipped: "–", failed: "✕", stopped: "■" };
function JobCard({ job, onStop, onForce }) {
  const run = job.state === "running";
  const done = job.state === "done";
  const color = done ? "#1f9d55" : job.state === "failed" ? "#c0392b" : job.state === "needs-check" ? "#d9822b" : run ? UI_BLUE : "#6b7a90";
  const finish = run && job.etaSec != null ? new Date(Date.now() + job.etaSec * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null;
  const J = job.job || {};
  return (
    <div style={{ ...panel, borderColor: color }}>
      <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
        <b style={{ fontSize: 15 }}>{J.offense} O vs {J.defense}</b>
        <span style={{ color: "#9fb0c8", fontSize: 12 }}>{job.game}{job.plays ? ` · ${job.plays} plays in the film` : ""}{job.batchPlays && J.plays !== "all" ? ` · processing ${job.batchPlays}` : ""}</span>
        <span style={{ marginLeft: "auto", fontWeight: 800, color }}>{done ? "Done" : run ? "Processing" : job.state === "needs-check" ? "Needs a check" : job.state === "failed" ? "Failed" : "Stopped"}</span>
      </div>
      <div style={{ height: 14, background: "#0f1726", borderRadius: 7, overflow: "hidden", border: "1px solid #263247" }}>
        <div style={{ width: `${Math.max(1, job.percent || 0)}%`, height: "100%", background: color, transition: "width 1s" }} />
      </div>
      <div style={{ display: "flex", gap: 14, fontSize: 13, flexWrap: "wrap" }}>
        <span><b>{(job.percent || 0).toFixed(0)}%</b></span>
        {run && <span>About <b>{fmtDur(job.etaSec)}</b> left{finish ? ` · done around ${finish}` : ""}</span>}
        {!run && job.updated && <span style={{ color: "#9fb0c8" }}>last update {new Date(job.updated * 1000).toLocaleString()}</span>}
        {run && <button style={{ ...mini, marginLeft: "auto" }} onClick={() => onStop(job.game)}>■ Stop</button>}
        {!run && !done && <button style={{ ...mini, marginLeft: "auto" }} onClick={() => onForce(job, job.state === "needs-check")}>{job.state === "needs-check" ? "Run anyway" : "Resume"}</button>}
      </div>
      <div style={{ display: "grid", gap: 2 }}>
        {(job.steps || []).map((st) => (
          <div key={st.key} style={{ display: "flex", gap: 8, fontSize: 12, color: st.state === "running" ? "#e8edf5" : "#9fb0c8" }}>
            <span style={{ width: 14, textAlign: "center", color: st.state === "done" ? "#5cb85c" : st.state === "failed" ? "#ff8a8a" : st.state === "running" ? UI_GOLD : "#6b7a90" }}>{STEP_ICON[st.state] || "○"}</span>
            <span style={{ flex: 1 }}>{st.label}{st.state === "running" && st.progress ? ` · ${Math.round(st.progress * 100)}%` : ""}{st.playsDone != null && st.state === "running" ? ` · ${st.playsDone} plays done` : ""}{st.note ? ` · ${st.note}` : ""}{st.failed && st.failed.length ? ` · ${st.failed.length} plays failed` : ""}</span>
            {st.secs != null && <span>{fmtDur(st.secs)}</span>}
          </div>
        ))}
      </div>
      {job.message && <div style={{ fontSize: 12, color: job.state === "needs-check" || job.state === "failed" ? UI_GOLD : "#9fb0c8" }}>{job.message}</div>}
      {done && <div style={{ fontSize: 12, color: "#9fb0c8" }}>The plays are in the Viewer's game list now.</div>}
    </div>
  );
}
function ProcessFilm({ onPlaysChanged }) {
  const [season, setSeason] = useState(2026);
  const [seasons, setSeasons] = useState([2026, 2025]);
  const [films, setFilms] = useState(null);
  const [err, setErr] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [showAll, setShowAll] = useState(false);
  const [edit, setEdit] = useState({});            // file -> { offense, defense, plays }
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const loadFilms = useCallback(() => {
    setFilms(null); setErr(null);
    api(`/api/motion/films?season=${season}`).then((j) => { setFilms(j.films || []); setErr(j.error || null); if (j.seasons) setSeasons(j.seasons); }).catch((e) => setErr(e.message));
  }, [season]);
  const loadJobs = useCallback(() => api("/api/motion/process").then((j) => setJobs(j.jobs || [])).catch(() => {}), []);
  useEffect(() => { loadFilms(); loadJobs(); }, [loadFilms, loadJobs]);
  const running = jobs.find((j) => j.state === "running");
  const wasRunning = useRef(false);
  useEffect(() => {                                  // poll while a job runs; refresh lists when it ends
    if (running) { wasRunning.current = true; const t = setInterval(loadJobs, 3000); return () => clearInterval(t); }
    if (wasRunning.current) { wasRunning.current = false; loadFilms(); onPlaysChanged(); }
    return undefined;
  }, [running, loadJobs, loadFilms, onPlaysChanged]);
  const start = async (body) => {
    setBusy(body.file || body.game); setNote("");
    try { await api("/api/motion/process", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); await loadJobs(); window.scrollTo({ top: 0, behavior: "smooth" }); }
    catch (e) { setNote(e.message); }
    setBusy("");
  };
  const stop = async (game) => { try { await api("/api/motion/process/stop", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ game }) }); } catch (e) { setNote(e.message); } loadJobs(); };
  const resume = (job, force) => { const J = job.job || {}; start({ season: J.year, file: String(J.source || "").split(/[\\/]/).pop(), offense: J.offense, defense: J.defense, plays: J.plays, force: force || J.force, mode: J.mode }); };
  const startAnyway = (f) => {
    if (!window.confirm(`${f.offense} O vs ${f.defense} is ${f.why}.\n\nLow-quality film gave about a third of the clean movement data on the FSU test. Process it anyway?`)) return;
    start({ season, file: f.file, offense: f.offense, defense: f.defense, plays: "all", force: true, mode: "pbp" });
  };
  const seasonBar = (
    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
      <span style={head}>Season</span>
      {seasons.map((y) => <button key={y} style={chip(season === y)} onClick={() => setSeason(y)}>{y}</button>)}
    </div>
  );
  if (err && !films) return <div style={{ display: "grid", gap: 10 }}>{seasonBar}<div style={{ ...panel, color: "#ff8a8a" }}>{err}</div></div>;
  if (!films) return <div style={{ display: "grid", gap: 10 }}>{seasonBar}<div style={{ color: "#9fb0c8" }}>Checking the {season} film folder (the first time reads every file's size + frame rate)…</div></div>;
  const good = films.filter((f) => f.recommended), rest = films.filter((f) => !f.recommended);
  const estimate = (f, plays) => { if (plays === "pbp") return fmtDur(((f.probe && f.probe.duration) || 7200) / 60 * 3 + 300 + 90 + 60 + (f.probe && f.probe.width !== 1280 ? ((f.probe.duration || 7200) / 60) * 9 : 0)); const n = plays === "all" ? 70 : Number(plays); return fmtDur(n * 240 + ((f.probe && f.probe.duration) || 7200) / 60 * 15 + 300 + (f.probe && f.probe.width !== 1280 ? ((f.probe.duration || 7200) / 60) * 9 : 0)); };
  const finished = jobs.filter((j) => j !== running).slice(0, 3);
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ ...panel, gap: 4 }}>
        <div style={head}>Process film → movement data</div>
        <div style={{ fontSize: 13, color: "#c9d4e5" }}>
          Pick a game and press Start. <b>Play by play</b> (the default) only splits the film into plays and locates both cameras (a few minutes) —
          then go through it in ▶ Play by play and only the plays you clip get tracked. <b>Every play</b> tracks the whole game in 3D (hours). Only high-quality films are recommended (720p or 1080p at 60 fps); the 30 fps and small files gave a third of the clean data.
          One film at a time — it uses the whole graphics card, so tagging while it runs is fine but slower. Stopping keeps finished steps; Resume picks up from there.
        </div>
      </div>
      {seasonBar}
      {note && <div style={{ color: UI_GOLD, fontSize: 13 }}>{note}</div>}
      {running && <JobCard job={running} onStop={stop} onForce={resume} />}
      {finished.map((j) => <JobCard key={j.game} job={j} onStop={stop} onForce={resume} />)}
      <div style={panel}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span style={head}>Recommended {season} films ({good.length})</span>
          <button style={{ ...mini, marginLeft: "auto" }} onClick={() => setShowAll((v) => !v)}>{showAll ? "Hide" : "Show"} not recommended ({rest.length})</button>
        </div>
        {!good.length && <div style={{ fontSize: 13, color: "#9fb0c8" }}>No {season} film meets the bar (720p or 1080p at 60 fps). They're all under "Show not recommended", where you can still start one anyway.</div>}
        <div style={{ display: "grid", gap: 6 }}>
          {good.map((f) => {
            const e = edit[f.file] || { offense: f.offense || "", defense: f.defense || "", plays: "pbp" };
            const setE = (patch) => setEdit((m) => ({ ...m, [f.file]: { ...e, ...patch } }));
            return (
              <div key={f.file} style={{ display: "grid", gap: 6, padding: "8px 10px", border: "1px solid #263247", borderRadius: 8, background: f.game ? "#14231c" : "#0f1726" }}>
                <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                  <b>{f.offense || "?"} O vs {f.defense || "?"}</b>{f.note && <span style={{ color: UI_GOLD, fontSize: 12 }}>{f.note}</span>}
                  <span style={{ color: "#9fb0c8", fontSize: 12 }}>{f.week ? `Week ${f.week} · ` : ""}{f.why} · {fmtDur(f.probe && f.probe.duration)} of film · {(f.size / 1e9).toFixed(1)} GB</span>
                  {f.game && <span style={{ marginLeft: "auto", color: "#5cb85c", fontSize: 12, fontWeight: 800 }}>✓ Processed · {f.playFiles} plays</span>}
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  <input autoComplete="off" style={{ ...field, width: 150 }} value={e.offense} title="Offense (CFBD spelling)" onChange={(ev) => setE({ offense: ev.target.value })} />
                  <span style={{ color: "#9fb0c8", fontSize: 12 }}>O vs</span>
                  <input autoComplete="off" style={{ ...field, width: 150 }} value={e.defense} title="Defense (CFBD spelling)" onChange={(ev) => setE({ defense: ev.target.value })} />
                  <select style={field} value={e.plays} onChange={(ev) => setE({ plays: ev.target.value })}>
                    <option value="pbp">Play by play (prep only — you pick the plays)</option>
                    <option value="all">Every play</option>
                    <option value="10">10 plays (spread over the game)</option>
                    <option value="25">25 plays</option>
                  </select>
                  <span style={{ color: "#9fb0c8", fontSize: 12 }}>≈ {estimate(f, e.plays)}</span>
                  <button style={{ ...btn(true), marginLeft: "auto", opacity: running || busy ? 0.5 : 1 }} disabled={!!running || !!busy || !e.offense || !e.defense}
                    onClick={() => start({ season, file: f.file, offense: e.offense.trim(), defense: e.defense.trim(), ...(e.plays === "pbp" ? { plays: "all", mode: "pbp" } : { plays: e.plays }) })}>
                    {busy === f.file ? "Starting…" : f.game ? "Process again / more" : "▶ Start"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        {showAll && (
          <div style={{ display: "grid", gap: 3, marginTop: 6 }}>
            <span style={head}>Not recommended</span>
            {rest.map((f) => (
              <div key={f.file} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, color: "#6b7a90", padding: "3px 6px", borderBottom: "1px solid #1b2538" }}>
                <span style={{ flex: 1 }}>{f.offense || f.file} O vs {f.defense || "?"}{f.note ? ` · ${f.note}` : ""}{f.game ? ` · ✓ processed (${f.playFiles} plays)` : ""}</span><span>{f.why}</span>
                {f.offense && f.defense && <button style={{ ...mini, opacity: running || busy ? 0.5 : 1 }} disabled={!!running || !!busy} onClick={() => startAnyway(f)}>Start anyway</button>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ==================================================================== library
function Library({ store, plays, onOpen, onDelete }) {
  const [pos, setPos] = useState("");
  const [action, setAction] = useState("");
  const [grade, setGrade] = useState("");
  if (!store) return <div style={{ color: "#9fb0c8" }}>Loading…</div>;
  const tags = store.tags.filter((t) => (!pos || t.pos === pos) && (!action || t.action === action) && (!grade || (grade === "none" ? !t.grade : t.grade === grade)));
  const counts = {};
  store.tags.forEach((t) => { counts[t.pos] = (counts[t.pos] || 0) + 1; });
  const actions = Array.from(new Set(store.tags.filter((t) => !pos || t.pos === pos).map((t) => t.action))).sort();
  const playOf = (t) => plays.find((p) => p.game === t.game && p.play === t.play);
  return (
    <div style={panel}>
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
        <span style={head}>Position</span>
        <button style={chip(!pos)} onClick={() => { setPos(""); setAction(""); }}>All ({store.tags.length})</button>
        {store.positions.filter((p) => counts[p]).map((p) => <button key={p} style={chip(pos === p)} onClick={() => { setPos(p); setAction(""); }}>{p} ({counts[p]})</button>)}
      </div>
      {actions.length > 0 && (
        <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
          <span style={head}>Action</span>
          <button style={chip(!action, "#2f7d4a")} onClick={() => setAction("")}>All</button>
          {actions.map((a) => <button key={a} style={chip(action === a, "#2f7d4a")} onClick={() => setAction(a)}>{a}</button>)}
        </div>
      )}
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
        <span style={head}>Grade</span>
        <button style={chip(!grade)} onClick={() => setGrade("")}>Any</button>
        {GRADES.map((g) => <button key={g.key} style={chip(grade === g.key, g.color)} onClick={() => setGrade(g.key)}>{g.key} ({store.tags.filter((t) => t.grade === g.key && (!pos || t.pos === pos) && (!action || t.action === action)).length})</button>)}
        <button style={chip(grade === "none")} onClick={() => setGrade("none")}>Ungraded</button>
      </div>
      {!tags.length && <div style={{ color: "#9fb0c8", fontSize: 13 }}>No tags yet — tag movements in the viewer.</div>}
      <div style={{ display: "grid", gap: 4 }}>
        {tags.slice().reverse().map((t) => {
          const p = playOf(t);
          return (
            <div key={t.id} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, borderBottom: "1px solid #263247", padding: "4px 0" }}>
              <button style={{ ...mini, flex: 1, textAlign: "left" }} onClick={() => onOpen(t)}>
                <b>{t.pos}</b> · {t.action}<GradeBadge g={t.grade} />{t.check ? <span style={{ color: UI_GOLD }}> ⚠ check</span> : null}
                <span style={{ color: "#9fb0c8" }}> · {p ? `${p.offense} O vs ${p.defense}` : t.game} · play {t.play} · {t.who ? `#${t.who.jersey ?? "?"} ${t.who.name}` : `track ${t.pid}`} · {t.whole ? "whole play" : `${((t.f1 - t.f0) / (t.fps || 59.94)).toFixed(2)}s`}{t.note ? ` · ${t.note}` : ""}</span>
              </button>
              <button style={mini} title="Delete tag" onClick={() => onDelete(t.id)}>✕</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
