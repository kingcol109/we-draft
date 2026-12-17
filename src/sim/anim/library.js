// src/sim/anim/library.js — the animation library (Admin → Motion Lab → Animations, user 2026-12-15).
//
// Every animation gets a 3-digit number (#001, #002, …) that is never reused, so "#014 looks stiff" always
// means the same thing. An animation lives under a position (or Generic: running, cuts, falls … anyone can use
// it) and a category — the drop-downs in the editor (Stance, Throws, Handoffs, Pass sets …), with optional
// kinds inside it (a throw can be a Dump off, Deep, On the run …).
//
// Where an animation comes from (`source`):
//   film    a tagged Motion Lab clip, trimmed (in / out, seconds into the clip) and optionally flipped
//   stance  a hand-set stance (hips / shoulders / feet / hands sliders, knees and elbows solved)
//   none    wanted but not made yet ("needs film") — a to-do in the library
//
// The 3D view plays what's here: the sim (AI + physics) decides what a player does, the category says which
// animations fit that (CATEGORY.states), the library says which ones are switched on. Saved on this PC only,
// in library/motion-animations.json next to the tags (scripts/motion-lab/api.cjs).

export const STATUS = {
  draft: { label: "Draft", color: "#6f819c" },
  working: { label: "Working on it", color: "#c9861a" },
  approved: { label: "Approved", color: "#2f9e5a" },
  retired: { label: "Retired", color: "#8a3030" },
};

export const fmtNum = (n) => `#${String(n).padStart(3, "0")}`;

// states = the 3D view's animation states this category feeds (src/sim/anim/profiles.js → anim)
const C = (key, label, kinds, states) => ({ key, label, kinds: kinds || [], states: states || [] });
const STANCE = (kinds) => C("stance", "Stance", kinds, []);
const OL_CATS = (extra) => [
  STANCE(["Two-point", "Three-point"]),
  ...(extra || []),
  C("passSet", "Pass sets", ["Kick slide", "Vertical set", "Jump set", "Short set", "Help / double"], ["passSet"]),
  C("hands", "Hands / engaged", ["Punch", "Hand fight", "Anchor", "Recover"], ["passProEngaged"]),
  C("runBlock", "Run blocks", ["Zone step", "Drive", "Double team", "Down block", "Reach", "Pull"], ["zoneStep", "driveBlock"]),
  C("climb", "Climb to the second level", ["Climb", "Combo to LB"], ["climb"]),
];
const TACKLE = C("tackle", "Tackles", ["Form tackle", "Wrap", "Shoulder", "Sack", "Dive"], ["tackle"]);
const PURSUIT = C("pursuit", "Pursuit", ["Chase", "Angle", "Break down"], ["pursuit"]);

export const CATEGORIES = {
  Generic: [
    C("run", "Running", ["Jog", "Sprint", "Accelerate", "Slow down / stop", "Backpedal", "Shuffle", "Crossover"], ["pursuit", "carry", "route", "rac", "qbRun", "after"]),
    C("cut", "Cuts", ["Plant & cut", "Speed cut", "Jump cut", "Spin", "Juke", "Stop & start"], ["cut", "breakOnBall"]),
    C("turn", "Turns / hip flips", ["Open the hips", "Flip", "Turn & run"], []),
    C("fall", "Falls & getting up", ["Tackled", "Trip", "Dive", "Get up"], ["tackled"]),
    C("idle", "Between plays", ["Hands on hips", "Walk back", "Huddle", "Celebrate"], ["after"]),
  ],
  QB: [
    STANCE(["Shotgun", "Pistol", "Under center"]),
    C("snap", "Snap & drop", ["Shotgun catch", "Under center", "3-step", "5-step", "Gun drift"], ["drop"]),
    C("throw", "Throws", ["Quick", "Dump off", "Intermediate", "Deep", "On the run", "Screen", "Touch / fade"], ["throw"]),
    C("handoff", "Handoffs & fakes", ["Zone read mesh", "Inside give", "Toss / pitch", "Play-action fake"], ["mesh"]),
    C("pocket", "Pocket movement", ["Step up", "Slide", "Escape", "Scan"], []),
    C("run", "Runs", ["Carry-out fake", "Designed run", "Scramble", "Slide"], ["carryOut", "qbRun"]),
    C("sack", "Sacks & hits", ["Sack", "Hit while throwing", "Fumble"], ["tackled"]),
  ],
  RB: [
    STANCE(["Two-point", "Pistol", "Offset"]),
    C("mesh", "Mesh / handoffs", ["Zone read mesh", "Inside handoff", "Toss", "Fake"], ["mesh", "fake"]),
    C("carry", "Ball carrying", ["Press", "Downhill", "Bounce", "Cutback"], ["carry"]),
    C("moves", "Moves", ["Cut", "Juke", "Spin", "Stiff arm", "Hurdle"], ["cut"]),
    C("passPro", "Pass pro", ["Check & pick up", "Cut block", "Chip"], ["passPro"]),
    C("route", "Routes", ["Swing", "Flat", "Check-down", "Wheel"], ["route"]),
    C("catch", "Catches", ["Hands", "Over the shoulder", "Off the hip"], ["catch"]),
    C("block", "Lead blocks", ["Lead", "Kick-out"], []),
    C("tackled", "Tackled", ["Wrapped up", "Driven back", "Falls forward"], ["tackled"]),
  ],
  WR: [
    STANCE(["Two-point", "Three-point", "Slot"]),
    C("release", "Releases", ["Free", "Press", "Stack"], ["release"]),
    C("route", "Routes", ["Go", "Post", "Corner", "Hitch / curl", "Slant", "Out", "Dig", "Screen"], ["route", "route:hitch", "route:corner"]),
    C("catch", "Catches", ["Hands", "High", "Low", "Over the shoulder", "Contested", "Back shoulder"], ["catch"]),
    C("rac", "Run after catch", ["Turn upfield", "Make a man miss"], ["rac"]),
    C("block", "Blocks", ["Stalk", "Crack"], ["stalk"]),
    C("tackled", "Tackled", [], ["tackled"]),
  ],
  TE: [
    STANCE(["Three-point", "Two-point", "Flexed"]),
    C("runBlock", "Run blocks", ["Zone step", "Drive", "Down block", "Kick-out"], ["zoneStep", "driveBlock"]),
    C("climb", "Climb", ["Climb", "Combo to LB"], ["climb"]),
    C("passSet", "Pass pro", ["Set", "Chip & release"], ["passSet"]),
    C("route", "Routes", ["Release", "Seam", "Out", "Drag"], ["route"]),
    C("catch", "Catches", [], ["catch"]),
  ],
  OT: OL_CATS(),
  OG: OL_CATS(),
  C: OL_CATS([C("snap", "Snaps", ["Shotgun snap", "Under center"], [])]),
  DL: [
    STANCE(["Three-point", "Four-point"]),
    C("getOff", "Get-offs", ["Get-off", "Read step"], ["getOff"]),
    C("rush", "Pass rush moves", ["Bull", "Swim", "Rip", "Club", "Spin", "Stunt / twist"], ["rush", "rushEngaged"]),
    C("runFit", "Run fits", ["Two-gap", "Penetrate", "Double team", "Squeeze"], ["runFit"]),
    C("drop", "Drops", ["Zone drop"], []),
    PURSUIT, TACKLE,
  ],
  EDGE: [
    STANCE(["Two-point", "Three-point", "Wide nine"]),
    C("getOff", "Get-offs", ["Get-off", "Read step"], ["getOff"]),
    C("rush", "Pass rush moves", ["Speed", "Outside", "Inside", "Bull", "Long arm", "Spin", "Stunt"], ["rush", "rushEngaged"]),
    C("runFit", "Run fits", ["Set the edge", "Squeeze / spill", "Contain", "Double team"], ["runFit"]),
    C("drop", "Drops", ["Zone drop", "Flat"], []),
    PURSUIT, TACKLE,
  ],
  LB: [
    STANCE(["Two-point"]),
    C("read", "Read steps", ["Read step", "Shuffle"], ["readStep"]),
    C("drop", "Zone drops", ["Hook", "Tampa run", "Curl / flat"], ["zoneDrop", "tampaRun"]),
    C("fill", "Fills & run fits", ["Fill", "Scrape", "Take on a block", "Spill"], ["fill", "runFit"]),
    C("blitz", "Blitzes", ["A gap", "Edge"], []),
    C("ball", "Break on the ball", ["Break", "Pick", "PBU"], ["breakOnBall"]),
    PURSUIT, TACKLE,
  ],
  DB: [
    STANCE(["Off", "Press", "Safety"]),
    C("drop", "Backpedal & zone drops", ["Backpedal", "Zone drop", "Flat sink", "Deep half", "Bail"], ["zoneDrop", "flatSink"]),
    C("man", "Man coverage", ["Press", "Trail", "Off man", "Mirror"], []),
    C("ball", "Ball skills", ["Break on the ball", "Pick", "PBU", "Change of direction"], ["breakOnBall"]),
    C("shed", "Block sheds", ["Shed", "Spill"], ["blockShed"]),
    PURSUIT, TACKLE,
  ],
};
export const LIBRARY_POSITIONS = ["Generic", "QB", "RB", "WR", "TE", "OT", "OG", "C", "DL", "EDGE", "LB", "DB"];
export const OTHER = C("other", "Other / unsorted", [], []);
export const catsOf = (pos) => [...(CATEGORIES[pos] || []), OTHER];
export const catOf = (pos, key) => catsOf(pos).find((c) => c.key === key) || OTHER;

// A tagged clip's (position, action) → where it goes in the library: [position, category, kind]
const ACTION_MAP = {
  General: { "Falling down": ["fall", "Tackled"], "Hands on hips / resting": ["idle", "Hands on hips"], "Get up": ["fall", "Get up"], Celebration: ["idle", "Celebrate"] },
  QB: { "Shotgun drop": ["snap", "Shotgun catch"], Throw: ["throw", ""], "Play-action fake": ["handoff", "Play-action fake"], Handoff: ["handoff", "Inside give"], Toss: ["handoff", "Toss / pitch"], Scramble: ["run", "Scramble"], "Designed run": ["run", "Designed run"], "Sack taken": ["sack", "Sack"], "Roll out": ["pocket", "Escape"] },
  RB: { Read: ["mesh", "Zone read mesh"], "Handoff run": ["carry", "Press"], "Bounce outside": ["carry", "Bounce"], Toss: ["mesh", "Toss"], Cut: ["moves", "Cut"], Juke: ["moves", "Juke"], "Pass protection": ["passPro", "Check & pick up"], "Swing Route": ["route", "Swing"], Route: ["route", ""], Catch: ["catch", "Hands"], "Lead block": ["block", "Lead"], Tackled: ["tackled", ""] },
  WR: { Release: ["release", "Free"], Go: ["route", "Go"], Post: ["route", "Post"], Corner: ["route", "Corner"], Curl: ["route", "Hitch / curl"], "In / dig": ["route", "Dig"], Screen: ["route", "Screen"], Catch: ["catch", "Hands"], "Run after catch": ["rac", ""], "Stalk block": ["block", "Stalk"] },
  TE: { "Run block": ["runBlock", "Zone step"], "Down Block": ["runBlock", "Down block"], "Inline block": ["runBlock", "Drive"], Climb: ["climb", "Climb"], "Pass protection": ["passSet", "Set"], Route: ["route", ""], Release: ["route", "Release"] },
  OL: { "Pass set": ["passSet", "Kick slide"], "Hand Fight PB": ["hands", "Hand fight"], "Pass Help": ["passSet", "Help / double"], Zone: ["runBlock", "Zone step"], "Run block (drive)": ["runBlock", "Drive"], "Double team": ["runBlock", "Double team"], "Down Block": ["runBlock", "Down block"], "Climb to LB": ["climb", "Climb"], Snap: ["snap", "Shotgun snap"], Pull: ["runBlock", "Pull"] },
  DL: { "Get-off": ["getOff", "Get-off"], "Pass rush": ["rush", ""], Stunt: ["rush", "Stunt / twist"], "Double Team": ["runFit", "Double team"], "Run fit": ["runFit", ""], Drop: ["drop", "Zone drop"], Pursuit: ["pursuit", "Chase"], Tackle: ["tackle", "Form tackle"], Sack: ["tackle", "Sack"] },
  EDGE: { "Get-off": ["getOff", "Get-off"], "Speed rush": ["rush", "Speed"], "Outside move": ["rush", "Outside"], "Inside move": ["rush", "Inside"], "Bull rush": ["rush", "Bull"], "Long arm": ["rush", "Long arm"], Stunt: ["rush", "Stunt"], "Set the edge": ["runFit", "Set the edge"], "Squeeze / spill": ["runFit", "Squeeze / spill"], Contain: ["runFit", "Contain"], Pursuit: ["pursuit", "Chase"], Tackle: ["tackle", "Form tackle"], Sack: ["tackle", "Sack"], Drop: ["drop", "Zone drop"], "Stance (two-point)": ["stance", "Two-point"] },
  LB: { "Read step": ["read", "Read step"], "Zone drop": ["drop", "Hook"], Fill: ["fill", "Fill"], "Run fit": ["fill", "Take on a block"], Blitz: ["blitz", ""], Pursuit: ["pursuit", "Chase"], Tackle: ["tackle", "Form tackle"] },
  DB: { "Zone drop": ["drop", "Zone drop"], Backpedal: ["drop", "Backpedal"], COD: ["ball", "Change of direction"], "Break on ball": ["ball", "Break on the ball"], "Man coverage": ["man", "Trail"], Press: ["man", "Press"], Pursuit: ["pursuit", "Chase"], Tackle: ["tackle", "Form tackle"] },
};
export function placeClip(clip) {
  const pos = clip.pos === "General" ? "Generic" : clip.pos;
  const m = ACTION_MAP[["OT", "OG", "C"].includes(pos) ? "OL" : pos === "Generic" ? "General" : pos] || {};
  const hit = m[clip.action];
  const cat = hit && catsOf(pos).some((c) => c.key === hit[0]) ? hit[0] : "other";
  return { pos: LIBRARY_POSITIONS.includes(pos) ? pos : "Generic", cat, kind: hit ? hit[1] : "" };
}
const clipLabel = (c) => `${c.action}${c.note ? ` — ${c.note}` : ""}`.slice(0, 110);
const shortGame = (g) => String(g || "").replace(/^\d+w\d+p?_/, "");
export const filmWhere = (c) => `${shortGame(c.game)} · play ${c.play} · track ${c.pid}`;

// A new library entry for a film clip (whole clip, as tagged)
export function filmEntry(clip, place, use3d = true) {
  const p = place || placeClip(clip);
  return {
    pos: p.pos, cat: p.cat, kind: p.kind || "", name: clipLabel(clip), status: "draft", use3d,
    source: { type: "film", clip: clip.id, in: 0, out: +(((clip.n - 1) / clip.fps).toFixed(2)) },
    notes: "",
  };
}

// The first library: every position's stance (as built so far), then every tagged clip, position by position,
// in category order. Clips switched off in the old Positions tab stay off.
export function seedEntries(clipsDoc, stanceSpecs, offIds) {
  const off = new Set(offIds || []);
  const out = [];
  LIBRARY_POSITIONS.forEach((pos) => {
    const spec = stanceSpecs[pos];
    if (spec) out.push({ pos, cat: "stance", kind: CATEGORIES[pos][0].kinds[0] || "", name: `${pos} base stance`, status: "working", use3d: true, isDefault: true, source: { type: "stance", spec: JSON.parse(JSON.stringify(spec)) }, notes: "" });
  });
  const film = ((clipsDoc && clipsDoc.clips) || []).map((c) => ({ c, p: placeClip(c) }));
  LIBRARY_POSITIONS.forEach((pos) => {
    const cats = catsOf(pos).map((x) => x.key);
    film.filter((x) => x.p.pos === pos)
      .sort((a, b) => cats.indexOf(a.p.cat) - cats.indexOf(b.p.cat) || String(a.c.game).localeCompare(String(b.c.game)) || a.c.play - b.c.play)
      .forEach(({ c, p }) => out.push(filmEntry(c, p, !off.has(c.id))));
  });
  return out;
}

// The film clip an entry plays: trimmed to in / out, flipped if asked, path restarted at the new first frame.
const MIR = [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15];
export function sliceClip(clip, a) {
  const s = a.source || {};
  const last = clip.n - 1;
  const i0 = Math.max(0, Math.min(last, Math.round((+s.in || 0) * clip.fps)));
  const i1 = Math.max(i0, Math.min(last, s.out == null ? last : Math.round(+s.out * clip.fps)));
  if (i1 - i0 < 4) return null;
  const flip = !!s.flip;
  const range = (arr) => arr.slice(i0, i1 + 1);
  const p0 = clip.path[i0];
  const j = range(clip.j).map((fr) => (flip ? MIR.map((m) => [fr[m][0], -fr[m][1], fr[m][2]]) : fr));
  const path = range(clip.path).map((q) => [q[0] - p0[0], flip ? -(q[1] - p0[1]) : q[1] - p0[1]]);
  const spd = range(clip.spd);
  const n = j.length;
  const snapIdx = clip.snapIdx != null && clip.snapIdx >= i0 && clip.snapIdx <= i1 ? clip.snapIdx - i0 : null;
  return {
    ...clip,
    id: `a${a.num}`, tagId: clip.id, num: a.num, name: a.name, libPos: a.pos, cat: a.cat, kind: a.kind,
    note: a.notes || clip.note, n, j, path, spd, yaw: range(clip.yaw).map((y) => (flip ? -y : y)),
    snapIdx, lat0: clip.lat0 == null ? null : flip ? -clip.lat0 : clip.lat0,
    startFromSnap: +(clip.startFromSnap + i0 / clip.fps).toFixed(2),
    meanSpd: +(spd.reduce((x, y) => x + y, 0) / n).toFixed(2), topSpd: +Math.max(...spd).toFixed(2),
    travel: path[n - 1], keptSec: +((n - 1) / clip.fps).toFixed(2),
  };
}

// The entries the 3D view may play (switched on, not retired)
export const liveEntries = (doc) => ((doc && doc.anims) || []).filter((a) => a.use3d && a.status !== "retired");
// Per position, its default stance spec (the one marked ★) — or the first live stance
export function stanceSpecsOf(doc) {
  const out = {};
  liveEntries(doc).filter((a) => a.cat === "stance" && a.source && a.source.type === "stance").sort((a, b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0) || a.num - b.num)
    .forEach((a) => { if (!out[a.pos]) out[a.pos] = a.source.spec; });
  return out;
}
