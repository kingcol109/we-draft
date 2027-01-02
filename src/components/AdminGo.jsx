// src/components/AdminGo.jsx
//
// Admin → Go (user, 2026-11-21): the admin's quick jobs, made for a phone —
// what /admin opens to there (pages/AdminPanel.js). On desktop too (user,
// 2026-11-24): the same tasks in a centered column, the task buttons in one row.
//   Write-ups  every player on a team's NFL Targets list without a generic
//              write-up (utils/prospectBlurbs.js) — write it, save, next
//   Portal     who's in the Transfer Portal now (→ committed to a school, or
//              withdrew), and a search to move anyone else in — the same
//              writes as the player editor (utils/portalMoves.js). Its other
//              screens (user, 2027-01-02): Inbox — moves CFBD has and fans
//              reported, waiting on a yes (GoPortalInbox.jsx); Interest — up
//              to five schools a player likes, for the sim
//              (GoPortalInterest.jsx); Add a list (PortalPasteList.jsx)
//   Sim takes  Kenneth Cold's lines on the Draft Sim desk, per player
//              (config/draftSimAnalysis via utils/playerTakes.js — the same
//              writes as Admin → Mock Draft → Personalities)
//   Bios       the longer Bio on the player page (players.Bio)
//   Birthdays  month / day / year pickers (2000 on), or mark it "can't
//              find" (Birthday "U")
//   Players    Write-ups, Sim takes and Bios together (desktop 2026-11-24;
//              phones too, 2026-12-09 — "more like players on pc go"): pick
//              a player, edit all three for him, with his college stats and
//              King Cold's evaluation beside them (a phone: a list, then his
//              screen — Write-up first, tabs for Sim takes / Bio, the
//              reference folded under them, Next → down the list).
//   Posts      (user, 2026-11-28) Transfer Portal Instagram posts: a
//              generic one saved ahead gets his new school when he commits
//              (redrawn, its film videos re-branded), then review, caption,
//              publish — components/GoPosts.jsx
//   Events     (user, 2026-12-03) Combine / Senior Bowl / East-West / Pro
//              Days invites — invite, all-star team, pro day, remove —
//              components/GoEvents.jsx (same writes as Admin → Events)
//   Creators   (user, 2026-12-11) make a creator signup link and send it —
//              the message + three pictures through the share sheet —
//              components/GoCreators.jsx (same links as Admin → Creators)
//   Press      (user, 2026-12-29) writers to message on X: the filled-in
//              message, their profile, the reached-out tag —
//              components/GoPress.jsx (same list as Admin → Content → Press)
//   Instagram  (desktop only — user, 2026-11-24) players' Instagram
//              usernames: the same save as Admin → Social (api/instagram.js
//              contact-save → a Pending account there), which keeps one
//              active account per player and per username
// Every task opens on who's missing one, best community grade first (user,
// 2026-11-23: "recommends guys without it… as default"), with a Missing /
// Has one toggle and a search to edit what's already in the system.
// Every save writes straight away, one player at a time.
import { useEffect, useMemo, useState } from "react";
import { collection, deleteField, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { db } from "../firebase";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { gradeLabel } from "../utils/gradeScale";
import { loadBlurbs, saveBlurb } from "../utils/prospectBlurbs";
import { NFL_TARGETS_DOC } from "../utils/nflTargets";
import { enterPortal, withdrawPortal, resolvePortal, removeFromPortal, applyMove } from "../utils/portalMoves";
import { loadPortalPool } from "../utils/portalData";
import { loadManual, manualCommit, manualEnter, manualKey, manualWithdraw, poolBase, removeCompletely, saveManual } from "../utils/portalManualStore";
import { igApi, cleanUsername } from "../utils/instagram/api";
import { loadStats } from "../utils/printLayouts";
import { useCareerPath } from "./PlayerEligibilityInfo";
import { loadTakes, saveTakes, withLine, linesOf, takeCount, unknownVars } from "../utils/playerTakes";
import { lineText, TAKE_KEY } from "../utils/draftSim/analysts";
import { SIM_YEARS } from "../utils/draftSim/years";
import GoPosts from "./GoPosts";
import GoEvents from "./GoEvents";
import GoCreators from "./GoCreators";
import GoPress from "./GoPress";
import GoPortalInbox, { usePortalInbox } from "./GoPortalInbox";
import GoPortalInterest from "./GoPortalInterest";
import PortalPasteList from "./PortalPasteList";
import { useGoPortal } from "./GoPortalParts";
import { portalMovePages, recachePages } from "../utils/recachePage";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const GREEN = "#15803d";
const RED = "#c0392b";
const INK = "#0b1a2e";
const BODY = "Arial, sans-serif";
const CLASSES = ["2027", "2028", "2029", "2030"];
const PAGE = 25;
const KINGCOLD_UID = "pYSpX6IRyHdAlYpFP5NNbQ19ARI3"; // King Cold Sports — the admin's own evaluations

// The phone check the admin uses: under 768px wide.
export function useAdminMobile() {
  const [m, setM] = useState(() => typeof window !== "undefined" && window.innerWidth < 768);
  useEffect(() => {
    const on = () => setM(window.innerWidth < 768);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return m;
}

const card = { background: "#fff", borderRadius: 14, border: "1px solid #e3e8ef", padding: 14, display: "grid", gap: 10 };
const big = (color, filled = true) => ({
  minHeight: 46, borderRadius: 10, border: `2px solid ${color}`, background: filled ? color : "#fff", color: filled ? "#fff" : color,
  fontFamily: BODY, fontSize: 15, fontWeight: 900, padding: "0 14px", cursor: "pointer",
});
const field = { width: "100%", boxSizing: "border-box", border: "2px solid #d5dbe4", borderRadius: 10, padding: "12px", fontSize: 16, fontFamily: BODY };
const nameOf = (p) => `${p.First || p.first || ""} ${p.Last || p.last || ""}`.trim();
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const google = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;

const longDate = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const ageOf = (iso) => ((Date.now() - new Date(`${iso}T12:00:00`).getTime()) / (365.2425 * 864e5)).toFixed(1);

export default function AdminGo() {
  const isMobile = useAdminMobile();
  const [task, setTask] = useState("desk");
  const [players, setPlayers] = useState(null); // the 2027–2030 classes
  const [grades, setGrades] = useState({}); // { id: avg }
  const [blurbs, setBlurbs] = useState(null);
  const [lists, setLists] = useState(null); // { TEAM: [entries] }
  const [takes, setTakes] = useState(null); // Kenneth's { [id]: takes }; false = load failed
  // Active Instagram accounts by player (instagramContacts — admin-only
  // reads), loaded once Go opens on a desktop: { [playerId]: contact }.
  const [igContacts, setIgContacts] = useState(null);
  useEffect(() => {
    if (isMobile || igContacts) return;
    getDocs(collection(db, "instagramContacts"))
      .then((s) => setIgContacts(Object.fromEntries(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => c.active && c.playerId).map((c) => [c.playerId, c]))))
      .catch(() => setIgContacts(false));
  }, [isMobile, igContacts]);
  const [toast, setToast] = useState(null); // { text, undo? }
  // Generic transfer posts waiting on a school (the Posts button's count).
  const [genericPosts, setGenericPosts] = useState(null);
  useEffect(() => {
    getDocs(query(collection(db, "instagramPosts"), orderBy("updatedAt", "desc"), limit(200)))
      .then((snap) => setGenericPosts(snap.docs.map((d) => d.data()).filter((p) => p.type === "transfer" && !String(p.state?.toName || "").trim() && p.status !== "published" && p.status !== "posted").length))
      .catch(() => setGenericPosts(0));
  }, [task]);
  // Write-ups / Sim takes / Bios live together on the Players desk (a phone
  // gets its own layout of it); a phone has no Instagram task.
  useEffect(() => {
    if (isMobile && task === "ig") setTask("desk");
  }, [isMobile, task]);

  useEffect(() => {
    const years = CLASSES.flatMap((y) => [y, Number(y)]);
    getDocs(query(collection(db, "players"), where("Eligible", "in", years)))
      .then((s) => setPlayers(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.First || p.Last)))
      .catch(() => setPlayers([]));
    getSiteSnapshot("_grades").then((g) => setGrades(Object.fromEntries(Object.entries(g?.rows || {}).map(([id, r]) => [id, r?.[0] ?? null])))).catch(() => {});
    loadBlurbs(true).then(setBlurbs).catch(() => setBlurbs({}));
    loadTakes().then(setTakes).catch(() => setTakes(false));
    getDocs(collection(db, NFL_TARGETS_DOC))
      .then((s) => setLists(Object.fromEntries(s.docs.map((d) => [d.id, [...(d.data().featured || []), ...(d.data().list || [])]]))))
      .catch(() => setLists({}));
  }, []);

  const update = (id, fn) => setPlayers((ps) => ps.map((p) => (p.id === id ? fn(p) : p)));
  const flash = (text, undo = null) => setToast({ text, undo, at: Date.now() });
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), toast.undo ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const inbox = usePortalInbox(players);

  // Counts for the task buttons.
  const listed = useMemo(() => {
    const out = {};
    Object.entries(lists || {}).forEach(([team, l]) => l.forEach((r) => {
      if (!r?.id) return;
      if (!out[r.id]) out[r.id] = { ...r, teams: [] };
      out[r.id].teams.push(team);
    }));
    return out;
  }, [lists]);
  const blurbsMissing = blurbs ? Object.keys(listed).filter((id) => !blurbs[id]).length : null;
  const inPortal = players ? players.filter((p) => p.InPortal).length : null;
  const bdaysMissing = players ? players.filter((p) => !p.Birthday).length : null;
  const live = useMemo(() => (players || []).filter((p) => p.Live !== false), [players]);
  const simPlayers = useMemo(() => live.filter((p) => SIM_YEARS.includes(String(p.Eligible))), [live]);
  const takesMissing = players && takes ? simPlayers.filter((p) => !takeCount(takes[p.id])).length : null;
  const biosMissing = players ? live.filter((p) => !String(p.Bio || "").trim()).length : null;
  const igMissing = players && igContacts ? live.filter((p) => !igContacts[p.id]).length : null;
  // The desk's "needs work": missing a bio, or (a Sim class) takes, or (on
  // a team's NFL Targets list) the generic write-up.
  const simIds = useMemo(() => new Set(simPlayers.map((p) => p.id)), [simPlayers]);
  const needsOf = (p) => ({
    blurb: !!listed[p.id] && !!blurbs && !blurbs[p.id],
    takes: simIds.has(p.id) && !!takes && !takeCount(takes[p.id]),
    bio: !String(p.Bio || "").trim(),
  });
  const deskMissing = players && blurbs && takes ? live.filter((p) => Object.values(needsOf(p)).some(Boolean)).length : null;

  const tasks = [
    { key: "desk", icon: "✍️", label: "Players", n: deskMissing, sub: "need work" },
    { key: "portal", icon: "🔁", label: "Portal", ...(inbox.n ? { n: inbox.n, sub: "to approve" } : { n: inPortal, sub: "in portal" }) },
    { key: "bdays", icon: "🎂", label: "Birthdays", n: bdaysMissing, sub: "missing" },
    { key: "posts", icon: "🖼️", label: "Posts", n: genericPosts, sub: "need a school" },
    { key: "events", icon: "🏟️", label: "Events", sub: "invites" },
    { key: "creators", icon: "🎙️", label: "Creators", sub: "invite" },
    { key: "press", icon: "📰", label: "Press", sub: "writers" },
    // Desktop only.
    ...(isMobile ? [] : [{ key: "ig", icon: "📸", label: "Instagram", n: igMissing, sub: "missing" }]),
  ];

  return (
    <div style={{ display: "grid", gap: 14, fontFamily: BODY, ...(isMobile ? {} : { maxWidth: task === "desk" ? 1320 : 820, margin: "0 auto", width: "100%" }) }}>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${isMobile ? 3 : tasks.length}, 1fr)`, gap: 8, ...(isMobile ? {} : { maxWidth: 820, width: "100%", margin: "0 auto" }) }}>
        {tasks.map((t) => (
          <button key={t.key} type="button" onClick={() => setTask(t.key)} style={{
            borderRadius: 14, border: `2px solid ${task === t.key ? BLUE : "#dfe5ee"}`, background: task === t.key ? BLUE : "#fff",
            color: task === t.key ? "#fff" : INK, padding: "12px 6px", cursor: "pointer", fontFamily: BODY, display: "grid", gap: 2, justifyItems: "center",
          }}>
            <span style={{ fontSize: 22 }}>{t.icon}</span>
            <span style={{ fontSize: 14, fontWeight: 900 }}>{t.label}</span>
            <span style={{ fontSize: 11, fontWeight: 800, opacity: 0.8 }}>{t.n === undefined ? t.sub : t.n == null ? "…" : `${t.n} ${t.sub}`}</span>
          </button>
        ))}
      </div>

      {task === "press" ? <GoPress flash={flash} />
        : !players ? <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>Loading players…</div>
        : task === "portal" ? <PortalDesk players={players} update={update} flash={flash} inbox={inbox} />
          : task === "posts" ? <GoPosts flash={flash} />
          : task === "events" ? <GoEvents players={players} grades={grades} flash={flash} />
          : task === "creators" ? <GoCreators flash={flash} />
          : task === "desk" ? (isMobile
            ? <MobileDesk players={live} grades={grades} listed={listed} lists={lists} blurbs={blurbs} setBlurbs={setBlurbs} takes={takes} setTakes={setTakes}
              simIds={simIds} needsOf={needsOf} counts={{ blurb: blurbsMissing, takes: takesMissing, bio: biosMissing }} update={update} flash={flash} />
            : <PlayerDesk players={live} grades={grades} listed={listed} lists={lists} blurbs={blurbs} setBlurbs={setBlurbs}
              takes={takes} setTakes={setTakes} simIds={simIds} needsOf={needsOf} update={update} flash={flash} />)
          : task === "ig" && !isMobile ? <InstagramTask players={live} grades={grades} contacts={igContacts} setContacts={setIgContacts} flash={flash} />
            : <BirthdaysTask players={players} grades={grades} update={update} flash={flash} />}

      {toast && (
        <div style={{ position: "fixed", left: 12, right: 12, bottom: 16, zIndex: 30000, ...(isMobile ? {} : { maxWidth: 520, margin: "0 auto" }), background: INK, color: "#fff", borderRadius: 12, padding: "12px 14px", display: "flex", alignItems: "center", gap: 10, boxShadow: "0 8px 24px rgba(0,0,0,0.3)", fontWeight: 800, fontSize: 14 }}>
          <span style={{ flex: 1 }}>{toast.text}</span>
          {toast.undo && <button type="button" onClick={() => { toast.undo(); setToast(null); }} style={{ ...big(GOLD), minHeight: 36 }}>Undo</button>}
        </div>
      )}
    </div>
  );
}

function BlurbCard({ r, value, onSaved, flash, bare = false }) {
  const [text, setText] = useState(value);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setText(value); }, [value]);
  const name = `${r.first} ${r.last}`;
  const dirty = text.trim() !== value.trim();
  const save = async () => {
    setBusy(true);
    try {
      await saveBlurb(r.id, text, name);
      onSaved(r.id, text.trim());
      flash(`Saved ${name}'s write-up`);
    } catch (e) { flash(`Couldn't save: ${e.message}`); } finally { setBusy(false); }
  };
  const n = text.trim().length;
  return (
    <div style={card}>
      {!bare && (
        <div>
          <div style={{ fontSize: 17, fontWeight: 900, color: INK }}>{name}</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#5f6b7a" }}>{r.pos} · {r.school} · on {r.teams.join(", ")}</div>
        </div>
      )}
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder={`1–2 sentences on ${name}…`} style={{ ...field, resize: "vertical", lineHeight: 1.45 }} />
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ fontSize: 12, fontWeight: 800, color: n > 320 ? RED : "#9aa4b2" }}>{n} chars{n > 320 ? " — trim it" : ""}</span>
        {!bare && <a href={`/player/${r.slug}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, fontWeight: 800, color: BLUE }}>Profile ↗</a>}
        <button type="button" disabled={!dirty || busy} onClick={save} style={{ ...big(GREEN), marginLeft: "auto", opacity: !dirty || busy ? 0.45 : 1 }}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </div>
  );
}

// ── Portal ──
// Its screens: who's in and moves by hand, the inbox, interest, a pasted list.
function PortalDesk({ players, update, flash, inbox }) {
  const [view, setView] = useState("moves");
  const views = [["moves", "Moves"], ["inbox", `Inbox${inbox.n ? ` · ${inbox.n}` : ""}`], ["interest", "Interest"], ["list", "Add list"]];
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div role="tablist" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 6 }}>
        {views.map(([k, text]) => <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} style={{ ...big(view === k ? INK : "#c3ccd8", view === k), color: view === k ? "#fff" : INK, padding: "0 4px", fontSize: 14 }}>{text}</button>)}
      </div>
      {view === "moves" ? <PortalTask players={players} update={update} flash={flash} />
        : view === "list" ? <PortalPasteList onDone={(r) => r.players.forEach((p) => update(p.id, () => p))} />
          : <PortalPool view={view} inbox={inbox} update={update} flash={flash} />}
    </div>
  );
}
function PortalPool({ view, ...rest }) {
  const d = useGoPortal();
  if (!d) return <div style={{ ...card, color: d === false ? RED : "#7a8597", fontWeight: 800 }}>{d === false ? "Couldn't load the rosters. Reload the page." : "Loading the portal…"}</div>;
  return view === "inbox" ? <GoPortalInbox d={d} {...rest} /> : <GoPortalInterest d={d} flash={rest.flash} />;
}

// We-Draft players move on their own record (utils/portalMoves.js); everyone else — any FBS player in
// the Portal Sim pool, or one typed in by hand — goes in as a manual entry (config/portalManual,
// utils/portalManualStore.js — the desktop Manual Entries' writes), which the public portal reads live
// (user, 2026-12-01: "the portal manager in go needs to include non we-draft players").
function PortalTask({ players, update, flash }) {
  const [q, setQ] = useState("");
  const [picking, setPicking] = useState(null); // { wd: player } | { key, e } — choosing his new school
  const [busy, setBusy] = useState("");
  const [manual, setManual] = useState(null); // config/portalManual entries
  const [poolData, setPoolData] = useState(null); // the Portal Sim pool ({ pool, locks }) | false
  const [hand, setHand] = useState(null); // { n, pos, from } — adding one by hand
  useEffect(() => {
    let c = false;
    loadManual().then((m) => { if (!c) setManual(m); }).catch(() => { if (!c) setManual({}); });
    loadPortalPool().then((d) => { if (!c) setPoolData(d); }).catch(() => { if (!c) setPoolData(false); });
    return () => { c = true; };
  }, []);
  const t = norm(q);
  const wdIds = useMemo(() => new Set(players.map((p) => p.id)), [players]);
  const schoolOf = useMemo(() => Object.fromEntries((poolData?.pool?.teams || []).map((x) => [x.slug, x.school])), [poolData]);
  const inPortal = players.filter((p) => p.InPortal).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const found = t.length >= 2 ? players.filter((p) => norm(`${nameOf(p)} ${p.School} ${p.Position}`).includes(t)).slice(0, 20) : [];
  // Manual entries for players who aren't on We-Draft (a We-Draft player's shows on his own row).
  const others = Object.entries(manual || {}).filter(([, e]) => !(e.wd && wdIds.has(e.wd)));
  const othersIn = others.filter(([, e]) => e.st === "u").sort((a, b) => String(a[1].n).localeCompare(String(b[1].n)));
  const poolFound = t.length >= 2 && poolData ? poolData.pool.players
    .filter((x) => !(x.wdId && wdIds.has(x.wdId)) && norm(`${x.name} ${schoolOf[x.team] || ""} ${x.pos}`).includes(t))
    .sort((x, y) => (y.stars || 0) - (x.stars || 0))
    .slice(0, 15) : [];
  const handFound = t.length >= 2 ? others.filter(([k, e]) => k.startsWith("m:") && norm(`${e.n} ${e.from} ${e.pos}`).includes(t)) : [];

  // We-Draft players: writes a move; the toast's Undo puts the old fields back.
  const run = async (p, move) => {
    setBusy(p.id);
    try {
      await updateDoc(doc(db, "players", p.id), move.write);
      update(p.id, (x) => applyMove(x, move));
      flash(`${nameOf(p)}: ${move.message}`);
      recachePages(portalMovePages({ from: p.School, to: applyMove(p, move).School, pos: p.Position, news: true }));
    } catch (e) { flash(`Couldn't update: ${e.message}`); } finally { setBusy(""); }
  };
  const enter = (p) => { if (window.confirm(`Move ${nameOf(p)} (${p.School}) into the Transfer Portal?`)) run(p, enterPortal(p)); };
  const withdraw = (p) => { if (window.confirm(`${nameOf(p)} withdrew — stays at ${p.School}?`)) run(p, withdrawPortal(p)); };
  // As if he was never in (user, 2027-01-01) — utils/portalManualStore.js.
  const removeAll = async ({ p = null, key = "", e = null }) => {
    const name = p ? nameOf(p) : e.n;
    if (!window.confirm(`Remove ${name} from the portal completely? No trail: no entry, no withdrawal.`)) return;
    setBusy(p ? p.id : key);
    try {
      const gone = await removeCompletely({ wd: p?.id || e?.wd || "", key });
      if (p) update(p.id, (x) => applyMove(x, removeFromPortal()));
      setManual((m) => { const n = { ...(m || {}) }; gone.forEach((k) => delete n[k]); return n; });
      flash(`${name}: removed from the portal`);
      recachePages(portalMovePages({ from: p ? p.School : e.from, to: "", pos: p ? p.Position : e.pos, news: true }));
    } catch (err) { flash(`Couldn't remove: ${err.message}`); } finally { setBusy(""); }
  };
  const removeBtn = (id, args) => <button type="button" disabled={busy === id} onClick={() => removeAll(args)} style={big(RED, false)}>Remove completely</button>;
  const commit = (p, school) => {
    const move = resolvePortal(p, school);
    setPicking(null);
    if (window.confirm(`${nameOf(p)} committed to ${school}?${move.eligible !== p.Eligible ? `\n\nMoves him to the ${move.eligible} class (slug updates Feb 1).` : ""}`)) run(p, move);
  };

  // Everyone else: a manual entry.
  const saveM = async (key, entry, what) => {
    setBusy(key);
    try {
      await saveManual(key, entry);
      setManual((m) => ({ ...(m || {}), [key]: entry }));
      flash(`${entry.n}: ${what}`);
      recachePages(portalMovePages({ from: entry.from, to: entry.st === "c" ? entry.to : "", pos: entry.pos, news: true }));
    } catch (e) { flash(`Couldn't save: ${e.message}`); } finally { setBusy(""); }
  };
  const enterPool = (x) => {
    const base = poolBase(x, { schoolOf, locks: poolData.locks });
    if (window.confirm(`Move ${base.n} (${base.from || "?"}) into the Transfer Portal?`)) { const e = manualEnter(base); saveM(manualKey(e), e, "in the portal"); }
  };
  const enterAgain = (key, e) => { if (window.confirm(`${e.n} back in the portal (uncommitted)?`)) { const n = manualEnter({ ...e }); delete n.to; delete n.cd; saveM(key, n, "in the portal"); } };
  const withdrawM = (key, e) => { if (window.confirm(`${e.n} withdrew — stays at ${e.from}?`)) saveM(key, manualWithdraw(e), "withdrew"); };
  const commitM = (key, e, school) => { setPicking(null); if (window.confirm(`${e.n} committed to ${school}?`)) saveM(key, manualCommit(e, school), `committed to ${school}`); };
  const addHand = () => {
    const n = hand.n.trim();
    const from = hand.from.trim();
    if (!n || !from) { flash("Enter his name and the school he's leaving."); return; }
    const e = manualEnter({ n, pos: hand.pos, sub: "", from });
    const key = manualKey(e);
    if (manual?.[key] && !window.confirm(`${n} already has an entry. Replace it?`)) return;
    setHand(null);
    setQ("");
    saveM(key, e, "in the portal");
  };

  const chip = (text, bg) => <div style={{ marginTop: 4, marginRight: 6, display: "inline-block", fontSize: 11, fontWeight: 900, color: "#fff", background: bg, borderRadius: 999, padding: "2px 9px" }}>{text}</div>;
  const row = (p) => (
    <div key={p.id} style={card}>
      <div>
        <div style={{ fontSize: 17, fontWeight: 900, color: INK }}>{nameOf(p)}</div>
        <div style={{ fontSize: 13, fontWeight: 700, color: "#5f6b7a" }}>{p.Position} · {p.School} · {p.Eligible}</div>
        {p.InPortal && chip(`IN THE PORTAL${p.PortalOriginalSchool ? ` · from ${p.PortalOriginalSchool}` : ""}`, GOLD)}
        {!p.InPortal && p.PortalWithdrawnAt && chip(`WITHDREW · stays at ${p.School}`, "#8a5a00")}
      </div>
      {p.InPortal ? (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <button type="button" disabled={busy === p.id} onClick={() => setPicking({ wd: p })} style={big(GREEN)}>Committed to…</button>
          <button type="button" disabled={busy === p.id} onClick={() => withdraw(p)} style={big("#7a8597", false)}>Withdrew</button>
        </div>
      ) : (
        <button type="button" disabled={busy === p.id} onClick={() => enter(p)} style={big(BLUE)}>{busy === p.id ? "Saving…" : "Move to portal"}</button>
      )}
      {(p.InPortal || p.PortalWithdrawnAt) && removeBtn(p.id, { p })}
    </div>
  );
  // A manual entry (or a pool player without one yet).
  const mrow = (key, e, poolP = null) => {
    const name = e?.n || poolP?.name;
    const from = e?.from || (poolP && schoolOf[poolP.team]) || "";
    const pos = e?.pos || poolP?.pos || "";
    const id = key || `pool:${poolP?.id}`;
    return (
      <div key={id} style={card}>
        <div>
          <div style={{ fontSize: 17, fontWeight: 900, color: INK }}>{name}</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#5f6b7a" }}>{[pos, from, poolP?.stars ? `${poolP.stars}★` : e?.s ? `${e.s}★` : ""].filter(Boolean).join(" · ")}</div>
          {chip(key?.startsWith("m:") ? "ADDED BY HAND" : "NOT ON WE-DRAFT", "#7a8597")}
          {e?.st === "u" && chip(`IN THE PORTAL · from ${e.from}`, GOLD)}
          {e?.st === "c" && chip(`COMMITTED · ${e.to}`, GREEN)}
          {e?.st === "w" && chip(`WITHDREW · stays at ${e.from}`, "#8a5a00")}
        </div>
        {e?.st === "u" ? (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button type="button" disabled={busy === key} onClick={() => setPicking({ key, e })} style={big(GREEN)}>Committed to…</button>
            <button type="button" disabled={busy === key} onClick={() => withdrawM(key, e)} style={big("#7a8597", false)}>Withdrew</button>
          </div>
        ) : e ? (
          <button type="button" disabled={busy === key} onClick={() => enterAgain(key, e)} style={big(BLUE, false)}>{busy === key ? "Saving…" : "Back in the portal"}</button>
        ) : (
          <button type="button" disabled={busy === id || !poolData} onClick={() => enterPool(poolP)} style={big(BLUE)}>{busy === id ? "Saving…" : "Move to portal"}</button>
        )}
        {e && e.st !== "c" && removeBtn(key, { key, e })}
      </div>
    );
  };

  const nIn = inPortal.length + othersIn.length;
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search any player — We-Draft or not — or a school" style={field} />
      {t.length >= 2 && (
        <>
          <SectionHead text={`We-Draft players · ${found.length}${found.length === 20 ? "+" : ""}`} />
          {!found.length && <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>No We-Draft player matches.</div>}
          {found.map(row)}
          <SectionHead text={`Not on We-Draft · ${poolData === null ? "loading…" : poolFound.length + handFound.length}`} />
          {poolData === false && <div style={{ ...card, color: RED, fontWeight: 800 }}>Couldn&apos;t load the FBS pool — add him by hand below.</div>}
          {handFound.map(([k, e]) => mrow(k, e))}
          {poolFound.map((x) => { const k = manualKey({ pid: x.id }); return mrow(manual?.[k] ? k : null, manual?.[k] || null, x); })}
          {!hand ? (
            <button type="button" onClick={() => setHand({ n: q.trim(), pos: "QB", from: "" })} style={big(INK, false)}>+ Add “{q.trim()}” by hand</button>
          ) : (
            <div style={card}>
              <div style={{ fontSize: 15, fontWeight: 900, color: INK }}>Into the portal, by hand</div>
              <input value={hand.n} onChange={(e) => setHand((h) => ({ ...h, n: e.target.value }))} placeholder="His name" style={field} />
              <div style={{ display: "grid", gridTemplateColumns: "110px 1fr", gap: 8 }}>
                <select value={hand.pos} onChange={(e) => setHand((h) => ({ ...h, pos: e.target.value }))} style={field}>
                  {["QB", "RB", "WR", "TE", "OL", "EDGE", "DL", "LB", "DB", "K", "P"].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
                <input value={hand.from} onChange={(e) => setHand((h) => ({ ...h, from: e.target.value }))} placeholder="School he's leaving" list="go-portal-schools" style={field} />
                <datalist id="go-portal-schools">{[...new Set(Object.values(schoolOf))].sort().map((x) => <option key={x} value={x} />)}</datalist>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <button type="button" onClick={addHand} style={big(BLUE)}>Into the portal</button>
                <button type="button" onClick={() => setHand(null)} style={big("#7a8597", false)}>Cancel</button>
              </div>
            </div>
          )}
        </>
      )}
      <SectionHead text={`In the portal now · ${nIn}`} />
      {!nIn && <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>Nobody&apos;s in the portal. Search above to move someone in.</div>}
      {inPortal.map(row)}
      {othersIn.map(([k, e]) => mrow(k, e))}
      {picking && (
        <SchoolPicker player={picking.wd || { First: picking.e.n }}
          onPick={(sc) => (picking.wd ? commit(picking.wd, sc) : commitM(picking.key, picking.e, sc))} onClose={() => setPicking(null)} />
      )}
    </div>
  );
}

// A full-screen school search — our schools first, or what was typed.
let schoolsCache = null;
function SchoolPicker({ player, onPick, onClose }) {
  const [schools, setSchools] = useState(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    if (!schoolsCache) schoolsCache = getDocs(collection(db, "schools")).then((s) => s.docs.map((d) => d.data()).filter((x) => x.School).map((x) => ({ name: x.School, logo: x.Logo1 || "" })).sort((a, b) => a.name.localeCompare(b.name))).catch(() => []);
    schoolsCache.then(setSchools);
  }, []);
  const t = norm(q);
  const hits = !schools ? [] : t ? schools.filter((s) => norm(s.name).includes(t)).sort((a, b) => Number(!norm(a.name).startsWith(t)) - Number(!norm(b.name).startsWith(t))).slice(0, 30) : [];
  const typed = q.trim();
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 25000, background: "#f4f6f9", display: "flex", flexDirection: "column", fontFamily: BODY }}>
      <div style={{ padding: 12, background: "#fff", borderBottom: "1px solid #e3e8ef", display: "grid", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ flex: 1, fontSize: 16, fontWeight: 900, color: INK }}>{nameOf(player)} committed to…</div>
          <button type="button" onClick={onClose} style={big("#7a8597", false)}>Cancel</button>
        </div>
        {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="School" style={field} />
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "grid", gap: 8, alignContent: "start" }}>
        {!schools && <div style={{ color: "#7a8597", fontWeight: 800 }}>Loading schools…</div>}
        {hits.map((s) => (
          <button key={s.name} type="button" onClick={() => onPick(s.name)} style={{ ...big(INK, false), display: "flex", alignItems: "center", gap: 10, textAlign: "left", borderColor: "#dfe5ee" }}>
            {s.logo ? <img src={s.logo} alt="" style={{ width: 28, height: 28, objectFit: "contain" }} /> : <span style={{ width: 28 }} />}
            {s.name}
          </button>
        ))}
        {typed && schools && !schools.some((s) => norm(s.name) === t) && (
          <button type="button" onClick={() => onPick(typed)} style={big(GOLD, false)}>Use “{typed}” (not a We-Draft school)</button>
        )}
      </div>
    </div>
  );
}

// ── Sim takes (Kenneth Cold) ──
// The Draft Sim classes (SIM_YEARS), best community grade first.
// The variables player takes use most; tap one to drop it in where you're typing.
const QUICK_VARS = ["last", "player", "pos", "posName", "school", "nick", "city", "n", "rank", "posRankOrd"];
const cleanLines = (ls) => JSON.stringify(ls.map((l) => withLine(l, { text: lineText(l).trim() })).filter((l) => lineText(l)));

function TakeCard({ p, grade, saved, setTakes, flash, bare = false }) {
  const start = () => { const l = linesOf(saved); return l.length ? l : [""]; };
  const [lines, setLines] = useState(start);
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState(null); // { i, el } — the line being typed in
  useEffect(() => { setLines(start()); }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = nameOf(p);
  const dirty = cleanLines(lines) !== cleanLines(linesOf(saved));
  const set = (i, patch) => setLines((ls) => ls.map((x, k) => (k === i ? withLine(x, patch) : x)));
  const insert = (v) => {
    if (!focus || !lines[focus.i]) return;
    const { i, el } = focus;
    const text = lineText(lines[i]);
    const a = el.selectionStart ?? text.length;
    const b = el.selectionEnd ?? a;
    set(i, { text: `${text.slice(0, a)}{${v}}${text.slice(b)}` });
    requestAnimationFrame(() => { el.focus(); const c = a + v.length + 2; el.setSelectionRange(c, c); });
  };
  const save = async () => {
    setBusy(true);
    try {
      // Writes only this player's field; hands back everyone's as saved.
      setTakes(await saveTakes({ [p.id]: { [TAKE_KEY]: lines } }));
      flash(`Saved ${name}'s takes`);
    } catch (e) { flash(`Couldn't save: ${e.message}`); } finally { setBusy(false); }
  };
  const pill = (on, color) => ({ minHeight: 34, borderRadius: 999, padding: "0 12px", fontFamily: BODY, fontSize: 13, fontWeight: 900, cursor: "pointer", border: `2px solid ${on ? color : "#dfe5ee"}`, background: on ? color : "#fff", color: on ? "#fff" : "#7a8597" });
  return (
    <div style={card}>
      {!bare && (
        <div>
          <div style={{ fontSize: 17, fontWeight: 900, color: INK }}>{name}</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#5f6b7a" }}>{p.Position} · {p.School} · {p.Eligible}{grade ? ` · ${grade}` : ""}</div>
        </div>
      )}
      {lines.map((line, i) => {
        const text = lineText(line);
        const bad = unknownVars(text);
        return (
          <div key={i} style={{ display: "grid", gap: 6, paddingTop: i ? 8 : 0, borderTop: i ? "1px dashed #e3e8ef" : "none" }}>
            <textarea value={text} rows={3} placeholder={`Line ${i + 1} on ${name}…`}
              onFocus={(e) => setFocus({ i, el: e.target })}
              onChange={(e) => set(i, { text: e.target.value })}
              style={{ ...field, resize: "vertical", lineHeight: 1.45, borderColor: bad.length ? GOLD : "#d5dbe4", opacity: line.noSim && !line.mock ? 0.6 : 1 }} />
            {bad.length > 0 && <div style={{ fontSize: 12, fontWeight: 800, color: "#a06200" }}>Unknown: {bad.map((v) => `{${v}}`).join(" ")} — shows blank</div>}
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <button type="button" onClick={() => set(i, { noSim: !line.noSim })} style={pill(!line.noSim, GREEN)}>Sim</button>
              <button type="button" onClick={() => set(i, { mock: !line.mock })} style={pill(!!line.mock, BLUE)}>Mock</button>
              <button type="button" onClick={() => { setFocus(null); setLines((ls) => ls.filter((_, k) => k !== i)); }} style={{ ...pill(false, RED), marginLeft: "auto", color: RED }}>Remove</button>
            </div>
          </div>
        );
      })}
      {focus && (
        <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none" }}>
          {QUICK_VARS.map((v) => (
            <button key={v} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(v)}
              style={{ flexShrink: 0, minHeight: 32, borderRadius: 8, border: "1px solid #c9d6ea", background: "#eef4fc", color: BLUE, fontFamily: "monospace", fontSize: 13, fontWeight: 800, padding: "0 9px", cursor: "pointer" }}>{`{${v}}`}</button>
          ))}
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <button type="button" onClick={() => setLines((ls) => [...ls, ""])} style={{ ...big(BLUE, false), borderStyle: "dashed" }}>+ Line</button>
        {!bare && p.Slug && <a href={`/player/${p.Slug}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, fontWeight: 800, color: BLUE }}>Profile ↗</a>}
        <button type="button" disabled={!dirty || busy} onClick={save} style={{ ...big(GREEN), marginLeft: "auto", opacity: !dirty || busy ? 0.45 : 1 }}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </div>
  );
}

// ── Bios ──
// The longer Bio behind Show Bio on the player page (a line starting "- " is a bullet there).
// Same fields as the player editor's save (Bio + updatedAt, the page's "last updated" stamp).
const bioSaver = (update, flash) => async (p, text) => {
  const prev = p.Bio || "";
  try {
    await updateDoc(doc(db, "players", p.id), { Bio: text, updatedAt: serverTimestamp() });
    update(p.id, (x) => ({ ...x, Bio: text }));
    const undo = async () => {
      await updateDoc(doc(db, "players", p.id), { Bio: prev }).catch(() => {});
      update(p.id, (x) => ({ ...x, Bio: prev }));
    };
    flash(text ? `Saved ${nameOf(p)}'s bio` : `${nameOf(p)}: bio removed`, undo);
  } catch (e) { flash(`Couldn't save: ${e.message}`); }
};

function BioCard({ p, grade, onSave, bare = false }) {
  const value = String(p.Bio || "");
  const [text, setText] = useState(value);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setText(value); }, [value]);
  const dirty = text.trim() !== value.trim();
  const go = async () => { setBusy(true); await onSave(p, text.trim()); setBusy(false); };
  return (
    <div style={card}>
      {!bare && (
        <div>
          <div style={{ fontSize: 17, fontWeight: 900, color: INK }}>{nameOf(p)}</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#5f6b7a" }}>{p.Position} · {p.School} · {p.Eligible}{grade ? ` · ${grade}` : ""}</div>
        </div>
      )}
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} placeholder={`${nameOf(p)}'s bio…`} style={{ ...field, resize: "vertical", lineHeight: 1.45 }} />
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ fontSize: 12, fontWeight: 800, color: "#9aa4b2" }}>{text.trim().length} chars</span>
        {!bare && p.Slug && <a href={`/player/${p.Slug}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, fontWeight: 800, color: BLUE }}>Profile ↗</a>}
        <button type="button" disabled={!dirty || busy} onClick={go} style={{ ...big(GREEN), marginLeft: "auto", opacity: !dirty || busy ? 0.45 : 1 }}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </div>
  );
}

// ── Players desk (phone) ──
// The desk on a phone (user, 2026-12-09): pick what you're writing (Write-up
// by default), the list shows who's missing it (best grade first); tap a
// player for his screen — the three editors on tabs, what to write from
// folded underneath, Next → to the next one down the list.
const KINDS = [["blurb", "✍️ Write-up"], ["takes", "🎙️ Sim takes"], ["bio", "📝 Bio"]];
function MobileDesk({ players, grades, listed, lists, blurbs, setBlurbs, takes, setTakes, simIds, needsOf, counts, update, flash }) {
  const [kind, setKind] = useState("blurb");
  const [needs, setNeeds] = useState(true);
  const [year, setYear] = useState("all");
  const [q, setQ] = useState("");
  const [pickedId, setPickedId] = useState("");
  const [tab, setTab] = useState("blurb");
  const t = norm(q);
  // Who the kind applies to: write-ups — players on a team's list (or with
  // one already); sim takes — the Draft Sim's classes; bios — everyone.
  const applies = (p) => (kind === "blurb" ? !!listed[p.id] || !!blurbs?.[p.id] : kind === "takes" ? simIds.has(p.id) : true);
  const rows = players
    .filter((p) => year === "all" || String(p.Eligible) === year)
    .filter((p) => (t ? true : applies(p) && (!needs || needsOf(p)[kind])))
    .filter((p) => !t || norm(`${nameOf(p)} ${p.School} ${p.Position}`).includes(t))
    .sort((a, b) => (kind === "blurb" ? (listed[b.id]?.teams.length || 0) - (listed[a.id]?.teams.length || 0) : 0)
      || (grades[a.id] ?? 99) - (grades[b.id] ?? 99) || nameOf(a).localeCompare(nameOf(b)));
  const picked = players.find((p) => p.id === pickedId) || null;
  const open = (id) => { setPickedId(id); setTab(kind); window.scrollTo(0, 0); };
  const idx = rows.findIndex((p) => p.id === pickedId);
  const next = idx >= 0 ? rows[idx + 1] : rows[0];

  if (picked) {
    return (
      <MobileDeskPlayer key={picked.id} p={picked} grade={gradeLabel(grades[picked.id])} listed={listed[picked.id]} lists={lists} blurbs={blurbs} setBlurbs={setBlurbs}
        takes={takes} setTakes={setTakes} inSim={simIds.has(picked.id)} needs={needsOf(picked)} tab={tab} setTab={setTab} update={update} flash={flash}
        onBack={() => { setPickedId(""); window.scrollTo(0, 0); }} next={next && next.id !== picked.id ? next : null} onNext={(id) => { setPickedId(id); window.scrollTo(0, 0); }} />
    );
  }
  const loading = (kind === "blurb" && (!blurbs || !lists)) || (kind === "takes" && takes == null);
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
        {KINDS.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setKind(k)} style={{
            borderRadius: 10, border: `2px solid ${kind === k ? INK : "#dfe5ee"}`, background: kind === k ? INK : "#fff", color: kind === k ? "#fff" : INK,
            padding: "8px 4px", fontFamily: BODY, fontSize: 13, fontWeight: 900, cursor: "pointer", display: "grid", gap: 1, justifyItems: "center",
          }}>
            <span>{label}</span>
            <span style={{ fontSize: 11, fontWeight: 800, opacity: 0.75 }}>{counts[k] == null ? "…" : `${counts[k]} missing`}</span>
          </button>
        ))}
      </div>
      <div style={{ fontSize: 13, fontWeight: 700, color: "#5f6b7a", lineHeight: 1.45 }}>
        {kind === "blurb" ? "1–2 sentences about the player — not about any team. Shows under his row on every team list he's on. No PFF numbers."
          : kind === "takes" ? "What Kenneth Cold says when he's drafted on the Draft Sim. As many lines as you like — he rotates through them."
          : "The longer bio behind Show Bio on his page. Start a line with \"- \" for a bullet. No PFF numbers."}
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search any player or school" style={field} />
      <Toggle options={[["Missing", true], ["Everyone", false]]} value={needs} onChange={setNeeds} />
      <Toggle options={[["All", "all"], ...(kind === "takes" ? SIM_YEARS : CLASSES).map((y) => [y, y])]} value={year} onChange={setYear} />
      {kind === "takes" && takes === false && <div style={{ ...card, color: RED, fontWeight: 800 }}>Couldn't load the takes — reload before saving.</div>}
      {loading ? <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>Loading…</div> : (
        <>
          <SectionHead text={`${rows.length} ${t ? "found" : needs ? "missing" : "players"}`} />
          {!rows.length && <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>{needs && !t ? "All done here. 🎉" : "Nobody matches."}</div>}
          {rows.slice(0, 60).map((p) => (
            <DeskRow key={p.id} p={p} grade={gradeLabel(grades[p.id])} listed={listed[p.id]} blurbs={blurbs} needs={needsOf(p)} inSim={simIds.has(p.id)} onClick={() => open(p.id)} />
          ))}
          {rows.length > 60 && <div style={{ textAlign: "center", fontSize: 12, fontWeight: 800, color: "#7a8597" }}>{rows.length - 60} more — search to find them</div>}
        </>
      )}
    </div>
  );
}
// A player in the phone list: name, class, position · school, grade, and
// W / T / B — green has it, red missing (only the ones that apply to him).
function DeskRow({ p, grade, listed, blurbs, needs, inSim, onClick }) {
  const dot = (label, has, on = true) => on && (
    <span style={{ fontSize: 11, fontWeight: 900, borderRadius: 6, padding: "2px 6px", background: has ? "#e7f5ec" : "#fdecea", color: has ? GREEN : RED }}>{label}</span>
  );
  return (
    <button type="button" onClick={onClick} style={{ ...card, gap: 4, textAlign: "left", cursor: "pointer", fontFamily: BODY, padding: "12px 14px", color: INK }}>
      <span style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
        <span style={{ fontSize: 16, fontWeight: 900, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nameOf(p)}</span>
        <span style={{ fontSize: 12, fontWeight: 800, color: "#7a8597" }}>{p.Eligible}</span>
      </span>
      <span style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 700, color: "#5f6b7a" }}>
        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.Position} · {p.School}{grade ? ` · ${grade}` : ""}</span>
        {dot("W", !!blurbs?.[p.id], !!listed || !!blurbs?.[p.id])}
        {dot("T", !needs.takes, inSim)}
        {dot("B", !needs.bio)}
      </span>
    </button>
  );
}
// His screen on a phone: back, who he is, the three editors on tabs, then
// what to write from (folded), and Next → down the list.
function MobileDeskPlayer({ p, grade, listed, lists, blurbs, setBlurbs, takes, setTakes, inSim, needs, tab, setTab, update, flash, onBack, next, onNext }) {
  const name = nameOf(p);
  const teamNotes = Object.entries(lists || {}).flatMap(([team, l]) => {
    const en = l.find((x) => x?.id === p.id && String(x.note || "").trim());
    return en ? [[team, String(en.note).trim()]] : [];
  });
  const r = { id: p.id, first: p.First || "", last: p.Last || "", school: p.School || "", pos: p.Position || "", slug: p.Slug || "", teams: listed?.teams || [] };
  const onBlurb = (id, text) => setBlurbs((b) => { const n = { ...b }; if (text) n[id] = text; else delete n[id]; return n; });
  const missing = { blurb: needs.blurb, takes: needs.takes, bio: needs.bio };
  const fold = (title, body) => (
    <details style={{ display: "grid", gap: 8 }}>
      <summary style={{ ...card, display: "block", padding: "12px 14px", fontSize: 14, fontWeight: 900, color: BLUE, cursor: "pointer", listStyle: "none" }}>{title}</summary>
      <div style={{ marginTop: 8 }}>{body}</div>
    </details>
  );
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" onClick={onBack} style={{ ...big(INK, false), flex: 1 }}>← Players</button>
        {next && <button type="button" onClick={() => onNext(next.id)} style={{ ...big(BLUE), flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Next: {nameOf(next)} →</button>}
      </div>
      <div style={{ ...card, gridTemplateColumns: "1fr auto", alignItems: "center" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 20, fontWeight: 900, color: INK }}>{name}</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#5f6b7a" }}>{p.Position} · {p.School} · {p.Eligible}{grade ? ` · ${grade}` : ""}</div>
        </div>
        {p.Slug && <a href={`/player/${p.Slug}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, fontWeight: 800, color: BLUE }}>Profile ↗</a>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, position: "sticky", top: 0, zIndex: 2, background: "rgba(255,255,255,0.96)", padding: "4px 0" }}>
        {KINDS.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} style={{
            borderRadius: 10, border: `2px solid ${tab === k ? BLUE : "#dfe5ee"}`, background: tab === k ? BLUE : "#fff", color: tab === k ? "#fff" : INK,
            padding: "10px 4px", fontFamily: BODY, fontSize: 13, fontWeight: 900, cursor: "pointer", position: "relative",
          }}>
            {label}
            {missing[k] && <span style={{ position: "absolute", top: 4, right: 6, width: 8, height: 8, borderRadius: "50%", background: RED }} />}
          </button>
        ))}
      </div>

      {tab === "blurb" && (
        <>
          <div style={{ fontSize: 12, fontWeight: 800, color: "#7a8597" }}>{listed ? `On ${listed.teams.join(", ")}` : "Not on a team's list yet"}</div>
          {!blurbs ? <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>Loading…</div>
            : <BlurbCard bare r={r} value={blurbs[p.id] || ""} onSaved={onBlurb} flash={flash} />}
          {teamNotes.length > 0 && (
            <div style={{ ...card, gap: 6, background: "#f8fafc" }}>
              <div style={{ fontSize: 11, fontWeight: 900, color: "#7a8597", letterSpacing: "0.06em" }}>TEAM WRITE-UPS</div>
              {teamNotes.map(([team, note]) => (
                <div key={team} style={{ fontSize: 13, lineHeight: 1.45, color: "#2a313d" }}><b style={{ color: INK }}>{team}</b> — {note}</div>
              ))}
            </div>
          )}
        </>
      )}
      {tab === "takes" && (!inSim ? <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>His class isn't on the Draft Sim ({SIM_YEARS.join(", ")}).</div>
        : takes === false ? <div style={{ ...card, color: RED, fontWeight: 800 }}>Couldn't load the takes — reload before saving.</div>
        : !takes ? <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>Loading…</div>
        : <TakeCard bare p={p} grade={grade} saved={takes[p.id]} setTakes={setTakes} flash={flash} />)}
      {tab === "bio" && <BioCard bare p={p} grade={grade} onSave={bioSaver(update, flash)} />}

      <SectionHead text="To write from" />
      <DeskEval p={p} />
      {fold("▸ Show college stats", <DeskStats p={p} />)}
      {fold("▸ Show career path", <DeskCareer p={p} />)}
    </div>
  );
}

// ── Players desk (desktop) ──
// Write-ups, Sim takes and Bios for one player at a time: a list to pick
// from on the left (who needs work first, best grade first), his three
// editors in the middle, and what to write from on the right — his college
// stats (ESPN, as the printed evaluation has them) and King Cold's own
// evaluation of him.
function PlayerDesk({ players, grades, listed, lists, blurbs, setBlurbs, takes, setTakes, simIds, needsOf, update, flash }) {
  const [year, setYear] = useState("all");
  const [needs, setNeeds] = useState(true);
  const [q, setQ] = useState("");
  const [pickedId, setPickedId] = useState("");
  const t = norm(q);
  const rows = players
    .filter((p) => year === "all" || String(p.Eligible) === year)
    .filter((p) => !needs || t || Object.values(needsOf(p)).some(Boolean))
    .filter((p) => !t || norm(`${nameOf(p)} ${p.School} ${p.Position}`).includes(t))
    .sort((a, b) => (grades[a.id] ?? 99) - (grades[b.id] ?? 99) || nameOf(a).localeCompare(nameOf(b)));
  const picked = players.find((p) => p.id === pickedId) || null;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "300px minmax(0, 1fr) minmax(0, 400px)", gap: 14, alignItems: "start" }}>
      <div style={{ display: "grid", gap: 8, position: "sticky", top: 12 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search any player or school" style={{ ...field, padding: "10px 12px", fontSize: 15 }} />
        <Toggle options={[["Needs work", true], ["Everyone", false]]} value={needs} onChange={setNeeds} />
        <Toggle options={[["All", "all"], ...CLASSES.map((y) => [y, y])]} value={year} onChange={setYear} />
        <SectionHead text={`${rows.length} ${needs && !t ? "need work" : "players"}`} />
        <div style={{ display: "grid", gap: 4, maxHeight: "calc(100vh - 260px)", overflowY: "auto", paddingRight: 2 }}>
          {!rows.length && <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>{needs && !t ? "All done here. 🎉" : "Nobody matches."}</div>}
          {rows.slice(0, 150).map((p) => {
            const n = needsOf(p);
            const on = p.id === pickedId;
            const dot = (label, has, applies = true) => applies && (
              <span title={`${label}: ${has ? "has one" : "missing"}`} style={{ fontSize: 10, fontWeight: 900, borderRadius: 6, padding: "2px 5px", background: has ? (on ? "rgba(255,255,255,0.25)" : "#e7f5ec") : (on ? "#fff" : "#fdecea"), color: has ? (on ? "#fff" : GREEN) : RED }}>{label}</span>
            );
            return (
              <button key={p.id} type="button" onClick={() => setPickedId(p.id)} style={{
                textAlign: "left", cursor: "pointer", fontFamily: BODY, borderRadius: 10, padding: "8px 10px",
                border: `1px solid ${on ? BLUE : "#e3e8ef"}`, background: on ? BLUE : "#fff", color: on ? "#fff" : INK, display: "grid", gap: 3,
              }}>
                <span style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                  <span style={{ fontSize: 14, fontWeight: 900, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nameOf(p)}</span>
                  <span style={{ fontSize: 11, fontWeight: 800, opacity: 0.75 }}>{p.Eligible}</span>
                </span>
                <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700, opacity: on ? 0.9 : 0.7 }}>
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.Position} · {p.School}</span>
                  {dot("W", !!blurbs?.[p.id], !!listed[p.id] || !!blurbs?.[p.id])}
                  {dot("T", !n.takes, simIds.has(p.id))}
                  {dot("B", !n.bio)}
                </span>
              </button>
            );
          })}
          {rows.length > 150 && <div style={{ textAlign: "center", fontSize: 12, fontWeight: 800, color: "#7a8597" }}>{rows.length - 150} more — search to find them</div>}
        </div>
      </div>

      {!picked ? (
        <div style={{ ...card, gridColumn: "2 / 4", color: "#7a8597", fontWeight: 800 }}>Pick a player on the left to see his write-up, sim takes and bio.</div>
      ) : (
        <DeskPlayer key={picked.id} p={picked} grade={gradeLabel(grades[picked.id])} listed={listed[picked.id]} lists={lists} blurbs={blurbs} setBlurbs={setBlurbs}
          takes={takes} setTakes={setTakes} inSim={simIds.has(picked.id)} update={update} flash={flash} />
      )}
    </div>
  );
}

// One player's three editors and his reference column.
function DeskPlayer({ p, grade, listed, lists, blurbs, setBlurbs, takes, setTakes, inSim, update, flash }) {
  const name = nameOf(p);
  // His notes on teams' NFL Targets lists — those teams show theirs over the generic one.
  const teamNotes = Object.entries(lists || {}).flatMap(([team, l]) => {
    const en = l.find((x) => x?.id === p.id && String(x.note || "").trim());
    return en ? [[team, String(en.note).trim()]] : [];
  });
  const r = { id: p.id, first: p.First || "", last: p.Last || "", school: p.School || "", pos: p.Position || "", slug: p.Slug || "", teams: listed?.teams || [] };
  const onBlurb = (id, text) => setBlurbs((b) => { const n = { ...b }; if (text) n[id] = text; else delete n[id]; return n; });
  const head = (text, sub) => (
    <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 6 }}>
      <SectionHead text={text} />
      {sub && <span style={{ fontSize: 12, fontWeight: 700, color: "#9aa4b2" }}>{sub}</span>}
    </div>
  );
  return (
    <>
      <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
        <div style={{ ...card, gridTemplateColumns: "1fr auto", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 20, fontWeight: 900, color: INK }}>{name}</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#5f6b7a" }}>{p.Position} · {p.School} · {p.Eligible}{grade ? ` · ${grade}` : ""}</div>
          </div>
          {p.Slug && <a href={`/player/${p.Slug}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, fontWeight: 800, color: BLUE }}>Profile ↗</a>}
        </div>

        {head("✍️ Write-up", listed ? `on ${listed.teams.join(", ")}` : "not on a team's list yet")}
        {!blurbs ? <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>Loading…</div>
          : <BlurbCard bare r={r} value={blurbs[p.id] || ""} onSaved={onBlurb} flash={flash} />}
        {teamNotes.length > 0 && (
          <div style={{ ...card, gap: 6, background: "#f8fafc" }}>
            <div style={{ fontSize: 11, fontWeight: 900, color: "#7a8597", letterSpacing: "0.06em" }}>TEAM WRITE-UPS (Admin → NFL Targets)</div>
            {teamNotes.map(([team, note]) => (
              <div key={team} style={{ fontSize: 13, lineHeight: 1.45, color: "#2a313d" }}><b style={{ color: INK }}>{team}</b> — {note}</div>
            ))}
          </div>
        )}

        {head("🎙️ Sim takes", inSim ? "Kenneth Cold, on the Draft Sim" : "")}
        {!inSim ? <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>His class isn't on the Draft Sim ({SIM_YEARS.join(", ")}).</div>
          : takes === false ? <div style={{ ...card, color: RED, fontWeight: 800 }}>Couldn't load the takes — reload before saving.</div>
          : !takes ? <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>Loading…</div>
          : <TakeCard bare p={p} grade={grade} saved={takes[p.id]} setTakes={setTakes} flash={flash} />}

        {head("📝 Bio", "behind Show Bio on his page")}
        <BioCard bare p={p} grade={grade} onSave={bioSaver(update, flash)} />
      </div>

      <div style={{ display: "grid", gap: 8, minWidth: 0, position: "sticky", top: 12, maxHeight: "calc(100vh - 24px)", overflowY: "auto" }}>
        <DeskEval p={p} />
        <DeskStats p={p} />
        <DeskCareer p={p} />
      </div>
    </>
  );
}

// King Cold's evaluation of him: his own copy (users/{uid}/evaluations),
// else the player's (players/{id}/evaluations/{uid}).
const evalCache = new Map();
function DeskEval({ p }) {
  const [e, setE] = useState(evalCache.get(p.id));
  useEffect(() => {
    if (evalCache.has(p.id)) { setE(evalCache.get(p.id)); return undefined; }
    let live = true;
    const read = (ref) => getDoc(ref).then((x) => (x.exists() ? x.data() : null)).catch(() => null);
    read(doc(db, "users", KINGCOLD_UID, "evaluations", p.id))
      .then((mine) => mine || read(doc(db, "players", p.id, "evaluations", KINGCOLD_UID)))
      .then((v) => { evalCache.set(p.id, v || false); if (live) setE(v || false); });
    return () => { live = false; };
  }, [p.id]);
  const chips = (list, color, bg) => (list || []).map((x) => (
    <span key={x} style={{ fontSize: 12, fontWeight: 800, borderRadius: 999, padding: "3px 9px", background: bg, color }}>{x}</span>
  ));
  const text = String(e?.evaluation || "").trim();
  return (
    <div style={{ ...card, gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={{ fontSize: 11, fontWeight: 900, color: "#7a8597", letterSpacing: "0.08em", flex: 1 }}>KING COLD'S EVAL</div>
        {e?.grade && <span style={{ fontSize: 12, fontWeight: 900, color: "#fff", background: INK, borderRadius: 999, padding: "3px 10px" }}>{e.grade}</span>}
      </div>
      {e === undefined ? <div style={{ fontSize: 13, fontWeight: 800, color: "#9aa4b2" }}>Loading…</div>
        : !e ? <div style={{ fontSize: 13, fontWeight: 800, color: "#9aa4b2" }}>No evaluation from King Cold yet.{p.Slug && <> <a href={`/player/${p.Slug}`} target="_blank" rel="noopener noreferrer" style={{ color: BLUE }}>Grade him ↗</a></>}</div>
        : (
          <>
            {e.strengths?.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>{chips(e.strengths, GREEN, "#e7f5ec")}</div>}
            {e.weaknesses?.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>{chips(e.weaknesses, RED, "#fdecea")}</div>}
            {e.nflFit && <div style={{ fontSize: 13, fontWeight: 800, color: "#5f6b7a" }}>NFL fit: <span style={{ color: INK }}>{e.nflFit}</span></div>}
            {text ? <div style={{ fontSize: 14, lineHeight: 1.5, color: "#2a313d", whiteSpace: "pre-line" }}>{text}</div>
              : <div style={{ fontSize: 13, fontWeight: 700, color: "#9aa4b2" }}>No written evaluation.</div>}
            {e.visibility && <div style={{ fontSize: 11, fontWeight: 800, color: "#9aa4b2", textTransform: "capitalize" }}>{e.visibility}</div>}
          </>
        )}
    </div>
  );
}

// His college stats, season by season — the printed evaluation's
// (utils/printLayouts.js loadStats: his position's two main categories).
// His ESPN id (playerPhotos/{id}.headshot.espnId), once per player.
const espnIds = new Map();
const espnIdOf = (id) => {
  if (!espnIds.has(id)) espnIds.set(id, getDoc(doc(db, "playerPhotos", id)).then((x) => String((x.exists() && x.data().headshot?.espnId) || "")).catch(() => ""));
  return espnIds.get(id);
};

// His Career Path, as his player page has it (PlayerEligibilityInfo.jsx
// useCareerPath), newest first: logo, school, level · years, accolades.
function DeskCareer({ p }) {
  const [espnId, setEspnId] = useState("");
  useEffect(() => { let live = true; espnIdOf(p.id).then((e) => { if (live) setEspnId(e); }); return () => { live = false; }; }, [p.id]);
  const { rows } = useCareerPath(p, espnId, null);
  return (
    <div style={{ ...card, gap: 8 }}>
      <div style={{ fontSize: 11, fontWeight: 900, color: "#7a8597", letterSpacing: "0.08em" }}>CAREER PATH</div>
      {!rows.length ? <div style={{ fontSize: 13, fontWeight: 800, color: "#9aa4b2" }}>No career path yet.</div>
        : rows.map((r, i) => {
          const logo = r.brand?.Logo1 || r.brand?.LogoDark || "";
          return (
            <div key={r.key || i} style={{ display: "flex", alignItems: "center", gap: 10, paddingTop: i ? 8 : 0, borderTop: i ? "1px solid #edf0f5" : "none" }}>
              <div style={{ width: 34, height: 34, flexShrink: 0, borderRadius: "50%", background: "#f1f4f8", display: "grid", placeItems: "center", border: `2px solid ${r.current ? BLUE : "transparent"}` }}>
                {logo ? <img src={logo} alt="" style={{ width: 24, height: 24, objectFit: "contain" }} />
                  : <span style={{ fontSize: 10, fontWeight: 900, color: "#7a8597" }}>{String(r.fallback || r.state || "").slice(0, 3)}</span>}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 900, color: INK }}>{r.name}</div>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#5f6b7a" }}>{[r.label, r.span].filter(Boolean).join(" · ")}</div>
                {(r.accolades || []).map((a, k) => (
                  <div key={k} style={{ fontSize: 12, fontWeight: 800, color: "#a06200" }}>{a.text}</div>
                ))}
              </div>
            </div>
          );
        })}
    </div>
  );
}

const statsCache = new Map();
function DeskStats({ p }) {
  const [stats, setStats] = useState(statsCache.get(p.id));
  useEffect(() => {
    if (statsCache.has(p.id)) { setStats(statsCache.get(p.id)); return undefined; }
    let live = true;
    espnIdOf(p.id)
      .then((espnId) => (espnId ? loadStats(espnId, p.Position) : []))
      .catch(() => [])
      .then((s) => { statsCache.set(p.id, s); if (live) setStats(s); });
    return () => { live = false; };
  }, [p.id, p.Position]);
  const cell = { padding: "4px 6px", textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
  return (
    <div style={{ ...card, gap: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 900, color: "#7a8597", letterSpacing: "0.08em" }}>COLLEGE STATS</div>
      {stats === undefined ? <div style={{ fontSize: 13, fontWeight: 800, color: "#9aa4b2" }}>Loading…</div>
        : !stats.length ? <div style={{ fontSize: 13, fontWeight: 800, color: "#9aa4b2" }}>No college stats on ESPN.</div>
        : stats.map((c) => (
          <div key={c.key} style={{ display: "grid", gap: 4 }}>
            <div style={{ fontSize: 13, fontWeight: 900, color: INK }}>{c.title}</div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", fontSize: 12, color: "#2a313d", width: "100%" }}>
                <thead>
                  <tr style={{ color: "#7a8597", fontWeight: 900 }}>
                    <th style={{ ...cell, textAlign: "left" }}>Year</th>
                    {c.labels.map((l) => <th key={l} style={cell}>{l}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {c.rows.map((row, i) => (
                    <tr key={i} style={{ borderTop: "1px solid #edf0f5" }}>
                      <td style={{ ...cell, textAlign: "left", fontWeight: 800 }}>{row.year}{row.team ? ` ${row.team}` : ""}</td>
                      {row.stats.map((v, k) => <td key={k} style={cell}>{v}</td>)}
                    </tr>
                  ))}
                  {c.totals && (
                    <tr style={{ borderTop: "2px solid #d5dbe4", fontWeight: 900 }}>
                      <td style={{ ...cell, textAlign: "left" }}>Career</td>
                      {c.totals.map((v, k) => <td key={k} style={cell}>{v}</td>)}
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ))}
    </div>
  );
}

// ── Instagram (desktop) ──
// Live 2027–2030 players with or without an Instagram account, best grade
// first. A save goes through api/instagram.js like Admin → Social's (a new
// Pending account, or replacing the player's current one); a username
// already on another player is refused there and the message shown here.
function InstagramTask({ players, grades, contacts, setContacts, flash }) {
  const [year, setYear] = useState("all");
  const [has, setHas] = useState(false);
  const [q, setQ] = useState("");
  if (contacts === false) return <div style={{ ...card, color: RED, fontWeight: 800 }}>Couldn't read the Instagram accounts — are the Social rules deployed?</div>;
  if (!contacts) return <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>Loading Instagram accounts…</div>;
  const t = norm(q);
  const rows = players
    .filter((p) => !!contacts[p.id] === has && (year === "all" || String(p.Eligible) === year))
    .filter((p) => !t || norm(`${nameOf(p)} ${p.School} ${p.Position} ${contacts[p.id]?.instagramUsername || ""}`).includes(t))
    .sort((a, b) => (grades[a.id] ?? 99) - (grades[b.id] ?? 99) || nameOf(a).localeCompare(nameOf(b)));

  const save = async (p, username) => {
    const r = await igApi("contact-save", { playerId: p.id, username, verificationMethod: "admin_manual", notes: "" });
    // The server answers with the saved account ({ contactId, …record }).
    const c = { playerId: p.id, accountStatus: "pending", active: true, ...(r && typeof r === "object" ? r : {}) };
    setContacts((m) => ({ ...m, [p.id]: { ...c, instagramUsername: c.instagramUsername || username } }));
    flash(`Saved @${username} for ${nameOf(p)}`);
  };

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: "#5f6b7a", lineHeight: 1.45 }}>
        Type a username or paste their profile link. It becomes a Pending account in Admin → Social until they message us. One account per player, and a username can only be on one player.
      </div>
      <Toggle options={[["Missing", false], ["Has one", true]]} value={has} onChange={setHas} />
      <Toggle options={[["All", "all"], ...CLASSES.map((y) => [y, y])]} value={year} onChange={setYear} />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by name, school or @username" style={field} />
      <SectionHead text={`${rows.length} ${has ? "with" : "without"} an account`} />
      {!rows.length && <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>{has ? "Nobody matches." : "All done here. 🎉"}</div>}
      {rows.slice(0, PAGE).map((p) => <InstagramRow key={p.id} p={p} grade={gradeLabel(grades[p.id])} contact={contacts[p.id]} onSave={save} />)}
      {rows.length > PAGE && <div style={{ textAlign: "center", fontSize: 12, fontWeight: 800, color: "#7a8597" }}>{rows.length - PAGE} more after these</div>}
    </div>
  );
}

// One player on a row: who he is, his current account (if any), a Google
// search for his Instagram, and the username box.
function InstagramRow({ p, grade, contact, onSave }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const clean = cleanUsername(text);
  const current = contact?.instagramUsername || "";
  const go = async () => {
    if (!clean) { setErr("That isn't a valid Instagram username."); return; }
    setBusy(true); setErr("");
    try { await onSave(p, clean); setText(""); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div style={{ ...card, gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.2fr)", alignItems: "center", gap: 14 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 16, fontWeight: 900, color: INK }}>{nameOf(p)}</div>
        <div style={{ fontSize: 12, fontWeight: 700, color: "#5f6b7a" }}>{p.Position} · {p.School} · {p.Eligible}{grade ? ` · ${grade}` : ""}</div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginTop: 4, fontSize: 13, fontWeight: 800 }}>
          {current && <a href={`https://www.instagram.com/${current}/`} target="_blank" rel="noopener noreferrer" style={{ color: "#c13584" }}>@{current} ↗</a>}
          {current && contact?.accountStatus && <span style={{ fontSize: 11, color: "#9aa4b2", textTransform: "capitalize" }}>{contact.accountStatus}</span>}
          <a href={google(`${nameOf(p)} ${p.School} football instagram`)} target="_blank" rel="noopener noreferrer" style={{ color: BLUE }}>Search Google ↗</a>
          {p.Slug && <a href={`/player/${p.Slug}`} target="_blank" rel="noopener noreferrer" style={{ color: BLUE }}>Profile ↗</a>}
        </div>
      </div>
      <div style={{ display: "grid", gap: 4 }}>
        <div style={{ display: "flex", gap: 8 }}>
          <input value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} onKeyDown={(e) => { if (e.key === "Enter" && clean && !busy) go(); }}
            placeholder={current ? `Replace @${current}…` : "@username or profile link"} style={{ ...field, padding: "9px 12px", fontSize: 14 }} />
          <button type="button" disabled={!clean || busy} onClick={go} style={{ ...big(GREEN), minHeight: 40, opacity: !clean || busy ? 0.45 : 1, whiteSpace: "nowrap" }}>
            {busy ? "Saving…" : current ? "Replace" : "Save"}
          </button>
        </div>
        {text && !clean && !err && <div style={{ fontSize: 12, fontWeight: 800, color: "#b45309" }}>Letters, numbers, periods and underscores only (up to 30).</div>}
        {err && <div style={{ fontSize: 12, fontWeight: 800, color: RED }}>{err}</div>}
      </div>
    </div>
  );
}

// ── Birthdays ──
function BirthdaysTask({ players, grades, update, flash }) {
  const [year, setYear] = useState("all");
  const [has, setHas] = useState(false);
  const [q, setQ] = useState("");
  const t = norm(q);
  const rows = players
    .filter((p) => !!p.Birthday === has && (year === "all" || String(p.Eligible) === year))
    .filter((p) => !t || norm(`${nameOf(p)} ${p.School} ${p.Position}`).includes(t))
    .sort((a, b) => (grades[a.id] ?? 99) - (grades[b.id] ?? 99) || nameOf(a).localeCompare(nameOf(b)));

  // value "" clears it; Undo puts back what was there before.
  const save = async (p, value) => {
    const prev = p.Birthday || "";
    const put = (v) => update(p.id, (x) => { const n = { ...x, Birthday: v }; if (!v) delete n.Birthday; return n; });
    try {
      await updateDoc(doc(db, "players", p.id), { Birthday: value || deleteField() });
      put(value);
      const undo = async () => {
        await updateDoc(doc(db, "players", p.id), { Birthday: prev || deleteField() }).catch(() => {});
        put(prev);
      };
      flash(!value ? `${nameOf(p)}: birthday cleared` : value === "U" ? `${nameOf(p)}: marked can't find` : `${nameOf(p)}: ${longDate(value)}`, undo);
    } catch (e) { flash(`Couldn't save: ${e.message}`); }
  };

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: "#5f6b7a", lineHeight: 1.45 }}>
        Best community grade first. Pick the month, day and year, then Save. Can't find it? Mark it and he drops off. Has one shows what's on file, to fix or clear.
      </div>
      <Toggle options={[["Missing", false], ["Has one", true]]} value={has} onChange={setHas} />
      <Toggle options={[["All", "all"], ...CLASSES.map((y) => [y, y])]} value={year} onChange={setYear} />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by name or school" style={field} />
      <SectionHead text={`${rows.length} ${has ? "with" : "without"} a birthday`} />
      {!rows.length && <div style={{ ...card, color: "#7a8597", fontWeight: 800 }}>{has ? "Nobody matches." : "All done here. 🎉"}</div>}
      {rows.slice(0, PAGE).map((p) => <BirthdayCard key={p.id} p={p} grade={gradeLabel(grades[p.id])} onSave={save} />)}
      {rows.length > PAGE && <div style={{ textAlign: "center", fontSize: 12, fontWeight: 800, color: "#7a8597" }}>{rows.length - PAGE} more after these</div>}
    </div>
  );
}

// Month / day / year pickers (a phone shows each as its own wheel). Years
// from 2000 on (user); the days follow the month (and leap years).
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const FIRST_YEAR = 2000;
const BIRTH_YEARS = Array.from({ length: new Date().getFullYear() - 14 - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
const daysIn = (m, y) => (m ? new Date(Date.UTC(y || 2000, m, 0)).getUTCDate() : 31);
const pad = (n) => String(n).padStart(2, "0");

function BirthdayCard({ p, grade, onSave }) {
  // A date already on file starts in the pickers, to fix it.
  const [, y0 = "", m0 = "", d0 = ""] = String(p.Birthday || "").match(/^(\d{4})-(\d{2})-(\d{2})$/) || [];
  const [m, setM] = useState(m0 ? String(Number(m0)) : "");
  const [d, setD] = useState(d0 ? String(Number(d0)) : "");
  const [y, setY] = useState(y0);
  const [busy, setBusy] = useState(false);
  const days = daysIn(Number(m), Number(y));
  // A day past the month's end (Jan 31 → Feb) drops back to blank.
  useEffect(() => { if (d && Number(d) > days) setD(""); }, [days, d]);
  const iso = m && d && y ? `${y}-${pad(m)}-${pad(d)}` : "";
  const pick = { ...field, padding: "12px 8px", background: "#fff", appearance: "auto" };
  const go = async (value) => { setBusy(true); await onSave(p, value); setBusy(false); };
  return (
    <div style={card}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 17, fontWeight: 900, color: INK }}>{nameOf(p)}</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#5f6b7a" }}>{p.Position} · {p.School} · {p.Eligible}{grade ? ` · ${grade}` : ""}</div>
          {p.Birthday && <div style={{ fontSize: 13, fontWeight: 800, color: p.Birthday === "U" ? "#7a8597" : INK }}>On file: {p.Birthday === "U" ? "can't find" : longDate(p.Birthday)}</div>}
        </div>
        <a href={google(`${nameOf(p)} ${p.School} football birthday`)} target="_blank" rel="noopener noreferrer"
          style={{ ...big(BLUE, false), display: "grid", placeItems: "center", textDecoration: "none", minHeight: 40, fontSize: 13 }}>🔍 Search</a>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr 1.2fr", gap: 6 }}>
        <select aria-label="Month" value={m} onChange={(e) => setM(e.target.value)} style={{ ...pick, borderColor: m ? GREEN : "#d5dbe4" }}>
          <option value="">Month</option>
          {MONTH_NAMES.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
        </select>
        <select aria-label="Day" value={d} onChange={(e) => setD(e.target.value)} style={{ ...pick, borderColor: d ? GREEN : "#d5dbe4" }}>
          <option value="">Day</option>
          {Array.from({ length: days }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
        </select>
        <select aria-label="Year" value={y} onChange={(e) => setY(e.target.value)} style={{ ...pick, borderColor: y ? GREEN : "#d5dbe4" }}>
          <option value="">Year</option>
          {BIRTH_YEARS.map((yr) => <option key={yr} value={yr}>{yr}</option>)}
        </select>
      </div>
      {iso && <div style={{ fontSize: 13, fontWeight: 800, color: GREEN }}>{longDate(iso)} · age {ageOf(iso)}</div>}
      <div style={{ display: "grid", gridTemplateColumns: p.Birthday ? "2fr 1fr 1fr" : "2fr 1fr", gap: 8 }}>
        <button type="button" disabled={!iso || iso === p.Birthday || busy} onClick={() => go(iso)} style={{ ...big(GREEN), opacity: !iso || iso === p.Birthday || busy ? 0.45 : 1 }}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" disabled={busy || p.Birthday === "U"} onClick={() => go("U")} style={{ ...big("#7a8597", false), opacity: p.Birthday === "U" ? 0.45 : 1 }}>Can't find</button>
        {p.Birthday && <button type="button" disabled={busy} onClick={() => go("")} style={big(RED, false)}>Clear</button>}
      </div>
    </div>
  );
}

// ── Bits ──
function Toggle({ options, value, onChange }) {
  return (
    <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none" }}>
      {options.map(([label, v]) => (
        <button key={label} type="button" onClick={() => onChange(v)} style={{
          flexShrink: 0, minHeight: 38, borderRadius: 999, padding: "0 16px", fontFamily: BODY, fontSize: 14, fontWeight: 900, cursor: "pointer",
          border: `2px solid ${value === v ? BLUE : "#dfe5ee"}`, background: value === v ? BLUE : "#fff", color: value === v ? "#fff" : INK,
        }}>{label}</button>
      ))}
    </div>
  );
}
const SectionHead = ({ text }) => <div style={{ fontSize: 12, fontWeight: 900, color: "#7a8597", textTransform: "uppercase", letterSpacing: "0.08em", marginTop: 4 }}>{text}</div>;
