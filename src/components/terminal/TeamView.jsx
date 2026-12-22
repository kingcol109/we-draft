// src/components/terminal/TeamView.jsx — the Scouting Terminal's Teams
// mode: any team we have (FBS + FCS schools with a CFBD roster), its full
// roster with the user's grades, a Roster Outlook per position group, team
// stats and the schedule.
//
// Reads per team (all read-only; pure helpers in utils/terminalTeams.js):
//   cfbRosters/{CFBDTeamId}             roster + season stats
//   compSnapshots/_portal_{slug}        FBS only — fates, roles, eligibility,
//                                       signees, Portal Sim needs
//   schedule26 Home == / Away == school two queries — results + record
//   cfbLeaders/teams                    one doc for every FBS team, once a session
//   today's portal, once a session      config/portalManual, the _portal_board
//                                       parts, players InPortal == true — who's
//                                       in the portal (or committed) right now,
//                                       over the _portal_{slug} snapshot
// A name opens TeamPlayerCard (bio, status, the user's evaluation edited in
// place); "Open in Scout" from there.
// plus the schools collection once a session (the picker).
// Never PFF data.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "../../firebase";
import { T, GradePill } from "./theme";
import { statSummary } from "../../utils/scoutTerminal";
import { portalTeamSlug } from "../../utils/portalTeams";
import { fetchPortalBoard, fetchPortalManual } from "../../utils/portalData";
import TeamPlayerCard from "./TeamPlayerCard";
import {
  teamsFromSchools, conferencesOf, searchTeams, classOf, heightOf, groupOfRow, productionOf, GROUPS, OFFENSE, DEFENSE,
  ROSTER_SORTS, FATE_LABEL, FATE_SHORT, buildOutlook, openingOf, OPENING, teamGames, recordOf, liveFates, withLive, eligLeft, outOfElig, LEAVING,
} from "../../utils/terminalTeams";

const LS_TEAM = "st.teams.last";
const LS_TAB = "st.teams.tab";
const lsGet = (k) => { try { return window.localStorage.getItem(k) || ""; } catch { return ""; } };
const lsSet = (k, v) => { try { window.localStorage.setItem(k, v); } catch { /* private mode */ } };

// ── Session caches ──
let schoolsP = null;
const loadTeams = () => {
  schoolsP ||= getDocs(collection(db, "schools")).then((s) => teamsFromSchools(s.docs.map((d) => d.data())))
    .catch((e) => { schoolsP = null; throw e; });
  return schoolsP;
};
let leadersP = null;
const loadLeaders = () => {
  leadersP ||= getDoc(doc(db, "cfbLeaders", "teams")).then((d) => (d.exists() ? d.data() : {})).catch(() => { leadersP = null; return {}; });
  return leadersP;
};
// Today's portal — every source, once a session (a source that fails is skipped).
let liveP = null;
const loadLivePortal = () => {
  liveP ||= Promise.all([
    fetchPortalManual().catch(() => ({})),
    fetchPortalBoard().then((b) => b.entries || []).catch(() => []),
    getDocs(query(collection(db, "players"), where("InPortal", "==", true))).then((q) => q.docs.map((d) => d.data())).catch(() => []),
  ]).then(([manual, board, wdInPortal]) => ({ manual, board, wdInPortal }));
  return liveP;
};
const teamCache = {};
function loadTeam(team) {
  const k = team.school;
  if (!teamCache[k]) {
    teamCache[k] = Promise.all([
      getDoc(doc(db, "cfbRosters", team.teamId)).then((s) => (s.exists() ? s.data() : null)).catch(() => null),
      team.fbs ? getDoc(doc(db, "compSnapshots", `_portal_${portalTeamSlug(team.school)}`)).then((s) => (s.exists() ? s.data() : null)).catch(() => null) : null,
      Promise.all([
        getDocs(query(collection(db, "schedule26"), where("Home", "==", team.school))),
        getDocs(query(collection(db, "schedule26"), where("Away", "==", team.school))),
      ]).then(([h, a]) => [...h.docs, ...a.docs].map((d) => ({ id: d.id, ...d.data() }))).catch(() => []),
    ]).then(([roster, portal, games]) => ({ roster, portal, games: teamGames(games, team.school) }));
    teamCache[k].catch(() => { delete teamCache[k]; });
  }
  return teamCache[k];
}

function useWidth() {
  const [w, setW] = useState(() => (typeof window === "undefined" ? 1400 : window.innerWidth));
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w;
}

const Logo = ({ src, size = 28, name }) => (
  <div style={{ width: size, height: size, flex: "0 0 auto", display: "flex", alignItems: "center", justifyContent: "center" }}>
    {src
      ? <img src={src} alt="" loading="lazy" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
      : <span style={{ fontSize: size * 0.42, fontWeight: 700, color: T.faint }}>{String(name || "?")[0]}</span>}
  </div>
);
const Stars = ({ n }) => (n ? <span style={{ color: T.gold, fontSize: 11, letterSpacing: 1 }} title={`${n}-star recruit`}>{"★".repeat(Math.min(5, n))}</span> : <span style={{ color: T.faint, fontSize: 12 }}>–</span>);
const WdDot = () => <span title="On We-Draft.com" style={{ display: "inline-block", width: 6, height: 6, borderRadius: 6, background: T.gold, marginLeft: 7, verticalAlign: "middle", opacity: 0.85 }} />;
const OpeningTag = ({ v }) => {
  const [, label, color] = openingOf(v);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 650, color, background: `${color}1a`, borderRadius: 999, padding: "4px 10px", whiteSpace: "nowrap" }}>
      <span style={{ width: 7, height: 7, borderRadius: 7, background: color }} />{label}
    </span>
  );
};
const pct = (x) => (x == null ? "–" : `${Math.round(x * 100)}%`);

// ── Team picker ──
function Picker({ teams, current, onPick, wide }) {
  const [text, setText] = useState("");
  const [conf, setConf] = useState("");
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  const confs = useMemo(() => conferencesOf(teams), [teams]);
  const list = useMemo(() => searchTeams(teams, text, conf), [teams, text, conf]);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);
  const pick = (t) => { onPick(t.school); setText(""); setOpen(false); };
  return (
    <div ref={boxRef} style={{ position: "relative", display: "flex", gap: 10, alignItems: "center", flexWrap: wide ? "nowrap" : "wrap" }}>
      <input value={text} placeholder={current ? `Search teams (now: ${current.school})` : "Search teams"} onFocus={() => setOpen(true)}
        onChange={(e) => { setText(e.target.value); setOpen(true); }}
        onKeyDown={(e) => { if (e.key === "Enter" && list[0]) pick(list[0]); if (e.key === "Escape") setOpen(false); }}
        style={{ flex: 1, minWidth: 200, height: 40, padding: "0 14px", fontSize: 14 }} />
      <select value={conf} onChange={(e) => { setConf(e.target.value); setOpen(true); }} style={{ height: 40, padding: "0 10px", fontSize: 13.5 }}>
        <option value="">All conferences</option>
        {confs.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
      {open && (
        <div className="st-scroll" style={{ position: "absolute", top: 46, left: 0, right: 0, maxHeight: 380, background: T.panel2, borderRadius: 14, boxShadow: "0 12px 40px rgba(0,0,0,.55)", zIndex: 20, padding: 6 }}>
          {list.length === 0 && <div style={{ padding: 14, color: T.faint, fontSize: 13 }}>No teams match.</div>}
          {list.slice(0, 120).map((t) => (
            <div key={t.school} className="st-row" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(t)}
              style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 10px", borderRadius: 10, cursor: "pointer", background: current?.school === t.school ? "rgba(246,162,29,.08)" : undefined }}>
              <Logo src={t.logo} size={26} name={t.school} />
              <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{t.school}</span>
              <span style={{ fontSize: 12, color: T.faint }}>{t.conf}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Roster ──
const isLeaving = (r) => !!r._pr && LEAVING.includes(r._pr.f);
const UNITS = [["all", "All"], ["off", "Offense"], ["def", "Defense"], ["st", "Special teams"]];
const SORTS = [["group", "Position"], ["no", "#"], ["name", "Name"], ["yr", "Class"], ["stars", "Stars"], ["prod", "Production"]];

function RosterRow({ r, wide, grade, onOpen, elig }) {
  // We-Draft X shows eligibility left where the class goes.
  const yrText = elig ? (r._elig != null ? (r._elig === 0 ? "Final" : `${r._elig} left`) : "") : classOf(r.yr);
  const fate = r._pr?.f;
  const leaving = fate && fate !== "r" && fate !== "a";
  return (
    <div className="st-row" onClick={onOpen} title={leaving ? FATE_LABEL[fate] : undefined}
      style={{ display: "flex", alignItems: "center", gap: 12, padding: wide ? "9px 14px" : "9px 8px", borderRadius: 10, cursor: "pointer" }}>
      <span style={{ width: 28, textAlign: "right", fontSize: 13, color: T.faint, fontWeight: 600, flex: "0 0 auto" }}>{r.no ?? ""}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14.5, fontWeight: 650, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {r.first} {r.last}{r.slug && <WdDot />}
          {fate && fate !== "r" && <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 600, color: fate === "a" ? T.green : T.dim, background: "rgba(255,255,255,.06)", borderRadius: 6, padding: "2px 7px" }}>{FATE_SHORT[fate]}</span>}
        </div>
        <div style={{ fontSize: 12.5, color: T.faint, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {!wide && <>{r.pos}{yrText ? ` · ${yrText}` : ""}{r.ht ? ` · ${heightOf(r.ht)}, ${r.wt || "–"}` : ""}{r._line ? " · " : ""}</>}
          {r._line || (wide ? (r.home || "") : "")}
        </div>
      </div>
      {wide && <>
        <span style={{ width: 44, fontSize: 13, fontWeight: 600, color: T.dim }}>{r._pr?.sub || r.pos}</span>
        <span style={{ width: elig ? 54 : 34, fontSize: 13, color: T.dim }}>{yrText || "–"}</span>
        <span style={{ width: 70, fontSize: 13, color: T.dim }}>{r.ht ? `${heightOf(r.ht)}, ${r.wt || "–"}` : "–"}</span>
        <span style={{ width: 58, fontSize: 12.5, color: T.dim }} title="Seasons of eligibility left after this one (five in all)">{!elig && r._elig != null ? `${r._elig} left` : ""}</span>
        <span style={{ width: 62 }}><Stars n={r.stars} /></span>
      </>}
      <GradePill grade={grade} size="sm" />
    </div>
  );
}

function RosterTab({ rows, wide, gradeOf, open, elig }) {
  const [unit, setUnit] = useState("all");
  const [sort, setSort] = useState("group");
  const sorts = elig ? SORTS.map(([k, l]) => (k === "yr" ? ["elig", "Eligibility"] : [k, l])) : SORTS;
  const shown = useMemo(() => rows.filter((r) => unit === "all"
    || (unit === "off" && OFFENSE.includes(r._g)) || (unit === "def" && DEFENSE.includes(r._g)) || (unit === "st" && r._g === "ST")), [rows, unit]);
  const sections = useMemo(() => {
    if (sort === "elig") return [["", [...shown].sort((a, b) => (b._elig ?? -1) - (a._elig ?? -1) || ROSTER_SORTS.name(a, b))]];
    if (sort !== "group") return [["", [...shown].sort(ROSTER_SORTS[sort])]];
    return GROUPS.map(([g, label]) => [label, shown.filter((r) => r._g === g).sort((a, b) => ROSTER_SORTS.prod(a, b) || ROSTER_SORTS.stars(a, b))])
      .filter(([, list]) => list.length);
  }, [shown, sort]);
  return (
    <div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
        <div className="st-seg">{UNITS.map(([k, l]) => <button key={k} type="button" className={unit === k ? "on" : ""} onClick={() => setUnit(k)}>{l}</button>)}</div>
        <div className="st-seg">{sorts.map(([k, l]) => <button key={k} type="button" className={sort === k ? "on" : ""} onClick={() => setSort(k)}>{l}</button>)}</div>
        <span style={{ fontSize: 12.5, color: T.faint, marginLeft: "auto" }}><WdDot /> on We-Draft.com</span>
      </div>
      {sections.map(([label, list]) => (
        <div key={label || "all"} className="st-card" style={{ padding: "10px 8px", marginBottom: 12 }}>
          {label && <div style={{ display: "flex", alignItems: "baseline", gap: 8, padding: "6px 14px 8px" }}>
            <span style={{ fontSize: 15, fontWeight: 700 }}>{label}</span><span style={{ fontSize: 12.5, color: T.faint }}>{list.filter((r) => !isLeaving(r)).length}</span>
          </div>}
          {/* Position groups: who's back first, then who's leaving in its own section. */}
          {(label ? list.filter((r) => !isLeaving(r)) : list).map((r) => <RosterRow key={r.id} r={r} wide={wide} grade={gradeOf(r)} onOpen={() => open(r)} elig={elig} />)}
          {label && list.some(isLeaving) && (
            <>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8, padding: "12px 14px 6px", marginTop: 6, borderTop: `1px solid ${T.line}` }}>
                <span className="st-label" style={{ color: T.faint }}>Leaving</span><span style={{ fontSize: 12, color: T.faint }}>{list.filter(isLeaving).length}</span>
              </div>
              {list.filter(isLeaving).map((r) => <RosterRow key={r.id} r={r} wide={wide} grade={gradeOf(r)} onOpen={() => open(r)} elig={elig} />)}
            </>
          )}
        </div>
      ))}
      {!sections.length && <div className="st-card" style={{ color: T.faint, fontSize: 13.5 }}>No players here.</div>}
    </div>
  );
}

// ── Roster Outlook ──
const Stat = ({ label, value, sub }) => (
  <div style={{ minWidth: 92 }}>
    <div className="st-label" style={{ fontSize: 11.5, fontWeight: 500, color: T.faint }}>{label}</div>
    <div style={{ fontSize: 17, fontWeight: 700, marginTop: 2 }}>{value}{sub && <span style={{ fontSize: 12, fontWeight: 500, color: T.faint, marginLeft: 5 }}>{sub}</span>}</div>
  </div>
);
const WANT_WORD = { hole: "Starting spot", upgrade: "Upgrade", talent: "More talent", depth: "Depth", body: "Depth" };

function NameList({ title, items }) {
  if (!items.length) return null;
  return (
    <div style={{ marginTop: 12 }}>
      <div className="st-label" style={{ marginBottom: 4 }}>{title}</div>
      {items.map((it) => (
        <div key={it.key} className={it.open ? "st-row" : undefined} onClick={it.open || undefined}
          style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 8px", borderRadius: 8, cursor: it.open ? "pointer" : "default", fontSize: 13.5 }}>
          <span style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            <span style={{ fontWeight: 600 }}>{it.name}</span>{it.slug && <WdDot />}
            <span style={{ color: T.faint }}>{it.meta ? ` · ${it.meta}` : ""}</span>
          </span>
          {it.grade !== undefined && <GradePill grade={it.grade} size="sm" />}
        </div>
      ))}
    </div>
  );
}

function OutlookTab({ outlook, hasSim, season, rowsById, gradeOf, open, wide }) {
  // Groups open and close on their own — opening one never folds another
  // (that shifted everything under the one clicked).
  const [openGroups, setOpenGroups] = useState(() => new Set());
  const toggleGroup = (k) => setOpenGroups((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const tot = outlook.reduce((m, g) => ({
    total: m.total + g.total, leaving: m.leaving + g.leaving.all, starters: m.starters + g.starters, back: m.back + g.startersBack,
    arr: m.arr + g.arrivals.length, sig: m.sig + g.signees.length,
  }), { total: 0, leaving: 0, starters: 0, back: 0, arr: 0, sig: 0 });
  const next = season ? season + 1 : "";
  const personItem = (pr, meta) => {
    const row = rowsById.get(String(pr.id)) || { id: String(pr.id), slug: pr.slug, first: String(pr.n || "").split(" ")[0], last: String(pr.n || "").split(" ").slice(1).join(" "), pos: pr.pos };
    const canOpen = /^\d+$/.test(String(pr.id)) || !!pr.slug;
    return { key: pr.id, name: pr.n || `${row.first} ${row.last}`, slug: pr.slug || row.slug, meta, grade: canOpen ? gradeOf(row) : undefined, open: canOpen ? () => open(row) : null };
  };
  return (
    <div>
      <div className="st-card" style={{ display: "flex", gap: 28, flexWrap: "wrap", marginBottom: 12 }}>
        <Stat label="On the roster" value={tot.total} />
        <Stat label="Leaving" value={tot.leaving} />
        {hasSim && <Stat label="Starters back" value={tot.back} sub={`of ${tot.starters}`} />}
        {hasSim && <Stat label="Transfers in" value={tot.arr} />}
        {hasSim && <Stat label={`${next || ""} signees`.trim()} value={tot.sig} />}
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span className="st-label" style={{ fontWeight: 500, color: T.faint }}>Opening</span>
          {OPENING.map(([v]) => <OpeningTag key={v} v={v} />)}
        </div>
      </div>
      {outlook.map((g) => {
        const isOpen = openGroups.has(g.group);
        const leaving = g._leavingRows || [];
        return (
          <div key={g.group} className="st-card" style={{ padding: 0, marginBottom: 10, overflow: "hidden" }}>
            <div className="st-row" onClick={() => toggleGroup(g.group)}
              style={{ display: "flex", alignItems: "center", gap: wide ? 22 : 14, flexWrap: "wrap", padding: "14px 18px", cursor: "pointer" }}>
              <div style={{ width: wide ? 150 : "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <span style={{ fontSize: 15, fontWeight: 700 }}>{g.label}</span>
                {!wide && <OpeningTag v={g.need} />}
              </div>
              <Stat label="Roster" value={g.total} sub={g.returning !== g.total ? `${g.returning} back` : undefined} />
              <Stat label="Leaving" value={g.leaving.all} />
              {hasSim && g.starters > 0 && <Stat label="Starters back" value={g.startersBack} sub={`of ${g.starters}`} />}
              <div style={{ minWidth: 120 }}>
                <div className="st-label" style={{ fontSize: 11.5, fontWeight: 500, color: T.faint }}>Production back</div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
                  <span style={{ width: 70, height: 6, borderRadius: 6, background: "rgba(255,255,255,.08)", overflow: "hidden" }}>
                    <span style={{ display: "block", height: "100%", width: pct(g.prodShareBack ?? 0), background: T.blue, borderRadius: 6 }} />
                  </span>
                  <span style={{ fontSize: 13.5, fontWeight: 650 }}>{pct(g.prodShareBack)}</span>
                </div>
              </div>
              {hasSim && <Stat label="Incoming" value={g.arrivals.length + g.signees.length} sub={g.arrivals.length ? `${g.arrivals.length} transfer${g.arrivals.length === 1 ? "" : "s"}` : undefined} />}
              {wide && <div style={{ marginLeft: "auto" }}><OpeningTag v={g.need} /></div>}
              <span style={{ color: T.faint, fontSize: 12, transform: isOpen ? "rotate(180deg)" : "none", transition: "transform .15s" }}>▾</span>
            </div>
            {isOpen && (
              <div style={{ padding: "0 18px 16px", borderTop: `1px solid ${T.line}` }}>
                {hasSim && g.wants.length > 0 && (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12 }}>
                    {g.wants.map((w) => <span key={`${w.sub}${w.kind}`} className="st-chip" style={{ cursor: "default" }}>{WANT_WORD[w.kind] || w.kind}{w.sub ? ` · ${w.sub}` : ""}</span>)}
                  </div>
                )}
                <NameList title="Leaving" items={leaving.map((pr) => personItem(pr, [FATE_LABEL[pr.f], pr.o ? (pr.f === "t" ? `to ${pr.o}` : pr.o) : "", pr.role === "starter" ? "starter" : ""].filter(Boolean).join(" · ")))} />
                <NameList title="Transfers in" items={g.arrivals.map((pr) => personItem(pr, [pr.sub || pr.pos, pr.o ? `from ${pr.o}` : "", pr.e != null ? `${pr.e} yrs left` : ""].filter(Boolean).join(" · ")))} />
                <NameList title={`${next || ""} signees`.trim()} items={g.signees.map((s) => ({ key: s.id, name: s.n, slug: s.slug, meta: [s.sub || s.pos, s.rs ? `${s.rs}★` : "", s.hs, s.st].filter(Boolean).join(" · ") }))} />
                {!leaving.length && !g.arrivals.length && !g.signees.length && !g.wants.length && <div style={{ marginTop: 12, fontSize: 13, color: T.faint }}>No movement in this group.</div>}
              </div>
            )}
          </div>
        );
      })}
      <div style={{ fontSize: 12, color: T.faint, marginTop: 8, lineHeight: 1.6 }}>
        {hasSim
          ? "Leaving counts players out of eligibility (five seasons), declared for the draft, or moving on through the portal — including players in the portal today. Opening level reflects the projected room after departures and additions."
          : "No offseason projection for this team — players in their fifth season and players in the portal today count as leaving; opening level is estimated from returning production and numbers."}
      </div>
    </div>
  );
}

// ── Stats ──
const TEAM_ROWS = {
  Offense: [["Points / game", "ppg"], ["Yards / game", "ypg"], ["Pass yards / game", "passYpg"], ["Rush yards / game", "rushYpg"], ["3rd down %", "thirdPct"], ["Turnover margin / game", "toMargin"]],
  Defense: [["Points allowed / game", "papg"], ["Yards allowed / game", "yapg"], ["Pass yards allowed", "passYapg"], ["Rush yards allowed", "rushYapg"], ["3rd down % allowed", "thirdPctA"]],
};
const fmtTeam = (k, v) => (v == null ? "–" : k === "toMargin" ? `${v > 0 ? "+" : ""}${Number(v).toFixed(2)}` : k.startsWith("thirdPct") ? `${Number(v).toFixed(1)}%` : Number(v).toFixed(1));
const rankTone = (r, total) => { const n = Number(String(r || "").replace("T-", "")); if (!n) return T.faint; return n <= total / 4 ? T.green : n > (total * 3) / 4 ? T.red : T.dim; };
const LEADERS = [
  ["Passing", (s) => Number(s.passing?.YDS) || 0, (s) => `${s.passing?.YDS || 0} yds, ${s.passing?.TD || 0} TD, ${s.passing?.INT || 0} INT`],
  ["Rushing", (s) => Number(s.rushing?.YDS) || 0, (s) => `${s.rushing?.YDS || 0} yds on ${s.rushing?.CAR || 0}, ${s.rushing?.TD || 0} TD`],
  ["Receiving", (s) => Number(s.receiving?.YDS) || 0, (s) => `${s.receiving?.REC || 0} rec, ${s.receiving?.YDS || 0} yds, ${s.receiving?.TD || 0} TD`],
  ["Tackles", (s) => Number(s.defensive?.TOT) || 0, (s) => `${s.defensive?.TOT || 0} tkl, ${s.defensive?.TFL || 0} TFL`],
  ["Sacks", (s) => Number(s.defensive?.SACKS) || 0, (s) => `${s.defensive?.SACKS || 0} sacks, ${s.defensive?.TFL || 0} TFL`],
  ["Interceptions", (s) => Number(s.interceptions?.INT) || 0, (s) => `${s.interceptions?.INT || 0} INT, ${s.defensive?.PD || 0} PD`],
];

function StatsTab({ team, rows, gradeOf, open, wide }) {
  const [leaders, setLeaders] = useState(null);
  useEffect(() => {
    let live = true;
    if (team.fbs) loadLeaders().then((d) => { if (live) setLeaders(d); });
    else setLeaders({});
    return () => { live = false; };
  }, [team]);
  const tRow = (leaders?.teams || []).find((t) => String(t.id) === String(team.teamId));
  const total = leaders?.teams?.length || 0;
  const withStats = rows.filter((r) => r.s);
  return (
    <div>
      {tRow && (
        <div style={{ display: "grid", gridTemplateColumns: wide ? "1fr 1fr" : "1fr", gap: 12, marginBottom: 12 }}>
          {Object.entries(TEAM_ROWS).map(([side, list]) => (
            <div key={side} className="st-card">
              <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>{side}</div>
              {list.map(([label, k]) => (
                <div key={k} style={{ display: "flex", alignItems: "center", padding: "7px 0", fontSize: 13.5 }}>
                  <span style={{ flex: 1, color: T.dim }}>{label}</span>
                  <span style={{ width: 70, textAlign: "right", fontWeight: 650 }}>{fmtTeam(k, tRow.v?.[k])}</span>
                  <span style={{ width: 64, textAlign: "right", fontSize: 12.5, color: rankTone(tRow.r?.[k], total) }}>{tRow.r?.[k] ? `#${tRow.r[k]}` : ""}</span>
                </div>
              ))}
            </div>
          ))}
          <div style={{ gridColumn: "1 / -1", fontSize: 12, color: T.faint, marginTop: -4 }}>{tRow.g} games · ranks among {total} FBS teams</div>
        </div>
      )}
      {team.fbs && leaders && !tRow && <div className="st-card" style={{ color: T.faint, fontSize: 13.5, marginBottom: 12 }}>No team stats for this team yet.</div>}
      <div className="st-card" style={{ padding: "12px 8px" }}>
        <div style={{ fontSize: 15, fontWeight: 700, padding: "4px 14px 8px" }}>Team leaders</div>
        {!withStats.length && <div style={{ padding: "4px 14px 8px", color: T.faint, fontSize: 13.5 }}>No season stats yet.</div>}
        {withStats.length > 0 && LEADERS.map(([label, get, line]) => {
          const top = withStats.filter((r) => get(r.s) > 0).sort((a, b) => get(b.s) - get(a.s)).slice(0, 3);
          if (!top.length) return null;
          return (
            <div key={label} style={{ padding: "6px 0" }}>
              <div className="st-label" style={{ padding: "0 14px 2px" }}>{label}</div>
              {top.map((r) => (
                <div key={r.id} className="st-row" onClick={() => open(r)} style={{ display: "flex", alignItems: "center", gap: 12, padding: "7px 14px", borderRadius: 10, cursor: "pointer" }}>
                  <span style={{ width: 150, fontSize: 14, fontWeight: 650, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.first} {r.last}{r.slug && <WdDot />}</span>
                  <span style={{ width: 40, fontSize: 12.5, color: T.faint }}>{r.pos}</span>
                  <span style={{ flex: 1, fontSize: 13, color: T.dim, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{line(r.s)}</span>
                  <GradePill grade={gradeOf(r)} size="sm" />
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Schedule ──
function ScheduleTab({ games, logos, onPick }) {
  if (!games.length) return <div className="st-card" style={{ color: T.faint, fontSize: 13.5 }}>No schedule for this team.</div>;
  return (
    <div className="st-card" style={{ padding: "10px 8px" }}>
      {games.map((g) => {
        const t = logos[g.opponent];
        const color = g.result === "W" ? T.green : g.result === "L" ? T.red : T.dim;
        return (
          <div key={g.id} className={t ? "st-row" : undefined} onClick={t ? () => onPick(g.opponent) : undefined}
            style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 14px", borderRadius: 10, cursor: t ? "pointer" : "default" }} title={t ? `Open ${g.opponent}` : undefined}>
            <span style={{ width: 52, fontSize: 12.5, color: T.faint }}>{String(g.week).replace("Week ", "Wk ")}</span>
            <span style={{ width: 52, fontSize: 12.5, color: T.faint }}>{g.ms ? new Date(g.ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : ""}</span>
            <span style={{ width: 22, fontSize: 12.5, color: T.faint }}>{g.neutral ? "vs" : g.home ? "vs" : "@"}</span>
            <Logo src={t?.logo} size={24} name={g.opponent} />
            <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {g.oppRank ? <span style={{ fontSize: 11.5, color: T.faint, marginRight: 5 }}>{g.oppRank}</span> : null}{g.opponent}
            </span>
            <span style={{ width: 86, textAlign: "right", fontSize: 13.5, fontWeight: 700, color }}>{g.result ? `${g.result} ${g.pts}-${g.opp}` : (g.time || "")}</span>
          </div>
        );
      })}
    </div>
  );
}

// ── The view ──
const TABS = [["roster", "Roster"], ["outlook", "Roster Outlook"], ["stats", "Stats"], ["schedule", "Schedule"]];

// x: We-Draft X (eligibility in place of class); extraTab: { key, label,
// render(team) } — X's "Players who fit"; initialTab opens on a tab.
export default function TeamView({ initialSchool = "", myEvals = {}, keyForRosterRow, onOpenPlayer, uid, rowFor, onEval, x = false, extraTab = null, initialTab = "", ratings = null, onRate = null }) {
  const width = useWidth();
  const wide = width >= 900;
  const [teams, setTeams] = useState(null);
  const [err, setErr] = useState("");
  const [school, setSchool] = useState(() => initialSchool || lsGet(LS_TEAM));
  const tabs = extraTab ? [...TABS, [extraTab.key, extraTab.label]] : TABS;
  const [tab, setTab] = useState(() => (extraTab && initialTab ? initialTab : tabs.some(([k]) => k === lsGet(LS_TAB)) ? lsGet(LS_TAB) : "roster"));
  useEffect(() => { if (initialTab) setTab(initialTab); }, [initialTab, initialSchool]);
  const [data, setData] = useState(null); // { school, roster, portal, games }
  const [livePortal, setLivePortal] = useState(null);
  const [card, setCard] = useState(null); // the roster row whose card is open

  useEffect(() => { if (initialSchool) setSchool(initialSchool); }, [initialSchool]);
  useEffect(() => {
    let live = true;
    loadTeams().then((t) => { if (live) setTeams(t); }).catch(() => { if (live) setErr("Couldn't load teams."); });
    loadLivePortal().then((l) => { if (live) setLivePortal(l); });
    return () => { live = false; };
  }, []);
  const team = useMemo(() => (teams || []).find((t) => t.school === school) || null, [teams, school]);
  const logos = useMemo(() => Object.fromEntries((teams || []).map((t) => [t.school, t])), [teams]);
  useEffect(() => { if (team) lsSet(LS_TEAM, team.school); }, [team]);
  useEffect(() => { lsSet(LS_TAB, tab); }, [tab]);

  useEffect(() => {
    if (!team) return undefined;
    let live = true;
    setData((d) => (d?.school === team.school ? d : null));
    loadTeam(team).then((d) => { if (live) setData({ school: team.school, ...d }); }).catch(() => { if (live) setData({ school: team.school, roster: null, portal: null, games: [] }); });
    return () => { live = false; };
  }, [team]);

  const portal = data?.portal || null;
  // Today's portal for this roster: id → { f: p | t | r, o }.
  const live = useMemo(() => (data?.roster && livePortal ? liveFates(data.roster.players, data.school, livePortal) : null), [data, livePortal]);
  const rows = useMemo(() => {
    const byId = new Map((portal?.roster || []).map((r) => [String(r.id), r]));
    return (data?.roster?.players || []).map((r) => {
      const snap = byId.get(String(r.id)) || null;
      // His fate: the snapshot's (no snapshot: out of eligibility after his
      // fifth season), then today's portal.
      const base = snap?.f || (portal ? "r" : outOfElig(r) ? "x" : ""); // as buildOutlook counts
      const lv = live?.get(String(r.id));
      const f = withLive(base, lv);
      const pr = snap || f !== "r" ? { ...(snap || { id: r.id, pos: r.pos, slug: r.slug }), f, o: lv && f === lv.f ? lv.o : snap?.o || "" } : null;
      const g = groupOfRow(r, snap);
      return { ...r, first: r.first || "", last: r.last || "", _pr: pr, _elig: snap?.e ?? eligLeft(r), _g: g, _prod: productionOf(g, r.s), _line: statSummary(r.s) };
    });
  }, [data, portal, live]);
  const rowsById = useMemo(() => new Map(rows.map((r) => [String(r.id), r])), [rows]);
  const outlook = useMemo(() => {
    const groups = buildOutlook(data?.roster?.players || [], portal, live);
    const leavingByGroup = {};
    rows.forEach((r) => { if (r._pr && LEAVING.includes(r._pr.f)) (leavingByGroup[r._g] ||= []).push({ ...r._pr, n: r._pr.n || `${r.first} ${r.last}` }); });
    (portal?.roster || []).forEach((pr) => {
      if (!rowsById.has(String(pr.id)) && LEAVING.includes(pr.f)) (leavingByGroup[groupOfRow(pr, pr)] ||= []).push(pr);
    });
    // The portal first, then transfers, the draft, eligibility.
    const order = { p: 0, t: 1, n: 2, x: 3 };
    return groups.map((g) => ({ ...g, _leavingRows: (leavingByGroup[g.group] || []).sort((a, b) => order[a.f] - order[b.f]) }));
  }, [data, portal, live, rows, rowsById]);

  const keyOf = (r) => (keyForRosterRow ? keyForRosterRow(r) : r.slug || `cfbd-${r.id}`);
  const gradeOf = (r) => myEvals?.[keyOf(r)]?.grade || "";
  // A name → his card (Scout is one click further, from the card).
  const open = (r) => { if (keyOf(r)) setCard(rowsById.get(String(r.id)) || r); };

  const games = data?.games || [];
  const record = recordOf(games);
  const season = Number(data?.roster?.season) || null;
  const accent = team?.c1 || T.gold;

  return (
    <div style={{ maxWidth: 1180, margin: "0 auto" }}>
      <div style={{ position: "sticky", top: "calc(var(--wd-nav-offset, 66px) + 2px)", zIndex: 10, background: T.bg, padding: "12px 0" }}>
        {teams ? <Picker teams={teams} current={team} onPick={setSchool} wide={wide} /> : <div className="st-live" style={{ color: T.dim, fontSize: 13.5, padding: 10 }}>{err || "Loading teams…"}</div>}
      </div>

      {teams && !team && (
        <div className="st-card" style={{ textAlign: "center", padding: 40, color: T.dim }}>
          {school ? `We don't have a roster for ${school}.` : "Pick a team to see its roster, outlook, stats and schedule."}
        </div>
      )}

      {team && (
        <>
          <div className="st-card" style={{ display: "flex", alignItems: "center", gap: wide ? 22 : 14, flexWrap: "wrap", padding: wide ? "22px 26px" : 16, marginTop: 4,
            background: `linear-gradient(100deg, ${accent}2e 0%, ${T.panel} 55%)` }}>
            <Logo src={team.logo} size={wide ? 78 : 56} name={team.school} />
            <div style={{ flex: 1, minWidth: 180 }}>
              <div style={{ fontFamily: T.head, fontSize: wide ? 44 : 34, lineHeight: 1, letterSpacing: ".02em" }}>{team.school}</div>
              <div style={{ fontSize: 13.5, color: T.dim, marginTop: 6 }}>
                {[team.mascot, team.conf, [team.city, team.state].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
              </div>
              <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                {[team.c1, team.c2].filter(Boolean).map((c) => <span key={c} title={c} style={{ width: 22, height: 8, borderRadius: 4, background: c, boxShadow: "0 0 0 1px rgba(255,255,255,.12)" }} />)}
              </div>
            </div>
            <div style={{ display: "flex", gap: 26 }}>
              {record && <Stat label={`${season || ""} record`.trim()} value={record} />}
              {data?.roster && <Stat label="Roster" value={rows.length} />}
            </div>
          </div>

          <div style={{ display: "flex", borderBottom: `1px solid ${T.line}`, margin: "10px 0 16px", overflowX: "auto" }}>
            {tabs.map(([k, l]) => <button key={k} type="button" className={`st-tab${tab === k ? " st-tab-on" : ""}`} onClick={() => setTab(k)}>{l}</button>)}
          </div>

          {!data || data.school !== team.school
            ? <div className="st-live" style={{ color: T.dim, padding: 30 }}>Loading {team.school}…</div>
            : !data.roster && tab !== "schedule"
              ? <div className="st-card" style={{ color: T.faint, fontSize: 13.5 }}>No roster for {team.school} yet.</div>
              : (
                <>
                  {tab === "roster" && <RosterTab key={team.school} rows={rows} wide={wide} gradeOf={gradeOf} open={open} elig={x} />}
                  {extraTab && tab === extraTab.key && extraTab.render(team)}
                  {tab === "outlook" && <OutlookTab key={team.school} outlook={outlook} hasSim={!!portal} season={season} rowsById={rowsById} gradeOf={gradeOf} open={open} wide={wide} />}
                  {tab === "stats" && <StatsTab team={team} rows={rows} gradeOf={gradeOf} open={open} wide={wide} />}
                  {tab === "schedule" && <ScheduleTab games={games} logos={logos} onPick={setSchool} />}
                </>
              )}
        </>
      )}
      {card && (
        <TeamPlayerCard key={keyOf(card)} r={card} team={team} pkey={keyOf(card)} ev={myEvals?.[keyOf(card)]} uid={uid}
          rowFor={(r) => rowFor(keyOf(r), r, team)} onEval={onEval} rating={ratings ? ratings[keyOf(card)] ?? null : undefined} onRate={onRate ? (n) => onRate(keyOf(card), n) : null} onScout={(k) => { setCard(null); onOpenPlayer?.(k); }} onClose={() => setCard(null)} />
      )}
    </div>
  );
}
