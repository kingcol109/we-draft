// src/components/draftLottery/DraftLotteryPackage.jsx
//
// Admin → Videos → Packages → Draft Lottery (user, 2026-12-04): one video a
// position — the admin picks three prospects (up to five) as "lottery
// tickets" and reveals them one at a time. Scratch-off themed on the site's
// blue + gold breakdown frame (drawing: ./draw.js).
//
// Pick a position, then:
//   Tickets      who's on each ticket (the class at that position, by the
//                We-Draft board), his action shot (moved / sized on the
//                preview), the four stats on his card, "if he hits" (his
//                ceiling, typed), the odds (his board ranks, or typed)
//   Thumbnail    which ticket's player, where he stands, the words
//   Previews     every screen, the animated ones playable
//   SCRIPT/EDIT  the Draft Breakdowns film formula (BreakdownStudio): script →
//                ● Record (teleprompter + face cam → Live Drop\Draft Lottery
//                {Position} {year}\Draft Lottery → the Live Editor) → face cam
//                → plays: each ticket's film section gets HIS Film Manager
//                plays (wash, circles, Player ID…) → export the MP4.
//
// Live data stays live (his player doc, photos, ESPN season, the board's
// grade + ranks — read fresh on open); only the choices are saved: this
// browser (wd.lottery.{POS}.{year}) and videoSaves/lottery_{id} (newest wins).
import { useEffect, useMemo, useRef, useState } from "react";
import { collection, doc, getDoc, getDocs, limit, query, setDoc, where } from "firebase/firestore";
import { db } from "../../firebase";
import { loadSimData, SIM_YEAR } from "../../utils/draftSim/data";
import { BOARD_POSITIONS, POSITION_NAMES } from "../../utils/boardLists";
import { gradeLabel } from "../../utils/gradeScale";
import { defaultStats, espnIdFor, espnStats, statOptions } from "../AdminSideGraphics";
import { ensureFonts, heightText } from "../AdminDraftBreakdowns";
import { usePlayerImages } from "../drafthouse/assets";
import { playerShots } from "../DraftCardGraphic";
import BreakdownStudio from "../studio/BreakdownStudio";
import { UI_BLUE, btn, mini, head, box } from "../drafthouse/ui";
import {
  CLOSER_S, REVEAL_S, defaultIcon, drawLottery, filmKey, H, INTRO_S, lotteryAnimSec, lotteryBoxes, lotteryEntries, lotterySegs, lotteryTimes,
  loadDraftLogo, thumbCutBox, thumbHook, ticketKey, W,
} from "./draw";

const YEAR = SIM_YEAR;
const GOLD = "#f6a21d";
const NAVY = "#00264d";
const MAX_TICKETS = 5;
const inp = { border: "1px solid #cfd7e3", borderRadius: 6, padding: "5px 8px", fontSize: 13, fontFamily: "inherit" };
const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
const videoId = (pos) => `lottery-${pos.toLowerCase()}-${YEAR}`;
const storeKey = (pos) => `wd.lottery.${pos}.${YEAR}`;
// A board position → the lottery's groups (the Whiteboard's).
const GROUP = { CB: "DB", S: "DB", FS: "DB", SS: "DB", OT: "OL", OG: "OL", G: "OL", T: "OL", C: "OL", IOL: "OL", DT: "DL", NT: "DL", DE: "EDGE", OLB: "LB", ILB: "LB", MLB: "LB", HB: "RB", FB: "RB" };
const groupOf = (pos) => GROUP[String(pos || "").toUpperCase()] || String(pos || "").toUpperCase();
const EMPTY = () => ({ tickets: [{}, {}, {}], thumb: { ticket: 0 }, posLabel: "", hook: "", subTitle: "", subLine: "", updatedAt: 0 });

export default function DraftLotteryPackage() {
  const [pos, setPos] = useState(() => load("wd.lottery.pos") || "");
  useEffect(() => save("wd.lottery.pos", pos), [pos]);
  useEffect(() => { ensureFonts(); }, []);
  if (pos) return <Package key={pos} pos={pos} onBack={() => setPos("")} />;
  return (
    <div style={{ display: "grid", gap: 12, maxWidth: 1100 }}>
      <div style={box}>
        <div style={{ fontSize: 20, fontWeight: 900 }}>Draft Lottery · {YEAR}</div>
        <div style={{ fontSize: 14, color: "#46526a", lineHeight: 1.5 }}>
          One video a position: pick three prospects as lottery tickets. Each one starts as a blank We-Draft.com scratch-off, gets scratched to reveal his card, then tears away into his film. Built on the Draft Breakdowns film formula — script, record the face cam, then everything works off it. Pick a position.
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 10 }}>
        {BOARD_POSITIONS.map((p) => {
          const st = load(storeKey(p));
          const names = (st?.tickets || []).filter((t) => t.id).map((t) => t.last || t.first || "").filter(Boolean);
          const thumb = (() => { try { return localStorage.getItem(`wd.vthumb.lottery_${videoId(p)}`) || ""; } catch { return ""; } })();
          return (
            <button key={p} type="button" onClick={() => setPos(p)}
              style={{ display: "grid", gap: 6, border: "1px solid #e3e8ef", borderRadius: 12, background: "#fff", padding: 8, cursor: "pointer", textAlign: "left" }}>
              <div style={{ aspectRatio: "16 / 9", borderRadius: 8, background: thumb ? `center / cover url(${thumb})` : `linear-gradient(135deg, ${UI_BLUE}, ${NAVY})`, display: "grid", placeItems: "center" }}>
                {!thumb && <span style={{ color: GOLD, fontWeight: 900, fontSize: 22, fontStyle: "italic" }}>{p}</span>}
              </div>
              <div style={{ fontWeight: 900, fontSize: 14 }}>{POSITION_NAMES[p] || p}</div>
              <div style={{ fontSize: 12, color: names.length ? "#15803d" : "#7a8597", fontWeight: 700 }}>{names.length ? `${names.length} ticket${names.length > 1 ? "s" : ""}: ${names.join(" · ")}` : "Not started"}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// His live data (read fresh): the player doc, photos, ESPN's season (+ CFBD's national ranks).
async function loadLive(id, schools) {
  const read = (ref) => getDoc(ref).then((x) => (x.exists() ? x.data() : null)).catch(() => null);
  const [p, photo] = await Promise.all([read(doc(db, "players", id)), read(doc(db, "playerPhotos", id))]);
  if (!p) return null;
  const s = schools[p.School] || {};
  const ath = await espnIdFor({ ...p, id }, s.CFBDTeamId, photo).catch(() => null);
  const espn = ath ? await espnStats("college-football", ath.id).catch(() => null) : null;
  const season = espn?.years?.[espn.years.length - 1] || "";
  const cfbd = await getDocs(query(collection(db, "cfbdPlayers"), where("wedraftPlayerId", "==", id), limit(1))).catch(() => null);
  const ranks = cfbd?.docs?.[0]?.data().seasonRanks?.[season] || null;
  const options = espn ? statOptions(espn, season, ranks) : [];
  return {
    first: p.First || "", last: p.Last || "", pos: p.Position || "", school: p.School || "", cls: String(p.Eligible || ""), slug: p.Slug || "",
    height: heightText(p.Height), weight: p.Weight ? String(p.Weight).replace(/[^0-9.]/g, "") : "",
    headshot: photo?.headshot?.url || ath?.headshot || "", options, season, statsTitle: season ? `${season} SEASON` : "THE SEASON",
  };
}

function Package({ pos, onBack }) {
  const id = videoId(pos);
  const [state, setState] = useState(() => ({ ...EMPTY(), ...(load(storeKey(pos)) || {}) }));
  const [cloud, setCloud] = useState(""); // "" | saving | cloud | local
  const stamp = useRef(state.updatedAt || 0);
  const first = useRef(true);
  // Saved here at once, to the cloud a moment after the last change.
  const timer = useRef(null);
  useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    const v = { ...state, updatedAt: Date.now() };
    stamp.current = v.updatedAt;
    save(storeKey(pos), v);
    setCloud("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setDoc(doc(db, "videoSaves", `lottery_${id}`), { kind: "lottery", playerId: id, pos, year: YEAR, design: JSON.parse(JSON.stringify(v)), updatedAt: v.updatedAt }, { merge: true })
        .then(() => setCloud("cloud")).catch(() => setCloud("local"));
    }, 1200);
    return () => clearTimeout(timer.current);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  // On open: the cloud's copy when it's newer (another computer).
  useEffect(() => {
    let c = false;
    getDoc(doc(db, "videoSaves", `lottery_${id}`)).then((x) => {
      const d = x.exists() ? x.data() : null;
      if (c || !d?.design) return;
      setCloud("cloud");
      if ((d.updatedAt || 0) > (stamp.current || 0)) { first.current = true; stamp.current = d.updatedAt; setState({ ...EMPTY(), ...d.design }); save(storeKey(pos), d.design); }
    }).catch(() => {});
    return () => { c = true; };
  }, [id, pos]);
  const set = (patch) => setState((s) => ({ ...s, ...(typeof patch === "function" ? patch(s) : patch) }));
  const setTicket = (i, patch) => set((s) => ({ tickets: s.tickets.map((t, j) => (j === i ? { ...t, ...(typeof patch === "function" ? patch(t) : patch) } : t)) }));

  // ── The data: every school's branding, the class's board, each ticket's live data ──
  const [schools, setSchools] = useState({});
  const [board, setBoard] = useState(null);
  const [live, setLive] = useState({}); // id → loadLive(…) | null (missing) — absent while loading
  useEffect(() => {
    getDocs(collection(db, "schools")).then((snap) => setSchools(Object.fromEntries(snap.docs.map((d) => d.data()).filter((x) => x.School)
      .map((x) => [x.School, { Logo1: x.Logo1 || "", LogoDark: x.LogoDark || "", Color1: x.Color1 || "", Color2: x.Color2 || "", Short: x.Short || "", CFBDTeamId: x.CFBDTeamId || null }])))).catch(() => {});
    loadSimData(YEAR).then((d) => setBoard(d.board || [])).catch(() => setBoard([]));
  }, []);
  const schoolsReady = Object.keys(schools).length > 0;
  const ids = state.tickets.map((t) => t.id).filter(Boolean);
  useEffect(() => {
    if (!schoolsReady) return;
    ids.forEach((pid) => {
      if (live[pid] !== undefined) return;
      setLive((m) => ({ ...m, [pid]: m[pid] ?? false }));
      loadLive(pid, schools).then((l) => setLive((m) => ({ ...m, [pid]: l }))).catch(() => setLive((m) => ({ ...m, [pid]: null })));
    });
  }, [ids.join("|"), schoolsReady]); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = useMemo(() => Object.fromEntries((board || []).map((p) => [p.id, p])), [board]);

  // Each ticket as it's drawn: live data + the board's grade / ranks + the choices.
  const tickets = useMemo(() => state.tickets.map((e) => {
    if (!e.id) return { ...e, id: "" };
    const l = live[e.id] || {};
    const b = byId[e.id] || {};
    const sch = schools[l.school || b.School || e.school] || {};
    const opts = l.options || [];
    const picked = e.statKeys?.length ? e.statKeys.map((k) => opts.find((o) => o.key === k)).filter(Boolean) : defaultStats(opts, l.pos || b.Position).slice(0, 4);
    return {
      ...e,
      first: l.first || b.First || e.first || "", last: l.last || b.Last || e.last || "", pos: l.pos || b.Position || e.pos || "", school: l.school || b.School || e.school || "",
      cls: l.cls || YEAR, height: l.height || "", weight: l.weight || "", headshot: l.headshot || "",
      c1: sch.Color1 || "", c2: sch.Color2 || "", logo: sch.LogoDark || sch.Logo1 || b.logoDark || b.logo || "",
      stats: picked.map(({ label, value, rank }) => ({ label, value, rank: rank || "" })), statsTitle: e.statsTitle || l.statsTitle || "THE SEASON",
      grade: b.avg ?? null, gradeCount: b.count || 0, posRank: b.positionRank || null, boardRank: b.rank || null,
      options: opts, loading: live[e.id] === false || live[e.id] === undefined, missing: live[e.id] === null,
    };
  }), [state.tickets, live, byId, schools]);
  const imgPlayers = useMemo(() => tickets.filter((t) => t.id).map((t) => ({ id: t.id, shot: t.shot || "", logo: t.logo })), [tickets]);
  const imgs = usePlayerImages(imgPlayers, { year: YEAR });
  // The bar's scratch-spot icons carry the draft logo: redraw them once it loads.
  const [draftReady, setDraftReady] = useState(false);
  useEffect(() => { loadDraftLogo(YEAR).then(() => setDraftReady(true)); }, []);

  // The studio's own choices (its progress bar), so the previews match EDIT.
  const studioSt = load(`wd.studio2.${id}.lottery`) || {};
  const lv = useMemo(() => ({
    id, pos, year: YEAR, posLabel: state.posLabel || POSITION_NAMES[pos] || pos, hook: state.hook || "", subTitle: state.subTitle || "", subLine: state.subLine || "",
    thumb: state.thumb || {}, tickets: tickets.map((t) => ({ ...t, img: t.id ? imgs[t.id] || {} : {} })),
    barOn: studioSt.barOn ?? true, barIcons: studioSt.barIcons || {}, featured: studioSt.featured || null,
  }), [id, pos, state.posLabel, state.hook, state.subTitle, state.subLine, state.thumb, tickets, imgs, studioSt.barOn, JSON.stringify(studioSt.barIcons || {}), studioSt.featured]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── EDIT / SCRIPT: the breakdown studio on this video ──
  const [studio, setStudio] = useState(false);
  const segs = useMemo(() => lotterySegs(lv), [lv]);
  const entries = useMemo(() => lotteryEntries(lv), [lv]);
  const owners = useMemo(() => {
    const o = {};
    lv.tickets.forEach((t, i) => {
      if (!t.id) return;
      const ow = { key: `wd_${t.id}`, playerId: t.id, first: t.first, last: t.last, pos: t.pos, school: t.school, logo: t.logo, headshot: t.headshot, height: t.height, weight: t.weight, cls: t.cls };
      o[ticketKey(i + 1)] = ow;
      o[filmKey(i + 1)] = ow;
    });
    return o;
  }, [lv.tickets]); // eslint-disable-line react-hooks/exhaustive-deps
  const bd = useMemo(() => ({
    playerId: id, mode: "lottery", first: "Draft Lottery", last: `${POSITION_NAMES[pos] || pos} ${YEAR}`, pos, school: "", cls: YEAR, brands: schools, facts: {},
  }), [id, pos, schools]);
  const barLook = useMemo(() => {
    const logos = lv.tickets.filter((t) => t.logo).map((t, i) => ({ url: t.logo, label: `${t.school} (ticket ${i + 1})`, key: `t${i + 1}` }));
    const defaults = Object.fromEntries(segs.filter((s) => !s.sub).map((s) => [s.key, defaultIcon(s, YEAR)]));
    const lastTicket = segs.filter((s) => s.ticket && !s.sub).pop();
    return { accent: GOLD, dark: NAVY, logos, defaults, featured: lastTicket ? [lastTicket.key] : [] };
  }, [lv.tickets, segs, draftReady]); // eslint-disable-line react-hooks/exhaustive-deps
  const popPlayers = useMemo(() => lv.tickets.filter((t) => t.id).map((t) => ({ id: t.id, First: t.first, Last: t.last, Position: t.pos, School: t.school, Slug: "" })), [lv.tickets]);
  const ready = lv.tickets.some((t) => t.id);
  if (studio) {
    return (
      <BreakdownStudio key={`${id}-${studio}`} bd={bd} branding={null} barLook={barLook} draw={(c, v) => drawLottery(c, lv, v)} segs={segs} entries={entries}
        animSec={lotteryAnimSec} boxes={lotteryBoxes} times={lotteryTimes(lv)} players={popPlayers} owners={owners}
        scriptReference={<ScriptReference lv={lv} />} fileBase={`Draft-Lottery-${pos}-${YEAR}`}
        startTab={studio === true ? "facecam" : studio} onClose={() => setStudio(false)} />
    );
  }

  const onCount = lv.tickets.filter((t) => t.id).length;
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <button type="button" onClick={onBack} style={btn(false)}>← Positions</button>
        <div style={{ fontSize: 20, fontWeight: 900 }}>Draft Lottery · {POSITION_NAMES[pos] || pos} · {YEAR}</div>
        <span style={{ fontSize: 12, fontWeight: 700, color: "#7a8597" }}>{cloud === "saving" ? "Saving…" : cloud === "cloud" ? "Saved" : cloud === "local" ? "Saved in this browser only" : ""}</span>
        <span style={{ flex: 1 }} />
        <button type="button" disabled={!ready} onClick={() => setStudio("script")} style={{ ...btn(false), fontWeight: 900, opacity: ready ? 1 : 0.5 }} title="Write the script by section (150 wpm estimate)">SCRIPT</button>
        <button type="button" disabled={!ready} onClick={() => setStudio(true)}
          style={{ ...btn(true), background: GOLD, borderColor: GOLD, color: NAVY, fontWeight: 900, opacity: ready ? 1 : 0.5 }}
          title="Record + edit the video: face cam first, everything works off it">EDIT</button>
      </div>
      {!ready && <div style={{ ...box, background: "#fff8ea", borderColor: "#f6d28a", fontSize: 13, fontWeight: 700 }}>Pick the players on the tickets below to start.</div>}
      <Previews lv={lv} set={set} setTicket={setTicket} />
      <TicketsEditor state={state} set={set} setTicket={setTicket} tickets={tickets} board={board} pos={pos} imgs={imgs} onCount={onCount} />
      <WordsEditor state={state} set={set} pos={pos} lv={lv} />
    </div>
  );
}

// ── The previews: every screen, the animated ones playable; drag him on the thumbnail / his card ──
function screensOf(lv) {
  const out = [{ key: "title", label: "Thumbnail", view: { seg: "title", step: 0 } }, { key: "intro", label: "Intro", anim: "intro", seg: "intro" }];
  lv.tickets.forEach((t, i) => {
    const n = i + 1;
    out.push({ key: `l${n}`, label: `Ticket ${n} · lands`, anim: i === 0 ? "landz" : "land", seg: ticketKey(n), group: n });
    out.push({ key: `p${n}`, label: `Ticket ${n} · covered (preamble)`, view: { seg: ticketKey(n), step: 0 }, group: n });
    out.push({ key: `r${n}`, label: `Ticket ${n} · scratch`, anim: "reveal", step: n, seg: ticketKey(n), group: n });
    out.push({ key: `c${n}`, label: `Ticket ${n} · card`, view: { seg: ticketKey(n), step: n }, group: n, card: i });
    out.push({ key: `f${n}`, label: `Ticket ${n} · into film`, anim: "tofilm", seg: filmKey(n), group: n });
    out.push({ key: `s${n}`, label: `Ticket ${n} · film`, view: { seg: filmKey(n), step: 0 }, group: n });
  });
  out.push({ key: "closer", label: "Which ticket hits?", anim: "closer", seg: "closer" });
  return out;
}
function placeholder(ctx, b, label, c = "#1d2a40") {
  if (!b || b.w <= 0) return;
  const g = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
  g.addColorStop(0, c);
  g.addColorStop(1, "#0b1220");
  ctx.fillStyle = g;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ctx.font = `700 ${Math.max(16, Math.min(40, b.w / 14))}px Arial`;
  ctx.textAlign = "center";
  ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2);
  ctx.textAlign = "left";
}
function Previews({ lv, set, setTicket }) {
  const screens = useMemo(() => screensOf(lv), [lv]);
  const [key, setKey] = useState("r1");
  const sc = screens.find((s) => s.key === key) || screens[0];
  const len = sc.anim ? lotteryAnimSec(sc.anim) : 0;
  const [k, setK] = useState(0);
  const [playing, setPlaying] = useState(false);
  const kRef = useRef(k);
  kRef.current = k;
  useEffect(() => { setK(sc.anim ? lotteryAnimSec(sc.anim) : 0); setPlaying(false); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!playing || !len) return undefined;
    let raf;
    let last = performance.now();
    const step = (now) => {
      const nk = kRef.current + (now - last) / 1000;
      last = now;
      if (nk >= len) { setK(len); setPlaying(false); return; }
      setK(nk);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, len]);
  const view = sc.anim ? { seg: sc.seg, step: sc.step || 0, anim: sc.anim, t: len ? Math.min(0.9999, k / len) : 0 } : sc.view;
  const canvasRef = useRef(null);
  const busy = useRef(false);
  const want = useRef(null);
  const overlay = useMemo(() => Object.assign(document.createElement("canvas"), { width: W, height: H }), []);
  // Drawn off screen, then swapped in; a frame asked for while one draws waits (the latest wins).
  const paint = async () => {
    if (busy.current) return;
    busy.current = true;
    while (want.current) {
      const { lv: L, view: v } = want.current;
      want.current = null;
      // eslint-disable-next-line no-await-in-loop
      await drawLottery(overlay, L, v).catch(() => {});
      const cv = canvasRef.current;
      if (!cv) break;
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);
      if (v.seg !== "title") {
        const bx = lotteryBoxes(v);
        placeholder(ctx, bx.VID, v.seg === "intro" ? "THE FILM (full screen)" : "HIS FILM", "#22304a");
      }
      ctx.drawImage(overlay, 0, 0);
      if (v.seg !== "title") placeholder(ctx, lotteryBoxes(v).FACE, "FACE CAM", "#3a2f4a");
    }
    busy.current = false;
  };
  useEffect(() => { want.current = { lv, view }; paint(); }); // eslint-disable-line react-hooks/exhaustive-deps

  // Thumbnail → JPEG for the positions list (this browser), a moment after it settles.
  const thumbTimer = useRef(null);
  useEffect(() => {
    clearTimeout(thumbTimer.current);
    thumbTimer.current = setTimeout(async () => {
      const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
      await drawLottery(c, lv, { seg: "title", step: 0 }).catch(() => {});
      const s = Object.assign(document.createElement("canvas"), { width: 480, height: 270 });
      s.getContext("2d").drawImage(c, 0, 0, 480, 270);
      try { localStorage.setItem(`wd.vthumb.lottery_${lv.id}`, s.toDataURL("image/jpeg", 0.72)); } catch { /* full / tainted */ }
    }, 2500);
    return () => clearTimeout(thumbTimer.current);
  }, [lv]);

  // Drag: the thumbnail's player, or a ticket card's photo (scroll sizes).
  const drag = useRef(null);
  const toCanvas = (e) => { const r = e.currentTarget.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }; };
  const draggable = sc.key === "title" ? !!thumbCutBox(lv) : sc.card != null && !!lv.tickets[sc.card]?.id;
  const onDown = (e) => {
    if (!draggable) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const at = toCanvas(e);
    if (sc.key === "title") drag.current = { at, x: lv.thumb.x ?? 1430, y: lv.thumb.y ?? -40 };
    else { const t = lv.tickets[sc.card]; drag.current = { at, x: t.shotX || 0, y: t.shotY || 0 }; }
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const c = toCanvas(e);
    const nx = Math.round(d.x + (c.x - d.at.x));
    const ny = Math.round(d.y + (c.y - d.at.y));
    if (sc.key === "title") set((s) => ({ thumb: { ...s.thumb, x: nx, y: ny } }));
    else setTicket(sc.card, { shotX: nx, shotY: ny });
  };
  const onUp = () => { drag.current = null; };
  const live = useRef({});
  live.current = { sc, lv, set, setTicket };
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return undefined;
    const wheel = (e) => {
      const { sc: S, lv: L, set: st, setTicket: stT } = live.current;
      const f = e.deltaY < 0 ? 1.04 : 1 / 1.04;
      if (S.key === "title" && thumbCutBox(L)) { e.preventDefault(); st((s) => ({ thumb: { ...s.thumb, s: Math.round(Math.max(0.4, Math.min(2.5, (s.thumb.s ?? 1) * f)) * 100) / 100 } })); }
      else if (S.card != null && L.tickets[S.card]?.id) { e.preventDefault(); stT(S.card, (t) => ({ shotScale: Math.round(Math.max(0.4, Math.min(2.5, (t.shotScale || 1) * f)) * 100) / 100 })); }
    };
    cv.addEventListener("wheel", wheel, { passive: false });
    return () => cv.removeEventListener("wheel", wheel);
  }, []);

  const download = async () => {
    const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
    await drawLottery(c, lv, { seg: "title", step: 0 });
    c.toBlob((b) => {
      if (!b) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      a.download = `Draft-Lottery-${lv.pos}-${lv.year}-Thumbnail.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, "image/png");
  };
  const groups = [...new Set(screens.map((s) => s.group || 0))];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 300px", gap: 12, alignItems: "start" }}>
      <div style={{ display: "grid", gap: 8 }}>
        <canvas ref={canvasRef} width={W} height={H} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          style={{ width: "100%", aspectRatio: "16 / 9", borderRadius: 10, background: "#000", cursor: draggable ? "grab" : "default", touchAction: draggable ? "none" : "auto" }} />
        {len > 0 ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button type="button" onClick={() => { if (k >= len - 0.01) setK(0); setPlaying((p) => !p); }} style={{ ...btn(true), minWidth: 150 }}>{playing ? "❚❚ Pause" : "▶ Play the animation"}</button>
            <input type="range" min="0" max={len} step="0.02" value={k} onChange={(e) => { setPlaying(false); setK(Number(e.target.value)); }} style={{ flex: 1 }} />
            <span style={{ fontSize: 12, width: 64, fontVariantNumeric: "tabular-nums" }}>{k.toFixed(2)} / {len.toFixed(1)} s</span>
          </div>
        ) : (
          <div style={{ fontSize: 12, color: "#5b6b84", fontWeight: 700 }}>
            {sc.key === "title" ? "Drag him to move him · scroll on him to size him." : sc.card != null ? "Drag his photo to move it in the tile · scroll to size it." : "A still — the frame this section holds on."}
          </div>
        )}
      </div>
      <div style={{ ...box, gap: 10 }}>
        <div style={head}>Screens</div>
        {groups.map((g) => (
          <div key={g} style={{ display: "grid", gap: 4 }}>
            {g > 0 && <div style={{ fontSize: 11, fontWeight: 900, color: "#7a8597" }}>TICKET {g}{lv.tickets[g - 1]?.last ? ` · ${lv.tickets[g - 1].first} ${lv.tickets[g - 1].last}` : ""}</div>}
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {screens.filter((s) => (s.group || 0) === g).map((s) => (
                <button key={s.key} type="button" onClick={() => setKey(s.key)} style={{ ...mini, background: key === s.key ? UI_BLUE : "#fff", color: key === s.key ? "#fff" : "#1d2433", borderColor: key === s.key ? UI_BLUE : "#cfd7e3" }}>
                  {s.anim ? "▶ " : ""}{g > 0 ? s.label.replace(/^Ticket \d+ · /, "") : s.label}
                </button>
              ))}
            </div>
          </div>
        ))}
        <div style={{ borderTop: "1px solid #eef2f7", paddingTop: 8, display: "grid", gap: 6 }}>
          <div style={head}>Thumbnail</div>
          <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center" }}>Player
            <select value={lv.thumb.ticket ?? 0} onChange={(e) => set((s) => ({ thumb: { ...s.thumb, ticket: Number(e.target.value) } }))} style={{ ...inp, flex: 1 }}>
              {lv.tickets.map((t, i) => <option key={i} value={i}>Ticket {i + 1}{t.id ? ` · ${t.first} ${t.last}` : ""}</option>)}
            </select>
          </label>
          <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center" }}>
            <input type="checkbox" checked={!!lv.thumb.flip} onChange={(e) => set((s) => ({ thumb: { ...s.thumb, flip: e.target.checked } }))} /> Flip him
            <button type="button" style={{ ...mini, marginLeft: "auto" }} onClick={() => set((s) => ({ thumb: { ...s.thumb, x: undefined, y: undefined, s: undefined } }))}>Reset spot</button>
          </label>
          <label style={{ fontSize: 13, display: "grid", gap: 3 }}>Hook line
            <textarea rows={2} value={thumbHook(lv)} onChange={(e) => set((s) => ({ thumb: { ...s.thumb, hook: e.target.value } }))} style={{ ...inp, resize: "vertical", fontFamily: "inherit" }} placeholder="(none)" />
            <span style={{ fontSize: 11, color: "#64748b" }}>Two lines: press Enter between them. A position's plural keeps its small s (QBs).</span>
          </label>
          <div style={{ display: "flex", gap: 6 }}>
            <label style={{ fontSize: 13, display: "grid", gap: 3, flex: 1 }}>Line 1<input value={lv.thumb.title1 ?? ""} placeholder="DRAFT" onChange={(e) => set((s) => ({ thumb: { ...s.thumb, title1: e.target.value } }))} style={inp} /></label>
            <label style={{ fontSize: 13, display: "grid", gap: 3, flex: 1 }}>Line 2<input value={lv.thumb.title2 ?? ""} placeholder="LOTTERY" onChange={(e) => set((s) => ({ thumb: { ...s.thumb, title2: e.target.value } }))} style={inp} /></label>
          </div>
          <label style={{ fontSize: 13, display: "grid", gap: 3 }}>Position tag
            <input value={lv.thumb.posText ?? ""} placeholder={String(lv.posLabel).toUpperCase()} onChange={(e) => set((s) => ({ thumb: { ...s.thumb, posText: e.target.value } }))} style={inp} />
          </label>
          <button type="button" onClick={download} style={btn(true)}>Download thumbnail PNG</button>
        </div>
      </div>
    </div>
  );
}

// ── The tickets: who, his photo, his card's stats, the odds, if he hits ──
function TicketsEditor({ state, set, setTicket, tickets, board, pos, imgs, onCount }) {
  const move = (i, d) => set((s) => {
    const j = i + d;
    if (j < 0 || j >= s.tickets.length) return {};
    const l = [...s.tickets];
    [l[i], l[j]] = [l[j], l[i]];
    return { tickets: l };
  });
  return (
    <div style={box}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={head}>The tickets · {onCount} of {state.tickets.length} picked</div>
        <span style={{ fontSize: 12, color: "#5b6b84" }}>Revealed in this order. His card + stub data is live; only your picks are saved.</span>
        <span style={{ flex: 1 }} />
        {state.tickets.length < MAX_TICKETS && <button type="button" style={mini} onClick={() => set((s) => ({ tickets: [...s.tickets, {}] }))}>+ Add a ticket</button>}
      </div>
      {tickets.map((t, i) => (
        <TicketRow key={i} n={i + 1} t={t} img={t.id ? imgs[t.id] : null} board={board} pos={pos} taken={tickets.map((x) => x.id).filter(Boolean)}
          onPick={(p) => setTicket(i, { id: p.id, first: p.First, last: p.Last, pos: p.Position, school: p.School, shot: "", shotX: 0, shotY: 0, shotScale: 1, flip: false, statKeys: null, comp: "", odds: "" })}
          onChange={(patch) => setTicket(i, patch)} onClear={() => setTicket(i, () => ({ id: "", first: "", last: "" }))}
          onUp={i > 0 ? () => move(i, -1) : null} onDown={i < tickets.length - 1 ? () => move(i, 1) : null}
          onRemove={state.tickets.length > 1 ? () => set((s) => ({ tickets: s.tickets.filter((_, j) => j !== i), thumb: { ...s.thumb, ticket: Math.min(s.thumb.ticket || 0, s.tickets.length - 2) } })) : null} />
      ))}
    </div>
  );
}
function TicketRow({ n, t, img, board, pos, taken, onPick, onChange, onClear, onUp, onDown, onRemove }) {
  const [q, setQ] = useState("");
  const [allPos, setAllPos] = useState(false);
  const [open, setOpen] = useState(!t.id);
  const hits = useMemo(() => {
    if (!board) return [];
    const s = q.trim().toLowerCase();
    return board.filter((p) => (allPos || groupOf(p.Position) === pos) && !taken.includes(p.id) && (!s || `${p.First} ${p.Last} ${p.School}`.toLowerCase().includes(s))).slice(0, s ? 40 : 120);
  }, [board, q, allPos, pos, taken]);
  const [shots, setShots] = useState(null);
  useEffect(() => { let c = false; setShots(null); if (t.id) playerShots(t.id).then((x) => { if (!c) setShots(x || []); }); return () => { c = true; }; }, [t.id]);
  const cur = t.shot || shots?.[0]?.url || "";
  const keys = t.statKeys?.length ? t.statKeys : (t.stats || []).map((s) => (t.options || []).find((o) => o.label === s.label)?.key).filter(Boolean);
  const toggleStat = (k) => {
    const has = keys.includes(k);
    const next = has ? keys.filter((x) => x !== k) : [...keys, k].slice(-4);
    onChange({ statKeys: next });
  };
  const gl = gradeLabel(t.grade);
  return (
    <div style={{ display: "grid", gap: 8, padding: "10px 0", borderTop: "1px solid #eef2f7" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ width: 40, height: 40, borderRadius: 8, background: NAVY, color: GOLD, fontWeight: 900, fontSize: 22, display: "grid", placeItems: "center", fontStyle: "italic" }}>{n}</span>
        {t.id ? (
          <>
            {img?.head && <img src={img.head.src} alt="" style={{ width: 40, height: 40, borderRadius: 20, objectFit: "cover", background: "#eef2f7" }} />}
            <div>
              <div style={{ fontWeight: 900, fontSize: 15 }}>{t.first} {t.last}</div>
              <div style={{ fontSize: 12, color: "#5b6b84", fontWeight: 700 }}>
                {[t.pos, t.school, t.height, t.weight && `${t.weight} lbs`].filter(Boolean).join(" · ")}
                {t.posRank ? ` · #${t.posRank} ${t.pos} on the board` : ""}{gl ? ` · ${gl}` : ""}
                {t.loading ? " · loading…" : t.missing ? " · (player doc not found)" : ""}
              </div>
            </div>
            <button type="button" style={mini} onClick={() => setOpen((o) => !o)}>{open ? "Done" : "Change player"}</button>
          </>
        ) : <span style={{ fontWeight: 800, color: "#7a8597" }}>Ticket {n} — pick a player</span>}
        <span style={{ flex: 1 }} />
        {onUp && <button type="button" style={mini} onClick={onUp} title="Reveal earlier">↑</button>}
        {onDown && <button type="button" style={mini} onClick={onDown} title="Reveal later">↓</button>}
        {t.id && <button type="button" style={mini} onClick={onClear}>Clear</button>}
        {onRemove && <button type="button" style={{ ...mini, color: "#a52a1e" }} onClick={onRemove}>✕ Remove ticket</button>}
      </div>
      {(open || !t.id) && (
        <div style={{ display: "grid", gap: 6, paddingLeft: 50 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search the ${YEAR} class${allPos ? "" : ` at ${pos}`}…`} style={{ ...inp, width: 320 }} />
            <label style={{ fontSize: 12, display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" checked={allPos} onChange={(e) => setAllPos(e.target.checked)} /> Every position</label>
            {board === null && <span style={{ fontSize: 12, color: "#7a8597" }}>Loading the board…</span>}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 4, maxHeight: 240, overflowY: "auto" }}>
            {hits.map((p) => (
              <button key={p.id} type="button" onClick={() => { onPick(p); setOpen(false); setQ(""); }}
                style={{ display: "flex", alignItems: "center", gap: 8, border: "1px solid #e3e8ef", borderRadius: 8, background: "#f8fafc", padding: "5px 8px", cursor: "pointer", textAlign: "left", fontSize: 12 }}>
                {(p.logoDark || p.logo) && <img src={p.logo || p.logoDark} alt="" style={{ width: 22, height: 22, objectFit: "contain" }} />}
                <span style={{ flex: 1, minWidth: 0 }}><b>{p.First} {p.Last}</b> <span style={{ color: "#5b6b84" }}>{p.Position} · {p.School}</span></span>
                <span style={{ color: "#5b6b84", fontWeight: 800, whiteSpace: "nowrap" }}>#{p.positionRank} {p.Position} · #{p.rank}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {t.id && !open && (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12, paddingLeft: 50 }}>
          <div style={{ display: "grid", gap: 6 }}>
            <div style={{ fontSize: 11, fontWeight: 900, color: "#5b6b84" }}>ACTION SHOT (on his card) — drag it on the "card" preview, scroll to size</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              {shots === null && <span style={{ fontSize: 12, color: "#5b6b84" }}>Loading his shots…</span>}
              {shots?.length === 0 && <span style={{ fontSize: 12, color: "#8b5a00" }}>No action shots placed (Content → Photos) — his headshot is used.</span>}
              {(shots || []).map((x) => (
                <button key={x.url} type="button" onClick={() => onChange({ shot: x.url })} title="Use this shot"
                  style={{ padding: 2, borderRadius: 8, cursor: "pointer", background: "#0b1220", border: `3px solid ${cur === x.url ? UI_BLUE : "transparent"}` }}>
                  <img src={x.url} alt="" style={{ height: 70, width: 70, objectFit: "cover", objectPosition: "top", borderRadius: 5, display: "block" }} />
                </button>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12 }}>
              <label style={{ display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" checked={!!t.flip} onChange={(e) => onChange({ flip: e.target.checked })} /> Flip</label>
              Size <input type="range" min="0.4" max="2.5" step="0.02" value={t.shotScale || 1} onChange={(e) => onChange({ shotScale: Number(e.target.value) })} style={{ flex: 1 }} />
              <span style={{ width: 38 }}>{Math.round((t.shotScale || 1) * 100)}%</span>
              <button type="button" style={mini} onClick={() => onChange({ shotX: 0, shotY: 0, shotScale: 1 })}>Reset</button>
            </div>
          </div>
          <div style={{ display: "grid", gap: 6 }}>
            <div style={{ fontSize: 11, fontWeight: 900, color: "#5b6b84" }}>HIS CARD · {String(t.statsTitle || "").toUpperCase()} — pick 4 stats</div>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {(t.options || []).filter((o) => !o.zero).map((o) => {
                const on = keys.includes(o.key);
                return (
                  <button key={o.key} type="button" onClick={() => toggleStat(o.key)}
                    style={{ ...mini, fontSize: 11, background: on ? UI_BLUE : "#fff", color: on ? "#fff" : "#1d2433", borderColor: on ? UI_BLUE : "#cfd7e3" }}>
                    {o.label} <b>{o.value}</b>{o.rank ? ` #${o.rank}` : ""}
                  </button>
                );
              })}
              {!t.loading && !(t.options || []).length && <span style={{ fontSize: 12, color: "#8b5a00" }}>No ESPN season found for him.</span>}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <label style={{ fontSize: 12, display: "grid", gap: 2, flex: 1 }}>If he hits (his ceiling)
                <input value={t.comp || ""} onChange={(e) => onChange({ comp: e.target.value })} placeholder="e.g. a Puka Nacua type" style={inp} />
              </label>
              <label style={{ fontSize: 12, display: "grid", gap: 2, width: 170 }}>The odds
                <input value={t.odds || ""} onChange={(e) => onChange({ odds: e.target.value })} placeholder={t.posRank ? `#${t.posRank} ${t.pos} (board)` : "LONG SHOT"} style={inp} />
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function WordsEditor({ state, set, pos, lv }) {
  return (
    <div style={box}>
      <div style={head}>Words in the video</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 8 }}>
        <label style={{ fontSize: 12, display: "grid", gap: 2 }}>Position (header, chip, tickets)
          <input value={state.posLabel || ""} placeholder={(POSITION_NAMES[pos] || pos).toUpperCase()} onChange={(e) => set({ posLabel: e.target.value })} style={inp} />
        </label>
        <label style={{ fontSize: 12, display: "grid", gap: 2 }}>Intro — the scratched words
          <input value={state.hook || ""} placeholder="DRAFT LOTTERY" onChange={(e) => set({ hook: e.target.value })} style={inp} />
        </label>
        <label style={{ fontSize: 12, display: "grid", gap: 2 }}>Subscribe panel (ticket 1, 3…)
          <input value={state.subTitle || ""} placeholder="MORE DRAFT LOTTERIES" onChange={(e) => set({ subTitle: e.target.value })} style={inp} />
        </label>
        <label style={{ fontSize: 12, display: "grid", gap: 2 }}>…its gold line
          <input value={state.subLine || ""} placeholder="EVERY POSITION" onChange={(e) => set({ subLine: e.target.value })} style={inp} />
        </label>
      </div>
      <div style={{ fontSize: 12, color: "#5b6b84" }}>
        Run of show: Intro ({INTRO_S}s cold open over film) → each ticket: it lands covered (blank latex over his photo, name, details, grade) and sits there while you set him up — the preamble — then at its ◆ in EDIT (Plays tab → Graphics, or drag the ◆ on the timeline; auto = 10 s in) each piece is scratched off in turn (≈{REVEAL_S}s) and his card stays up while you talk → it tears away into his film (his Film Manager plays) → Which ticket hits? ({CLOSER_S}s deal-in, then hold). The ticket's film is part of its chapter.
      </div>
    </div>
  );
}

// The Script tab's reference column: each ticket's facts.
function ScriptReference({ lv }) {
  return (
    <div style={{ display: "grid", gap: 12, fontSize: 13 }}>
      {lv.tickets.map((t, i) => (
        <div key={i} style={{ display: "grid", gap: 3 }}>
          <div style={head}>Ticket {i + 1}{t.id ? ` · ${t.first} ${t.last}` : ""}</div>
          {t.id ? (
            <>
              <div style={{ color: "#46526a", fontWeight: 700 }}>{[t.pos, t.school, t.height, t.weight && `${t.weight} lbs`].filter(Boolean).join(" · ")}</div>
              <div>Board: {t.posRank ? `#${t.posRank} ${t.pos}` : "—"}{t.boardRank ? ` · #${t.boardRank} overall` : ""}{gradeLabel(t.grade) ? ` · ${gradeLabel(t.grade)}` : ""}</div>
              {t.comp && <div>If he hits: <b>{t.comp}</b></div>}
              <div style={{ color: "#46526a" }}>{t.statsTitle}: {(t.options || []).filter((o) => !o.zero).slice(0, 10).map((o) => `${o.label} ${o.value}${o.rank ? ` (#${o.rank})` : ""}`).join(" · ") || "—"}</div>
            </>
          ) : <div style={{ color: "#7a8597" }}>Not picked yet.</div>}
        </div>
      ))}
    </div>
  );
}
