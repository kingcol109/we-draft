// src/components/terminal/XModes.jsx — We-Draft X's two finders.
//   XPlayersMode  every college player with eligibility left: position,
//                 home state, eligibility, level played, projected level,
//                 portal, the member's rating; best first. Pick a
//                 position for its stats: a Stats view (a sortable table)
//                 and a minimum on each stat (xMatch.mjs STAT_COLS)
//   XNeedsMode    teams by level (P4 / G5 / FCS) and their needs; a team
//                 opens in the Teams view with "Players who fit"
// Data: utils/x.js loadXData (xData — X members and admins only).
import React, { useMemo, useState } from "react";
import { T } from "./theme";
import { eligText, xKey } from "../../utils/x";
import { LEVELS, MATCH_GROUPS, GROUP_NAME, TIER_NAME, STAT_COLS, projectedLevel } from "../../utils/xMatch.mjs";
import { openingOf, OPENING } from "../../utils/terminalTeams";
import { XRating, TeamLogo } from "./XParts";

const PAGE = 50;
const PROJ = [["", "Any projection"], ["2", "P4 starter+"], ["4", "G5 starter+"], ["6", "FCS starter+"]];

export function XPlayersMode({ x, ratings, onRate, onOpen }) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const [state, setState] = useState("");
  const [elig, setElig] = useState(1);
  const [level, setLevel] = useState("");
  const [proj, setProj] = useState("");
  const [portal, setPortal] = useState(false);
  const [rated, setRated] = useState(false);
  const [sort, setSort] = useState("best");
  const [shown, setShown] = useState(PAGE);
  const [view, setView] = useState("list"); // list | stats
  const [mins, setMins] = useState({}); // stat column → minimum
  const [statSort, setStatSort] = useState(null); // stat column, best first
  const cols = STAT_COLS[group] || null;
  const pickGroup = (g) => { setGroup(g); setMins({}); setStatSort(null); setShown(PAGE); };
  const states = useMemo(() => [...new Set((x?.players || []).map((p) => p.st).filter(Boolean))].sort(), [x]);
  const list = useMemo(() => {
    if (!x) return [];
    const qq = q.trim().toLowerCase();
    const out = x.players.filter((p) => (p.e ?? 0) >= elig
      && (!group || p.g === group) && (!state || p.st === state) && (!level || p.level === level)
      && (!proj || projectedLevel(p.v, x.bands).tier <= Number(proj))
      && (!portal || p.f === "p") && (!rated || ratings[xKey(p)] != null)
      && (!qq || p.n.toLowerCase().includes(qq) || p.school.toLowerCase().includes(qq))
      && Object.entries(mins).every(([i, m]) => m === "" || (p.stats && p.stats[i] >= Number(m))));
    const by = {
      best: (a, b) => b.v - a.v,
      rating: (a, b) => (ratings[xKey(b)] ?? -1) - (ratings[xKey(a)] ?? -1) || b.v - a.v,
      elig: (a, b) => (b.e ?? 0) - (a.e ?? 0) || b.v - a.v,
      name: (a, b) => a.n.localeCompare(b.n),
    }[sort];
    if (statSort != null) return out.sort((a, b) => (b.stats?.[statSort] ?? -1) - (a.stats?.[statSort] ?? -1) || b.v - a.v);
    return out.sort(by);
  }, [x, q, group, state, elig, level, proj, portal, rated, sort, ratings, mins, statSort]);
  const reset = (fn) => (v) => { fn(v); setShown(PAGE); };

  if (!x) return <div className="st-live" style={{ color: T.dim, padding: 20 }}>Loading every college roster…</div>;
  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ fontFamily: T.head, fontSize: 44, lineHeight: 1, letterSpacing: ".02em" }}>Players</div>
      <div className="st-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <input value={q} onChange={(e) => reset(setQ)(e.target.value)} placeholder="Name or school" style={{ flex: "1 1 220px", padding: "9px 12px", fontSize: 14 }} />
          <select value={state} onChange={(e) => reset(setState)(e.target.value)} style={{ padding: "8px 10px", fontSize: 13 }}>
            <option value="">Any home state</option>
            {states.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={elig} onChange={(e) => reset(setElig)(Number(e.target.value))} style={{ padding: "8px 10px", fontSize: 13 }}>
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}+ season{n === 1 ? "" : "s"} left</option>)}
          </select>
          <select value={proj} onChange={(e) => reset(setProj)(e.target.value)} style={{ padding: "8px 10px", fontSize: 13 }}>
            {PROJ.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select value={statSort != null ? "" : sort} onChange={(e) => { setStatSort(null); setSort(e.target.value); }} style={{ padding: "8px 10px", fontSize: 13 }}>
            {statSort != null && <option value="">By {cols?.[statSort]?.[2]}</option>}
            <option value="best">Best projected</option><option value="rating">My rating</option><option value="elig">Most eligibility</option><option value="name">Name</option>
          </select>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <div className="st-seg" style={{ flexWrap: "wrap" }}>
            {[["", "All"], ...MATCH_GROUPS.map((g) => [g, g])].map(([k, l]) => <button key={k || "all"} type="button" className={group === k ? "on" : ""} onClick={() => pickGroup(k)}>{l}</button>)}
          </div>
          <div className="st-seg">
            {[["", "All levels"], ...LEVELS].map(([k, l]) => <button key={k || "all"} type="button" className={level === k ? "on" : ""} onClick={() => reset(setLevel)(k)}>{l}</button>)}
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: T.dim }}><input type="checkbox" checked={portal} onChange={(e) => reset(setPortal)(e.target.checked)} /> In the portal</label>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: T.dim }}><input type="checkbox" checked={rated} onChange={(e) => reset(setRated)(e.target.checked)} /> Rated by me</label>
          <div className="st-seg" style={{ marginLeft: "auto" }}>
            <button type="button" className={view === "list" ? "on" : ""} onClick={() => setView("list")}>List</button>
            <button type="button" className={view === "stats" ? "on" : ""} onClick={() => setView("stats")}>Stats</button>
          </div>
          <span style={{ fontSize: 13, color: T.faint }}>{list.length.toLocaleString()} players</span>
        </div>
        {cols && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", paddingTop: 4, borderTop: `1px solid ${T.line}` }}>
            <span className="st-label" style={{ marginRight: 4 }}>2026 stats, at least</span>
            {cols.map(([, , label], i) => (
              <label key={label} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12.5, color: T.dim, background: T.panel2, borderRadius: 8, padding: "3px 4px 3px 9px" }}>
                {label}
                <input value={mins[i] ?? ""} inputMode="decimal" placeholder="–" onChange={(e) => { const v = e.target.value.replace(/[^\d.]/g, ""); setMins((m) => ({ ...m, [i]: v })); setShown(PAGE); }}
                  style={{ width: 52, padding: "4px 6px", fontSize: 12.5 }} />
              </label>
            ))}
            {Object.values(mins).some((v) => v) && <button type="button" className="st-btn st-btn-ghost" style={{ minHeight: 28, fontSize: 12.5 }} onClick={() => setMins({})}>Clear</button>}
          </div>
        )}
      </div>
      {view === "stats" && !cols && <div className="st-card" style={{ color: T.dim, fontSize: 14 }}>{group === "OL" ? "Offensive linemen don't have individual stats." : "Pick a position to see its stats."}</div>}
      {view === "stats" && cols && (
        <div className="st-card" style={{ padding: 0, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
            <thead>
              <tr style={{ color: T.faint, fontSize: 12, textAlign: "right" }}>
                <th style={{ textAlign: "left", padding: "10px 14px", fontWeight: 600 }}>Player</th>
                <th style={{ padding: "10px 8px", fontWeight: 600 }}>Elig</th>
                {cols.map(([, , label], i) => (
                  <th key={label} onClick={() => { setStatSort(statSort === i ? null : i); setShown(PAGE); }} title="Sort"
                    style={{ padding: "10px 8px", fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap", color: statSort === i ? T.gold : undefined }}>{label}{statSort === i ? " ↓" : ""}</th>
                ))}
                <th style={{ padding: "10px 14px", fontWeight: 600 }}>Rating</th>
              </tr>
            </thead>
            <tbody>
              {list.slice(0, shown).map((p) => (
                <tr key={p.id} className="st-row" onClick={() => onOpen(p)} style={{ cursor: "pointer", borderTop: `1px solid ${T.line}`, textAlign: "right" }}>
                  <td style={{ textAlign: "left", padding: "8px 14px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <TeamLogo src={x.teamById.get(p.team)?.logo} size={24} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{p.n}{p.f === "p" && <span style={{ marginLeft: 6, fontSize: 10.5, color: T.gold }}>PORTAL</span>}</div>
                        <div style={{ fontSize: 12, color: T.faint, whiteSpace: "nowrap" }}>{p.pos} · {p.school}</div>
                      </div>
                    </div>
                  </td>
                  <td style={{ padding: "8px", color: T.dim, whiteSpace: "nowrap" }}>{p.e == null ? "–" : p.e}</td>
                  {cols.map(([, , label], i) => <td key={label} style={{ padding: "8px", fontVariantNumeric: "tabular-nums", color: statSort === i ? T.text : T.dim, fontWeight: statSort === i ? 700 : 400 }}>{p.stats ? p.stats[i].toLocaleString() : "–"}</td>)}
                  <td style={{ padding: "6px 14px" }}><div style={{ display: "flex", justifyContent: "flex-end" }}><XRating size="sm" value={ratings[xKey(p)] ?? null} onSave={(n) => onRate(p, n)} /></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(view === "list" || !cols) && list.slice(0, shown).map((p) => (
        <div key={p.id} className="st-row" onClick={() => onOpen(p)} style={{ display: "flex", alignItems: "center", gap: 14, padding: "10px 14px", borderRadius: 12, background: T.panel, cursor: "pointer" }}>
          <TeamLogo src={x.teamById.get(p.team)?.logo} size={32} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {p.n} <span style={{ fontWeight: 500, fontSize: 12.5, color: T.faint }}>· {p.pos} · {p.school}</span>
              {p.f === "p" && <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, color: T.gold, background: "rgba(255,255,255,.06)", borderRadius: 6, padding: "2px 7px" }}>Portal</span>}
            </div>
            <div style={{ fontSize: 12.5, color: T.dim, marginTop: 2 }}>{[p.home, p.ts ? `${p.ts}★ transfer` : "", p.rs ? `${p.rs}★ recruit` : "", p.role === "starter" ? "Starter" : ""].filter(Boolean).join(" · ") || "—"}</div>
          </div>
          <span style={{ fontSize: 12.5, color: T.dim, minWidth: 86, textAlign: "right" }}>{eligText(p.e, true)}</span>
          <span style={{ fontSize: 12.5, fontWeight: 600, minWidth: 116, textAlign: "right", color: p.c < 0.35 ? T.faint : T.text }} title={p.c < 0.35 ? "Limited data" : undefined}>{projectedLevel(p.v, x.bands).label}{p.c < 0.35 ? "?" : ""}</span>
          <XRating size="sm" value={ratings[xKey(p)] ?? null} onSave={(n) => onRate(p, n)} />
        </div>
      ))}
      {list.length > shown && <button type="button" className="st-btn" style={{ alignSelf: "flex-start" }} onClick={() => setShown((n) => n + PAGE)}>Show more</button>}
    </div>
  );
}

export function XNeedsMode({ x, onOpenTeam }) {
  const [level, setLevel] = useState("P4");
  const [group, setGroup] = useState("");
  const [minNeed, setMinNeed] = useState(0);
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    if (!x) return [];
    const needAt = (t) => (group ? t.need[group] ?? (group === "EDGE" ? t.need.DL : null) ?? 0 : Math.max(...Object.values(t.need)));
    return x.teams.filter((t) => (!level || t.level === level) && (!q || t.school.toLowerCase().includes(q.toLowerCase())) && needAt(t) >= minNeed)
      .map((t) => ({ t, n: needAt(t) })).sort((a, b) => b.n - a.n || a.t.tier - b.t.tier || a.t.school.localeCompare(b.t.school));
  }, [x, level, group, minNeed, q]);
  if (!x) return <div className="st-live" style={{ color: T.dim, padding: 20 }}>Loading teams…</div>;
  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ fontFamily: T.head, fontSize: 44, lineHeight: 1, letterSpacing: ".02em" }}>Team needs</div>
      <div className="st-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <div className="st-seg">{[...LEVELS, ["", "All"]].map(([k, l]) => <button key={k || "all"} type="button" className={level === k ? "on" : ""} onClick={() => setLevel(k)}>{l}</button>)}</div>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="School" style={{ flex: "0 1 200px", padding: "8px 12px", fontSize: 13.5 }} />
          <select value={minNeed} onChange={(e) => setMinNeed(Number(e.target.value))} style={{ padding: "8px 10px", fontSize: 13 }}>
            <option value={0}>Any need</option>
            {OPENING.filter(([v]) => v > 0).map(([v, l]) => <option key={v} value={v - 0.5}>{l} or more</option>)}
          </select>
          <span style={{ marginLeft: "auto", fontSize: 13, color: T.faint }}>{list.length} teams</span>
        </div>
        <div className="st-seg" style={{ flexWrap: "wrap" }}>
          {[["", "Biggest need"], ...MATCH_GROUPS.map((g) => [g, g])].map(([k, l]) => <button key={k || "all"} type="button" className={group === k ? "on" : ""} onClick={() => setGroup(k)}>{l}</button>)}
        </div>
      </div>
      {list.map(({ t }) => {
        const top = Object.entries(t.need).filter(([, v]) => v >= 1.5).sort((a, b) => b[1] - a[1]).slice(0, 4);
        return (
          <div key={t.id} className="st-row" onClick={() => onOpenTeam(t)} style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 16px", borderRadius: 12, background: T.panel, cursor: "pointer" }}>
            <TeamLogo src={t.logo} size={38} />
            <div style={{ width: 230, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 15.5 }}>{t.school}</div>
              <div style={{ fontSize: 12.5, color: T.faint }}>{t.conf} · {TIER_NAME[t.tier]}</div>
            </div>
            <div style={{ flex: 1, display: "flex", gap: 6, flexWrap: "wrap" }}>
              {(group ? [[group, t.need[group] ?? t.need.DL ?? 0]] : top).map(([g, v]) => {
                const o = openingOf(v);
                return <span key={g} title={GROUP_NAME[g]} style={{ fontSize: 12.5, fontWeight: 600, color: o[2], background: "rgba(255,255,255,.05)", borderRadius: 999, padding: "4px 10px" }}>{g} · {o[1]}</span>;
              })}
              {!group && !top.length && <span style={{ fontSize: 12.5, color: T.faint }}>No big needs</span>}
            </div>
            <span style={{ color: T.faint }}>›</span>
          </div>
        );
      })}
    </div>
  );
}
