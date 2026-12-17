// src/components/simAdmin/Sim3DPlay.jsx — play the sim in 3D (Admin → Football Sim → 3D → Play), with the 2D sim's
// controls (src/pages/SimPage.js):
//   Space        snap · then pull it (zone read) / pitch when you can
//   Mouse        QB: where his eyes / chest point. Ball carrier: intent (direction = where, distance = how hard)
//   Left button  QB: press = aim at the spot under the cursor, keep holding = more arc (Bullet → Lofted), move the mouse
//                while holding to move the spot (lead him), release = throw · Esc lets go without throwing (throwAim.js)
//   W A S D      QB: move his feet. Ball carrier: W bursts, A / D hard cuts
//   C playbook · Z / X hold (or the buttons) = offense / defense play art · R re-spot · P pause · right-drag camera · wheel zoom
//
// Drive sim (user, 2026-12-16: "the drive simulator is bad — it should have a play selection menu and down and distance
// … a play art button like 2D … the throw feedback pop up … the UI closer to Draft Sim"): a drive keeps the chains
// (src/sim/drive.js); after every whistle the playbook (PlayBook3D.jsx) comes up with the result, you call the next
// play, Space snaps it. Free play re-spots the same call on its own. The 2D engine runs every play exactly as in 2D;
// the 3D bodies follow it frame by frame (anim/animator.js Animator + LiveStates).
//
// Throwing: the spot under the cursor is the target, and it follows the cursor while you hold, so you can lead a man
// (a deep ball is in the air 2–3 s); his run to where he'll be when it lands is drawn (drawLead). In the pocket the
// camera rises a little so the deep field has room to aim. The throw card (the 2D meter's read, throwFeedback.js) pops
// up while you hold and stays through the result: arc, who it's for, placement, window, pressure — then where it got
// to him and how far the QB missed his spot (his accuracy, pressure, across the body).
import { useCallback, useEffect, useRef, useState } from "react";
import { Animator, LiveStates, grabFrame, assignmentsOf, eventInfo, newEngine, toSim, toScene, DT } from "../../sim/anim/animator";
import { newDrive, applyResult, downLabel, spotLabel, driveSummary } from "../../sim/drive";
import { OFFENSE_PLAYS, FORMATIONS } from "../../sim/playbook";
import { throwFeedback, placementZone } from "../../sim/throwFeedback";
import { ART, DEF_ART } from "../../sim/render";
import { defenseFor, defenseLabel } from "./PlayCall";
import { bodiesOf } from "../../sim/anim/style";
import { drawWorld, BodiesSwitch } from "./sim3dDraw";
import { drawArt3D, ROUTE_COLORS } from "./playArt";
import { aimPoint, previewArc, holdInfo, drawAim, flightFraming, leadFor, drawLead } from "./throwAim";
import PlayBook3D, { SIM3D_CSS, GOLD, BLUE, INK, LINE, MUTED, SOFT, BEBAS } from "./PlayBook3D";

const BODY = "Arial, sans-serif";
const VIEWS = {
  qb: { label: "Behind the QB", yaw: 180, pitch: 20, dist: 30, ahead: 9, onQB: true },
  broadcast: { label: "Broadcast", yaw: -90, pitch: 24, dist: 38, ahead: 3 },
  high: { label: "High", yaw: 200, pitch: 48, dist: 34, ahead: 6 },
};
// in the pocket on a pass, the camera rises and backs off a little so the deep field has pixels to aim at. The
// behind-the-QB view is framed on the QB himself (not the ball) until the ball leaves him, so he is always on screen.
const POCKET = { pitch: 6, dist: 4, ahead: 3 };
const QB_FEET_MAX = 0.86; // the QB's feet never lower than this on screen (share of the height): the camera backs off
const NEXT_SNAP = 2.4;  // s after the whistle: free play re-spots
const MENU_AT = 1.7;    // s after the whistle: the playbook comes up (drive)
const TONE = { good: "#4ade80", ok: GOLD, bad: "#f87171" };
const tool = (on) => ({ border: `1px solid ${on ? GOLD : LINE}`, background: on ? "rgba(246,162,29,.14)" : "#0a1120", color: on ? GOLD : SOFT, borderRadius: 999,
  padding: "7px 13px", font: `900 11px ${BODY}`, letterSpacing: ".07em", textTransform: "uppercase", cursor: "pointer" });
const chip = (on) => ({ ...tool(on), padding: "4px 10px" });
const resultText = (r) => (r ? `${String(r.type).replace(/_/g, " ")}${Number.isFinite(r.yards) && Math.round(r.yards) ? ` ${r.yards > 0 ? "+" : ""}${Math.round(r.yards)}` : ""}` : "");

export default function Sim3DPlay({ lib, call, onCall }) {
  const canvasRef = useRef(null);
  const rootRef = useRef(null);
  const [full, setFull] = useState(false);    // full screen: just the game (the Fullscreen API, else a fixed overlay)
  const fullRef = useRef(full); fullRef.current = full;
  const [view, setView] = useState("qb");
  const [hud, setHud] = useState({ state: "PRE_SNAP", msg: "" });
  const [dh, setDh] = useState(null);         // the drive for the HUD: { down, spot, n, score, last, end, def }
  const [driveOn, setDriveOn] = useState(true);
  const [menu, setMenu] = useState(true);     // the playbook
  const [art, setArt] = useState({ off: false, def: false });
  const [card, setCard] = useState(null);     // the throw card
  const [banner, setBanner] = useState(null); // the result, big, for a moment
  const callRef = useRef(call); callRef.current = call;
  const viewRef = useRef(view); viewRef.current = view;
  const menuRef = useRef(menu); menuRef.current = menu;
  const artRef = useRef(art); artRef.current = art;
  const S = useRef(null);

  useEffect(() => {
    const e = newEngine({ play: callRef.current.play, formation: callRef.current.formation });
    e.autoReset = false;
    const s = {
      e, anim: null, live: new LiveStates(), assign: null, frame: null, out: null, clock: 0, tAfter: 0,
      paused: false, screen: null, orbit: { yaw: 0, pitch: 0, zoom: 1 }, target: null, drag: null, pocketK: 0, guard: 0,
      drive: newDrive(), def: null, last: null, end: null, counted: false, asked: false, holdZ: false, holdX: false,
    };
    const fresh = () => {
      const fr = grabFrame(s.e, -1);
      s.anim = new Animator(lib, { first: fr, seed: s.e.seed || 1, bodies: bodiesOf(s.e) });
      s.live = new LiveStates();
      s.assign = assignmentsOf(s.e);
      s.tAfter = 0;
    };
    const pushDrive = () => setDh({ ...(s.drive ? { down: downLabel(s.drive), spot: spotLabel(s.drive.ballOn), n: s.drive.n, score: s.drive.score } : {}), last: s.last, end: s.end, def: s.def });
    // the next snap: the call as it stands, a defense (rolled fresh when random), at the drive's spot (or midfield)
    const nextSnap = () => {
      const c = callRef.current;
      s.def = defenseFor(c);
      const spot = s.drive ? { ballOn: s.drive.ballOn, lineToGain: s.drive.lineToGain } : { ballOn: undefined, lineToGain: undefined };
      s.e.setConfig({ play: c.play, formation: c.formation, front: s.def.front, coverage: s.def.coverage, variance: !!c.variance, cpuQB: false, ...spot });
      s.counted = false; s.asked = false; s.aim = null;
      fresh();
      setCard(null); setBanner(null);
      pushDrive();
    };
    // the whistle: the chains move (drive), or it's just the result (free play)
    e.onFinished = (r) => {
      if (s.counted) return;
      s.counted = true;
      const name = (OFFENSE_PLAYS[s.e.config.play] || {}).label || s.e.config.play;
      const ti = s.e.throwInfo;
      const throwNote = ti && ti.feedback ? (ti.placement ? placementZone(ti.placement) : (ti.feedback.chips[0] || {}).text) : null;
      const def = s.def ? defenseLabel(s.def) : null;
      let big;
      if (s.drive) {
        const { drive: after, text } = applyResult(s.drive, r, name);
        s.last = { call: name, text, def, throwNote };
        big = text;
        if (after.over) { s.end = { ...after.over, summary: driveSummary(after), n: after.n }; s.drive = newDrive(after); }
        else { s.end = null; s.drive = after; }
      } else { big = resultText(r) || "Play over"; s.last = { call: name, text: big, def, throwNote }; }
      setBanner({ text: big, good: /TOUCHDOWN|FIRST DOWN/i.test(big), bad: /intercept|turnover|safety|sack/i.test(big), at: Date.now() });
      pushDrive();
    };
    s.nextSnap = nextSnap;
    s.startDrive = (on) => { s.drive = on ? newDrive() : null; s.last = null; s.end = null; nextSnap(); };
    nextSnap();
    S.current = s;

    let raf, last = performance.now(), acc = 0, lastHud = 0, lastCard = 0;
    const tick = (now) => {
      const real = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
      const cv = canvasRef.current;
      if (!s.paused) acc += real;
      let n = 0;
      while (acc >= DT && n < 8) {
        acc -= DT; n++;
        const before = s.e.state;
        // the ball carrier steers by a joystick that stays put on screen while the camera follows
        if (s.screen && s.camera && s.e.runnerControlled()) { const g = s.camera.unproject(s.screen.x, s.screen.y); if (g) s.e.input.mouse = toSim(g[0], g[1]); }
        if (s.aim) s.e.input.mouse = s.aim.target; // holding a throw: his eyes stay on the spot
        s.e.step(DT);
        if (before === "PRE_SNAP" && s.e.state !== "PRE_SNAP") s.assign = assignmentsOf(s.e);
        if (s.e.state === "PLAY_END") {
          if (s.drive && !s.asked && s.tAfter > MENU_AT) { s.asked = true; setMenu(true); }
          if (!s.drive && s.tAfter > NEXT_SNAP && !menuRef.current) { nextSnap(); continue; }
        }
        s.clock += DT;
        let t;
        if (s.e.state === "PRE_SNAP") t = -1;
        else if (s.e.state === "PLAY_END") { s.tAfter += DT; t = (s.e.endAt - s.e.snapAt) + s.tAfter; }
        else t = s.e.sinceSnap;
        const fr = grabFrame(s.e, t);
        const endT = s.e.state === "PLAY_END" ? s.e.endAt - s.e.snapAt : Infinity;
        const info = { t, isRun: s.e.playType === "run", assign: s.assign, ev: eventInfo(s.e.timeline, false, t), endT, throwing: !!s.e.throwCharging, lookahead: false };
        const states = s.live.update(fr, info);
        s.frame = fr;
        s.out = s.anim.frame(fr, states, { t, clock: s.clock, events: s.e.timeline, toKey: 0.25, throwing: !!s.e.throwCharging });
      }
      if (cv && s.frame && s.out) {
        const v = VIEWS[viewRef.current];
        const ball = s.out.ball;
        // in the pocket on a pass (behind-the-QB view): up and back a little, more field ahead
        const pocket = viewRef.current === "qb" && s.e.playType === "pass" && s.e.canThrow() ? 1 : 0;
        s.pocketK += (pocket - s.pocketK) * 0.05;
        const pk = s.pocketK;
        const fl = s.frame.ball.state === "air" && s.e.throwInfo ? flightFraming(ball, s.e.throwInfo.target || s.e.throwInfo.aim, v.dist) : null;
        const qbF = s.frame.players.find((p) => p.id === "QB");
        const onQB = v.onQB && qbF && (s.e.state === "PRE_SNAP" || s.e.canThrow());
        const anchor = onQB ? toScene(qbF.x, qbF.y) : ball;
        // keep the QB in the picture: if last frame had his feet too low, back off (and ease back in when there is room)
        if (onQB && s.camera) {
          const q = s.camera.project([anchor[0], anchor[1], 0]);
          const hgt = cv.clientHeight || 1;
          const want = q && q[1] / hgt > QB_FEET_MAX ? s.guard + 0.6 : q && q[1] / hgt < QB_FEET_MAX - 0.08 ? s.guard - 0.3 : s.guard;
          s.guard = Math.max(0, Math.min(25, want));
        } else s.guard = Math.max(0, (s.guard || 0) - 0.3);
        const tgt = fl ? fl.target : [anchor[0] + v.ahead + POCKET.ahead * pk, onQB ? 26.667 + (anchor[1] - 26.667) * 0.6 : ball[1], 0.8];
        const wantDist = fl ? fl.dist : v.dist + POCKET.dist * pk + (s.guard || 0);
        s.target = s.target ? s.target.map((x, i) => x + (tgt[i] - x) * 0.08) : tgt;
        s.dist = s.dist ? s.dist + (wantDist - s.dist) * 0.06 : wantDist;
        const cam = { yaw: v.yaw + s.orbit.yaw, pitch: Math.max(4, Math.min(85, v.pitch + POCKET.pitch * pk + s.orbit.pitch)), dist: s.dist * s.orbit.zoom, target: s.target };
        const ctl = s.e.controlledId();
        if (s.aim && !s.e.throwCharging) s.aim = null;
        let hold = 0;
        if (s.aim) {
          hold = (performance.now() - s.aim.start) / 1000;
          s.aim.arc = previewArc(s.e.byId.QB, s.aim.target, hold, s.e.players);
          s.aim.lead = leadFor(s.e, hold, s.aim.target);
        }
        const pre = s.e.state === "PRE_SNAP", A = artRef.current;
        const { camera } = drawWorld(cv, cam, {
          frame: s.frame, poses: s.out.poses, ball, highlight: !pre ? ctl : null, los: s.e.los, ltg: s.e.lineToGain,
          overlay: (c, cm) => {
            if (pre && (A.def || s.holdX)) drawArt3D(c, cm, s.e, "def");
            if (pre && (A.off || s.holdZ)) drawArt3D(c, cm, s.e, "off");
            if (s.aim) { drawLead(c, cm, s.aim.lead); drawAim(c, cm, s.aim); }
          },
        });
        s.camera = camera;
        // the throw card: live while held (~12 a second), then the read frozen at the release + where it got to him
        if (now - lastCard > 80) {
          lastCard = now;
          if (s.aim) {
            const fb = throwFeedback(s.e, hold, s.aim.target);
            setCard({ live: true, ...fb, u: holdInfo(hold).u });
          } else if (s.e.throwInfo && s.e.throwInfo.feedback && s.e.state !== "PRE_SNAP") {
            const ti = s.e.throwInfo;
            const miss = ti.target && ti.aim ? Math.hypot(ti.target.x - ti.aim.x, ti.target.y - ti.aim.y) : 0;
            setCard((c) => {
              const next = { live: false, ...ti.feedback, place: ti.placement ? placementZone(ti.placement) : null, miss };
              return c && !c.live && c.place === next.place && c.miss === next.miss ? c : next;
            });
          }
        }
      }
      if (now - lastHud > 200) {
        lastHud = now;
        const pop = s.e.popups && s.e.popups.length ? s.e.popups[s.e.popups.length - 1] : null;
        setHud({ state: s.e.state, msg: pop ? `${pop.text}${pop.sub ? ` — ${pop.sub}` : ""}` : "", paused: s.paused, pass: s.e.playType === "pass" });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    const typing = (ev) => /^(INPUT|SELECT|TEXTAREA)$/.test((ev.target && ev.target.tagName) || "");
    const down = (ev) => {
      if (typing(ev)) return;
      const k = ev.key.toLowerCase();
      if (menuRef.current) return;                       // the playbook has the keys (PlayBook3D)
      if (["w", "a", "s", "d"].includes(k)) {
        ev.preventDefault();
        if ((k === "a" || k === "d" || k === "w") && s.e.runnerControlled()) {
          if (!ev.repeat) { if (k === "w") s.e.burst(); else s.e.hardCut(k === "a" ? 1 : -1); }
        } else s.e.input.keys.add(k);
      } else if (k === " ") { ev.preventDefault(); s.e.spaceAction(); }
      else if (k === "c") { ev.preventDefault(); setMenu(true); }
      else if (k === "z") s.holdZ = true;
      else if (k === "x") s.holdX = true;
      else if (k === "r") nextSnap();
      else if (k === "f") { ev.preventDefault(); toggleFullRef.current(); }
      else if (k === "escape" && !s.aim && fullRef.current && !document.fullscreenElement) setFull(false);
      else if (k === "escape" && s.aim) { s.e.throwCharging = false; s.aim = null; setCard(null); }
      else if (k === "p") s.paused = !s.paused;
    };
    const up = (ev) => { const k = ev.key.toLowerCase(); s.e.input.keys.delete(k); if (k === "z") s.holdZ = false; if (k === "x") s.holdX = false; };
    const blur = () => { s.e.input.keys.clear(); s.holdZ = false; s.holdX = false; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    const cv = canvasRef.current;
    const onWheel = (ev) => { ev.preventDefault(); s.orbit.zoom = Math.max(0.3, Math.min(3, s.orbit.zoom * (ev.deltaY > 0 ? 1.1 : 0.9))); };
    if (cv) cv.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      if (cv) cv.removeEventListener("wheel", onWheel);
    };
  }, [lib]);

  // full screen: the game box takes the whole screen; Esc (the browser's) or F leaves
  const toggleFull = useCallback(() => {
    const el = rootRef.current;
    if (fullRef.current) { setFull(false); if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {}); return; }
    setFull(true);
    if (el && el.requestFullscreen) el.requestFullscreen().catch(() => {}); // not allowed (an iframe, say) → the overlay alone
  }, []);
  const toggleFullRef = useRef(toggleFull); toggleFullRef.current = toggleFull;
  useEffect(() => {
    const onFs = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);
  useEffect(() => { if (canvasRef.current) canvasRef.current.focus({ preventScroll: true }); }, [full]);

  // a new call re-spots the ball with it, between plays (mid-play it waits for the next snap)
  useEffect(() => { const s = S.current; if (s && (s.e.state === "PRE_SNAP" || s.e.state === "PLAY_END")) s.nextSnap(); }, [call]);
  // the result banner fades on its own
  useEffect(() => { if (!banner) return undefined; const h = setTimeout(() => setBanner(null), 2600); return () => clearTimeout(h); }, [banner]);

  const pick = useCallback((c) => { setMenu(false); onCall(c); }, [onCall]);
  const keep = useCallback(() => { setMenu(false); const s = S.current; if (s && s.e.state === "PLAY_END") s.nextSnap(); }, []);

  // mouse: eyes / intent / throw (left button), camera (right-drag)
  const pt = (ev) => { const r = canvasRef.current.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
  const onMove = (ev) => {
    const s = S.current; if (!s) return;
    const p = pt(ev);
    if (s.drag) { s.orbit.yaw = s.drag.yaw - (p.x - s.drag.x) * 0.3; s.orbit.pitch = s.drag.pitch + (p.y - s.drag.y) * 0.2; return; }
    const input = s.e.input;
    if (s.screen) input.moveAccum = (input.moveAccum || 0) + Math.hypot(p.x - s.screen.x, p.y - s.screen.y);
    s.screen = p; input.screen = p;
    if (s.aim) { // holding a throw: the spot follows the cursor (lead him)
      const t = s.camera && aimPoint(s.camera, p.x, p.y, s.e.byId.QB);
      if (t) { s.aim.target = t; input.mouse = t; }
      return;
    }
    const g = s.camera && s.camera.unproject(p.x, p.y);
    if (g) input.mouse = toSim(g[0], g[1]);
  };
  const onDown = (ev) => {
    const s = S.current; if (!s) return;
    if (ev.button === 2) { const p = pt(ev); s.drag = { x: p.x, y: p.y, yaw: s.orbit.yaw, pitch: s.orbit.pitch }; return; }
    if (ev.button !== 0) return;
    canvasRef.current.focus();
    onMove(ev);
    if (s.e.canThrow() && s.camera) {
      const target = aimPoint(s.camera, pt(ev).x, pt(ev).y, s.e.byId.QB);
      if (!target) return;
      s.e.input.mouse = target;
      s.e.beginThrow(performance.now());
      if (s.e.throwCharging) s.aim = { target, start: performance.now(), arc: null };
    } else s.e.beginThrow(performance.now());
  };
  const onUp = (ev) => {
    const s = S.current; if (!s) return;
    if (ev.button === 2) { s.drag = null; return; }
    if (ev.button === 0) { if (s.aim) s.e.input.mouse = s.aim.target; s.e.releaseThrow(performance.now(), true); s.aim = null; }
  };

  const P = OFFENSE_PLAYS[call.play] || {};
  const hint = menu ? "" : hud.state === "PRE_SNAP" ? "SPACE to snap · C playbook · hold Z / X for play art"
    : hud.state === "PLAY_END" ? (driveOn ? "Playbook coming up…" : "Next snap in a moment · R now")
      : hud.pass ? "Press on a spot · hold for arc · move to lead him · release to throw · Esc lets go · WASD moves the QB" : "Space pulls / pitches · steer with the mouse · W burst · A/D cuts";
  const pill = { background: "rgba(10,17,32,.82)", border: `1px solid ${LINE}`, borderRadius: 12, padding: "6px 14px", display: "grid", gap: 1, alignContent: "center" };
  const kick = { font: `900 10px ${BODY}`, letterSpacing: ".16em", color: MUTED, textTransform: "uppercase" };
  return (
    <div ref={rootRef} style={full
      ? { position: "fixed", inset: 0, zIndex: 100000, display: "flex", flexDirection: "column", gap: 0, background: "#050a16", fontFamily: BODY }
      : { display: "grid", gap: 10, fontFamily: BODY }}>
      <style>{SIM3D_CSS}</style>
      <div style={full
        ? { position: "relative", flex: 1, minHeight: 0, overflow: "hidden", background: INK, userSelect: "none" }
        : { position: "relative", height: 640, borderRadius: 18, overflow: "hidden", border: `1px solid ${LINE}`, background: INK, userSelect: "none", boxShadow: "0 20px 50px rgba(0,0,0,.35)" }}>
        <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block", cursor: "crosshair", outline: "none" }} tabIndex={0}
          onMouseMove={onMove} onMouseDown={onDown} onMouseUp={onUp} onContextMenu={(ev) => ev.preventDefault()}
          onMouseLeave={() => { if (S.current) S.current.drag = null; }} />

        {/* scoreboard */}
        <div style={{ position: "absolute", left: 12, right: 12, top: 12, display: "flex", gap: 8, alignItems: "stretch", pointerEvents: "none", flexWrap: "wrap" }}>
          {driveOn && dh && dh.down ? (
            <div style={{ ...pill, background: `linear-gradient(180deg, ${BLUE}, #003a73)`, borderColor: "rgba(246,162,29,.6)" }}>
              <span style={{ fontFamily: BEBAS, fontSize: 30, color: GOLD, lineHeight: 1, letterSpacing: ".02em" }}>{dh.down}</span>
            </div>
          ) : <div style={pill}><span style={{ fontFamily: BEBAS, fontSize: 26, color: GOLD, lineHeight: 1 }}>Free play</span></div>}
          {driveOn && dh && dh.spot && <div style={pill}><span style={kick}>Ball on</span><span style={{ fontFamily: BEBAS, fontSize: 22, lineHeight: 1, color: "#fff" }}>{dh.spot}</span></div>}
          <div style={pill}><span style={kick}>{(FORMATIONS[call.formation] || {}).label || call.formation}</span><span style={{ fontFamily: BEBAS, fontSize: 22, lineHeight: 1, color: "#fff" }}>{P.label}</span></div>
          {hud.state !== "PRE_SNAP" && dh && dh.def && <div className="pb3-fade" style={pill}><span style={kick}>Defense</span><span style={{ fontFamily: BEBAS, fontSize: 20, lineHeight: 1, color: SOFT }}>{defenseLabel(dh.def)}</span></div>}
          <div style={{ flex: 1 }} />
          {driveOn && dh && dh.score && <div style={pill}><span style={kick}>Drive {dh.n}</span><span style={{ fontFamily: BEBAS, fontSize: 22, lineHeight: 1, color: "#fff" }}>{dh.score.td} TD · {dh.score.turnovers} TO</span></div>}
        </div>

        {/* result banner */}
        {banner && !menu && (
          <div key={banner.at} className="pb3-fade" style={{ position: "absolute", left: 0, right: 0, top: "34%", textAlign: "center", pointerEvents: "none" }}>
            <span style={{ display: "inline-block", fontFamily: BEBAS, fontSize: 58, letterSpacing: ".03em", lineHeight: 1, padding: "8px 28px", borderRadius: 16,
              color: banner.good ? "#4ade80" : banner.bad ? "#f87171" : "#fff", background: "rgba(5,10,22,.78)", border: `1px solid ${banner.good ? "#4ade80" : banner.bad ? "#f87171" : GOLD}`,
              textShadow: "0 4px 18px rgba(0,0,0,.6)" }}>{banner.text}</span>
          </div>
        )}

        {/* the throw card */}
        {card && !menu && <ThrowCard card={card} />}

        {/* play art legend */}
        {!menu && hud.state === "PRE_SNAP" && (art.off || art.def) && <ArtLegend off={art.off} def={art.def} />}

        {hint && <div style={{ position: "absolute", left: 12, bottom: 12, font: `800 12px ${BODY}`, color: "#fff", background: "rgba(10,17,32,.8)", padding: "6px 12px", borderRadius: 10, border: `1px solid ${LINE}`, pointerEvents: "none" }}>
          {hud.paused ? "PAUSED (P) · " : ""}{hint}</div>}
        {hud.msg && !menu && <div style={{ position: "absolute", right: 12, bottom: 12, font: `800 12px ${BODY}`, color: GOLD, background: "rgba(10,17,32,.8)", padding: "6px 12px", borderRadius: 10, pointerEvents: "none" }}>{hud.msg}</div>}

        {menu && (
          <PlayBook3D call={call} onCall={pick} onSettings={onCall} onClose={keep}
            drive={driveOn && dh && dh.down ? dh : null} last={dh && dh.last} end={dh && dh.end} />
        )}
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: full ? "8px 12px" : "10px 12px", borderRadius: full ? 0 : 14, background: INK, ...(full ? { borderTop: `1px solid ${LINE}` } : { border: `1px solid ${LINE}` }) }}>
        <button style={{ ...tool(menu), background: menu ? "rgba(246,162,29,.14)" : `linear-gradient(180deg, #ffc35a, ${GOLD})`, color: menu ? GOLD : "#111", border: `1px solid ${GOLD}` }}
          onClick={(ev) => { setMenu((m) => !m); ev.currentTarget.blur(); }}>📋 Playbook · C</button>
        <button style={tool(art.off)} onClick={(ev) => { setArt((a) => ({ ...a, off: !a.off })); ev.currentTarget.blur(); }} title="The offense's play art before the snap (or hold Z)">Play art · Z</button>
        <button style={tool(art.def)} onClick={(ev) => { setArt((a) => ({ ...a, def: !a.def })); ev.currentTarget.blur(); }} title="The defense's play art before the snap (or hold X)">Defense art · X</button>
        <span style={{ width: 1, alignSelf: "stretch", background: LINE, margin: "0 4px" }} />
        <div className="pb3-seg">
          <button className={!driveOn ? "on" : ""} onClick={(ev) => { setDriveOn(false); setMenu(false); if (S.current) S.current.startDrive(false); ev.currentTarget.blur(); }}>Free play</button>
          <button className={driveOn ? "on" : ""} onClick={(ev) => { setDriveOn(true); if (S.current) S.current.startDrive(true); setMenu(true); ev.currentTarget.blur(); }}>{driveOn ? "New drive" : "Drive"}</button>
        </div>
        <span style={{ width: 1, alignSelf: "stretch", background: LINE, margin: "0 4px" }} />
        {Object.entries(VIEWS).map(([k, v]) => <button key={k} style={chip(view === k)} onClick={(ev) => { setView(k); if (S.current) S.current.orbit = { yaw: 0, pitch: 0, zoom: 1 }; ev.currentTarget.blur(); }}>{v.label}</button>)}
        <BodiesSwitch chip={chip} />
        <span style={{ flex: 1 }} />
        <button style={tool(full)} onClick={(ev) => { toggleFull(); ev.currentTarget.blur(); }} title="Just the game, the whole screen (F)">{full ? "⤡ Exit full screen · F" : "⤢ Full screen · F"}</button>
      </div>
      {!full && <div style={{ font: `700 11px ${BODY}`, color: "#6f819c" }}>
        Space snap / pull · mouse = eyes or runner intent · press a spot, hold for arc, move to lead, release to throw (Esc lets go) · WASD · C playbook · Z / X play art · R re-spot · P pause · right-drag turns the camera · wheel zooms · F full screen
      </div>}
    </div>
  );
}

// The 2D sim's throw meter, as a card (throwFeedback.js): live while held, then frozen at the release with where it
// got to him and how far the throw missed the spot you picked.
function ThrowCard({ card }) {
  const chips = [...(card.chips || [])];
  if (!card.live && card.miss > 1.2) chips.push({ text: `MISSED YOUR SPOT BY ${card.miss.toFixed(1)} YD`, tone: card.miss > 3 ? "bad" : "ok" });
  return (
    <div className="pb3-fade" style={{ position: "absolute", left: "50%", bottom: 56, transform: "translateX(-50%)", width: 440, maxWidth: "calc(100% - 24px)", pointerEvents: "none",
      background: `linear-gradient(180deg, ${BLUE}, #003a73)`, border: `2px solid ${GOLD}`, borderRadius: 16, padding: "10px 14px", boxShadow: "0 14px 34px rgba(0,0,0,.45)", color: "#fff" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
        <span style={{ fontFamily: BEBAS, fontSize: 28, lineHeight: 1, letterSpacing: ".03em" }}>{card.type}{card.live ? "" : " — thrown"}</span>
        <span style={{ marginLeft: "auto", font: `900 12px ${BODY}`, letterSpacing: ".1em", color: "rgba(255,255,255,.8)" }}>{card.who ? `TO ${card.who}` : "NO TARGET"}</span>
      </div>
      <div style={{ position: "relative", height: 10, borderRadius: 999, background: "rgba(0,0,0,.35)", marginTop: 8, overflow: "hidden" }}>
        <i style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${Math.round((card.u || 0) * 100)}%`, background: `linear-gradient(90deg, ${GOLD}, #ffd27a)`, borderRadius: 999 }} />
        {[0.18, 0.45, 0.75].map((m) => <i key={m} style={{ position: "absolute", left: `${m * 100}%`, top: 0, bottom: 0, width: 2, background: "rgba(255,255,255,.5)" }} />)}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", font: `800 9px ${BODY}`, letterSpacing: ".1em", color: "rgba(255,255,255,.6)", marginTop: 3 }}>
        <span>BULLET</span><span>FIRM</span><span>TOUCH</span><span>LOFTED</span>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
        {chips.map((c, i) => <span key={i} style={{ font: `900 11px ${BODY}`, letterSpacing: ".05em", padding: "4px 9px 4px 7px", borderRadius: 8, background: "rgba(0,0,0,.3)", borderLeft: `3px solid ${TONE[c.tone] || GOLD}` }}>{c.text}</span>)}
      </div>
      {card.place && <div style={{ marginTop: 8, font: `900 13px ${BODY}`, color: GOLD }}>Got to him: {card.place}</div>}
    </div>
  );
}

function ArtLegend({ off, def }) {
  const row = (color, label) => <span key={label} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><i style={{ width: 16, height: 3, background: color, borderRadius: 2, display: "inline-block" }} />{label}</span>;
  return (
    <div className="pb3-fade" style={{ position: "absolute", right: 12, top: 76, display: "grid", gap: 6, background: "rgba(10,17,32,.85)", border: `1px solid ${LINE}`, borderRadius: 12, padding: "8px 12px", font: `800 11px ${BODY}`, color: SOFT, pointerEvents: "none" }}>
      {off && <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>{[<span key="Route" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><i style={{ width: 22, height: 4, borderRadius: 2, display: "inline-block", background: `linear-gradient(90deg, ${ROUTE_COLORS.slice(0, 4).join(", ")})` }} />Routes (one colour a man)</span>, row(ART.block, "Block"), row(ART.climb, "Climb / pull"), row(ART.track, "Back's track"), row(ART.read, "Read / QB")]}</div>}
      {def && <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>{[row(DEF_ART.rush, "Rush"), row(DEF_ART.under, "Underneath zone"), row(DEF_ART.over, "Deep zone"), row(DEF_ART.man, "Man")]}</div>}
    </div>
  );
}
