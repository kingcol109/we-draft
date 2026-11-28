// src/components/studio/ReferencePopout.jsx
//
// The script's reference pop-out (user, 2026-11-28): its own window, to keep
// beside the script (or on another screen) while writing or recording.
//   Player — the stats you pick (every stat he has this season, with
//     national ranks; your picks are kept per position group), his
//     background, measurements, career stats.
//   Team — his team (a portal breakdown: the new school) as the Transfer
//     Portal roster pages show it: position by position, ordered by year,
//     transfers in, signees, departures (out of eligibility, NFL draft,
//     transferred, in the portal); and the team's season stats with
//     national ranks (cfbLeaders/teams).
// Rendered into the pop-up window with a portal, so it's part of the studio
// (it closes when the studio does).
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { collection, doc, getDoc, getDocs, limit, query, where } from "firebase/firestore";
import { db } from "../../firebase";
import { careerGroups, careerTable, espnIdFor, espnStats, statOptions } from "../AdminSideGraphics";
import { ROSTER_GROUPS } from "../../utils/portalData";
import { fmtTeamStat, useFbsTeamStats } from "../../utils/fbsTeamStats";
import { classOf, groupOfPos, normName, teamRoom } from "../../utils/studio/teamRoom";
import DepartureIcon from "../DepartureIcon";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const INK = "#1d2433";
const SOFT = "#5b6b84";
const FONT = "'Barlow', 'Segoe UI', Arial, sans-serif";
const TEAM_STATS = [
  ["ppg", "Points / game"], ["papg", "Points allowed / game"], ["ypg", "Yards / game"], ["yapg", "Yards allowed / game"],
  ["passYpg", "Pass yards / game"], ["rushYpg", "Rush yards / game"], ["passYapg", "Pass yards allowed / game"], ["rushYapg", "Rush yards allowed / game"],
  ["toMargin", "Turnover margin / game"], ["thirdPct", "3rd down %"], ["thirdPctA", "3rd down % allowed"],
];
const statsKey = (bd) => `wd.refstats.${groupOfPos(bd.pos) || "all"}`;
const readPicks = (bd) => { try { return JSON.parse(localStorage.getItem(statsKey(bd)) || "null"); } catch { return null; } };

/** Opens the window; props: bd, statOpts (statOptions: { key, label, value, rank }), players (to pick another), onClose. */
export default function ReferencePopout({ bd, statOpts = [], players = [], onClose }) {
  const [win, setWin] = useState(null);
  useEffect(() => {
    const w = window.open("", "wd-script-reference", "width=600,height=960");
    if (!w) { onClose?.("blocked"); return undefined; }
    w.document.title = `${bd.first} ${bd.last} · Reference`;
    w.document.body.innerHTML = "";
    Object.assign(w.document.body.style, { margin: "0", background: "#f4f6fa", fontFamily: FONT, color: INK });
    const root = w.document.createElement("div");
    w.document.body.appendChild(root);
    const gone = () => onClose?.();
    w.addEventListener("beforeunload", gone);
    setWin({ w, root });
    return () => { w.removeEventListener("beforeunload", gone); w.close(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (win) win.w.document.title = `${bd.first} ${bd.last} · Reference`; }, [win, bd.first, bd.last]);
  if (!win) return null;
  return createPortal(<Reference bd={bd} statOpts={statOpts} players={players} />, win.root);
}

// Another player, for the Player view (user, 2026-11-28: pick any player): his
// doc's background, his ESPN season stats (national ranks from CFBD), his career table.
const refCache = {};
function playerRef(p, brands) {
  if (refCache[p.id]) return refCache[p.id];
  refCache[p.id] = (async () => {
    const read = (ref) => getDoc(ref).then((x) => (x.exists() ? x.data() : null)).catch(() => null);
    const [photo, cfbd] = await Promise.all([
      read(doc(db, "playerPhotos", p.id)),
      getDocs(query(collection(db, "cfbdPlayers"), where("wedraftPlayerId", "==", p.id), limit(1))).catch(() => null),
    ]);
    const ath = await espnIdFor(p, brands[p.School]?.CFBDTeamId, photo).catch(() => null);
    const espn = ath ? await espnStats("college-football", ath.id).catch(() => null) : null;
    const season = espn?.years?.[espn.years.length - 1] || "";
    const ranks = cfbd?.docs?.[0]?.data().seasonRanks?.[season] || null;
    const groups = careerGroups(espn, p.Position);
    return {
      playerId: p.id, first: p.First, last: p.Last, pos: p.Position || "", school: p.School || "", cls: String(p.Eligible || ""),
      headshot: photo?.headshot?.url || ath?.headshot || "", opts: espn ? statOptions(espn, season, ranks) : [], statsTitle: season ? `${season} SEASON` : "SEASON",
      facts: { height: p.Height || "", weight: p.Weight ? `${String(p.Weight).replace(/\s*lbs?\.?$/i, "")} lbs` : "", hometown: p.Hometown || "", hs: p.HighSchool || "", stars: Number(p.RecruitStars) || 0, rank: p.RecruitRank || "" },
      measures: [["Arm", p["Arm Length"]], ["Hand", p["Hand Size"]], ["40-Yard", p["40 Yard"]], ["Vertical", p.Vertical], ["Broad", p.Broad], ["3-Cone", p["3-Cone"]], ["Shuttle", p.Shuttle], ["Bench", p.Bench]]
        .filter(([, v]) => v).map(([label, value]) => ({ label, value: String(value) })),
      careerTables: groups[0] ? { [groups[0]]: careerTable(espn, groups[0], p.Position) } : {}, careerCat: groups[0] || "",
    };
  })();
  refCache[p.id].catch(() => { delete refCache[p.id]; });
  return refCache[p.id];
}

// A search box over a list: type, pick from the matches.
function Picker({ placeholder, items, label, onPick }) {
  const [q, setQ] = useState("");
  const hits = q.trim().length < 2 ? [] : items.filter((it) => label(it).toLowerCase().includes(q.trim().toLowerCase())).slice(0, 10);
  return (
    <div style={{ position: "relative", flex: 1, minWidth: 180 }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder}
        style={{ width: "100%", boxSizing: "border-box", border: "1px solid #cfd7e3", borderRadius: 8, padding: "6px 10px", fontSize: 13, fontFamily: FONT }} />
      {hits.length > 0 && (
        <div style={{ position: "absolute", zIndex: 5, top: "100%", left: 0, right: 0, background: "#fff", border: "1px solid #cfd7e3", borderRadius: 8, boxShadow: "0 6px 18px rgba(0,0,0,0.12)", maxHeight: 300, overflowY: "auto" }}>
          {hits.map((it, i) => (
            <button key={i} type="button" onClick={() => { onPick(it); setQ(""); }}
              style={{ display: "block", width: "100%", textAlign: "left", padding: "7px 10px", border: "none", background: "none", cursor: "pointer", fontWeight: 800, fontSize: 13, fontFamily: FONT }}>{label(it)}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function Reference({ bd, statOpts, players }) {
  const [view, setView] = useState("player");
  const portal = bd.mode === "portal";
  // Another player / team picked here (null = the video's).
  const [other, setOther] = useState(null); // { p, ref | null (loading) | "error" }
  const [team, setTeam] = useState(null);
  const brands = bd.brands || {};
  const openPlayer = (p) => {
    setView("player");
    setOther({ p, ref: null });
    playerRef(p, brands).then((ref) => setOther((o) => (o?.p.id === p.id ? { p, ref } : o))).catch(() => setOther((o) => (o?.p.id === p.id ? { p, ref: "error" } : o)));
  };
  const byWd = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  return (
    <div style={{ display: "grid", gap: 10, padding: 12 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", padding: 12, borderRadius: 10, background: "#0b1f3d", color: "#fff" }}>
        {bd.headshot && <img src={bd.headshot} alt="" style={{ width: 52, height: 52, borderRadius: 26, objectFit: "cover", background: "#fff" }} />}
        <div style={{ flex: 1, display: "grid", gap: 2 }}>
          <div style={{ fontSize: 18, fontWeight: 900 }}>{bd.first} {bd.last}</div>
          <div style={{ fontSize: 12, fontWeight: 800, opacity: 0.85 }}>{[bd.pos, portal ? `${bd.fromSchool || "?"} → ${bd.toSchool || "uncommitted"}` : bd.school, bd.cls && `Class of ${bd.cls}`].filter(Boolean).join(" · ")}</div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 4, padding: 3, borderRadius: 10, background: "#e3e8ef", justifySelf: "start" }}>
        {[["player", "Player"], ["team", "Team"]].map(([k, l]) => (
          <button key={k} type="button" onClick={() => setView(k)} style={{ border: "none", borderRadius: 8, padding: "6px 18px", fontWeight: 900, fontSize: 13, cursor: "pointer", fontFamily: FONT,
            background: view === k ? BLUE : "transparent", color: view === k ? "#fff" : INK }}>{l}</button>
        ))}
      </div>
      {view === "player" ? (
        <>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <Picker placeholder="Look up another player…" items={players} label={(p) => `${p.First} ${p.Last} · ${p.Position || ""} · ${p.School || ""}`} onPick={openPlayer} />
            {other && <button type="button" style={linkBtn} onClick={() => setOther(null)}>↺ Back to {bd.first} {bd.last}</button>}
          </div>
          {!other ? <PlayerView key="main" who={bd} statOpts={statOpts} />
            : !other.ref ? <Card title={`${other.p.First} ${other.p.Last}`}><div style={{ fontSize: 13, color: SOFT }}>Loading his stats…</div></Card>
              : other.ref === "error" ? <Card title={`${other.p.First} ${other.p.Last}`}><div style={{ fontSize: 13, color: SOFT }}>Couldn't load his stats.</div></Card>
                : <PlayerView key={other.p.id} who={other.ref} statOpts={other.ref.opts} other />}
        </>
      ) : (
        <>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <Picker placeholder="Look up another team…" items={Object.keys(brands).sort()} label={(n) => n} onPick={setTeam} />
            {team && <button type="button" style={linkBtn} onClick={() => setTeam(null)}>↺ Back to his team</button>}
          </div>
          <TeamView key={team || "main"} bd={bd} school={team} onPlayer={(wd) => byWd[wd] && openPlayer(byWd[wd])} />
        </>
      )}
    </div>
  );
}

const Card = ({ title, right, children }) => (
  <div style={{ display: "grid", gap: 8, padding: 12, border: "1px solid #e3e8ef", borderRadius: 10, background: "#fff" }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div style={{ flex: 1, fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: SOFT }}>{title}</div>
      {right}
    </div>
    {children}
  </div>
);
const Row = ({ k, v }) => (
  <div style={{ display: "flex", gap: 8, fontSize: 14 }}>
    <span style={{ width: 96, flexShrink: 0, fontWeight: 800, color: SOFT }}>{k}</span>
    <span style={{ fontWeight: 700 }}>{v}</span>
  </div>
);
const linkBtn = { border: "1px solid #cfd7e3", background: "#fff", borderRadius: 8, padding: "3px 10px", fontWeight: 800, fontSize: 12, cursor: "pointer", fontFamily: FONT, color: INK };

// ── Player: the stats you choose ──
function PlayerView({ who: bd, statOpts, other = false }) {
  const opts = statOpts.length ? statOpts : (bd.stats || []).filter((s) => s.label).map((s) => ({ ...s, key: s.label }));
  // Your picks for his position group; else the graphic's stats.
  // (Another player with no picks for his position yet: his first six.)
  const [picks, setPicks] = useState(() => readPicks(bd) || (bd.stats?.length ? opts.filter((o) => bd.stats.some((s) => s.label === o.label)) : opts.slice(0, 6)).map((o) => o.key));
  const [choosing, setChoosing] = useState(false);
  const toggle = (k) => setPicks((p) => {
    const next = p.includes(k) ? p.filter((x) => x !== k) : [...p, k];
    try { localStorage.setItem(statsKey(bd), JSON.stringify(next)); } catch { /* private window */ }
    return next;
  });
  const shown = picks.map((k) => opts.find((o) => o.key === k)).filter(Boolean);
  const f = bd.facts || {};
  const table = bd.careerTables?.[bd.careerCat] || null;
  return (
    <>
      {other && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 12px", borderRadius: 10, background: "#fff", border: `2px solid ${GOLD}` }}>
          {bd.headshot && <img src={bd.headshot} alt="" style={{ width: 40, height: 40, borderRadius: 20, objectFit: "cover" }} />}
          <div style={{ display: "grid" }}>
            <span style={{ fontSize: 16, fontWeight: 900 }}>{bd.first} {bd.last}</span>
            <span style={{ fontSize: 12, fontWeight: 800, color: SOFT }}>{[bd.pos, bd.school, bd.cls && `Class of ${bd.cls}`].filter(Boolean).join(" · ")}</span>
          </div>
        </div>
      )}
      <Card title={bd.statsTitle || "Season stats"} right={<button type="button" style={linkBtn} onClick={() => setChoosing((c) => !c)}>{choosing ? "Done" : "Choose stats"}</button>}>
        {choosing && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2px 12px", padding: 8, borderRadius: 8, background: "#f6f8fb", maxHeight: 320, overflowY: "auto" }}>
            {opts.map((o) => (
              <label key={o.key} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                <input type="checkbox" checked={picks.includes(o.key)} onChange={() => toggle(o.key)} />
                <span style={{ flex: 1 }}>{o.label}</span>
                <span style={{ color: SOFT, fontVariantNumeric: "tabular-nums" }}>{o.value}</span>
              </label>
            ))}
            {!opts.length && <div style={{ fontSize: 12, color: SOFT }}>No stats loaded for him.</div>}
          </div>
        )}
        {shown.length ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
            {shown.map((s) => (
              <div key={s.key} style={{ padding: "8px 10px", borderRadius: 8, background: "#f4f7fb" }}>
                <div style={{ fontSize: 22, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>{s.value}</div>
                <div style={{ fontSize: 11, fontWeight: 800, color: SOFT, textTransform: "uppercase" }}>{s.label}</div>
                {s.rank ? <div style={{ fontSize: 11, fontWeight: 900, color: BLUE }}>#{s.rank} nationally</div> : null}
              </div>
            ))}
          </div>
        ) : <div style={{ fontSize: 13, color: SOFT, fontWeight: 700 }}>Pick the stats to show (Choose stats).</div>}
      </Card>
      <Card title="Background">
        {f.height && <Row k="Height" v={f.height} />}
        {f.weight && <Row k="Weight" v={f.weight} />}
        {f.hometown && <Row k="Hometown" v={f.hometown} />}
        {f.hs && <Row k="High school" v={f.hs} />}
        {f.stars > 0 && <Row k="Recruit" v={`${"★".repeat(f.stars)}${f.rank ? ` · No. ${f.rank} nationally` : ""}`} />}
        {(bd.measures || []).map((m) => <Row key={m.label} k={m.label} v={m.value} />)}
      </Card>
      {table?.rows?.length > 0 && (
        <Card title={`Career · ${table.title}`}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", fontSize: 13, fontVariantNumeric: "tabular-nums", width: "100%" }}>
              <thead><tr>{["Year", ...table.cols].map((c) => <th key={c} style={{ textAlign: "right", padding: "2px 6px", color: SOFT, borderBottom: "1px solid #e3e8ef" }}>{c}</th>)}</tr></thead>
              <tbody>
                {table.rows.map((r) => <tr key={r.year}><td style={{ textAlign: "right", padding: "2px 6px", fontWeight: 900 }}>{r.year}</td>{r.vals.map((v, j) => <td key={j} style={{ textAlign: "right", padding: "2px 6px" }}>{v}</td>)}</tr>)}
                {table.total && <tr><td style={{ textAlign: "right", padding: "2px 6px", fontWeight: 900, borderTop: "1px solid #e3e8ef" }}>Total</td>{table.total.map((v, j) => <td key={j} style={{ textAlign: "right", padding: "2px 6px", fontWeight: 900, borderTop: "1px solid #e3e8ef" }}>{v}</td>)}</tr>}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

// ── Team: the roster (moves, departures) and the team's season ──
const DEPART = { p: "In the portal", t: "Transferred", n: "NFL Draft", x: "Out of eligibility" };
function TeamView({ bd, school: picked, onPlayer }) {
  const portal = bd.mode === "portal";
  const school = picked || (portal ? bd.toSchool || bd.fromSchool : bd.school);
  const brands = bd.brands || {};
  const brand = brands[school] || {};
  const teamStats = useFbsTeamStats();
  const ts = teamStats && brand.CFBDTeamId ? teamStats.get(Number(brand.CFBDTeamId)) : null;
  const [room, setRoom] = useState(undefined);
  const mine = groupOfPos(bd.fitPos || bd.pos);
  const [group, setGroup] = useState(mine);
  const ours = !picked; // his team (he's highlighted / added there)
  useEffect(() => {
    let c = false;
    setRoom(undefined);
    teamRoom(school).then((r) => { if (!c) setRoom(r); }).catch(() => { if (!c) setRoom(null); });
    return () => { c = true; };
  }, [school]);
  const me = normName(`${bd.first} ${bd.last}`);
  const isMe = (r) => (r.wd && r.wd === bd.playerId) || normName(r.n) === me;
  const view = useMemo(() => {
    if (!room) return null;
    const rows = room.rows.filter((r) => r.pos === group).map((r) => ({ ...r, me: isMe(r) }));
    // A portal breakdown: he's on the new school's roster (added) even before the build catches up.
    if (ours && portal && bd.toSchool && group === mine && !rows.some((r) => r.me)) rows.push({ id: "me", n: `${bd.first} ${bd.last}`, pos: group, e: null, f: "a", o: bd.fromSchool, me: true });
    const yr = (r) => r.e ?? 4.5;
    const on = [...rows.filter((r) => r.f === "r" || r.f === "a"), ...room.signees.filter((r) => r.pos === group).map((r) => ({ ...r, f: "hs", e: 5 }))]
      .sort((a, b) => yr(a) - yr(b) || (b.s || b.rs || 0) - (a.s || a.rs || 0) || String(a.n).localeCompare(String(b.n)));
    const gone = rows.filter((r) => DEPART[r.f]).sort((a, b) => yr(a) - yr(b) || String(a.n).localeCompare(String(b.n)));
    return { on, gone };
  }, [room, group, portal, ours, bd.toSchool, bd.fromSchool]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = room ? ROSTER_GROUPS.filter(([k]) => room.rows.some((r) => r.pos === k) || room.signees.some((r) => r.pos === k)) : [];
  const logo = (name) => brands[name]?.Logo1 || brands[name]?.LogoDark || "";
  const tag = (txt, dark) => <span style={{ flexShrink: 0, width: 34, textAlign: "center", fontSize: 11, fontWeight: 900, borderRadius: 4, padding: "2px 0", background: dark ? INK : "#e8edf4", color: dark ? GOLD : SOFT }}>{txt}</span>;
  const line = (r, gone) => (
    <div key={`${r.id}-${r.f}`} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", borderRadius: 8, background: r.me ? "#fff3d6" : gone ? "#f6f7f9" : "#fff", boxShadow: r.me ? `0 0 0 2px ${GOLD}` : "0 0 0 1px #e6ebf2" }}>
      {tag(classOf(r.e, r.f === "hs"), r.me)}
      <span onClick={r.wd && onPlayer ? () => onPlayer(r.wd) : undefined} title={r.wd ? "Open him in the Player view" : undefined}
        style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: r.me ? 900 : 800, color: gone ? SOFT : r.wd ? BLUE : INK, cursor: r.wd ? "pointer" : "default", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.n}</span>
      {r.f === "a" && <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 800, color: SOFT }}>⇄ from {r.o || "?"}{logo(r.o) && <img src={logo(r.o)} alt="" style={{ width: 20, height: 20, objectFit: "contain" }} />}</span>}
      {r.f === "hs" && r.rs ? <span style={{ fontSize: 13, color: GOLD, fontWeight: 900 }}>{"★".repeat(r.rs)}</span> : null}
      {gone && (
        <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 800, color: SOFT }}>
          {r.f === "t" ? <>→ {r.o || "?"}{logo(r.o) && <img src={logo(r.o)} alt="" style={{ width: 20, height: 20, objectFit: "contain" }} />}</>
            : r.f === "n" ? <><DepartureIcon kind="nfl" size={20} /> NFL Draft</>
              : r.f === "x" ? <><DepartureIcon kind="grad" size={20} /> Out of eligibility</> : "In the portal"}
        </span>
      )}
    </div>
  );
  if (!school) return <Card title="Team"><div style={{ fontSize: 13, color: SOFT, fontWeight: 700 }}>No school set.</div></Card>;
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {logo(school) && <img src={logo(school)} alt="" style={{ width: 44, height: 44, objectFit: "contain" }} />}
        <div style={{ fontSize: 20, fontWeight: 900 }}>{school}</div>
      </div>
      <Card title="2026 team stats · national rank">
        {!teamStats ? <div style={{ fontSize: 13, color: SOFT }}>Loading…</div> : !ts ? <div style={{ fontSize: 13, color: SOFT, fontWeight: 700 }}>No team stats for {school}.</div> : (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            {TEAM_STATS.filter(([k]) => ts.v?.[k] != null).map(([k, l]) => (
              <div key={k} style={{ padding: "6px 10px", borderRadius: 8, background: "#f4f7fb", display: "flex", alignItems: "baseline", gap: 8 }}>
                <span style={{ fontSize: 18, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>{fmtTeamStat(k, ts.v[k])}</span>
                <span style={{ flex: 1, fontSize: 11, fontWeight: 800, color: SOFT, textTransform: "uppercase" }}>{l}</span>
                {ts.r?.[k] && <span style={{ fontSize: 12, fontWeight: 900, color: BLUE }}>{String(ts.r[k]).replace(/^(T-)?/, "$1#")}</span>}
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card title="2027 roster">
        {room === undefined ? <div style={{ fontSize: 13, color: SOFT }}>Loading…</div> : !room ? <div style={{ fontSize: 13, color: SOFT, fontWeight: 700 }}>No roster built for {school} — rebuild the Transfer Portal team pages.</div> : (
          <>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
              {groups.map(([k]) => (
                <button key={k} type="button" onClick={() => setGroup(k)} style={{ border: `2px solid ${BLUE}`, borderRadius: 8, padding: "3px 9px", fontWeight: 900, fontSize: 12, cursor: "pointer", fontFamily: FONT,
                  background: group === k ? BLUE : "#fff", color: group === k ? "#fff" : BLUE }}>{k}</button>
              ))}
            </div>
            <div style={{ fontSize: 12, fontWeight: 900, color: SOFT, textTransform: "uppercase" }}>{ROSTER_GROUPS.find(([k]) => k === group)?.[1] || group} · {view.on.length}</div>
            <div style={{ display: "grid", gap: 4 }}>{view.on.map((r) => line(r, false))}</div>
            <div style={{ fontSize: 12, fontWeight: 900, color: "#a52a1e", textTransform: "uppercase", marginTop: 6 }}>Departures · {view.gone.length}</div>
            <div style={{ display: "grid", gap: 4 }}>{view.gone.length ? view.gone.map((r) => line(r, true)) : <div style={{ fontSize: 13, color: SOFT, fontWeight: 700 }}>None.</div>}</div>
          </>
        )}
      </Card>
    </>
  );
}
