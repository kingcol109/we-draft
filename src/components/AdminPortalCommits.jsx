// src/components/AdminPortalCommits.jsx
//
// Admin → Transfer Portal → Commit Write-ups (user, 2026-12-27: "we will add
// editorial content as players commit"): every player who's committed this
// cycle, the ones with no write-up first, most stars on top. He's on his new
// team's page the moment he commits, graphic and stats included; this is
// where the words go. Saved to portalNews/commits (utils/portalCommits.js):
// the whole write-up runs on /portal/{school}, its opening on Portal News.
//
// Also: each school's own paragraph (how the class is shaping up), at the
// top of its page, and what's still missing for a player — an action shot
// placed for First Pick (his graphic) and a video.
import { useEffect, useMemo, useState } from "react";
import { collection, deleteField, doc, documentId, getDoc, getDocs, query, setDoc, where } from "firebase/firestore";
import { db } from "../firebase";
import { fetchPortalBoard, fetchPortalLocks, starsWithLocks } from "../utils/portalData";
import { loadManual } from "../utils/portalManualStore";
import { portalTeamSlug } from "../utils/portalTeams";
import { COMMITS_DOC, commitKey, commitNote, manualFor, moveOfManual, moveOfPlayer } from "../utils/portalCommits";
import { portalMovePages, recachePages } from "../utils/recachePage";
import { PORTAL_NEWS_DOC } from "../utils/portalNews";
import { newestVideo } from "./portal/PortalVideo";
import TransferStars from "./TransferStars";

const BLUE = "#0055a5";
const INK = "#0f1b2d";
const GREEN = "#15803d";
const AMBER = "#b45309";
const PAGE = 40;
const btn = (color = BLUE, solid = false) => ({ padding: "6px 12px", fontWeight: 900, fontSize: 12, border: `2px solid ${color}`, borderRadius: 8, cursor: "pointer", background: solid ? color : "#fff", color: solid ? "#fff" : color, fontFamily: "inherit", whiteSpace: "nowrap" });
const field = { width: "100%", boxSizing: "border-box", border: "2px solid #dde3ec", borderRadius: 8, padding: "9px 11px", fontSize: 14, fontWeight: 600, lineHeight: 1.55, fontFamily: "Arial, sans-serif", resize: "vertical" };
const chunk = (list, n) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };

// Everyone who's committed, from the same three places the public page reads
// (his own record, the manual entries, CFBD). Pure, for the test.
export function commitRows({ players, manual, board, locks }) {
  const rows = [];
  const seen = new Set();
  const stars = board?.stars || {};
  const push = (r) => { const k = commitKey(r); if (!k || seen.has(k) || (r.pid && seen.has(`c${r.pid}`))) return; seen.add(k); if (r.pid) seen.add(`c${r.pid}`); rows.push(r); };
  (players || []).forEach((p) => {
    const [pid = "", built = null] = stars[p.id] || [];
    const hand = moveOfManual(manualFor(manual, { id: p.id, pid }));
    const mine = moveOfPlayer(p);
    const m = mine && !(mine.status === "entered" && hand && hand.status !== "entered") ? mine : hand;
    if (m?.status !== "committed") return;
    push({ wd: p.id, pid: String(pid || ""), name: `${p.First || ""} ${p.Last || ""}`.trim(), pos: p.Position || "", from: m.from, to: m.to, ms: m.ms, stars: starsWithLocks(locks, { id: pid, wdId: p.id, stars: built }) });
  });
  Object.values(manual || {}).forEach((x) => {
    const m = moveOfManual(x);
    if (m?.status !== "committed") return;
    push({ wd: x.wd || "", pid: String(x.pid || ""), name: x.n, pos: x.pos || "", from: m.from, to: m.to, ms: m.ms, stars: starsWithLocks(locks, { id: x.pid, wdId: x.wd, stars: x.s }) });
  });
  (board?.entries || []).filter((e) => e.st === "c" && e.id && e.to && !e.x).forEach((e) => push({ wd: "", pid: String(e.id), name: e.n, pos: e.pos || "", from: e.from, to: e.to, ms: e.d || 0, stars: starsWithLocks(locks, { id: e.id, stars: e.s }) }));
  return rows.sort((a, b) => (b.stars || 0) - (a.stars || 0) || b.ms - a.ms || a.name.localeCompare(b.name));
}

function Writer({ value, placeholder, onSave, rows = 5 }) {
  const [text, setText] = useState(value);
  const [state, setState] = useState("");
  useEffect(() => { setText(value); }, [value]);
  const save = async () => {
    setState("Saving…");
    try { await onSave(text.trim()); setState("Saved."); } catch (e) { setState(`Couldn't save: ${e.message}`); }
  };
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <textarea value={text} rows={rows} placeholder={placeholder} onChange={(e) => { setText(e.target.value); setState(""); }} style={field} />
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <button type="button" onClick={save} disabled={text.trim() === value.trim()} style={{ ...btn(GREEN, true), opacity: text.trim() === value.trim() ? 0.5 : 1 }}>Save</button>
        <span style={{ fontSize: 12, fontWeight: 700, color: state.startsWith("Couldn't") ? "#b42318" : "#5b6b84" }}>{state || (text.trim() !== value.trim() ? "Not saved yet." : "")}</span>
      </div>
    </div>
  );
}

export default function AdminPortalCommits({ allPlayers = [] }) {
  const [data, setData] = useState(null); // { manual, board, locks }
  const [commits, setCommits] = useState({});
  const [news, setNews] = useState([]); // Portal News's entries: a committed one may carry its write-up
  const [error, setError] = useState("");
  const [view, setView] = useState("needs"); // needs | all | teams
  const [school, setSchool] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [has, setHas] = useState({}); // { [wd]: { shot, video } }

  useEffect(() => {
    Promise.all([loadManual(), fetchPortalBoard(), fetchPortalLocks(), getDoc(doc(db, ...COMMITS_DOC)), getDoc(doc(db, ...PORTAL_NEWS_DOC))])
      .then(([manual, board, locks, c, n]) => { setCommits(c.exists() ? c.data() : {}); setNews((n.exists() && n.data().entries) || []); setData({ manual, board, locks }); })
      .catch((e) => setError(`Couldn't load the commitments: ${e.message}`));
  }, []);

  const rows = useMemo(() => (data ? commitRows({ players: allPlayers, ...data }) : []), [data, allPlayers]);
  const noteOf = (r) => commitNote(commits, r) || news.find((e) => e.status === "committed" && ((r.wd && e.id === r.wd) || (r.pid && e.cfbdId === r.pid)))?.note || "";
  const missing = rows.filter((r) => !noteOf(r)).length;
  const schools = useMemo(() => [...new Set(rows.map((r) => r.to))].sort(), [rows]);
  const t = q.trim().toLowerCase();
  const list = rows.filter((r) => (view !== "needs" || !noteOf(r) || commitKey(r) === open) && (!school || r.to === school) && (!t || [r.name, r.to, r.from].some((x) => String(x).toLowerCase().includes(t))));
  const shown = list.slice(0, limit);

  // What he's still missing: read for the rows on screen.
  const want = shown.map((r) => r.wd).filter((id) => id && !(id in has)).join(",");
  useEffect(() => {
    if (!want) return undefined;
    let live = true;
    const parts = chunk(want.split(","), 30);
    Promise.all(parts.map((ids) => Promise.all([
      getDocs(query(collection(db, "playerPhotos"), where(documentId(), "in", ids))),
      getDocs(query(collection(db, "videos"), where("playerIds", "array-contains-any", ids))),
    ]).then(([ph, vi]) => {
      const vids = vi.docs.map((d) => d.data());
      const shots = new Set(ph.docs.filter((d) => (d.data().action || []).some((a) => a?.url && a.firstPick)).map((d) => d.id));
      return ids.map((id) => { const v = newestVideo(vids, [id]); return [id, { shot: shots.has(id), video: v ? (v.video.mediavineId ? "mv" : "yt") : "" }]; });
    }).catch(() => []))).then((x) => { if (live) setHas((h) => ({ ...h, ...Object.fromEntries(x.flat()) })); });
    return () => { live = false; };
  }, [want]);

  const saveNote = async (r, note) => {
    const key = commitKey(r);
    const at = Date.now();
    // Cleared: gone, along with a copy kept under his CFBD id before he was on We-Draft.
    const old = r.wd && r.pid && commits.notes?.[`c${r.pid}`] ? `c${r.pid}` : "";
    await setDoc(doc(db, ...COMMITS_DOC), { notes: { [key]: note ? { note, at } : deleteField(), ...(old ? { [old]: deleteField() } : {}) } }, { merge: true });
    setCommits((c) => { const notes = { ...(c.notes || {}) }; if (old) delete notes[old]; if (note) notes[key] = { note, at }; else delete notes[key]; return { ...c, notes }; });
    recachePages(portalMovePages({ to: r.to, pos: r.pos, news: true }));
  };
  const saveTeam = async (name, note) => {
    const slug = portalTeamSlug(name);
    const at = Date.now();
    await setDoc(doc(db, ...COMMITS_DOC), { teams: { [slug]: note ? { note, at } : deleteField() } }, { merge: true });
    setCommits((c) => { const teams = { ...(c.teams || {}) }; if (note) teams[slug] = { note, at }; else delete teams[slug]; return { ...c, teams }; });
    recachePages([`/portal/${slug}`]);
  };

  const flag = (ok, yes, no, color = AMBER) => <span style={{ fontSize: 11, fontWeight: 900, borderRadius: 999, padding: "2px 8px", color: ok ? GREEN : color, background: ok ? "#e8f5e9" : "#fff4dd", whiteSpace: "nowrap" }}>{ok ? yes : no}</span>;
  if (error) return <div style={{ color: "#b42318", fontWeight: 800 }}>{error}</div>;
  if (!data) return <div style={{ padding: 24, fontWeight: 800, color: "#8a97ab" }}>Loading commitments…</div>;
  return (
    <div style={{ maxWidth: 980, margin: "0 auto", fontFamily: "Arial, sans-serif", color: INK }}>
      <h2 style={{ margin: "0 0 4px", fontSize: 22, fontWeight: 900 }}>Commit Write-ups</h2>
      <p style={{ margin: "0 0 12px", fontSize: 13, fontWeight: 600, color: "#5b6b84", lineHeight: 1.5 }}>
        Players show on their new team&apos;s portal page as soon as they commit. Your write-up runs there in full; Portal News shows its opening with a link.
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12, alignItems: "center" }}>
        {[["needs", `Needs a write-up (${missing})`], ["all", `All commits (${rows.length})`], ["teams", "Team intros"]].map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => { setView(k); setLimit(PAGE); setOpen(""); }} style={btn(BLUE, view === k)}>{l}</button>)}
        <select aria-label="School" value={school} onChange={(e) => { setSchool(e.target.value); setLimit(PAGE); }} style={{ ...field, width: "auto", padding: "6px 8px" }}>
          <option value="">Every school</option>
          {schools.map((s) => <option key={s} value={s}>{s} ({rows.filter((r) => r.to === s).length})</option>)}
        </select>
        <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="Player or school" aria-label="Search" style={{ ...field, width: 200, padding: "6px 10px" }} />
      </div>
      {view === "teams" ? (
        <div style={{ display: "grid", gap: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#5b6b84" }}>A short paragraph on how the class is shaping up, at the top of the team&apos;s page. Schools with commitments are listed; type any other school in the search box.</div>
          {[...new Set([...(school ? [school] : schools), ...(t ? Object.keys(teamNames(data.board)).filter((s) => s.toLowerCase().includes(t)).slice(0, 8) : [])])].filter((s) => !t || s.toLowerCase().includes(t)).map((s) => (
            <div key={s} style={{ background: "#fff", border: "1px solid #e2e7ef", borderRadius: 12, padding: "12px 14px" }}>
              <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8 }}>
                <b style={{ fontSize: 16 }}>{s}</b><span style={{ fontSize: 12, fontWeight: 700, color: "#5b6b84" }}>{rows.filter((r) => r.to === s).length} in</span>
                <a href={`/portal/${portalTeamSlug(s)}`} target="_blank" rel="noopener noreferrer" style={{ marginLeft: "auto", fontSize: 12, fontWeight: 800, color: BLUE }}>View page</a>
              </div>
              <Writer rows={3} value={commits.teams?.[portalTeamSlug(s)]?.note || ""} placeholder={`How ${s}'s portal class is shaping up…`} onSave={(n) => saveTeam(s, n)} />
            </div>
          ))}
        </div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {!list.length && <div style={{ padding: 28, textAlign: "center", fontWeight: 700, color: "#8a97ab", background: "#fff", borderRadius: 12, border: "1px dashed #cfd8e6" }}>{rows.length ? (view === "needs" ? "Every commitment here has a write-up." : "No commitments match.") : "No commitments yet. They show up here as players pick their schools."}</div>}
          {shown.map((r) => {
            const key = commitKey(r);
            const on = open === key;
            const h = has[r.wd];
            return (
              <div key={key} style={{ background: "#fff", border: `1px solid ${on ? BLUE : "#e2e7ef"}`, borderRadius: 12, padding: "10px 14px" }}>
                <button type="button" aria-expanded={on} onClick={() => setOpen(on ? "" : key)} style={{ display: "flex", width: "100%", alignItems: "center", gap: 10, flexWrap: "wrap", background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left", fontFamily: "inherit", color: INK }}>
                  <TransferStars stars={r.stars} size="sm" />
                  <b style={{ fontSize: 16 }}>{r.name}</b>
                  <span style={{ fontSize: 13, fontWeight: 700, color: "#5b6b84" }}>{r.pos} · {r.from} → <b style={{ color: INK }}>{r.to}</b></span>
                  <span style={{ marginLeft: "auto", display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {flag(!!noteOf(r), "Write-up ✓", "Needs write-up")}
                    {!r.wd ? flag(false, "", "Not on We-Draft") : h && flag(h.shot, "Action shot ✓", "No action shot")}
                    {r.wd && h && flag(h.video === "mv", "Video ✓", h.video ? "Video not on Mediavine" : "No video")}
                  </span>
                </button>
                {on && (
                  <div style={{ marginTop: 10 }}>
                    <Writer value={noteOf(r)} placeholder={`What ${r.to} is getting in ${r.name}, and where he fits…`} onSave={(n) => saveNote(r, n)} />
                    <a href={`/portal/${portalTeamSlug(r.to)}`} target="_blank" rel="noopener noreferrer" style={{ display: "inline-block", marginTop: 8, fontSize: 12, fontWeight: 800, color: BLUE }}>View {r.to}&apos;s page</a>
                  </div>
                )}
              </div>
            );
          })}
          {list.length > limit && <button type="button" onClick={() => setLimit((n) => n + PAGE)} style={{ ...btn(BLUE), justifySelf: "center" }}>Show {Math.min(PAGE, list.length - limit)} more</button>}
        </div>
      )}
    </div>
  );
}
// Every school on the portal board, for the team intros' search.
const teamNames = (board) => Object.fromEntries((board?.entries || []).filter((e) => e.from && !e.x).map((e) => [e.from, 1]));
