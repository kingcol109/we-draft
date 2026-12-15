// src/sim/ai/qbReads.js
// ── How the QB reads each pass concept: one card per concept, written like a
// coach's rules and used twice — by the QB's AI (ai/qb.js) and by We-Draft U
// (the lesson's rules section and the read overlay). The AI gets nothing
// beyond the card and what the QB can actually see.
//
//   drop    — how long the drop takes to the top (s from the snap) and how
//             deep it goes (yd behind the alignment): quick game is a catch
//             and throw from the gun, rhythm a 3-step/5-step timing drop.
//   side    — the side he works: "strong" (trips / the strong side), "weak",
//             or "best" (pre-snap: the side with the better numbers and
//             leverage — 2x2 concepts are drawn the same both ways).
//   key     — the defender the read is built on (`text` for the article,
//             `zone` for the overlay: who to highlight).
//   reads   — the progression, in order. `route` is the route name on the
//             side he's working (`side: "other"` = the backside). `rule` is
//             the coaching point; `vs` the looks it's built to beat.
//   alert   — a throw worth taking off the pre-snap look, before the
//             progression even starts (leverage, 1-on-1 with no help).
//   checkdown — last resort, when the progression is covered or the pocket
//             is going.
//
// Leverage (LEVERAGE below) is the same for every concept: a break away
// from the defender's leverage wins, and a QB who processes fast throws it
// before the break — the ball arrives as the receiver turns. ──

export const LEVERAGE = {
  in: { beats: "outside", text: "In-breakers (slant, dig, drag) win against outside leverage: the defender is on the wrong side of the break." },
  out: { beats: "inside", text: "Out-breakers (out, flat, corner) win against inside leverage." },
  back: { beats: "cushion", text: "Routes that stop and come back (hitch, stick, curl) win against a deep cushion: the defender is still backpedaling when the receiver turns." },
  vertical: { beats: "press", text: "Verticals win against press with no help over the top: the defender is beaten off the line or trailing." },
  rule: "Read leverage before the snap, confirm it at the break. A fast processor throws on rhythm, before the break, to the spot — a slow one waits to see him open, and by then the window is closing.",
};

export const READS = {
  stick: {
    label: "Stick",
    summary: "Quick game. A horizontal stretch on the flat defender: the flat route and the stick work on him from outside and inside.",
    drop: { time: 0.95, depth: 1.0 },
    side: "strong",
    key: { zone: "flat", text: "The flat defender — the apex or outside linebacker over #2 and #3." },
    reads: [
      { route: "flat", rule: "Flat first: if the flat defender sits inside on the stick, the flat is open outside him.", vs: ["cover3", "tampa2"] },
      { route: "stick", rule: "If he widens with the flat, the stick sits down behind him at 6 — throw it as he turns.", vs: ["cover3", "cover4"] },
      { route: "slant", side: "other", rule: "Backside slant: the 1-on-1 alert when the corner has outside leverage.", vs: ["man", "cover1robber"] },
    ],
    alert: { route: "slant", side: "other", when: "outside", rule: "Pre-snap alert: backside corner outside and no help inside — throw the slant on rhythm." },
    checkdown: "RB",
  },
  curlFlat: {
    label: "Curl Flat",
    summary: "A high-low on the flat defender: the curl at 11 over him, the flat under him.",
    drop: { time: 1.25, depth: 1.5 },
    side: "best",
    key: { zone: "flat", text: "The curl-flat defender on the side you work." },
    reads: [
      { route: "curl", rule: "Eyes on the flat defender. If he jumps the flat, the curl opens behind him — throw it as #1 sinks.", vs: ["cover3", "cover2man"] },
      { route: "flat", rule: "If he sinks under the curl, the flat is open in front of him.", vs: ["cover3", "cover4", "tampa2"] },
    ],
    alert: null,
    checkdown: "RB",
  },
  dagger: {
    label: "Dagger",
    summary: "A vertical high-low: the seam pulls the hook defender and the safety, the dig comes in behind them at 14.",
    drop: { time: 1.55, depth: 2.5 },
    side: "strong",
    key: { zone: "hook", text: "The hook defender and the middle of the field: does anyone carry the seam?" },
    reads: [
      { route: "seam", rule: "Two-high: the seam splits the safeties. Throw it if the hook defender doesn't carry him.", vs: ["cover4", "tampa2", "cover2man"] },
      { route: "dig", rule: "If the seam is carried, the hook and the safety have gone with him — the dig comes in underneath, behind them.", vs: ["cover3", "cover4"] },
      { route: "drag", side: "other", rule: "Backside drag under everything when both are taken.", vs: ["man", "cover1robber"] },
    ],
    alert: { route: "go", side: "other", when: "press", rule: "Backside go vs press and a single-high safety rotated away." },
    checkdown: "RB",
  },
  mesh: {
    label: "Mesh",
    summary: "Two shallow crosses rubbing past each other under the linebackers, a corner over the top. Built to beat man.",
    drop: { time: 1.2, depth: 1.5 },
    side: "strong",
    key: { zone: "hook", text: "Man or zone? Against man, the crossers lose their defenders in the traffic; against zone, sit down in the window." },
    reads: [
      { route: "corner", rule: "Corner first vs two-high or a sinking flat defender — it's behind the cornerback.", vs: ["tampa2", "cover2man"] },
      { route: "drag", side: "other", rule: "The crosser that comes clean out of the mesh: against man his defender is caught in the traffic.", vs: ["man", "cover1robber", "zero"] },
      { route: "dragHigh", rule: "The high crosser, sitting in the window between the hook defenders against zone.", vs: ["cover3", "cover4"] },
    ],
    alert: null,
    checkdown: "RB",
  },
};

export const cardFor = (playKey) => READS[playKey] || null;
