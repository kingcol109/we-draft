// src/components/studio/IceStudio.jsx
//
// EDIT for Ice Cold Cut-Ups (user, 2026-11-29): the cut-up put together on
// the site. Straight film — no voiceover, so nothing to hang sections on:
// the video IS his plays, back to back, in the Ice Cold outline's window.
// No play editor (the Film Manager's trims are used as they are). Never
// washed: always the whole frame (user, 2026-11-29).
//
//   1. His plays: every Film Manager play tagged to him (his trim), shown the
//      way the other videos show plays (opponent logo, year, level, traits).
//      The newest season in (2026), older ones a click to add. Order: by trait
//      — written down here, one group a line, traits that go together on one
//      line ("Vision + Patience") — then by level (utils/studio/iceOrder.js).
//      ↑↓ nudges inside a group. Each group is a YouTube chapter.
//   2. Music (optional): a bed under the film, cut at the end with a fade.
//   3. Export: the finished 1080p MP4 (utils/studio/exportMp4.js).
//
// Kept in this browser per player: the written order, the nudges, what's out, the seasons.
// No flash between plays: two film elements — the next play is loaded and
// parked on its first frame before the cut — and the window keeps its last
// frame rather than blanking while one seeks.
import { useEffect, useMemo, useRef, useState } from "react";
import { filmAt } from "../../utils/studio/timeline";
import { drawCover, exportMp4 } from "../../utils/studio/exportMp4";
import { getExportFps } from "../../utils/studio/exportFps";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../../firebase";
import { getSiteSnapshot } from "../../utils/siteSnapshots";
import { scoutingReport } from "../../utils/instagram/spotlight";
import { stopSpan } from "../../utils/careerStops";
import { loadDataImage } from "../SocialMakerKit";
import { cardAt, drawChip, drawSection, drawSpot, isLineman, reportPanel } from "./iceOverlay";
import { gamesByIds, playsForPlayer } from "../../utils/film/data";
import { clipFile, gameFile, pickRoot, rootAccess, savedRoot } from "../../utils/film/library";
import { cfbdTeam, filmName } from "../../utils/film/schedule";
import { chaptersText, defaultOrder, groupKey, groupPlays, HIDDEN, OTHER, orderLines, parseOrder, timedSections, writeLines } from "../../utils/studio/iceOrder";
import { PlayTag } from "./BreakdownStudio";
import { ICE_W, ICE_H, ICE_WINDOW, ICE_NAVY } from "../../utils/youtube/icecold";

const W = ICE_W;
const H = ICE_H;
const VID = { x: ICE_WINDOW[0], y: ICE_WINDOW[1], w: ICE_WINDOW[2], h: ICE_WINDOW[3] };
const UI_BLUE = "#0055a5";
const ICE = "#88c2f3";
const FADE = 2.5; // the music's fade at the end, seconds
const GROUP_COLORS = ["#0055a5", "#6d28d9", "#15803d", "#a52a1e", "#b7791f", "#0e7490", "#be185d"];
const clock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;
const btn = (primary) => ({ border: `1px solid ${primary ? UI_BLUE : "#cfd7e3"}`, background: primary ? UI_BLUE : "#fff", color: primary ? "#fff" : "#1d2433", borderRadius: 8, padding: "6px 12px", fontWeight: 800, fontSize: 13, cursor: "pointer" });
const mini = { ...btn(false), padding: "2px 7px", fontSize: 11 };
const head = { fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#5b6b84" };
const box = { display: "grid", gap: 8, padding: 12, border: "1px solid #e3e8ef", borderRadius: 10, background: "#fff" };
const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };

// A group's name, edited in place: saved on Enter / leaving the box (Esc undoes).
function NameInput({ value, placeholder, onSave, title, style }) {
  const [v, setV] = useState(value || "");
  useEffect(() => setV(value || ""), [value]);
  return (
    <input value={v} placeholder={placeholder} title={title} size={Math.max(6, Math.min(24, (v || placeholder || "").length + 1))}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => { if (v.trim() !== (value || "")) onSave(v); }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setV(value || ""); }}
      onClick={(e) => e.stopPropagation()}
      style={{ border: "1px solid transparent", borderBottom: "1px dashed #9aa6b8", background: "transparent", borderRadius: 4, padding: "1px 4px", fontSize: 12, fontWeight: 900, color: "#1d2433", fontFamily: "inherit", minWidth: 0, ...style }} />
  );
}

// The left panel's cards and how long each is up before it turns.
const CARD_SECS = { stats: 35, career: 35, report: 35 };
const CARD_NAMES = { stats: "Stats", career: "Career path", report: "Scouting report" };

/** props: player (a players doc, with id), outlineSvg (the Ice Cold outline, window transparent),
 *  makeOutline(panel) → Promise<svg> (the outline with a panel card in the stats table's place),
 *  hasStats (his stats table has rows), fileBase, onClose, onChapters(text) (into the video's description) */
export default function IceStudio({ player, outlineSvg, makeOutline, hasStats, fileBase, onClose, onChapters }) {
  const key = `wd_${player.id}`;
  const storeKey = `wd.icestudio.${player.id}`;
  const stored = useMemo(() => load(storeKey) || {}, [storeKey]);
  const [raw, setRaw] = useState(null);
  const [games, setGames] = useState({});
  const [root, setRoot] = useState(null);
  const [access, setAccess] = useState("");
  const [files, setFiles] = useState({});
  const [rule, setRule] = useState(stored.rule ?? null); // the written order (null = the default from his traits)
  const [manual, setManual] = useState(stored.manual || {}); // { groupKey: [ids] } — nudges inside a group
  const [assign, setAssign] = useState(stored.assign || {}); // { playId: groupKey | "other" | "hidden" } — moved by hand
  const [showHidden, setShowHidden] = useState(false);
  const [asText, setAsText] = useState(false); // the groups as the written text box
  const dragRef = useRef(null); // what's being dragged: { kind: "play", id } | { kind: "trait", from, name } | { kind: "line", i }
  const [dropAt, setDropAt] = useState(""); // the drop target under the pointer (highlighted)
  const [brands, setBrands] = useState({}); // School → { Logo1, LogoDark }
  const [off, setOff] = useState(stored.off || []); // play ids left out
  const [seasons, setSeasons] = useState(stored.seasons || null); // null = the latest
  const [music, setMusic] = useState(null); // { file, url, duration }
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [prog, setProg] = useState(null);
  const [msg, setMsg] = useState("");
  const canvasRef = useRef(null);
  const filmRef = useRef(null);
  const filmRef2 = useRef(null);
  const musicRef = useRef(null);
  const cancelRef = useRef(false);
  const clockRef = useRef({ t: 0, at: 0 }); // the preview's clock (no face cam to follow)
  // The graphics (user, 2026-11-29): the panel's cards, the game chip, the section label.
  const lineman = isLineman(player.Position);
  const [cardOn, setCardOn] = useState({ stats: true, career: true, report: true, ...(stored.cardOn || {}) });
  const [showChip, setShowChip] = useState(stored.showChip !== false);
  const [showSection, setShowSection] = useState(stored.showSection !== false);
  const [info, setInfo] = useState(null); // { report }

  // ── His plays ──
  useEffect(() => {
    let c = false;
    playsForPlayer(key).then(async (ps) => {
      const gs = await gamesByIds([...new Set(ps.map((p) => p.gameId))]).catch(() => []);
      if (c) return;
      setGames(Object.fromEntries(gs.map((g) => [g.id, g])));
      setRaw(ps);
    }).catch((e) => { if (!c) { setRaw([]); setMsg(`Couldn't load his plays: ${e.message}`); } });
    savedRoot().then(async (h) => { if (h && !c) { setRoot(h); setAccess(await rootAccess(h)); } });
    getDocs(collection(db, "schools")).then((snap) => { if (!c) setBrands(Object.fromEntries(snap.docs.map((d) => d.data()).filter((x) => x.School).map((x) => [x.School, { Logo1: x.Logo1 || "", LogoDark: x.LogoDark || "" }]))); }).catch(() => {});
    return () => { c = true; };
  }, [key]);
  const plays = useMemo(() => (raw || []).map((p) => {
    const tg = p.players?.[key] || {};
    const g = games[p.gameId];
    return {
      id: p.id, gameId: p.gameId, path: files[p.gameId] === null && p.clip?.path ? `clip:${p.clip.path}` : p.gameId,
      name: g ? filmName(g) : p.gameId, date: String(g?.date || g?.season || ""), season: String(g?.season || String(g?.date || "").slice(0, 4) || "?"),
      in: tg.trim?.in ?? p.in, out: tg.trim?.out ?? p.out, label: tg.label || "", traits: tg.traits || [], spot: tg.spot || null, raw: p,
      // The other team: the side of the film that isn't his (as the breakdown studio does it).
      ...(() => {
        const mine = String(cfbdTeam(tg.team || player.School || "")).toLowerCase();
        const o = g?.offense || "";
        const d = g?.defense || "";
        const lc = (x) => String(cfbdTeam(x)).toLowerCase();
        const opp = cfbdTeam(lc(o) === mine ? d : lc(d) === mine ? o : (g?.home && lc(g.home) === mine ? g.away : g?.away && lc(g.away) === mine ? g.home : d || o));
        const b = brands[opp] || {};
        return { opp, oppLogo: b.Logo1 || "", oppLogoDark: b.LogoDark || "", year: g?.season || String(g?.date || "").slice(0, 4) };
      })(),
    };
  }).filter((p) => p.out - p.in > 0.05).sort((a, b) => a.date.localeCompare(b.date) || String(a.gameId).localeCompare(String(b.gameId)) || a.in - b.in)
    // Its number in its game (game order): NMSU 1, 2, 3 … so plays from one game don't all look the same.
    .map((p, i, all) => ({ ...p, gameNo: all.slice(0, i + 1).filter((x) => x.gameId === p.gameId).length })), [raw, games, key, files, brands, player.School]);
  const allSeasons = useMemo(() => [...new Set(plays.map((p) => p.season))].sort().reverse(), [plays]);
  const shownSeasons = seasons || allSeasons.slice(0, 1);
  // The video's plays: the seasons picked, grouped by the written order, then by level.
  const inSeason = useMemo(() => plays.filter((p) => shownSeasons.includes(p.season)), [plays, shownSeasons.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const autoRule = useMemo(() => defaultOrder(inSeason), [inSeason]);
  const ruleText = rule ?? autoRule;
  const parsed = useMemo(() => parseOrder(ruleText), [ruleText]);
  const groups = useMemo(() => groupPlays(inSeason, parsed, manual, assign), [inSeason, parsed, manual, assign]);
  // The video's plays (the Not shown group isn't in it).
  const list = useMemo(() => groups.filter((g) => !g.hidden).flatMap((g) => g.plays), [groups]);
  useEffect(() => { save(storeKey, { rule, manual, assign, off, seasons, cardOn, showChip, showSection }); }, [rule, manual, assign, off, seasons, cardOn, showChip, showSection]); // eslint-disable-line react-hooks/exhaustive-deps
  // Where a play can go: each written group, Other, Not shown.
  const targets = useMemo(() => [...parsed.map((g) => ({ key: groupKey(g), label: g.label })), { key: "other", label: `${OTHER} (end)` }, { key: "hidden", label: HIDDEN }], [parsed]);
  const moveTo = (id, gk) => setAssign((a) => ({ ...a, [id]: gk }));
  // Dropped on a play: into that play's group, just before it.
  const dropPlay = (g, beforeId) => {
    const d = dragRef.current;
    dragRef.current = null;
    setDropAt("");
    if (d?.kind !== "play" || d.id === beforeId) return;
    moveTo(d.id, g.key);
    const ids = g.plays.map((x) => x.id).filter((x) => x !== d.id);
    const at = beforeId ? ids.indexOf(beforeId) : ids.length;
    ids.splice(at < 0 ? ids.length : at, 0, d.id);
    setManual((m) => ({ ...m, [g.key]: ids }));
  };

  // ── The groups, by hand: combine labels (drag one onto another group), split one out (×) ──
  const lines = useMemo(() => orderLines(ruleText), [ruleText]);
  const setLines = (next) => setRule(writeLines(next));
  // How many of his plays (Great/Good/Okay) each trait is on.
  const traitCount = useMemo(() => {
    const c = {};
    inSeason.filter((p) => ["Great", "Good", "Okay"].includes(p.label)).forEach((p) => (p.traits || []).forEach((tr) => { const k = String(tr).trim().toLowerCase(); c[k] = (c[k] || 0) + 1; }));
    return c;
  }, [inSeason]);
  const loose = useMemo(() => {
    const used = new Set(lines.flatMap((l) => l.traits.map((x) => x.toLowerCase())));
    const all = new Map();
    inSeason.forEach((p) => (p.traits || []).forEach((tr) => { const k = String(tr).trim().toLowerCase(); if (k && !used.has(k) && !all.has(k)) all.set(k, String(tr).trim()); }));
    return [...all.values()].sort((a, b) => (traitCount[b.toLowerCase()] || 0) - (traitCount[a.toLowerCase()] || 0) || a.localeCompare(b));
  }, [lines, inSeason, traitCount]);
  const dropOnLine = (j) => {
    const d = dragRef.current;
    dragRef.current = null;
    setDropAt("");
    if (!d) return;
    const next = lines.map((l) => ({ ...l, traits: [...l.traits] }));
    if (d.kind === "trait") {
      if (d.from === j) return;
      if (d.from >= 0) next[d.from].traits = next[d.from].traits.filter((x) => x !== d.name);
      if (j === -1) next.push({ time: "", traits: [d.name] });
      else if (!next[j].traits.some((x) => x.toLowerCase() === d.name.toLowerCase())) next[j].traits.push(d.name);
    } else if (d.kind === "line") {
      if (d.i === j || j < 0) return;
      next[j].traits = [...next[j].traits, ...next[d.i].traits.filter((x) => !next[j].traits.includes(x))];
      if (!next[j].name && next[d.i].name) next[j].name = next[d.i].name;
      next[d.i].traits = [];
      next[d.i].name = "";
    } else return;
    setLines(next);
  };
  const shiftLine = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= lines.length) return;
    const next = [...lines];
    [next[i], next[j]] = [next[j], next[i]];
    setLines(next);
  };
  // A group's own name (user, 2026-12-01). When its key changes (a bucket is
  // keyed by its name), the plays moved into it and its order go along.
  const renameLine = (i, name) => {
    const next = lines.map((l, j) => (j === i ? { ...l, name: name.trim() } : l));
    if (!next[i] || (!next[i].traits.length && !next[i].name)) return; // a bucket keeps a name
    const before = parsed[i];
    const after = parseOrder(writeLines([next[i]]))[0];
    const ok = before && groupKey(before);
    const nk = after && groupKey(after);
    if (ok && nk && ok !== nk) {
      setAssign((a) => Object.fromEntries(Object.entries(a).map(([id, k]) => [id, k === ok ? nk : k])));
      setManual((m) => { if (!m[ok]) return m; const { [ok]: v, ...rest } = m; return { ...rest, [nk]: v }; });
    }
    setLines(next);
  };
  // A new empty bucket to drop plays into.
  const newBucket = () => {
    const taken = new Set(lines.map((l) => l.name.toLowerCase()));
    let n = 1;
    while (taken.has(`group ${n}`)) n += 1;
    setLines([...lines, { time: "", name: `Group ${n}`, traits: [] }]);
  };
  const removeLine = (i) => setLines(lines.filter((_, j) => j !== i));
  // The play that's on stays in view in the list.
  const rowRefs = useRef({});
  // ↑↓ inside a group.
  const move = (g, i, d) => {
    const ids = g.plays.map((p) => p.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setManual((m) => ({ ...m, [g.key]: ids }));
  };
  const toggleOff = (id) => setOff((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  const toggleSeason = (s) => setSeasons((x) => { const cur = x || allSeasons.slice(0, 1); const next = cur.includes(s) ? cur.filter((y) => y !== s) : [...cur, s]; return next.length ? next : cur; });

  // ── The game files, from the Film Manager's library folder ──
  const gameIds = useMemo(() => [...new Set(plays.map((p) => p.gameId))].join("|"), [plays]);
  useEffect(() => {
    if (access !== "granted" || !root || !gameIds) return undefined;
    let c = false;
    (async () => {
      const out = {};
      for (const gid of gameIds.split("|")) {
        const g = games[gid];
        out[gid] = g ? await gameFile(root, g).catch(() => null) : null; // eslint-disable-line no-await-in-loop
        // No full game: its plays' clips (File.offset = the game time of the clip's 0).
        if (!out[gid]) {
          for (const p of (raw || []).filter((x) => x.gameId === gid && x.clip?.path)) {
            const k = `clip:${p.clip.path}`;
            if (!(k in out)) out[k] = await clipFile(root, p.clip).catch(() => null); // eslint-disable-line no-await-in-loop
          }
        }
      }
      if (!c) setFiles(out);
    })();
    return () => { c = true; };
  }, [access, root, gameIds, games]); // eslint-disable-line react-hooks/exhaustive-deps
  const allowFolder = async () => {
    try {
      if (root) { setAccess(await rootAccess(root, true)); return; }
      const h = await pickRoot();
      setRoot(h);
      setAccess(await rootAccess(h, true));
    } catch (e) { if (e.name !== "AbortError") setMsg(e.message); }
  };
  const urls = useMemo(() => Object.fromEntries(Object.entries(files).filter(([, f]) => f).map(([p, f]) => [p, URL.createObjectURL(f)])), [files]);
  useEffect(() => () => Object.values(urls).forEach((u) => URL.revokeObjectURL(u)), [urls]);
  const offs = useMemo(() => Object.fromEntries(Object.entries(files).filter(([, f]) => f).map(([p, f]) => [p, f.offset || 0])), [files]);

  // ── The video: the plays in, back to back ──
  const { layout, chapters: groupCh } = useMemo(() => {
    let at = 0;
    const out = [];
    const ch = [];
    groups.forEach((g) => {
      if (g.hidden) return;
      const inG = g.plays.filter((p) => !off.includes(p.id));
      if (!inG.length) return;
      ch.push({ label: g.label, start: at });
      inG.forEach((p) => {
        const len = p.out - p.in;
        out.push({ seg: g.key, index: out.length, pass: 0, start: at, end: at + len, in: p.in, out: p.out, play: p.id, spot: p.spot, src: { path: p.path } });
        at += len;
      });
    });
    return { layout: out, chapters: ch };
  }, [groups, off]);
  const duration = layout.length ? layout[layout.length - 1].end : 0;
  // The sections: the timed lines as written ("1:39 Test") when there are any, else the trait groups.
  const timed = useMemo(() => timedSections(parsed, duration || Infinity), [parsed, duration]);
  const chapters = timed.length ? timed : groupCh;
  const chapterText = useMemo(() => chaptersText(chapters), [chapters]);
  useEffect(() => { if (onChapters) onChapters(chapters.length > 1 ? chapterText : ""); }, [chapterText, chapters.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const missing = [...new Set(layout.map((x) => x.src.path))].filter((pth) => !files[pth]);

  // ── The outline, as an image ──
  const [outline, setOutline] = useState(null);
  useEffect(() => {
    let c = false;
    const u = URL.createObjectURL(new Blob([outlineSvg], { type: "image/svg+xml" }));
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement("canvas");
      cv.width = W;
      cv.height = H;
      cv.getContext("2d").drawImage(img, 0, 0, W, H);
      if (!c) setOutline(cv);
      URL.revokeObjectURL(u);
    };
    img.onerror = () => { if (!c) setMsg("The outline wouldn't draw."); URL.revokeObjectURL(u); };
    img.src = u;
    return () => { c = true; };
  }, [outlineSvg]);

  // ── The left panel: what the cards say ──
  useEffect(() => {
    let c = false;
    Promise.all([
      getDocs(collection(db, "players", player.id, "evaluations")).then((x) => x.docs.map((d) => d.data())).catch(() => []),
      getSiteSnapshot(`class_${player.Eligible}_${player.Position}`).catch(() => null),
    ]).then(([evaluations, classSnap]) => {
      if (!c) setInfo({ report: scoutingReport({ player, evaluations, classSnap }) });
    });
    return () => { c = true; };
  }, [player.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // The career path (oldest first), for offensive linemen.
  const career = useMemo(() => {
    const stops = player.CareerStops?.length ? player.CareerStops : player.School ? [{ School: player.School }] : [];
    return stops.map((st, i) => ({
      logo: brands[st.School]?.Logo1 || brands[st.School]?.LogoDark || "",
      name: `${st.School}${st.Level ? ` (${st.Level})` : ""}`,
      span: st.From ? stopSpan(st, { current: i === stops.length - 1 && st.School === player.School && !player.Declared }) : "",
    }));
  }, [player, brands]);
  const panels = useMemo(() => ({
    stats: !lineman && hasStats ? "table" : null,
    career: lineman && career.length ? { kind: "career", title: "Career Path", rows: career } : null,
    report: info ? reportPanel(info.report, player) : null,
  }), [lineman, hasStats, career, info, player]);
  // The cards that turn, in order.
  const cards = useMemo(() => ["stats", "career", "report"].filter((k) => panels[k] && cardOn[k]).map((k) => ({ key: k, secs: CARD_SECS[k] })), [panels, cardOn]);
  // Each card drawn once (the outline with it), as a canvas.
  const [cardCanvas, setCardCanvas] = useState({});
  const panelKey = JSON.stringify(panels);
  useEffect(() => {
    if (!makeOutline) return undefined;
    let c = false;
    const timer = setTimeout(async () => {
      const out = {};
      for (const k of Object.keys(panels)) {
        const pnl = panels[k];
        if (!pnl) continue; // eslint-disable-line no-continue
        if (pnl === "table") { out[k] = "table"; continue; } // eslint-disable-line no-continue
        const svg = await makeOutline(pnl); // eslint-disable-line no-await-in-loop
        out[k] = await new Promise((res) => { // eslint-disable-line no-await-in-loop
          const u = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
          const im = new Image();
          im.onload = () => { const cv = document.createElement("canvas"); cv.width = W; cv.height = H; cv.getContext("2d").drawImage(im, 0, 0, W, H); URL.revokeObjectURL(u); res(cv); };
          im.onerror = () => { URL.revokeObjectURL(u); res(null); };
          im.src = u;
        });
      }
      if (!c) setCardCanvas(out);
    }, 400);
    return () => { c = true; clearTimeout(timer); };
  }, [panelKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // The outline at t: the card that's up (crossfading into the next).
  const mixC = useRef(null);
  const overlayFor = (s, L) => {
    const canvasOf = (k) => (!k ? L.outline : L.cardCanvas[k] === "table" ? L.outline : L.cardCanvas[k] || L.outline);
    const { a, b, mix } = cardAt(L.cards, s);
    const A = canvasOf(a);
    if (!b || !A) return A;
    const B = canvasOf(b);
    if (!B || B === A) return A;
    const m = mixC.current || (mixC.current = Object.assign(document.createElement("canvas"), { width: W, height: H }));
    const x = m.getContext("2d");
    x.clearRect(0, 0, W, H);
    x.globalAlpha = 1 - mix;
    x.drawImage(A, 0, 0);
    x.globalAlpha = mix;
    x.drawImage(B, 0, 0);
    x.globalAlpha = 1;
    return m;
  };
  // Logos for the game chip, as images (data URLs — the export can read them).
  const [logoImgs, setLogoImgs] = useState({});
  const logoUrls = useMemo(() => [...new Set(plays.map((p) => p.oppLogo).filter(Boolean))].join("|"), [plays]);
  useEffect(() => {
    let c = false;
    (async () => {
      const out = {};
      for (const u of logoUrls.split("|").filter(Boolean)) {
        const d = await loadDataImage(u).catch(() => null); // eslint-disable-line no-await-in-loop
        if (d?.href) out[u] = await new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = d.href; }); // eslint-disable-line no-await-in-loop
      }
      if (!c) setLogoImgs(out);
    })();
    return () => { c = true; };
  }, [logoUrls]);
  const byId = useMemo(() => Object.fromEntries(plays.map((p) => [p.id, p])), [plays]);
  // Over everything: the game chip as a play starts, the section's label.
  const drawTop = (ctx, s, L) => {
    const hit = filmAt(L.layout, s);
    if (L.showChip && hit) {
      const p = L.byId[hit.item.play];
      // The play before: a different game freezes the chip into this one.
      const before = hit.item.index > 0 ? L.byId[L.layout[hit.item.index - 1]?.play] : null;
      const logoOf = (x) => (x?.oppLogo ? L.logoImgs[x.oppLogo] : null);
      drawChip(ctx, VID, p, logoOf(p), s - hit.item.start, before, logoOf(before));
    }
    if (L.showSection && L.bands?.length) {
      let i = L.bands.findIndex((x) => s >= x.start && s < x.end);
      if (i < 0) i = L.bands.length - 1;
      const b = L.bands[i];
      // The label before it (a change animates: the old one out, this one in).
      const prev = i > 0 && L.bands[i - 1].label !== "Other" ? L.bands[i - 1].label : null;
      if (b && b.label !== "Other") drawSection(ctx, VID, b.label, s - b.start, prev);
    }
  };

  // ── Music ──
  const openMusic = (file) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement("audio");
    a.preload = "metadata";
    a.onloadedmetadata = () => { setMusic((old) => { if (old?.url) URL.revokeObjectURL(old.url); return { file, url, duration: a.duration || 0 }; }); };
    a.onerror = () => setMsg("That file won't play here — try an MP3, M4A or WAV.");
    a.src = url;
  };

  // ── Playback (the clock runs on its own; film + music follow it) ──
  const now = () => {
    const ck = clockRef.current;
    return ck.at ? ck.t + (performance.now() - ck.at) / 1000 : ck.t;
  };
  const seek = (s) => { clockRef.current = { t: Math.max(0, Math.min(duration, s)), at: playing ? performance.now() : 0 }; setT(clockRef.current.t); };
  const toggle = () => {
    if (!duration) return;
    if (playing) { clockRef.current = { t: now(), at: 0 }; setPlaying(false); return; }
    clockRef.current = { t: clockRef.current.t >= duration - 0.05 ? 0 : clockRef.current.t, at: performance.now() };
    setPlaying(true);
  };
  const live = useRef({});
  live.current = { layout, urls, offs, playing, duration, outline, music, cards, cardCanvas, byId, logoImgs, showChip, showSection, overlayFor, drawTop };
  useEffect(() => {
    let raf = 0;
    let lastUi = 0;
    const tick = () => {
      const L = live.current;
      const c = canvasRef.current;
      const vids = [filmRef.current, filmRef2.current].filter(Boolean);
      const mv = musicRef.current;
      let s = now();
      if (L.playing && s >= L.duration) { clockRef.current = { t: L.duration, at: 0 }; s = L.duration; setPlaying(false); }
      if (c) {
        const ctx = c.getContext("2d");
        const hit = filmAt(L.layout, s);
        // No play on: the plain ground. Otherwise the window keeps its last frame until the new one's ready.
        if (!hit) { ctx.fillStyle = ICE_NAVY; ctx.fillRect(0, 0, W, H); }
        if (vids.length === 2) {
          // A film element on an item: its file (parked when it isn't the one playing).
          const put = (v, item) => {
            const url = L.urls[item.src.path] || "";
            if (url && v.dataset.src !== url) { v.src = url; v.dataset.src = url; }
            v.dataset.play = item.play;
            return url;
          };
          const next = hit ? L.layout[hit.item.index + 1] : null;
          let cur = hit ? vids.find((v) => v.dataset.play === hit.item.play) : null;
          if (hit && !cur) cur = vids.find((v) => !next || v.dataset.play !== next.play) || vids[0];
          const spare = vids.find((v) => v !== cur);
          if (hit) {
            const url = put(cur, hit.item);
            const st = hit.srcTime - (L.offs[hit.item.src.path] || 0);
            if (url && cur.readyState >= 1) {
              if (Math.abs(cur.currentTime - st) > (L.playing ? 0.35 : 0.04) && !cur.seeking) cur.currentTime = st;
              if (L.playing && cur.paused) cur.play().catch(() => {});
            }
            if (!L.playing && !cur.paused) cur.pause();
            if (url && cur.readyState >= 2 && !cur.seeking) {
              drawCover(ctx, cur, VID);
              // His Film Manager circle, over this frame.
              drawSpot(ctx, VID, hit.item.spot, hit.item.in, cur.currentTime + (L.offs[hit.item.src.path] || 0));
            }
          }
          // The next play, loaded and waiting on its first frame.
          if (spare) {
            if (!spare.paused) spare.pause();
            if (next) {
              put(spare, next);
              const st = next.in - (L.offs[next.src.path] || 0);
              if (spare.readyState >= 1 && !spare.seeking && Math.abs(spare.currentTime - st) > 0.04) spare.currentTime = st;
            }
          }
        }
        if (mv && L.music) {
          const want = s < L.music.duration;
          if (want && Math.abs(mv.currentTime - s) > 0.3) mv.currentTime = s;
          mv.volume = Math.max(0, Math.min(1, (L.duration - s) / FADE));
          if (L.playing && want && mv.paused) mv.play().catch(() => {});
          if ((!L.playing || !want) && !mv.paused) mv.pause();
        }
        const ov = L.overlayFor(s, L);
        if (ov) ctx.drawImage(ov, 0, 0);
        L.drawTop(ctx, s, L);
        const tn = performance.now();
        if (tn - lastUi > 120) { lastUi = tn; setT(s); }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e) => {
      if (["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)) return;
      if (e.key === " ") { e.preventDefault(); toggle(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ── Export ──
  const doExport = async () => {
    if (!duration || !outline) return;
    if (missing.length) { setMsg(`${missing.length} of his games aren't in the library folder on this computer — leave those plays out or add the film.`); return; }
    if (!window.showSaveFilePicker) { setMsg("Export needs Chrome or Edge."); return; }
    let handle;
    try { handle = await window.showSaveFilePicker({ suggestedName: `${fileBase || "ice-cold-cut-up"}.mp4`, types: [{ description: "MP4 video", accept: { "video/mp4": [".mp4"] } }] }); } catch { return; }
    clockRef.current = { t: now(), at: 0 };
    setPlaying(false);
    cancelRef.current = false;
    const started = Date.now();
    setProg({ i: 0, n: 1, status: "Starting…" });
    const L = live.current;
    try {
      const writable = await handle.createWritable();
      await exportMp4(writable, {
        duration, faceClips: [], music: music?.file || null, fadeOut: FADE, layout,
        files: Object.fromEntries(Object.entries(files).filter(([, f]) => f)),
        // hold: a frame that doesn't decode in time at a cut keeps the last one up (never a black flash).
        boxesAt: () => ({ VID, FACE: null, hold: true }),
        // The outline with the panel's card at that moment; his circle on the film; the chip + section label on top.
        overlayAt: async (s) => L.overlayFor(s, L),
        fxAt: async (ctx2, item, local, box2) => drawSpot(ctx2, box2, item.spot, item.in, item.in + local),
        tagAt: (ctx2, s) => L.drawTop(ctx2, s, L),
        onProgress: (p) => setProg(p),
        isCancelled: () => cancelRef.current,
      });
      setMsg(`Exported ${handle.name} (${clock(duration)}) in ${Math.round((Date.now() - started) / 1000)} s.`);
    } catch (e) {
      setMsg(e.message === "cancelled" ? "Export cancelled." : `Export failed: ${e.message}`);
    }
    setProg(null);
  };

  const inCount = layout.length;
  const curPlay = filmAt(layout, t)?.item.play;
  useEffect(() => { rowRefs.current[curPlay]?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [curPlay]);
  // The groups on the timeline: each its own color, from its start to the next one's.
  const bands = chapters.map((c, i) => ({ ...c, end: chapters[i + 1]?.start ?? duration, color: GROUP_COLORS[i % GROUP_COLORS.length] }));
  const curBand = bands.find((b) => t >= b.start && t < b.end) || (t >= duration ? bands[bands.length - 1] : null);
  live.current.bands = bands;
  // The list's headers: the written sections (each play under the one it starts in;
  // one left out stays with the play before it) — or, with no times, the trait groups.
  const sections = (() => {
    const rows = groups.filter((g) => !g.hidden).flatMap((g) => g.plays.map((p, i) => ({ p, g, i })));
    const hid = groups.find((g) => g.hidden);
    const hiddenSec = hid ? [{ key: "hidden", label: `${HIDDEN} — no level, or in no group`, group: hid, hidden: true, rows: hid.plays.map((p, i) => ({ p, g: hid, i })) }] : [];
    if (!timed.length) {
      // Every written group, empty ones too (a new bucket to drop plays into), then Other.
      const byKey = Object.fromEntries(groups.map((g) => [g.key, g]));
      const seen = new Set();
      const written = parsed.map((pg, line) => ({ g: byKey[groupKey(pg)] || { key: groupKey(pg), label: pg.label, plays: [] }, line }))
        .filter(({ g }) => (seen.has(g.key) ? false : seen.add(g.key)));
      if (byKey.other) written.push({ g: byKey.other, line: -1 });
      return [...written.map(({ g, line }) => {
        const b = bands.find((x) => x.label === g.label);
        return { key: g.key, label: g.label, group: g, line, color: b?.color, start: b?.start, rows: rows.filter((r) => r.g.key === g.key) };
      }), ...hiddenSec];
    }
    const out = bands.map((b) => ({ key: `ts:${b.label}:${b.start}`, label: b.label, color: b.color, start: b.start, rows: [] }));
    let k = 0;
    rows.forEach((r) => {
      const item = layout.find((x) => x.play === r.p.id);
      if (item) { const j = bands.findIndex((b) => item.start >= b.start && item.start < b.end); if (j >= 0) k = j; }
      if (out[k]) out[k].rows.push(r);
    });
    return [...out, ...hiddenSec];
  })();

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ fontSize: 18, fontWeight: 900, color: "#1d2433", flex: 1 }}>Edit · {player.First} {player.Last} · Ice-Cold Cut-Up</div>
        <button type="button" style={btn(false)} title="Back to the defaults for him: groups, moves, order, plays left out, seasons, graphics"
          onClick={() => {
            if (!window.confirm(`Reset ${player.First} ${player.Last}'s cut-up to the defaults? His groups, names, moves, order and left-out plays all go.`)) return;
            setRule(null); setManual({}); setAssign({}); setOff([]); setSeasons(null);
            setCardOn({ stats: true, career: true, report: true }); setShowChip(true); setShowSection(true);
            setMsg("Reset to the defaults.");
          }}>Reset</button>
        {onClose && <button type="button" style={btn(false)} onClick={onClose}>Back to the graphics</button>}
      </div>

      {access !== "granted" && (
        <div style={{ ...box, gridTemplateColumns: "1fr auto", alignItems: "center", borderColor: "#f6a21d" }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: "#7a5a12" }}>His film comes from the Film Manager&apos;s library folder. {root ? "Allow it again for this visit." : "Pick the library folder."}</div>
          <button type="button" style={btn(true)} onClick={allowFolder}>{root ? "Allow film folder" : "Pick film folder"}</button>
        </div>
      )}

      {/* The plays beside the preview (user, 2026-12-01: like Game Review's Pick & order) — sticky, so what's on stays in view. */}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(420px, 540px) minmax(0, 1fr)", gap: 12, alignItems: "start" }}>
          <div style={{ ...box, position: "sticky", top: 8, maxHeight: "calc(100vh - 16px)", overflowY: "auto", alignContent: "start" }}>
            <div style={head}>His plays</div>
            {allSeasons.length > 0 && (
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
                <span style={{ fontSize: 11, fontWeight: 800, color: "#7a8597" }}>Seasons</span>
                {allSeasons.map((s2) => {
                  const on = shownSeasons.includes(s2);
                  return (
                    <button key={s2} type="button" onClick={() => toggleSeason(s2)} title={on ? "Take this season out" : "Add this season"} style={{ ...mini, ...(on ? { background: UI_BLUE, color: "#fff", borderColor: UI_BLUE } : {}) }}>
                      {on ? "" : "+ "}{s2} ({plays.filter((p) => p.season === s2).length})
                    </button>
                  );
                })}
              </div>
            )}

            <div style={{ display: "grid", gap: 6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 900, color: "#33415a", flex: 1 }}>Groups — drag a label onto another group to combine them</span>
                <button type="button" style={mini} onClick={() => setAsText((x) => !x)} title="Write the groups out (times at the start of a line make sections: 1:39 Contact Balance)">{asText ? "Done" : "Edit as text"}</button>
                {rule != null && <button type="button" style={mini} onClick={() => setRule(null)} title="Back to the default: one group per trait, the most plays first">Default</button>}
              </div>
              {asText ? (
                <textarea rows={Math.min(8, Math.max(3, ruleText.split("\n").length + 1))} value={ruleText} onChange={(e) => setRule(e.target.value)}
                  placeholder={"0:00 Vision + Patience\n1:39 Contact balance\n3:10 Pass pro"}
                  style={{ width: "100%", boxSizing: "border-box", border: "1px solid #cfd7e3", borderRadius: 8, padding: "6px 8px", fontSize: 12, fontWeight: 700, fontFamily: "inherit", lineHeight: 1.45, resize: "vertical" }} />
              ) : (
                <div style={{ display: "grid", gap: 4 }}>
                  {lines.map((l, i) => {
                    const over = dropAt === `line:${i}`;
                    return (
                      <div key={`${i}:${l.traits.join("+")}`}
                        onDragOver={(e) => { if (dragRef.current && dragRef.current.kind !== "play") { e.preventDefault(); if (!over) setDropAt(`line:${i}`); } }}
                        onDragLeave={() => over && setDropAt("")}
                        onDrop={(e) => { e.preventDefault(); dropOnLine(i); }}
                        style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap", padding: "4px 6px", borderRadius: 8, border: `1px ${over ? "dashed" : "solid"} ${over ? UI_BLUE : "#e3e8ef"}`, background: over ? "#e6f0fa" : "#f6f8fb" }}>
                        <span draggable onDragStart={() => { dragRef.current = { kind: "line", i }; }} onDragEnd={() => { dragRef.current = null; setDropAt(""); }}
                          title="Drag the whole group onto another one to combine them" style={{ cursor: "grab", color: "#7a8597", fontWeight: 900, padding: "0 2px" }}>⠿</span>
                        {l.time && <span style={{ fontSize: 10, fontWeight: 900, color: "#fff", background: "#5b6b84", borderRadius: 4, padding: "1px 5px" }}>{l.time.trim()}</span>}
                        <NameInput value={l.name} placeholder={l.traits.join(" & ") || "Name"} onSave={(v) => renameLine(i, v)}
                          title="The group's name (on the video and in the chapters) — blank = its labels" />
                        {!l.traits.length && <span style={{ fontSize: 10, fontWeight: 800, color: "#7a8597" }}>bucket — drop plays in</span>}
                        {l.traits.map((tr) => (
                          <span key={tr} draggable onDragStart={(e) => { e.stopPropagation(); dragRef.current = { kind: "trait", from: i, name: tr }; }} onDragEnd={() => { dragRef.current = null; setDropAt(""); }}
                            title="Drag onto another group to move it there"
                            style={{ display: "inline-flex", alignItems: "center", gap: 3, cursor: "grab", fontSize: 11, fontWeight: 800, color: "#fff", background: GROUP_COLORS[i % GROUP_COLORS.length], borderRadius: 12, padding: "2px 4px 2px 8px" }}>
                            {tr}<span style={{ opacity: 0.75 }}>{traitCount[tr.toLowerCase()] || 0}</span>
                            <button type="button" onClick={() => setLines(lines.map((x, j) => (j === i ? { ...x, traits: x.traits.filter((y) => y !== tr) } : x)))}
                              title={l.traits.length > 1 ? "Split it out of this group" : "Take this group out"} style={{ border: "none", background: "rgba(255,255,255,0.25)", color: "#fff", borderRadius: 8, width: 15, height: 15, lineHeight: "13px", padding: 0, fontSize: 10, cursor: "pointer" }}>×</button>
                          </span>
                        ))}
                        <span style={{ flex: 1 }} />
                        <button type="button" style={mini} onClick={() => shiftLine(i, -1)} disabled={i === 0} title="Earlier in the video">↑</button>
                        <button type="button" style={mini} onClick={() => shiftLine(i, 1)} disabled={i === lines.length - 1} title="Later in the video">↓</button>
                        <button type="button" style={{ ...mini, color: "#a52a1e" }} onClick={() => removeLine(i)} title="Remove the group (its labels go back to Not in a group)">✕</button>
                      </div>
                    );
                  })}
                  <div onDragOver={(e) => { if (dragRef.current?.kind === "trait") { e.preventDefault(); if (dropAt !== "line:new") setDropAt("line:new"); } }}
                    onDragLeave={() => dropAt === "line:new" && setDropAt("")}
                    onDrop={(e) => { e.preventDefault(); dropOnLine(-1); }}
                    style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap", padding: "4px 6px", borderRadius: 8, border: `1px dashed ${dropAt === "line:new" ? UI_BLUE : "#cfd7e3"}`, background: dropAt === "line:new" ? "#e6f0fa" : "#fff" }}>
                    <span style={{ fontSize: 10, fontWeight: 900, color: "#7a8597", textTransform: "uppercase" }}>{loose.length ? "Not in a group (click = new group, drag = combine)" : "Drop a label here for a group of its own"}</span>
                    {loose.map((tr) => (
                      <button key={tr} type="button" draggable onDragStart={() => { dragRef.current = { kind: "trait", from: -1, name: tr }; }} onDragEnd={() => { dragRef.current = null; setDropAt(""); }}
                        onClick={() => setLines([...lines, { time: "", traits: [tr] }])}
                        style={{ border: "1px solid #cfd7e3", background: "#fff", color: "#33415a", borderRadius: 12, padding: "2px 8px", fontSize: 11, fontWeight: 800, cursor: "grab" }}>
                        {tr} <span style={{ color: "#7a8597" }}>{traitCount[tr.toLowerCase()] || 0}</span>
                      </button>
                    ))}
                  </div>
                  <button type="button" style={{ ...mini, justifySelf: "start" }} onClick={newBucket} title="An empty, named group — drop plays into it, rename it">＋ New group</button>
                </div>
              )}
              <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>In a group: Great → Good → Okay. Other (last) is every Neutral play, then every Bad / Very bad one — add, take out and reorder its plays like any group. No-level and no-group plays aren&apos;t shown. A play goes in the first group one of its labels is in. Move any play with its menu, or drag it onto another play or a group&apos;s header. {timed.length ? "Lines with a time are the sections and chapters, as written." : "Each group is a chapter in the description."}</div>
            </div>

            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <button type="button" style={mini} onClick={() => setOff((x) => x.filter((id) => !list.some((p) => p.id === id)))}>All in</button>
              <button type="button" style={mini} onClick={() => setOff((x) => [...new Set([...x, ...list.map((p) => p.id)])])}>All out</button>
              {Object.keys(manual).length > 0 && <button type="button" style={mini} onClick={() => setManual({})} title="Undo the ↑↓ nudges">Clear nudges</button>}
              {Object.keys(assign).length > 0 && <button type="button" style={mini} onClick={() => setAssign({})} title="Every play back in the group its labels put it in">Undo moves ({Object.keys(assign).length})</button>}
              <span style={{ flex: 1 }} />
              {chapters.length > 1 && <button type="button" style={mini} onClick={() => navigator.clipboard?.writeText(chapterText).then(() => setMsg("Chapters copied."))}>Copy chapters</button>}
            </div>
            {raw === null && <div style={{ fontSize: 12, fontWeight: 700, color: "#7a8597" }}>Loading his plays…</div>}
            {raw && !plays.length && <div style={{ fontSize: 12, fontWeight: 700, color: "#a52a1e" }}>No plays tagged to him in the Film Manager yet. Cut and tag them there (or import from Premiere), then come back.</div>}
            <div style={{ display: "grid", gap: 3 }}>
              {sections.map((sec) => {
                const inG = sec.rows.map((r) => r.p).filter((p) => !off.includes(p.id));
                const headOver = dropAt === `sec:${sec.key}`;
                const closed = sec.hidden && !showHidden;
                return (
                  <div key={sec.key} style={{ display: "grid", gap: 3 }}>
                    <div onDragOver={(e) => { if (sec.group && dragRef.current?.kind === "play") { e.preventDefault(); if (!headOver) setDropAt(`sec:${sec.key}`); } }}
                      onDragLeave={() => headOver && setDropAt("")}
                      onDrop={(e) => { e.preventDefault(); if (sec.group) dropPlay(sec.group, null); }}
                      onClick={sec.hidden ? () => setShowHidden((x) => !x) : undefined}
                      style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 6, padding: "2px 4px", borderRadius: 6, background: headOver ? "#e6f0fa" : "transparent", outline: headOver ? `1px dashed ${UI_BLUE}` : "none", cursor: sec.hidden ? "pointer" : "default", fontSize: 11, fontWeight: 900, color: sec.color || "#7a8597", textTransform: "uppercase", letterSpacing: 0.4 }}>
                      <span style={{ flex: 1, display: "flex", alignItems: "center", gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 2, background: sec.color || "#cfd7e3" }} />{sec.hidden ? `${closed ? "▸" : "▾"} ` : ""}
                        {sec.line >= 0 && lines[sec.line]
                          ? <NameInput value={lines[sec.line].name} placeholder={sec.label} onSave={(v) => renameLine(sec.line, v)} title="Rename this group" style={{ color: sec.color || "#33415a", textTransform: "uppercase", fontSize: 11, fontWeight: 900 }} />
                          : sec.label}</span>
                      <span style={{ color: "#7a8597", fontWeight: 800, textTransform: "none" }}>{sec.hidden ? `${sec.rows.length} · not in the video` : `${inG.length} · ${Math.round(inG.reduce((a, p) => a + p.out - p.in, 0))}s${sec.start != null ? ` · at ${clock(sec.start)}` : ""}`}</span>
                    </div>
                    {!sec.rows.length && sec.group && !sec.hidden && (
                      <div onDragOver={(e) => { if (dragRef.current?.kind === "play") { e.preventDefault(); if (!headOver) setDropAt(`sec:${sec.key}`); } }}
                        onDragLeave={() => headOver && setDropAt("")}
                        onDrop={(e) => { e.preventDefault(); dropPlay(sec.group, null); }}
                        style={{ padding: "8px 6px", borderRadius: 6, border: `1px dashed ${headOver ? UI_BLUE : "#cfd7e3"}`, background: headOver ? "#e6f0fa" : "#fff", fontSize: 11, fontWeight: 800, color: "#7a8597", textAlign: "center" }}>
                        Empty — drag plays here, or pick this group in a play&apos;s menu
                      </div>
                    )}
                    {!closed && sec.rows.map(({ p, g, i }) => {
                      const isOff = off.includes(p.id);
                      const item = layout.find((x) => x.play === p.id);
                      const noFilm = access === "granted" && !files[p.path];
                      const over = dropAt === `play:${p.id}`;
                      const onNow = curPlay === p.id;
                      return (
                        <div key={p.id} draggable ref={(el) => { rowRefs.current[p.id] = el; }}
                          onDragStart={() => { dragRef.current = { kind: "play", id: p.id }; }}
                          onDragEnd={() => { dragRef.current = null; setDropAt(""); }}
                          onDragOver={(e) => { if (dragRef.current?.kind === "play") { e.preventDefault(); if (!over) setDropAt(`play:${p.id}`); } }}
                          onDragLeave={() => over && setDropAt("")}
                          onDrop={(e) => { e.preventDefault(); dropPlay(g, p.id); }}
                          style={{ display: "flex", gap: 4, alignItems: "center", fontSize: 11, fontWeight: 800, padding: "3px 6px", borderRadius: 6, cursor: "grab", background: onNow ? "#fff4d6" : "#f6f8fb", boxShadow: onNow ? "0 0 0 2px #f6a21d inset" : "none", borderLeft: `4px solid ${onNow ? "#f6a21d" : isOff || sec.hidden ? "#cfd7e3" : UI_BLUE}`, borderTop: over ? `2px solid ${UI_BLUE}` : "2px solid transparent", opacity: isOff || sec.hidden ? 0.55 : 1 }}>
                          {onNow && <span title="On the preview now" style={{ color: "#b7791f", fontWeight: 900 }}>▶</span>}
                          {!sec.hidden && <input type="checkbox" checked={!isOff} onChange={() => toggleOff(p.id)} title={isOff ? "Put it in" : "Leave it out"} />}
                          <button type="button" disabled={!item} onClick={() => item && seek(item.start)} title={`${p.name} — click to watch it, drag to move it`}
                            style={{ flex: 1, minWidth: 0, border: "none", background: "none", padding: 0, cursor: item ? "pointer" : "grab", textAlign: "left" }}>
                            <PlayTag p={p} compact />
                          </button>
                          {noFilm && <span style={{ fontSize: 9, fontWeight: 900, color: "#a52a1e" }} title="This game isn't in the library folder on this computer">NO FILM</span>}
                          <span style={{ color: "#7a8597", fontVariantNumeric: "tabular-nums" }}>{(p.out - p.in).toFixed(1)}s</span>
                          <select value={g.key} onChange={(e) => moveTo(p.id, e.target.value)} title="Move it to another group"
                            style={{ maxWidth: 92, fontSize: 10, fontWeight: 800, border: `1px solid ${assign[p.id] ? UI_BLUE : "#cfd7e3"}`, borderRadius: 6, padding: "1px 2px", background: "#fff", color: "#33415a" }}>
                            {targets.map((tg) => <option key={tg.key} value={tg.key}>{tg.label}</option>)}
                          </select>
                          {!sec.hidden && <button type="button" style={mini} onClick={() => move(g, i, -1)} disabled={i === 0}>↑</button>}
                          {!sec.hidden && <button type="button" style={mini} onClick={() => move(g, i, 1)} disabled={i === g.plays.length - 1}>↓</button>}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>

        <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
          <canvas ref={canvasRef} width={W} height={H} style={{ width: "100%", aspectRatio: "16 / 9", borderRadius: 10, background: ICE }} />
          <video ref={filmRef} muted playsInline preload="auto" style={{ display: "none" }} />
          <video ref={filmRef2} muted playsInline preload="auto" style={{ display: "none" }} />
          <audio ref={musicRef} src={music?.url || undefined} style={{ display: "none" }} />
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button type="button" style={btn(true)} onClick={toggle} disabled={!duration}>{playing ? "❚❚ Pause" : "▶ Play"}</button>
            <span style={{ fontSize: 13, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>{clock(t)} / {clock(duration)}</span>
            {curBand && <span style={{ fontSize: 12, fontWeight: 900, color: "#fff", background: curBand.color, borderRadius: 4, padding: "2px 8px", textTransform: "uppercase" }}>{curBand.label}</span>}
            <span style={{ fontSize: 12, fontWeight: 800, color: "#5b6b84" }}>{inCount} play{inCount === 1 ? "" : "s"}</span>
          </div>
          {duration > 0 && (
            <div style={{ position: "relative", height: 48, borderRadius: 8, overflow: "hidden", background: "#eef2f7", cursor: "pointer" }}
              onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * duration); }}>
              {bands.map((b) => (
                <div key={b.label} title={`${b.label} · ${clock(b.start)}`} style={{ position: "absolute", left: `${(b.start / duration) * 100}%`, width: `${((b.end - b.start) / duration) * 100}%`, top: 0, height: 22,
                  background: b.color, color: "#fff", fontSize: 10, fontWeight: 900, padding: "5px 5px", boxSizing: "border-box", overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis", textTransform: "uppercase", borderRight: "2px solid #fff" }}>{b.label}</div>
              ))}
              {layout.map((x) => {
                const p = list.find((y) => y.id === x.play);
                const color = bands.find((b) => x.start >= b.start && x.start < b.end)?.color || UI_BLUE;
                return (
                  <div key={x.play} title={p ? `${p.opp || ""} ${p.gameNo} · ${p.label || "no level"}` : ""} style={{ position: "absolute", left: `${(x.start / duration) * 100}%`, width: `${((x.end - x.start) / duration) * 100}%`, top: 24, bottom: 0,
                    background: !files[x.src.path] ? "#e8a39c" : color, opacity: x.index % 2 ? 0.6 : 0.85, borderRight: "1px solid #fff", boxSizing: "border-box" }} />
                );
              })}
              {music && music.duration < duration && <div title="The music ends here" style={{ position: "absolute", left: `${(music.duration / duration) * 100}%`, top: 0, bottom: 0, width: 2, background: "#f6a21d" }} />}
              <div style={{ position: "absolute", left: `${(t / duration) * 100}%`, top: 0, bottom: 0, width: 2, background: "#1d2433" }} />
            </div>
          )}
          <div style={{ ...box, gridTemplateColumns: "1fr auto", alignItems: "center" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#5b6b84" }}>
              {prog ? prog.status : `Export: 1080p · ${getExportFps()} fps · H.264${music ? " + the music (AAC)" : ", no sound"} — rendered on this computer, saved where you choose.`}
              {prog && <div style={{ height: 6, background: "#eef2f7", borderRadius: 3, marginTop: 6 }}><div style={{ height: 6, width: `${(prog.i / prog.n) * 100}%`, background: UI_BLUE, borderRadius: 3 }} /></div>}
            </div>
            {prog ? <button type="button" style={btn(false)} onClick={() => { cancelRef.current = true; }}>Cancel</button>
              : <button type="button" style={btn(true)} onClick={doExport} disabled={!duration || !outline}>Export MP4</button>}
          </div>
          {msg && <div style={{ fontSize: 13, fontWeight: 800 }}>{msg}</div>}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 10, alignItems: "start" }}>
            <div style={box}>
              <div style={head}>Graphics</div>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#5b6b84" }}>Left panel turns through{lineman ? " (offensive line: career path, no stats)" : ""}:</div>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {["stats", "career", "report"].map((k) => {
                  const has = !!panels[k];
                  if (k === "stats" && lineman) return null;
                  if (k === "career" && !lineman) return null;
                  const on = has && cardOn[k];
                  return (
                    <button key={k} type="button" disabled={!has} onClick={() => setCardOn((x) => ({ ...x, [k]: !x[k] }))}
                      title={has ? `${CARD_SECS[k]} s each turn` : k === "report" ? "No evaluations of him yet" : k === "stats" ? "No stats table for him" : "No career stops"}
                      style={{ ...mini, ...(on ? { background: UI_BLUE, color: "#fff", borderColor: UI_BLUE } : {}), opacity: has ? 1 : 0.45 }}>
                      {on ? "✓ " : ""}{CARD_NAMES[k]}
                    </button>
                  );
                })}
              </div>
              <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, fontWeight: 800, color: "#33415a" }}>
                <input type="checkbox" checked={showChip} onChange={(e) => setShowChip(e.target.checked)} /> Game chip, top left (vs opponent · year) — stays up, freezes into the next game
              </label>
              <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, fontWeight: 800, color: "#33415a" }}>
                <input type="checkbox" checked={showSection} onChange={(e) => setShowSection(e.target.checked)} /> Section label, bottom right of the film
              </label>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#7a8597" }}>His Film Manager circles and arrows show on every play that has one, from the snap until the moment it was set.</div>
            </div>
            <div style={box}>
              <div style={head}>Music (optional)</div>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <label style={{ ...btn(!music), display: "inline-block" }}>{music ? "Change" : "Add a music bed"}
                  <input type="file" accept="audio/*,.mp3,.m4a,.wav" style={{ display: "none" }} onChange={(e) => { openMusic(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
                {music && <button type="button" style={mini} onClick={() => setMusic(null)}>Remove</button>}
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#5b6b84" }}>
                {music ? `${music.file.name} · ${clock(music.duration)}${music.duration < duration ? ` — ends ${clock(duration - music.duration)} before the film` : ""}. Fades out over the last ${FADE} s.` : "None: the cut-up exports silent (the film's own sound isn't used)."}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
