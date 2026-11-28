// src/components/AdminClassBreakdowns.jsx
//
// Admin → Videos → Graphics → Recruiting Wrap-Up (user, 2026-11-27; built
// as "Class Breakdowns"): the graphics package for videos breaking down a
// college team's 2027 recruiting class — one side of the ball per video
// (10–15 players), in the team's colors with a very light Christmas touch
// (components/classBreakdown/draw.js):
//
//   Thumbnail         the class as a gift — its own download (PNG)
//   01 Class map      every commit flying in to campus (PNG)
//   then per player   his intro — the map opens on the school's home city
//                     and flies to his hometown — ending on his film frame
//                     (a transparent ProRes 4444 .mov), and that film frame
//                     (PNG, the film and face cam windows cut out).
//
// The class: the team's 2027 commits from its recruiting map snapshot
// (compSnapshots/_mapRecruits_{slug} — CFBD, with hometown coordinates),
// heights / weights from the recruits. Each player is on offense or
// defense by position (an ATH or a specialist is set by hand); the order
// is stars, then national rank, and can be moved. Order / sides are kept
// in this browser per school.
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { fbsSchools } from "../utils/mapData";
import { portalTeamSlug } from "../utils/portalTeams";
import { ensureFonts } from "./AdminDraftBreakdowns";
import { loadImage } from "./AdminSideGraphics";
import { encodeMov } from "../utils/movEncoder";
import WeDraftLogo from "../assets/Logo2.png";
import ClassStudio from "./classBreakdown/ClassStudio";
import { getCutout, saveCutout } from "../utils/cutoutStore";
import { DEFAULT_CUT_POS, THUMB_PIECES, THUMB_TEXT, thumbDefaults, drawFilm, drawIntro, drawNumbers, drawThumb, drawTitle, trimImage, fileBase, groupOf, groupRank, GROUP_LABELS, H, HOLD_SECONDS, INTRO_SECONDS, miles, DEFENSE, OFFENSE, POS_NAMES, teamTheme, VID, W } from "./classBreakdown/draw";

const YEAR = 2027;
const FPS = 30;
const UI_BLUE = "#0055a5";
const UI_GOLD = "#f6a21d";
const btn = (on) => ({ border: `1px solid ${on ? UI_BLUE : "#cfd7e3"}`, background: on ? UI_BLUE : "#fff", color: on ? "#fff" : "#1d2433", borderRadius: 8, padding: "6px 12px", fontWeight: 800, fontSize: 13, cursor: "pointer" });
const mini = { ...btn(false), padding: "2px 7px", fontSize: 11 };
const field = { border: "1px solid #cfd7e3", borderRadius: 8, padding: "6px 9px", fontSize: 13 };
const head = { fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#5b6b84" };
const lbl = { fontSize: 11, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#1d2433", paddingTop: 4 };
const NO_EDITS = {};
const box = { display: "grid", gap: 8, padding: 12, border: "1px solid #e3e8ef", borderRadius: 10, background: "#fff" };
const norm = (s) => String(s || "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "").replace(/[^a-z]/g, "");
const sideOf = (pos) => (OFFENSE.includes(pos) ? "offense" : DEFENSE.includes(pos) ? "defense" : pos === "ATH" ? "offense" : "skip");
const prefsKey = (school) => `wd.classbd.${portalTeamSlug(school)}`;
const loadPrefs = (school) => { try { return JSON.parse(localStorage.getItem(prefsKey(school)) || "{}"); } catch { return {}; } };

export default function AdminClassBreakdowns() {
  const [schools, setSchools] = useState([]);
  const [school, setSchool] = useState("Florida State");
  const [side, setSide] = useState("defense");
  const [rows, setRows] = useState(null);
  const [extra, setExtra] = useState({}); // norm name → { ht, wt }
  const [prefs, setPrefs] = useState(() => loadPrefs("Florida State")); // { sides: { name: side }, order: [names] }
  const [imgs, setImgs] = useState({ logo: null, site: null });
  const [view, setView] = useState({ kind: "thumb" }); // thumb | title (the class map) | intro (i) | film (i)
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [fontsOk, setFontsOk] = useState(false);
  const [editing, setEditing] = useState(false); // EDIT: the whole video, cut together
  const canvasRef = useRef(null);
  const offRef = useRef(null);
  const playRef = useRef(0);
  const hitsRef = useRef([]); // the thumbnail's pieces, where they landed (dragging them)
  const dragRef = useRef(null);
  const [piece, setPiece] = useState(null); // the piece last grabbed

  useEffect(() => { ensureFonts().then(() => setFontsOk(true)); }, []);
  useEffect(() => {
    getDocs(collection(db, "schools")).then((s) => setSchools(fbsSchools(s.docs.map((d) => d.data())).sort((a, b) => a.School.localeCompare(b.School)))).catch((e) => setMsg(e.message));
  }, []);
  const sch = useMemo(() => schools.find((s) => s.School === school) || null, [schools, school]);

  // The class: the map snapshot's 2027 rows, heights / weights from the recruits.
  useEffect(() => {
    let c = false;
    setRows(null);
    setPrefs(loadPrefs(school));
    getDoc(doc(db, "compSnapshots", `_mapRecruits_${portalTeamSlug(school)}`))
      .then((d) => { if (!c) setRows((d.exists() ? d.data().rows || [] : []).filter((r) => r.y === YEAR && r.la != null && r.lo != null)); })
      .catch((e) => { if (!c) { setRows([]); setMsg(e.message); } });
    getDocs(query(collection(db, "recruits"), where("RecruitClass", "==", String(YEAR)), where("Commitment", "==", school)))
      .then((s) => { if (!c) setExtra(Object.fromEntries(s.docs.map((x) => { const r = x.data(); return [norm(`${r.First}${r.Last}`), { ht: r.Height || "", wt: r.Weight || "" }]; }))); })
      .catch(() => {});
    return () => { c = true; };
  }, [school]);
  useEffect(() => { try { localStorage.setItem(prefsKey(school), JSON.stringify(prefs)); } catch { /* private window */ } }, [prefs]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── The thumbnail's player cut out (user, 2026-11-27): any player at the
  // school with action shots (playerPhotos/{id}.action). Florida State
  // starts on Ousmane Kromah. Kept per school (prefs.cut = { id, url, flip }). ──
  const [roster, setRoster] = useState([]);
  const [shots, setShots] = useState(null); // his action shots
  const [cutMeta, setCutMeta] = useState(null); // { name, jersey } — the thumbnail's label
  const [cutImg, setCutImg] = useState(null);
  useEffect(() => {
    let c = false;
    setRoster([]);
    getDocs(query(collection(db, "players"), where("School", "==", school)))
      .then((x) => { if (!c) setRoster(x.docs.map((d) => ({ id: d.id, name: `${d.data().First || ""} ${d.data().Last || ""}`.trim(), pos: d.data().Position || "", cls: d.data().Eligible || "" })).filter((r) => r.name).sort((a, b) => a.name.localeCompare(b.name))); })
      .catch(() => {});
    return () => { c = true; };
  }, [school]);
  // The thumbnail's edits, per side (draw.js drawThumb — cb.thumb): the
  // player (a roster player's action shot, an uploaded PNG, or a pasted
  // link), where he sits and how big, outline / glow, his name tag, the
  // words, each piece moved / sized, pieces shown or hidden.
  const T = prefs.thumb?.[side] || NO_EDITS;
  const setThumb = (patch) => setPrefs((p) => {
    const cur0 = p.thumb?.[side] || {};
    const next = typeof patch === "function" ? patch(cur0) : patch;
    return { ...p, thumb: { ...(p.thumb || {}), [side]: { ...cur0, ...next } } };
  });
  const cutPref = T.cut || prefs.cut || null; // prefs.cut: the school-wide pick from before
  const cutSource = cutPref?.upload ? "upload" : cutPref?.link ? "link" : "roster";
  const cutId = cutPref ? cutPref.id || "" : school === "Florida State" ? "row_196" : "";
  useEffect(() => {
    let c = false;
    setShots(null);
    if (!cutId) { setShots([]); return undefined; }
    setCutMeta(null);
    getDoc(doc(db, "playerPhotos", cutId)).then((d) => {
      if (c) return;
      const x = d.exists() ? d.data() : {};
      setShots((x.action || []).filter((a) => a.url));
      setCutMeta({ name: x.name || "", jersey: x.jersey || "" });
    }).catch(() => { if (!c) setShots([]); });
    return () => { c = true; };
  }, [cutId]);
  // The shot: the one picked, else the one facing left (toward the words), else the first.
  const shot = cutSource === "roster" && shots ? shots.find((a) => a.url === cutPref?.url) || shots.find((a) => a.orientation === "left") || shots[0] || null : null;
  const flip = cutPref?.flip ?? (shot?.orientation === "right");
  useEffect(() => {
    let c = false;
    let blobUrl = "";
    setCutImg(null);
    const use = (img) => { if (!c) setCutImg(img ? trimImage(img) : null); if (blobUrl) URL.revokeObjectURL(blobUrl); };
    if (cutSource === "upload") {
      getCutout(cutPref.upload).then((b) => {
        if (c) return;
        if (!b) { setMsg("That uploaded cutout isn't in this browser any more — upload it again."); return; }
        blobUrl = URL.createObjectURL(b);
        loadImage(blobUrl).then(use);
      });
    } else if (cutSource === "link") loadImage(cutPref.link).then((img) => { use(img); if (!img && !c) setMsg("Couldn't load that cutout link — it needs to be a direct image link (i.imgur.com/….png)."); });
    else if (shot?.url) loadImage(shot.url).then(use);
    return () => { c = true; };
  }, [cutSource, cutPref?.upload, cutPref?.link, shot?.url]); // eslint-disable-line react-hooks/exhaustive-deps
  // The small label on the thumbnail: #32 OUSMANE KROMAH · RB — typed over in the editor.
  const rosterHit = roster.find((r) => r.id === cutId);
  const cutName = cutSource !== "roster" ? cutPref?.name || "" : cutMeta?.name || rosterHit?.name || (cutId === "row_196" ? "Ousmane Kromah" : "");
  const autoLabel = cutSource !== "roster" ? cutName : cutName ? [cutMeta?.jersey ? `#${cutMeta.jersey}` : "", cutName, rosterHit?.pos ? `· ${rosterHit.pos}` : ""].filter(Boolean).join(" ") : "";
  const cutLabel = String(T.text?.label ?? "").trim() || autoLabel;
  const setCut = (patch) => setThumb({ cut: { id: cutId, url: shot?.url || "", flip, ...(cutPref || {}), ...patch } });
  // Upload a cutout PNG (kept in this browser) / use a pasted link.
  const fileRef = useRef(null);
  const [linkIn, setLinkIn] = useState("");
  const onUpload = async (f) => {
    if (!f) return;
    try {
      const key = await saveCutout(f);
      const name = f.name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").trim();
      setThumb({ cut: { id: "", upload: key, flip: false, name } });
      setMsg(`Using ${f.name} — kept in this browser. Type his name in "Name tag".`);
      pick({ kind: "thumb" });
    } catch (e) { setMsg(`Couldn't keep that image: ${e.message}`); }
  };
  const applyLink = () => {
    const u = linkIn.trim();
    if (!/^https:\/\//i.test(u)) { setMsg("Paste an https:// image link."); return; }
    setThumb({ cut: { id: "", link: u, flip: false, name: cutPref?.name || "" } });
    setLinkIn("");
    pick({ kind: "thumb" });
  };
  useEffect(() => {
    let c = false;
    Promise.all([loadImage(sch?.LogoDark || sch?.Logo1), loadImage(WeDraftLogo)]).then(([logo, site]) => { if (!c) setImgs({ logo, site }); });
    return () => { c = true; };
  }, [sch?.LogoDark, sch?.Logo1]);

  // Everyone in the class, with his side and his place in the order.
  const all = useMemo(() => {
    if (!rows || !sch) return [];
    const campus = { lat: Number(sch.Latitude), lng: Number(sch.Longitude) };
    const list = rows.map((r) => {
      const x = extra[norm(r.n)] || {};
      return {
        name: r.n, pos: r.p || "", stars: r.s || 0, rank: r.rk || null, rating: r.r || null, hs: r.h || "", city: r.c || "", st: r.st || "",
        lat: r.la, lng: r.lo, ht: x.ht || "", wt: x.wt || "", miles: miles(campus, { lat: r.la, lng: r.lo }),
        side: prefs.sides?.[r.n] || sideOf(r.p),
      };
    });
    const order = prefs.order || [];
    const rankOf = (p) => { const i = order.indexOf(p.name); return i < 0 ? 1e6 : i; };
    // Position by position (QB … DB), then the order set here, stars, rank.
    return list.sort((a, b) => groupRank(a.pos) - groupRank(b.pos) || rankOf(a) - rankOf(b) || b.stars - a.stars || (a.rank || 1e5) - (b.rank || 1e5) || a.name.localeCompare(b.name));
  }, [rows, extra, sch, prefs]);
  const players = all.filter((p) => p.side === side);
  const cb = useMemo(() => (sch ? {
    school: sch.School, city: sch.City || "", st: sch.State || "", lat: Number(sch.Latitude), lng: Number(sch.Longitude), year: YEAR, side,
    theme: teamTheme(sch), logoImg: imgs.logo, siteLogo: imgs.site, players,
    cutout: cutImg ? { img: cutImg, flip, label: cutLabel } : null,
    thumb: T,
    classAll: all, // By the Numbers covers the whole class
  } : null), [sch, side, imgs, players, all, cutImg, flip, cutLabel, T]); // eslint-disable-line react-hooks/exhaustive-deps

  const setSideOf = (name, v) => setPrefs((p) => ({ ...p, sides: { ...(p.sides || {}), [name]: v } }));
  const moveP = (name, d) => {
    const names = players.map((p) => p.name);
    const i = names.indexOf(name);
    const j = i + d;
    if (j < 0 || j >= names.length) return;
    [names[i], names[j]] = [names[j], names[i]];
    // This side's order, kept ahead of the rest.
    setPrefs((p) => ({ ...p, order: [...names, ...(p.order || []).filter((n) => !names.includes(n))] }));
    if (view.i === i) setView((v) => ({ ...v, i: j }));
  };

  // ── Drawing ──
  const render = (c, v, tt) => {
    const ctx = c.getContext("2d");
    if (v.kind === "thumb") { const hits = drawThumb(ctx, cb); if (c === offRef.current) hitsRef.current = hits; }
    else if (v.kind === "title") drawTitle(ctx, cb);
    else if (v.kind === "numbers") drawNumbers(ctx, cb);
    else if (v.kind === "intro") drawIntro(ctx, cb, v.i, tt);
    else drawFilm(ctx, cb, v.i);
  };
  // The preview: the frame over a stand-in for the film (the windows are see-through).
  const paint = (tt = t) => {
    const c = canvasRef.current;
    if (!c || !cb || (["intro", "film"].includes(view.kind) && !cb.players[view.i])) return;
    if (!offRef.current) { offRef.current = document.createElement("canvas"); offRef.current.width = W; offRef.current.height = H; }
    render(offRef.current, view, tt);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#1a1f29";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#2a303c";
    ctx.fillRect(VID.x, VID.y, VID.w, VID.h);
    ctx.fillStyle = "#5b6475";
    ctx.font = "900 64px Arial";
    ctx.textAlign = "center";
    ctx.fillText("HIS FILM", VID.x + VID.w / 2, VID.y + VID.h / 2 + 20);
    ctx.font = "900 34px Arial";
    ctx.fillText("FACE CAM", 1500 + 192, 36 + 120);
    ctx.textAlign = "left";
    ctx.drawImage(offRef.current, 0, 0);
  };
  useEffect(() => { if (fontsOk && !playing) paint(); });

  const play = () => {
    if (view.kind !== "intro") return;
    cancelAnimationFrame(playRef.current);
    setPlaying(true);
    const start = performance.now();
    const step = () => {
      const tt = (performance.now() - start) / 1000;
      setT(Math.min(tt, INTRO_SECONDS));
      paint(Math.min(tt, INTRO_SECONDS + HOLD_SECONDS));
      if (tt < INTRO_SECONDS + HOLD_SECONDS) playRef.current = requestAnimationFrame(step);
      else setPlaying(false);
    };
    playRef.current = requestAnimationFrame(step);
  };
  useEffect(() => () => cancelAnimationFrame(playRef.current), []);
  const pick = (v) => { cancelAnimationFrame(playRef.current); setPlaying(false); setView(v); setT(v.kind === "intro" ? 0 : INTRO_SECONDS); };
  const toThumb = () => { if (view.kind !== "thumb") pick({ kind: "thumb" }); };

  // On the thumbnail: grab any words (or the player) and drag them.
  const at = (e) => { const r = canvasRef.current.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }; };
  const inside = (h, p) => p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h;
  const hitAt = (p) => {
    const hs = hitsRef.current || [];
    return [...hs].reverse().find((h) => h.k !== "player" && inside(h, p)) || hs.find((h) => h.k === "player" && inside(h, p)) || null;
  };
  const onDown = (e) => {
    if (view.kind !== "thumb" || e.button !== 0) return;
    const p = at(e);
    const h = hitAt(p);
    if (!h) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = { k: h.k, from: p, start: h.k === "player" ? { ...DEFAULT_CUT_POS, ...(T.pos || {}) } : { dx: 0, dy: 0, s: 1, ...(T.layout?.[h.k] || {}) } };
    setPiece(h.k);
  };
  const onMove = (e) => {
    const d = dragRef.current;
    const p = view.kind === "thumb" ? at(e) : null;
    if (canvasRef.current) canvasRef.current.style.cursor = d ? "grabbing" : p && hitAt(p) ? "grab" : "default";
    if (!d || !p) return;
    const dx = Math.round(p.x - d.from.x);
    const dy = Math.round(p.y - d.from.y);
    if (d.k === "player") setThumb({ pos: { ...d.start, x: d.start.x + dx, y: d.start.y + dy } });
    else setThumb((cur0) => ({ layout: { ...(cur0.layout || {}), [d.k]: { ...d.start, dx: d.start.dx + dx, dy: d.start.dy + dy } } }));
  };
  const onUp = () => { dragRef.current = null; };
  const setLayout = (k, patch) => { toThumb(); setThumb((cur0) => ({ layout: { ...(cur0.layout || {}), [k]: { dx: 0, dy: 0, s: 1, ...(cur0.layout?.[k] || {}), ...patch } } })); };
  const resetLayout = (k) => setThumb((cur0) => { const next = { ...(cur0.layout || {}) }; delete next[k]; return { layout: next }; });
  const setText = (k, v) => { toThumb(); setThumb((cur0) => ({ text: { ...(cur0.text || {}), [k]: v } })); };
  const setHide = (k, off) => { toThumb(); setThumb((cur0) => ({ hide: { ...(cur0.hide || {}), [k]: off } })); };

  // ── Files: the thumbnail, 01 Class map, then per player NN Intro (.mov) + NN Film (.png) ──
  const entries = useMemo(() => {
    if (!cb) return [];
    const out = [
      { v: { kind: "thumb" }, name: `${fileBase(cb)}-Thumbnail.png` },
      { v: { kind: "title" }, name: `${fileBase(cb)}-01-Class-Map.png` },
      { v: { kind: "numbers" }, name: `${fileBase(cb)}-02-By-The-Numbers.png` },
    ];
    cb.players.forEach((p, i) => {
      const nm = p.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const n = 3 + i * 2;
      out.push({ v: { kind: "intro", i }, name: `${fileBase(cb)}-${String(n).padStart(2, "0")}-${nm}-Intro.mov` });
      out.push({ v: { kind: "film", i }, name: `${fileBase(cb)}-${String(n + 1).padStart(2, "0")}-${nm}-Film.png` });
    });
    return out;
  }, [cb]);
  const save$ = (blob, name) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  const toBlob = (c) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("an image blocked the export"))), "image/png"));
  const exportEntry = async (e, status) => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    if (e.v.kind !== "intro") { render(c, e.v, 0); save$(await toBlob(c), e.name); return; }
    const count = Math.round((INTRO_SECONDS + HOLD_SECONDS) * FPS);
    const blob = await encodeMov({ count, fps: FPS, onStatus: status, frameAt: async (f) => { render(c, e.v, f / FPS); return toBlob(c); } });
    save$(blob, e.name);
  };
  const downloadOne = async () => {
    const e = entries.find((x) => x.v.kind === view.kind && (!["intro", "film"].includes(view.kind) || x.v.i === view.i));
    if (!e) return;
    setBusy("one");
    try { await exportEntry(e, (s) => setMsg(`${e.name}: ${s}`)); setMsg(`Downloaded ${e.name}.`); } catch (err) { setMsg(`Couldn't export: ${err.message}`); }
    setBusy("");
  };
  const downloadAll = async () => {
    setBusy("all");
    try {
      for (let k = 0; k < entries.length; k += 1) {
        const e = entries[k];
        await exportEntry(e, (s) => setMsg(`Downloading item ${k + 1}/${entries.length} · ${e.name}: ${s}`)); // eslint-disable-line no-await-in-loop
      }
      setMsg(`Downloaded ${entries.length} files.`);
    } catch (err) { setMsg(`Stopped: ${err.message}`); }
    setBusy("");
  };

  const cur = ["intro", "film"].includes(view.kind) ? players[view.i] : null;
  const nOff = all.filter((p) => p.side === "offense").length;
  const nDef = all.filter((p) => p.side === "defense").length;

  if (editing && cb) return <ClassStudio cb={cb} onClose={() => setEditing(false)} />;

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ fontSize: 18, fontWeight: 900, color: "#1d2433" }}>🎁 Recruiting Wrap-Up · {YEAR}</div>
        <select value={school} onChange={(e) => { setSchool(e.target.value); pick({ kind: "thumb" }); }} style={field}>
          {(schools.length ? schools : [{ School: school }]).map((s) => <option key={s.School} value={s.School}>{s.School}</option>)}
        </select>
        <button type="button" style={btn(side === "defense")} onClick={() => { setSide("defense"); pick({ kind: "thumb" }); }}>Defense · {nDef}</button>
        <button type="button" style={btn(side === "offense")} onClick={() => { setSide("offense"); pick({ kind: "thumb" }); }}>Offense · {nOff}</button>
        <span style={{ flex: 1 }} />
        <button type="button" style={{ ...btn(true), background: "#15803d", borderColor: "#15803d" }} onClick={() => setEditing(true)} disabled={!players.length}>EDIT</button>
        <button type="button" style={btn(false)} onClick={downloadOne} disabled={!!busy || !cb}>{view.kind === "intro" ? "Download clip (.mov)" : "Download PNG"}</button>
        <button type="button" style={{ ...btn(true), background: UI_GOLD, borderColor: UI_GOLD, color: "#00264d" }} onClick={downloadAll} disabled={!!busy || !players.length}>Download all ({entries.length})</button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 360px", gap: 12, alignItems: "start" }}>
        <div style={{ display: "grid", gap: 8 }}>
          <canvas ref={canvasRef} width={W} height={H} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            style={{ width: "100%", aspectRatio: "16 / 9", borderRadius: 10, background: "#1a1f29", touchAction: view.kind === "thumb" ? "none" : "auto" }} />
          {view.kind === "intro" && (
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <button type="button" style={btn(true)} onClick={play} disabled={playing}>{playing ? "Playing…" : "▶ Play intro"}</button>
              <input type="range" min={0} max={INTRO_SECONDS} step={0.02} value={t} disabled={playing} onChange={(e) => { setT(Number(e.target.value)); }} style={{ flex: 1 }} />
              <span style={{ fontSize: 13, fontWeight: 900, fontVariantNumeric: "tabular-nums", minWidth: 70 }}>{t.toFixed(2)}s / {INTRO_SECONDS}s</span>
            </div>
          )}
          <div style={{ fontSize: 12, fontWeight: 700, color: "#5b6b84" }}>
            {view.kind === "numbers" ? "By the Numbers — the whole class: how many at each position (QB … DB) and where they're from, most first." : view.kind === "thumb" ? "The thumbnail — the class as a gift (its own download). Drag the player or any of the words to move them; sizes, words and what shows are in Thumbnail on the right." : view.kind === "title" ? "The class map — every commit on this side flying in to campus (in the video)." : view.kind === "intro"
              ? `${cur?.name}'s intro: ${String(sch?.City || "").toUpperCase()} → ${String(cur?.city || "").toUpperCase()}, ${cur?.st} (${Math.round(cur?.miles || 0)} mi). It ends exactly on his film frame — the film and face cam windows open up (transparent in the .mov) so his film plays right there.`
              : `${cur?.name}'s film frame — the film and face cam windows are cut out (the grey here stands in for them).`}
          </div>
          {msg && <div style={{ fontSize: 13, fontWeight: 800, color: "#1d2433" }}>{msg}</div>}
        </div>

        <div style={{ display: "grid", gap: 10 }}>
          {/* The thumbnail (this side's): the player, the words, what shows. */}
          <div style={box}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ ...head, flex: 1 }}>Thumbnail · {side}</div>
              <button type="button" style={mini} onClick={() => { setPrefs((p) => { const th = { ...(p.thumb || {}) }; delete th[side]; return { ...p, thumb: th }; }); toThumb(); }}>Reset all</button>
            </div>

            <div style={lbl}>Player</div>
            <select value={cutSource === "roster" ? cutId : `_${cutSource}`} onChange={(e) => { if (e.target.value.startsWith("_")) return; setThumb({ cut: { id: e.target.value, url: "", flip: undefined } }); toThumb(); }} style={{ ...field, fontSize: 12 }}>
              <option value="">None — the bow only</option>
              {cutSource === "upload" && <option value="_upload">Uploaded cutout</option>}
              {cutSource === "link" && <option value="_link">Cutout from a link</option>}
              {cutSource === "roster" && cutId && !roster.some((r) => r.id === cutId) && <option value={cutId}>{cutId === "row_196" ? "Ousmane Kromah" : cutId}</option>}
              {roster.map((r) => <option key={r.id} value={r.id}>{r.name}{r.pos ? ` · ${r.pos}` : ""}{r.cls ? ` · ${r.cls}` : ""}</option>)}
            </select>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <button type="button" style={mini} onClick={() => fileRef.current?.click()}>⬆ Upload cutout</button>
              <input ref={fileRef} type="file" accept="image/png,image/webp,image/*" style={{ display: "none" }} onChange={(e) => { onUpload(e.target.files?.[0]); e.target.value = ""; }} />
              <input value={linkIn} onChange={(e) => setLinkIn(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") applyLink(); }} placeholder="or paste an image link" style={{ ...field, fontSize: 11, padding: "3px 7px", flex: 1, minWidth: 0 }} />
              <button type="button" style={mini} onClick={applyLink} disabled={!linkIn.trim()}>Use</button>
            </div>
            {cutSource === "roster" && cutId && shots === null && <div style={{ fontSize: 12, fontWeight: 700, color: "#7a8597" }}>Loading his action shots…</div>}
            {cutSource === "roster" && cutId && shots && !shots.length && <div style={{ fontSize: 12, fontWeight: 700, color: "#b45309" }}>No action shots for him — upload a cutout, or add some in Content → Photos.</div>}
            {cutSource === "roster" && shots && shots.length > 0 && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {shots.map((a) => (
                  <button key={a.url} type="button" onClick={() => { setCut({ url: a.url, flip: a.orientation === "right" }); toThumb(); }} title={a.orientation ? `Facing ${a.orientation}` : ""}
                    style={{ width: 62, height: 86, padding: 2, borderRadius: 8, border: `2px solid ${shot?.url === a.url ? UI_BLUE : "#dfe5ee"}`, background: "#eef2f7", cursor: "pointer" }}>
                    <img src={a.url} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                  </button>
                ))}
              </div>
            )}
            {cutImg && (
              <>
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                  {[["flip", "Flip"], ["outline", "White outline"], ["glow", "Gold glow"]].map(([k, l]) => (
                    <label key={k} style={{ display: "flex", gap: 5, alignItems: "center", fontSize: 12, fontWeight: 800 }}>
                      <input type="checkbox" checked={k === "flip" ? !!flip : !!T[k]} onChange={(e) => { if (k === "flip") setCut({ flip: e.target.checked }); else setThumb({ [k]: e.target.checked }); toThumb(); }} /> {l}
                    </label>
                  ))}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: piece === "player" ? UI_BLUE : "#5f6b7a", width: 64 }}>Size</span>
                  <input type="range" min={0.4} max={2.5} step={0.02} value={{ ...DEFAULT_CUT_POS, ...(T.pos || {}) }.s} style={{ flex: 1 }}
                    onChange={(e) => { toThumb(); setThumb((cur0) => ({ pos: { ...DEFAULT_CUT_POS, ...(cur0.pos || {}), s: Number(e.target.value) } })); }} />
                  <span style={{ fontSize: 12, fontWeight: 800, width: 40 }}>{Math.round(({ ...DEFAULT_CUT_POS, ...(T.pos || {}) }.s) * 100)}%</span>
                  <button type="button" style={mini} onClick={() => setThumb({ pos: undefined })}>Reset</button>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: "#5f6b7a", width: 64 }}>Name tag</span>
                  <input value={T.text?.label ?? ""} placeholder={autoLabel || "#7 HIS NAME · POS"} onChange={(e) => setText("label", e.target.value)} style={{ ...field, fontSize: 12, padding: "3px 7px", flex: 1, minWidth: 0, textTransform: "uppercase" }} />
                  <label style={{ display: "flex", gap: 4, alignItems: "center", fontSize: 11, fontWeight: 800 }}>
                    <input type="checkbox" checked={!T.hide?.label} onChange={(e) => setHide("label", !e.target.checked)} /> Show
                  </label>
                </div>
              </>
            )}

            <div style={lbl}>Words <span style={{ fontWeight: 700, textTransform: "none", color: "#7a8597" }}>— blank = the default</span></div>
            {cb && THUMB_TEXT.map(([k, l]) => (
              <div key={k} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: "#5f6b7a", width: 110 }}>{l}</span>
                <input value={T.text?.[k] ?? ""} placeholder={thumbDefaults(cb)[k]} onChange={(e) => setText(k, e.target.value)} style={{ ...field, fontSize: 12, padding: "3px 7px", flex: 1, minWidth: 0, textTransform: "uppercase" }} />
              </div>
            ))}

            <div style={lbl}>Sizes <span style={{ fontWeight: 700, textTransform: "none", color: "#7a8597" }}>— drag any of them on the preview to move it</span></div>
            {Object.entries(THUMB_PIECES).filter(([k]) => k !== "label" || cutImg).map(([k, l]) => {
              const L = { dx: 0, dy: 0, s: 1, ...(T.layout?.[k] || {}) };
              return (
                <div key={k} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: piece === k ? UI_BLUE : "#5f6b7a", width: 110 }}>{l}</span>
                  <input type="range" min={0.4} max={2} step={0.02} value={L.s} style={{ flex: 1 }} onChange={(e) => setLayout(k, { s: Number(e.target.value) })} />
                  <span style={{ fontSize: 12, fontWeight: 800, width: 40 }}>{Math.round(L.s * 100)}%</span>
                  <button type="button" style={mini} onClick={() => resetLayout(k)}>Reset</button>
                </div>
              );
            })}

            <div style={lbl}>Show</div>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              {[["bow", "Ribbon + bow"], ["sparkles", "Sparkles"], ["flakes", "Snowflakes"], ["logo", "School logo"], ["site", "We-Draft.com logo"]].map(([k, l]) => (
                <label key={k} style={{ display: "flex", gap: 5, alignItems: "center", fontSize: 12, fontWeight: 800 }}>
                  <input type="checkbox" checked={!T.hide?.[k]} onChange={(e) => setHide(k, !e.target.checked)} /> {l}
                </label>
              ))}
            </div>
          </div>

          <div style={box}>
            <div style={head}>{sch?.School || school} · {side} · {players.length} players</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button type="button" style={btn(view.kind === "thumb")} onClick={() => pick({ kind: "thumb" })}>★ Thumbnail</button>
              <button type="button" style={btn(view.kind === "title")} onClick={() => pick({ kind: "title" })}>01 · Class map</button>
              <button type="button" style={btn(view.kind === "numbers")} onClick={() => pick({ kind: "numbers" })}>02 · By the Numbers</button>
            </div>
            {rows === null && <div style={{ fontSize: 12, fontWeight: 700, color: "#7a8597" }}>Loading the class…</div>}
            {rows && !players.length && <div style={{ fontSize: 12, fontWeight: 700, color: "#7a8597" }}>No {YEAR} commits on this side (from the recruiting map snapshot).</div>}
            {players.map((p, i) => (
              <Fragment key={p.name}>
              {(i === 0 || groupOf(players[i - 1].pos) !== groupOf(p.pos)) && (
                <div style={{ ...head, color: UI_BLUE, paddingTop: i ? 6 : 0 }}>{GROUP_LABELS[groupOf(p.pos)] || groupOf(p.pos)}</div>
              )}
              <div style={{ display: "grid", gap: 4, padding: 8, borderRadius: 8, background: view.i === i && ["intro", "film"].includes(view.kind) ? "#eef4fc" : "#f6f8fb" }}>
                <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, fontWeight: 800 }}>
                  <span style={{ width: 22, color: "#7a8597", fontVariantNumeric: "tabular-nums" }}>{i + 1}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
                  <span style={{ color: UI_BLUE }}>{p.pos}</span>
                  <span style={{ color: UI_GOLD }}>{"★".repeat(p.stars || 0)}</span>
                  <button type="button" style={mini} onClick={() => moveP(p.name, -1)}>↑</button>
                  <button type="button" style={mini} onClick={() => moveP(p.name, 1)}>↓</button>
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center", paddingLeft: 28 }}>
                  <button type="button" style={{ ...mini, ...(view.kind === "intro" && view.i === i ? { background: UI_BLUE, color: "#fff", borderColor: UI_BLUE } : {}) }} onClick={() => pick({ kind: "intro", i })}>▶ Intro</button>
                  <button type="button" style={{ ...mini, ...(view.kind === "film" && view.i === i ? { background: UI_BLUE, color: "#fff", borderColor: UI_BLUE } : {}) }} onClick={() => pick({ kind: "film", i })}>Film frame</button>
                  <span style={{ flex: 1, fontSize: 11, fontWeight: 700, color: "#7a8597", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.city}, {p.st} · {Math.round(p.miles)} mi</span>
                </div>
              </div>
              </Fragment>
            ))}
          </div>
          {/* Who's on which side (an ATH or a specialist by hand). */}
          <div style={box}>
            <div style={head}>Sides · the whole class ({all.length})</div>
            {all.map((p) => (
              <div key={p.name} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, fontWeight: 700 }}>
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
                <span style={{ color: "#7a8597", width: 92, textAlign: "right" }}>{POS_NAMES[p.pos] ? p.pos : p.pos || "?"}</span>
                <select value={p.side} onChange={(e) => setSideOf(p.name, e.target.value)} style={{ ...field, padding: "2px 5px", fontSize: 11 }}>
                  <option value="offense">Offense</option>
                  <option value="defense">Defense</option>
                  <option value="skip">Leave out</option>
                </select>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
