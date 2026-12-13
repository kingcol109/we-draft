// src/components/CfbUniverseSearch.js
//
// Admin → Player Data → "CFB Universe": search every college player on a
// CFBD roster (cfbRosters/*, written weekly by scripts/syncCfbdRosters.js —
// ~27k players across ~240 We-Draft schools) and add one to We-Draft's own
// players collection in one click, or link him to a profile that already
// exists.
//
// Loading: every roster doc once, the first time the tab opens (~240 reads,
// admin only). Search is then in memory.
//
// Adding a player:
//   - players doc from the roster row: name, school, position (CFBD →
//     We-Draft, editable per row), draft class (recruiting-class rule,
//     editable), recruit year (required — CFBD's recruiting class, else a
//     freshman's class year, else typed in; the Offseason Manager's
//     True / +1 / +2 tags run on it), height/weight, home state, and high
//     school — CFBD's (roster row hs/hss), saved under our matching
//     highSchools doc's Name so it links to that school's branding and page
//     (utils/highSchoolMatch.js); CFBD's spelling goes on the doc as an
//     alias, and a school we don't have gets a new doc. Live per row (checked by
//     default, same as a new player made by hand). Slug via the panel's own generateSlug, de-duped
//     (-1, -2, ...) like a manual create.
//   - cfbdPlayers/{id} linked to it (mappingStatus "verified", source
//     "admin") — his stats card, game log and Live follows pick it up.
//   - the roster row gets the slug, so the team page's Roster tab links him
//     right away instead of after the next weekly sync.
// A same-name We-Draft player shows as a possible match with "Link" (no new
// profile) and "Add anyway" — so does a nickname: same school and last
// name, first names that fit together (Dom / Dominic, TJ / Tarvos — see
// firstNamesFit).
//
// mode="suggest" (Admin → Players → Data Management → Suggested Adds) swaps
// the search for a ranked list of roster players not on We-Draft yet: PFF
// national rank at his position (75%) and season production (25%,
// seasonStats.js, a percentile within his stat group; OL — no stats — on
// PFF alone). Only players with a ranked PFF grade (enough snaps) qualify.
// PFF grades (pffData.js) also set the default We-Draft position (ED →
// EDGE, DI → DL) and show in the PFF column, with season snaps for
// linemen — admin only; PFF data is never
// displayed on the public site.
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { addDoc, arrayUnion, collection, doc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { cacheHighSchool } from "../utils/adminHighSchools";
import { db } from "../firebase";
import { loadPffByCfbdId, PFF_TO_WD, rankPct } from "./pffData";
import { groupOf, production, statLine } from "./seasonStats";
import { matchHighSchool, stateName, hsKey, NATIONAL_SCHOOLS } from "../utils/highSchoolMatch";
import { firstClassFor, lastClassFor } from "../utils/eligibility";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const SEASON = 2026;
const MAX_RESULTS = 60;
const SUGGEST_COUNT = 50; // per page — "Show more" adds another page

const WD_POSITIONS = ["QB", "RB", "WR", "TE", "OL", "EDGE", "DL", "LB", "DB", "K", "P", "LS"];
// Suggested Adds shows these positions' PFF season snaps under the grade —
// the box score says little (OL: nothing) about a lineman.
const LINEMEN = ["OL", "DL"];
// CFBD roster position → We-Draft position. CFBD lumps ends and tackles
// into DL, so those come in as DL (switch to EDGE per row when needed).
export const POS_MAP = {
  QB: "QB", RB: "RB", FB: "RB", WR: "WR", TE: "TE",
  OL: "OL", OT: "OL", OG: "OL", C: "OL", IOL: "OL",
  DL: "DL", DT: "DL", NT: "DL", DE: "EDGE", EDGE: "EDGE",
  LB: "LB", OLB: "LB", ILB: "LB", MLB: "LB",
  DB: "DB", CB: "DB", S: "DB", FS: "DB", SS: "DB",
  K: "K", PK: "K", P: "P", LS: "LS",
};
// Draft class from the recruiting class — the same rule as the CFB stat
// tables (scripts/syncCfbdRosters.js draftClassOf): 2026 signees are the
// 2029 class, 2025's the 2028 class, everyone else 2027 (also when in
// doubt — no recruiting record). rc is the roster row's recruiting class;
// a newly added freshman's CFBD "year" is their class too. Adjust per row.
const BY_SIGNING = { [SEASON]: SEASON + 3, [SEASON - 1]: SEASON + 2 };
export const eligibleFor = (p) => String(BY_SIGNING[p.rc] || BY_SIGNING[p.yr] || SEASON + 1);
// A roster row's recruit year (first college season): CFBD's recruiting
// class, or a newly added freshman's class year; null when CFBD has neither.
export const recruitYearFor = (p) => (p.rc ? String(p.rc) : p.yr > 1000 ? String(p.yr) : null);
const ELIGIBLE_CHOICES = [SEASON + 1, SEASON + 2, SEASON + 3, SEASON + 4].map(String);
// The classes he can be added to (user, 2026-12-13), from his recruit year
// (utils/eligibility.js — first class = recruit year + 3): never before his
// first class (a true 2028 can't go in 2027). Later classes stay open — one
// past his last class (5 seasons) asks first (outOfEligibility). No recruit
// year yet: every class.
export const classChoicesFor = (recruitYear) => {
  const first = /^\d{4}$/.test(String(recruitYear || "")) ? firstClassFor(recruitYear) : null;
  return first ? ELIGIBLE_CHOICES.filter((c) => Number(c) >= first) : ELIGIBLE_CHOICES;
};
// Past his last class? → that last class (for the warning), else null.
export const outOfEligibility = (eligible, recruitYear, current = String(SEASON + 1)) => {
  if (!/^\d{4}$/.test(String(recruitYear || ""))) return null;
  const last = lastClassFor(recruitYear, current);
  return Number(eligible) > last ? last : null;
};
const CLASS = (yr) => (yr == null ? "" : yr > 1000 ? "FR" : ["", "FR", "SO", "JR", "SR"][yr] || "GR");
const heightOf = (ht) => (ht ? `${Math.floor(ht / 12)}'${ht % 12}"` : "");
const norm = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
// Nickname check for two first names at the same school with the same last
// name: one is the start of the other (3+ letters: Dom / Dominic), or one
// is initials and they share a first letter (TJ / Tarvos, J.J. / Jaylen).
const isInitials = (s) => /^([A-Z]\.?){2,3}$/.test(String(s || "").trim());
function firstNamesFit(a, b) {
  const x = norm(a).replace(/[^a-z]/g, ""), y = norm(b).replace(/[^a-z]/g, "");
  if (!x || !y || x === y) return false;
  if (x.length >= 3 && y.length >= 3 && (x.startsWith(y) || y.startsWith(x))) return true;
  return (isInitials(a) || isInitials(b)) && x[0] === y[0];
}

// Shared with VideoSuggester.js ("Add to We-Draft & Create Video") — p is a
// roster row plus its roster's school/team/teamId; roster is that roster
// doc ({ id, players }). Each returns the roster's updated players array.
//
// Link cfbdPlayers/{id} to a We-Draft profile and stamp the roster row.
export async function linkRosterPlayer(p, roster, wdId, slug) {
  await setDoc(doc(db, "cfbdPlayers", String(p.id)), {
    name: `${p.first} ${p.last}`.trim(), firstName: p.first || null, lastName: p.last || null,
    team: p.team, teamId: p.teamId, position: p.pos || null, jersey: p.no ?? null, provider: "cfbd",
    wedraftPlayerId: wdId, wedraftSlug: slug, mappingStatus: "verified", mappingSource: "admin",
    updatedAt: serverTimestamp(),
  }, { merge: true });
  // Scouting Terminal evaluations of him from before he had a profile carry
  // over to it (utils/scoutTerminal.js). A failure here never blocks the add.
  await import("../utils/scoutTerminal")
    .then(({ promoteProspectEvals }) => promoteProspectEvals(p.id, wdId, `${p.first || ""} ${p.last || ""}`.trim()))
    .then((n) => { if (n) console.log(`Scouting Terminal: carried ${n} evaluation(s) over to ${slug}.`); })
    .catch((e) => console.error("Scouting Terminal carry-over:", e));
  // His Film Manager plays tagged before he had a profile (key cfbd_<id>)
  // move to his We-Draft key — one person in the film, not two (user,
  // 2026-12-13; utils/film/data.js relinkFilmPerson). Never blocks the add.
  await import("../utils/film/data")
    .then(({ relinkFilmPerson }) => relinkFilmPerson(p.id, wdId))
    .then((n) => { if (n) console.log(`Film: moved ${n} play(s) over to ${slug}.`); })
    .catch((e) => console.error("Film carry-over:", e));
  if (!roster) return null;
  const players = roster.players.map((x) => (String(x.id) === String(p.id) ? { ...x, slug } : x));
  await setDoc(doc(db, "cfbRosters", roster.id), { players }, { merge: true });
  return players;
}

// CFBD's high school for a roster row → { HighSchool, State } under our
// highSchools doc (adding CFBD's spelling to it, or creating it), or null.
async function linkHighSchool(p) {
  if (!p.hs) return null;
  // A national school (IMG) is in its own state, not the player's hometown's.
  const home = NATIONAL_SCHOOLS[hsKey(p.hs)];
  const state = home || stateName(p.hss);
  const snap = await getDocs(query(collection(db, "highSchools"), where("State", "==", state)));
  const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  // A loose ("close") match is a different school until an admin confirms it
  // (Eligibility Manager) — never linked silently here.
  const found = matchHighSchool(p.hs, state, docs);
  const m = found && found.how !== "close" ? found : null;
  if (m) {
    if (p.hs !== m.doc.Name && !(m.doc.CFBDNames || []).includes(p.hs)) {
      await updateDoc(doc(db, "highSchools", m.doc.id), { CFBDNames: arrayUnion(p.hs) });
      cacheHighSchool({ id: m.doc.id, CFBDNames: [...(m.doc.CFBDNames || []), p.hs] });
    }
    return { HighSchool: m.doc.Name, State: m.doc.State };
  }
  const row = { Name: p.hs, State: state, City: home ? "" : p.hsc || "", CFBDNames: [p.hs] };
  const ref = await addDoc(collection(db, "highSchools"), { ...row, createdAt: serverTimestamp() });
  cacheHighSchool({ id: ref.id, ...row });
  return { HighSchool: p.hs, State: state };
}

// New players doc from the roster row, then linked. Returns { player, rosterPlayers }.
export async function addRosterPlayer(p, roster, { pos, eligible, live, recruitYear }, { allPlayers, generateSlug, stateNames }) {
  if (!/^\d{4}$/.test(String(recruitYear || ""))) throw new Error("recruit year required");
  const base = generateSlug(p.first, p.last, pos, eligible);
  const taken = new Set(allPlayers.map((x) => x.Slug).filter(Boolean));
  let slug = base;
  for (let n = 1; taken.has(slug); n += 1) slug = `${base}-${n}`;
  const stateAbbr = (p.home || "").split(",").pop().trim();
  const hs = await linkHighSchool(p).catch((e) => { console.error("High school link error:", e); return null; });
  const payload = {
    First: p.first, Last: p.last, HighSchool: hs?.HighSchool || "", State: hs?.State || stateNames[stateAbbr] || "",
    // Recruiting stars / national rank out of high school (roster row).
    ...(p.stars ? { RecruitStars: p.stars } : {}), ...(p.rank ? { RecruitRank: p.rank } : {}),
    School: p.school || "", Position: pos, Eligible: eligible, RecruitYear: String(recruitYear),
    Height: heightOf(p.ht), Weight: p.wt ? String(p.wt) : "",
    Bio: "", Flair: "", Live: live, AdminNotes: "", Flag: "",
    Slug: slug, updatedAt: serverTimestamp(),
  };
  const ref = await addDoc(collection(db, "players"), payload);
  const rosterPlayers = await linkRosterPlayer(p, roster, ref.id, slug);
  return { player: { id: ref.id, ...payload }, rosterPlayers };
}

export default function CfbUniverseSearch({ allPlayers, generateSlug, stateNames, onAdded, mode = "search" }) {
  const [rosters, setRosters] = useState(null); // [{ id, school, players }]
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [schoolFilter, setSchoolFilter] = useState("");
  const [edits, setEdits] = useState({}); // cfbd id → { pos, eligible }
  const [busy, setBusy] = useState(null); // cfbd id being written
  const [done, setDone] = useState({}); // cfbd id → slug (added/linked this session)
  const [forceAdd, setForceAdd] = useState({}); // cfbd id → true after "Add anyway"
  const [pffMap, setPffMap] = useState(null); // cfbd id → PFF record
  const suggestMode = mode === "suggest";
  const [posFilter, setPosFilter] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [shown, setShown] = useState(SUGGEST_COUNT);
  // New filters start back at the first page.
  useEffect(() => { setShown(SUGGEST_COUNT); }, [schoolFilter, posFilter, classFilter]);

  useEffect(() => { loadPffByCfbdId().then(setPffMap); }, []);

  useEffect(() => {
    getDocs(collection(db, "cfbRosters"))
      .then((snap) => setRosters(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.school || "").localeCompare(b.school || ""))))
      .catch((e) => { console.error(e); setError("Couldn't load rosters — check console."); setRosters([]); });
  }, []);

  // Every roster player, flattened once.
  const universe = useMemo(() => (rosters || []).flatMap((r) => r.players.map((p) => ({
    ...p, rosterId: r.id, school: r.school, team: r.team, teamId: r.teamId, key: norm(`${p.first} ${p.last}`),
    pff: pffMap?.get(String(p.id)) || null,
  }))), [rosters, pffMap]);

  const byName = useMemo(() => {
    const m = new Map();
    allPlayers.forEach((p) => {
      const k = norm(`${p.First} ${p.Last}`);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(p);
    });
    return m;
  }, [allPlayers]);
  const bySchoolLast = useMemo(() => {
    const m = new Map();
    allPlayers.forEach((p) => {
      const k = `${norm(p.School)}|${norm(p.Last)}`;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(p);
    });
    return m;
  }, [allPlayers]);
  // Same full name anywhere, or a likely nickname at his school.
  const matchesOf = (p) => [
    ...(byName.get(p.key) || []),
    ...(bySchoolLast.get(`${norm(p.school)}|${norm(p.last)}`) || []).filter((w) => firstNamesFit(p.first, w.First)),
  ];

  // Suggest mode: not on We-Draft, ranked PFF grade, then the filters.
  const suggestions = useMemo(() => {
    if (!suggestMode) return [];
    // Every unadded player with a ranked PFF grade; season production is a
    // percentile within his stat group across all of them (not just the
    // filtered few), so a filter doesn't reshuffle the scale.
    const all = universe
      .filter((p) => p.pff?.rk != null && !p.slug && !done[p.id])
      .map((p) => {
        const wdPos = PFF_TO_WD[p.pff.pos] || POS_MAP[p.pos] || "";
        const group = groupOf(wdPos);
        return { ...p, wdPos, group, prod: production(group, p.s) };
      });
    const byGroup = new Map();
    all.forEach((p) => { if (!byGroup.has(p.group)) byGroup.set(p.group, []); byGroup.get(p.group).push(p.prod); });
    const prodPct = (p) => {
      const list = byGroup.get(p.group);
      return list.length > 1 ? list.filter((x) => x < p.prod).length / (list.length - 1) : 0.5;
    };
    return all
      .filter((p) => (!schoolFilter || p.school === schoolFilter) && (!posFilter || p.wdPos === posFilter) && (!classFilter || eligibleFor(p) === classFilter))
      // OL have no box-score stats — PFF grade alone.
      .map((p) => ({ ...p, score: Math.round((p.group === "ol" ? rankPct(p.pff) : rankPct(p.pff) * 0.75 + prodPct(p) * 0.25) * 100) }))
      .sort((a, b) => b.score - a.score);
  }, [suggestMode, universe, done, schoolFilter, posFilter, classFilter]);

  const results = useMemo(() => {
    const t = norm(q);
    if (t.length < 2 && !schoolFilter) return [];
    return universe
      .filter((p) => (!schoolFilter || p.school === schoolFilter) && (!t || p.key.includes(t)))
      .sort((a, b) => (b.stars || 0) - (a.stars || 0) || a.last.localeCompare(b.last))
      .slice(0, MAX_RESULTS);
  }, [universe, q, schoolFilter]);

  const editOf = (p) => {
    const e = { pos: PFF_TO_WD[p.pff?.pos] || POS_MAP[p.pos] || "", eligible: eligibleFor(p), recruitYear: recruitYearFor(p) || "", live: true, ...edits[p.id] };
    // A class before his first (e.g. a recruit year typed in later): his first class.
    const choices = classChoicesFor(e.recruitYear);
    return choices.includes(e.eligible) ? e : { ...e, eligible: choices[0] };
  };
  const setEdit = (p, field, value) => setEdits((prev) => ({ ...prev, [p.id]: { ...editOf(p), ...prev[p.id], [field]: value } }));

  const applyRoster = (p, players) => {
    if (players) setRosters((prev) => prev.map((r) => (r.id === p.rosterId ? { ...r, players } : r)));
  };

  // Link cfbdPlayers/{id} to a We-Draft profile and stamp the roster row.
  const link = async (p, wdId, slug) => {
    applyRoster(p, await linkRosterPlayer(p, rosters.find((r) => r.id === p.rosterId), wdId, slug));
    setDone((prev) => ({ ...prev, [p.id]: slug }));
  };

  const add = async (p) => {
    const { pos, eligible, live, recruitYear } = editOf(p);
    if (!pos || !eligible) { alert("Pick a position and draft class first."); return; }
    if (!/^\d{4}$/.test(recruitYear)) { alert("Enter a recruit year (their first college season) — CFBD doesn't have one for this player."); return; }
    if (!classChoicesFor(recruitYear).includes(eligible)) { alert(`${p.first} ${p.last} isn't draft-eligible until ${firstClassFor(recruitYear)} (recruit year ${recruitYear}).`); return; }
    const last = outOfEligibility(eligible, recruitYear);
    if (last && !window.confirm(`${p.first} ${p.last} looks out of eligibility for ${eligible}: recruit year ${recruitYear} puts his last class at ${last} (5 seasons).\n\nAdd him as a ${eligible} prospect anyway?`)) return;
    setBusy(p.id);
    try {
      const { player, rosterPlayers } = await addRosterPlayer(p, rosters.find((r) => r.id === p.rosterId), { pos, eligible, live, recruitYear }, { allPlayers, generateSlug, stateNames });
      applyRoster(p, rosterPlayers);
      setDone((prev) => ({ ...prev, [p.id]: player.Slug }));
      onAdded(player);
    } catch (e) {
      console.error("CFB universe add error:", e);
      alert("Failed to add — check console.");
    } finally {
      setBusy(null);
    }
  };

  const linkExisting = async (p, wd) => {
    setBusy(p.id);
    try { await link(p, wd.id, wd.Slug); } catch (e) { console.error(e); alert("Failed to link — check console."); } finally { setBusy(null); }
  };

  const rows = suggestMode ? suggestions.slice(0, shown) : results;
  const th = { padding: "8px 10px", fontSize: "11px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.06em", color: "#fff", textAlign: "left", whiteSpace: "nowrap" };
  const td = { padding: "8px 10px", fontSize: "13px", borderBottom: "1px solid #eef1f5", verticalAlign: "middle" };
  const sel = { padding: "4px 6px", fontSize: "12px", fontWeight: 700, border: "1px solid #c9d3e0", borderRadius: "5px" };
  const btn = (bg, fg = "#fff") => ({ padding: "5px 12px", fontSize: "11px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.05em", border: "none", borderRadius: "6px", background: bg, color: fg, cursor: "pointer", whiteSpace: "nowrap" });

  return (
    <div style={{ border: `2px solid ${BLUE}`, borderRadius: "10px", overflow: "hidden" }}>
      <div style={{ background: BLUE, padding: "10px 16px", color: GOLD, fontWeight: 900, fontSize: "13px", textTransform: "uppercase", letterSpacing: "0.08em" }}>
        {suggestMode ? "Suggested Adds" : "CFB Universe"} {rosters ? `· ${universe.length.toLocaleString()} players on ${rosters.length} rosters` : ""}
      </div>
      <div style={{ display: "flex", gap: "10px", padding: "12px 16px", background: "#f6f8fb", borderBottom: "1px solid #e3e8ef", flexWrap: "wrap" }}>
        {suggestMode ? (
          <div style={{ flex: 1, minWidth: "240px", display: "flex", alignItems: "center", fontSize: "12px", fontWeight: 800, color: "#3b4756" }}>
            Not on We-Draft yet, ranked by PFF season grade (75%) and season stats (25%) — OL on PFF alone.
          </div>
        ) : (
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search any college player by name…" autoFocus
            style={{ flex: 1, minWidth: "240px", padding: "9px 12px", fontSize: "14px", fontWeight: 700, border: `2px solid ${BLUE}`, borderRadius: "8px" }} />
        )}
        <select value={schoolFilter} onChange={(e) => setSchoolFilter(e.target.value)} style={{ ...sel, fontSize: "13px", padding: "8px 10px" }}>
          <option value="">All schools</option>
          {(rosters || []).map((r) => <option key={r.id} value={r.school}>{r.school}</option>)}
        </select>
        {suggestMode && (
          <>
            <select value={posFilter} onChange={(e) => setPosFilter(e.target.value)} style={{ ...sel, fontSize: "13px", padding: "8px 10px" }}>
              <option value="">All positions</option>
              {WD_POSITIONS.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} style={{ ...sel, fontSize: "13px", padding: "8px 10px" }}>
              <option value="">All classes</option>
              {ELIGIBLE_CHOICES.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </>
        )}
      </div>

      {!rosters ? (
        <div style={{ padding: "28px", textAlign: "center", color: "#7a8597", fontWeight: 700 }}>Loading rosters…</div>
      ) : error ? (
        <div style={{ padding: "28px", textAlign: "center", color: "#b23b3b", fontWeight: 700 }}>{error}</div>
      ) : !rows.length ? (
        <div style={{ padding: "28px", textAlign: "center", color: "#7a8597", fontWeight: 700 }}>
          {suggestMode ? (pffMap?.size ? "No unadded players with a ranked PFF grade match those filters." : "No PFF grades loaded yet.")
            : norm(q).length < 2 && !schoolFilter ? "Type at least 2 letters of a name, or pick a school." : "No players found."}
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", background: "#fff" }}>
            <thead style={{ background: BLUE }}>
              <tr>
                {suggestMode && <th style={th}>Score</th>}
                <th style={th}>Player</th><th style={th}>School</th><th style={th}>CFBD</th><th style={th}>PFF</th><th style={th}>Class</th>
                <th style={th}>Ht / Wt</th><th style={th}>Position</th><th style={th}>Draft class</th><th style={th} title="First college season — required">Recruit yr</th><th style={th}>Live</th><th style={th} />
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const slug = done[p.id] || p.slug;
                const matches = matchesOf(p);
                const e = editOf(p);
                return (
                  <tr key={`${p.rosterId}-${p.id}`}>
                    {suggestMode && <td style={{ ...td, fontWeight: 900, fontSize: "16px", color: BLUE }}>{p.score}</td>}
                    <td style={{ ...td, fontWeight: 900, color: "#1d2733" }}>
                      {p.first} {p.last}
                      {p.no != null && <span style={{ color: "#9aa5b4", fontWeight: 700, marginLeft: "6px" }}>#{p.no}</span>}
                      {(p.home || p.hs) && <div style={{ fontSize: "11px", fontWeight: 600, color: "#7a8597" }}>{[p.home, p.hs && `HS: ${p.hs}`].filter(Boolean).join(" · ")}</div>}
                    </td>
                    <td style={td}>{p.school}</td>
                    <td style={td}>{p.pos || "—"}</td>
                    <td style={{ ...td, whiteSpace: "nowrap" }} title="PFF — admin only">
                      {p.pff?.rk != null ? (
                        <>
                          <span style={{ fontWeight: 900 }}>{p.pff.g}</span>
                          <span style={{ fontSize: "11px", fontWeight: 700, color: "#7a8597" }}> #{p.pff.rk}/{p.pff.of} {p.pff.pos}</span>
                          {!suggestMode && p.pff.w && <div style={{ fontSize: "11px", fontWeight: 700, color: "#7a8597" }}>latest {p.pff.w.g} (wk {p.pff.w.wk})</div>}
                        </>
                      ) : "—"}
                      {suggestMode && LINEMEN.includes(p.wdPos) && p.pff?.sn != null ? <div style={{ fontSize: "11px", fontWeight: 700, color: "#3b4756" }}>{Number(p.pff.sn).toLocaleString()} snaps</div> : null}
                      {suggestMode && statLine(p.group, p.s) ? <div style={{ fontSize: "11px", fontWeight: 700, color: "#3b4756", whiteSpace: "normal", maxWidth: "260px" }}>{statLine(p.group, p.s)}</div> : null}
                    </td>
                    <td style={td}>{CLASS(p.yr)}</td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>{[heightOf(p.ht), p.wt].filter(Boolean).join(" / ") || "—"}</td>
                    {slug ? (
                      <td colSpan={5} style={{ ...td, textAlign: "right" }}>
                        <Link to={`/player/${slug}`} target="_blank" style={{ color: "#1f8a4c", fontWeight: 900, fontSize: "12px" }}>✓ On We-Draft ↗</Link>
                      </td>
                    ) : (
                      <>
                        <td style={td}>
                          <select value={e.pos} onChange={(ev) => setEdit(p, "pos", ev.target.value)} style={sel}>
                            <option value="">—</option>
                            {WD_POSITIONS.map((x) => <option key={x} value={x}>{x}</option>)}
                          </select>
                        </td>
                        <td style={td}>
                          <select value={e.eligible} onChange={(ev) => setEdit(p, "eligible", ev.target.value)} style={sel}>
                            {classChoicesFor(e.recruitYear).map((x) => <option key={x} value={x}>{x}{outOfEligibility(x, e.recruitYear) ? " ⚠" : ""}</option>)}
                          </select>
                        </td>
                        <td style={td}>
                          <input value={e.recruitYear} inputMode="numeric" placeholder="req."
                            title={recruitYearFor(p) ? "From CFBD" : "CFBD has no recruit year — type their first college season"}
                            onChange={(ev) => setEdit(p, "recruitYear", ev.target.value.replace(/\D/g, "").slice(0, 4))}
                            style={{ ...sel, width: "58px", borderColor: /^\d{4}$/.test(e.recruitYear) ? undefined : "#c0392b" }} />
                        </td>
                        <td style={{ ...td, textAlign: "center" }}>
                          <input type="checkbox" checked={e.live} onChange={(ev) => setEdit(p, "live", ev.target.checked)} title="Live — shown on the site" />
                        </td>
                        <td style={{ ...td, textAlign: "right" }}>
                          {matches.length > 0 && !forceAdd[p.id] ? (
                            <div style={{ display: "flex", flexDirection: "column", gap: "4px", alignItems: "flex-end" }}>
                              {matches.map((m) => (
                                <div key={m.id} style={{ display: "flex", gap: "6px", alignItems: "center", fontSize: "11px", fontWeight: 700, color: "#5b6b7f" }}>
                                  <span>Match: {norm(`${m.First} ${m.Last}`) !== p.key ? `${m.First} ${m.Last} · ` : ""}{m.School} · {m.Position} · {m.Eligible}</span>
                                  <button disabled={busy === p.id} onClick={() => linkExisting(p, m)} style={btn("#1f8a4c")}>Link</button>
                                </div>
                              ))}
                              <button disabled={busy === p.id} onClick={() => setForceAdd((prev) => ({ ...prev, [p.id]: true }))} style={btn("#eef1f5", BLUE)}>Add anyway</button>
                            </div>
                          ) : (
                            <button disabled={busy === p.id} onClick={() => add(p)} style={btn(BLUE)}>{busy === p.id ? "Adding…" : "+ Add to We-Draft"}</button>
                          )}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {suggestMode && (
            <div style={{ display: "flex", alignItems: "center", gap: "12px", padding: "10px 16px", fontSize: "12px", fontWeight: 700, color: "#7a8597" }}>
              Showing {rows.length} of {suggestions.length.toLocaleString()}
              {rows.length < suggestions.length && (
                <button onClick={() => setShown((n) => n + SUGGEST_COUNT)} style={{ ...btn(BLUE), padding: "7px 16px", fontSize: "12px" }}>
                  Show {Math.min(SUGGEST_COUNT, suggestions.length - rows.length)} more
                </button>
              )}
            </div>
          )}
          {!suggestMode && results.length === MAX_RESULTS && (
            <div style={{ padding: "8px 16px", fontSize: "12px", fontWeight: 700, color: "#7a8597" }}>Showing the first {MAX_RESULTS} — narrow the search to see more.</div>
          )}
        </div>
      )}
    </div>
  );
}
