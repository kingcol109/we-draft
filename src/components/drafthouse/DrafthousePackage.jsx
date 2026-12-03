// src/components/drafthouse/DrafthousePackage.jsx
//
// Admin → Videos → Packages → NFL Drafthouse (user, 2026-12-03): the NFL team
// video — Intro, Team Needs, Draft Targets, then a 7-round mock in the Draft
// Sim. Pick a team, then its tabs:
//
//   Graphics      how it looks (look.js — colors, background, fonts, the
//                 boards' / focus's / pick takeover's styles) with live
//                 previews of every screen, and the video's data:
//                   Needs   the team's needs (the sim's — labels + notes), editable
//                   Targets the team's targets WX list (nflTargets/{TEAM} —
//                           featured + list), editable: in the video or not,
//                           order, the note on his graphic, his day, featured.
//   Script        Intro / Needs / Targets (a box per target in the video) —
//                 the other packages' ScriptEditor.
//   ● Record      the teleprompter + face cam (FaceRecorder) → takes in Live
//                 Drop\{Team year}\NFL Drafthouse → the Live Editor pop-out.
//   ● Record Mock the sim + face cam together (MockRecorder) → takes in
//                 Live Drop\{Team year}\NFL Drafthouse Mock → the Live Editor.
//   Edit          the whole video (DrafthouseEdit): focus moments on targets,
//                 the pick he's on, his picks' takeovers; export the MP4.
//
// Kept in this browser per team + year: the look, the edited needs / targets,
// and the Edit tab's markers.
import { useEffect, useMemo, useRef, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../../firebase";
import { fetchNflBranding } from "../../utils/draftProfileData";
import { loadSimData, loadSimSetup, SIM_YEAR } from "../../utils/draftSim/data";
import { NEED_LABELS, needName, teamNeedList } from "../../utils/draftSim/engine";
import { NFL_TARGETS_DOC, byOrder } from "../../utils/nflTargets";
import { NFL_TEAMS } from "../../utils/coachHistory";
import { ensureFonts } from "../AdminDraftBreakdowns";
import { pickRoot, rootAccess, savedRoot } from "../../utils/film/library";
import { loadScript, scriptParts } from "../../utils/studio/script";
import ScriptEditor from "../studio/ScriptEditor";
import FaceRecorder from "../studio/FaceRecorder";
import useScriptDrop from "../studio/useScriptDrop";
import LiveEditor from "../gameReview/LiveEditor";
import { LOOK_OPTIONS, defaultLook } from "../../utils/drafthouse/look";
import { accentOf } from "../../utils/drafthouse/colors";
import { barFor, scriptSegs } from "../../utils/drafthouse/video";
import { useIconImages } from "../video/ChapterIcon";
import { loadImage } from "../AdminSideGraphics";
import WeDraftLogo from "../../assets/Logo2.png";
import { drawFrame, H, W } from "./frame";
import { loadLogo, usePlayerImages } from "./assets";
import { playerShots } from "../DraftCardGraphic";
import MockRecorder from "./MockRecorder";
import DrafthouseEdit from "./DrafthouseEdit";
import { UI_BLUE, btn, mini, head, box } from "./ui";

const YEAR = SIM_YEAR;
const inp = { border: "1px solid #cfd7e3", borderRadius: 6, padding: "4px 7px", fontSize: 13, fontFamily: "inherit" };
const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
const URGENT = NEED_LABELS.filter((l) => l !== "Set" && l !== "Crowded Room");

export default function DrafthousePackage() {
  const [team, setTeam] = useState(() => load("wd.drafthouse.team") || "");
  const [branding, setBranding] = useState({});
  useEffect(() => { fetchNflBranding().then(setBranding).catch(() => {}); ensureFonts(); }, []);
  useEffect(() => save("wd.drafthouse.team", team), [team]);
  const name = (abbr) => { const b = branding[abbr] || {}; return [b.City, b.Team].filter(Boolean).join(" ") || NFL_TEAMS[abbr] || abbr; };
  if (team) return <Package key={team} team={team} brand={branding[team] || {}} teamName={name(team)} onBack={() => setTeam("")} />;
  const teams = Object.keys(NFL_TEAMS).sort((a, b) => name(a).localeCompare(name(b)));
  return (
    <div style={{ display: "grid", gap: 12, maxWidth: 1100 }}>
      <div style={box}>
        <div style={{ fontSize: 20, fontWeight: 900 }}>NFL Drafthouse</div>
        <div style={{ fontSize: 14, color: "#46526a", lineHeight: 1.5 }}>
          The NFL team video: the intro, team needs and draft targets (scripted, on camera), then a 7-round mock in the Draft Sim recorded live with your face cam. Pick a team.
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 8 }}>
        {teams.map((t) => {
          const b = branding[t] || {};
          const st = load(`wd.drafthouse2.${t}.${YEAR}`);
          return (
            <button key={t} onClick={() => setTeam(t)} style={{ display: "flex", alignItems: "center", gap: 10, border: "1px solid #e3e8ef", borderRadius: 10, background: "#fff", padding: "8px 10px", cursor: "pointer", textAlign: "left" }}>
              {b.Logo1 && <img src={b.Logo1} alt="" style={{ width: 30, height: 30, objectFit: "contain" }} />}
              <span style={{ fontWeight: 800, fontSize: 13, flex: 1 }}>{name(t)}</span>
              {st && <span title="Started" style={{ width: 8, height: 8, borderRadius: 99, background: "#15803d" }} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Package({ team, brand, teamName, onBack }) {
  const storeKey = `wd.drafthouse2.${team}.${YEAR}`;
  const stored = useMemo(() => load(storeKey) || {}, [storeKey]);
  const [tab, setTab] = useState("graphics");
  const [look, setLook] = useState(() => ({ ...defaultLook(brand), ...(stored.look || {}) }));
  useEffect(() => { if (!stored.look && brand.Color1) setLook((l) => ({ ...l, ...defaultLook(brand) })); }, [brand.Color1]); // eslint-disable-line react-hooks/exhaustive-deps
  const [needsEdit, setNeedsEdit] = useState(stored.needs || null);
  const [targetsEdit, setTargetsEdit] = useState(stored.targets || null);
  const [marks, setMarks] = useState(stored.marks || {}); // the Edit tab's { focus, clocks, picks }
  useEffect(() => { save(storeKey, { look, needs: needsEdit, targets: targetsEdit, marks }); }, [storeKey, look, needsEdit, targetsEdit, marks]);

  // ── The data: the sim's needs + board, the draft order, the targets list ──
  const [sim, setSim] = useState(null);
  const [order, setOrder] = useState([]);
  const [wx, setWx] = useState(undefined);
  const [logo, setLogo] = useState(null);
  useEffect(() => {
    let live = true;
    loadSimData(YEAR).then((d) => live && setSim(d)).catch(() => live && setSim({ board: [], needs: {} }));
    loadSimSetup(YEAR).then((s) => live && setOrder(s.order || [])).catch(() => {});
    getDoc(doc(db, NFL_TARGETS_DOC, team)).then((x) => live && setWx(x.exists() ? x.data() : null)).catch(() => live && setWx(null));
    return () => { live = false; };
  }, [team]);
  useEffect(() => { loadLogo(brand.LogoDark || brand.Logo1).then(setLogo); }, [brand.LogoDark, brand.Logo1]);
  const [siteLogo, setSiteLogo] = useState(null); // the We-Draft.com logo (under the panel when the progress bar is off)
  useEffect(() => { loadImage(WeDraftLogo).then(setSiteLogo); }, []);
  const byId = useMemo(() => Object.fromEntries((sim?.board || []).map((p) => [p.id, p])), [sim]);

  const needsDefault = useMemo(() => {
    if (!sim) return [];
    return teamNeedList({ needs: { [team]: sim.needs?.[team] || {} }, needFilled: {} }, team)
      .map((n) => ({ key: n.key, name: needName(n.key), label: n.labels[0], note: n.note || "", on: true }));
  }, [sim, team]);
  const needs = needsEdit || needsDefault;
  const targetsDefault = useMemo(() => {
    if (wx === undefined) return [];
    const ent = (e, featured, i) => ({ id: e.id, first: e.first || "", last: e.last || "", pos: e.pos || "", school: e.school || "", note: e.note || "", day: e.day || null, shot: e.shot || "", featured, on: featured || i < 5 });
    return [...byOrder(wx?.featured).map((e, i) => ent(e, true, i)), ...byOrder(wx?.list).map((e, i) => ent(e, false, i))];
  }, [wx]);
  const targets = useMemo(() => (targetsEdit || targetsDefault).map((p) => {
    const pl = byId[p.id] || {};
    // His We-Draft.com grades + measurements (the sim's board) for his focus graphic.
    return { ...p, logo: p.logo || pl.logoDark || pl.logo || "", grade: pl.avg ?? null, gradeCount: pl.count || 0, boardRank: pl.rank || null, posRank: pl.positionRank || null, classRank: pl.cr ?? null,
      strengths: pl.strengths || [], weaknesses: pl.weaknesses || [], height: pl.height || null, weight: pl.weight || null };
  }), [targetsEdit, targetsDefault, byId]);
  const targetsOn = useMemo(() => targets.filter((p) => p.on !== false).map((p, i) => ({ ...p, rank: i + 1 })), [targets]);

  // The picks the team holds: { o, r, n, via }.
  const picksHeld = useMemo(() => {
    const rounds = {};
    [...order].sort((a, b) => a.Pick - b.Pick).forEach((p) => { (rounds[p.Round] = rounds[p.Round] || []).push(p); });
    return order.filter((p) => (p.Traded || p.Team) === team).sort((a, b) => a.Pick - b.Pick)
      .map((p) => ({ o: p.Pick, r: p.Round, n: rounds[p.Round].findIndex((x) => x.Pick === p.Pick) + 1, via: p.Traded ? p.Team : null }));
  }, [order, team]);

  const wantCard = look.focus === "card" || look.takeover === "card";
  const teamInfo = useMemo(() => ({ abbr: team, name: teamName, logo, logoUrl: brand.LogoDark || brand.Logo1 || "" }), [team, teamName, logo, brand.LogoDark, brand.Logo1]);

  // ── Script + takes (the other packages' pieces) ──
  const bd = useMemo(() => ({ playerId: `drafthouse-${team.toLowerCase()}-${YEAR}`, mode: "drafthouse", first: teamName, last: String(YEAR) }), [team, teamName]);
  const who = useMemo(() => ({ key: `wd_${bd.playerId}`, name: `${bd.first} ${bd.last}` }), [bd]);
  const segs = useMemo(() => scriptSegs(targetsOn), [targetsOn]);
  const parts = useMemo(() => segs.flatMap((seg) => scriptParts(seg, bd).map((x) => ({ id: x.id, seg: seg.key, segLabel: seg.label, label: x.label }))), [segs, bd]);
  const partOrder = useMemo(() => parts.map((x) => x.id), [parts]);
  const partSeg = useMemo(() => Object.fromEntries(parts.map((x) => [x.id, x.seg])), [parts]);
  const [scriptTxt, setScriptTxt] = useState(null);
  useEffect(() => {
    if (tab === "script") return undefined;
    let c = false;
    loadScript(bd).then((r) => { if (!c) setScriptTxt(r.text || {}); }).catch(() => {});
    return () => { c = true; };
  }, [tab, bd]);
  const [root, setRoot] = useState(null);
  const [access, setAccess] = useState("none");
  useEffect(() => {
    let c = false;
    savedRoot().then(async (h) => { if (h && !c) { setRoot(h); setAccess(await rootAccess(h)); } });
    return () => { c = true; };
  }, []);
  const [msg, setMsg] = useState("");
  const allowFolder = async () => {
    try {
      if (root) { setAccess(await rootAccess(root, true)); return; }
      const h = await pickRoot();
      setRoot(h);
      setAccess(await rootAccess(h, true));
    } catch (e) { if (e.name !== "AbortError") setMsg(e.message); }
  };
  const talkDrop = useScriptDrop({ root, access, who, mode: "drafthouse", order: partOrder });
  const mockDrop = useScriptDrop({ root, access, who, mode: "drafthousemock", order: ["mock"] });
  const [seen, setSeen] = useState({});
  const [recOn, setRecOn] = useState(false);
  const [liveOpen, setLiveOpen] = useState(null); // "talk" | "mock"
  const [redoReq, setRedoReq] = useState(null);
  const [mockRedo, setMockRedo] = useState(null);
  const go = (k) => { setSeen((x) => ({ ...x, [k]: true })); setTab(k); };
  const rerecordTalk = (clip) => { setRedoReq({ part: clip.part ?? clip.playId, clipId: clip.id, at: Date.now() }); go("record"); window.focus(); };
  const rerecordMock = (clip) => { setMockRedo({ clipId: clip.id, at: Date.now() }); go("mock"); window.focus(); };
  const recorded = useMemo(() => {
    const o = {};
    (talkDrop.edit?.clips || []).forEach((c) => { const s = partSeg[c.part ?? c.playId]; if (s) o[s] = true; });
    return o;
  }, [talkDrop.edit, partSeg]);

  const TABS = [["graphics", "Graphics"], ["script", "Script"], ["record", "● Record"], ["mock", "● Record Mock"], ["edit", "Edit"]];
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <button onClick={onBack} style={btn(false)}>← Teams</button>
        {brand.Logo1 && <img src={brand.Logo1} alt="" style={{ width: 34, height: 34, objectFit: "contain" }} />}
        <div style={{ fontSize: 20, fontWeight: 900 }}>NFL Drafthouse · {teamName} · {YEAR}</div>
        <div style={{ display: "flex", gap: 4, background: "#eef2f7", borderRadius: 10, padding: 4, marginLeft: 12 }}>
          {TABS.map(([k, l]) => (
            <button key={k} type="button" onClick={() => go(k)}
              style={{ border: "none", borderRadius: 8, padding: "6px 14px", fontWeight: 900, fontSize: 13, cursor: "pointer", background: tab === k ? (k === "record" || k === "mock" ? "#d92d20" : UI_BLUE) : "transparent", color: tab === k ? "#fff" : "#1d2433" }}>{l}</button>
          ))}
        </div>
      </div>
      {msg && <div style={{ fontSize: 13, color: "#a52a1e" }}>{msg}</div>}

      {tab === "graphics" && (
        <GraphicsTab look={look} setLook={setLook} brand={brand} team={teamInfo} year={YEAR} needs={needs} setNeeds={setNeedsEdit} needsEdited={!!needsEdit} resetNeeds={() => setNeedsEdit(null)}
          targets={targets} setTargets={(l) => setTargetsEdit(l.map(stripBoard))} targetsEdited={!!targetsEdit} resetTargets={() => setTargetsEdit(null)} targetsOn={targetsOn}
          board={sim?.board || []} picksHeld={picksHeld} wantCard={wantCard} wxMissing={wx === null} siteLogo={siteLogo} barStore={marks.bar} />
      )}
      {tab === "script" && (
        <ScriptEditor bd={bd} segs={segs} recorded={recorded}
          reference={<Reference needs={needs} targets={targetsOn} picksHeld={picksHeld} />} />
      )}
      {(seen.record || tab === "record") && (
        <div style={{ display: tab === "record" ? "block" : "none" }}>
          <FaceRecorder bd={bd} drop={talkDrop} access={access} onAllowFolder={allowFolder} parts={parts} text={scriptTxt || {}}
            active={tab === "record"} redoReq={redoReq} onRecording={setRecOn} liveOpen={liveOpen === "talk"} onOpenEditor={() => setLiveOpen("talk")} />
        </div>
      )}
      {(seen.mock || tab === "mock") && (
        <div style={{ display: tab === "mock" ? "block" : "none" }}>
          <MockRecorder team={team} year={YEAR} who={who} drop={mockDrop} access={access} onAllowFolder={allowFolder}
            active={tab === "mock"} redoReq={mockRedo} onRecording={setRecOn} onOpenEditor={() => setLiveOpen("mock")} />
        </div>
      )}
      {liveOpen === "talk" && (
        <LiveEditor faceOnly drop={talkDrop} who={who} recording={recOn} onRerecord={rerecordTalk}
          onClose={(why) => { setLiveOpen(null); if (why === "blocked") setMsg("The pop-up was blocked — allow pop-ups for this site, then ✂ Live Editor again."); }} />
      )}
      {liveOpen === "mock" && (
        <LiveEditor drop={mockDrop} who={who} recording={recOn} onRerecord={rerecordMock}
          onClose={(why) => { setLiveOpen(null); if (why === "blocked") setMsg("The pop-up was blocked — allow pop-ups for this site, then ✂ Live Editor again."); }} />
      )}
      {(seen.edit || tab === "edit") && (
        <div style={{ display: tab === "edit" ? "block" : "none" }}>
          <DrafthouseEdit active={tab === "edit"} look={look} team={teamInfo} year={YEAR} needs={needs} targets={targetsOn} picksHeld={picksHeld} byId={byId}
            talkDrop={talkDrop} mockDrop={mockDrop} partSeg={partSeg} marks={marks} setMarks={setMarks} wantCard={wantCard} siteLogo={siteLogo}
            access={access} onAllowFolder={allowFolder} onOpenEditor={(k) => setLiveOpen(k)} />
        </div>
      )}
    </div>
  );
}

function Reference({ needs, targets, picksHeld }) {
  return (
    <div style={{ display: "grid", gap: 10, fontSize: 13 }}>
      <div><div style={head}>Picks</div>{picksHeld.map((p) => <div key={p.o}>Round {p.r} · #{p.o}{p.via ? ` (via ${p.via})` : ""}</div>)}</div>
      <div><div style={head}>Needs</div>{needs.filter((n) => n.on !== false).map((n, i) => <div key={n.key || i}><b>{i + 1}. {n.name}</b> — {n.label}{n.note ? ` · ${n.note}` : ""}</div>)}</div>
      <div><div style={head}>Targets</div>{targets.map((p) => <div key={p.id} style={{ marginBottom: 4 }}><b>{p.first} {p.last}</b> {p.pos}, {p.school}{p.day ? ` · Day ${p.day}` : ""}{p.note ? <div style={{ color: "#46526a" }}>{p.note}</div> : null}</div>)}</div>
    </div>
  );
}

// ── Graphics: the look, the previews, the needs and targets ──
const SCREENS = [["intro", "Intro"], ["needs", "Needs"], ["targets", "Targets"], ["focus", "Player focus"], ["mock", "Mock frame"], ["takeover", "Pick takeover"]];
const ANIMATED = { focus: 4, mock: 3, takeover: 6 };
const PREVIEW_SPANS = [{ key: "intro", a: 0, b: 25 }, { key: "needs", a: 25, b: 130 }, { key: "targets", a: 130, b: 330 }, { key: "mock", a: 330, b: 900 }];
const PREVIEW_AT = { intro: 5, needs: 70, targets: 220, mock: 330 }; // where each preview sits on the bar

function placeholder(ctx, b, label, c = "#1d2a40") {
  if (!b || b.w <= 0) return;
  const g = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
  g.addColorStop(0, c); g.addColorStop(1, "#0b1220");
  ctx.fillStyle = g;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.font = `700 ${Math.max(16, Math.min(40, b.w / 14))}px Arial`;
  ctx.textAlign = "center";
  ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2);
  ctx.textAlign = "left";
}

function GraphicsTab({ look, setLook, brand, team, year, needs, setNeeds, needsEdited, resetNeeds, targets, setTargets, targetsEdited, resetTargets, targetsOn, board, picksHeld, wantCard, wxMissing, siteLogo, barStore }) {
  const [screen, setScreen] = useState("targets");
  const [focusId, setFocusId] = useState("");
  const [k, setK] = useState(2);
  const [playing, setPlaying] = useState(false);
  const fp = targetsOn.find((p) => p.id === focusId) || targetsOn[0] || null;
  const imgs = usePlayerImages(targetsOn, { year, withCard: wantCard });
  const canvasRef = useRef(null);
  const overlay = useMemo(() => { const c = document.createElement("canvas"); c.width = W; c.height = H; return c; }, []);
  const len = ANIMATED[screen] || 0;
  // The progress bar as it'd sit in a ~15-minute video (the Edit tab's choices).
  const barBase = useMemo(() => barFor(PREVIEW_SPANS, 900, barStore || {}), [barStore]);
  const iconImgs = useIconImages(barBase.icons);
  const kRef = useRef(k);
  kRef.current = k;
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
  useEffect(() => { setK(screen === "takeover" ? 2.5 : screen === "focus" ? 1.5 : screen === "mock" ? 2.6 : 0); setPlaying(false); }, [screen]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    const sample = targetsOn[1] || targetsOn[0];
    const mine = picksHeld[0];
    const section = screen === "focus" ? "targets" : screen === "takeover" ? "mock" : screen;
    const st = {
      t: (PREVIEW_AT[section] || 0) + k, section, since: screen === "mock" ? k : 9, fromIntro: false, look, team, year, siteLogo, bar: { ...barBase, images: iconImgs },
      needs, targets: targetsOn, imgs, picksHeld,
      focus: screen === "focus" ? { u: Math.min(1, k / 0.7), v: Math.max(0, (k - 3.45) / 0.55) } : null,
      focusTarget: screen === "focus" ? fp : null,
      clock: mine ? { pick: mine, onClock: true, made: false } : null,
      haul: screen === "takeover" || screen === "mock" ? (sample && picksHeld[0] ? [{ ...picksHeld[0], pos: sample.pos, name: `${sample.first} ${sample.last}` }] : []) : [],
      needsLeft: needs.filter((n) => n.on !== false).slice(0, 4).map((n) => n.name),
      targetsLeft: targetsOn.slice(2),
      takeover: screen === "takeover" && fp && mine ? { pick: { ...mine, pid: fp.id, first: fp.first, last: fp.last, pos: fp.pos, school: fp.school }, k, dur: look.takeoverSecs || 6 } : null,
    };
    const octx = overlay.getContext("2d");
    const boxes = drawFrame(octx, st);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    if (boxes.FILM) placeholder(ctx, boxes.FILM, "THE DRAFT SIM (recorded)", "#22304a");
    ctx.drawImage(overlay, 0, 0);
    placeholder(ctx, boxes.FACE, "FACE CAM", "#3a2f4a");
  });

  const set = (key, v) => setLook((l) => ({ ...l, [key]: v }));
  const updTarget = (id, patch) => setTargets(targets.map((x) => stripBoard(x.id === id ? { ...x, ...patch } : x)));
  const shotOn = (screen === "focus" || screen === "takeover") && !!fp;
  const drag = useRef(null);
  const toCanvas = (e) => { const r = e.currentTarget.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }; };
  // The takeover draws him bigger than the focus does: a drag there moves him by its scale.
  const dragK = screen === "takeover" ? 1000 / (810 * 0.97) : 1;
  const onDown = (e) => { if (!shotOn) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { at: toCanvas(e), x: fp.shotX || 0, y: fp.shotY || 0 }; };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const c = toCanvas(e);
    updTarget(fp.id, { shotX: Math.round(d.x + (c.x - d.at.x) / dragK), shotY: Math.round(d.y + (c.y - d.at.y) / dragK) });
  };
  const onUp = () => { drag.current = null; };
  const fpRef = useRef(fp);
  fpRef.current = fp;
  const updRef = useRef(updTarget);
  updRef.current = updTarget;
  useEffect(() => {
    const canvasEl = canvasRef.current;
    if (!canvasEl || !shotOn) return undefined;
    const wheel = (e) => { e.preventDefault(); const f = fpRef.current; updRef.current(f.id, { shotScale: Math.max(0.5, Math.min(2.2, Math.round(((f.shotScale || 1) * (e.deltaY < 0 ? 1.05 : 1 / 1.05)) * 100) / 100)) }); };
    canvasEl.addEventListener("wheel", wheel, { passive: false });
    return () => canvasEl.removeEventListener("wheel", wheel);
  }, [shotOn]);
  const resetColors = () => setLook((l) => ({ ...l, c1: brand.Color1 || l.c1, c2: brand.Color2 || l.c2, accent: accentOf({ c1: brand.Color1, c2: brand.Color2 }) }));
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 360px", gap: 12, alignItems: "start" }}>
        <div style={{ display: "grid", gap: 8 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {SCREENS.map(([key, l]) => <button key={key} onClick={() => setScreen(key)} style={btn(screen === key)}>{l}</button>)}
          </div>
          <canvas ref={canvasRef} width={W} height={H} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            style={{ width: "100%", aspectRatio: "16 / 9", borderRadius: 10, background: "#000", cursor: shotOn ? "grab" : "default", touchAction: shotOn ? "none" : "auto" }} />
          {len > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button onClick={() => { if (k >= len - 0.01) setK(0); setPlaying((p) => !p); }} style={btn(true)}>{playing ? "❚❚" : "▶ Play the animation"}</button>
              <input type="range" min="0" max={len} step="0.02" value={k} onChange={(e) => { setPlaying(false); setK(Number(e.target.value)); }} style={{ flex: 1 }} />
              <span style={{ fontSize: 12, width: 40 }}>{k.toFixed(1)} s</span>
            </div>
          )}
          {(screen === "focus" || screen === "takeover") && (
            <label style={{ fontSize: 13, display: "flex", gap: 8, alignItems: "center" }}>Player
              <select value={fp?.id || ""} onChange={(e) => setFocusId(e.target.value)} style={inp}>
                {targetsOn.map((p) => <option key={p.id} value={p.id}>{p.first} {p.last}</option>)}
              </select>
            </label>
          )}
          {shotOn && <ShotPicker p={fp} img={imgs[fp.id]} onChange={(patch) => updTarget(fp.id, patch)} />}
        </div>

        <div style={box}>
          <div style={head}>The look</div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            {[["c1", "Main"], ["c2", "Second"], ["accent", "Accent"]].map(([key, l]) => (
              <label key={key} style={{ fontSize: 12, display: "grid", justifyItems: "center", gap: 2 }}>
                <input type="color" value={look[key]} onChange={(e) => set(key, e.target.value)} style={{ width: 44, height: 30, border: "none", background: "none" }} />{l}
              </label>
            ))}
            <button onClick={resetColors} style={mini}>Team colors</button>
          </div>
          {Object.entries(LOOK_OPTIONS).map(([key, o]) => (
            <label key={key} style={{ fontSize: 13, display: "grid", gap: 3 }}>
              <span style={{ fontWeight: 800 }}>{o.label}</span>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {o.options.map(([v, l]) => <button key={v} type="button" onClick={() => set(key, v)} style={{ ...mini, background: look[key] === v ? UI_BLUE : "#fff", color: look[key] === v ? "#fff" : "#1d2433" }}>{l}</button>)}
              </div>
            </label>
          ))}
          <label style={{ fontSize: 13, display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={!!look.watermark} onChange={(e) => set("watermark", e.target.checked)} /> Team logo watermark</label>
          <label style={{ fontSize: 13, display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={!!look.flash} onChange={(e) => set("flash", e.target.checked)} /> Flash as the pick lands</label>
          <label style={{ fontSize: 13, display: "grid", gap: 3 }}><span style={{ fontWeight: 800 }}>Pick takeover words</span>
            <input value={look.kicker || ""} onChange={(e) => set("kicker", e.target.value)} style={inp} /></label>
          <label style={{ fontSize: 13, display: "flex", gap: 8, alignItems: "center" }}>Takeover length
            <input type="range" min="3" max="12" step="0.5" value={look.takeoverSecs || 6} onChange={(e) => set("takeoverSecs", Number(e.target.value))} /> {look.takeoverSecs || 6} s</label>
        </div>
      </div>

      <NeedsEditor needs={needs} setNeeds={setNeeds} edited={needsEdited} reset={resetNeeds} />
      <TargetsEditor targets={targets} setTargets={setTargets} edited={targetsEdited} reset={resetTargets} board={board} wxMissing={wxMissing} />
    </div>
  );
}

// The fields merged in from the sim's board (never stored with the edited list — they'd go stale).
const BOARD_FIELDS = ["grade", "gradeCount", "boardRank", "posRank", "classRank", "strengths", "weaknesses", "height", "weight"];
const stripBoard = (p) => { const x = { ...p }; BOARD_FIELDS.forEach((k) => delete x[k]); return x; };

// His action shot on his focus graphic + pick takeover (user, 2026-12-03: "let user pick which action
// shot and move it or make it bigger"): his placed shots (Content → Photos), the size, drag on the preview.
function ShotPicker({ p, img, onChange }) {
  const [shots, setShots] = useState(null);
  useEffect(() => { let c = false; setShots(null); playerShots(p.id).then((x) => { if (!c) setShots(x || []); }); return () => { c = true; }; }, [p.id]);
  const cur = p.shot || shots?.[0]?.url || "";
  return (
    <div style={{ ...box, gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={head}>{p.first} {p.last}&apos;s action shot</div>
        <span style={{ fontSize: 12, color: "#5b6b84" }}>Drag him on the preview to move him · scroll on it to size him</span>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {shots === null && <span style={{ fontSize: 12, color: "#5b6b84" }}>Loading his shots…</span>}
        {shots?.length === 0 && <span style={{ fontSize: 12, color: "#8b5a00" }}>No action shots placed for him (Content → Photos), so his headshot is used.</span>}
        {(shots || []).map((x) => (
          <button key={x.url} type="button" onClick={() => onChange({ shot: x.url })} title="Use this shot"
            style={{ padding: 2, borderRadius: 8, cursor: "pointer", background: "#0b1220", border: `3px solid ${cur === x.url ? UI_BLUE : "transparent"}` }}>
            <img src={x.url} alt="" style={{ height: 84, width: 84, objectFit: "cover", objectPosition: "top", borderRadius: 5, display: "block" }} />
          </button>
        ))}
        {img && !img.photo && shots?.length > 0 && <span style={{ fontSize: 12, color: "#5b6b84" }}>Cutting it out…</span>}
      </div>
      <label style={{ fontSize: 13, display: "flex", gap: 8, alignItems: "center" }}>Size
        <input type="range" min="0.5" max="2.2" step="0.02" value={p.shotScale || 1} onChange={(e) => onChange({ shotScale: Number(e.target.value) })} style={{ flex: 1 }} />
        <span style={{ width: 44 }}>{Math.round((p.shotScale || 1) * 100)}%</span>
        <button type="button" onClick={() => onChange({ shotScale: 1, shotX: 0, shotY: 0 })} style={mini}>Reset size + spot</button>
      </label>
    </div>
  );
}

const moveIn = (list, i, d) => { const j = i + d; if (j < 0 || j >= list.length) return list; const x = [...list]; [x[i], x[j]] = [x[j], x[i]]; return x; };

function NeedsEditor({ needs, setNeeds, edited, reset }) {
  const upd = (i, patch) => setNeeds(needs.map((n, j) => (j === i ? { ...n, ...patch } : n)));
  return (
    <div style={box}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={head}>Team needs on the board</div>
        <span style={{ fontSize: 12, color: "#5b6b84" }}>{edited ? "Edited here" : "From the team's needs (Draft Sim)"}</span>
        {edited && <button onClick={reset} style={mini}>Reset to the team&apos;s needs</button>}
        <button onClick={() => setNeeds([...needs, { key: `x${Date.now()}`, name: "New need", label: "Upgrade Wanted", note: "", on: true }])} style={{ ...mini, marginLeft: "auto" }}>+ Add a need</button>
      </div>
      {needs.map((n, i) => (
        <div key={n.key || i} style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 0", borderTop: "1px solid #eef2f7", opacity: n.on === false ? 0.5 : 1 }}>
          <input type="checkbox" checked={n.on !== false} onChange={(e) => upd(i, { on: e.target.checked })} title="On the board" />
          <span style={{ width: 22, fontWeight: 900, color: "#5b6b84" }}>{i + 1}</span>
          <input value={n.name} onChange={(e) => upd(i, { name: e.target.value })} style={{ ...inp, width: 170, fontWeight: 800 }} />
          <select value={n.label} onChange={(e) => upd(i, { label: e.target.value })} style={inp}>{URGENT.map((l) => <option key={l}>{l}</option>)}</select>
          <input value={n.note} placeholder="Note on the board (optional)" onChange={(e) => upd(i, { note: e.target.value })} style={{ ...inp, flex: 1 }} />
          <button onClick={() => setNeeds(moveIn(needs, i, -1))} style={mini}>↑</button>
          <button onClick={() => setNeeds(moveIn(needs, i, 1))} style={mini}>↓</button>
          <button onClick={() => setNeeds(needs.filter((_, j) => j !== i))} style={{ ...mini, color: "#a52a1e" }}>✕</button>
        </div>
      ))}
    </div>
  );
}

function TargetsEditor({ targets, setTargets, edited, reset, board, wxMissing }) {
  const upd = (i, patch) => setTargets(targets.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const [q, setQ] = useState("");
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    return board.filter((p) => `${p.First} ${p.Last}`.toLowerCase().includes(s) && !targets.some((t) => t.id === p.id)).slice(0, 8);
  }, [q, board, targets]);
  const add = (p) => { setTargets([...targets, { id: p.id, first: p.First, last: p.Last, pos: p.Position, school: p.School, note: "", day: null, shot: "", featured: false, on: true }]); setQ(""); };
  const onCount = targets.filter((p) => p.on !== false).length;
  return (
    <div style={box}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={head}>Draft targets</div>
        <span style={{ fontSize: 12, color: "#5b6b84" }}>{edited ? "Edited here" : wxMissing ? "No targets WX list for this team yet — add players below" : "From the team's targets WX page"} · {onCount} in the video (the board shows 10 at most)</span>
        {edited && <button onClick={reset} style={mini}>Reset to the WX page</button>}
        <div style={{ marginLeft: "auto", position: "relative" }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="+ Add a player from the class…" style={{ ...inp, width: 260 }} />
          {hits.length > 0 && (
            <div style={{ position: "absolute", right: 0, top: "100%", zIndex: 5, background: "#fff", border: "1px solid #cfd7e3", borderRadius: 8, boxShadow: "0 8px 20px rgba(0,0,0,0.12)", width: 300 }}>
              {hits.map((p) => <button key={p.id} onClick={() => add(p)} style={{ display: "block", width: "100%", textAlign: "left", border: "none", background: "none", padding: "6px 10px", cursor: "pointer", fontSize: 13 }}><b>{p.First} {p.Last}</b> {p.Position} · {p.School}</button>)}
            </div>
          )}
        </div>
      </div>
      {targets.map((p, i) => (
        <div key={p.id} style={{ display: "grid", gridTemplateColumns: "auto auto 1fr auto", gap: 8, alignItems: "start", padding: "6px 0", borderTop: "1px solid #eef2f7", opacity: p.on === false ? 0.5 : 1 }}>
          <input type="checkbox" checked={p.on !== false} onChange={(e) => upd(i, { on: e.target.checked })} title="In the video" style={{ marginTop: 6 }} />
          <div style={{ width: 230 }}>
            <div style={{ fontWeight: 900 }}>{p.first} {p.last}</div>
            <div style={{ fontSize: 12, color: "#5b6b84" }}>{p.pos} · {p.school}</div>
          </div>
          <textarea value={p.note} placeholder="Your notes on him (script reference only, never on screen)" onChange={(e) => upd(i, { note: e.target.value })} rows={2} style={{ ...inp, resize: "vertical" }} />
          <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end", maxWidth: 260 }}>
            <label style={{ fontSize: 12, display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" checked={!!p.featured} onChange={(e) => upd(i, { featured: e.target.checked })} /> Featured</label>
            <select value={p.day || ""} onChange={(e) => upd(i, { day: e.target.value ? Number(e.target.value) : null })} style={{ ...inp, fontSize: 12 }}>
              <option value="">No day</option><option value="1">Day 1</option><option value="2">Day 2</option><option value="3">Day 3</option>
            </select>
            <button onClick={() => setTargets(moveIn(targets, i, -1))} style={mini}>↑</button>
            <button onClick={() => setTargets(moveIn(targets, i, 1))} style={mini}>↓</button>
            <button onClick={() => setTargets(targets.filter((_, j) => j !== i))} style={{ ...mini, color: "#a52a1e" }}>✕</button>
          </div>
        </div>
      ))}
    </div>
  );
}
