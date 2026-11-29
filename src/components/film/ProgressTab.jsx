// src/components/film/ProgressTab.jsx
//
// The Film Manager's Progress tab — the default (user, 2026-11-29): how much
// film we have for every player on the board, and who to cut next.
//   Suggestions  the best community-graded players with little film: the
//                main list, then the top five at each position
//   Teams        a team's side of the ball with players who need film —
//                one game's film covers them all (Louisville offense: its QB
//                and OL together, never QB + DL) — with that side's games in the library
//   All players  everyone graded, with their film
//   Productivity plays to bang out: a player's plays with no label
//                (untagged), no circle (not for QBs / RBs) or no wash — each
//                count opens him in Players filtered to just those plays
// Filters: draft class, how little film counts as "needs film", the season
// the film is from. Clicking a player opens him in the Players tab.
// Data: every film play (utils/film/filmLeaders.js allFilmOnce — read once a
// visit) and the class snapshots' community grades (utils/film/filmProgress.js).
import { useEffect, useMemo, useState } from "react";
import { allFilmOnce, seasonOfGame, tallyFilm } from "../../utils/film/filmLeaders";
import { filmOf, loadBoard, needs, needsByPos, POS_GROUPS, teamNeeds, workQueue } from "../../utils/film/filmProgress";
import { person } from "../../utils/film/data";
import { getSiteSnapshot } from "../../utils/siteSnapshots";
import { GRADE_LABELS, gradeLook } from "../../utils/gradeScale";

const UI_BLUE = "#0055a5";
const UI_GOLD = "#f6a21d";
const btn = (primary) => ({ border: `1px solid ${primary ? UI_BLUE : "#334058"}`, background: primary ? UI_BLUE : "#1b2538", color: primary ? "#fff" : "#e8edf5", borderRadius: 8, padding: "6px 12px", fontWeight: 800, fontSize: 13, cursor: "pointer" });
const chip = (on, color = UI_BLUE) => ({ border: `1px solid ${on ? color : "#334058"}`, background: on ? color : "#1b2538", color: on ? "#fff" : "#e8edf5", borderRadius: 999, padding: "3px 10px", fontSize: 12, fontWeight: 800, cursor: "pointer" });
const field = { minWidth: 0, border: "1px solid #334058", borderRadius: 8, padding: "5px 8px", fontSize: 12, boxSizing: "border-box", background: "#0f1726", color: "#e8edf5", colorScheme: "dark", fontWeight: 700 };
const head = { fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#9fb0c8" };
const box = { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", minWidth: 0, gap: 8, padding: 12, border: "1px solid #263247", borderRadius: 10, background: "#141c2b" };
const ellipsis = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 };
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const LITTLE = [[0, "No film"], [10, "≤ 10 plays"], [20, "≤ 20 plays"], [40, "≤ 40 plays"]];
const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };

function Grade({ g }) {
  if (g == null) return <span style={{ fontSize: 11, color: "#6c7b93", fontWeight: 800 }}>—</span>;
  const label = GRADE_LABELS[Math.round(g)] || "";
  const look = gradeLook(label);
  return <span title={`${label} (${g.toFixed(2)})`} style={{ fontSize: 11, fontWeight: 900, color: "#fff", background: look.bg, borderRadius: 999, padding: "2px 8px", whiteSpace: "nowrap" }}>{look.qualifier ? `${look.qualifier[0]}${look.short}` : look.short}</span>;
}

/** props: openPlayer(person) — opens him in the Players tab */
export default function ProgressTab({ openPlayer }) {
  const stored = useMemo(() => load("wd.filmProgress") || {}, []);
  const [data, setData] = useState(null); // { games, plays, tally }
  const [boardData, setBoardData] = useState(null); // { classes, board }
  const [logos, setLogos] = useState({});
  const [err, setErr] = useState("");
  const [view, setView] = useState(stored.view || "suggest");
  const [cls, setCls] = useState(stored.cls ?? "");
  const [maxPlays, setMaxPlays] = useState(stored.maxPlays ?? 20);
  const [season, setSeason] = useState(stored.season || "");
  const [q, setQ] = useState("");
  const [posF, setPosF] = useState("");
  const [allSort, setAllSort] = useState("grade");
  const [workSort, setWorkSort] = useState(stored.workSort || "work");
  useEffect(() => { save("wd.filmProgress", { view, cls, maxPlays, season, workSort }); }, [view, cls, maxPlays, season, workSort]);

  const loadAll = (fresh = false) => {
    setErr("");
    if (fresh) setData(null);
    allFilmOnce(fresh).then(setData).catch((e) => setErr(`Couldn't read the film: ${e.message}`));
  };
  useEffect(() => {
    loadAll();
    loadBoard().then((b) => {
      setBoardData(b);
      // First visit: the next draft's class (the young classes' grades rest on few evaluations).
      if (stored.cls == null && b.classes.length) setCls(b.classes[0]);
    }).catch((e) => setErr(`Couldn't read the board: ${e.message}`));
    getSiteSnapshot("_cfbTeams").then((d) => setLogos(Object.fromEntries(Object.values(d?.teams || {}).filter((x) => x.School).map((x) => [x.School, x.LogoDark || x.Logo1 || x.logoDark || x.logo || ""])))).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The film counted: every season, or one.
  const seasons = useMemo(() => [...new Set((data?.games || []).map(seasonOfGame).filter(Boolean))].sort().reverse(), [data]);
  const tally = useMemo(() => {
    if (!data) return {};
    if (!season) return data.tally;
    const gs = data.games.filter((g) => seasonOfGame(g) === season);
    const ids = new Set(gs.map((g) => g.id));
    return tallyFilm(data.plays.filter((p) => ids.has(p.gameId)), Object.fromEntries(gs.map((g) => [g.id, g])));
  }, [data, season]);
  const board = useMemo(() => boardData?.board || [], [boardData]);
  // Productivity: the work, from the plays counted (the season picked); a class keeps the board's players of it.
  const seasonPlays = useMemo(() => {
    if (!data) return [];
    if (!season) return data.plays;
    const ids = new Set(data.games.filter((g) => seasonOfGame(g) === season).map((g) => g.id));
    return data.plays.filter((p) => ids.has(p.gameId));
  }, [data, season]);
  const work = useMemo(() => {
    const clsOf = Object.fromEntries(board.map((p) => [p.id, p.cls]));
    const k = { untagged: "untagged", uncircled: "uncircled", unwashed: "unwashed" }[workSort];
    return workQueue(seasonPlays)
      .filter((w) => !cls || (w.wd && clsOf[w.wd] === cls))
      .sort((a, b) => (k ? (b[k] || 0) - (a[k] || 0) : 0) || b.work - a.work);
  }, [seasonPlays, board, cls, workSort]);
  const workTotals = work.reduce((a, w) => ({ untagged: a.untagged + w.untagged, uncircled: a.uncircled + (w.uncircled || 0), unwashed: a.unwashed + w.unwashed }), { untagged: 0, uncircled: 0, unwashed: 0 });
  const JOBS = [["untagged", "untagged", { labelF: "untagged" }, "#f6c66b"], ["uncircled", "uncircled", { circleF: "no" }, "#6fb1ff"], ["unwashed", "unwashed", { washF: "no" }, "#c4a7ff"]];
  const openJob = (w, filters) => openPlayer?.(person({ name: w.name, pos: w.pos, team: w.team, wd: w.wd, cfbd: w.cfbd }), filters);
  const list = useMemo(() => needs(board, tally, { cls, maxPlays }), [board, tally, cls, maxPlays]);
  const byPos = useMemo(() => needsByPos(list, 5), [list]);
  const teams = useMemo(() => teamNeeds(list, data?.games || []), [list, data]);
  const ready = data && boardData;

  const open = (p) => openPlayer?.(person({ name: p.name, pos: p.pos, team: p.school, wd: p.id }));
  const row = (p, i, { compact = false } = {}) => {
    const f = filmOf(tally, p.id);
    return (
      <button key={p.id} type="button" onClick={() => open(p)} title={`Open ${p.name} in Players`}
        style={{ display: "grid", gridTemplateColumns: compact ? "18px minmax(0, 1fr) auto auto" : "24px minmax(0, 1fr) auto 64px 64px 64px", gap: 8, alignItems: "center", textAlign: "left", border: "1px solid #263247", background: "#172133", color: "#e8edf5", borderRadius: 8, padding: compact ? "5px 8px" : "6px 10px", cursor: "pointer" }}>
        <span style={{ fontSize: 12, fontWeight: 900, color: "#6c7b93" }}>{i + 1}</span>
        <span style={{ ...ellipsis, display: "flex", alignItems: "center", gap: 6 }}>
          {logos[p.school] && <img src={logos[p.school]} alt="" style={{ width: 20, height: 20, objectFit: "contain", flexShrink: 0 }} />}
          <span style={{ ...ellipsis, fontSize: 13, fontWeight: 800 }}>{p.name} <span style={{ color: "#8494ad", fontWeight: 700, fontSize: 11 }}>{compact ? p.school : `${p.pos} · ${p.school} · ${p.cls}${p.cr ? ` · #${p.cr} in class` : ""}`}</span></span>
        </span>
        <Grade g={p.g} />
        {compact
          ? <span style={{ fontSize: 12, fontWeight: 900, color: f.plays ? "#f6c66b" : "#ff8a7a", minWidth: 34, textAlign: "right" }}>{f.plays}</span>
          : [[f.plays, "plays", f.plays ? "#f6c66b" : "#ff8a7a"], [mmss(f.secs), "length", "#e8edf5"], [f.opps, "opp.", "#e8edf5"]].map(([v, l, c]) => (
            <span key={l} style={{ display: "grid", justifyItems: "center" }}>
              <span style={{ fontSize: 15, fontWeight: 900, color: c, fontVariantNumeric: "tabular-nums" }}>{v}</span>
              <span style={{ fontSize: 9, fontWeight: 800, color: "#6c7b93", textTransform: "uppercase" }}>{l}</span>
            </span>
          ))}
      </button>
    );
  };

  // The whole board (All players).
  const allRows = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return board
      .filter((p) => (!cls || p.cls === cls) && (!posF || p.pos === posF) && (!qq || `${p.name} ${p.school}`.toLowerCase().includes(qq)))
      .sort((a, b) => (allSort === "plays" ? filmOf(tally, b.id).plays - filmOf(tally, a.id).plays : allSort === "least" ? filmOf(tally, a.id).plays - filmOf(tally, b.id).plays || (a.g ?? 99) - (b.g ?? 99) : (a.g ?? 99) - (b.g ?? 99)));
  }, [board, tally, cls, posF, q, allSort]);
  const withFilm = board.filter((p) => (!cls || p.cls === cls) && filmOf(tally, p.id).plays > 0).length;
  const onBoard = board.filter((p) => !cls || p.cls === cls).length;

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ ...box, gridTemplateColumns: "1fr auto", alignItems: "center" }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {[["suggest", "Suggestions"], ["teams", "Teams"], ["all", "All players"], ["work", "Productivity"]].map(([k, l]) => <button key={k} type="button" style={chip(view === k)} onClick={() => setView(k)}>{l}</button>)}
          <span style={{ width: 12 }} />
          <span style={{ ...head, fontSize: 11 }}>Class</span>
          {["", ...(boardData?.classes || [])].map((c) => <button key={c || "all"} type="button" style={chip(cls === c, UI_GOLD)} onClick={() => setCls(c)}>{c || "All"}</button>)}
          <span style={{ width: 12 }} />
          {view !== "all" && view !== "work" && (
            <label style={{ ...head, fontSize: 11, display: "flex", gap: 6, alignItems: "center" }}>Needs film
              <select style={field} value={maxPlays} onChange={(e) => setMaxPlays(Number(e.target.value))}>{LITTLE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </label>
          )}
          <label style={{ ...head, fontSize: 11, display: "flex", gap: 6, alignItems: "center" }}>Film from
            <select style={field} value={season} onChange={(e) => setSeason(e.target.value)}>
              <option value="">Every season</option>
              {seasons.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {ready && <span style={{ fontSize: 12, fontWeight: 800, color: "#9fb0c8" }}>{withFilm} of {onBoard} on the board have film · {data.plays.length.toLocaleString()} plays</span>}
          <button type="button" style={btn(false)} onClick={() => loadAll(true)} title="Read the film again (after cutting)">↻</button>
        </div>
      </div>
      {err && <div style={{ fontSize: 12, fontWeight: 800, color: "#ff8a7a" }}>{err}</div>}
      {!ready && !err && <div style={{ ...box, fontSize: 13, fontWeight: 800, color: "#9fb0c8" }}>Counting the film for every player…</div>}

      {ready && view === "suggest" && (
        <>
          <div style={box}>
            <div style={head}>Cut next — the best-graded players with {maxPlays ? `${maxPlays} plays or fewer` : "no film"}</div>
            {!list.length && <div style={{ fontSize: 13, fontWeight: 700, color: "#9fb0c8" }}>Nobody graded is that short on film.</div>}
            {list.slice(0, 25).map((p, i) => row(p, i))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(330px, 1fr))", gap: 12 }}>
            {POS_GROUPS.map((pos) => (
              <div key={pos} style={box}>
                <div style={{ ...head, display: "flex" }}><span style={{ flex: 1 }}>{pos}</span><span style={{ color: "#6c7b93" }}>{list.filter((p) => p.pos === pos).length} need film</span></div>
                {byPos[pos].length ? byPos[pos].map((p, i) => row(p, i, { compact: true })) : <div style={{ fontSize: 12, fontWeight: 700, color: "#6c7b93" }}>All covered.</div>}
              </div>
            ))}
          </div>
        </>
      )}

      {ready && view === "teams" && (
        <div style={box}>
          <div style={head}>Teams — one game&apos;s film covers a whole side of the ball</div>
          {!teams.length && <div style={{ fontSize: 13, fontWeight: 700, color: "#9fb0c8" }}>No team needs film at this setting.</div>}
          {teams.slice(0, 60).map((t) => (
            <div key={t.key} style={{ display: "grid", gridTemplateColumns: "44px minmax(0, 1fr) auto", gap: 10, alignItems: "center", padding: "8px 10px", borderRadius: 10, background: t.players.length > 1 ? "#1a2a44" : "#172133", border: `1px solid ${t.players.length > 1 ? UI_BLUE : "#263247"}` }}>
              {logos[t.school] ? <img src={logos[t.school]} alt="" style={{ width: 40, height: 40, objectFit: "contain" }} /> : <span />}
              <div style={{ display: "grid", gap: 5, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 900 }}>{t.school} <span style={{ color: t.side === "offense" ? "#6fb1ff" : "#f6c66b" }}>{t.side.toUpperCase()}</span>
                  <span style={{ fontSize: 12, fontWeight: 800, color: "#8494ad" }}> · {t.players.length} player{t.players.length === 1 ? "" : "s"} · {[...new Set(t.players.map((p) => p.pos))].join(" + ")}</span>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {t.players.map((p) => (
                    <button key={p.id} type="button" onClick={() => open(p)} style={{ ...chip(false), display: "inline-flex", gap: 6, alignItems: "center" }}>
                      <b style={{ color: "#9fb0c8" }}>{p.pos}</b> {p.name} <Grade g={p.g} /> <span style={{ color: filmOf(tally, p.id).plays ? "#f6c66b" : "#ff8a7a" }}>{filmOf(tally, p.id).plays} plays</span>
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ textAlign: "right", fontSize: 12, fontWeight: 800, color: t.library.games ? "#4ade80" : "#ff8a7a", whiteSpace: "nowrap" }}>
                {t.library.games ? `${t.library.games} ${t.side} game${t.library.games === 1 ? "" : "s"} in library` : `No ${t.side} film in library`}
                {t.library.games > 0 && <div style={{ color: "#8494ad" }}>{t.library.cut} with plays cut</div>}
              </div>
            </div>
          ))}
        </div>
      )}

      {ready && view === "work" && (
        <div style={box}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ ...head, flex: 1 }}>Bang them out — click a count to open him with just those plays</div>
            {JOBS.map(([k, l, , c]) => <span key={k} style={{ fontSize: 13, fontWeight: 900, color: c }}>{workTotals[k].toLocaleString()} {l}</span>)}
            <label style={{ ...head, fontSize: 11, display: "flex", gap: 6, alignItems: "center" }}>Sort
              <select style={field} value={workSort} onChange={(e) => setWorkSort(e.target.value)}>
                <option value="work">Most to do</option>
                <option value="untagged">Most untagged</option>
                <option value="uncircled">Most uncircled</option>
                <option value="unwashed">Most unwashed</option>
              </select>
            </label>
          </div>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#8494ad" }}>Untagged = no label on his tag. QBs and RBs aren&apos;t circled, so they only show untagged and unwashed.</div>
          {!work.length && <div style={{ fontSize: 13, fontWeight: 700, color: "#9fb0c8" }}>Nothing left to do here.</div>}
          <div style={{ display: "grid", gap: 4, maxHeight: "70vh", overflowY: "auto" }}>
            {work.slice(0, 200).map((w, i) => (
              <div key={w.key} style={{ display: "grid", gridTemplateColumns: "24px minmax(0, 1fr) repeat(3, 112px)", gap: 8, alignItems: "center", border: "1px solid #263247", background: "#172133", borderRadius: 8, padding: "5px 10px" }}>
                <span style={{ fontSize: 12, fontWeight: 900, color: "#6c7b93" }}>{i + 1}</span>
                <span style={{ ...ellipsis, display: "flex", alignItems: "center", gap: 6 }}>
                  {logos[w.team] && <img src={logos[w.team]} alt="" style={{ width: 20, height: 20, objectFit: "contain", flexShrink: 0 }} />}
                  <span style={{ ...ellipsis, fontSize: 13, fontWeight: 800 }}>{w.name} <span style={{ color: "#8494ad", fontWeight: 700, fontSize: 11 }}>{w.pos} · {w.team} · {w.plays} plays</span></span>
                </span>
                {JOBS.map(([k, l, filters, c]) => (w[k] == null
                  ? <span key={k} style={{ textAlign: "center", fontSize: 11, fontWeight: 800, color: "#4c5a70" }}>not circled</span>
                  : (
                    <button key={k} type="button" disabled={!w[k]} onClick={() => openJob(w, filters)} title={w[k] ? `Open ${w.name} with his ${l} plays` : "All done"}
                      style={{ border: `1px solid ${w[k] ? c : "#263247"}`, background: w[k] ? "#1b2538" : "transparent", color: w[k] ? c : "#4c5a70", borderRadius: 8, padding: "4px 6px", fontSize: 12, fontWeight: 900, cursor: w[k] ? "pointer" : "default" }}>
                      {w[k] ? `${w[k]} ${l}` : "✓"}
                    </button>
                  )))}
              </div>
            ))}
          </div>
          {work.length > 200 && <div style={{ fontSize: 12, fontWeight: 700, color: "#8494ad" }}>Showing 200 of {work.length} — pick a class to narrow it.</div>}
        </div>
      )}

      {ready && view === "all" && (
        <div style={box}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <input style={{ ...field, width: 220 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a player or school…" />
            {["", ...POS_GROUPS].map((pos) => <button key={pos || "all"} type="button" style={chip(posF === pos)} onClick={() => setPosF(pos)}>{pos || "All"}</button>)}
            <span style={{ flex: 1 }} />
            <label style={{ ...head, fontSize: 11, display: "flex", gap: 6, alignItems: "center" }}>Sort
              <select style={field} value={allSort} onChange={(e) => setAllSort(e.target.value)}>
                <option value="grade">Best grade</option>
                <option value="plays">Most film</option>
                <option value="least">Least film</option>
              </select>
            </label>
          </div>
          <div style={{ fontSize: 12, fontWeight: 800, color: "#8494ad" }}>{allRows.length} players</div>
          <div style={{ display: "grid", gap: 4, maxHeight: "70vh", overflowY: "auto" }}>
            {allRows.slice(0, 300).map((p, i) => row(p, i))}
          </div>
          {allRows.length > 300 && <div style={{ fontSize: 12, fontWeight: 700, color: "#8494ad" }}>Showing 300 — narrow it with a class, position or search.</div>}
        </div>
      )}
    </div>
  );
}
