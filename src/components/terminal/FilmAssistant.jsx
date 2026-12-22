// src/components/terminal/FilmAssistant.jsx — the Scouting Terminal's Film
// Assistant (We-Draft+, user 2026-12-05): the screen beside the film. Pick a
// game; the panel shows both rosters by number (featured players pinned on
// top), each name opens a quick card, and voice runs it hands-on-the-film:
//   push to talk — V (or the mic) while the panel has focus
//   keep listening — the "Hey We-Draft" wake word (utils/voice/localWake.js)
// What it hears (utils/filmAssistant.js parseCommand) saves straight to the
// user's evaluations — game notes for THIS game (the Game Notes tab's
// shape), tags, grades, strengths / weaknesses — or answers with a graphic
// (his game / season / career numbers). Nothing is read out loud.
// "Pop out" floats the panel over the film in Chrome's always-on-top
// window (Document Picture-in-Picture; a plain pop-up elsewhere) — the same
// state, through a portal. At the end: Review — a game note for each
// featured player, prefilled with what was said.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../../firebase";
import { T, Face, GradePill, fmtDate } from "./theme";
import { teamsFromSchools, searchTeams } from "../../utils/terminalTeams";
import {
  GAME_NOTE_MAX_WORDS, GAME_NOTE_TAGS, GRADE_OPTIONS, containsProfanity, editEvalFor, espnHeadshot, gameNoteId, mergeGameNotes,
  loadPositionTraits, restoreEval, statSummary, wordCount,
} from "../../utils/scoutTerminal";
import { ROSTER_SEASON, appendNote, boxLine, buildPeople, loadGameBox, loadRoster, loadTeamGames, parseCommand } from "../../utils/filmAssistant";
import { fetchEspnCareer } from "../PlayerEspnStats";
import { listen } from "../../utils/voice/speech";
import { localWakeListen, canWakeLocally } from "../../utils/voice/localWake";
import { openPipWindow } from "../ScoresWidget";

// 2026: full rosters with numbers. 2025: who played (the box score), no
// numbers — there's no roster data before 2026 (user, 2026-12-05).
const SEASONS = [2026, 2025];
const LS = "st.fa.";
const lsGet = (k, d) => { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch { /* private window */ } };

let teamsP = null;
const loadTeams = () => {
  teamsP ||= getDocs(collection(db, "schools")).then((s) => teamsFromSchools(s.docs.map((d) => d.data()))).catch((e) => { teamsP = null; throw e; });
  return teamsP;
};
const loadTraits = loadPositionTraits;

// ── The floating window ──
function Floating({ win, children }) {
  const [el, setEl] = useState(null);
  useEffect(() => {
    if (!win) return undefined;
    const d = win.document;
    // The terminal's styles (TerminalStyles is a <style> in this document).
    d.head.querySelectorAll("[data-st-pip]").forEach((n) => n.remove());
    document.querySelectorAll("style, link[rel='stylesheet']").forEach((n) => { const c = n.cloneNode(true); c.setAttribute("data-st-pip", ""); d.head.appendChild(c); });
    Object.assign(d.body.style, { margin: "0", background: T.bg, overflow: "auto" });
    d.documentElement.style.background = T.bg;
    const div = d.createElement("div");
    div.className = "st-root";
    div.style.minHeight = "100vh";
    d.body.appendChild(div);
    setEl(div);
    return () => { div.remove(); setEl(null); };
  }, [win]);
  return el ? createPortal(children, el) : null;
}

// ── A stat graphic ──
const SCOPE_LABEL = { game: "This game", season: "Season", career: "Career" };
const KEEP = { passing: ["C/ATT", "CMP", "ATT", "YDS", "TD", "INT", "QBR", "RTG"], rushing: ["CAR", "YDS", "AVG", "TD", "LONG", "LNG"], receiving: ["REC", "YDS", "AVG", "TD", "LONG", "LNG"], defensive: ["TOT", "SOLO", "TFL", "SACKS", "SACK", "PD", "QB HUR"], interceptions: ["INT", "YDS", "TD"] };
const CAT_NAME = { passing: "Passing", rushing: "Rushing", receiving: "Receiving", defensive: "Defense", interceptions: "Interceptions", kicking: "Kicking", punting: "Punting" };
function useStatBlocks(person, scope, game, box) {
  const [blocks, setBlocks] = useState(undefined);
  useEffect(() => {
    let live = true;
    setBlocks(undefined);
    if (!person) return undefined;
    const trim = (cat, labels, stats) => {
      const keep = KEEP[cat];
      const idx = labels.map((l, i) => i).filter((i) => !keep || keep.includes(labels[i]));
      return { cat, name: CAT_NAME[cat] || cat, cells: idx.map((i) => [labels[i], stats[i]]) };
    };
    if (scope === "game") {
      const line = box?.players.get(String(person.cfbd));
      setBlocks(line ? Object.entries(line.cats).filter(([c]) => CAT_NAME[c]).map(([c, x]) => trim(c, x.labels, x.stats)) : []);
      return undefined;
    }
    fetchEspnCareer(person.cfbd).then((j) => {
      if (!live) return;
      const cats = (j?.categories || []).filter((c) => CAT_NAME[c.name] && c.statistics?.length);
      const out = cats.map((c) => {
        if (scope === "career") return c.totals?.length ? trim(c.name, c.labels || [], c.totals) : null;
        const row = c.statistics.find((s) => Number(s.season?.year) === Number(game?.season));
        return row ? trim(c.name, c.labels || [], row.stats || []) : null;
      }).filter(Boolean);
      setBlocks(out);
    }).catch(() => { if (live) setBlocks([]); });
    return () => { live = false; };
  }, [person, scope, game, box]);
  return blocks;
}
function StatGraphic({ person, scope, game, box, teamLogo }) {
  const blocks = useStatBlocks(person, scope, game, box);
  return (
    <div style={{ background: `linear-gradient(160deg, ${T.raised}, ${T.panel})`, borderRadius: 16, padding: 16, boxShadow: `inset 0 0 0 1px ${T.line2}` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <Face src={espnHeadshot(person.cfbd)} logo={teamLogo} name={person.name} size={54} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: T.head, fontSize: 28, lineHeight: 1, letterSpacing: ".02em" }}>{person.name}</div>
          <div style={{ fontSize: 12.5, color: T.dim, marginTop: 4 }}>{person.jersey != null ? `#${person.jersey} · ` : ""}{person.pos} · {person.team}</div>
        </div>
        <span style={{ fontSize: 12, fontWeight: 700, color: T.gold, background: T.goldSoft, borderRadius: 999, padding: "4px 10px", whiteSpace: "nowrap" }}>
          {scope === "season" ? `${game?.season || ""} ${SCOPE_LABEL.season}` : SCOPE_LABEL[scope]}
        </span>
      </div>
      {blocks === undefined && <div className="st-live" style={{ color: T.dim, fontSize: 13, marginTop: 14 }}>Pulling his numbers…</div>}
      {blocks?.length === 0 && <div style={{ color: T.faint, fontSize: 13.5, marginTop: 14 }}>No stats {scope === "game" ? "in this game" : scope === "season" ? `for ${game?.season}` : "on record"}.</div>}
      {blocks?.map((b) => (
        <div key={b.cat} style={{ marginTop: 14 }}>
          <div className="st-label" style={{ fontSize: 11.5, marginBottom: 6 }}>{b.name}</div>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(b.cells.length, 5)}, 1fr)`, gap: 6 }}>
            {b.cells.map(([k, v]) => (
              <div key={k} style={{ background: "rgba(255,255,255,.04)", borderRadius: 10, padding: "8px 4px", textAlign: "center" }}>
                <div style={{ fontFamily: T.head, fontSize: 26, lineHeight: 1 }}>{v === "" || v == null ? "–" : v}</div>
                <div style={{ fontSize: 10.5, color: T.faint, fontWeight: 700, marginTop: 3 }}>{k}</div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Game setup ──
function GamePicker({ onPick, current }) {
  const [teams, setTeams] = useState(null);
  const [text, setText] = useState("");
  const [team, setTeam] = useState(() => lsGet("team", null));
  const [season, setSeason] = useState(() => (SEASONS.includes(lsGet("season", 2026)) ? lsGet("season", 2026) : 2026));
  const [games, setGames] = useState(null);
  useEffect(() => { loadTeams().then(setTeams).catch(() => setTeams([])); }, []);
  useEffect(() => {
    if (!team) return undefined;
    let live = true;
    setGames(null);
    lsSet("team", team); lsSet("season", season);
    loadTeamGames(team.teamId, season).then((g) => { if (live) setGames(g); });
    return () => { live = false; };
  }, [team, season]);
  const found = useMemo(() => (teams && text.trim() ? searchTeams(teams, text).slice(0, 8) : []), [teams, text]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ position: "relative" }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={teams ? "Find a team" : "Loading teams…"} style={{ width: "100%", padding: "11px 14px", fontSize: 15 }} />
        {found.length > 0 && (
          <div style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, right: 0, zIndex: 20, background: T.raised, borderRadius: 12, padding: 6, boxShadow: "0 18px 50px rgba(0,0,0,.5)" }}>
            {found.map((t) => (
              <button key={t.school} type="button" className="st-row" onClick={() => { setTeam({ school: t.school, teamId: String(t.teamId), logo: t.logo }); setText(""); }}
                style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", border: 0, background: "transparent", color: T.text, padding: "8px 10px", borderRadius: 9, textAlign: "left", fontSize: 14 }}>
                {t.logo && <img src={t.logo} alt="" style={{ width: 22, height: 22, objectFit: "contain" }} />}{t.school}<span style={{ color: T.faint, fontSize: 12 }}>{t.conf}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {team && (
        <div className="st-card" style={{ padding: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
            {team.logo && <img src={team.logo} alt="" style={{ width: 30, height: 30, objectFit: "contain" }} />}
            <span style={{ fontFamily: T.head, fontSize: 26, letterSpacing: ".02em" }}>{team.school}</span>
            <div style={{ flex: 1 }} />
            <div className="st-seg">{SEASONS.map((y) => <button key={y} type="button" className={y === season ? "on" : ""} onClick={() => setSeason(y)}>{y}</button>)}</div>
          </div>
          {games === null && <div className="st-live" style={{ color: T.dim, fontSize: 13 }}>Loading games…</div>}
          {games?.length === 0 && <div style={{ color: T.faint, fontSize: 13.5 }}>No games for {season}.</div>}
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {(games || []).map((g) => {
              const on = current?.id === g.id;
              return (
                <button key={g.id} type="button" className="st-row" onClick={() => onPick(g)} style={{ display: "flex", alignItems: "center", gap: 10, border: 0, borderRadius: 10, padding: "9px 10px", background: on ? T.goldSoft : "transparent", color: T.text, textAlign: "left" }}>
                  <span style={{ width: 64, fontSize: 12, color: T.faint, whiteSpace: "pre-line" }}>{fmtDate(g.dateMs)}{g.week ? `\nWk ${g.week}` : ""}</span>
                  {g.teams.map((t, i) => (
                    <React.Fragment key={t.id}>
                      {i === 1 && <span style={{ color: T.faint, fontSize: 12 }}>@</span>}
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flex: 1, minWidth: 0, fontWeight: t.winner ? 700 : 500, color: t.winner || !g.done ? T.text : T.dim }}>
                        {t.logo && <img src={t.logo} alt="" style={{ width: 20, height: 20, objectFit: "contain" }} />}
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 13.5 }}>{t.rank ? `${t.rank} ` : ""}{t.short}</span>
                        {g.done && <b style={{ marginLeft: "auto", fontSize: 14 }}>{t.score}</b>}
                      </span>
                    </React.Fragment>
                  ))}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Review: a game note for each featured player ──
function ReviewRow({ person, existing, onSave, teamLogo, line }) {
  const [tag, setTag] = useState(existing?.tag || "");
  const [text, setText] = useState(existing?.note || "");
  const [saving, setSaving] = useState(false);
  useEffect(() => { setTag(existing?.tag || ""); setText(existing?.note || ""); }, [existing?.tag, existing?.note]);
  const words = wordCount(text);
  const changed = (existing?.note || "") !== text || (existing?.tag || "") !== tag;
  return (
    <div className="st-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <Face src={espnHeadshot(person.cfbd)} logo={teamLogo} name={person.name} size={44} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>{person.jersey != null ? <span style={{ color: T.gold }}>#{person.jersey} </span> : null}{person.name}</div>
          <div style={{ fontSize: 12.5, color: T.dim }}>{person.pos} · {person.team}{line ? ` · ${line}` : ""}</div>
        </div>
        {existing && !changed && <span style={{ fontSize: 12, color: T.green }}>Saved</span>}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {GAME_NOTE_TAGS.map((t) => {
          const on = tag === t.key;
          return <button key={t.key} type="button" className="st-chip" onClick={() => setTag(on ? "" : t.key)} style={on ? { background: t.color, color: "#0b0f19", fontWeight: 700 } : undefined}><span style={{ width: 7, height: 7, borderRadius: 7, background: on ? "#0b0f19" : t.color }} />{t.key}</button>;
        })}
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder={`How did he play? Up to ${GAME_NOTE_MAX_WORDS} words.`} style={{ width: "100%", padding: "12px 14px", fontSize: 14.5 }} />
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <button type="button" className="st-btn st-btn-gold" disabled={saving || words > GAME_NOTE_MAX_WORDS || (!changed && !!existing)}
          onClick={async () => { setSaving(true); await onSave(person, { tag, note: text.trim() }); setSaving(false); }}>
          {saving ? "Saving…" : existing ? "Update note" : text.trim() ? "Save note" : "Mark as watched"}
        </button>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 12.5, color: words > GAME_NOTE_MAX_WORDS ? T.red : T.faint }}>{words} / {GAME_NOTE_MAX_WORDS}</span>
      </div>
    </div>
  );
}

// ── The assistant ──
/**
 * uid, myEvals; rowFor(person) → a row for loadPlayer; keyForRosterRow(row) → key;
 * onEval(key, data | null) after a save; onScout(key) opens Scout mode.
 */
export default function FilmAssistant({ uid, myEvals, rowFor, keyForRosterRow, onEval, onScout, wide, roomy }) {
  const [game, setGame] = useState(() => lsGet("game", null));
  const [picking, setPicking] = useState(!lsGet("game", null));
  const [rosters, setRosters] = useState({});
  const [box, setBox] = useState(null);
  const [wdSlug, setWdSlug] = useState(undefined); // undefined while looking it up
  const [featured, setFeatured] = useState([]);
  const [view, setView] = useState("rosters"); // rosters | review
  const [teamTab, setTeamTab] = useState("all");
  const [q, setQ] = useState("");
  const [card, setCard] = useState(null); // { key, where: "main" | "pip" } — the card opens in the window it was asked from
  const [reply, setReply] = useState(null); // { kind, … } the latest answer
  const [notes, setNotes] = useState({}); // key → this game's note (loaded / saved here)
  const [pip, setPip] = useState(null);
  const [talking, setTalking] = useState(false);
  const [interim, setInterim] = useState("");
  const [keepOn, setKeepOn] = useState(() => lsGet("keep", false));
  const [wakeState, setWakeState] = useState("");
  const [traits, setTraits] = useState({});
  const current = useRef(null); // the last player named
  const pipRef = useRef(null);
  const stopRef = useRef(null);

  // The game's people.
  useEffect(() => {
    if (!game) return undefined;
    let live = true;
    lsSet("game", game);
    setRosters({}); setBox(null); setWdSlug(undefined); setNotes({}); setReply(null); setCard(null);
    setFeatured(lsGet(`feat.${game.id}`, []));
    Promise.all(game.teams.map((t) => loadRoster(t.id).then((r) => [t.id, r]))).then((pairs) => { if (live) setRosters(Object.fromEntries(pairs)); });
    loadGameBox(game.id).then((b) => { if (live) setBox(b); });
    getDocs(query(collection(db, "schedule26"), where("CFBDGameId", "==", Number(game.id)))).then((s) => { if (live) setWdSlug(s.docs[0]?.data()?.Slug || null); }).catch(() => { if (live) setWdSlug(null); });
    return () => { live = false; };
  }, [game]);
  useEffect(() => { if (game) lsSet(`feat.${game.id}`, featured); }, [featured, game]);
  const people = useMemo(() => (game ? buildPeople(game, rosters, box, keyForRosterRow) : []), [game, rosters, box, keyForRosterRow]);
  const byKey = useMemo(() => new Map(people.map((p) => [p.key, p])), [people]);
  const teamOf = (p) => game?.teams.find((t) => t.id === p.teamId);
  // Traits for the positions on the field (strength / weakness by voice).
  useEffect(() => {
    const pos = [...new Set(people.map((p) => p.pos).filter(Boolean))];
    Promise.all(pos.map((x) => loadTraits(x).then((l) => [x, l]))).then((pairs) => setTraits(Object.fromEntries(pairs)));
  }, [people]);

  // The note's game id (gameNoteId): the We-Draft game slug when it's on our schedule.
  const noteGame = useMemo(() => (game ? { id: game.id, wdSlug: wdSlug || null } : null), [game, wdSlug]);
  const noteFor = (person) => notes[person.key];
  const say = (r) => setReply({ at: Date.now(), ...r });

  // Save an edit to his evaluation; the reply carries an Undo.
  const edit = useCallback(async (person, fn, msg) => {
    try {
      const { p, prev, data } = await editEvalFor(uid, rowFor(person), fn);
      onEval(p.key, data);
      const own = (data.gameNotes || []).find((n) => n.gameId === gameNoteId(noteGame));
      setNotes((m) => ({ ...m, [person.key]: own || null }));
      say({ kind: "saved", person, msg, undo: async () => {
        const back = await restoreEval(uid, p, prev, data);
        onEval(p.key, back);
        const o = (back?.gameNotes || []).find((n) => n.gameId === gameNoteId(noteGame));
        setNotes((m) => ({ ...m, [person.key]: o || null }));
        say({ kind: "info", msg: `Undone — ${person.name}` });
      } });
    } catch (e) { console.error(e); say({ kind: "error", msg: "Couldn't save that. Try again." }); }
  }, [uid, rowFor, onEval, noteGame]); // eslint-disable-line react-hooks/exhaustive-deps

  const gameNoteBase = (person) => {
    const opp = game.teams.find((t) => t.id !== person.teamId);
    return { gameId: gameNoteId(noteGame), cfbdGameId: Number(game.id) || null, opponent: opp?.short || opp?.name || "", dateMs: game.dateMs || 0 };
  };
  const writeNote = (person, patch, msg) => (wdSlug === undefined ? (say({ kind: "error", msg: "Still loading the game — try again in a second." }), Promise.resolve()) : edit(person, (ev) => {
    const had = (ev.gameNotes || []).find((n) => n.gameId === gameNoteId(noteGame));
    const next = { ...gameNoteBase(person), tag: had?.tag || "", note: had?.note || "", ...patch(had || {}) };
    return { ...ev, gameNotes: mergeGameNotes((ev.gameNotes || []).filter((n) => n.gameId !== next.gameId), [next]) };
  }, msg));

  // One heard phrase → an action.
  const handle = useCallback((text) => {
    const cmd = parseCommand(text, people, { current: current.current, featured, traitsOf: (k) => traits[byKey.get(k)?.pos] || [] });
    const person = cmd.key ? byKey.get(cmd.key) : null;
    if (person) current.current = person.key;
    if (cmd.options?.length) { say({ kind: "which", heard: cmd.heard, options: cmd.options }); return; }
    const needWho = () => say({ kind: "error", heard: cmd.heard, msg: "Who? Say his name or number first." });
    switch (cmd.kind) {
      case "review": setView("review"); say({ kind: "info", heard: cmd.heard, msg: "Review — a note for each featured player." }); return;
      case "feature": if (!person) return needWho(); setFeatured((f) => (f.includes(person.key) ? f : [...f, person.key])); say({ kind: "info", heard: cmd.heard, msg: `★ Featured ${person.name}` }); return;
      case "unfeature": if (!person) return needWho(); setFeatured((f) => f.filter((k) => k !== person.key)); say({ kind: "info", heard: cmd.heard, msg: `Unpinned ${person.name}` }); return;
      case "open": if (!person) return needWho(); setCard({ key: person.key, where: pipRef.current ? "pip" : "main" }); say(null); return;
      case "stats": if (!person) return needWho(); say({ kind: "stats", heard: cmd.heard, person, scope: cmd.scope }); return;
      case "note":
        if (!person) return needWho();
        if (!cmd.text) { say({ kind: "error", heard: cmd.heard, msg: "What's the note?" }); return; }
        if (containsProfanity(cmd.text)) { say({ kind: "error", heard: cmd.heard, msg: "That note has language we can't save." }); return; }
        writeNote(person, (had) => ({ note: appendNote(had.note, cmd.text) }), `Note on ${person.name}: “${cmd.text}”`);
        return;
      case "tag":
        if (!person) return needWho();
        writeNote(person, (had) => ({ tag: cmd.tag, ...(cmd.text ? { note: appendNote(had.note, cmd.text) } : {}) }), `${person.name} · ${cmd.tag} game${cmd.text ? ` — “${cmd.text}”` : ""}`);
        return;
      case "grade":
        if (!person) return needWho();
        edit(person, (ev) => ({ ...ev, grade: cmd.grade }), `${person.name} graded ${cmd.grade}`);
        return;
      case "strength":
      case "weakness": {
        if (!person) return needWho();
        if (!cmd.trait) { say({ kind: "error", heard: cmd.heard, msg: `Didn't catch a ${person.pos || ""} trait in “${cmd.said || ""}”.` }); return; }
        const side = cmd.kind === "strength" ? "strengths" : "weaknesses";
        const other = side === "strengths" ? "weaknesses" : "strengths";
        edit(person, (ev) => {
          const list = (ev[side] || []).filter((t) => t !== cmd.trait);
          return { ...ev, [side]: [...list, cmd.trait].slice(-5), [other]: (ev[other] || []).filter((t) => t !== cmd.trait) };
        }, `${person.name} · ${cmd.kind}: ${cmd.trait}`);
        return;
      }
      default: say({ kind: "error", heard: cmd.heard, msg: "Didn't get that. Try “note Smith …”, “Smith second round”, “Smith stats”." });
    }
  }, [people, featured, traits, byKey, edit]); // eslint-disable-line react-hooks/exhaustive-deps
  const handleRef = useRef(handle);
  handleRef.current = handle;

  // Push to talk (V / the mic): one phrase.
  const talk = useCallback(() => {
    if (stopRef.current) { stopRef.current(); stopRef.current = null; setTalking(false); return; }
    setTalking(true); setInterim("");
    stopRef.current = listen({
      interim: (t) => setInterim(t),
      final: (t) => { setInterim(""); if (t.trim()) handleRef.current(t); },
      end: () => { stopRef.current = null; setTalking(false); setInterim(""); },
      error: (code) => { stopRef.current = null; setTalking(false); if (code === "unsupported") say({ kind: "error", msg: "Voice needs Chrome or Edge." }); },
    });
  }, []);
  useEffect(() => () => stopRef.current?.(), []);
  // Keep listening: the wake word.
  useEffect(() => {
    lsSet("keep", keepOn);
    if (!keepOn || !game) { setWakeState(""); return undefined; }
    if (!canWakeLocally()) { setWakeState("unsupported"); return undefined; }
    const h = localWakeListen({
      wake: () => { setWakeState("heard"); setInterim(""); },
      question: (t) => { setWakeState("standby"); handleRef.current(t); },
      heard: (t) => setInterim(t),
      unsupported: () => setWakeState("unsupported"),
      state: (s) => setWakeState(s),
    }, () => !!stopRef.current);
    return () => h?.stop?.();
  }, [keepOn, game]);
  // V in this window and the floating one.
  useEffect(() => {
    const onKey = (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target?.tagName)) return;
      if (e.key === "v" || e.key === "V") { e.preventDefault(); talk(); }
      if (e.key === "Escape") { setCard(null); setReply(null); }
    };
    window.addEventListener("keydown", onKey);
    pip?.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); pip?.removeEventListener("keydown", onKey); };
  }, [talk, pip]);

  // Pop out / back in.
  const popOut = async () => {
    if (pip) { pip.close(); setPip(null); return; }
    let w = await openPipWindow({ width: 440, height: 760, title: "Film Assistant · We-Draft+", scroll: true });
    if (!w) {
      w = window.open("", "wd-film-assistant", "width=460,height=800");
      if (w) { w.document.title = "Film Assistant · We-Draft+"; w.document.body.innerHTML = ""; }
    }
    if (!w) { say({ kind: "error", msg: "Your browser blocked the pop-out." }); return; }
    w.addEventListener("pagehide", () => setPip(null));
    setPip(w);
  };
  useEffect(() => { pipRef.current = pip; return () => { try { pip?.close(); } catch { /* gone */ } }; }, [pip]);

  // Review: load each featured player's note for this game.
  useEffect(() => {
    if (view !== "review" || !game) return;
    featured.forEach((k) => {
      if (k in notes) return;
      const ev = myEvals[k];
      setNotes((m) => ({ ...m, [k]: (ev?.gameNotes || []).find((n) => n.gameId === gameNoteId(noteGame)) || null }));
    });
  }, [view, featured, game, myEvals, noteGame]); // eslint-disable-line react-hooks/exhaustive-deps

  if (picking || !game) {
    return (
      <div style={{ maxWidth: 760, display: "flex", flexDirection: "column", gap: 16 }}>
        <div>
          <div style={{ fontFamily: T.head, fontSize: 40, lineHeight: 1 }}>Film Assistant</div>
          <p style={{ color: T.dim, fontSize: 15, lineHeight: 1.6, margin: "10px 0 0", maxWidth: 620 }}>
            Pick the game you're watching. You'll get both rosters by number, a card for anyone you click, and a voice that saves your notes and grades while the film runs. Pop it out to float it over the film.
          </p>
        </div>
        <GamePicker current={game} onPick={(g) => { setGame(g); setPicking(false); setView("rosters"); }} />
        {game && <button type="button" className="st-btn" style={{ alignSelf: "flex-start" }} onClick={() => setPicking(false)}>Back to {game.teams.map((t) => t.short).join(" @ ")}</button>}
      </div>
    );
  }

  // ── The panel (here or floating) ──
  const featuredPeople = featured.map((k) => byKey.get(k)).filter(Boolean);
  const s = q.trim().toLowerCase();
  const match = (p) => !s || String(p.jersey) === s || `${p.name} ${p.pos}`.toLowerCase().includes(s);
  const numbered = Number(game.season) === ROSTER_SEASON;
  const sortNum = (a, b) => (Number(a.jersey ?? 999) - Number(b.jersey ?? 999)) || a.last.localeCompare(b.last);
  const shownTeams = teamTab === "all" ? game.teams : game.teams.filter((t) => t.id === teamTab);
  const cardP = card ? byKey.get(card.key) : null;
  const toggleFeat = (k) => setFeatured((f) => (f.includes(k) ? f.filter((x) => x !== k) : [...f, k]));
  const row = (p, pinned = false, where = "main") => {
    const line = boxLine(box?.players.get(String(p.cfbd)));
    const feat = featured.includes(p.key);
    return (
      <div key={`${pinned ? "f" : "r"}-${p.key}`} className="st-row" style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 8px", borderRadius: 10, background: pinned ? "rgba(246,162,29,.06)" : "transparent" }}>
        {numbered
          ? <span style={{ width: 40, textAlign: "right", fontFamily: T.head, fontSize: 24, lineHeight: 1, color: T.gold }}>{p.jersey ?? "–"}</span>
          : <span style={{ width: 40, textAlign: "right", fontSize: 12, fontWeight: 700, color: T.faint }}>{p.pos || "–"}</span>}
        <button type="button" onClick={() => setCard({ key: p.key, where })} style={{ flex: 1, minWidth: 0, border: 0, background: "transparent", color: T.text, textAlign: "left", padding: 0 }}>
          <div style={{ fontWeight: 650, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name} <span style={{ color: T.faint, fontWeight: 500, fontSize: 12 }}>{p.pos}{pinned ? ` · ${teamOf(p)?.abbr || p.team}` : ""}</span></div>
          {line && <div style={{ fontSize: 12, color: T.str, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{line}</div>}
        </button>
        <GradePill grade={myEvals[p.key]?.grade} size="sm" />
        <button type="button" onClick={() => toggleFeat(p.key)} title={feat ? "Unpin" : "Feature — pin to the top"} className="st-btn st-btn-ghost" style={{ minHeight: 30, padding: "0 8px", color: feat ? T.gold : T.faint, fontSize: 16 }}>{feat ? "★" : "☆"}</button>
      </div>
    );
  };

  const replyCard = reply && (
    <div style={{ position: "relative" }}>
      {reply.heard && <div style={{ fontSize: 12, color: T.faint, marginBottom: 6 }}>🎙 “{reply.heard}”</div>}
      {reply.kind === "stats" ? <StatGraphic person={reply.person} scope={reply.scope} game={game} box={box} teamLogo={teamOf(reply.person)?.logo} />
        : reply.kind === "which" ? (
          <div className="st-card" style={{ padding: 12 }}>
            <div style={{ fontSize: 13.5, marginBottom: 8 }}>Which one?</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {reply.options.map((k) => { const p = byKey.get(k); return p && <button key={k} type="button" className="st-chip" onClick={() => { current.current = k; setCard({ key: k, where: pip ? "pip" : "main" }); setReply(null); }}>#{p.jersey} {p.name} · {teamOf(p)?.abbr}</button>; })}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 10, borderRadius: 12, padding: "10px 14px", fontSize: 13.5,
            background: reply.kind === "error" ? "rgba(255,189,122,.12)" : reply.kind === "saved" ? "rgba(52,194,122,.12)" : T.panel2,
            color: reply.kind === "error" ? T.weak : T.text }}>
            {reply.kind === "saved" && <span style={{ color: T.green, fontWeight: 800 }}>✓</span>}
            <span style={{ flex: 1 }}>{reply.msg}</span>
            {reply.undo && <button type="button" className="st-btn st-btn-ghost" style={{ minHeight: 28, padding: "0 8px" }} onClick={reply.undo}>Undo</button>}
          </div>
        )}
      <button type="button" aria-label="Dismiss" onClick={() => setReply(null)} className="st-btn st-btn-ghost" style={{ position: "absolute", top: reply.heard ? 18 : -4, right: -4, minHeight: 24, padding: "0 6px", fontSize: 12 }}>✕</button>
    </div>
  );

  const quickCard = (where) => cardP && card.where === where && (() => {
    const t = teamOf(cardP);
    const ev = myEvals[cardP.key];
    const n = noteFor(cardP) ?? (ev?.gameNotes || []).find((x) => x.gameId === gameNoteId(noteGame));
    return (
      // Centered over the panel (the terminal has no site navbar).
      <div onClick={() => setCard(null)} style={{ position: "fixed", inset: 0, zIndex: 2000, background: "rgba(3,5,10,.6)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
        <div onClick={(e) => e.stopPropagation()} role="dialog" style={{ width: "min(440px, 100%)", maxHeight: "100%", overflowY: "auto", background: T.panel, borderRadius: 18, padding: 16, boxShadow: "0 24px 70px rgba(0,0,0,.6)", display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <Face src={espnHeadshot(cardP.cfbd)} logo={t?.logo} name={cardP.name} size={62} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: T.head, fontSize: 30, lineHeight: 0.95, letterSpacing: ".02em" }}>{cardP.name}</div>
              <div style={{ fontSize: 12.5, color: T.dim, marginTop: 4 }}>{cardP.jersey != null ? `#${cardP.jersey} · ` : ""}{cardP.pos} · {t?.short || cardP.team}</div>
            </div>
            <button type="button" className="st-btn st-btn-ghost" onClick={() => setCard(null)} style={{ minHeight: 30, padding: "0 8px", alignSelf: "flex-start" }}>✕</button>
          </div>
          <div style={{ fontSize: 13, color: T.dim }}>
            <div><span className="st-label">This game </span>{boxLine(box?.players.get(String(cardP.cfbd))) || "—"}</div>
            {statSummary(cardP.s) && <div style={{ marginTop: 4 }}><span className="st-label">Season </span>{statSummary(cardP.s)}</div>}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="st-label">My grade</span>
            <select value={ev?.grade || ""} onChange={(e) => edit(cardP, (x) => ({ ...x, grade: e.target.value }), `${cardP.name} graded ${e.target.value || "—"}`)} style={{ flex: 1, padding: "7px 10px", fontSize: 13.5 }}>
              <option value="">Not graded</option>
              {GRADE_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <div>
            <div className="st-label" style={{ marginBottom: 6 }}>This game</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {GAME_NOTE_TAGS.map((x) => {
                const on = n?.tag === x.key;
                return <button key={x.key} type="button" className="st-chip" onClick={() => writeNote(cardP, () => ({ tag: on ? "" : x.key }), `${cardP.name} · ${on ? "tag cleared" : `${x.key} game`}`)} style={on ? { background: x.color, color: "#0b0f19", fontWeight: 700 } : undefined}>{x.key}</button>;
              })}
            </div>
            {n?.note && <div style={{ fontSize: 13.5, color: T.dim, whiteSpace: "pre-wrap", lineHeight: 1.55, marginTop: 8, background: T.panel2, borderRadius: 10, padding: "8px 10px" }}>{n.note}</div>}
            <QuickNote onAdd={(text) => writeNote(cardP, (had) => ({ note: appendNote(had.note, text) }), `Note on ${cardP.name}`)} />
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {["game", "season", "career"].map((sc) => <button key={sc} type="button" className="st-btn" onClick={() => { say({ kind: "stats", person: cardP, scope: sc }); setCard(null); }}>{SCOPE_LABEL[sc]} stats</button>)}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="st-btn" style={{ flex: 1, color: featured.includes(cardP.key) ? T.gold : undefined }} onClick={() => toggleFeat(cardP.key)}>{featured.includes(cardP.key) ? "★ Featured" : "☆ Feature"}</button>
            <button type="button" className="st-btn st-btn-gold" style={{ flex: 1 }} onClick={() => onScout(cardP.key)}>Open in Scout</button>
          </div>
        </div>
      </div>
    );
  })();

  const voiceBar = (
    <div style={{ display: "flex", alignItems: "center", gap: 8, background: T.panel, borderRadius: 14, padding: "8px 10px" }}>
      <button type="button" onClick={talk} className="st-btn" style={{ background: talking ? T.gold : undefined, color: talking ? "#1a1100" : undefined, minWidth: 92 }}>
        {talking ? "● Listening" : <>🎙 Talk <span className="st-kbd">V</span></>}
      </button>
      <div style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: interim ? T.text : T.faint, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {interim || (keepOn ? (wakeState === "loading" ? "Loading the wake word…" : wakeState === "needs-tap" ? "Click here once to start the mic" : wakeState === "unsupported" ? "Hands-free needs Chrome" : wakeState === "heard" ? "Go ahead…" : "Say “Hey We-Draft…”") : "Click here, then V to talk")}
      </div>
      <label title="Listen for “Hey We-Draft” the whole game" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: keepOn ? T.gold : T.dim, cursor: "pointer", whiteSpace: "nowrap" }}>
        <input type="checkbox" checked={keepOn} onChange={(e) => setKeepOn(e.target.checked)} style={{ accentColor: T.gold }} />Keep listening
      </label>
    </div>
  );

  const final = game.teams;
  // The panel. "pip" = the floating window (one narrow column); "main" = this
  // page, which keeps the full view while it floats — on a wide screen the
  // rosters take the width and the voice / answers / featured sit on the right.
  const panelFor = (where) => {
    const side = where === "main" && roomy;
    const scoreBar = (
      <div style={{ display: "flex", alignItems: "center", gap: 10, background: T.panel, borderRadius: 14, padding: "10px 12px" }}>
        {final.map((t, i) => (
          <React.Fragment key={t.id}>
            {i === 1 && <span style={{ color: T.faint, fontSize: 12 }}>@</span>}
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flex: 1, minWidth: 0 }}>
              {t.logo && <img src={t.logo} alt="" style={{ width: 26, height: 26, objectFit: "contain" }} />}
              <span style={{ fontWeight: 700, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.short}</span>
              {game.done && <span style={{ fontFamily: T.head, fontSize: 24, marginLeft: "auto", color: t.winner ? T.text : T.dim }}>{t.score}</span>}
            </span>
          </React.Fragment>
        ))}
      </div>
    );
    const tabsRow = (
      <div style={{ display: "flex", gap: 6 }}>
        <div className="st-seg" style={{ flex: 1, display: "flex" }}>
          <button type="button" className={view === "rosters" ? "on" : ""} style={{ flex: 1 }} onClick={() => setView("rosters")}>Rosters</button>
          <button type="button" className={view === "review" ? "on" : ""} style={{ flex: 1 }} onClick={() => setView("review")}>Review{featured.length ? ` · ${featured.length}` : ""}</button>
        </div>
        <button type="button" className="st-btn" onClick={popOut} title={pip ? "Put it back in the page" : "Float it over your film"}>{pip ? "✕ Close pop-out" : "⧉ Pop out"}</button>
      </div>
    );
    const featuredBlock = (
      <>
          {featuredPeople.length > 0 && (
            <div style={{ background: T.panel, borderRadius: 14, padding: 6 }}>
              <div className="st-label" style={{ padding: "4px 8px 2px", color: T.gold, fontSize: 11.5 }}>★ Featured</div>
              {featuredPeople.map((p) => row(p, true, where))}
            </div>
          )}
      </>
    );
    const teamsBlock = (
      <>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <div className="st-seg">
              <button type="button" className={teamTab === "all" ? "on" : ""} onClick={() => setTeamTab("all")}>Both</button>
              {game.teams.map((t) => <button key={t.id} type="button" className={teamTab === t.id ? "on" : ""} onClick={() => setTeamTab(t.id)}>{t.abbr || t.short}</button>)}
            </div>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={numbered ? "# or name" : "Name"} style={{ flex: 1, minWidth: 0, padding: "8px 10px", fontSize: 13.5 }} />
          </div>
          {!numbered && <div style={{ fontSize: 12.5, color: T.faint, padding: "0 4px" }}>{game.season} game — the players who show up in its box score, without numbers (full rosters with numbers start in {ROSTER_SEASON}).</div>}
          {!people.length && (numbered || !box
            ? <div className="st-live" style={{ color: T.dim, fontSize: 13, padding: 8 }}>Loading rosters…</div>
            : <div style={{ color: T.faint, fontSize: 13, padding: 8 }}>No box score for this game.</div>)}
          <div style={{ display: "grid", gridTemplateColumns: where === "main" && wide && shownTeams.length > 1 ? "1fr 1fr" : "1fr", gap: 10, alignItems: "start" }}>
            {shownTeams.map((t) => {
              const list = people.filter((p) => p.teamId === t.id && match(p)).sort(sortNum);
              return (
                <div key={t.id} style={{ background: T.panel, borderRadius: 14, padding: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px" }}>
                    {t.logo && <img src={t.logo} alt="" style={{ width: 20, height: 20, objectFit: "contain" }} />}
                    <span style={{ fontWeight: 700, fontSize: 13.5 }}>{t.short}</span><span style={{ color: T.faint, fontSize: 12 }}>{list.length}</span>
                  </div>
                  {list.map((p) => row(p, false, where))}
                </div>
              );
            })}
          </div>
      </>
    );
    const reviewBlock = (
      <>
      {view === "review" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {!featuredPeople.length && <div className="st-card" style={{ color: T.dim, fontSize: 14 }}>Feature (☆) the players you watched — each gets a game note here.</div>}
          {featuredPeople.map((p) => (
            <ReviewRow key={p.key} person={p} teamLogo={teamOf(p)?.logo} line={boxLine(box?.players.get(String(p.cfbd)))}
              existing={noteFor(p) ?? (myEvals[p.key]?.gameNotes || []).find((n) => n.gameId === gameNoteId(noteGame))}
              onSave={(person, { tag, note }) => {
                if (note && containsProfanity(note)) { say({ kind: "error", msg: "That note has language we can't save." }); return Promise.resolve(); }
                return writeNote(person, () => ({ tag, note }), `Game note saved — ${person.name}`);
              }} />
          ))}
        </div>
      )}
      </>
    );
    if (side) {
      return (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 420px", gap: 16, alignItems: "start" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
            {scoreBar}
            {view === "rosters" ? teamsBlock : reviewBlock}
          </div>
          <div className="st-scroll" style={{ position: "sticky", top: "calc(var(--wd-nav-offset, 66px) + 16px)", maxHeight: "calc(100vh - 100px)", display: "flex", flexDirection: "column", gap: 10 }}>
            {tabsRow}
            {voiceBar}
            {replyCard}
            {featuredBlock}
          </div>
          {quickCard(where)}
        </div>
      );
    }
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: where === "pip" ? 12 : 0 }}>
        {scoreBar}
        {tabsRow}
        {voiceBar}
        {replyCard}
        {view === "rosters" ? <>{featuredBlock}{teamsBlock}</> : reviewBlock}
        {quickCard(where)}
      </div>
    );
  };

  return (
    <div style={{ maxWidth: wide ? "none" : 560 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
        <span style={{ fontFamily: T.head, fontSize: 30, letterSpacing: ".02em" }}>Film Assistant</span>
        <span style={{ color: T.faint, fontSize: 13 }}>{fmtDate(game.dateMs, { month: "short", day: "numeric", year: "numeric" })}{game.label ? ` · ${game.label}` : ""}</span>
        <div style={{ flex: 1 }} />
        <button type="button" className="st-btn" onClick={() => setPicking(true)}>Change game</button>
      </div>
      {panelFor("main")}
      {pip && <Floating win={pip}>{panelFor("pip")}</Floating>}
      <div style={{ fontSize: 12.5, color: T.faint, lineHeight: 1.7, marginTop: 16 }}>
        Try: “note Smith beat the corner off the line” · “Smith great” · “Smith second round” · “strength ball skills” · “feature number 12” · “how did Smith do” · “Smith season stats” · “career stats for Smith” · “review”
      </div>
    </div>
  );
}

function QuickNote({ onAdd }) {
  const [t, setT] = useState("");
  const add = () => { if (t.trim()) { onAdd(t.trim()); setT(""); } };
  return (
    <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
      <input value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} placeholder="Add a line to his game note" style={{ flex: 1, minWidth: 0, padding: "8px 10px", fontSize: 13.5 }} />
      <button type="button" className="st-btn" disabled={!t.trim()} onClick={add}>Add</button>
    </div>
  );
}
