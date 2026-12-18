// src/components/AdminNflTargets.jsx
//
// Admin → Content → WX → NFL Targets: each NFL team's curated 2027 draft
// targets (utils/nflTargets.js), the team page's Targets tab once published
// (components/TeamTargetsWX.jsx). One living list per team:
//   Featured  5 players — a write-up each, and his draft card (the action
//             shot is picked in the card preview)
//   List      up to 15 more, in order
// The coach-fit system stays: "Coach fit suggestions" lists the class's
// prospects who fit this team's staff (the weekly teamTargets snapshot —
// staff blend, GM / HC / coordinator fits, draft-history matches), each
// with one click to Featured or the list; every picked player shows his fit
// here, and the page puts it on his snapshot. Search covers the whole class.
// Save writes nflTargets/{TEAM}; Publish makes it the team's Targets tab
// (until then it's an admin-only preview there).
//
// Also here (user, 2026-11-21):
//   Write-ups  generic 1–2 sentences per player (utils/prospectBlurbs.js) —
//              not about any team; shown under his row on every list he's
//              on, and as a featured player's write-up until the team has
//              its own. Edit them on a team's rows, or all at once in
//              "Player write-ups" (every listed player, missing first).
//   Needs      a team's needs (nflTeamNeeds — edited in Mock Draft → Team
//              Needs), shown read-only when the team is opened.
//   Search     saving a published list (or publishing / unpublishing) asks
//              api/recache-page.js to re-render /nfl/{team} for bots now.
//   No shot    a featured player with no action shot placed shows in the
//              list on the page until he has one — flagged on his row.
//   Fan picks  the Draft Sim's targets (user, 2026-12-18 — the list is set
//              from user data, here): pick by pick, who's realistically
//              there at each of the team's picks and who its fans take
//              most, staff fit as a tiebreak (utils/draftSim/targets.js;
//              compSnapshots/simTeam_{year}_{TEAM} + simIndex_{year}).
//              "Fill from sim" adds them — each pick's top target to
//              Featured, the rest to the list, round target set — into the
//              open slots; nothing's saved until Save.
import { useEffect, useMemo, useState } from "react";
import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { auth, db } from "../firebase";
import { drawDraftCard, playerShots } from "./DraftCardGraphic";
import { LOCAL } from "./RiserGraphic";
import { downloadPng } from "./AdminClassIntro";
import { NFL_TEAMS } from "../utils/coachHistory";
import { fetchTeamTargets } from "../utils/draftProfileData";
import { NFL_TARGETS_DOC, TARGETS_YEAR, FEATURED_MAX, LIST_MAX, byOrder, fitFor, fitSuggestions } from "../utils/nflTargets";
import { loadBlurbs, saveBlurb } from "../utils/prospectBlurbs";
import { NEED_LABELS, resolveNeeds, needName } from "../utils/draftSim/engine";
import { LABEL_COLOR } from "./AdminTeamNeeds";
import { averageGradesFor, gradeLabel, gradeLook } from "../utils/communityGrades";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { simTeamDoc, simIndexDoc } from "../utils/draftSim/insights";
import { parseIndex, parseTable, pickTargets, fillTargets, dayOfRound } from "../utils/draftSim/targets";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const RED = "#c0392b";
const GREEN = "#15803d";
const INK = "#0b1a2e";
const card = { background: "#fff", border: "1px solid #e3e8ef", borderRadius: 12, overflow: "hidden" };
const input = { border: "1px solid #d5dbe4", borderRadius: 6, padding: "7px 9px", fontSize: 13, fontFamily: "Arial, sans-serif", boxSizing: "border-box" };
const btn = (color, filled = false) => ({
  border: `2px solid ${color}`, background: filled ? color : "#fff", color: filled ? "#fff" : color,
  borderRadius: 6, padding: "5px 10px", fontSize: 11, fontWeight: 900, cursor: "pointer", textTransform: "uppercase", whiteSpace: "nowrap",
});
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const TEAMS = Object.keys(NFL_TEAMS).sort((a, b) => NFL_TEAMS[a].localeCompare(NFL_TEAMS[b]));
const fieldsOf = (p) => ({ slug: p.Slug || "", first: p.First || "", last: p.Last || "", pos: p.Position || "", school: p.School || "" });
const EMPTY = { featured: [], list: [], intro: "", published: false };

// Roster order for the position buttons; anything else goes after.
const POS_ORDER = ["QB", "RB", "WR", "TE", "OL", "OT", "IOL", "G", "C", "DL", "IDL", "EDGE", "LB", "DB", "CB", "S", "K", "P", "LS"];
const posOrder = (p) => { const i = POS_ORDER.indexOf(p); return i < 0 ? POS_ORDER.length : i; };

// The Board's day filters, on the community grade (1 = Early First … 10 =
// UDFA, rounded): Day 1 = the first round, Day 2 = rounds 2–3, Day 3 =
// rounds 4–7, Other = UDFA or no grade yet (Watchlist).
const DAYS = [
  { key: "all", label: "All" },
  { key: "d1", label: "Day 1", test: (r) => r != null && r <= 3 },
  { key: "d2", label: "Day 2", test: (r) => r === 4 || r === 5 },
  { key: "d3", label: "Day 3", test: (r) => r >= 6 && r <= 9 },
  { key: "other", label: "Other (UDFA / WL)", test: (r) => r == null || r >= 10 },
];

// "Fit 84 · Match 91" — his best fit numbers, short.
function fitLabel(fit) {
  if (!fit) return "";
  const best = Math.max(fit.score || 0, ...fit.parts.map((x) => x.score));
  return [best ? `Fit ${Math.round(best)}` : "", fit.matches.length ? `Match ${Math.round(fit.matches[0].s)}` : ""].filter(Boolean).join(" · ");
}

// Asks for a fresh render of a public page for search bots (api/recache-page.js
// — Prerender.io re-renders it now, not on its own timer). Fire and forget:
// a failure only means bots wait for the usual recache. Not on localhost (no api/).
function recachePage(pagePath) {
  if (LOCAL) return;
  auth.currentUser?.getIdToken()
    .then((token) => fetch("/api/recache-page", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ path: pagePath }) }))
    .then((r) => { if (!r.ok) console.warn("recache-page:", r.status); })
    .catch((e) => console.warn("recache-page failed:", e.message));
}

// One player's generic write-up: a small box with its own Save (it's
// shared by every team, so it saves on its own — not with the team's list).
function BlurbEditor({ id, name, value, onSaved, team = "" }) {
  const [text, setText] = useState(value || "");
  const [note, setNote] = useState("");
  useEffect(() => { setText(value || ""); }, [value]);
  const dirty = text.trim() !== String(value || "").trim();
  const save = async () => {
    setNote("Saving…");
    try { await saveBlurb(id, text, name); onSaved(id, text.trim()); setNote("Saved"); } catch (e) { setNote(`Couldn't save: ${e.message}`); }
  };
  const n = text.trim().length;
  return (
    <div style={{ display: "grid", gap: 4 }}>
      <textarea value={text} onChange={(e) => { setText(e.target.value); setNote(""); }} rows={2}
        placeholder={`1–2 sentences on ${name || "him"} — about him, not ${team ? `the ${team}` : "any team"}.`}
        style={{ ...input, width: "100%", resize: "vertical", lineHeight: 1.45, fontSize: 13 }} />
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 700, color: "#9aa4b2" }}>
        <span style={{ color: n > 320 ? RED : "#9aa4b2" }}>{n} chars{n > 320 ? " — keep it to 1–2 sentences" : ""}</span>
        {note && <span style={{ color: note.startsWith("Couldn't") ? RED : GREEN }}>{note}</span>}
        <button type="button" onClick={save} disabled={!dirty} style={{ ...btn(BLUE, dirty), marginLeft: "auto", opacity: dirty ? 1 : 0.4 }}>Save write-up</button>
      </div>
    </div>
  );
}

// The team's needs (read-only — edited in Mock Draft → Team Needs): every
// position that isn't Set, most urgent first, with the admin's note.
function NeedsPanel({ needs }) {
  const head = (
    <div style={{ padding: "9px 12px", background: "#7c2d12", color: "#fff" }}>
      <b style={{ fontSize: 13, textTransform: "uppercase", letterSpacing: "0.06em" }}>Team needs</b>
      <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.85 }}>From Mock Draft → Team Needs</div>
    </div>
  );
  if (needs === null) return <div style={card}>{head}<div style={{ padding: 12, color: "#9aa4b2", fontWeight: 700, fontSize: 12 }}>Loading…</div></div>;
  const rank = (labels) => Math.min(...labels.map((l) => NEED_LABELS.indexOf(l)));
  const open = Object.entries(needs).filter(([, n]) => n.labels.some((l) => l !== "Set")).sort((a, b) => rank(a[1].labels) - rank(b[1].labels));
  const set = Object.entries(needs).filter(([, n]) => n.labels.every((l) => l === "Set")).map(([k]) => needName(k));
  return (
    <div style={card}>
      {head}
      {!open.length && <div style={{ padding: 12, fontSize: 12, color: "#9aa4b2", fontWeight: 700 }}>No needs set for this team yet.</div>}
      {open.map(([k, n], i) => (
        <div key={k} style={{ padding: "7px 12px", borderTop: i ? "1px solid #eef1f5" : "none" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <b style={{ color: INK, fontSize: 13, minWidth: 120 }}>{needName(k)}</b>
            {n.labels.filter((l) => l !== "Set").map((l) => (
              <span key={l} style={{ fontSize: 10, fontWeight: 900, color: "#fff", background: LABEL_COLOR[l] || BLUE, borderRadius: 999, padding: "2px 8px" }}>{l}</span>
            ))}
          </div>
          {n.note && <div style={{ fontSize: 11, fontWeight: 700, color: "#5f6b7a", marginTop: 2 }}>{n.note}</div>}
        </div>
      ))}
      {set.length > 0 && <div style={{ padding: "7px 12px", borderTop: "1px solid #eef1f5", fontSize: 11, fontWeight: 700, color: "#9aa4b2" }}>Set: {set.join(", ")}</div>}
    </div>
  );
}

// The Board (user, 2026-11-30): the community board without the bells and
// whistles, to add players fast — position by position, a day filter
// (Day 1 / Day 2 / Day 3 / Other), the class in board order (community
// grade, best first; no grade last), each with + Featured / + List.
// players: the 2027 class; grades: { [id]: avg } (null while loading);
// picked: ids already on this team's lists; fitOf(id): his staff fit or null.
const BOARD_PAGE = 40;
function LiteBoard({ players, grades, picked, fitOf, onAdd }) {
  const [pos, setPos] = useState(null);
  const [day, setDay] = useState("all");
  const [shown, setShown] = useState(BOARD_PAGE);
  const live = useMemo(() => (players || []).filter((p) => p.Live !== false && p.Position), [players]);
  const counts = useMemo(() => live.reduce((m, p) => ({ ...m, [p.Position]: (m[p.Position] || 0) + 1 }), {}), [live]);
  const positions = Object.keys(counts).sort((a, b) => posOrder(a) - posOrder(b) || a.localeCompare(b));
  const at = pos && counts[pos] ? pos : positions[0];
  const roundOf = (id) => (grades?.[id] == null ? null : Math.round(grades[id]));
  const test = DAYS.find((d) => d.key === day)?.test;
  const rows = useMemo(() => live
    .filter((p) => p.Position === at)
    .map((p) => ({ p, avg: grades?.[p.id] ?? null }))
    .sort((a, b) => (a.avg ?? 99) - (b.avg ?? 99) || `${a.p.Last}`.localeCompare(`${b.p.Last}`)), [live, at, grades]);
  const filtered = test ? rows.filter(({ p }) => test(roundOf(p.id))) : rows;
  const dayCount = (d) => (d.test ? rows.filter(({ p }) => d.test(roundOf(p.id))).length : rows.length);
  const chip = (on, color) => ({
    border: `1px solid ${on ? color : "#d5dce6"}`, background: on ? color : "#fff", color: on ? "#fff" : "#33415a",
    borderRadius: 999, padding: "3px 10px", fontSize: 11, fontWeight: 900, cursor: "pointer", whiteSpace: "nowrap",
  });
  return (
    <div style={card}>
      <div style={{ padding: "9px 12px", background: BLUE, color: "#fff" }}>
        <b style={{ fontSize: 13, textTransform: "uppercase", letterSpacing: "0.06em" }}>Board</b>
        <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.85 }}>The {TARGETS_YEAR} class in community board order, position by position</div>
      </div>
      {!players ? <div style={{ padding: 12, color: "#9aa4b2", fontWeight: 700 }}>Loading the class…</div> : (
        <>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap", padding: "8px 12px", borderBottom: "1px solid #eef1f5", background: "#f5f8fc" }}>
            {positions.map((k) => (
              <button key={k} type="button" onClick={() => { setPos(k); setShown(BOARD_PAGE); }} aria-pressed={at === k} style={chip(at === k, BLUE)}>
                {k} <span style={{ opacity: 0.7 }}>{counts[k]}</span>
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap", padding: "8px 12px", borderBottom: "1px solid #eef1f5" }}>
            {DAYS.map((d) => (
              <button key={d.key} type="button" onClick={() => { setDay(d.key); setShown(BOARD_PAGE); }} aria-pressed={day === d.key} style={chip(day === d.key, INK)}>
                {d.label} <span style={{ opacity: 0.7 }}>{grades ? dayCount(d) : ""}</span>
              </button>
            ))}
          </div>
          {!grades && <div style={{ padding: "6px 12px", fontSize: 11, color: "#9aa4b2", fontWeight: 700 }}>Loading community grades…</div>}
          {grades && !filtered.length && <div style={{ padding: 12, fontSize: 12, color: "#9aa4b2", fontWeight: 700 }}>Nobody at {at} in that range.</div>}
          {filtered.slice(0, shown).map(({ p, avg }) => {
            const taken = picked.has(p.id);
            const label = gradeLabel(avg);
            const look = label ? gradeLook(label) : null;
            const fit = fitOf(p.id);
            const n = rows.findIndex((r) => r.p.id === p.id) + 1;
            return (
              <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 12px", borderTop: "1px solid #eef1f5", opacity: taken ? 0.55 : 1 }}>
                <span style={{ width: 26, textAlign: "right", fontSize: 11, fontWeight: 900, color: "#9aa4b2" }}>{at}{n}</span>
                <span title={label || "No community grade yet"} style={{ minWidth: 34, textAlign: "center", fontSize: 10, fontWeight: 900, color: "#fff", background: look?.bg || "#c5ccd6", border: `1px solid ${look?.border || "#b3bcc8"}`, borderRadius: 5, padding: "1px 4px" }}>
                  {look ? (look.qualifier ? `${look.qualifier[0]}1` : look.short) : "WL"}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 900, color: INK, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.First} {p.Last}</div>
                  <div style={{ fontSize: 11, color: "#7a8597", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {p.School}{fit ? <span style={{ color: GREEN, fontWeight: 900 }}> · {fitLabel(fit)}</span> : null}
                  </div>
                </div>
                {taken ? <span style={{ fontSize: 10, fontWeight: 900, color: GREEN }}>✓ Picked</span> : (
                  <span style={{ display: "flex", gap: 4 }}>
                    <button type="button" onClick={() => onAdd("featured", p)} style={btn(BLUE)}>+ Featured</button>
                    <button type="button" onClick={() => onAdd("list", p)} style={btn("#7a8597")}>+ List</button>
                  </span>
                )}
              </div>
            );
          })}
          {filtered.length > shown && (
            <div style={{ padding: 8, borderTop: "1px solid #eef1f5" }}>
              <button type="button" onClick={() => setShown((n) => n + BOARD_PAGE)} style={btn(BLUE)}>Show {Math.min(BOARD_PAGE, filtered.length - shown)} more of {filtered.length - shown}</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function AdminNflTargets() {
  const [team, setTeam] = useState("");
  const [status, setStatus] = useState({}); // { [TEAM]: { published, n } }
  const [players, setPlayers] = useState(null); // the 2027 class
  const [state, setState] = useState(null);
  const [targets, setTargets] = useState(null); // teamTargets data
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null);
  const [preview, setPreview] = useState(null);
  const [allFits, setAllFits] = useState(false);
  const [fitPos, setFitPos] = useState("ALL"); // the staff fit suggestions' position button
  const [side, setSide] = useState("fits"); // the right column: "fits" (staff fit suggestions) | "sim" (fan picks) | "board"
  const [sim, setSim] = useState(null); // { team: simTeam doc, index: parsed simIndex } — the Fan picks
  const [grades, setGrades] = useState(null); // { [playerId]: community avg | null } — the Board
  const [blurbs, setBlurbs] = useState({}); // { [playerId]: text } — generic write-ups
  const [allLists, setAllLists] = useState({}); // { [TEAM]: [entries] } — everyone on any list
  const [needs, setNeeds] = useState(null); // this team's needs (resolveNeeds)
  const [shotless, setShotless] = useState({}); // { [id]: true } — featured with no action shot
  const [view, setView] = useState("team"); // "team" | "blurbs"
  const [blurbQ, setBlurbQ] = useState("");
  const [missingOnly, setMissingOnly] = useState(true);
  const [openBlurb, setOpenBlurb] = useState(null);
  // { [id]: { id, first, last, pos, school, teams } } — everyone on any
  // team's list (the open team as edited, not as last saved).
  function listed() {
    const out = {};
    const lists = { ...allLists, ...(team && state ? { [team]: [...(state.featured || []), ...(state.list || [])] } : {}) };
    Object.entries(lists).forEach(([t, l]) => (l || []).forEach((r) => {
      if (!r?.id) return;
      if (!out[r.id]) out[r.id] = { id: r.id, first: r.first || "", last: r.last || "", pos: r.pos || "", school: r.school || "", teams: [] };
      out[r.id].teams.push(t);
    }));
    return out;
  }
  const onBlurb = (id, text) => setBlurbs((b) => { const n = { ...b }; if (text) n[id] = text; else delete n[id]; return n; });

  useEffect(() => {
    getDocs(collection(db, NFL_TARGETS_DOC)).then((s) => {
      setStatus(Object.fromEntries(s.docs.map((d) => [d.id, { published: !!d.data().published, n: (d.data().featured || []).length + (d.data().list || []).length }])));
      setAllLists(Object.fromEntries(s.docs.map((d) => [d.id, [...(d.data().featured || []), ...(d.data().list || [])]])));
    }).catch(() => {});
    loadBlurbs(true).then(setBlurbs).catch(() => {});
    getDocs(query(collection(db, "players"), where("Eligible", "in", [TARGETS_YEAR, Number(TARGETS_YEAR)])))
      .then((s) => setPlayers(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => (p.First || p.Last) && p.Slug)))
      .catch(() => setPlayers([]));
  }, []);

  useEffect(() => {
    if (!team) return undefined;
    let live = true;
    setState(null); setTargets(null); setDirty(false); setMsg(""); setOpen(null);
    getDoc(doc(db, NFL_TARGETS_DOC, team)).then((s) => live && setState({ ...EMPTY, ...(s.exists() ? s.data() : {}) })).catch(() => live && setState({ ...EMPTY }));
    fetchTeamTargets(team, []).then((d) => live && setTargets(d)).catch(() => live && setTargets({ rows: [], matches: [], members: [] }));
    setNeeds(null);
    getDoc(doc(db, "nflTeamNeeds", team)).then((s) => live && setNeeds(resolveNeeds(s.exists() ? s.data().needs : {}))).catch(() => live && setNeeds({}));
    setSim(null);
    Promise.all([getSiteSnapshot(simTeamDoc(TARGETS_YEAR, team)), getSiteSnapshot(simIndexDoc(TARGETS_YEAR))])
      .then(([t, i]) => live && setSim({ team: t, index: i ? parseIndex(i) : [] }));
    return () => { live = false; };
  }, [team]);

  useEffect(() => {
    if (!players?.length) return;
    averageGradesFor(players.map((p) => p.id)).then(setGrades).catch(() => setGrades({}));
  }, [players]);

  const byId = useMemo(() => new Map((players || []).map((p) => [p.id, p])), [players]);
  const featured = byOrder(state?.featured);
  const featuredKey = featured.map((r) => r.id).join(",");
  useEffect(() => {
    let live = true;
    featured.forEach((r) => playerShots(r.id).then((s) => live && setShotless((m) => ({ ...m, [r.id]: !s.length }))).catch(() => {}));
    return () => { live = false; };
  }, [featuredKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = byOrder(state?.list);
  const picked = new Set([...featured, ...list].map((r) => r.id));
  const change = (fn) => { setState((s) => fn(s)); setDirty(true); setMsg(""); };
  const renumber = (l) => l.map((r, i) => ({ ...r, order: i }));
  const setSection = (key, l) => change((s) => ({ ...s, [key]: renumber(l) }));
  const entryOf = (p) => ({ id: p.id, ...(byId.get(p.id) ? fieldsOf(byId.get(p.id)) : { slug: p.slug || "", first: p.first, last: p.last, pos: p.pos, school: p.school }), note: "" });
  const addTo = (key, p) => {
    if (picked.has(p.id)) return;
    if (key === "featured" && featured.length >= FEATURED_MAX) { setMsg(`Featured is full (${FEATURED_MAX}) — add to the list.`); return; }
    if (key === "list" && list.length >= LIST_MAX) { setMsg(`The list is full (${LIST_MAX}).`); return; }
    setSection(key, [...(key === "featured" ? featured : list), entryOf(p)]);
  };
  const remove = (key, id) => setSection(key, (key === "featured" ? featured : list).filter((r) => r.id !== id));
  const move = (key, id, d) => {
    const l = [...(key === "featured" ? featured : list)];
    const i = l.findIndex((r) => r.id === id);
    const j = i + d;
    if (i < 0 || j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    setSection(key, l);
  };
  // Featured ↔ list (the last featured drops to the top of the list).
  const swap = (from, id) => {
    const r = (from === "featured" ? featured : list).find((x) => x.id === id);
    if (!r) return;
    if (from === "list" && featured.length >= FEATURED_MAX) { setMsg(`Featured is full (${FEATURED_MAX}) — move one down first.`); return; }
    change((s) => {
      const f = byOrder(s.featured).filter((x) => x.id !== id);
      const l = byOrder(s.list).filter((x) => x.id !== id);
      return from === "featured" ? { ...s, featured: renumber(f), list: renumber([r, ...l]) } : { ...s, featured: renumber([...f, r]), list: renumber(l) };
    });
  };
  const patch = (key, id, f) => setSection(key, (key === "featured" ? featured : list).map((r) => (r.id === id ? { ...r, ...f } : r)));

  async function write(extra = {}) {
    setBusy(true); setMsg("");
    try {
      const fresh = (l) => renumber(l).map((r) => ({ ...r, ...(byId.get(r.id) ? fieldsOf(byId.get(r.id)) : {}) }));
      const next = { ...state, ...extra };
      const out = {
        year: TARGETS_YEAR, team, intro: next.intro || "", published: !!next.published,
        featured: fresh(featured), list: fresh(list), updatedAt: serverTimestamp(),
        ...(next.published && !state.publishedAt ? { publishedAt: serverTimestamp() } : state.publishedAt ? { publishedAt: state.publishedAt } : {}),
      };
      await setDoc(doc(db, NFL_TARGETS_DOC, team), out);
      // The public page changed (a published list saved, or published /
      // unpublished): have search bots' copy of /nfl/{team} re-rendered now.
      if (out.published || state.published) recachePage(`/nfl/${team.toLowerCase()}`);
      setState({ ...next, featured: out.featured, list: out.list, publishedAt: state.publishedAt || (next.published ? new Date() : null) });
      setStatus((st) => ({ ...st, [team]: { published: out.published, n: out.featured.length + out.list.length } }));
      setDirty(false);
      return true;
    } catch (e) {
      console.error("NFL targets save error:", e);
      setMsg(`Couldn't save: ${e.message}`);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const save = async () => { if (await write()) setMsg("Saved."); };
  const togglePublish = async () => {
    const on = !state.published;
    if (on && !featured.length) { setMsg("Add featured players before publishing."); return; }
    if (!window.confirm(on ? `Publish ${NFL_TEAMS[team]}' list? It becomes their Targets tab (2027) for everyone.` : `Unpublish? ${NFL_TEAMS[team]} go back to the coach-fit view.`)) return;
    if (await write({ published: on })) setMsg(on ? "Published — it's the team's Targets tab." : "Unpublished.");
  };

  async function showCard(r, shotUrl = "") {
    setPreview({ id: r.id, name: `${r.first} ${r.last}`, src: "", shots: [], shot: "" });
    const shots = await playerShots(r.id);
    const want = shotUrl || r.shot || "";
    const shot = shots.find((s) => s.url === want) || shots[0] || null;
    if (shotUrl && shotUrl !== r.shot) patch("featured", r.id, { shot: shotUrl });
    setPreview((pv) => (pv?.id === r.id ? { ...pv, shots, shot: shot?.url || "" } : pv));
    const src = await drawDraftCard({ player: r, year: TARGETS_YEAR, shotUrl: shot?.url || "" }).catch(() => "");
    setPreview((pv) => (pv?.id === r.id ? { ...pv, src, failed: !src } : pv));
  }

  const suggestions = useMemo(() => fitSuggestions(targets), [targets]);
  // The Draft Sim's pick-by-pick targets (staff fit as a tiebreak).
  const simGroups = useMemo(() => {
    if (!sim?.team || !sim.index?.length) return [];
    const fits = Object.fromEntries((targets?.rows || []).filter((r) => String(r.E) === TARGETS_YEAR).map((r) => [r.i, r.s]));
    return pickTargets({ held: sim.team.held || [], table: parseTable(sim.team.table), players: sim.index, fits });
  }, [sim, targets]);
  const simEntry = (p, day) => {
    const [first, ...rest] = String(p.name || "").split(" ");
    return { ...entryOf({ id: p.id, slug: p.slug, first, last: rest.join(" "), pos: p.pos, school: p.school }), day };
  };
  const addSim = (key, p, round) => {
    if (picked.has(p.id)) return;
    if (key === "featured" && featured.length >= FEATURED_MAX) { setMsg(`Featured is full (${FEATURED_MAX}) — add to the list.`); return; }
    if (key === "list" && list.length >= LIST_MAX) { setMsg(`The list is full (${LIST_MAX}).`); return; }
    setSection(key, [...(key === "featured" ? featured : list), simEntry(p, dayOfRound(round))]);
  };
  // Fill the open slots from the sim: each pick's top target to Featured, the rest to the list.
  const fillFromSim = () => {
    const out = fillTargets(simGroups, { have: picked, featuredRoom: FEATURED_MAX - featured.length, listRoom: LIST_MAX - list.length });
    if (!out.featured.length && !out.list.length) { setMsg("Nothing to add from the sim."); return; }
    change((st) => ({
      ...st,
      featured: renumber([...byOrder(st.featured), ...out.featured.map((p) => simEntry(p, p.day))]),
      list: renumber([...byOrder(st.list), ...out.list.map((p) => simEntry(p, p.day))]),
    }));
    setMsg(`Added ${out.featured.length} featured + ${out.list.length} to the list from the sim — Save to keep.`);
  };
  const t = norm(q);
  const matches = useMemo(() => (t.length < 2 || !players ? [] : players.filter((p) => norm(`${p.First} ${p.Last} ${p.School} ${p.Position}`).includes(t)).slice(0, 10)), [t, players]);
  const memberName = (slot) => (targets?.members || []).find((m) => m.slot === slot)?.person?.Name || slot;

  // ── Team picker ──
  const listedNow = listed();
  const listedCount = Object.keys(listedNow).length;
  const missingCount = Object.keys(listedNow).filter((id) => !blurbs[id]).length;
  const picker = (
    <div style={{ ...card, padding: "10px 12px", display: "flex", flexWrap: "wrap", gap: 6 }}>
      <button type="button" onClick={() => setView(view === "blurbs" ? "team" : "blurbs")} style={{ ...btn(GOLD, view === "blurbs"), marginRight: 6 }}>
        Player write-ups{missingCount ? ` · ${missingCount} missing` : ""}
      </button>
      {TEAMS.map((k) => {
        const st = status[k];
        const color = st?.published ? GREEN : st?.n ? GOLD : "#c9d1dc";
        return (
          <button key={k} type="button" title={`${NFL_TEAMS[k]} — ${st?.published ? "published" : st?.n ? "draft" : "empty"}`}
            onClick={() => { if (!dirty || window.confirm("Discard unsaved changes?")) { setTeam(k); setView("team"); } }}
            style={{ ...btn(team === k ? INK : "#7a8597", team === k), borderColor: team === k ? INK : color, boxShadow: `inset 0 -3px 0 ${color}` }}>{k}</button>
        );
      })}
    </div>
  );
  // Write-ups view: every player on any team's list (this team's unsaved
  // edits included), then any 2027 player found by search.
  if (view === "blurbs") {
    const bq = norm(blurbQ);
    const found = bq.length >= 2 && players ? players.filter((p) => !listedNow[p.id] && norm(`${p.First} ${p.Last} ${p.School} ${p.Position}`).includes(bq)).slice(0, 10) : [];
    const rows = Object.values(listedNow)
      .filter((r) => !missingOnly || !blurbs[r.id])
      .filter((r) => !bq || norm(`${r.first} ${r.last} ${r.school} ${r.pos}`).includes(bq))
      .sort((a, b) => (Number(!!blurbs[a.id]) - Number(!!blurbs[b.id])) || b.teams.length - a.teams.length || a.last.localeCompare(b.last));
    const blurbRow = (r, i) => (
      <div key={r.id} style={{ padding: "10px 14px", borderTop: i ? "1px solid #eef1f5" : "none", display: "grid", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <b style={{ color: INK, fontSize: 14 }}>{r.first} {r.last}</b>
          <span style={{ fontSize: 12, color: "#7a8597", fontWeight: 700 }}>{r.pos} · {r.school}</span>
          {r.teams.length > 0 && <span style={{ fontSize: 11, fontWeight: 800, color: BLUE }}>On: {r.teams.join(", ")}</span>}
          {!blurbs[r.id] && <span style={{ fontSize: 10, fontWeight: 900, color: "#fff", background: GOLD, borderRadius: 999, padding: "2px 7px" }}>Missing</span>}
        </div>
        <BlurbEditor id={r.id} name={`${r.first} ${r.last}`} value={blurbs[r.id] || ""} onSaved={onBlurb} />
      </div>
    );
    return (
      <div style={{ display: "grid", gap: 12, fontFamily: "Arial, sans-serif" }}>
        {picker}
        <div style={{ ...card, padding: "12px 14px", display: "grid", gap: 8 }}>
          <div style={{ fontWeight: 900, color: INK, fontSize: 15 }}>Player write-ups — {listedCount - missingCount}/{listedCount} listed players done</div>
          <div style={{ fontSize: 12, color: "#5f6b7a", fontWeight: 700, lineHeight: 1.5 }}>
            1–2 sentences about the player — not about any team. Shown under his row on every team list he's on, and as a featured player's write-up until that team has its own. Public — no PFF numbers.
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <input value={blurbQ} onChange={(e) => setBlurbQ(e.target.value)} placeholder="Filter, or search the 2027 class to write one ahead" style={{ ...input, flex: 1, minWidth: 240 }} />
            <label style={{ fontSize: 12, fontWeight: 800, color: INK, display: "flex", gap: 5, alignItems: "center" }}>
              <input type="checkbox" checked={missingOnly} onChange={(e) => setMissingOnly(e.target.checked)} /> Missing only
            </label>
          </div>
        </div>
        <div style={card}>
          {!rows.length && <div style={{ padding: 14, fontSize: 13, color: "#9aa4b2", fontWeight: 700 }}>{missingOnly ? "Every listed player has a write-up." : "Nobody matches."}</div>}
          {rows.map(blurbRow)}
        </div>
        {found.length > 0 && (
          <div style={card}>
            <div style={{ padding: "8px 14px", background: "#334155", color: "#fff", fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.06em" }}>Not on a list yet</div>
            {found.map((p, i) => blurbRow({ id: p.id, ...fieldsOf(p), teams: [] }, i))}
          </div>
        )}
      </div>
    );
  }

  if (!team) {
    return (
      <div style={{ display: "grid", gap: 12, fontFamily: "Arial, sans-serif" }}>
        <div style={{ fontWeight: 900, color: INK, fontSize: 15 }}>NFL Draft Targets ({TARGETS_YEAR}) — pick a team</div>
        {picker}
        <div style={{ fontSize: 12, color: "#7a8597", fontWeight: 700 }}>Underline: green published · gold draft · gray empty.</div>
      </div>
    );
  }
  if (!state || !players) return <div style={{ display: "grid", gap: 12 }}>{picker}<div style={{ padding: 20, color: "#9aa4b2", fontWeight: 800 }}>Loading…</div></div>;

  // A plain function, not a component — an inner component would remount
  // (and drop the write-up box's focus) on every keystroke.
  // One player's row (user, 2026-11-30 — cleaner): name, position, school,
  // his fit; a pill for the write-up the page uses — green Write-up (the
  // team's own), yellow Generic (his generic one), red None; his round
  // target (Day 1 / 2 / 3 — shows on the page; click again to clear); then
  // the buttons. A list row shows his generic write-up first, a featured
  // one the team's (prospectBlurbs writeUpFor).
  const row = (r, keyName, i, count) => {
    const fit = fitFor(targets, r.id);
    const own = !!String(r.note || "").trim();
    const generic = !!blurbs[r.id];
    const uses = keyName === "featured" ? (own ? "own" : generic ? "generic" : "none") : (generic ? "generic" : own ? "own" : "none");
    const pill = { own: ["Write-up", GREEN, "#e7f6ec"], generic: ["Generic", "#a16207", "#fef6dc"], none: ["None", RED, "#fdeaea"] }[uses];
    const small = (color, on = false) => ({ ...btn(color, on), padding: "3px 8px", fontSize: 10, borderWidth: 1.5 });
    return (
      <div key={r.id} style={{ borderTop: i ? "1px solid #eef1f5" : "none" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 12px" }}>
          <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <button type="button" disabled={i === 0} onClick={() => move(keyName, r.id, -1)} style={{ ...small("#7a8597"), padding: "0 5px", opacity: i === 0 ? 0.3 : 1 }}>▲</button>
            <button type="button" disabled={i === count - 1} onClick={() => move(keyName, r.id, 1)} style={{ ...small("#7a8597"), padding: "0 5px", opacity: i === count - 1 ? 0.3 : 1 }}>▼</button>
          </span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <a href={`/player/${r.slug}`} target="_blank" rel="noopener noreferrer" style={{ display: "block", fontWeight: 900, color: INK, textDecoration: "none", fontSize: 14, lineHeight: 1.2 }}>{r.first} {r.last}</a>
            <span style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
              <span style={{ fontSize: 12, color: "#7a8597", fontWeight: 700, whiteSpace: "nowrap" }}>{r.pos} · {r.school}</span>
              {fit && <span title="Shows on his snapshot on the page" style={{ fontSize: 10, fontWeight: 900, color: "#fff", background: GREEN, borderRadius: 999, padding: "2px 7px", whiteSpace: "nowrap" }}>{fitLabel(fit)}</span>}
            </span>
            {keyName === "featured" && shotless[r.id] && <span title="Shows in the list on the page until one is placed (Content → Photos)" style={{ fontSize: 10, fontWeight: 800, color: RED }}>No action shot</span>}
          </span>
          <span title={uses === "own" ? "The team write-up shows on the page" : uses === "generic" ? "His generic write-up shows on the page" : "No write-up shows on the page"}
            style={{ fontSize: 10, fontWeight: 900, color: pill[1], background: pill[2], border: `1.5px solid ${pill[1]}`, borderRadius: 999, padding: "2px 9px", whiteSpace: "nowrap", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            {pill[0]}
          </span>
          <span title="Round target — shows on the page" style={{ display: "inline-flex", border: "1.5px solid #d5dbe4", borderRadius: 7, overflow: "hidden" }}>
            {[1, 2, 3].map((d) => (
              <button key={d} type="button" onClick={() => patch(keyName, r.id, { day: r.day === d ? null : d })} aria-pressed={r.day === d}
                style={{ border: "none", borderLeft: d > 1 ? "1px solid #d5dbe4" : "none", background: r.day === d ? INK : "#fff", color: r.day === d ? "#fff" : "#5f6b7a", padding: "3px 7px", fontSize: 10, fontWeight: 900, cursor: "pointer", whiteSpace: "nowrap" }}>
                D{d}
              </button>
            ))}
          </span>
          {keyName === "featured" && <button type="button" onClick={() => showCard(r)} style={small(BLUE)}>Card</button>}
          {keyName === "featured" && <button type="button" onClick={() => setOpen(open === r.id ? null : r.id)} style={small(BLUE, open === r.id)}>Write-up</button>}
          <button type="button" onClick={() => setOpenBlurb(openBlurb === r.id ? null : r.id)} style={small("#7a8597", openBlurb === r.id)}>Generic</button>
          <button type="button" onClick={() => swap(keyName, r.id)} title={keyName === "featured" ? "Move to the list" : "Feature him"} style={small("#7a8597")}>{keyName === "featured" ? "↓ List" : "↑ Feature"}</button>
          <button type="button" onClick={() => remove(keyName, r.id)} title="Remove" aria-label="Remove" style={small(RED)}>✕</button>
        </div>
        {openBlurb === r.id && (
          <div style={{ padding: "4px 14px 12px 40px", background: "#fafbfd" }}>
            <div style={{ fontSize: 11, fontWeight: 900, color: "#7a8597", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>Generic write-up — every team's list (saves on its own)</div>
            <BlurbEditor id={r.id} name={`${r.first} ${r.last}`} value={blurbs[r.id] || ""} onSaved={onBlurb} team={NFL_TEAMS[team]} />
          </div>
        )}
        {open === r.id && keyName === "featured" && (
          <div style={{ padding: "4px 14px 12px 70px", background: "#fafbfd" }}>
            <textarea value={r.note || ""} onChange={(e) => patch("featured", r.id, { note: e.target.value })} rows={5} placeholder={`Why ${r.first} ${r.last} fits the ${NFL_TEAMS[team]}…`}
              style={{ ...input, width: "100%", resize: "vertical", lineHeight: 1.5, fontSize: 14 }} />
            <div style={{ fontSize: 11, color: "#9aa4b2", fontWeight: 700, marginTop: 4 }}>Public — no PFF numbers. Blank line between paragraphs. Blank = his generic write-up shows instead.{fit ? " His staff fit shows under it on the page." : ""}</div>
          </div>
        )}
      </div>
    );
  };

  // Position buttons over the staff fit suggestions (user, 2026-11-30):
  // ALL, then every position with a fit, in roster order, with counts.
  const fitCounts = suggestions.reduce((m, x) => ({ ...m, [x.pos || "?"]: (m[x.pos || "?"] || 0) + 1 }), {});
  const fitPositions = Object.keys(fitCounts).sort((a, b) => posOrder(a) - posOrder(b) || a.localeCompare(b));
  const pos = fitPos === "ALL" || fitCounts[fitPos] ? fitPos : "ALL";
  const posSuggestions = pos === "ALL" ? suggestions : suggestions.filter((x) => (x.pos || "?") === pos);
  const shownSuggestions = allFits ? posSuggestions : posSuggestions.slice(0, 15);
  return (
    <div style={{ display: "grid", gap: 14, fontFamily: "Arial, sans-serif" }}>
      {picker}
      <div style={{ ...card, padding: "12px 14px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 900, color: INK, fontSize: 15 }}>{NFL_TEAMS[team]} · {TARGETS_YEAR} targets</div>
        <span style={{ fontSize: 11, fontWeight: 900, padding: "3px 9px", borderRadius: 999, color: "#fff", background: state.published ? GREEN : "#8a94a6" }}>{state.published ? "Published" : "Not published"}</span>
        <a href={`/nfl/${team.toLowerCase()}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, fontWeight: 800, color: BLUE }}>View page ↗</a>
        <span style={{ fontSize: 12, fontWeight: 700, color: "#7a8597" }}>{featured.length}/{FEATURED_MAX} featured · {list.length}/{LIST_MAX} list</span>
        <span style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
          {msg && <span style={{ fontSize: 12, fontWeight: 800, color: msg.startsWith("Couldn't") ? RED : msg.includes("full") || msg.startsWith("Add") ? GOLD : GREEN }}>{msg}</span>}
          <button type="button" onClick={fillFromSim} disabled={busy || !simGroups.length} title="Add the Draft Sim's targets to the open Featured and list slots" style={{ ...btn(GOLD), opacity: busy || !simGroups.length ? 0.4 : 1 }}>Fill from sim</button>
          <button type="button" onClick={togglePublish} disabled={busy} style={btn(state.published ? RED : GREEN)}>{state.published ? "Unpublish" : "Publish…"}</button>
          <button type="button" onClick={save} disabled={busy || !dirty} style={{ ...btn(GOLD, true), opacity: busy || !dirty ? 0.5 : 1 }}>{busy ? "Working…" : dirty ? "Save" : "Saved"}</button>
        </span>
      </div>

      <div style={{ ...card, padding: "12px 14px" }}>
        <div style={{ fontSize: 11, fontWeight: 900, color: "#7a8597", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>Intro (optional — blank line between paragraphs)</div>
        <textarea value={state.intro || ""} onChange={(e) => change((s) => ({ ...s, intro: e.target.value }))} rows={3} placeholder={`What the ${NFL_TEAMS[team]} need in ${TARGETS_YEAR}…`}
          style={{ ...input, width: "100%", resize: "vertical", lineHeight: 1.5, fontSize: 14 }} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) minmax(0, 1fr)", gap: 14, alignItems: "start" }}>
        <div style={{ display: "grid", gap: 14 }}>
          <div style={card}>
            <div style={{ padding: "9px 14px", background: INK, color: "#fff", display: "flex", gap: 8, alignItems: "center" }}>
              <b style={{ fontSize: 14, textTransform: "uppercase", letterSpacing: "0.06em" }}>Featured</b>
              <span style={{ fontSize: 12, color: "#9fb0c8", fontWeight: 700 }}>{featured.length}/{FEATURED_MAX} · draft card + write-up each</span>
            </div>
            {!featured.length && <div style={{ padding: 14, fontSize: 13, color: "#9aa4b2", fontWeight: 700 }}>No featured players yet — add from the suggestions or search.</div>}
            {featured.map((r, i) => row(r, "featured", i, featured.length))}
          </div>
          <div style={card}>
            <div style={{ padding: "9px 14px", background: "#334155", color: "#fff", display: "flex", gap: 8, alignItems: "center" }}>
              <b style={{ fontSize: 14, textTransform: "uppercase", letterSpacing: "0.06em" }}>List</b>
              <span style={{ fontSize: 12, color: "#cbd5e1", fontWeight: 700 }}>{list.length}/{LIST_MAX} · full rows with stats + generic write-up</span>
            </div>
            {!list.length && <div style={{ padding: 14, fontSize: 13, color: "#9aa4b2", fontWeight: 700 }}>Nobody on the list yet.</div>}
            {list.map((r, i) => row(r, "list", i, list.length))}
          </div>
        </div>

        <div style={{ display: "grid", gap: 14 }}>
          <NeedsPanel needs={needs} />
          <div style={{ ...card, padding: "10px 12px" }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search the ${TARGETS_YEAR} class — name, school, position`} style={{ ...input, width: "100%" }} />
            {matches.length > 0 && (
              <div style={{ marginTop: 8, display: "grid", gap: 4 }}>
                {matches.map((p) => {
                  const fit = fitFor(targets, p.id);
                  const taken = picked.has(p.id);
                  return (
                    <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, flexWrap: "wrap" }}>
                      <b style={{ color: INK }}>{p.First} {p.Last}</b><span style={{ color: "#7a8597" }}>{p.Position} · {p.School}</span>
                      {fit && <span style={{ fontSize: 10, fontWeight: 900, color: GREEN }}>{fitLabel(fit)}</span>}
                      <span style={{ marginLeft: "auto", display: "flex", gap: 4 }}>
                        <button type="button" disabled={taken} onClick={() => { addTo("featured", p); setQ(""); }} style={{ ...btn(BLUE), opacity: taken ? 0.4 : 1 }}>+ Featured</button>
                        <button type="button" disabled={taken} onClick={() => { addTo("list", p); setQ(""); }} style={{ ...btn("#7a8597"), opacity: taken ? 0.4 : 1 }}>+ List</button>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div style={{ display: "flex", gap: 6 }}>
            {[["fits", "Staff fits", GREEN], ["sim", "Fan picks", GOLD], ["board", "Board", BLUE]].map(([k, label, c]) => (
              <button key={k} type="button" onClick={() => setSide(k)} aria-pressed={side === k} style={{ ...btn(c, side === k), flex: 1, padding: "8px 10px", fontSize: 12 }}>{label}</button>
            ))}
          </div>

          {side === "sim" ? (
            <SimPicks sim={sim} groups={simGroups} picked={picked} onAdd={addSim} />
          ) : side === "board" ? (
            <LiteBoard players={players} grades={grades} picked={picked} fitOf={(id) => fitFor(targets, id)} onAdd={addTo} />
          ) : (
          <div style={card}>
            <div style={{ padding: "9px 12px", background: GREEN, color: "#fff" }}>
              <b style={{ fontSize: 13, textTransform: "uppercase", letterSpacing: "0.06em" }}>Staff fit suggestions</b>
              <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.85 }}>{TARGETS_YEAR} prospects who fit this staff's draft history — {suggestions.length} found</div>
            </div>
            {fitPositions.length > 1 && (
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap", padding: "8px 12px", borderBottom: "1px solid #eef1f5", background: "#f6faf7" }}>
                {["ALL", ...fitPositions].map((k) => {
                  const on = pos === k;
                  return (
                    <button key={k} type="button" onClick={() => { setFitPos(k); setAllFits(false); }} aria-pressed={on} style={{
                      border: `1px solid ${on ? GREEN : "#d5dce6"}`, background: on ? GREEN : "#fff", color: on ? "#fff" : "#33415a",
                      borderRadius: 999, padding: "3px 10px", fontSize: 11, fontWeight: 900, cursor: "pointer",
                    }}>{k} <span style={{ opacity: 0.7 }}>{k === "ALL" ? suggestions.length : fitCounts[k]}</span></button>
                  );
                })}
              </div>
            )}
            {targets === null ? <div style={{ padding: 12, color: "#9aa4b2", fontWeight: 700 }}>Loading fits…</div>
              : !suggestions.length ? <div style={{ padding: 12, fontSize: 12, color: "#9aa4b2", fontWeight: 700 }}>No {TARGETS_YEAR} fits on file for this staff.</div>
                : shownSuggestions.map((s, i) => {
                  const taken = picked.has(s.id);
                  return (
                    <div key={s.id} style={{ padding: "8px 12px", borderTop: i ? "1px solid #eef1f5" : "none", opacity: taken ? 0.55 : 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        {s.logo && <img src={s.logo} alt="" style={{ width: 20, height: 20, objectFit: "contain" }} />}
                        <b style={{ color: INK, fontSize: 13 }}>{s.first} {s.last}</b>
                        <span style={{ fontSize: 11, color: "#7a8597", fontWeight: 700 }}>{s.pos} · {s.school}</span>
                        <span style={{ marginLeft: "auto", display: "flex", gap: 4 }}>
                          {taken ? <span style={{ fontSize: 10, fontWeight: 900, color: GREEN }}>✓ Picked</span> : <>
                            <button type="button" onClick={() => addTo("featured", s)} style={btn(BLUE)}>+ Featured</button>
                            <button type="button" onClick={() => addTo("list", s)} style={btn("#7a8597")}>+ List</button>
                          </>}
                        </span>
                      </div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "#3b4756", marginTop: 3 }}>
                        {[
                          s.fit.score != null ? `Staff ${s.fit.score} (${s.fit.tier.label})` : "",
                          ...s.fit.parts.map((x) => `${memberName(x.slot).split(" ").slice(-1)[0]} ${x.slot} ${x.score}`),
                          ...s.fit.matches.slice(0, 1).map((m) => `≈ ${m.pl} (${m.pn}, ${m.y}) ${m.s}`),
                        ].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                  );
                })}
            {posSuggestions.length > 15 && <div style={{ padding: 8, borderTop: "1px solid #eef1f5" }}><button type="button" onClick={() => setAllFits(!allFits)} style={btn(GREEN)}>{allFits ? "Show fewer" : `Show all ${posSuggestions.length}${pos === "ALL" ? "" : ` ${pos}`}`}</button></div>}
          </div>
          )}
        </div>
      </div>

      {preview && (
        <div onClick={() => setPreview(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 20000, display: "grid", placeItems: "center", padding: 20 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 12, padding: 12, maxWidth: 440, width: "100%" }}>
            <div style={{ display: "flex", alignItems: "center", marginBottom: 8 }}>
              <b style={{ color: INK }}>{preview.name}</b>
              {preview.src && <button type="button" onClick={() => downloadPng(preview.src, `${norm(preview.name).replace(/ /g, "-")}-${TARGETS_YEAR}-draft.png`)} style={{ ...btn(BLUE), marginLeft: "auto" }}>Download PNG</button>}
              <button type="button" onClick={() => setPreview(null)} style={{ ...btn(BLUE), marginLeft: preview.src ? 8 : "auto" }}>Close</button>
            </div>
            {preview.src ? <img src={preview.src} alt="" style={{ width: "100%", display: "block", borderRadius: 8 }} />
              : <div style={{ padding: 40, textAlign: "center", color: preview.failed ? RED : "#9aa4b2", fontWeight: 800 }}>{preview.failed ? "Couldn't draw it." : "Drawing…"}</div>}
            {preview.shots?.length > 1 && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: 11, fontWeight: 900, color: "#7a8597", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>His shot — pick one</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {preview.shots.map((sh) => {
                    const r = featured.find((x) => x.id === preview.id);
                    return (
                      <button key={sh.url} type="button" onClick={() => r && showCard(r, sh.url)}
                        style={{ width: 56, height: 70, padding: 0, borderRadius: 6, overflow: "hidden", cursor: "pointer", background: "#f1f4f8", border: `3px solid ${sh.url === preview.shot ? GOLD : "#e3e8ef"}` }}>
                        <img src={sh.url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }} />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div style={{ fontSize: 11, color: "#7a8597", fontWeight: 700, marginTop: 8 }}>
              {preview.shots?.length ? "His action shot placed for First Pick (Content → Photos). Save keeps the one picked." : "No action shot placed for him — place one for First Pick in Content → Photos."}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// The Draft Sim's targets, pick by pick: who's there at each of the team's
// picks and how often its fans take him — one click to Featured or the list
// (his round target set from the pick).
function SimPicks({ sim, groups, picked, onAdd }) {
  const sims = sim?.team?.all?.sims || 0;
  return (
    <div style={card}>
      <div style={{ padding: "9px 12px", background: GOLD, color: "#fff" }}>
        <b style={{ fontSize: 13, textTransform: "uppercase", letterSpacing: "0.06em" }}>Fan picks</b>
        <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.9 }}>{TARGETS_YEAR} Draft Sim — who&apos;s there at each pick and who fans take{sims ? ` · ${sims.toLocaleString()} sims as this team` : ""}</div>
      </div>
      {sim === null ? <div style={{ padding: 12, color: "#9aa4b2", fontWeight: 700 }}>Loading the sim…</div>
        : !groups.length ? <div style={{ padding: 12, fontSize: 12, color: "#9aa4b2", fontWeight: 700 }}>No sim data for this team yet (it builds every few hours).</div>
          : groups.map((g) => (
            <div key={g.pick} style={{ borderTop: "1px solid #eef1f5" }}>
              <div style={{ padding: "6px 12px", background: "#fdf6e9", fontSize: 11, fontWeight: 900, color: INK, letterSpacing: "0.04em" }}>No. {g.pick} · Round {g.round}</div>
              {g.list.map((p) => {
                const taken = picked.has(p.id);
                return (
                  <div key={p.id} style={{ padding: "7px 12px", borderTop: "1px solid #f3f5f8", opacity: taken ? 0.55 : 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <b style={{ color: INK, fontSize: 13 }}>{p.name}</b>
                      <span style={{ fontSize: 11, color: "#7a8597", fontWeight: 700 }}>{p.pos} · {p.school}</span>
                      <span style={{ marginLeft: "auto", display: "flex", gap: 4 }}>
                        {taken ? <span style={{ fontSize: 10, fontWeight: 900, color: GREEN }}>✓ Picked</span> : <>
                          <button type="button" onClick={() => onAdd("featured", p, g.round)} style={btn(BLUE)}>+ Featured</button>
                          <button type="button" onClick={() => onAdd("list", p, g.round)} style={btn("#7a8597")}>+ List</button>
                        </>}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#3b4756", marginTop: 3 }}>
                      {[
                        p.fan ? `Fans took him ${p.fan}×${p.fanAvg ? ` (avg. No. ${p.fanAvg})` : ""}` : "Fans haven't taken him yet",
                        p.n >= 5 && p.lo != null ? `usually goes ${p.lo === p.hi ? `No. ${p.lo}` : `Nos. ${p.lo}–${p.hi}`}` : `board No. ${p.rank}`,
                        p.fit != null && p.fit >= 60 ? `staff fit ${Math.round(p.fit)}` : "",
                      ].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
    </div>
  );
}
