// src/components/classBreakdown/CollegeFilm.jsx
//
// College film for the Recruiting Wrap-Up EDIT (user, 2026-12-03: "when editing
// class breakdowns, i also want it to be easy to drop in college film"): the
// Film Manager library's plays (filmPlays — cut from the college games on this
// computer), found two ways —
//   {School} games   the plays cut from that school's games
//   A player         anyone tagged in the library (search by name)
// — each with ▶ (a look, from the game file) and "Drop at playhead"; a play can
// also be dragged onto the video's timeline (dataTransfer "application/x-wd-play").
// The parent places it (ClassStudio: it takes the film window for its length).
import { useEffect, useMemo, useRef, useState } from "react";
import { filmPeople, gamesByIds, LABEL_COLORS, listGames, playsForGame, playsForPlayer } from "../../utils/film/data";
import { clipFile, gameFile } from "../../utils/film/library";
import { cfbdTeam, filmName } from "../../utils/film/schedule";

const UI_BLUE = "#0055a5";
const btn = (primary) => ({ border: `1px solid ${primary ? UI_BLUE : "#cfd7e3"}`, background: primary ? UI_BLUE : "#fff", color: primary ? "#fff" : "#1d2433", borderRadius: 8, padding: "6px 12px", fontWeight: 800, fontSize: 13, cursor: "pointer" });
const mini = { ...btn(false), padding: "2px 7px", fontSize: 11 };
const head = { fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#5b6b84" };
const box = { display: "grid", gap: 8, padding: 12, border: "1px solid #e3e8ef", borderRadius: 10, background: "#fff" };
const secs = (s) => `${Math.round(Math.max(0, s) * 10) / 10}s`;
const low = (s) => String(cfbdTeam(s || "")).toLowerCase();

export const PLAY_MIME = "application/x-wd-play";

/** props: school, root, access ("granted" to load film), onAllowFolder, onDrop({ play, game }), canDrop, playhead (seconds, for the button's label) */
export default function CollegeFilm({ school, root, access, onAllowFolder, onDrop, canDrop, playhead = 0 }) {
  const [mode, setMode] = useState("school"); // school | player
  const [games, setGames] = useState(null); // the school's games
  const [gameId, setGameId] = useState("");
  const [people, setPeople] = useState(null);
  const [q, setQ] = useState("");
  const [who, setWho] = useState(null); // a person
  const [plays, setPlays] = useState(null);
  const [gmap, setGmap] = useState({}); // gameId → game
  const [msg, setMsg] = useState("");

  // The school's games (once).
  useEffect(() => {
    if (mode !== "school" || games) return undefined;
    let c = false;
    listGames().then((gs) => {
      if (c) return;
      const me = low(school);
      const mine = gs.filter((g) => [g.offense, g.defense, g.home, g.away].some((t) => t && low(t) === me))
        .sort((a, b) => String(b.date || b.season || "").localeCompare(String(a.date || a.season || "")));
      setGames(mine);
      setGmap((m) => ({ ...m, ...Object.fromEntries(mine.map((g) => [g.id, g])) }));
    }).catch((e) => { if (!c) { setGames([]); setMsg(e.message); } });
    return () => { c = true; };
  }, [mode, school, games]);
  // Everyone with film (for the search).
  useEffect(() => {
    if (mode !== "player" || people) return undefined;
    let c = false;
    filmPeople().then((ps) => { if (!c) setPeople(ps); }).catch(() => { if (!c) setPeople([]); });
    return () => { c = true; };
  }, [mode, people]);
  const found = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!people || s.length < 2) return [];
    const me = low(school);
    return people.filter((p) => String(p.name || "").toLowerCase().includes(s))
      .sort((a, b) => (low(b.team) === me) - (low(a.team) === me) || String(a.name).localeCompare(String(b.name))).slice(0, 25);
  }, [people, q, school]);

  // The plays: a game's, or a player's.
  useEffect(() => {
    let c = false;
    setPlays(null);
    if (mode === "school" && gameId) playsForGame(gameId).then((ps) => { if (!c) setPlays(ps); }).catch((e) => { if (!c) { setPlays([]); setMsg(e.message); } });
    else if (mode === "player" && who) {
      playsForPlayer(who.key).then(async (ps) => {
        const need = [...new Set(ps.map((p) => p.gameId))].filter((id) => !gmap[id]);
        const gs = need.length ? await gamesByIds(need).catch(() => []) : [];
        if (c) return;
        setGmap((m) => ({ ...m, ...Object.fromEntries(gs.map((g) => [g.id, g])) }));
        setPlays(ps);
      }).catch((e) => { if (!c) { setPlays([]); setMsg(e.message); } });
    }
    return () => { c = true; };
  }, [mode, gameId, who?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  // ▶ a look at a play, from its game file (or its season clip).
  const vref = useRef(null);
  const urls = useRef({});
  const [looking, setLooking] = useState(null); // play id
  useEffect(() => () => Object.values(urls.current).forEach((u) => URL.revokeObjectURL(u)), []);
  const look = async (p) => {
    if (access !== "granted" || !root) { onAllowFolder?.(); return; }
    const g = gmap[p.gameId];
    const k = g ? `g:${p.gameId}` : `c:${p.clip?.path}`;
    let url = urls.current[k];
    let off = 0;
    if (!url) {
      let f = g ? await gameFile(root, g).catch(() => null) : null;
      if (!f && p.clip?.path) f = await clipFile(root, p.clip).catch(() => null);
      if (!f) { setMsg("That game's film isn't in the film folder on this computer."); return; }
      off = f.offset || 0;
      url = URL.createObjectURL(f);
      urls.current[k] = url;
      urls.current[`${k}:off`] = off;
    } else off = urls.current[`${k}:off`] || 0;
    setLooking(p.id);
    const v = vref.current;
    if (!v) return;
    if (v.src !== url) v.src = url;
    const go = () => { v.currentTime = Math.max(0, p.in - off); v.play().catch(() => {}); };
    if (v.readyState >= 1) go(); else v.onloadedmetadata = go;
    v.ontimeupdate = () => { if (v.currentTime >= p.out - off) v.pause(); };
  };

  const labelOf = (p) => (who ? p.players?.[who.key]?.label : Object.values(p.players || {}).find((t) => t.label)?.label) || "";
  const names = (p) => Object.values(p.players || {}).map((t) => t.name).filter(Boolean);
  const list = (plays || []).slice().sort((a, b) => String(b.gameId).localeCompare(String(a.gameId)) || a.in - b.in);

  return (
    <div style={box}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <div style={{ ...head, flex: 1 }}>College film</div>
        <div style={{ display: "inline-flex", padding: 2, borderRadius: 8, background: "#eef2f7", gap: 2 }}>
          {[["school", `${school} games`], ["player", "A player"]].map(([k, l]) => (
            <button key={k} type="button" onClick={() => { setMode(k); setPlays(null); }} style={{ border: "none", borderRadius: 6, padding: "3px 10px", fontWeight: 900, fontSize: 11, cursor: "pointer", background: mode === k ? UI_BLUE : "transparent", color: mode === k ? "#fff" : "#1d2433" }}>{l}</button>
          ))}
        </div>
      </div>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>Plays cut in the Film Manager. Drop one at the playhead, or drag it onto the timeline — it takes the film window for its length.</div>
      {access !== "granted" && <button type="button" style={{ ...mini, justifySelf: "start" }} onClick={onAllowFolder}>Allow the film folder (to play them)</button>}

      {mode === "school" && (
        games === null ? <div style={{ fontSize: 12, fontWeight: 700, color: "#7a8597" }}>Loading {school}'s games…</div>
          : !games.length ? (msg ? null : <div style={{ fontSize: 12, fontWeight: 700, color: "#b45309" }}>No {school} games in the film library yet.</div>)
            : (
              <select value={gameId} onChange={(e) => setGameId(e.target.value)} style={{ border: "1px solid #cfd7e3", borderRadius: 8, padding: "4px 6px", fontSize: 12 }}>
                <option value="">Pick a game ({games.length})…</option>
                {games.map((g) => <option key={g.id} value={g.id}>{filmName(g)}{g.plays ? ` · ${g.plays} plays` : ""}</option>)}
              </select>
            )
      )}
      {mode === "player" && (
        <>
          <input value={q} onChange={(e) => { setQ(e.target.value); setWho(null); }} placeholder={people === null ? "Loading…" : "Search a player with film…"}
            style={{ border: "1px solid #cfd7e3", borderRadius: 8, padding: "5px 8px", fontSize: 12, fontWeight: 700 }} />
          {!who && found.length > 0 && (
            <div style={{ display: "grid", gap: 2, maxHeight: 180, overflowY: "auto" }}>
              {found.map((p) => (
                <button key={p.key} type="button" onClick={() => setWho(p)} style={{ textAlign: "left", border: "none", background: "#f6f8fb", borderRadius: 6, padding: "4px 8px", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>
                  {p.name} <span style={{ color: "#7a8597", fontWeight: 700 }}>{[p.pos, p.team].filter(Boolean).join(" · ")}</span>
                </button>
              ))}
            </div>
          )}
          {who && <div style={{ fontSize: 12, fontWeight: 900, color: UI_BLUE }}>{who.name} <span style={{ color: "#7a8597" }}>{[who.pos, who.team].filter(Boolean).join(" · ")}</span> <button type="button" style={mini} onClick={() => setWho(null)}>Change</button></div>}
        </>
      )}

      <video ref={vref} muted playsInline controls style={{ width: "100%", borderRadius: 8, background: "#000", display: looking ? "block" : "none" }} />

      {((mode === "school" && gameId) || (mode === "player" && who)) && (
        plays === null ? <div style={{ fontSize: 12, fontWeight: 700, color: "#7a8597" }}>Loading plays…</div>
          : !list.length ? <div style={{ fontSize: 12, fontWeight: 700, color: "#7a8597" }}>No plays cut here yet.</div>
            : (
              <div style={{ display: "grid", gap: 3, maxHeight: 320, overflowY: "auto" }}>
                {list.map((p, j) => {
                  const lab = labelOf(p);
                  const g = gmap[p.gameId];
                  const newGame = mode === "player" && (j === 0 || list[j - 1].gameId !== p.gameId);
                  return (
                    <div key={p.id}>
                      {newGame && <div style={{ ...head, fontSize: 10, margin: "6px 0 2px" }}>{g ? filmName(g) : p.gameId}</div>}
                      <div draggable onDragStart={(e) => { e.dataTransfer.setData(PLAY_MIME, JSON.stringify({ play: p, game: g || null })); e.dataTransfer.effectAllowed = "copy"; }}
                        style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11, fontWeight: 800, padding: "4px 6px", borderRadius: 6, background: looking === p.id ? "#eef4fc" : "#f6f8fb", borderLeft: `4px solid ${LABEL_COLORS[lab] || "#cfd7e3"}`, cursor: "grab" }}>
                        <button type="button" style={{ ...mini, border: "none", background: "none", color: UI_BLUE }} onClick={() => look(p)} title="Look at it">▶</button>
                        <span style={{ width: 40, color: "#5b6b84", fontVariantNumeric: "tabular-nums" }}>{secs(p.out - p.in)}</span>
                        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{lab ? `${lab} · ` : ""}{names(p).slice(0, 3).join(", ") || "untagged"}</span>
                        <button type="button" style={{ ...mini, background: UI_BLUE, borderColor: UI_BLUE, color: "#fff" }} disabled={!canDrop} onClick={() => onDrop({ play: p, game: g || null })}
                          title={canDrop ? `Drop it at ${Math.floor(playhead / 60)}:${String(Math.floor(playhead % 60)).padStart(2, "0")}` : "Record or upload the face cam first"}>Drop at playhead</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
      )}
      {msg && <div style={{ fontSize: 12, fontWeight: 800, color: "#b45309" }}>{msg}</div>}
    </div>
  );
}
