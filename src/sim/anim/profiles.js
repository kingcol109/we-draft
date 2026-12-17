// src/sim/anim/profiles.js — the first animation / AI profiles for every position, for the 3D proof of concept
// (Admin → Football Sim → 3D). Written 2026-12-15 from the admin's Motion Lab tags and notes on the first
// tagged game (2026w10 Ohio State O vs Oregon).
//
// The 2D sim stays in charge of WHERE everyone goes and WHY (leverage, landmarks, reads, blocks, tackles).
// A profile only says how a position should LOOK doing it:
//   film   what the admin's tags show for this position (their own words), so the AI rules can be checked
//          against real players
//   ai     the behaviour those notes describe, and whether the 2D sim already does it ("sim") or not yet
//          ("todo") — the todo lines are candidates for the playbook notes / later AI work
//   anim   sim state -> which tagged clips play: `own` actions of this position first, then `borrow`
//          [position, action] pairs, then a stand-in; `yaw` "start" keeps the clip's own body turn against
//          his team's forward (a kick-slide, a hip opening), "follow" squares the pose to where the sim has
//          him facing; `seek` "snap" lines the clip up on the snap, "speed" starts it where the film player
//          moves as fast as the sim player, "start" plays it from its first frame, "key" lines up its key
//          moment (the release of a throw) on the sim event
//
// EDGE is new: the 2D sim's DE. Until there are EDGE tags, his clips are the DL tags whose notes are edge
// work (EDGE_FROM_DL); the Motion Lab now has an EDGE position to tag going forward.

export const EDGE_FROM_DL = [
  { game: "2026w10_OSU-O_vs_ORE", play: 31, pid: 21, why: "EDGE works outside move" },
  { game: "2026w10_OSU-O_vs_ORE", play: 52, pid: 21, why: "Stand up edge works inside stunt" },
  { game: "2026w10_OSU-O_vs_ORE", play: 60, pid: 18, why: "outside stunt ED" },
  { game: "2026w10_OSU-O_vs_ORE", play: 22, pid: 20, why: "starts outside then works inside" },
  { game: "2026w10_OSU-O_vs_ORE", play: 52, pid: 20, why: "works outside pass rush" },
];

// Sim player -> profile. The sim's DE is the EDGE; the nickel back plays the CB / hook role, so he's a DB.
export function profileKeyOf(p) {
  const id = p.id || "";
  if (p.position === "OL") return id === "C" ? "C" : id === "LG" || id === "RG" ? "OG" : "OT";
  if (p.position === "DE") return "EDGE";
  if (p.position === "DT" || p.position === "NT") return "DL";
  if (/LB$/.test(p.position)) return "LB";
  if (["CB", "NB", "FS", "SS", "S"].includes(p.position)) return "DB";
  // the H-back (King / Queen sets: offset fullback) blocks, kicks out and runs routes like a tight end
  if (p.position === "FB") return "TE";
  return p.position; // QB, RB, WR, TE
}

const S = "sim", T = "todo";

export const PROFILES = {
  QB: {
    label: "Quarterback",
    film: [
      "QB scans then dumps off ball (shotgun drop, p52)",
      "quick pass (p45) · back pedals and then dump off — reference for screen passes (p60)",
      "play action then deep pass (p7) · play action screen (p16) · good play action and then throwing motion (p56)",
      "QB takes bad snap, steps up in pocket then throws (p10) · avoids pressure and then throws (p64) · designed roll out (p38) · great scramble clip (p41)",
      "takes sack but goes missing (p22) · under center toss (p9)",
    ],
    ai: [
      [S, "Shotgun catch, eyes downfield, set feet and throw on time (Smash: hitch / corner read)"],
      [S, "Zone read: ride the mesh, read the end, give or pull"],
      [T, "Scan the field before the throw — the head should move through the read, not lock on"],
      [T, "Step up in the pocket when the edge pressure gets deep; slide / escape and still throw"],
      [T, "Carry-out fake after the give (sell the keep) — no tag yet"],
    ],
    built: { snapCatch: "Catching the snap", drop: "Dropback", pocket: "In the pocket (scanning)", stepUp: "Stepping up / sliding", throw: "Throw", afterThrow: "After the throw" },
    anim: {
      stance: { own: ["Shotgun drop"], borrow: [["QB", "Throw"]], yaw: "start", seek: "snap" },
      // the dropback (catch the snap → drop → pocket / scan / step up → throw) is built from the sim every frame,
      // not a clip (qbPasser.js, user 2026-12-15: the film drops all had a throw baked in)
      mesh: { own: ["Handoff"], borrow: [["QB", "Play-action fake"]], yaw: "start", seek: "snap" },
      // after the give he runs like he still has it (the arms tuck an empty "ball" — procedural.js)
      carryOut: { own: ["Designed run", "Scramble"], borrow: [["RB", "Handoff run"]], yaw: "follow", seek: "speed" },
      qbRun: { own: ["Designed run", "Scramble"], borrow: [["RB", "Handoff run"]], yaw: "follow", seek: "speed" },
      tackled: { own: ["Sack taken"], borrow: [["General", "Falling down"]], yaw: "follow", seek: "start" },
    },
  },
  RB: {
    label: "Running back",
    film: [
      "reads then decides (p4) · takes handoff in pistol then tries to avoid at LOS (p13)",
      "RB bounces a lot of read but route looks good, some jankiness (p11)",
      "catches ball in flat then tries to avoid (p27) · receives toss then presses LOS (p9)",
      "lead block: more of a TE clip but some good open field blocking (p9)",
    ],
    ai: [
      [S, "Inside zone: press the play-side A gap, then bang / bend / bounce on the cleanest lane"],
      [S, "Pass pro: check his side, pick up the free rusher"],
      [T, "Read the blocks with his eyes before the cut (the 'reads then decides' clip) — the sim cuts without a visible read"],
      [T, "Avoid at the LOS (jump cut / shuffle) before contact, not only in the open field"],
    ],
    anim: {
      stance: { own: ["Read", "Swing Route"], borrow: [["RB", "Toss"]], yaw: "start", seek: "snap" },
      passPro: { own: ["Pass protection"], borrow: [["OG", "Pass set"], ["OT", "Pass set"]], yaw: "start", seek: "snap" },
      mesh: { own: ["Read", "Handoff run"], borrow: [["RB", "Toss"]], yaw: "follow", seek: "snap" },
      fake: { own: ["Handoff run", "Read"], borrow: [["QB", "Scramble"]], yaw: "follow", seek: "speed" },
      carry: { own: ["Handoff run", "Bounce outside", "Toss"], borrow: [["QB", "Scramble"]], yaw: "follow", seek: "speed" },
      cut: { own: ["Cut", "Juke", "Bounce outside"], borrow: [["DB", "COD"]], yaw: "follow", seek: "speed" },
      route: { own: ["Swing Route", "Route"], borrow: [["WR", "Release"]], yaw: "follow", seek: "speed" },
      tackled: { own: ["Tackled"], borrow: [["General", "Falling down"]], yaw: "follow", seek: "start" },
      after: { own: ["Read"], borrow: [["General", "Hands on hips / resting"]], yaw: "follow", seek: "speed" },
    },
  },
  WR: {
    label: "Receiver",
    film: [
      "release against press then worked inside (p2) · great release and some good break (p60) · some good movement stuff (p38)",
      "good post but gets lost (p7)",
      "good dig and then catch action with tackle (p56)",
      "stop screen then fights outside (p16)",
    ],
    ai: [
      [S, "Smash: X / Z hitch at 5 sitting in the window, H / Y corner at 10–12 over the flat defender"],
      [S, "Stalk block the corner on runs"],
      [T, "Release with a plan vs press (hands, a stem inside or outside), not a straight run"],
      [T, "Sink the hips at the break (hitch / corner) — needs Curl and Corner tags"],
      [T, "Catch with the hands away from the body, then turn upfield"],
    ],
    anim: {
      stance: { own: ["Release"], borrow: [["WR", "Screen"]], yaw: "start", seek: "snap" },
      release: { own: ["Release"], borrow: [["WR", "Post"]], yaw: "follow", seek: "snap" },
      "route:hitch": { own: ["Curl", "In / dig"], borrow: [["WR", "Release"]], yaw: "follow", seek: "speed" },
      "route:corner": { own: ["Corner", "Post"], borrow: [["WR", "Release"]], yaw: "follow", seek: "speed" },
      route: { own: ["Go", "Post", "Release"], borrow: [], yaw: "follow", seek: "speed" },
      catch: { own: ["Catch"], borrow: [["RB", "Catch"]], yaw: "follow", seek: "speed" },
      rac: { own: ["Run after catch"], borrow: [["RB", "Handoff run"], ["DB", "Pursuit"]], yaw: "follow", seek: "speed" },
      stalk: { own: ["Stalk block", "Screen"], borrow: [["TE", "Run block"], ["RB", "Lead block"]], yaw: "follow", seek: "snap" },
      tackled: { own: [], borrow: [["General", "Falling down"]], yaw: "follow", seek: "start" },
      after: { own: [], borrow: [["General", "Hands on hips / resting"], ["DB", "Pursuit"]], yaw: "follow", seek: "speed" },
    },
  },
  TE: {
    label: "Tight end",
    film: [
      "works off of double team to next level (p11) · double then climb (p24)",
      "in motion then blocks (p16)",
    ],
    ai: [
      [S, "Zone: step, help on the double, climb to the backer"],
      [T, "Come off the double at the right time (the LB's depth / the DL controlled)"],
    ],
    anim: {
      stance: { own: ["Run block", "Climb"], borrow: [["OT", "Pass set"]], yaw: "start", seek: "snap" },
      zoneStep: { own: ["Run block", "Down Block"], borrow: [["OT", "Zone"]], yaw: "start", seek: "snap" },
      driveBlock: { own: ["Run block", "Inline block"], borrow: [["OT", "Run block (drive)"]], yaw: "follow", seek: "snap" },
      climb: { own: ["Climb"], borrow: [["OT", "Climb to LB"]], yaw: "follow", seek: "speed" },
      passSet: { own: ["Pass protection"], borrow: [["OT", "Pass set"]], yaw: "start", seek: "snap" },
      route: { own: ["Route", "Release"], borrow: [["WR", "Release"]], yaw: "follow", seek: "speed" },
    },
  },
  OT: {
    label: "Tackle",
    film: [
      "good pass set / hand fighting (p56) — plus 9 more clean pass sets (p2, p7, p10, p22, p45, p52, p68)",
      "Zone steps and then hand fight (p13) · some good double looking to climb but doesn't (p13)",
      "fights DL outside (p20) · pull check (p20) · whiffs in second level (p6)",
    ],
    ai: [
      [S, "Kick-slide to the rusher's landmark, keep inside-out leverage, punch and mirror"],
      [S, "Inside zone: zone step play side, double with the guard, climb when the DL is handled"],
      [T, "Hand fight once engaged (re-fit the hands) instead of a static lock — the film shows constant hand work"],
      [T, "Decide on the double: stay on it or climb (the film tackle looks to climb but doesn't)"],
      [T, "Second level: under-control approach, with a real chance to whiff in space"],
    ],
    anim: {
      stance: { own: ["Pass set", "Zone"], borrow: [["OG", "Pass set"]], yaw: "start", seek: "snap" },
      passSet: { own: ["Pass set"], borrow: [["OG", "Pass set"]], yaw: "start", seek: "snap" },
      passProEngaged: { own: ["Pass set"], borrow: [["OG", "Hand Fight PB"]], prefer: /hand/i, yaw: "start", seek: "snap" },
      zoneStep: { own: ["Zone"], borrow: [["OG", "Zone"], ["TE", "Run block"]], yaw: "start", seek: "snap" },
      driveBlock: { own: ["Zone", "Run block (drive)", "Double team"], borrow: [["OG", "Zone"]], yaw: "follow", seek: "snap" },
      climb: { own: ["Climb to LB"], borrow: [["OG", "Climb to LB"], ["TE", "Climb"]], yaw: "follow", seek: "speed" },
    },
  },
  OG: {
    label: "Guard",
    film: [
      "Hand fights with guy in front (p7)",
      "helps out LT after blocking no one (p7) · passes off stunt (p60) · passes off stunt and then helps (p60)",
      "good zone steps and then driven backward (p13)",
      "first part missing but comes into second level under control (p4)",
    ],
    ai: [
      [S, "Pass set: short set, keep the A / B gap closed, punch"],
      [S, "Inside zone: zone step, combo with the center / tackle"],
      [T, "Uncovered guard: look for work — help the tackle / center when no one comes (\"blocking no one\" → help)"],
      [T, "Pass off a stunt: hand the looper's man to his neighbour and pick up the looper"],
      [T, "Can be driven backward by a strong DL (losing the rep, not only win / stalemate)"],
    ],
    anim: {
      stance: { own: ["Pass set", "Hand Fight PB"], borrow: [["OT", "Pass set"]], yaw: "start", seek: "snap" },
      passSet: { own: ["Pass set"], borrow: [["OT", "Pass set"]], yaw: "start", seek: "snap" },
      passProEngaged: { own: ["Hand Fight PB", "Pass Help", "Pass set"], borrow: [["OT", "Pass set"]], yaw: "start", seek: "snap" },
      zoneStep: { own: ["Zone"], borrow: [["OT", "Zone"]], yaw: "start", seek: "snap" },
      driveBlock: { own: ["Zone", "Run block (drive)", "Double team"], borrow: [["OT", "Zone"], ["OT", "Run block (drive)"]], yaw: "follow", seek: "snap" },
      climb: { own: ["Climb to LB"], borrow: [["OT", "Climb to LB"], ["TE", "Climb"]], yaw: "follow", seek: "speed" },
    },
  },
  C: {
    label: "Center",
    film: [
      "pass set (p2, p68) · scans (p60) — an uncovered center looking for work",
      "down block (p16)",
    ],
    ai: [
      [S, "Snap, then set / zone step"],
      [T, "Snap-and-step: the first frame after the snap is the snap itself (no Snap tag yet)"],
      [T, "Uncovered: scan for the blitz / stunt, then help (\"scans\")"],
    ],
    anim: {
      stance: { own: ["Pass set", "Snap"], borrow: [["OG", "Pass set"]], yaw: "start", seek: "snap" },
      passSet: { own: ["Pass set"], borrow: [["OG", "Pass set"]], yaw: "start", seek: "snap" },
      passProEngaged: { own: ["Pass set"], borrow: [["OG", "Hand Fight PB"]], yaw: "start", seek: "snap" },
      zoneStep: { own: ["Down Block", "Zone"], borrow: [["OG", "Zone"]], yaw: "start", seek: "snap" },
      driveBlock: { own: ["Down Block", "Run block (drive)"], borrow: [["OG", "Zone"]], yaw: "follow", seek: "snap" },
      climb: { own: ["Climb to LB"], borrow: [["OG", "Climb to LB"]], yaw: "follow", seek: "speed" },
    },
  },
  DL: {
    label: "Interior DL",
    film: [
      "hand fights then penetrates gap (p22) · some good get off / engage (p41)",
      "double team loss (p56)",
      "inside stunt DT (p60)",
      "Man at LOS drops (p41) · behind in pursuit (p11) · breaks down (tackle, p22)",
    ],
    ai: [
      [S, "Get off on the ball, attack the gap, shed and pursue"],
      [T, "Hand fight first, then penetrate — the win comes from the hands, not just a speed check"],
      [T, "Doubles can be lost (driven off the ball) — the film DT gets moved"],
      [T, "Stunts (inside / outside) — Tampa 2 calls none yet"],
      [T, "Break down before the tackle instead of running through it"],
    ],
    anim: {
      stance: { own: ["Get-off", "Pass rush"], borrow: [], yaw: "start", seek: "snap" },
      getOff: { own: ["Get-off", "Pass rush"], borrow: [], yaw: "start", seek: "snap" },
      rush: { own: ["Pass rush", "Stunt"], borrow: [], yaw: "follow", seek: "snap" },
      rushEngaged: { own: ["Pass rush", "Double Team"], borrow: [], prefer: /hand|double/i, yaw: "start", seek: "snap" },
      runFit: { own: ["Run fit", "Double Team"], borrow: [["LB", "Run fit"]], yaw: "start", seek: "snap" },
      pursuit: { own: ["Pursuit"], borrow: [["LB", "Pursuit"], ["DB", "Pursuit"]], yaw: "follow", seek: "speed" },
      tackle: { own: ["Tackle", "Sack"], borrow: [["DB", "Tackle"], ["LB", "Tackle"]], yaw: "follow", seek: "start" },
      after: { own: ["Pursuit"], borrow: [["General", "Hands on hips / resting"]], yaw: "follow", seek: "speed" },
    },
  },
  EDGE: {
    label: "Edge rusher (new)",
    film: [
      "EDGE works outside move (p31 #21)",
      "Stand up edge works inside stunt (p52 #21)",
      "outside stunt ED (p60 #18)",
      "starts outside then works inside (p22 #20)",
      "works outside pass rush (p52 #20)",
      "(tagged as DL — tag these as EDGE from now on)",
    ],
    ai: [
      [S, "Align outside the tackle, rush the C gap, keep contain"],
      [T, "Rush plan: win outside first, then counter inside when the tackle over-sets (\"starts outside then works inside\")"],
      [T, "Stand-up (two-point) alignment as an option, not only a three-point stance"],
      [T, "Stunts: the edge loops inside / the DT loops outside — Tampa 2 calls none yet"],
      [T, "Vs the run: set the edge / squeeze, and be the read man on zone read (crash or sit) — no tags yet"],
    ],
    anim: {
      stance: { edge: true, own: ["Get-off", "Stance (two-point)"], borrow: [["DL", "Pass rush"]], yaw: "start", seek: "snap" },
      getOff: { edge: true, own: ["Get-off", "Speed rush"], borrow: [["DL", "Get-off"]], yaw: "start", seek: "snap" },
      rush: { edge: true, own: ["Speed rush", "Outside move", "Inside move"], borrow: [["DL", "Pass rush"]], yaw: "follow", seek: "snap" },
      rushEngaged: { edge: true, own: ["Outside move", "Inside move", "Long arm", "Bull rush"], borrow: [["DL", "Pass rush"]], yaw: "start", seek: "snap" },
      runFit: { own: ["Set the edge", "Squeeze / spill", "Contain"], borrow: [["DL", "Double Team"], ["LB", "Run fit"]], yaw: "start", seek: "snap" },
      pursuit: { own: ["Pursuit"], borrow: [["DL", "Pursuit"], ["LB", "Pursuit"]], yaw: "follow", seek: "speed" },
      tackle: { own: ["Tackle", "Sack"], borrow: [["DL", "Tackle"], ["LB", "Tackle"]], yaw: "follow", seek: "start" },
      after: { own: ["Pursuit"], borrow: [["DL", "Pursuit"]], yaw: "follow", seek: "speed" },
    },
  },
  LB: {
    label: "Linebacker",
    film: [
      "read and then fills (p6) · fills then takes on block (p9)",
      "good run fit then attacks outside hip (p13) · run fit takes on block (p24)",
      "sees screen and attacks (p16) · scrapes and then is blocked (p20)",
      "breaks down well but goes missing at tackle (p9)",
      "LB makes call presnap and then reacts after play (p34)",
    ],
    ai: [
      [S, "Read step, fit his gap, scrape over the top, pursue inside-out"],
      [S, "Tampa 2: the MIKE opens and runs the deep middle; the WILL / nickel take the hook-curl"],
      [T, "A visible read step (eyes in the backfield) before he commits"],
      [T, "Take on the block with the outside shoulder and keep the outside arm free (\"attacks outside hip\")"],
      [T, "Pre-snap: point and make the call"],
      [T, "No LB zone drop tags yet — the Tampa MIKE run borrows DB drops"],
    ],
    anim: {
      stance: { own: ["Read step", "Run fit"], borrow: [["DB", "Zone drop"]], yaw: "start", seek: "snap" },
      readStep: { own: ["Read step"], borrow: [["LB", "Run fit"]], yaw: "start", seek: "snap" },
      zoneDrop: { own: ["Zone drop"], borrow: [["DB", "Zone drop"], ["DB", "Backpedal"]], yaw: "start", seek: "snap" },
      tampaRun: { own: ["Zone drop"], borrow: [["DB", "Zone drop"], ["DB", "COD"]], yaw: "follow", seek: "speed" },
      fill: { own: ["Fill", "Run fit"], borrow: [["DB", "Pursuit"]], yaw: "follow", seek: "speed" },
      runFit: { own: ["Run fit", "Fill"], borrow: [["DL", "Double Team"]], yaw: "start", seek: "snap" },
      breakOnBall: { own: ["Pursuit"], borrow: [["DB", "COD"]], yaw: "follow", seek: "speed" },
      pursuit: { own: ["Pursuit"], borrow: [["DB", "Pursuit"]], yaw: "follow", seek: "speed" },
      tackle: { own: ["Tackle"], borrow: [["DB", "Tackle"], ["DL", "Tackle"]], yaw: "follow", seek: "start" },
      after: { own: ["Pursuit"], borrow: [["General", "Hands on hips / resting"]], yaw: "follow", seek: "speed" },
    },
  },
  DB: {
    label: "Corner / safety / nickel",
    film: [
      "reads run then drops; COD here is really good and burst after changing direction (p2, graded Good) · good COD (p45)",
      "contacts WR then sits in zone (p10) · fights downhill and picks up flat (p22) — the Tampa 2 corner",
      "passes one off picks up another (p31) · picks up underneath (p31)",
      "some good hip opening here (p41) · opens up hips and picks up route (p52)",
      "some jankiness but stays in phase (man, p22)",
      "fills vs run (p4) · fills alley vs run avoids blocker (p6) · washed vs run (p11) · starts in backpedal then realizes it's a run (p11)",
      "fights off screen block then goes after WR (p16) · good pursuit then tackle (p24) · good tackle stuff (p56)",
    ],
    ai: [
      [S, "Tampa 2 corner: jam / re-route the #1, sink and sit in the flat"],
      [S, "Deep-half safety: backpedal, stay over the top of the #2, break on the throw"],
      [S, "Run: fill the alley / force, pursue inside-out"],
      [T, "Zone hand-off: pass one receiver off and pick up the next (pattern matching)"],
      [T, "Open the hips to the route (a real hip turn, not a turn-in-place)"],
      [T, "COD with a burst out of the break (the graded-Good clip)"],
      [T, "Avoid / fight off a blocker on the way to the ball, not just stick"],
    ],
    anim: {
      stance: { own: ["Zone drop", "Backpedal"], borrow: [], yaw: "start", seek: "snap" },
      zoneDrop: { own: ["Zone drop", "Backpedal"], borrow: [], yaw: "start", seek: "snap" },
      flatSink: { own: ["Zone drop"], borrow: [], prefer: /flat|underneath|contacts/i, yaw: "start", seek: "snap" },
      breakOnBall: { own: ["Break on ball", "COD"], borrow: [], yaw: "follow", seek: "speed" },
      blockShed: { own: ["Pursuit"], borrow: [], prefer: /block/i, yaw: "follow", seek: "speed" },
      pursuit: { own: ["Pursuit"], borrow: [], yaw: "follow", seek: "speed" },
      tackle: { own: ["Tackle"], borrow: [["LB", "Tackle"], ["DL", "Tackle"]], yaw: "follow", seek: "start" },
      after: { own: ["Pursuit"], borrow: [["General", "Hands on hips / resting"]], yaw: "follow", seek: "speed" },
    },
  },
};

// Jersey numbers for the sim's players (a sim player's own number wins when it has one): front of the
// jersey only, so front and back read at a glance.
export const JERSEYS = {
  LT: 72, LG: 64, C: 55, RG: 66, RT: 77, QB: 12, RB: 23, X: 1, H: 11, Y: 5, Z: 8, TE: 84,
  "DE-L": 91, "DT-L": 94, "DT-R": 99, "DE-R": 97, WLB: 40, MLB: 52, NB: 27, "CB-L": 2, "CB-R": 24, "S-L": 21, "S-R": 31,
};

export const PROFILE_ORDER = ["QB", "RB", "WR", "TE", "OT", "OG", "C", "DL", "EDGE", "LB", "DB"];
