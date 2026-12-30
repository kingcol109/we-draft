// src/hoops/admin/AdminAdd.jsx — add players from the leagues' own data
// (server/hoops/sources.js), or by hand.
import { useEffect, useRef, useState } from "react";
import { addPlayer, findExisting, hoopsApi, useHoops } from "../lib/data";
import { CLASSES, ageOf, heightText } from "../lib/constants";
import LoadingSpinner from "../../components/LoadingSpinner";
import { Empty, Headshot, Notice, PlayerLink, SchoolLogo } from "../kit";
import PlayerForm, { PositionPicker } from "./PlayerForm";

const SOURCES = [["ncaa", "College"], ["recruits", "Top recruits"], ["E", "EuroLeague"], ["U", "EuroCup"], ["nbl", "Australia NBL"], ["manual", "Add by hand"]];
const now = new Date();
const RECRUIT_YEARS = [0, 1, 2].map((n) => String(now.getFullYear() + (now.getMonth() >= 6 ? 1 : 0) - n));

export default function AdminAdd() {
  const { all, reload } = useHoops();
  const [source, setSource] = useState("ncaa");
  const [year, setYear] = useState(CLASSES[0]);
  const [teams, setTeams] = useState({});
  const [team, setTeam] = useState("");
  const [recruitYear, setRecruitYear] = useState(RECRUIT_YEARS[1]);
  const [name, setName] = useState("");
  const [found, setFound] = useState(null);
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [adding, setAdding] = useState("");
  const [picked, setPicked] = useState({});
  const [manualKey, setManualKey] = useState(0);
  const latest = useRef(0);
  const league = !["recruits", "manual"].includes(source);

  useEffect(() => {
    if (!league || teams[source]) return;
    hoopsApi("teams", { source }).then((r) => setTeams((t) => ({ ...t, [source]: r.teams }))).catch((e) => setNote({ kind: "error", text: e.message }));
  }, [league, source, teams]);
  // Only the last thing asked for may fill the list.
  const load = async (action, body, set) => {
    const mine = ++latest.current;
    setBusy(true); setNote(null); setList(null); setFound(null);
    try { const r = await hoopsApi(action, body); if (mine === latest.current) set(r.players); }
    catch (e) { if (mine === latest.current) setNote({ kind: "error", text: e.message }); }
    if (mine === latest.current) setBusy(false);
  };
  const switchTo = (s) => { latest.current++; setSource(s); setTeam(""); setList(null); setFound(null); setBusy(false); setNote(null); if (s === "recruits") load("recruits", { year: recruitYear }, setList); };
  const openTeam = (id) => { setTeam(id); if (id) load("roster", { source, team: id }, setList); };
  const add = async (c) => {
    const key = c.Source + c.SourceId;
    setAdding(key); setNote(null);
    try {
      let full = { ...c, Positions: picked[key] || c.Positions };
      if (c.Source === "recruit") full = { ...(await hoopsApi("enrich", { player: full })).player };
      const p = await addPlayer({ ...full, Eligible: year }, all);
      const hasStats = p.Source === "ncaa" || p.EuroCode;
      if (hasStats) await hoopsApi("stats", { ids: [p.id] }).catch(() => {});
      await reload();
      setNote({ kind: "ok", text: `${p.First} ${p.Last} is on the ${year} board.${p.Positions?.length ? "" : " Set an exact position in Players."}` });
    } catch (e) { console.error(e); setNote({ kind: "error", text: `${c.First} ${c.Last} didn't get added. ${e.message?.includes("permission") ? "You don't have access." : "Try again."}` }); }
    setAdding("");
  };
  return (
    <>
      <div className="hp-scroll" style={{ display: "flex", gap: 8, marginBottom: 12, padding: 2 }}>{SOURCES.map(([k, l]) => <button type="button" key={k} className={`hp-pill${source === k ? " on" : ""}`} aria-pressed={source === k} onClick={() => switchTo(k)}>{l}</button>)}</div>
      {source !== "manual" && <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 12 }}>
        <label><span className="hp-label">Add to class</span><select className="hp-input" style={{ width: "auto" }} value={year} onChange={(e) => setYear(e.target.value)}>{CLASSES.map((c) => <option key={c}>{c}</option>)}</select></label>
        {league && <label style={{ flex: "1 1 220px" }}><span className="hp-label">Team</span><select className="hp-input" value={team} onChange={(e) => openTeam(e.target.value)} disabled={!teams[source]}><option value="">{teams[source] ? "Select a team" : "Loading teams…"}</option>{(teams[source] || []).map((t) => <option key={t.id} value={t.id}>{t.name}{t.country ? ` (${t.country})` : ""}</option>)}</select></label>}
        {source === "ncaa" && <form style={{ flex: "1 1 260px", display: "flex", gap: 8, alignItems: "flex-end" }} onSubmit={(e) => { e.preventDefault(); setTeam(""); load("search", { term: name }, setFound); }}><label style={{ flex: 1 }}><span className="hp-label">Or find a player by name</span><input className="hp-input" value={name} onChange={(e) => setName(e.target.value)} /></label><button className="hp-btn" disabled={name.trim().length < 3}>Find</button></form>}
        {source === "recruits" && <label><span className="hp-label">Recruiting class</span><select className="hp-input" style={{ width: "auto" }} value={recruitYear} onChange={(e) => { setRecruitYear(e.target.value); load("recruits", { year: e.target.value }, setList); }}>{RECRUIT_YEARS.map((y) => <option key={y}>{y}</option>)}</select></label>}
      </div>}
      <Notice kind={note?.kind}>{note?.text}</Notice>
      {busy && <LoadingSpinner size={36} minHeight="160px" />}
      {source === "manual" && <section className="hp-card"><div className="hp-cardhead"><h2 style={{ font: "inherit" }}>Add by hand</h2></div>
        <PlayerForm key={manualKey} player={{ International: true, Eligible: year, Source: "manual" }} saveLabel="Add player" onSave={async (f) => {
          const twin = findExisting(all, f);
          if (twin && !window.confirm(`${twin.First} ${twin.Last} is already in the ${twin.Eligible} class. Add another player with that name?`)) throw new Error("cancelled");
          const p = await addPlayer(f, all); await reload(); setManualKey((k) => k + 1); setNote({ kind: "ok", text: `${p.First} ${p.Last} is on the ${p.Eligible} board.` });
        }} /></section>}
      {found && <section className="hp-card">{found.length ? found.map((f) => <button type="button" key={f.id} className="hp-row" onClick={() => openTeam(f.team.id)} style={{ display: "flex", width: "100%", alignItems: "center", gap: 10, padding: "10px 14px", background: "none", border: 0, borderBottom: "1px solid #eef1f5", cursor: "pointer", textAlign: "left", font: "700 15px Arial, sans-serif" }}><img src={f.team.logo} alt="" width={28} height={28} />{f.name}<span style={{ color: "#5b6b84" }}>{f.position} · {f.team.name}</span><span style={{ marginLeft: "auto", color: "#0055a5" }}>Open roster</span></button>) : <Empty title="No college player by that name">Check the spelling, or open the team's roster.</Empty>}</section>}
      {list && <section className="hp-card">
        {list.map((c) => {
          const key = c.Source + c.SourceId;
          const on = findExisting(all, c);
          const age = ageOf(c.Birthday);
          return (
            <div key={key} className="hp-row" style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 14px", flexWrap: "wrap" }}>
              <Headshot p={c} size={44} /><SchoolLogo p={c} size={26} />
              <span style={{ flex: "1 1 200px", minWidth: 0 }}><b>{c.First} {c.Last}</b><span style={{ display: "block", fontSize: 12, color: "#5b6b84" }}>{[c.RecruitRank && `No. ${c.RecruitRank} recruit`, c.School, c.Class, heightText(c.Height), c.Weight && `${c.Weight} lbs`, age && `Age ${age}`, c.International && c.Country].filter((x) => x && x !== "—").join(" · ")}</span></span>
              {on ? <span style={{ fontSize: 13 }}>In {on.Eligible}: <PlayerLink p={on}>view</PlayerLink></span> : <><PositionPicker value={picked[key] || c.Positions} label={`${c.First} ${c.Last} positions`} onChange={(v) => setPicked({ ...picked, [key]: v })} /><button type="button" className="hp-btn orange" style={{ padding: "8px 16px" }} disabled={!!adding} aria-label={`Add ${c.First} ${c.Last}`} onClick={() => add(c)}>{adding === key ? "Adding…" : "Add"}</button></>}
            </div>
          );
        })}
        {!list.length && <Empty title="No players listed">This team's roster isn't out yet.</Empty>}
      </section>}
    </>
  );
}
