// src/sim/anim/simAnims.js — what the 3D sim actually animates with, for Motion Lab → Animations (user, 2026-12-16:
// "we are only going to use the clips saved from games as a reference to make changes rather than using the whole
// thing … when i view library, it should show me what animations are active in the sim").
//
// The sim's animations now:
//   GAIT    the motion-capture running body (Mixamo, mocap.js) — every position, every free-moving state, and any
//           state that has no animation of its own yet
//   stance  each position's hand-set stance (procedural.js / the library's ★ stance) before the snap
//   CODE    layers built in code every frame from the sim (the QB's dropback and throw, the mesh, hands for blocks,
//           catches and the tuck)
// Film tags are REFERENCES under each one: the tags that show that movement first (this position's, then other
// positions'), then anything else. A change is made by pointing at a tag + a moment in it (its id and timestamp).
import { PROFILES } from "./profiles.js";

const OL = ["OT", "OG", "C"];
const each = (positions, actions) => positions.flatMap((p) => actions.map((a) => [p, a]));
const RUN_REFS = [
  ...each(["DL", "EDGE", "LB", "DB"], ["Pursuit"]), ["RB", "Handoff run"], ["RB", "Bounce outside"], ["RB", "Swing Route"],
  ["QB", "Scramble"], ["QB", "Designed run"], ...each(["WR"], ["Release", "Go", "Post", "Corner", "Run after catch", "Screen"]),
  ...each(["TE"], ["Route", "Release", "Climb"]), ...each(OL, ["Climb to LB"]), ...each(["LB"], ["Fill", "Blitz"]),
];
const BACK_REFS = [["DB", "Backpedal"], ["DB", "Zone drop"], ["LB", "Zone drop"], ["DL", "Drop"], ["QB", "Shotgun drop"], ...each(OL, ["Pass set"])];
const SIDE_REFS = [...each(OL, ["Pass set", "Pass Help"]), ["LB", "Read step"], ["DB", "Man coverage"], ["DL", "Drop"], ["TE", "Pass protection"], ["RB", "Pass protection"], ["DB", "Zone drop"]];
const DIAG_F_REFS = [...each(OL, ["Zone"]), ["TE", "Run block"], ["LB", "Fill"], ["LB", "Run fit"], ["RB", "Handoff run"]];
const DIAG_B_REFS = [...each(OL, ["Pass set"]), ["DB", "Zone drop"], ["LB", "Zone drop"], ["DB", "Backpedal"]];
const CUT_REFS = [["DB", "COD"], ["DB", "Break on ball"], ["RB", "Cut"], ["RB", "Juke"], ["RB", "Bounce outside"], ["WR", "Curl"], ["WR", "In / dig"], ["WR", "Corner"], ["QB", "Scramble"]];

// The motion-capture running body: one entry per clip it blends (scripts/motion-lab/mixamo.cjs names)
export const GAIT = [
  { key: "idle", label: "Standing (idle)", clip: "Breathing Idle", role: "Standing still — any position; also a defender's base (hips lowered)", refs: [["General", "Hands on hips / resting"]] },
  { key: "jog", label: "Jog", clip: "Jog Forward", role: "Forward running, slowest of the speed blend", refs: RUN_REFS },
  { key: "slowRun", label: "Run", clip: "Slow Run", role: "Forward running, blended by speed", refs: RUN_REFS },
  { key: "fastRun", label: "Fast run", clip: "Fast Run", role: "Forward running, blended by speed", refs: RUN_REFS },
  { key: "sprint", label: "Sprint", clip: "Running", role: "Forward running, top of the blend — faster than this the stride stretches", refs: RUN_REFS },
  { key: "diagF", label: "Forward diagonal", clip: "Jog Forward Diagonal", role: "Moving ~36° off where his hips face (a zone step, a fill). Mirrored for the other side", refs: DIAG_F_REFS },
  { key: "shuffle", label: "Shuffle / slide", clip: "Jog Strafe Left", role: "Moving sideways, hips square to the sim's facing. Mirrored for the other side", refs: SIDE_REFS },
  { key: "diagB", label: "Back diagonal (bail / kick slide)", clip: "Jog Backward Diagonal", role: "Moving back at ~147° off his hips. Mirrored for the other side", refs: DIAG_B_REFS },
  { key: "backpedal", label: "Backpedal", clip: "Run Backward", role: "Moving straight back, chest to the line", refs: BACK_REFS },
  { key: "plantCut", label: "Plant & cut", clip: null, role: "A hard change of direction (the sim turns his chest off his run while he brakes): hips sink ~0.15 yd, the outside foot plants ~0.5 yd outside his old line, held ~0.2 s, then he drives off it. Built from film mxoyyoumdmv7 @ 1.76–2.2 s (RB toss). Every position", refs: CUT_REFS, pin: "mxoyyoumdmv7" },
  { key: "reversal", label: "Plant & reverse", clip: "Running Turn 180", role: "A hard reversal at speed: plant, sink, pivot, drive back out (played over the run)", refs: CUT_REFS },
];

// Built in code every frame from the sim (no clip), by position
const BLOCK_REFS = (p) => each([p], ["Pass set", "Hand Fight PB", "Pass Help", "Zone", "Run block (drive)", "Double team", "Down Block", "Climb to LB"]);
// Tackling (tackle.js): picked from the momentum at contact — speed, the angle he comes in at, under control or not
const TACKLE_REFS = [["LB", "Tackle"], ["DB", "Tackle"], ["DL", "Sack"], ["DL", "Tackle"], ["EDGE", "Tackle"]];
const TACKLED_REFS = [["RB", "Tackled"], ["WR", "Tackled"], ["QB", "Sack taken"], ["TE", "Tackled"], ["General", "Falling down"]];
const TACKLER = [
  { key: "tkWrap", label: "Tackle — wrap (under control)", role: "Came in broken down (under ~3.6 yd/s, or slowing): fits his head across, arms wrap around the carrier's back/thighs, drives his feet and takes him down — on top if he was driving forward, under him if the carrier's momentum was bigger. Front, side and from-behind versions; then gets up (sit up → hands and knees → up)", pin: "mxqn7qztv2da", refs: TACKLE_REFS },
  { key: "tkHit", label: "Tackle — big hit (full speed, no breakdown)", role: "Flew in at ~6+ yd/s near his top speed and closing hard: shoulder through the carrier, both launched the way the combined momentum goes, a longer fall. Harder to land in the sim than a wrap (easier to make miss) — the animation shows the payoff", pin: "mxqn9t7c3a3k", refs: TACKLE_REFS },
  { key: "tkAnkles", label: "Tackle — ankles / diving", role: "Contact started away from his body (a dive, the edge of his reach, or a side-on angle he never squared up to): launches flat, arms reaching for the feet, the carrier trips forward over him", refs: TACKLE_REFS },
  { key: "tkWhiff", label: "Missed tackle — whiff", role: "Lunges, arms close on air, stumbles past and recovers over ~0.5 s (the sim's miss stun)", refs: [["LB", "Missed tackle"], ["DB", "Missed tackle"], ...TACKLE_REFS] },
  { key: "tkMissDive", label: "Missed tackle — dive", role: "Laid out flat on the ground where he dove, then gets up (~2 s)", refs: [["LB", "Missed tackle"], ["DB", "Missed tackle"], ...TACKLE_REFS] },
];
const CARRIER = [
  { key: "tkdWrapped", label: "Tackled — wrapped up", role: "Arms on him, he's driven back / buckles forward / spun down depending on the tackler's angle and who had more momentum; the ball stays tucked; then gets up", refs: TACKLED_REFS },
  { key: "tkdHit", label: "Tackled — big hit", role: "Launched off his feet the way the hit's momentum goes (back, side or forward), lands and settles", refs: TACKLED_REFS },
  { key: "tkdTripped", label: "Tackled — tripped up", role: "Legs taken out from under him: pitches forward over the tackler, hands toward the ground", refs: TACKLED_REFS },
  { key: "tkdBroken", label: "Broken tackle (carrier)", role: "Around a missed tackle: sinks, leans away from the defender, the free arm stiff-arms toward him (or balances toward the ground on a diving miss), then back to his run (~0.6 s)", refs: [["RB", "Broken tackle"], ["RB", "Stiff arm"], ["RB", "Juke"], ["WR", "Run after catch"]] },
];
export const CODE = {
  QB: [
    { key: "qbDrop", label: "Snap, dropback & pocket", role: "Catch the snap, drop, set, scan, step up — qbPasser.js, from the sim's QB", refs: [["QB", "Shotgun drop"], ["QB", "Sack taken"]] },
    { key: "qbThrow", label: "Throw", role: "Wind-up and release timed to the sim's throw — qbPasser.js", refs: [["QB", "Throw"], ["QB", "Play-action fake"]] },
    { key: "qbMesh", label: "Mesh & ride (zone read)", role: "Ball into the back's belly, ride, give or pull — hands only, over the running body", refs: [["QB", "Play-action fake"], ["QB", "Toss"], ["RB", "Read"], ["RB", "Toss"]] },
    { key: "qbTuck", label: "Keep / scramble tuck", role: "Ball high and tight on the sideline arm when he runs, elbow in — over the running body", refs: [["QB", "Scramble"]] },
    { key: "qbMeshBody", label: "Shotgun mesh body", role: "Low athletic base, the outside (back's side) foot opens back, hips open to the back and the end, rides the ball low — qbMesh.js", refs: [["QB", "Play-action fake"], ["RB", "Read"]] },
    { key: "qbRollDom", label: "Rollout to his throwing side", role: "Running body, tall (hips ~0.93), ball up by his back shoulder, hips ~20° / shoulders ~35° open to the line. From film mxp0bzuejyu0 @ 2.23–3.29 s", refs: [["QB", "Scramble"]], pin: "mxp0bzuejyu0" },
    ...CARRIER,
    { key: "qbRollOff", label: "Rollout to his off side", role: "Running body, lower (hips ~0.85), leaning into it, ball at the chest, shoulders turned ~60° to square up to the line. From film mxp0fke3pol5 @ 3.58–5.31 s", refs: [["QB", "Scramble"]], pin: "mxp0fke3pol5" },
  ],
  RB: [
    { key: "rbEyes", label: "Eyes with the ball", role: "On the spot you point at (the mouse); behind the line with the mouse on or behind him, on his gap; bursting (W), on the crease", refs: [["RB", "Handoff run"], ["RB", "Read"]] },
    { key: "rbRead", label: "Reading the hole", role: "Kept slow (mouse close): hips down ~0.08 yd, chest over his feet, short quick steps — over the running body", refs: [["RB", "Read"], ["RB", "Handoff run"], ["RB", "Toss"]] },
    { key: "rbBurst", label: "Exploding through it", role: "Mouse out into the hole (hard acceleration): low, leaning hard into it, quick drive steps — over the running body", refs: [["RB", "Handoff run"], ["RB", "Bounce outside"]] },
    { key: "rbMesh", label: "Mesh pocket & fake", role: "Inside arm up, pocket open, clamp on the ball (or a ball he doesn't have) — over the running body", refs: [["RB", "Read"], ["RB", "Toss"], ["QB", "Play-action fake"]] },
    { key: "rbTuck", label: "Ball tuck", role: "Both arms on it for a beat, then high and tight on the sideline arm, elbow in — over the running body", refs: [["RB", "Handoff run"], ["RB", "Bounce outside"]] },
    { key: "rbPro", label: "Pass pro hands", role: "Hands up, punch, hands on the rusher — over the running body", refs: [["RB", "Pass protection"], ["RB", "Lead block"]] },
    { key: "rbCatch", label: "Catch hands", role: "Both hands out to the ball as it comes", refs: [["RB", "Catch"]] },
    { key: "screenWait", label: "Set on a screen", role: "Tunnel / HB screen, once he's set and waiting (slower than ~1.6 yd/s): hips down ~0.16 yd on a wide base, chest a touch forward, eyes on the QB; comes up out of it as he takes off", pin: "mxqnn0g3feeh", refs: [["WR", "Screen"], ["RB", "Screen"]] },
    { key: "rbSwing", label: "Swing route", role: "Out of the backfield on a swing/flat: runs tall (less lean and drop), shoulders turned up to ~32° and eyes on the QB after ~1.4 s, hands ready", pin: "mxqmnjt92gx9", refs: [["RB", "Swing Route"], ["RB", "Catch"]] },
    ...CARRIER,
  ],
  LB: [
    { key: "lbRead", label: "Read posture (first beat)", role: "Right after the snap, while he's reading (under ~1.6 yd/s, first ~2.6 s): hips down ~0.07 yd, chest forward, hands low in front of the thighs", refs: [["LB", "Read step"]] },
    ...TACKLER,
    { key: "lbLow", label: "Low base (read step / strafe)", role: "Out of his stance and whenever he isn't flat out: hips down ~0.13 yd, chest forward, short quick steps creeping forward — over the running body", refs: [["LB", "Read step"], ["LB", "Run fit"], ["LB", "Fill"]] },
    { key: "lbHands", label: "Take on blocks (hands to the chest)", role: "A blocker coming at him: hands punch out ~0.5 yd to the blocker's chest, just under shoulder height; locked on, the chest squares to him and leans into him on a wide base whichever way the block is moving him", pin: "mxp00frsrbbd", refs: [["LB", "Run fit"], ["LB", "Shed"], ["LB", "Take on"]] },
    { key: "lbBreakdown", label: "Break down + fit the hip", role: "Closing on the ball carrier (inside ~3.5 yd): sinks, widens, chops his feet and turns the chest to the hip his assignment says to attack (the sim's hip aim); ready hands up", pin: "mxozlbnepd0w", refs: [["LB", "Run fit"], ["LB", "Tackle"], ["LB", "Pursuit"]] },
    { key: "lbDropOpen", label: "Zone drop — open the hips", role: "Dropping with his eyes on the QB: hips open ~40° toward the drop and run (not a sideways shuffle), shoulders turned back to the QB; slows down → settles low and wide facing the QB; the break downhill uses the burst", pin: "mxoz8adwcfne", refs: [["LB", "Zone drop"], ["DB", "Zone drop"]] },
    { key: "lbDeepAngle", label: "Zone drop — deep angle", role: "Same open-hip run when he has to bail hard and deep (fast drop): turns and runs, chest still turned back to the ball", pin: "mxp0gm5klbbd", refs: [["DB", "Zone drop"], ["LB", "Zone drop"]] },
  ],
  WR: [
    { key: "wrCatch", label: "Catch hands", role: "Both hands out to the ball as it comes", refs: [["WR", "Catch"]] },
    { key: "wrTuck", label: "Ball tuck", role: "After the catch — over the running body", refs: [["WR", "Run after catch"], ["WR", "Screen"]] },
    { key: "screenWait", label: "Set on a screen", role: "Tunnel / HB screen, once he's set and waiting (slower than ~1.6 yd/s): hips down ~0.16 yd on a wide base, chest a touch forward, eyes on the QB; comes up out of it as he takes off", pin: "mxqnn0g3feeh", refs: [["WR", "Screen"], ["RB", "Screen"]] },
    { key: "wrSit", label: "Curl / hitch sit", role: "At the break of a curl or hitch: sinks ~0.1 yd, chest over the toes, no plant-and-cut spin, settles facing the QB", pin: "mxqmn31adnft", refs: [["WR", "Curl"], ["WR", "Hitch"]] },
    ...CARRIER,
    { key: "wrRelease", label: "Release off the line", role: "First ~0.6 s after the snap, then fading out: chest folds forward over the hips (~45° from upright, like the film), hips stay up and driving, short hard first steps — over the running body; also TEs releasing into routes", pin: "mxp0ttmdu57y", refs: [["WR", "Release"], ["TE", "Release"]] },
  ],
  DL: [
    { key: "dlRush", label: "Outside rush (engaged)", role: "Built from the sim (passSet.js): low (hips ~0.87), chest on the blocker, hips turned toward the side he's working (up to ~50°), the inside arm club/rips up while the other fights his hands", pin: "mxp0lfnvymel", refs: [["DL", "Pass rush"], ["DL", "Outside move"], ["DL", "Speed rush"]] },
    { key: "dlStack", label: "Stack a run block", role: "Run play, one blocker: arms locked out ~0.4 yd into his chest, low wide base, leaning into him", refs: [["DL", "Run fit"]] },
    ...TACKLER,
    { key: "dlDoubled", label: "Driven back by a double team", role: "Two blockers on him: a hand on each, chest between them, hips toward the second man, sinking low at first then straightening up and giving ground over ~1.2 s", pin: "mxow77en15i2", refs: [["DL", "Double Team"], ["DL", "Run fit"]] },
  ],
  EDGE: [
    ...TACKLER,
    { key: "edgeRush", label: "Outside rush (engaged)", role: "Same body as the DL rush: low, chest on the tackle, hips turned up the field side, club/rip with the inside arm", pin: "mxp0lfnvymel", refs: [["DL", "Pass rush"], ["DL", "Outside move"], ["DL", "Speed rush"]] },
  ],
  TE: [
    ...CARRIER,
    { key: "teBlock", label: "Block hands", role: "Hands up, punch, hands on the defender — over the running body", refs: [["TE", "Run block"], ["TE", "Down Block"], ["TE", "Inline block"], ["TE", "Pass protection"], ["TE", "Climb"]] },
  ],
  DB: TACKLER,
  ...Object.fromEntries(OL.map((p) => [p, [
    { key: `${p}PassSet`, label: "Pass set (kick-slide)", role: `Built from the sim (passSet.js): up out of the stance to an athletic base (hips ~0.87, chest out over the toes, feet ~0.85 apart, outside foot back), kick-slide — the foot on the side he's going to kicks, the other slides after it, one at a time, never crossing; ${p === "OT" ? "hips open up to ~55° to his outside as he kicks back" : p === "OG" ? "hips open up to ~35° to the rusher's side" : "hips stay nearly square"}; chest on the rusher; hands low and ready`, pin: "mxp0z7z7o704", refs: BLOCK_REFS(p) },
    { key: `${p}Punch`, label: "Punch & engaged", role: "As the rusher gets inside ~2 yd the hands shoot out to his chest, inside; once engaged he sits a touch lower, chest square to him, hands on his chest", pin: "mxp0z7z7o704", refs: each([p], ["Pass set", "Hand Fight PB"]) },
    { key: `${p}HandFight`, label: "Hand fighting (rusher working outside him)", role: "Engaged with a rusher off his outside shoulder: the hands keep re-firing — one strikes while the other resets, ~2 a second, up and down his chest", pin: "mxow37objk8s", refs: [...each(OL, ["Hand Fight PB"]), ...each([p], ["Pass set"])] },
    { key: `${p}Help`, label: "Help (spare man)", role: "His man is one a teammate already has (the sim's spare-lineman help): hips swing 50–90° to him, he slides over and both hands go on the near half", pin: "mxp0uaco0z2b", refs: each(OL, ["Pass Help", "Pass set"]) },
    { key: `${p}Scan`, label: "Scan (nobody to block)", role: "No rusher (or the man to help is still far): set, hands out wide and ready, eyes and chest swinging side to side to whoever could come free, short choppy feet", pin: "mxp0szsq5uk5", refs: each(OL, ["Pass set"]) },
    { key: `${p}Zone`, label: "Zone step + engaged", role: "Built from the sim (passSet.js): low (hips ~0.85), hips turned half toward the way he's stepping, short flat zone steps; once on a man the hands fight on his chest (re-firing when the man works off either shoulder)", pin: "mxozs1ao5ddp", refs: each([p], ["Zone", "Run block (drive)"]) },
    { key: `${p}Double`, label: "Double team", role: "Two of ours on one defender: hip to hip on the near half, low and driving, eyes up on the nearest linebacker (ready to come off and climb)", pin: "mxozlzsxmkt1", refs: each(OL, ["Double team", "Zone"]) },
    { key: `${p}Climb`, label: "Climb to the second level", role: "Running up to a linebacker in space: the running body, then inside ~3.5 yd he breaks down — sinks, widens, chops, chest to the man", pin: "mxoxw1vvh286", refs: each(OL, ["Climb to LB"]) },
    { key: `${p}Whiff`, label: "Whiff on the climb", role: "The linebacker gets past him: lunges forward with his hands reaching out where the man was, then recovers", pin: "mxoypfz4d6vx", refs: each(OL, ["Climb to LB"]) },
    { key: `${p}Block`, label: "Run block hands", role: "Run blocks: hands up and ready, punch as the defender closes, hands on him once engaged — over the running body", refs: BLOCK_REFS(p) },
  ]])),
};

// sim states with nothing of their own yet: they use the running body (plus any hands above)
const HAS_OWN = /^(stance|mesh|carryOut|qbRun|carry|cut|fake|rac|route|route:.*|pursuit|after|breakOnBall|fill|tampaRun|catch|passPro|passSet|passProEngaged|zoneStep|driveBlock|rushEngaged|runFit|release|climb|tackle|tackled|tackleMiss)$/;
const STATE_REFS = {
  getOff: ["Get-off"], rush: ["Pass rush", "Stunt", "Speed rush", "Outside move", "Inside move", "Bull rush", "Long arm"], rushEngaged: ["Pass rush", "Double Team"],
  runFit: ["Run fit", "Double Team", "Set the edge", "Squeeze / spill", "Contain"], tackle: ["Tackle", "Sack"], tackled: ["Tackled", "Sack taken", "Falling down"],
  readStep: ["Read step"], zoneDrop: ["Zone drop", "Backpedal"], flatSink: ["Zone drop"], blockShed: ["Run fit"], release: ["Release"], stalk: ["Stalk block"],
  passSet: ["Pass set", "Pass protection"], passProEngaged: ["Hand Fight PB", "Pass Help"], zoneStep: ["Zone", "Run block"], driveBlock: ["Run block (drive)", "Double team", "Down Block", "Inline block"], climb: ["Climb to LB", "Climb"],
};
export function gapsOf(pos) {
  const prof = PROFILES[pos];
  if (!prof) return [];
  return Object.keys(prof.anim).filter((s) => !HAS_OWN.test(s)).map((s) => ({ key: `gap-${s}`, state: s, label: s, refs: (STATE_REFS[s] || []).map((a) => [pos, a]) }));
}

// Mixamo clips that aren't used by the sim yet
export const unusedMixamo = (names) => names.filter((n) => !GAIT.some((g) => g.clip === n));

// Reference tags for one animation, viewed under `pos`: [{ clip, group: "pos" | "other" }] — the matching tags of
// this position first, then other positions'. (OL views match all three OL spots.)
export function refsFor(clips, refs, pos) {
  const want = new Set((refs || []).map(([p, a]) => `${p}|${a}`));
  const actions = new Set((refs || []).map(([, a]) => a));
  const mine = (c) => (pos === "Generic" ? false : OL.includes(pos) ? OL.includes(c.pos) : c.pos === pos || (pos === "EDGE" && c.pos === "DL"));
  const hit = clips.filter((c) => want.has(`${c.pos}|${c.action}`) || (mine(c) && actions.has(c.action)));
  return [
    ...hit.filter(mine).map((clip) => ({ clip, group: "pos" })),
    ...hit.filter((c) => !mine(c)).map((clip) => ({ clip, group: "other" })),
  ];
}
