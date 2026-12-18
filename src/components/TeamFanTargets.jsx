// src/components/TeamFanTargets.jsx
//
// The NFL team page's Targets tab: look any prospect up against the team
// (user, 2026-12-18) — his board rank, where every fan takes him in the
// Draft Sim, how often this team's fans took him, the staff fit, and
// whether he's in range at one of the team's picks. The targets list
// itself is the WX list, filled from the sim in Admin → WX → NFL Targets
// ("Fan picks" / "Fill from sim") — not shown here on its own.
// Data (utils/draftSim/targets.js): compSnapshots/simTeam_{year}_{TEAM} and
// simIndex_{year} — two reads, cached for the page session.
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { simTeamDoc, simIndexDoc } from "../utils/draftSim/insights";
import { parseIndex, parseTable, lookup, searchPlayers } from "../utils/draftSim/targets";
import { playerHref } from "../utils/events";
import { SIM_YEAR } from "../utils/draftSim/years";

const BODY = "Arial, sans-serif";
const card = { background: "#fff", borderRadius: 14, boxShadow: "0 1px 3px rgba(0,0,0,0.07), 0 0 0 1px #e6ebf2", overflow: "hidden" };
const tint = (hex, a) => (/^#[0-9a-f]{6}$/i.test(hex || "") ? `${hex}${a}` : "transparent");

// year: the class; teamKey: "NYJ"; nick: "Jets"; fitRows: teamTargets rows
// ({ i, s }) — the staff fit.
export default function TeamFanTargets({ teamKey, teamName, nick, year = SIM_YEAR, fitRows, color1, isMobile }) {
  const [team, setTeam] = useState(undefined);
  const [index, setIndex] = useState(null);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState(null);
  useEffect(() => {
    let live = true;
    setTeam(undefined);
    setPicked(null);
    setQ("");
    Promise.all([getSiteSnapshot(simTeamDoc(year, teamKey)), getSiteSnapshot(simIndexDoc(year))])
      .then(([t, i]) => { if (live) { setTeam(t || null); setIndex(i ? parseIndex(i) : null); } });
    return () => { live = false; };
  }, [teamKey, year]);

  const fits = useMemo(() => Object.fromEntries((fitRows || []).filter((r) => r.E == null || String(r.E) === String(year)).map((r) => [r.i, r.s])), [fitRows, year]);
  const table = useMemo(() => parseTable(team?.table), [team]);
  const held = useMemo(() => team?.held || [], [team]);
  const matches = useMemo(() => (index && q.trim().length >= 2 ? searchPlayers(index, q) : []), [index, q]);
  const name = nick || teamName;

  if (!team || !index) return null;

  return (
    <div style={{ marginBottom: 22 }}>
      {/* Look anyone up. */}
      <div style={{ ...card, padding: isMobile ? 12 : 16 }}>
        <label htmlFor="tgt-search" style={{ display: "block", fontFamily: BODY, fontSize: 11, fontWeight: 900, letterSpacing: "0.1em", textTransform: "uppercase", color: "#6b7685", marginBottom: 8 }}>
          Look up any {year} prospect
        </label>
        <input id="tgt-search" type="search" value={q} autoComplete="off" placeholder="Name, school or position"
          onChange={(e) => { setQ(e.target.value); setPicked(null); }}
          style={{ width: "100%", boxSizing: "border-box", border: `2px solid ${tint(color1, "44")}`, borderRadius: 10, padding: "10px 12px", fontFamily: BODY, fontSize: 15, fontWeight: 700, color: "#1a1f2b", outline: "none" }} />
        {!picked && matches.length > 0 && (
          <div role="listbox" style={{ marginTop: 8, display: "grid", gap: 4 }}>
            {matches.map((p) => (
              <button key={p.id} type="button" role="option" aria-selected={false} onClick={() => setPicked(p)}
                style={{ display: "flex", alignItems: "center", gap: 10, textAlign: "left", border: "1px solid #eef1f5", background: "#f8fafc", borderRadius: 8, padding: "8px 10px", cursor: "pointer", fontFamily: BODY }}>
                <PosChip pos={p.pos} color1={color1} />
                <span style={{ flex: 1, minWidth: 0, fontWeight: 900, color: "#1a1f2b", fontSize: 14 }}>{p.name}</span>
                <span style={{ color: "#6b7685", fontSize: 12, fontWeight: 700 }}>{p.school}</span>
              </button>
            ))}
          </div>
        )}
        {!picked && q.trim().length >= 2 && !matches.length && <div style={{ marginTop: 8, fontFamily: BODY, fontSize: 13, color: "#6b7685", fontWeight: 700 }}>No {year} prospect by that name on the board.</div>}
        {picked && <Lookup p={lookup(picked, { held, table, fits })} name={name} color1={color1} isMobile={isMobile} onClear={() => { setPicked(null); setQ(""); }} />}
      </div>

    </div>
  );
}

const PosChip = ({ pos, color1 }) => <span style={{ flexShrink: 0, background: color1, color: "#fff", borderRadius: 5, padding: "2px 8px", fontWeight: 900, fontSize: 12, letterSpacing: "0.04em", fontFamily: BODY }}>{pos}</span>;
const where = (p) => (p.n >= 5 && p.lo != null ? (p.lo === p.hi ? `No. ${p.lo}` : `Nos. ${p.lo}–${p.hi}`) : `board No. ${p.rank}`);

// One looked-up player against the team.
function Lookup({ p, name, color1, isMobile, onClear }) {
  const href = playerHref(p);
  const verdict = p.near != null ? `In range at the ${name}' No. ${p.near} pick.`
    : p.when === "before" ? `Usually gone before the ${name} pick.`
      : p.when === "after" ? `Usually there after the ${name}' last pick.`
        : p.when === "between" ? `Usually goes between ${name} picks.` : "";
  const cell = (big, small) => (
    <div style={{ flex: 1, minWidth: isMobile ? "40%" : 0, textAlign: "center", padding: "10px 6px", background: "#f5f7fa", borderRadius: 10 }}>
      <div style={{ fontSize: 22, fontWeight: 900, color: "#1a1f2b", fontVariantNumeric: "tabular-nums" }}>{big}</div>
      <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", color: "#6b7685", marginTop: 2 }}>{small}</div>
    </div>
  );
  return (
    <div style={{ marginTop: 12, borderTop: "1px solid #eef1f5", paddingTop: 12, fontFamily: BODY }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <PosChip pos={p.pos} color1={color1} />
        {href ? <Link to={href} style={{ fontWeight: 900, fontSize: 18, color: "#1a1f2b", textDecoration: "none", textTransform: "uppercase" }}>{p.name}</Link>
          : <span style={{ fontWeight: 900, fontSize: 18, color: "#1a1f2b", textTransform: "uppercase" }}>{p.name}</span>}
        <span style={{ color: "#5f6b7a", fontWeight: 800, fontSize: 13 }}>{p.school}</span>
        <button type="button" onClick={onClear} style={{ marginLeft: "auto", border: "none", background: "none", color: color1, fontWeight: 900, fontSize: 12, cursor: "pointer", fontFamily: BODY }}>Clear ✕</button>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        {cell(p.rank ? `#${p.rank}` : "—", "Board rank")}
        {cell(p.n >= 5 && p.med != null ? p.med : "—", "Sim ADP (all fans)")}
        {cell(p.fan ? p.fan.toLocaleString() : "0", `Times ${name} fans took him`)}
        {cell(p.fit != null ? Math.round(p.fit) : "—", "Staff fit")}
      </div>
      {verdict && <div style={{ marginTop: 10, fontSize: 14, fontWeight: 800, color: "#3a4352" }}>{verdict}{p.n >= 5 ? ` Fans take him ${where(p)}.` : ""}</div>}
    </div>
  );
}
