// src/sim/aiMap.js
// ── A readable map of the sim's AI, for Admin → Football Sim → Playbook.
//
// Plain-English notes for every player on every play (offense: play ×
// formation; defense: coverage × front) plus the general rules (techniques)
// they share. Built FROM the playbook (buildOffense / buildDefense), so the
// alignments, routes, zones, gaps and blocking calls shown are the ones the
// sim actually runs. The wording itself is hand-written from the AI code
// (ai/offense.js, zoneScheme.js, protection.js, defense.js, coverage.js,
// routes.js, screens.js) — when that logic changes, update the text here.
// Nothing in the sim reads this file. ──

import {
  FORMATIONS, OFFENSE_PLAYS, ROUTES, FRONTS, COVERAGES, TECH, coveragesFor,
  buildOffense, buildDefense, playsideOf, structureOf,
} from "./playbook.js";
import { CX, LOS, OL_SPLIT } from "./field.js";

// ── General rules. `id` is what player notes link to. ──
export const RULE_GROUPS = ["Offensive line", "Quarterback", "Backs", "Receivers", "Defensive line", "Linebackers", "Secondary", "Everyone"];

export const RULES = [
  // Offensive line
  { id: "zoneStep", group: "Offensive line", title: "Inside zone step", text: [
    "First step (about the first 0.2 s) is lateral to the playside, about half a yard, staying square to the line.",
    "Then he goes to work on the man in his area (see Zone rules).",
  ] },
  { id: "reachStep", group: "Offensive line", title: "Wide / outside zone (reach) step", text: [
    "Bigger, faster first step to the playside (about a yard), still square.",
    "Aims for the defender's OUTSIDE number and works to get outside his outside shoulder.",
    "Doubles lean on the overtake: the backside man takes the DL over at the line so the playside man can climb.",
    "Backside tackle cuts off the backside end: on outside zone nobody on the line is left unblocked; the backside linebacker gets outrun instead.",
  ] },
  { id: "zoneRules", group: "Offensive line", title: "Zone rules: covered / uncovered", text: [
    "The call is made at the snap from where defenders are actually standing. It doesn't know front names.",
    "Covered: a defender between his playside shoulder and the nose of the next lineman playside (head-up on that next man counts). The playside-most lineman owns everything outside him.",
    "A man head-up or on his inside half isn't his; he belongs to the next lineman backside.",
    "Uncovered: if his playside teammate is covered he doubles that man (a combo); otherwise he climbs straight to a linebacker.",
    "Re-check once, 0.25–0.5 s after the snap: if a DL slanted into someone else's area, the jobs are re-made.",
  ] },
  { id: "combo", group: "Offensive line", title: "Combo block → climb", text: [
    "Two linemen on one DL: the playside man on his playside half, the backside man on his backside half.",
    "Every combo has eyes on a linebacker (the playside-most one nobody has yet).",
    "Nobody comes off until the backer declares (about 0.9 s, or he's within ~3 yd of the line, or he's flowing hard).",
    "Whoever can get to the backer first climbs. Backer flowing over the top → playside man climbs. DL slanting playside or backer fitting inside → backside man climbs.",
    "The man staying must be on the DL before his partner leaves (or 1.3 s has passed).",
  ] },
  { id: "climb", group: "Offensive line", title: "Climb to the second level", text: [
    "Aims at the backer's playside number while he's reading.",
    "Once the backer triggers toward the ball, gets between him and the ball.",
    "Meets a downhill backer instead of waiting on him, and never gives ground back toward the backfield. Shoulders can turn up to 60°.",
  ] },
  { id: "driveBlock", group: "Offensive line", title: "Drive / base block", text: [
    "Engaged: feet keep driving upfield while he slides to keep his head on the defender's playside number.",
    "Shoulders stay square (turn no more than ~45°). He mirrors the defender's movement and never drives past a man working back down the line.",
  ] },
  { id: "downBlock", group: "Offensive line", title: "Down block (gap scheme)", text: [
    "Steps down inside, gets his head across the defender's playside number and drives him toward the backside.",
    "Shoulders can turn up to 70°; the job is to take away the defender's playside.",
  ] },
  { id: "blockBack", group: "Offensive line", title: "Block back (center on power / counter)", text: [
    "Same technique as a down block, toward the backside, on the man over the pulling guard. Fills the hole the puller left.",
  ] },
  { id: "pullKick", group: "Offensive line", title: "Pull & kick out", text: [
    "Open step playside and back (first ~0.2 s), then skips behind the line.",
    "Hunts the playside end man where he's GOING to be (squeezing, crashing or sitting) and aims at his inside number, staying behind the line on the way.",
    "Drives him out toward the sideline, inside-out.",
  ] },
  { id: "pullCheck", group: "Offensive line", title: "Pull check (hinge)", text: [
    "Steps into the gap the pulling guard left, shoulders turned away from the pull.",
    "Walls off the man in his inside gap (or the backside end) so he can't crash down the line after the play.",
    "Nobody there: sits in the gap and takes the first man who shows up.",
  ] },
  { id: "wrap", group: "Offensive line", title: "Counter wrap (backside tackle)", text: [
    "Opens and pulls (first ~0.25 s), follows behind the guard to the hole just outside the playside tackle's down block.",
    "Turns up through the hole and leads on the playside linebacker.",
  ] },
  { id: "passSet", group: "Offensive line", title: "Pass set (kick-slide)", text: [
    "Sets to about 1.4 yd off the ball, sinking to ~2.4 yd as the play goes.",
    "Rusher more than 3 yd away: kick-slides to a spot between the rusher's path and the pocket.",
    "Close: squares up between the rusher and the QB and lets him come (doesn't go get him).",
    "Shades to the rusher's inside half, because the short way to the QB is through the chest.",
    "Tackles kick out ~2 yd at most (guards/center ~1.5); the edge rusher has to take the long way around.",
  ] },
  { id: "bigOnBig", group: "Offensive line", title: "Protection call: big-on-big", text: [
    "Re-called several times a second from the line's own eyes, never from the defense's real assignments.",
    "Threats: men on the line (within ~3.5 yd) or anyone moving toward the backfield.",
    "Linemen and rushers are matched left to right in order, at the least total distance. Nobody crosses a teammate's face, and keeping your current man is preferred.",
    "A rusher more than ~6.5 yd from a lineman is left for the back. A spare lineman helps on the nearest rusher (within ~2.8 yd).",
  ] },
  { id: "paLine", group: "Offensive line", title: "Play-action blocking", text: [
    "Blocks the run being faked, with the same steps and the same calls.",
    "No lineman goes downfield (stops at ~0.6 yd past the line). On a power fake, an uncovered man holds the line instead of climbing.",
  ] },
  { id: "screenLine", group: "Offensive line", title: "Screen: sell & release", text: [
    "Plain pass pro for the release time (tunnel 0.45 s, HB screen 1.1 s).",
    "Then he lets his rusher go with a shove, doesn't pick DL back up, and releases.",
    "Each blocker takes the defender who's the biggest threat to the screen man (close to me + close to the ball). Nobody there → get out in front of him.",
  ] },
  { id: "drawSell", group: "Offensive line", title: "Draw sell", text: [
    "Shows pass: kicks back to ~1.6 yd, hands up, for 0.45 s. Then he zone blocks.",
    "Nobody is left unblocked. The backside tackle also owns the end outside him.",
  ] },
  // Quarterback
  { id: "dropback", group: "Quarterback", title: "Dropback (you play QB)", text: [
    "The QB is yours: mouse = eyes and throw, WASD moves him.",
    "Until you touch WASD he auto-drops 2 yd (deeper on the HB screen to draw the rush).",
    "The computer QB (reads, pocket presence) exists in ai/qb.js but is paused for now.",
  ] },
  { id: "zoneReadQB", group: "Quarterback", title: "Zone read mesh", text: [
    "Takes the snap and rides the back with his eyes on the read man.",
    "The play log reports what he sees: crashing (shoulders to the sideline), squeezing or sitting (square).",
    "SPACE pulls it; otherwise the give happens at the mesh.",
    "After the give he carries out the fake away from the play.",
  ] },
  { id: "handoffQB", group: "Quarterback", title: "Handoff (no read)", text: [
    "Takes the snap and rides the back to the mesh: an automatic give (no read man).",
    "Carries out a fake afterward.",
  ] },
  { id: "bootleg", group: "Quarterback", title: "Play-action boot", text: [
    "Rides the back on the fake, then auto-rolls to the edge (8 yd outside the ball, 6½ deep) AWAY from the fake.",
    "Shoulders turn with the run while his eyes stay yours; touching WASD takes him over.",
  ] },
  { id: "speedOptionQB", group: "Quarterback", title: "Speed option QB", text: [
    "Has the ball from the snap and attacks the pitch key (the playside end, left unblocked).",
    "SPACE pitches; otherwise he keeps it. You control him.",
  ] },
  { id: "qbDrawQB", group: "Quarterback", title: "QB draw", text: [
    "Has the ball from the snap and shows pass while the line sells it, then runs behind the zone blocks. You control him.",
  ] },
  { id: "rpo", group: "Quarterback", title: "RPO", text: [
    "Inside zone read. If he pulls it he can throw it (the bubble) instead of running.",
  ] },
  // Backs
  { id: "meshTrack", group: "Backs", title: "Mesh track", text: [
    "On rails to the mesh point, timed to arrive as the ride starts, so the exchange always happens.",
    "From straight behind the QB (pistol) he comes around him, not through him.",
    "Zone read: rides across the QB's face (ball in the belly) until the give or the pull.",
    "Once he has the ball he's yours: you choose the cuts.",
  ] },
  { id: "counterStep", group: "Backs", title: "Counter step", text: [
    "Jab step away from the play first (~0.3 s) to sell the backside run, then back across to the mesh.",
  ] },
  { id: "fakeCarry", group: "Backs", title: "Carry out the fake", text: [
    "When the ball goes somewhere else (QB pulled it, play action), he keeps running his track into the line to hold defenders.",
  ] },
  { id: "rbPassPro", group: "Backs", title: "RB pass pro", text: [
    "Scans beside the QB on his side.",
    "Takes the unblocked rusher closest to the QB (within ~8 yd) and stays between him and the QB.",
  ] },
  { id: "checkRelease", group: "Backs", title: "Check release", text: [
    "Blocks first (0.8 s), then leaks out to the flat and sits facing the QB.",
  ] },
  { id: "leadBlock", group: "Backs", title: "Lead block", text: [
    "Gets to the hole first: just outside the playside tackle's down block (power), or inside the playside guard (draw).",
    "Then turns up on the first playside linebacker.",
    "Draw vs. a five-man front: picks up the rusher nobody on the line has, between him and the QB.",
  ] },
  { id: "kickoutH", group: "Backs", title: "H kickout (split zone)", text: [
    "Crosses the formation behind the line to the backside end.",
    "Aims at the end's inside number (so the end can't squeeze under him), then drives him to the sideline.",
  ] },
  { id: "pitchBack", group: "Backs", title: "Pitch relationship", text: [
    "Holds 4½ yd outside the QB and a yard behind him, head on the QB.",
    "Pitched: goes and gets it. QB keeps: gets in front and leads.",
  ] },
  // Receivers
  { id: "routeRunning", group: "Receivers", title: "Route running", text: [
    "Routes are landmarks, not drawn paths: stem to a depth, then break.",
    "Hard breaks (hitch, out, curl, dig) sink the hips and slow down before the landmark; 45° breaks carry speed through.",
    "His head comes back to the QB ~0.35 s out of a break while his shoulders stay on the route.",
    "How crisp he is comes from the dynasty route rating (short / intermediate / deep).",
  ] },
  { id: "settle", group: "Receivers", title: "Settle in the window", text: [
    "After a comeback or a spot he sits facing the QB, sliding up to ~1.2 yd away from the nearest defender he can see.",
  ] },
  { id: "vertical", group: "Receivers", title: "Verticals (go / seam)", text: [
    "Go: outside release, straight up his landmark, no drift toward the sideline. Head comes around after 10 yd.",
    "Seam: bends 2½ yd inside, then straight up. Head comes around after 8 yd.",
  ] },
  { id: "ballTrack", group: "Receivers", title: "Ball in the air (receiver)", text: [
    "Switches from his route to the ball only once HE has seen it.",
    "Ball coming from behind (corner, wheel): opens his hips up to 60° to find it, trading a little speed.",
  ] },
  { id: "stalk", group: "Receivers", title: "Stalk block (runs)", text: [
    "Blocks the defender aligned on him (matched at the snap by alignment, mostly width).",
    "Full speed until ~2.5 yd away, then breaks down. Once engaged he stays between his man and the ball.",
  ] },
  { id: "convoy", group: "Receivers", title: "After the catch: convoy", text: [
    "When a teammate catches it, every other receiver blocks: the nearest DB/LB he can see within ~12 yd.",
    "If nobody is near, he runs alongside and ahead of the carrier.",
  ] },
  // Defensive line
  { id: "getOff", group: "Defensive line", title: "Get-off to the gap", text: [
    "Waits for his snap reaction, then for ~0.45 s attacks his gap landmark 1½ yd into the backfield.",
    "Gaps move with the offensive line's flow, not with the one blocker on him.",
  ] },
  { id: "rushMoves", group: "Defensive line", title: "Pass-rush moves", text: [
    "Blocked: if the blocker is off his line to the QB, attacks the open shoulder.",
    "Squared up: counter move to a random side, re-picked every 0.5–1.2 s.",
    "Free: takes the intercept angle to where the QB is going.",
  ] },
  { id: "gapHold", group: "Defensive line", title: "Run fit: hold the gap", text: [
    "Fights to stay in his gap.",
    "Goes to make the play when the ball is coming to his gap, the carrier is within ~2 yd, or the ball is past the line.",
  ] },
  { id: "passAway", group: "Defensive line", title: "Pass is away", text: [
    "Rushers don't chase a thrown ball. Once he sees the ball is gone he pulls up and finds it.",
  ] },
  { id: "endSit", group: "Defensive line", title: "Unblocked end: SIT", text: [
    "The end man on the line who finds nobody blocking him (takes a beat to know).",
    "Sit: stays square, squeezes a step, owns the QB. If the QB pulls it and comes his way he takes him right away.",
    "Seeing the give doesn't free him; he only chases the back after holding long enough to be sure.",
    "Each rep is a coin flip between sit and crash (or the lab's read-end setting).",
  ] },
  { id: "endCrash", group: "Defensive line", title: "Unblocked end: CRASH", text: [
    "Runs flat down the line at the back's track, shoulders to the sideline.",
    "If the QB pulls it he's committed and needs a beat to recognize it and redirect.",
  ] },
  { id: "pitchKey", group: "Defensive line", title: "Speed option pitch key", text: [
    "The playside end, left unblocked. Each rep he either crashes (takes the QB, forcing an early pitch) or feathers.",
    "Feathering: square between the QB and the pitch man, making the QB decide, and he takes whoever keeps it. Once pitched he pursues.",
  ] },
  // Linebackers
  { id: "runFirst", group: "Linebackers", title: "Run until pass is shown", text: [
    "A linebacker plays run until the offense shows pass: linemen set back (his run read drops under 40%), the QB winds up, or the ball's in the air.",
    "He never bails into coverage on a guess.",
    "Comes downhill at two-thirds speed, speeding up and running through it as the read firms up.",
  ] },
  { id: "gapFit", group: "Linebackers", title: "Gap fit (linebacker)", text: [
    "Fits his gap inside-out. The gap moves with the line's flow, and he leans toward the back's track (up to ~1.5 yd).",
    "A back running hard or clearly going elsewhere: flows to him with inside-out leverage instead of sitting in a gap he won't come to.",
    "A patient back keeps him in his gap.",
  ] },
  { id: "force", group: "Linebackers", title: "Force (set the edge)", text: [
    "Stays outside the ball, a few yards past the line, and keeps it inside (squeeze).",
    "Backside force (ball going away): stays home at depth for the cutback or reverse.",
    "Speed option to his side: he has the pitch man, playing outside-in on the back. With variance on he's sometimes late or takes the QB by mistake.",
  ] },
  { id: "alley", group: "Linebackers", title: "Alley (inside-out)", text: [
    "Fills inside-out, a step behind the force, on the carrier.",
  ] },
  { id: "underZone", group: "Linebackers", title: "Underneath zone (hook / curl / flat / hole)", text: [
    "Drops to his landmark facing the QB. The landmark shifts toward where the QB is looking.",
    "Any receiver about to be in his zone (~0.6 s ahead): gets into the throwing lane beneath him.",
    "The longer the QB stares there, the further in front of the receiver he sits to jump it.",
    "A receiver still running vertically gets carried to landmark depth rather than jumped.",
    "Hands a man off once a teammate's zone has him and that teammate is closer.",
  ] },
  { id: "tampaMike", group: "Linebackers", title: "Tampa 2 middle", text: [
    "Runs the deep middle (7–32 yd, landmark 15) and plays OVER the routes there (deep-zone rules), splitting the two safeties.",
  ] },
  { id: "robber", group: "Linebackers", title: "Robber", text: [
    "Sits in the hole at ~10 yd reading the QB's eyes to jump the in-breaker.",
  ] },
  { id: "greenDog", group: "Linebackers", title: "Man + green dog", text: [
    "Man on his assigned back/receiver.",
    "If his man stays in to block (after 0.8 s), he adds to the rush.",
  ] },
  { id: "creep", group: "Linebackers", title: "Mug creep", text: [
    "Shows linebacker depth, then walks up into the A gap before the snap.",
  ] },
  { id: "blitz", group: "Linebackers", title: "Blitz", text: [
    "Rushes like a lineman from his alignment: get-off to his gap, then rush moves.",
  ] },
  // Secondary
  { id: "deepZone", group: "Secondary", title: "Deep zone (all deep players)", text: [
    "Backpedals to his landmark with his eyes on the QB, feeling the receivers.",
    "The landmark keeps getting deeper as the play goes and stays 2 yd deeper than the deepest receiver near him.",
    "Flips his hips and runs when a receiver will be even with him within ~1.5 s (or the spot is far to the side); his head stays back on the QB.",
    "The deepest threat in his zone is his man. Two deep threats and no QB eyes: he splits them until one declares.",
    "Only hands a vertical to another deep defender, never to someone underneath.",
  ] },
  { id: "deepHalf", group: "Secondary", title: "Deep half (Cover 2)", text: [
    "Half the field from the middle to the sideline, 10+ deep. Landmark: 9 yd off the middle of the field at 19 deep.",
    "Uses all the deep-zone rules.",
  ] },
  { id: "deepThird", group: "Secondary", title: "Deep outside third (Cover 3)", text: [
    "Outside third, from ~7 yd off the ball to the sideline, 10+ deep. Landmark: 16 yd off the middle at 16 deep.",
  ] },
  { id: "middleThird", group: "Secondary", title: "Deep middle third (Cover 3)", text: [
    "The middle third (±9 yd), 10+ deep. Landmark: middle of the field at 16 deep.",
  ] },
  { id: "quarterOut", group: "Secondary", title: "Deep outside quarter (Cover 4 corner)", text: [
    "Outside quarter (10 yd off the middle to the sideline), 8+ deep. Landmark: 17 off the middle at 14 deep.",
  ] },
  { id: "quarterIn", group: "Secondary", title: "Deep inside quarter (Cover 4 safety)", text: [
    "Inside quarter (middle to 13 yd out), 8+ deep. Landmark: 6 off the middle at 14 deep.",
  ] },
  { id: "deepMiddle", group: "Secondary", title: "Deep middle (Cover 1 / free safety)", text: [
    "Middle of the field (±15 yd), 10+ deep. Landmark at 15 deep. Plays over everything.",
  ] },
  { id: "c2Corner", group: "Secondary", title: "Cover 2 corner (press, flat)", text: [
    "Pressed ~2½ yd off, then sinks to the flat (9 yd outside the ball to the sideline, up to 12 deep). Underneath-zone rules.",
  ] },
  { id: "curlFlat", group: "Secondary", title: "Curl-flat", text: [
    "From ~6 yd outside the ball to the sideline, up to 12 deep. Landmark: 12 off the middle at 8 deep.",
    "Underneath-zone rules: walls the curl, then gets to the flat.",
  ] },
  { id: "manCover", group: "Secondary", title: "Man coverage", text: [
    "Plays his man from what he SEES of him, with inside leverage.",
    "Cushion > 2 yd and he's going vertical: backpedal. Cushion gone: turn and run.",
    "He comes back: drive on him. He's breaking or settling: mirror.",
    "His read of the receiver's speed lags, so a hard cut wins separation. If he loses sight, he turns to find him (and pays for it).",
    "Tightness comes from the dynasty man rating.",
  ] },
  { id: "manRoll", group: "Secondary", title: "Man safety roll-down", text: [
    "Shows 10 deep, then rolls down before the snap to 5 yd off his man with inside leverage.",
  ] },
  { id: "c3Roll", group: "Secondary", title: "Cover 3 rolled safety", text: [
    "Shows 10 deep, then rolls down to ~6½ before the snap into his curl-flat.",
  ] },
  { id: "forceSafety", group: "Secondary", title: "Force safety", text: [
    "Pass first, but he's the edge: comes up to set it once his run read hits 52% (other deep DBs need ~72%).",
    "Goes full speed to the edge, right at the line.",
  ] },
  { id: "dbRun", group: "Secondary", title: "DB run support", text: [
    "Pass first. A corner needs ~74% sure it's a run (safety ~72%) before he gives up his coverage to fit his run lane.",
  ] },
  // Everyone
  { id: "snapReact", group: "Everyone", title: "Snap reaction", text: [
    "Defenders hold for a short reaction time (scaled by rating) before moving.",
  ] },
  { id: "readScreen", group: "Everyone", title: "Reading a screen", text: [
    "Comes off his drop or rush to attack the screen man once he believes it: deep defenders 75%, DL 60%, everyone else 50%. Only ~35% of rushers feel it at all.",
    "A ball thrown at or behind the line: rally to the man it's for.",
  ] },
  { id: "pursuit", group: "Everyone", title: "Pursuit angles", text: [
    "Aims where the carrier will be at full speed, not where he is now.",
    "With variance on, some reps overrun it or come too flat.",
  ] },
  { id: "ballDefense", group: "Everyone", title: "Ball in the air (defense)", text: [
    "Once he's seen the throw he plays the ball (linebackers slightly less eagerly than DBs). Rushers don't.",
  ] },
];
export const RULE_BY_ID = Object.fromEntries(RULES.map((r) => [r.id, r]));

// ── Routes in one line each. ──
export const ROUTE_TEXT = {
  hitch: "Hitch: vertical stem, sinks at 5, snaps back a yard toward the QB and settles.",
  hitch6: "Slot hitch: same as the hitch but at 6.",
  corner: "Corner (6): vertical stem, breaks at 6 to the sideline and up at 45°.",
  cornerDeep: "Deep corner: stem to 10, breaks to the sideline at 45°.",
  slant: "Slant: 2-yd stem, breaks inside hard (62°) across the face of the defense.",
  slantDeep: "Inside slant: breaks at 3 and flatter (68°): the second-level slant under the outside one.",
  post: "Post: 11-yd stem, breaks to the goalposts (40°).",
  deepPost: "Deep post: 14-yd stem, breaks to the goalposts.",
  out: "Speed out: sinks at 5 and snaps flat to the sideline.",
  drag: "Drag: 2-yd stem, then flat across the formation under the linebackers.",
  dragHigh: "High cross (mesh): 5-yd stem, then across; the other drag rubs under him.",
  crossDeep: "Deep cross: stem to 9, then across and slightly up.",
  cross: "Cross: stem to 5, then across the field toward the boot side.",
  fbFlat: "Fullback flat: out of the backfield to his side, into the flat.",
  kickFakeOut: "Kickout fake → out: runs the split-zone kickout path at the backside end, releases, then an out at ~3½ to the boot side.",
  kickFakeFlat: "Kickout fake → flat: fakes the kickout on the backside end, then out to the flat on the boot side.",
  bubble: "Bubble: bows back and out, catches it moving to the sideline, turns it up. Eyes on the QB.",
  tunnel: "Tunnel: one hard step upfield to sell the go, then back inside behind the line under the slot's block, facing the QB.",
  hbScreen: "HB screen: sells pass pro for 0.9 s, then leaks to the flat behind the line and settles.",
  wheel: "Wheel: out to the flat, then straight up the sideline.",
  stick: "Stick: 6 yd, turns to the QB and sits in the window.",
  flat: "Flat: widens, then flattens out to the sideline.",
  dig: "Dig: 14 yd, squares in across the field.",
  deepOut: "Deep out (sail): 12 yd, out toward the sideline, working a bit deeper.",
  curl: "Curl: 11 yd, sinks, comes back 1½ yd to the QB and sits.",
  inHigh: "In (high): 12 yd, squares in.",
  inShort: "In (low): 5 yd, squares in.",
  snag: "Snag: angles inside to 5–6 yd and settles in the window facing the QB.",
  rbCheck: "Check release: blocks 0.8 s, then leaks to the flat and sits.",
  go: "Go: outside release straight up the field on his landmark, finds the ball over his inside shoulder.",
  seam: "Seam: bends 2½ yd inside, then straight up the seam.",
};
const routeRules = (name) => {
  const legs = ROUTES[name] || [];
  const r = ["routeRunning"];
  if (legs.some((l) => l.type === "vertical")) r.push("vertical");
  if (legs.some((l) => l.type === "settle")) r.push("settle");
  r.push("ballTrack", "convoy");
  return r;
};

// ── Alignment words. ──
const sideWord = (x) => (x < 0 ? "left" : "right");
const yd = (n) => `${Math.round(Math.abs(n) * 2) / 2}`;

function receiverAlign(dx, dd) {
  const w = Math.abs(dx);
  const where = w >= 15 ? "Wide" : w >= 8 ? "Slot" : "Tight slot";
  return `${where} ${sideWord(dx)}, ${yd(dx)} yd from the ball, ${dd >= -1 ? "on the line" : "off the line"}`;
}

const TECH_WORDS = {
  0: "head-up on the center (0-tech)", 1: "center's shoulder (1-tech)", "2i": "inside shoulder of the guard (2i)", 2: "head-up on the guard (2-tech)",
  3: "outside shoulder of the guard (3-tech)", "4i": "inside shoulder of the tackle (4i)", 4: "head-up on the tackle (4-tech)",
  5: "outside shoulder of the tackle (5-tech)", "6i": "inside of where a TE would be (6i)", 6: "head-up on a TE spot (6)", 7: "outside a TE spot (7)", 9: "wide, outside a TE spot (9-tech)",
};
function techOf(dx) {
  let best = null;
  for (const [k, v] of Object.entries(TECH)) {
    const d = Math.abs(Math.abs(dx) - v);
    if (!best || d < best.d) best = { k, d };
  }
  return best && best.d < 0.35 ? best.k : null;
}
function overWhom(dx) {
  const a = Math.abs(dx);
  if (a < 0.5) return "the center";
  if (a < 1.1) return `the ${sideWord(dx)} A gap`;
  if (a < 1.8) return `the ${sideWord(dx)} guard`;
  if (a < 2.5) return `the ${sideWord(dx)} B gap`;
  if (a < 3.3) return `the ${sideWord(dx)} tackle`;
  if (a < 5.5) return `just outside the ${sideWord(dx)} tackle`;
  if (a < 8.5) return `apexed outside the ${sideWord(dx)} tackle`;
  return `out over the ${sideWord(dx)} slot`;
}
function defenderAlign(p) {
  const dx = p.home.x - CX;
  const dd = p.home.y - LOS;
  if (p.role === "DL" || (p.role === "LB" && dd < 2)) {
    const t = techOf(dx);
    const base = t === "0" ? "Head-up on the center (0-tech)" : t != null ? `${sideWord(dx) === "left" ? "Left" : "Right"}: ${TECH_WORDS[t]}` : `On the line, ${overWhom(dx)}`;
    return `${base}, on the ball`;
  }
  if (p.role === "LB" || (p.role === "S" && dd < 7) || p.position === "NB") return `${yd(dd)} yd deep, ${overWhom(dx)}`;
  if (p.role === "CB") return `${yd(dd)} yd off the ${sideWord(dx)} outside receiver${dd < 2.5 ? " (press)" : ""}`;
  return `${yd(dd)} yd deep, ${Math.abs(dx) < 1.5 ? "middle of the field" : `${yd(dx)} yd ${sideWord(dx)} of the ball`}`;
}

const GAP_WORDS = {
  A: "A gap (center–guard)", B: "B gap (guard–tackle)", C: "C gap (outside the tackle)", D: "D gap (outside the C)",
};
function gapText(gap) {
  if (!gap) return null;
  const s = gap.endsWith("L") ? "left" : "right";
  if (gap.startsWith("force")) return `Run fit: FORCE on the ${s}. Sets the edge and keeps the ball inside.`;
  if (gap.startsWith("alley")) return `Run fit: ALLEY on the ${s}. Fills inside-out behind the force.`;
  const g = GAP_WORDS[gap[0]];
  return g ? `Run fit: the ${s} ${g}.` : null;
}

const ZONE_RULE = {
  flat: "c2Corner", hook: "underZone", hole: "underZone", tampa: "tampaMike", deepHalf: "deepHalf", deepThird: "deepThird",
  middleThird: "middleThird", curlFlat: "curlFlat", hookIn: "underZone", quarterOut: "quarterOut", quarterIn: "quarterIn",
  robber: "robber", deepMiddle: "deepMiddle",
};
const ZONE_TEXT = {
  flat: "the flat", hook: "the hook-to-curl (hash out to the numbers, landmark ~11 deep)", hole: "the hole (middle, ~8 deep)",
  tampa: "the deep middle (Tampa runner)", deepHalf: "the deep half", deepThird: "the deep outside third", middleThird: "the deep middle third",
  curlFlat: "the curl-flat", hookIn: "the inside hook (landmark ~4½ off the ball, 9 deep)", quarterOut: "the outside deep quarter",
  quarterIn: "the inside deep quarter", robber: "the robber spot (hole at ~10, reading the QB)", deepMiddle: "the deep middle",
};
const isDeep = (z) => ["tampa", "deepHalf", "deepThird", "middleThird", "quarterOut", "quarterIn", "deepMiddle"].includes(z);

const RECEIVER_SPOT = { X: "the left outside receiver", Z: "the right outside receiver", H: "H (left slot / fullback)", Y: "Y (right slot)", RB: "the running back" };

// ── Offense ──
export const OFFENSE_IDS = ["LT", "LG", "C", "RG", "RT", "QB", "RB", "X", "H", "Y", "Z"];
export const DEFENSE_DEFAULT_IDS = ["DE-L", "DT-L", "DT-R", "DE-R", "WLB", "MLB", "SLB", "CB-L", "CB-R", "S-L", "S-R"];

export const offensePlays = () =>
  Object.entries(OFFENSE_PLAYS).map(([key, p]) => ({ key, label: p.label, type: p.type, formations: p.formations || [] }));
export const formationLabel = (k) => (FORMATIONS[k] ? FORMATIONS[k].label : k);

function playSummary(key, play, fk) {
  const ps = play.side || playsideOf(fk);
  const dir = ps > 0 ? "right" : "left";
  const bits = [];
  if (play.type === "run") {
    if (play.option) bits.push(`Speed option to the ${dir}. Line reaches, the playside end is the pitch key, and the QB attacks him.`);
    else if (play.qbRun === "draw") bits.push(`QB draw. The line shows pass for ${play.sell}s, then zone blocks; the back leads.`);
    else if (play.counter) bits.push(`GT counter read to the ${dir}. Backside guard kicks out, backside tackle wraps, the rest block down; the backside end is the QB's read.`);
    else if (play.zone === "power") bits.push(`Power to the ${dir}. Down blocks, the backside guard pulls and kicks out, H leads.`);
    else if (play.zone === "outside") bits.push(`Outside zone to the ${dir}. Reach steps, nobody left unblocked.`);
    else if (play.kick) bits.push(`Split zone to the ${dir}. Inside zone, with H coming across to kick out the backside end.`);
    else bits.push(`Inside zone to the ${dir}${play.read ? ". The backside end is left for the QB to read (SPACE pulls)" : ""}.`);
    if (play.rpo) bits.push("RPO: the backside slot runs a bubble, and a pulled ball can be thrown to him.");
  } else if (play.screen) bits.push(`${play.label}: line sells pass ${play.screen.release}s, then leads for ${play.screen.target}.`);
  else if (play.fake) bits.push(`Play action off ${play.fake === "inside" ? "split zone" : play.fake} (toward the ${dir}), QB boots back the other way.`);
  else bits.push(`Pass concept (${structureOf(fk)} version). Five-man protection; ${play.rbRoute ? "the back blocks first, then releases" : "the back stays in to block"}.`);
  return bits.join(" ");
}

function olNotes(p, play, fk, ps) {
  const a = p.assignment;
  const dir = ps > 0 ? "right" : "left";
  const order = ps > 0 ? ["RT", "RG", "C", "LG", "LT"] : ["LT", "LG", "C", "RG", "RT"]; // playside first
  const i = order.indexOf(p.id);
  const pos = ["Playside tackle", "Playside guard", "Center", "Backside guard", "Backside tackle"][i];
  if (a.kind === "passPro") {
    const n = ["Pass set: kick-slides back and lets the rusher come to him.", "Protection is big-on-big, called by the line. He takes the rusher across from him in order, and a spare lineman helps the nearest rusher."];
    if (p.id === "LT" || p.id === "RT") n.push("As a tackle he kicks out ~2 yd at most, so the edge rusher has to go the long way around.");
    return { notes: n, rules: ["passSet", "bigOnBig"] };
  }
  if (a.kind === "screen") {
    const sc = play.screen;
    return { notes: [`Pass sets for ${sc.release}s like a normal pass.`, `Then he lets his rusher go and releases to lead for ${sc.target}: blocks whoever is the biggest threat to him.`], rules: ["passSet", "screenLine"] };
  }
  const scheme = a.scheme;
  const pa = !!a.pa;
  const rules = [];
  const n = [];
  if (a.sell) { n.push(`Shows pass set for ${a.sell}s (the draw), then zone blocks to the ${dir}.`); rules.push("drawSell"); }
  if (scheme === "power") {
    const counter = !!play.counter;
    if (i === 0) { n.push(`${pos}: DOWN BLOCK on the man in the gap inside him; if nobody's there, he doubles the guard's man and one of them comes off to the backside linebacker.`); rules.push("downBlock", "combo"); }
    if (i === 1) { n.push(`${pos}: DOWN BLOCK on the man between him and the center. Nobody there → climbs to a linebacker.`); rules.push("downBlock", "climb"); }
    if (i === 2) { n.push("Center: BLOCKS BACK on the man over the pulling guard. Nobody → climbs."); rules.push("blockBack", "climb"); }
    if (i === 3) { n.push(`${pos}: PULLS. Skips behind the line and kicks out the playside end man on the line (${dir}).`); rules.push("pullKick"); }
    if (i === 4) {
      if (counter) { n.push(`${pos}: WRAPS behind the guard, up through the hole, and leads on the playside linebacker.`); rules.push("wrap"); }
      else { n.push(`${pos}: PULL CHECK. Steps into the gap the guard left and walls off anyone crashing down (his inside-gap man or the backside end).`); rules.push("pullCheck"); }
    }
    if (counter && i === 4) n.push("The backside end is left alone; he's the QB's read.");
    if (pa) { n.push("Play action: he blocks the power fake with the same calls, but nobody goes downfield. A climber holds the line instead."); rules.push("paLine"); }
    return { notes: n, rules };
  }
  const wide = scheme === "outside";
  n.push(wide ? `Reach step to the ${dir}, aiming for the defender's outside number.` : `Zone step to the ${dir}, square to the line.`);
  rules.push(wide ? "reachStep" : "zoneStep", "zoneRules", "combo", "climb", "driveBlock");
  if (i === 0) {
    if (play.option) n.push("Playside-most lineman: the end man outside him is the PITCH KEY, so he leaves him alone. He blocks anyone else in his area, or climbs.");
    else n.push("Playside-most lineman: owns everything outside his playside shoulder.");
  } else if (i === 4) {
    if (play.read && !play.rpo && !pa) n.push("Backside tackle: the backside end is NOT his; he's left for the QB's read. He blocks his own area or helps inside and climbs.");
    else if (play.rpo) n.push("Backside tackle: the backside end is left for the QB's read (RPO). He blocks his own area or helps inside and climbs.");
    else if (play.kick || (pa && play.fake === "inside")) n.push("Backside tackle: leaves the backside end for H's kickout. He blocks his own area or helps inside.");
    else if (wide && !play.option) n.push("Backside tackle: CUTS OFF the backside end. Nobody on the line is left unblocked.");
    else if (a.sell) n.push("Backside tackle: also owns the end outside him. Nobody's left unblocked on the draw.");
    else n.push("Backside tackle: blocks his area; the backside end man is left unblocked.");
  } else {
    n.push("Covered → blocks the man in his area. Uncovered → doubles his playside teammate's man, then climbs to a linebacker.");
  }
  if (pa) { n.push("Play action: sells the run with the same steps, but never goes downfield."); rules.push("paLine"); }
  return { notes: n, rules };
}

function qbNotes(play, fk, ps) {
  const dir = ps > 0 ? "right" : "left";
  const away = ps > 0 ? "left" : "right";
  if (play.option) return { notes: [`Has the ball from the snap and attacks the unblocked playside end (${dir}).`, "SPACE pitches to the back; otherwise he keeps it and turns it up (you control him)."], rules: ["speedOptionQB"] };
  if (play.qbRun === "draw") return { notes: ["Shotgun. Has the ball from the snap and shows pass while the line sells it.", "Then runs behind the zone blocks (you control him); the back leads."], rules: ["qbDrawQB"] };
  if (play.type === "run") {
    if (play.read) {
      const n = [`Takes the snap and rides the back to the mesh, eyes on the unblocked backside end (${away}).`, "SPACE pulls it; otherwise it's given at the mesh. After the give he carries out a fake."];
      if (play.rpo) n.push(`RPO: if he pulls it he can throw it to the bubble (${ps > 0 ? "H" : "Y"}).`);
      return { notes: n, rules: play.rpo ? ["zoneReadQB", "rpo"] : ["zoneReadQB"] };
    }
    return { notes: ["Takes the snap and hands it off at the mesh (no read), then carries out a fake."], rules: ["handoffQB"] };
  }
  if (play.fake) return { notes: [`Rides the back on the ${play.fake === "inside" ? "split zone" : "power"} fake toward the ${dir}.`, `Then auto-boots to the ${away} edge (8 yd outside, 6½ deep), shoulders turning with the run. WASD takes him over.`], rules: ["bootleg", "dropback"] };
  if (play.screen) return { notes: [play.drop ? `Deep drop (${play.drop} yd) to draw the rush up the field, then throws to ${play.screen.target}.` : `Normal drop, throws to ${play.screen.target} behind the slot's block.`], rules: ["dropback"] };
  return { notes: ["Shotgun, auto 2-yd drop until you move him; you read it and throw."], rules: ["dropback"] };
}

function rbNotes(p, play, fk, ps) {
  const a = p.assignment;
  const dir = ps > 0 ? "right" : "left";
  const f = FORMATIONS[fk];
  const align = f.rbX ? `Offset ${f.rbX < 0 ? "left" : "right"} of the QB, ${yd(f.rbDepth ?? -5.3)} yd deep` : `Pistol: straight behind the QB, ${yd(f.rbDepth ?? -7.5)} yd deep`;
  switch (a.kind) {
    case "rbPro": return { align, notes: ["Pass pro: scans beside the QB and takes the unblocked rusher closest to him."], rules: ["rbPassPro"] };
    case "route": return { align, notes: [ROUTE_TEXT[a.route] || a.route], rules: a.route === "rbCheck" ? ["checkRelease"] : ["routeRunning", "settle"] };
    case "fakeBack": return { align, notes: [`Takes the mesh and fakes the handoff (defenders who see it think he has it), then runs the fake into the line to the ${dir}.`], rules: ["meshTrack", "fakeCarry"] };
    case "pitchBack": return { align, notes: [`Pitch man: gets 4½ yd outside the QB and a yard behind, to the ${dir}, head on the QB.`, "Pitched → goes and gets it (then he's yours). QB keeps → gets in front and leads."], rules: ["pitchBack"] };
    case "lead": return { align, notes: [`Draw: shows pass pro beside the QB for ${a.sell}s, then leads through the inside hole.`, "Picks up a rusher nobody on the line has, otherwise the first linebacker nobody has."], rules: ["leadBlock"] };
    case "zoneBack": {
      const n = [];
      const r = ["meshTrack"];
      if (play.counter) { n.push(`Jab step away (to the ${ps > 0 ? "left" : "right"}), then back across to the mesh and follows the pullers to the ${dir}.`); r.push("counterStep"); }
      else if (play.zone === "power") n.push(`Mesh, then hits it to the ${dir} behind the pulling guard's kickout and H's lead.`);
      else if (play.zone === "outside") n.push(`Mesh, then runs wide to the ${dir} aiming outside the tackle; you pick the cut.`);
      else if (play.kick) n.push(`Mesh, then inside zone to the ${dir} with H kicking out the backside end (cutback lane behind it).`);
      else n.push(`Mesh, then inside zone to the ${dir}; you pick the cut.`);
      n.push("Once he has the ball you control him.");
      if (play.read) { n.push("If the QB pulls it: carries out the fake into the line."); r.push("fakeCarry"); }
      return { align, notes: n, rules: r };
    }
    default: return { align, notes: ["(No AI job for this spot.)"], rules: [] };
  }
}

function receiverNotes(p, play, fk, ps, num) {
  const a = p.assignment;
  const dd = p.home.y - LOS;
  const dx = p.home.x - CX;
  const isFb = p.position === "FB";
  const align = isFb ? `Fullback, ~2 yd behind the ${dx < 0 ? "left" : "right"} tackle` : `${receiverAlign(dx, dd)}${num ? ` (#${num} ${sideWord(dx)})` : ""}`;
  const dir = ps > 0 ? "right" : "left";
  switch (a.kind) {
    case "route": {
      const n = [ROUTE_TEXT[a.route] || `Route: ${a.route}`];
      if (play.rpo && a.route === "bubble") n.push("Only gets the ball if the QB pulls it; otherwise it's a decoy.");
      return { align, notes: n, rules: routeRules(a.route) };
    }
    case "stalk": return { align, notes: ["Run play: stalk blocks the defender aligned on him and stays between him and the ball."], rules: ["stalk"] };
    case "screenBlock": return { align, notes: [`Tunnel screen blocker: from the snap he goes to get the defender who's the biggest threat to ${play.screen.target}.`], rules: ["screenLine"] };
    case "kickout": return { align, notes: ["Split zone: crosses the formation behind the line and kicks out the backside end, inside-out."], rules: ["kickoutH"] };
    case "lead": return { align, notes: [`Power lead: gets to the hole just outside the playside tackle (${dir}), then up on the playside linebacker.`], rules: ["leadBlock"] };
    default: return { align, notes: ["(No AI job for this spot.)"], rules: [] };
  }
}

// Number receivers outside-in on each side (#1 = widest).
function receiverNumbers(players) {
  const wr = players.filter((p) => ["X", "H", "Y", "Z"].includes(p.id) && p.position !== "FB");
  const out = {};
  for (const s of [-1, 1]) {
    wr.filter((p) => Math.sign(p.home.x - CX) === s).sort((a, b) => Math.abs(b.home.x - CX) - Math.abs(a.home.x - CX)).forEach((p, i) => { out[p.id] = i + 1; });
  }
  return out;
}

// One play out of one formation. `forced`: the play doesn't list this
// formation in the sim (the admin added it) — built anyway when possible.
export function offenseMap(playKey, formationKey) {
  const play = OFFENSE_PLAYS[playKey];
  if (!play || !FORMATIONS[formationKey]) return null;
  let players;
  try { players = buildOffense(formationKey, playKey); } catch (e) { return null; }
  const ps = play.side || playsideOf(formationKey);
  const nums = receiverNumbers(players);
  const out = players.map((p) => {
    let r;
    if (p.role === "OL") r = { align: `${p.id === "C" ? "Center" : `${p.id[0] === "L" ? "Left" : "Right"} ${p.id[1] === "T" ? "tackle" : "guard"}`}`, ...olNotes(p, play, formationKey, ps) };
    else if (p.id === "QB") r = { align: "Shotgun, 5 yd deep", ...qbNotes(play, formationKey, ps) };
    else if (p.id === "RB") r = rbNotes(p, play, formationKey, ps);
    else r = receiverNotes(p, play, formationKey, ps, nums[p.id]);
    return { id: p.id, position: p.position, x: p.home.x - CX, y: p.home.y - LOS, ...r, art: offenseArt(p, play, ps) };
  });
  return {
    side: "O", key: playKey, label: play.label, formation: formationKey, formationLabel: formationLabel(formationKey),
    official: (play.formations || []).includes(formationKey), summary: playSummary(playKey, play, formationKey), players: out,
  };
}

// ── Defense: a coverage call is the "play", fronts are its "formations". ──
export const defenseCalls = () =>
  Object.entries(COVERAGES).map(([key, label]) => ({ key, label, fronts: Object.keys(FRONTS).filter((f) => coveragesFor(f).includes(key)) }));
export const frontLabel = (k) => FRONTS[k] || k;

function defenderNotes(p, all, coverage) {
  const a = p.assignment;
  const c = a.cover;
  const n = [];
  const rules = ["snapReact"];
  const onLine = all.filter((d) => d.home.y - LOS < 2 && (d.role === "DL" || d.role === "LB"));
  const side = Math.sign(p.home.x - CX) || 1;
  const endMan = onLine.includes(p) && !onLine.some((d) => d !== p && side * (d.home.x - p.home.x) > 0.3);
  if (a.creep) { n.push("Shows linebacker depth, then creeps up into the A gap before the snap."); rules.push("creep"); }
  if (p.role === "S" && c.type === "man" && p.home.y - LOS > 7) { n.push(`Shows ${yd(p.home.y - LOS)} deep, rolls down pre-snap to 5 yd off ${c.target}.`); rules.push("manRoll"); }
  if (p.role === "S" && c.type === "zone" && c.zone === "curlFlat") { n.push("Shows 10 deep, rolls down to ~6½ before the snap."); rules.push("c3Roll"); }

  if (c.type === "rush") {
    if (p.role === "DL") { n.push("Rush: get-off to his gap, then pass-rush moves. He doesn't chase a thrown ball."); rules.push("getOff", "rushMoves", "passAway"); }
    else if (p.home.y - LOS < 2) { n.push("Rushes off the edge from his spot on the line, like a lineman."); rules.push("getOff", "rushMoves", "passAway"); }
    else { n.push(`BLITZ: rushes through his gap (${a.gap || "—"}) like a lineman.`); rules.push("blitz", "rushMoves", "passAway"); }
  } else if (c.type === "zone") {
    n.push(`Pass: drops to ${ZONE_TEXT[c.zone] || c.zone}.`);
    if (isDeep(c.zone)) rules.push("deepZone");
    else rules.push("underZone");
    if (ZONE_RULE[c.zone] && !rules.includes(ZONE_RULE[c.zone])) rules.push(ZONE_RULE[c.zone]);
    if (coverage === "tampa2" && c.zone === "flat") n.push("Cover 2 corner: pressed, reroutes and sinks into the flat.");
  } else if (c.type === "man") {
    n.push(`Pass: MAN on ${c.target} (${RECEIVER_SPOT[c.target] || c.target}).`);
    rules.push("manCover");
    if (p.role === "LB" || p.role === "S") { n.push(`If ${c.target} stays in to block, he adds to the rush (green dog).`); rules.push("greenDog"); }
  }
  const g = gapText(a.gap);
  if (g) n.push(g);
  if (a.gap && a.gap.startsWith("force")) rules.push(p.role === "S" ? "forceSafety" : "force");
  else if (a.gap && a.gap.startsWith("alley")) rules.push("alley");
  else if (p.role === "DL") rules.push("gapHold");
  else if (p.role === "LB") rules.push("gapFit");
  if (p.role === "LB" && c.type !== "rush") { n.push("Plays run first: comes downhill until the line shows pass."); rules.push("runFirst"); }
  if (p.role === "CB" || (p.role === "S" && !(a.gap || "").startsWith("force"))) rules.push("dbRun");
  if (endMan) { n.push("End man on the line: if nobody blocks him on a run read, he SITS or CRASHES (coin flip each rep). On the speed option to his side he's the pitch key."); rules.push("endSit", "endCrash", "pitchKey"); }
  if (a.gap && a.gap.startsWith("force")) n.push("Speed option to his side: he has the pitch man.");
  rules.push("readScreen", "pursuit");
  if (c.type !== "rush") rules.push("ballDefense");
  return { notes: n, rules };
}

export function defenseMap(coverage, front) {
  if (!FRONTS[front] || !coveragesFor(front).includes(coverage)) return null;
  const players = buildDefense(front, coverage, 1);
  const rushers = players.filter((p) => p.assignment.cover.type === "rush").length;
  const deep = players.filter((p) => p.assignment.cover.type === "zone" && isDeep(p.assignment.cover.zone)).length;
  return {
    side: "D", key: coverage, label: COVERAGES[coverage], formation: front, formationLabel: frontLabel(front), official: true,
    summary: `${frontLabel(front)}, ${COVERAGES[coverage]}: ${rushers} rush, ${11 - rushers} cover, ${deep || "no"} deep zone defender${deep === 1 ? "" : "s"}. Drawn with the run strength to the right; the whole call mirrors when the offense's strength is left.`,
    players: players.map((p) => ({ id: p.id, position: p.position, x: p.home.x - CX, y: p.home.y - LOS, align: defenderAlign(p), ...defenderNotes(p, players, coverage), art: defenseArt(p, coverage) })),
    ghosts: REF_OFFENSE.map((q) => ({ id: q.id, x: q.home.x - CX, y: q.home.y - LOS })),
  };
}


// ── Play art: what each player does, as drawing primitives in yards relative
// to the ball (x right, y = depth past the line; offense is negative y).
//   { kind: "path", pts: [[x, y], …], style, end }  style: route | block | run | drop | fake | rush | zone | man | pre
//                                                    end: arrow | tee | dot | ring | null
//   { kind: "zone", x, y, rx, ry, deep }            the zone a dropping defender owns (around his landmark)
// Drawn from the same landmarks / gaps / zones the AI uses; blocking shows
// the scheme's footwork, not who ends up on whom (that's decided live). ──
const ART_MAX = 24; // nothing drawn deeper than this
const HALF = 160 / 6 - 1.5;
const clampX = (x) => Math.max(-HALF, Math.min(HALF, x));
const QB_AT = [0, -5];

function clipPts(pts) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = out[out.length - 1];
    const [x1, y1] = pts[i];
    if (y1 <= ART_MAX) { out.push([x1, y1]); continue; }
    const t = y1 === y0 ? 0 : (ART_MAX - y0) / (y1 - y0);
    out.push([x0 + (x1 - x0) * t, ART_MAX]);
    break;
  }
  return out;
}
const path = (pts, style, end = "arrow") => ({ kind: "path", pts: clipPts(pts), style, end });

// A route's landmarks, walked the way routes.js runs them.
function routeArt(name, hx, hy, fakeSide) {
  const legs = ROUTES[name] || [];
  const side = Math.sign(hx) || 1;
  const pts = [[hx, hy]];
  let bp = [hx, hy];
  let end = "arrow";
  for (const leg of legs) {
    if (leg.type === "stem") { bp = [leg.fromBreak ? bp[0] : hx, leg.depth]; pts.push(bp); }
    else if (leg.type === "comeback") {
      const dx = QB_AT[0] - bp[0], dy = QB_AT[1] - bp[1], L = Math.hypot(dx, dy) || 1;
      bp = [bp[0] + (dx / L) * leg.dist, bp[1] + (dy / L) * leg.dist]; pts.push(bp); end = "dot";
    } else if (leg.type === "settle") end = "dot";
    else if (leg.type === "spot") { bp = [clampX(hx + side * leg.dx), leg.dy]; pts.push(bp); }
    else if (leg.type === "wait") { bp = [side * 1.3, QB_AT[1] + 0.4]; pts.push(bp); }
    else if (leg.type === "kickFake") { const fs = fakeSide || 1; bp = [-fs * (2 * OL_SPLIT + 1.2) + fs * 0.4, -0.8]; pts.push(bp); }
    else if (leg.type === "angle") {
      const a = (leg.deg * Math.PI) / 180;
      const toward = leg.boot ? -(fakeSide || 1) : leg.dir === "in" ? -side : side;
      bp = [clampX(bp[0] + toward * Math.sin(a) * leg.length), bp[1] + Math.cos(a) * leg.length]; pts.push(bp); end = "arrow";
    } else if (leg.type === "vertical") { const lx = leg.fromBreak ? bp[0] : clampX(hx - side * leg.inset); bp = [lx, ART_MAX]; pts.push(bp); end = "arrow"; }
  }
  return [path(pts, "route", end)];
}

function offenseArt(p, play, ps) {
  const a = p.assignment;
  const hx = p.home.x - CX;
  const hy = p.home.y - LOS;
  const fakeSide = play.fake ? ps : null;
  const PT = 2 * OL_SPLIT * ps; // playside tackle x
  switch (a.kind) {
    case "passPro": {
      const out = Math.abs(hx) > 2 ? Math.sign(hx) * 0.8 : 0;
      return [path([[hx, hy], [hx + out, -2.3]], "block", "tee")];
    }
    case "screen": {
      const t = play.screen.target === "RB" ? [ps * 7, -2] : [12.5, 1.5];
      return [path([[hx, hy], [hx, -2]], "block", null), path([[hx, -2], [hx * 0.4 + t[0] * 0.6, t[1] + 1]], "block", "tee")];
    }
    case "zoneBlock": {
      const order = ps > 0 ? ["RT", "RG", "C", "LG", "LT"] : ["LT", "LG", "C", "RG", "RT"];
      const i = order.indexOf(p.id);
      const pa = !!a.pa;
      if (a.scheme === "power") {
        if (i <= 2) return [path([[hx, hy], [hx - ps * 1.1, pa ? -0.2 : 0.6]], "block", "tee")]; // down / back
        if (i === 3) return [path([[hx, hy], [hx + ps * 0.5, -1.9], [PT + ps * 2.4, -1.5], [PT + ps * 3.1, pa ? -0.6 : 0.2]], "block", "tee")]; // pull, kick out
        if (play.counter) return [path([[hx, hy], [hx + ps * 0.4, -2.2], [PT + ps * 0.6, -0.8], [PT + ps * 0.6, 3.5]], "block", "tee")]; // wrap
        return [path([[hx, hy], [hx + ps * 0.8, -1.2]], "block", "tee")]; // pull check
      }
      const wide = a.scheme === "outside";
      const step = wide ? 1.1 : 0.6;
      const pts = [[hx, hy]];
      if (a.sell) pts.push([hx, -1.6]);
      pts.push([hx + ps * step, -0.8], [hx + ps * step * 2, pa ? -0.3 : 1.2]);
      return [path(pts, "block", "tee")];
    }
    case "human": {
      if (play.option) return [path([[0, -5], [ps * 3, -3.6], [ps * 6, -0.6], [ps * 7, 2.5]], "run")];
      if (play.qbRun === "draw") return [path([[0, -5], [0, -6.2]], "drop", null), path([[0, -6.2], [ps * 0.7, -1], [ps * 0.7, 3]], "run")];
      if (play.fake) return [path([[0, -5], [ps * 0.5, -5.4]], "fake", null), path([[ps * 0.5, -5.4], [-ps * 8, -6.5]], "drop")];
      return [path([[0, -5], [0, -5 - (play.drop ?? 2)]], "drop", "dot")];
    }
    case "qbMesh": {
      const art = [path([[0, -5], [-ps * 4, -7]], "fake")];
      if (play.read) art.push(path([[0, -5], [-ps * 3.5, -3.8], [-ps * 6, 1.5]], "fake")); // the pull, if he pulls
      return art;
    }
    case "rbPro": return [path([[hx, hy], [(Math.sign(hx) || -1) * 1.3, -4.6]], "block", "tee")];
    case "route": return routeArt(a.route, hx, hy, fakeSide);
    case "fakeBack": return [path([[hx, hy], [ps * 0.9, -4.7], [ps * 2.8, 1]], "fake")];
    case "pitchBack": return [path([[hx, hy], [ps * 4.5, -5.6], [ps * 9, -1.2]], "run")];
    case "zoneBack": {
      const mesh = [ps * 0.9, -4.7];
      const pts = [[hx, hy]];
      if (play.counter) pts.push([hx - ps * 0.9, hy + 0.25]);
      pts.push(mesh);
      if (play.zone === "outside") pts.push([ps * 4.5, -2.4], [ps * 7, 1.8]);
      else if (play.zone === "power") pts.push([ps * 3.2, -0.6], [ps * 3.6, 3.2]);
      else pts.push([ps * 2.2, -1], [ps * 2.6, 3.2]);
      return [path(pts, "run")];
    }
    case "lead": {
      if (p.id === "RB") return [path([[hx, hy], [(Math.sign(hx) || 1) * 1.2, -4.4], [ps * 0.75, -0.3], [ps * 0.75, 3]], "block", "tee")];
      return [path([[hx, hy], [PT + ps * 0.9, -0.3], [PT + ps * 0.9, 3.5]], "block", "tee")];
    }
    case "kickout": {
      const ex = -ps * (2 * OL_SPLIT + 1.2);
      return [path([[hx, hy], [-ps * 1.5, -2.3], [ex + ps * 0.4, -0.4]], "block", "tee")];
    }
    case "stalk": return [path([[hx, hy], [hx, 3.5]], "block", "tee")];
    case "screenBlock": return [path([[hx, hy], [hx + (Math.sign(hx) || 1) * 3.5, 3]], "block", "tee")];
    default: return [];
  }
}

// The defense is drawn against a plain 2x2 (Spread Weak — strength right).
const REF_OFFENSE = buildOffense("spreadWeak", "hitches");
const refAt = (id) => { const q = REF_OFFENSE.find((o) => o.id === id); return q ? [q.home.x - CX, q.home.y - LOS] : null; };

function defenseArt(p, coverage) {
  const a = p.assignment;
  const c = a.cover;
  const art = [];
  let at = [p.home.x - CX, p.home.y - LOS];
  // Pre-snap movement: mug creep, man safety roll-down, Cover 3 roll.
  let pre = null;
  if (a.creep) pre = [a.creep.x - CX, a.creep.y - LOS];
  else if (p.role === "S" && c.type === "man" && at[1] > 7) {
    const m = refAt(c.target);
    if (m && m[1] > -2) pre = [m[0] - (Math.sign(m[0]) || 1) * 0.8, m[1] + 5];
  } else if (p.role === "S" && c.type === "zone" && c.zone === "curlFlat") pre = [at[0], 6.5];
  if (pre) { art.push(path([at, pre], "pre", "dot")); at = pre; }
  if (c.type === "rush") {
    const gx = a.gapX != null ? a.gapX - CX : at[0];
    art.push(path([at, [gx, -1.5], [gx * 0.45, -4.3]], "rush"));
  } else if (c.type === "zone" && c.def) {
    const z = c.def;
    const deep = z.kind === "over";
    const lm = [z.home.x - CX, Math.min(z.home.d, ART_MAX - 2)];
    const w = (Math.min(z.box.x1, CX + 26.7) - Math.max(z.box.x0, CX - 26.7)) / 2;
    art.push({ kind: "zone", x: lm[0], y: lm[1], rx: Math.max(3, Math.min(w * 0.8, 11)), ry: deep ? 4 : 2.6, deep });
    art.push(path([at, lm], "zone", null));
  } else if (c.type === "man") {
    const m = refAt(c.target);
    if (m) art.push(path([at, m], "man", "ring"));
  }
  return art;
}

export { FORMATIONS, FRONTS, OL_SPLIT };
