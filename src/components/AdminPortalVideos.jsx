// src/components/AdminPortalVideos.jsx
//
// Admin → Videos → Portal Videos (user, 2027-01-01): plan the 4-minute portal
// breakdowns. Highlight (★) anyone in the portal to put him on My List; every
// row shows how many plays the Film Manager has for him. Recommended ranks
// the whole portal (utils/portalVideos.js videoScore).
//
// Highlights: filmGames/_portalVideos (admin-only). Play counts: one count
// query a player, only for those in the film index (filmGames/_players).
import { useEffect, useMemo, useState } from "react";
import { collection, deleteField, doc, FieldPath, getCountFromServer, getDoc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";
import { db } from "../firebase";
import { fetchPortalBoard, fetchPortalLocks, fetchPortalManual } from "../utils/portalData";
import { activePortalSeason } from "../utils/eligibility";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { filmPeople } from "../utils/film/data";
import { FULL_FILM, filmKeysOf, pickKeyOf, portalRows, portalVideoOf, videoScore, videosByPlayer } from "../utils/portalVideos";
import TransferStars from "./TransferStars";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const GREEN = "#2e7d32";
const PAGE = 50;
const PICKS = () => doc(db, "filmGames", "_portalVideos");
const POSITIONS = ["QB", "RB", "WR", "TE", "OL", "EDGE", "DL", "LB", "DB", "K", "P"];
const SORTS = { score: "Best for a video", plays: "Most plays", stars: "Stars", views: "Page views", entered: "Newest in portal", name: "Name" };
const VIEWS = [["list", "My List"], ["rec", "Recommended"], ["all", "All Portal Players"]];

const btn = (color = BLUE, solid = false) => ({ padding: "6px 12px", fontWeight: 900, fontSize: 12, border: `2px solid ${color}`, borderRadius: 8, cursor: "pointer", background: solid ? color : "#fff", color: solid ? "#fff" : color, fontFamily: "inherit", whiteSpace: "nowrap" });
const sel = { border: "2px solid #ddd", borderRadius: 8, padding: 8, fontWeight: 800, fontSize: 12, fontFamily: "inherit" };
const day = (ms) => (ms ? new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");

async function countPlays(keys) {
  const out = {};
  for (let i = 0; i < keys.length; i += 20) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.all(keys.slice(i, i + 20).map(async (k) => {
      out[k] = (await getCountFromServer(query(collection(db, "filmPlays"), where("playerIds", "array-contains", k)))).data().count;
    }));
  }
  return out;
}

export default function AdminPortalVideos({ players = [], videos = [], ready = true, onOpenFilm, onBreakdown }) {
  const [base, setBase] = useState(null); // { board, manual, locks, conf }
  const [picks, setPicks] = useState(null);
  const [counts, setCounts] = useState(null); // film key → plays
  const [views, setViews] = useState({}); // slug → 30-day views
  const [err, setErr] = useState("");
  const [view, setView] = useState("list");
  const [q, setQ] = useState("");
  const [pos, setPos] = useState("");
  const [status, setStatus] = useState("");
  const [film, setFilm] = useState("");
  const [sort, setSort] = useState("score");
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    let on = true;
    Promise.all([fetchPortalBoard(), fetchPortalManual({ fresh: true }), fetchPortalLocks(), getSiteSnapshot("_cfbTeams").catch(() => null)])
      .then(([board, manual, locks, t]) => { if (on) setBase({ board, manual, locks, conf: Object.fromEntries(Object.values(t?.teams || {}).map((x) => [x.School, x.Conference])) }); })
      .catch((e) => on && setErr(`Couldn't load the portal: ${e.message}`));
    getDoc(PICKS()).then((d) => on && setPicks(d.data()?.picks || {})).catch((e) => on && setErr(`Couldn't load your list: ${e.message}`));
    return () => { on = false; };
  }, []);

  const rows = useMemo(() => (base && ready ? portalRows({ players, ...base, season: activePortalSeason() }) : null), [base, players, ready]);

  useEffect(() => {
    if (!rows || !picks) return undefined;
    let on = true;
    const want = new Set([...rows, ...Object.values(picks)].flatMap(filmKeysOf));
    filmPeople().then((people) => countPlays(people.map((p) => p.key).filter((k) => want.has(k))))
      .then((c) => on && setCounts(c)).catch((e) => on && setErr(`Couldn't count the plays: ${e.message}`));
    const slugs = [...new Set(rows.map((r) => r.slug).filter(Boolean))];
    const parts = [];
    for (let i = 0; i < slugs.length; i += 30) parts.push(slugs.slice(i, i + 30));
    Promise.all(parts.map((p) => getDocs(query(collection(db, "analytics"), where("slug", "in", p)))))
      .then((s) => on && setViews(Object.fromEntries(s.flatMap((x) => x.docs).map((d) => [d.data().slug, d.data().pageViews?.last30Days || 0]))))
      .catch((e) => console.error("Portal videos: page views", e));
    return () => { on = false; };
  }, [rows, !!picks]); // eslint-disable-line react-hooks/exhaustive-deps

  const vids = useMemo(() => videosByPlayer(videos), [videos]);
  const full = useMemo(() => {
    if (!rows || !picks) return [];
    const dress = (r) => {
      const list = vids.get(r.wd) || [];
      const made = portalVideoOf(r, list);
      const plays = filmKeysOf(r).reduce((n, k) => n + (counts?.[k] || 0), 0);
      const v = views[r.slug] || 0;
      return { ...r, plays, views: v, made, last: made || list[0] || null, pick: pickKeyOf(picks, r), ...videoScore(r, { plays, views: v, conf: base.conf, done: !!made }) };
    };
    const out = rows.map(dress);
    // A highlighted player who has left the portal stays on the list, marked.
    const used = new Set(out.map((r) => r.pick).filter(Boolean));
    Object.entries(picks).forEach(([k, p]) => { if (!used.has(k)) out.push({ ...dress({ to: "", cls: "", stars: null, slug: "", ...p, key: k }), pick: k, gone: true }); });
    return out;
  }, [rows, picks, counts, views, vids, base]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const cmp = {
      score: (a, b) => b.score - a.score, plays: (a, b) => b.plays - a.plays, stars: (a, b) => (b.stars || 0) - (a.stars || 0),
      views: (a, b) => b.views - a.views, entered: (a, b) => b.entered - a.entered, name: () => 0,
    }[view === "rec" ? "score" : sort];
    return full.filter((r) => {
      if (view === "list" ? !r.pick : r.gone) return false;
      if (view === "rec" && r.made) return false;
      if (pos && r.pos !== pos) return false;
      if (status && r.committed !== (status === "c")) return false;
      if (film === "yes" ? !r.plays : film === "full" ? r.plays < FULL_FILM : film === "no" && r.plays) return false;
      return !needle || `${r.n} ${r.from} ${r.to}`.toLowerCase().includes(needle);
    }).sort((a, b) => cmp(a, b) || b.score - a.score || a.n.localeCompare(b.n));
  }, [full, view, q, pos, status, film, sort]);
  useEffect(() => { setShown(PAGE); }, [view, q, pos, status, film, sort]);
  const visible = list.slice(0, view === "rec" ? Math.min(shown, 10) : shown);

  const toggle = async (r) => {
    const before = picks;
    setErr("");
    try {
      if (r.pick) {
        setPicks((p) => { const n = { ...p }; delete n[r.pick]; return n; });
        await updateDoc(PICKS(), new FieldPath("picks", r.pick), deleteField());
      } else {
        const pick = { wd: r.wd, pid: r.pid, n: r.n, pos: r.pos, from: r.from, entered: r.entered || 0, at: Date.now() };
        setPicks((p) => ({ ...p, [r.key]: pick }));
        await setDoc(PICKS(), { picks: { [r.key]: pick } }, { merge: true });
      }
    } catch (e) { setPicks(before); setErr(`Couldn't save: ${e.message}`); }
  };
  const openFilm = (r) => {
    const key = filmKeysOf(r).find((k) => counts?.[k]) || filmKeysOf(r)[0];
    onOpenFilm?.({ key, name: r.n, pos: r.pos, team: r.from, wd: key.startsWith("wd_") ? r.wd : null, cfbd: key.startsWith("cfbd_") ? r.pid : r.pid || null });
  };

  const loading = !rows || !picks || !counts;
  const nPicks = Object.keys(picks || {}).length;
  const filmColor = (n) => (n >= FULL_FILM ? GREEN : n >= 10 ? "#b45309" : n ? "#c0392b" : "#9aa5b4");

  return (
    <div style={{ fontFamily: "'Arial Black', Arial, sans-serif" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        {VIEWS.map(([k, label]) => <button key={k} type="button" onClick={() => setView(k)} style={{ ...btn(BLUE, view === k), padding: "9px 16px", fontSize: 13 }}>{label}{k === "list" ? ` · ${nPicks}` : ""}</button>)}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or school…" aria-label="Search name or school" style={{ ...sel, flex: "1 1 200px", minWidth: 0 }} />
        <select value={pos} onChange={(e) => setPos(e.target.value)} aria-label="Position" style={sel}><option value="">All positions</option>{POSITIONS.map((p) => <option key={p}>{p}</option>)}</select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" style={sel}><option value="">Committed or not</option><option value="u">Uncommitted</option><option value="c">Committed</option></select>
        <select value={film} onChange={(e) => setFilm(e.target.value)} aria-label="Film" style={sel}><option value="">Any film</option><option value="full">{FULL_FILM}+ plays</option><option value="yes">Has plays</option><option value="no">No plays</option></select>
        {view !== "rec" && <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort" style={sel}>{Object.entries(SORTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
      </div>
      {err && <div role="alert" style={{ marginBottom: 12, color: "#c0392b", fontWeight: 800, fontSize: 13 }}>{err}</div>}
      <div style={{ border: `2px solid ${BLUE}`, borderRadius: 10, overflow: "hidden", background: "#fff" }}>
        <div style={{ background: BLUE, color: GOLD, padding: "10px 16px", fontWeight: 900, fontSize: 13, textTransform: "uppercase", letterSpacing: "0.06em" }}>
          {loading ? "Portal videos" : view === "rec" ? "Top 10 to make a video on" : `${list.length.toLocaleString()} player${list.length === 1 ? "" : "s"}`}
        </div>
        {loading ? <div style={{ padding: 24, color: "#7a8594", fontWeight: 700, fontSize: 13 }}>{err ? "Not loaded." : "Loading the portal and your saved plays…"}</div>
          : !visible.length ? <div style={{ padding: 24, color: "#7a8594", fontWeight: 700, fontSize: 13 }}>{view === "list" && !nPicks ? "Nobody highlighted yet. Star a player in Recommended or All Portal Players." : "Nobody matches these filters."}</div>
            : visible.map((r, i) => (
              <div key={r.key} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 14px", padding: "11px 14px", borderTop: i ? "1px solid #e6ebf2" : "none", background: r.pick && view !== "list" ? "#fff8ea" : "#fff" }}>
                <button type="button" onClick={() => toggle(r)} aria-pressed={!!r.pick} aria-label={`${r.pick ? "Remove" : "Add"} ${r.n} ${r.pick ? "from" : "to"} My List`} title={r.pick ? "On My List — click to remove" : "Add to My List"}
                  style={{ width: 36, height: 36, flexShrink: 0, border: `2px solid ${r.pick ? GOLD : "#cfd7e2"}`, borderRadius: 8, background: r.pick ? GOLD : "#fff", color: r.pick ? "#fff" : "#9aa5b4", fontSize: 18, lineHeight: 1, cursor: "pointer" }}>{r.pick ? "★" : "☆"}</button>
                {view === "rec" && <div style={{ width: 24, textAlign: "center", fontWeight: 900, fontSize: 18, color: BLUE }}>{i + 1}</div>}
                <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                    {r.slug ? <a href={`/player/${r.slug}`} target="_blank" rel="noreferrer" style={{ color: BLUE, fontWeight: 900, fontSize: 15, textDecoration: "none" }}>{r.n}</a> : <span style={{ fontWeight: 900, fontSize: 15 }}>{r.n}</span>}
                    <span style={{ fontWeight: 900, fontSize: 12, color: "#5b6b84" }}>{r.pos}</span>
                    <TransferStars stars={r.stars} size="sm" />
                    {r.gone && <span style={{ fontSize: 11, fontWeight: 900, color: "#c0392b" }}>NO LONGER IN THE PORTAL</span>}
                  </div>
                  <div style={{ fontFamily: "Arial, sans-serif", fontWeight: 700, fontSize: 12.5, color: "#3d4a5c", marginTop: 3 }}>
                    {r.from}{r.committed ? <> → <b style={{ color: GREEN }}>{r.to}</b></> : r.gone ? "" : " · uncommitted"}{r.cls ? ` · ${r.cls} class` : ""}{r.views ? ` · ${r.views} views in 30 days` : ""}
                  </div>
                  {view === "rec" && <div style={{ fontFamily: "Arial, sans-serif", fontSize: 12.5, color: "#5b6b84", marginTop: 2 }}>{r.why.filter((w) => !/page views|committed to/.test(w)).join(" · ")}</div>}
                  {r.last && <div style={{ fontFamily: "Arial, sans-serif", fontSize: 12, color: "#5b6b84", marginTop: 2 }}>
                    <b style={{ color: r.made ? GREEN : "#5b6b84" }}>{r.made ? "✓ Portal video made:" : "Last video:"}</b> {r.last.url ? <a href={r.last.url} target="_blank" rel="noreferrer" style={{ color: "inherit" }}>{r.last.title}</a> : r.last.title}{r.last.ms ? ` (${day(r.last.ms)}${r.last.short ? ", Short" : ""})` : ""}
                  </div>}
                </div>
                <div style={{ width: 74, textAlign: "center", color: filmColor(r.plays) }}>
                  <div style={{ fontWeight: 900, fontSize: 22, lineHeight: 1 }}>{r.plays}</div>
                  <div style={{ fontWeight: 900, fontSize: 10, letterSpacing: "0.05em", marginTop: 3 }}>{r.plays === 1 ? "PLAY" : "PLAYS"} SAVED</div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" onClick={() => openFilm(r)} disabled={!filmKeysOf(r).length} style={{ ...btn(), opacity: filmKeysOf(r).length ? 1 : 0.4 }}>Film</button>
                  <button type="button" onClick={() => onBreakdown?.(r.wd)} disabled={!r.wd} title={r.wd ? "Open him in Portal Breakdowns" : "Add him to We-Draft first"} style={{ ...btn(GOLD), color: "#8a5a00", opacity: r.wd ? 1 : 0.4 }}>Breakdown</button>
                </div>
              </div>
            ))}
      </div>
      {!loading && view !== "rec" && list.length > shown && <button type="button" onClick={() => setShown((n) => n + PAGE)} style={{ ...btn(), width: "100%", padding: 11, marginTop: 10 }}>Show {Math.min(PAGE, list.length - shown)} more</button>}
    </div>
  );
}
