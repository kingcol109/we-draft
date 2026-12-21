// src/components/draftSim/TeamStatsPanel.jsx
//
// The Draft Sim Roster tab's Stats view (user, 2026-12-18: "should have tabs
// itself … whole team stats and look more like a normal stat page but keep
// dark theme"): a stat page in the sim's dark look — TEAM (team vs.
// opponents, with league ranks), then a full table a tab for passing,
// rushing, receiving, defense, kicking, punting and returns: every player,
// sortable columns, a team total row. ESPN data (utils/nflTeamStats.js).
import { useEffect, useMemo, useState } from "react";
import { fetchTeamSeason, STAT_TABS, TEAM_GROUPS, playersFor, cellOf } from "../../utils/nflTeamStats";
import { GOLD, BODY } from "./simKit";

const EMPTY = { padding: 20, color: "#6f7f99", fontSize: 13, fontFamily: BODY };
const LINE = "1px solid #1a2640";
const TH = { padding: "8px 10px", color: "#8b9bb4", fontSize: 10, fontWeight: 900, letterSpacing: "0.08em", textAlign: "right", whiteSpace: "nowrap", borderBottom: "1px solid #24324d", background: "#0e1728" };
const TD = { padding: "7px 10px", color: "#dbe4f0", fontSize: 12, fontWeight: 700, fontFamily: BODY, textAlign: "right", whiteSpace: "nowrap", borderBottom: LINE };

export default function TeamStatsPanel({ team, teamName, c1 }) {
  const [got, setGot] = useState({});
  const [tab, setTab] = useState("team");
  useEffect(() => {
    if (got[team]) return undefined;
    let live = true;
    fetchTeamSeason(team)
      .then((d) => live && setGot((m) => ({ ...m, [team]: d })))
      .catch(() => live && setGot((m) => ({ ...m, [team]: { failed: true } })));
    return () => { live = false; };
  }, [team, got]);
  const d = got[team];
  const tabs = [["team", "Team"], ...STAT_TABS.map((t) => [t.key, t.label])];
  return (
    <div>
      <div style={{ display: "flex", gap: 0, overflowX: "auto", borderBottom: "1px solid #24324d", padding: "0 8px" }}>
        {tabs.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} style={{
            background: "none", border: "none", cursor: "pointer", padding: "10px 12px", whiteSpace: "nowrap",
            color: tab === k ? "#fff" : "#8b9bb4", fontSize: 11, fontWeight: 900, letterSpacing: "0.12em",
            borderBottom: `2px solid ${tab === k ? GOLD : "transparent"}`, marginBottom: -1,
          }}>{label.toUpperCase()}</button>
        ))}
      </div>
      {!d ? <div style={EMPTY}>Loading stats…</div>
        : d.failed || !d.games ? <div style={EMPTY}>Stats unavailable.</div>
        : (
          <>
            <div style={{ display: "flex", alignItems: "baseline", gap: 12, padding: "12px 14px 10px", flexWrap: "wrap" }}>
              {d.record && <span style={{ color: "#fff", fontWeight: 900, fontSize: 22 }}>{d.record}</span>}
              {d.standing && <span style={{ color: "#c9d4e5", fontWeight: 800, fontSize: 12, fontFamily: BODY }}>{d.standing}</span>}
              <span style={{ color: "#6f7f99", fontWeight: 800, fontSize: 11, fontFamily: BODY }}>{d.season} regular season · {d.games} games</span>
            </div>
            {tab === "team" ? <TeamTable d={d} teamName={teamName} c1={c1} />
              : <PlayerTable key={`${team}-${tab}`} d={d} tab={STAT_TABS.find((t) => t.key === tab)} c1={c1} />}
          </>
        )}
    </div>
  );
}

function Scroll({ children }) {
  return <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>{children}</div>;
}

// Team vs. opponents, grouped like a team stat page, with league ranks.
function TeamTable({ d, teamName, c1 }) {
  return (
    <Scroll>
      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 420 }}>
        <thead>
          <tr>
            <th style={{ ...TH, textAlign: "left" }}>STAT</th>
            <th style={TH}>{(teamName || "TEAM").toUpperCase()}</th>
            <th style={TH}>NFL RANK</th>
            <th style={TH}>OPPONENTS</th>
          </tr>
        </thead>
        <tbody>
          {TEAM_GROUPS.map(([group, rows]) => [
            <tr key={group}>
              <td colSpan={4} style={{ padding: "10px 10px 6px", color: "#c9d4e5", fontSize: 11, fontWeight: 900, letterSpacing: "0.14em", borderBottom: LINE, background: "#0b1322" }}>
                <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: c1, marginRight: 7 }} />{group.toUpperCase()}
              </td>
            </tr>,
            ...rows.map(([label, f]) => {
              const own = f(d.team);
              const opp = f(d.opp);
              return (
                <tr key={`${group}-${label}`}>
                  <td style={{ ...TD, textAlign: "left", color: "#c9d4e5" }}>{label}</td>
                  <td style={{ ...TD, color: "#fff", fontWeight: 900 }}>{own?.d ?? "—"}</td>
                  <td style={{ ...TD, color: rankHue(own?.rank) }}>{own?.rank ? own.rank.replace("Tied-", "T-") : ""}</td>
                  <td style={TD}>{opp?.d ?? "—"}</td>
                </tr>
              );
            }),
          ])}
        </tbody>
      </table>
    </Scroll>
  );
}
// Top 8 gold, bottom 8 muted red — ESPN ranks "best" first for each stat.
function rankHue(rank) {
  const n = parseInt(String(rank || "").replace(/\D/g, ""), 10);
  if (!n) return "#6f7f99";
  if (n <= 8) return GOLD;
  if (n >= 25) return "#e07a6f";
  return "#8b9bb4";
}

// Every player for one tab: sortable columns, the team's total last.
function PlayerTable({ d, tab, c1 }) {
  const players = useMemo(() => playersFor(d.results, tab), [d, tab]);
  const [sort, setSort] = useState(null); // column index, or null = the tab's default
  const [asc, setAsc] = useState(false);
  const rows = useMemo(() => {
    if (sort == null) return players;
    const col = tab.cols[sort];
    return [...players].sort((a, b) => {
      const x = cellOf(a.stats, col)?.v ?? -Infinity;
      const y = cellOf(b.stats, col)?.v ?? -Infinity;
      return asc ? x - y : y - x;
    });
  }, [players, sort, asc, tab]);
  if (!players.length) return <div style={EMPTY}>No {tab.label.toLowerCase()} stats this season.</div>;
  const clickSort = (i) => {
    if (sort === i) setAsc((v) => !v);
    else { setSort(i); setAsc(false); }
  };
  const sticky = { position: "sticky", left: 0, zIndex: 1 };
  return (
    <Scroll>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th style={{ ...TH, ...sticky, textAlign: "left", minWidth: 150 }}>PLAYER</th>
            {tab.cols.map(([label], i) => (
              <th key={label} onClick={() => clickSort(i)} style={{ ...TH, cursor: "pointer", color: sort === i ? GOLD : TH.color }}>
                {label}{sort === i ? (asc ? " ▲" : " ▼") : ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((p, r) => (
            <tr key={p.id || p.name}>
              <td style={{ ...TD, ...sticky, textAlign: "left", background: r % 2 ? "#0f1829" : "#0c1424", borderLeft: `3px solid ${c1}` }}>
                <span style={{ color: "#fff", fontWeight: 900 }}>{p.name}</span>
                <span style={{ color: "#6f7f99", fontWeight: 800, marginLeft: 6, fontSize: 11 }}>{p.pos}</span>
              </td>
              {tab.cols.map((col, i) => {
                const c = cellOf(p.stats, col);
                return <td key={col[0]} style={{ ...TD, background: r % 2 ? "#0f1829" : "transparent", color: sort === i ? "#fff" : TD.color }}>{c?.d ?? "—"}</td>;
              })}
            </tr>
          ))}
          <tr>
            <td style={{ ...TD, ...sticky, textAlign: "left", background: "#0b1322", color: GOLD, fontWeight: 900, letterSpacing: "0.1em", borderTop: "1px solid #24324d" }}>TEAM</td>
            {tab.cols.map((col) => {
              const c = col[0] === "GP" ? { d: String(d.games) } : cellOf(d.team, col);
              return <td key={col[0]} style={{ ...TD, background: "#0b1322", color: "#fff", fontWeight: 900, borderTop: "1px solid #24324d" }}>{c?.d ?? ""}</td>;
            })}
          </tr>
        </tbody>
      </table>
    </Scroll>
  );
}
