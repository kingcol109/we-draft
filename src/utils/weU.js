// src/utils/weU.js
//
// We-Draft U — the learning space (/u, pages/WeDraftU.jsx; managed in
// Admin → We-Draft U, components/AdminWeU.jsx). Admin-only for now.
//
// ── The model ──
// One tree of nodes, saved whole at config/weU ({ nodes, updatedAt }):
//   track  — a top-level course: "The Game" (X's and O's), "Scouting".
//   unit   — a module or section inside a track; units nest (Offense →
//            Run Concepts). Every unit has its own intro page, then its
//            children.
//   lesson — a leaf page.
// node = { id, parent, kind, slug, title, summary, icon, group, minutes,
//          status: "draft" | "live", order }
//   icon  — an optional short label (1–3 characters, e.g. "QB") for the
//           row's tile; without one the tile shows the row's number.
//   group — an optional label the outline shows as a divider before the
//           first unit carrying it (Scouting's "Positions").
// Every node's page (a track's overview, a unit's intro, a lesson) is a
// list of content blocks in weUPages/{id} ({ blocks, updatedAt }), read one
// page at a time. Until a page is saved, DEFAULT_PAGES stands in (the sim's
// lessons, converted), so the structure works before anything is written.
//
// ── Blocks ── (rendered by components/weU/Blocks.jsx)
//   text     { text }            paragraphs; **bold**, *italic*, [link](url),
//                                 lines starting "- " are a bullet list
//   heading  { text, level }     a section heading — level 2 (default) feeds
//                                 "On this page"; level 3 is a subheading under it;
//                                 level 4 sits under a level 3 (e.g. each hard spot)
//   callout  { tone, title, text }   tone: key | watch | tip | caution
//   terms    { items: [{ term, text }] }   a glossary list
//   sim      { mode, setup, rotate?, run, overlay, art, kicker, watch, speed, juice, cut }
//            a live sim demonstration (components/weU/SimDemo.jsx):
//              mode     "play" (snaps and loops) | "diagram" (holds pre-snap)
//              setup    { play, formation, front, coverage, readEnd, seed?, fits? }
//              rotate   optional list of setups, one per rep
//              overlay  a render.js lesson overlay ("zoneBlocking", "frontFits:quick", …)
//              art      none | offense | defense | both (play art, pre-snap)
//              cut      pass plays: seconds after the snap the rep ends
//                       (the autopilot doesn't throw yet — routes only)
//   video    { url, caption }    YouTube (id or any YouTube URL)
//   image    { url, caption, alt }
//   quiz     { question, choices: [..], answer, explain }
//   skillset { mode, label, position, skill, items, highlight, hard, soft, skills, start, note }
//            mode "explore": skills: [{ name, result, hard: [..], soft: [..] }], start = opening skill;
//            result = the closing "= …" line (defaults to "{name} Ability")
//            a graphic (components/weU/Graphics.jsx): mode "list" = a position's
//            skills (items, one highlighted); "split" = one skill as HARD + SOFT
//   traits   { tone: "hard" | "soft", title, items: [..], note }
//            a graphic list of example traits (blue = hard, gold = soft)
//   spots    { title, caption, start, views: [{ label, hard, soft, note }] }
//            the interactive Floor & Ceiling bar (components/weU/
//            FloorCeiling.jsx): 20 squares — hard + soft spots (each /10)
//            = the floor; + room to improve (10 − soft) = the ceiling
//            (hard + 10); the rest is out of reach athletically.
//            The reader flips between views; "Build your own" is always added.
//   todo     { text }            a writer's note / placeholder — shown to admins
//                                 only (dashed box), never to readers
//   film     { clips: [clip], caption } — one play, or a sequence played back
//            to back (user, 2026-12-07). clip = { id, playId, key, who, game,
//            in, out, fx, view, zoom: [{ t, x, y, z }] }. Older blocks keep one
//            play's fields on the block itself — clipsOf() reads both.
//            a play from the Film Manager (components/weU/FilmClip.jsx),
//            played from the admin's local film folder for now (Firebase
//            Storage later). in/out = this article's cut (game seconds);
//            fx = the Breakdown Studio's edits (utils/studio/playFx.js:
//            pause, rewind & replay, circle, draw); view original | wash.
//   divider  {}
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { LESSONS } from "../sim/lessons";

export const U_NAME = "We-Draft U";
export const U_PATH = "/u";
const TREE_DOC = ["config", "weU"];
const PAGES = "weUPages";

export const KINDS = { track: "Track", unit: "Unit", lesson: "Lesson" };

// ── Ids / slugs ──
export const newId = (prefix = "n") => `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
export const slugify = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "page";

// ── The default structure: the architecture the user laid out. Content is
// intentionally thin — titles and one-line summaries — except where the
// sim already teaches it (run concepts, defensive fronts). ──
const T = (id, parent, kind, title, extra = {}) => ({
  // Structure (tracks, units) starts Live; placeholder lessons start Draft.
  id, parent, kind, title, slug: extra.slug || slugify(title), summary: "", icon: "", group: "", minutes: kind === "lesson" ? 8 : 0, status: kind === "lesson" ? "draft" : "live", ...extra,
});

const SIM_OFFENSE = Object.entries(LESSONS).filter(([, l]) => (l.side || "offense") === "offense");
const SIM_DEFENSE = Object.entries(LESSONS).filter(([, l]) => l.side === "defense");

const SCOUT_POSITIONS = [
  ["qb", "Quarterback", "QB"], ["rb", "Running Back", "RB"], ["wr", "Wide Receiver", "WR"], ["te", "Tight End", "TE"],
  ["ot", "Offensive Tackle", "OT"], ["iol", "Interior Offensive Line", "IOL"], ["edge", "Edge Rusher", "EDGE"],
  ["dl", "Defensive Tackle", "DT"], ["lb", "Linebacker", "LB"], ["cb", "Cornerback", "CB"], ["s", "Safety", "S"],
];

function buildDefaultTree() {
  const n = [];
  const push = (...a) => { const node = T(...a); n.push(node); return node; };

  // The Game — X's and O's
  push("game", null, "track", "The Game", { summary: "X's and O's: how offenses and defenses line up, what they're trying to do, and how to see it from the stands.", status: "live" });
  push("game-general", "game", "unit", "General", { summary: "The field, the positions and the language of football — what you need before the schemes." });
  push("game-general-field", "game-general", "lesson", "The Field & The Basics", { summary: "Downs, distance, hashes and the landmarks everything else is built on." });
  push("game-general-positions", "game-general", "lesson", "Positions & Personnel", { summary: "Who's on the field, what they're called, and how personnel groupings are named." });
  push("game-general-language", "game-general", "lesson", "Reading a Play Diagram", { summary: "X's, O's, routes, blocks and the shorthand coaches use." });

  push("offense", "game", "unit", "Offense", { summary: "How offenses are built: formations that set the picture, and the run and pass concepts that attack it." });
  push("off-formations", "offense", "unit", "Formations", { summary: "Where the eleven line up, and what each alignment tells the defense." });
  push("off-run", "offense", "unit", "Run Concepts", { summary: "Zone, gap and option: the families every run game is built from." });
  for (const [key, l] of SIM_OFFENSE) push(`sim-${key}`, "off-run", "lesson", l.title, { summary: l.intro, minutes: 10, status: "live" });
  push("off-pass", "offense", "unit", "Pass Concepts", { summary: "Route combinations and the coverages they're designed to beat." });

  push("defense", "game", "unit", "Defense", { summary: "Fronts that stop the run and coverages that take away the pass." });
  push("def-formations", "defense", "unit", "Formations", { summary: "Fronts and alignments: where the line and linebackers set, and why." });
  for (const [key, l] of SIM_DEFENSE) push(`sim-${key}`, "def-formations", "lesson", l.title, { summary: l.intro, minutes: 8, status: "live" });
  push("def-coverages", "defense", "unit", "Coverages", { summary: "Man, zone and everything between: who has whom, and where the holes are." });

  // Scouting
  push("scouting", null, "track", "Scouting", { summary: "How scouts evaluate players: what to watch, what matters at each position, and how it becomes a grade.", status: "live" });
  push("scout-intro", "scouting", "lesson", "Introduction to Scouting", { summary: "Hard spots, soft spots, skillsets — and how they set a player's ceiling and floor.", minutes: 6, status: "live" });
  for (const [k, title, abbr] of SCOUT_POSITIONS) {
    // One article per position (user, 2026-12-03): built from positionPage().
    push(`scout-${k}`, "scouting", "lesson", title, { icon: abbr, group: "Positions", slug: k, minutes: 15, summary: `What separates good ${abbr}s from great ones, and how to see it on tape.` });
  }
  // order = position among siblings, as listed
  const seen = {};
  for (const node of n) node.order = (seen[node.parent] = (seen[node.parent] ?? -1) + 1);
  return n;
}
export const DEFAULT_TREE = buildDefaultTree();

// ── The sim's lessons, as U blocks (the default page for each). ──
let bid = 0;
const b = (type, data) => ({ id: `d${++bid}`, type, ...data });
export function simLessonToBlocks(lesson) {
  const juice = lesson.side === "defense" ? "D" : "O";
  const out = [b("text", { text: lesson.intro })];
  for (const s of lesson.sections) {
    out.push(b("heading", { text: s.heading }));
    for (const d of s.demos || []) {
      const { run, ...setup } = d.rotate ? d.rotate[0] : d.setup || {};
      out.push(b("sim", {
        mode: "play", label: d.label, setup, rotate: d.rotate || null, run: run || d.run || "read",
        overlay: d.demo || "", art: "none", kicker: s.heading, watch: d.watch || "", speed: 0.5, juice,
      }));
    }
    let terms = [];
    const flush = () => { if (terms.length) out.push(b("terms", { items: terms })); terms = []; };
    for (const p of s.body) {
      if (typeof p === "string") { flush(); out.push(b("text", { text: p })); } else terms.push({ term: p.term, text: p.text });
    }
    flush();
  }
  // (U's demos only play themselves — the hands-on version is the Sim lab.)
  if (lesson.tryIt) {
    out.push(b("callout", {
      tone: "tip", title: "Try it yourself",
      text: lesson.side === "defense"
        ? `Take the offense against the ${lesson.title} in the [Sim lab](/sim) (📖 Learn → ${lesson.title} → Try it) and watch the fits.`
        : `Run ${lesson.title.toLowerCase()} yourself in the [Sim lab](/sim) (📖 Learn → ${lesson.title} → Try it), from different formations against different fronts.`,
    }));
  }
  return out;
}
// The Floor & Ceiling chart's starting views (the "spots" block).
export const SPOTS_VIEWS = [
  { label: "Perfect player", hard: 10, soft: 10, note: "A 10 in both: elite traits, fully refined. Nobody is a 20 — but it's the measuring stick everyone is held against." },
  { label: "Low floor, high upside", hard: 9, soft: 3, note: "Rare traits, raw technique. The ceiling is sky-high, but he may not help right away — you're betting on coaching to close the gap." },
  { label: "High floor, low upside", hard: 4, soft: 9, note: "Polished and ready to play now, but the traits cap how good he can get. What you see is close to what you'll get." },
];

const SCOUT_INTRO = [
  b("text", { text: "Evaluating NFL talent is a difficult thing, and we will aim to simplify it here. Sometimes it helps to oversimplify things to get a point across, and bear in mind this is meant to serve as a framework to work from rather than a prescriptive guide to scouting.\n\nBecause the NFL has a higher level of talent than college, when scouting a collegiate player you always have to ask yourself “Will it translate?” The biggest thing that prevents collegiate players from succeeding at the next level is a lack of hard traits." }),
  b("heading", { text: "Hard Spots" }),
  b("text", { text: "Hard spots are the physical and athletic traits a player has. They are called “hard” because they are “hard” to change. This includes things like height, long speed, arm length, and change of direction. They are often referred to as “traits”. While it is possible for hard spots to improve over a player’s career, their improvement has more to do with chance than anything and you should not count on it. Because they are hard to improve, hard spots are valued highly by NFL teams." }),
  b("traits", { tone: "hard", title: "Hard spots · a few examples", items: ["Explosiveness", "Change of Direction", "Long Speed", "Flexibility", "Arm Length"], note: "" }),
  b("heading", { text: "Soft Spots" }),
  b("text", { text: "The opposite of hard spots are soft spots, which are coaching points that are easier to improve upon. Play recognition, footwork, zone instincts, and pass protection technique are some examples. They are essentially the way a player uses his hard spots on the football field. Though not as valuable as hard spots, they are still extremely important to a football player’s ability." }),
  b("traits", { tone: "soft", title: "Soft spots · a few examples", items: ["Vision", "Man Technique", "Pass Rush Plan", "Instincts", "Strength*"], note: "" }),
  b("heading", { text: "Skillsets" }),
  b("text", { text: "At the end of the day, we don’t care about hard spots or soft spots alone, we care about how they contribute to a football player’s skillset. We care about arm length and ball skills because they allow a receiver to compete at the catch point. A receiver with long arms and bad ball skills will not be competitive at the catch point, similarly to a receiver with great ball skills but short arms. Every position has a litany of skillsets coveted by NFL talent evaluators, and we will go one by one later. For now, just understand that the combination of hard spots and soft spots make up a player’s current ability." }),
  b("skillset", { mode: "explore", label: "Example", position: "Wide Receiver", start: 0, note: "", skills: [
    { name: "Release", result: "Release Ability", hard: ["Explosiveness", "SAQ"], soft: ["Strength", "Finesse"] },
    { name: "Separation", result: "Separation Ability", hard: ["COD", "SAQ", "Acceleration", "Long Speed"], soft: ["Route Running", "Footwork", "Suddenness"] },
    { name: "Catch Point", result: "Catch Point Ability", hard: ["Length (Arm/Ht)", "Hand Size", "Flexibility"], soft: ["Ball Skills", "Ball Tracking", "Strength/Weight"] },
    { name: "Run After Catch", result: "Run After the Catch Ability", hard: ["Explosiveness", "SAQ", "COD"], soft: ["Contact Balance", "Vision"] },
  ] }),
  b("heading", { text: "Ceiling vs Floor" }),
  b("text", { text: "Hard spots set a player’s ceiling (or upside), while soft spots help set a player’s floor (current ability). Because hard spots are very difficult to change, they basically define a player’s ceiling. However, a player’s floor is set by a combination of hard and soft spots." }),
  b("spots", { title: "", caption: "", start: 1, views: SPOTS_VIEWS }),
  b("text", { text: "The graph above demonstrates this dynamic. A player’s floor is made up of both hard and soft spots, or yellow and blue dots in the graph. This represents the player’s current ability. Then, his ceiling is represented by the floor plus the area for improvement, or green dots. If this doesn’t make sense, play around with the graph and notice how lowering a player’s hard spots lowers his ceiling but lowering his soft spots does not. This is because it is assumed every player can attain 10/10 soft spots, while hard spots cannot be improved. The points unattainable because of hard spots are represented by the gray dots." }),
  b("heading", { text: "Evaluating" }),
  b("text", { text: "After understanding hard and soft spots, we need to be able to identify them. In general, hard spots are easier to identify than soft spots. This is because soft spots rely much more on consistency than hard spots do. For example, if an edge rusher shows a very explosive first step on one play, it is safe to assume that he is an explosive athlete. If it doesn’t show up on every play the same way, it is likely that he has some snap timing issues or some other coachable problem. Conversely, judging a player’s snap timing (or any other soft spot) off of a few plays is very problematic because of the law of small numbers. All this means is there is a good chance that the plays you picked are not representative of that player’s true soft spot ability. You might accidentally pick plays that make those soft spots look better or worse than they are in reality." }),
  b("heading", { text: "Value" }),
  b("text", { text: "Now we need to understand how the NFL values hard and soft spots. Players with higher upside tend to get drafted earlier, which of course places a premium on hard spots. Every NFL team is different, and those looking to take risks in the draft will take swings on players with the ideal traits even if they are lacking in fundamentals. Those looking for guys who can contribute early will prioritize the identification of soft spots. As we established, a player’s current ability is defined by the combination of hard and soft spots, so you will often see guys with both drafted earlier. Additionally, there are hard spot floors set by the NFL, or bare minimum requirements that players need to meet before getting seriously devalued. One example is [Rueben Bain Jr.](/player/rueben-bain-jr-2026-edge)’s arm length causing him to fall to 15th even though his other combination of traits suggested he go earlier. On the flip side, players with pure hard spots and no soft spots whatsoever can still be drafted, as evidenced by Jordan Mailata in 2018 and [Uar Bernard](/player/uar-bernard-2026-dl) in 2026." }),
  b("heading", { text: "Recap" }),
  b("text", { text: "NFL teams value players based on their combination of physical/athletic talent and football ability, or hard and soft spots. These set a player’s ceiling and floor, which NFL teams then consider when making draft selections." }),
];

// ── A position's article (user, 2026-12-03): every position is built the
// same way — Introduction → Skillsets (the explorer) → one section per
// skillset (its HARD + SOFT graphic, then how to identify each on film, with
// plays) → Putting It All Together → Recap. Text starts as writer's notes
// (todo blocks, admins only); film blocks start empty (pick a play).
// skills: [{ name, result?, hard: [..], soft: [..] }]
export function positionPage(position, skills = []) {
  const B = (type, data) => ({ id: newId("b"), type, ...data });
  const film = (caption = "") => B("film", { clips: [], caption });
  const pos = position || "Position";
  const out = [
    B("heading", { text: "Introduction", level: 2 }),
    B("todo", { text: `Introduce the ${pos.toLowerCase()} position: what NFL teams ask him to do, the body types that play it, and what this guide covers.` }),
    B("heading", { text: "Skillsets", level: 2 }),
    B("todo", { text: `List the skillsets every ${pos.toLowerCase()} is judged on, and how they fit together. The graphic below lets readers click through each one.` }),
    B("skillset", { mode: "explore", label: "", position: pos, start: 0, note: "", skills: skills.map((k) => ({ name: k.name, result: k.result || "", hard: [...(k.hard || [])], soft: [...(k.soft || [])] })) }),
  ];
  for (const k of skills) {
    out.push(
      B("heading", { text: k.name, level: 2 }),
      B("todo", { text: `What ${k.name.toLowerCase()} is, and why it matters for a ${pos.toLowerCase()}.` }),
      B("skillset", { mode: "split", label: "", position: pos, skill: k.name, result: k.result || "", hard: [...(k.hard || [])], soft: [...(k.soft || [])], note: "" }),
      B("heading", { text: "Identifying the Hard Spots", level: 3 }),
      B("todo", { text: `How to see ${(k.hard || []).join(", ") || "the hard spots"} on film — what it looks like when it's there, and when it isn't.` }),
      film(),
      B("heading", { text: "Identifying the Soft Spots", level: 3 }),
      B("todo", { text: `How to see ${(k.soft || []).join(", ") || "the soft spots"} on film — and why one play isn't enough to judge them.` }),
      film(),
    );
  }
  out.push(
    B("heading", { text: "Putting It All Together", level: 2 }),
    B("todo", { text: "Full plays where several skillsets show up at once — how they combine into a player's current ability, floor and ceiling." }),
    film(),
    B("heading", { text: "Recap", level: 2 }),
    B("todo", { text: `Sum up what makes a ${pos.toLowerCase()}: the skillsets, the hard spots NFL teams won't compromise on, and the soft spots that can be coached.` }),
  );
  return out;
}

export const WR_SKILLS = [
  { name: "Release", result: "Release Ability", hard: ["Explosiveness", "SAQ"], soft: ["Strength", "Finesse"] },
  { name: "Separation", result: "Separation Ability", hard: ["COD", "SAQ", "Acceleration", "Long Speed"], soft: ["Route Running", "Footwork", "Suddenness"] },
  { name: "Catch Point", result: "Catch Point Ability", hard: ["Length (Arm/Ht)", "Hand Size", "Flexibility"], soft: ["Ball Skills", "Ball Tracking", "Strength/Weight"] },
  { name: "Run After Catch", result: "Run After the Catch Ability", hard: ["Explosiveness", "SAQ", "COD"], soft: ["Contact Balance", "Vision"] },
];

export const DEFAULT_PAGES = {
  ...Object.fromEntries(Object.entries(LESSONS).map(([k, l]) => [`sim-${k}`, simLessonToBlocks(l)])),
  "scout-intro": SCOUT_INTRO,
  "scout-wr": positionPage("Wide Receiver", WR_SKILLS),
};

// ── Block catalog (the manager's "Add block" menu) ──
export const BLOCK_TYPES = [
  { type: "text", label: "Text", icon: "¶", make: () => ({ text: "" }) },
  { type: "heading", label: "Heading", icon: "H", make: () => ({ text: "", level: 2 }) },
  { type: "todo", label: "Writer's note", icon: "✎", make: () => ({ text: "" }) },
  { type: "film", label: "Film clip", icon: "🎞", make: () => ({ clips: [], caption: "" }) },
  { type: "sim", label: "Sim demo", icon: "▶", make: () => ({ mode: "play", label: "", setup: { play: "insideZone", formation: "pistol", front: "over", coverage: "cover3", readEnd: "sit" }, rotate: null, run: "read", overlay: "", art: "none", kicker: "", watch: "", speed: 0.5, juice: "O", cut: 3.2 }) },
  { type: "callout", label: "Callout", icon: "!", make: () => ({ tone: "key", title: "", text: "" }) },
  { type: "terms", label: "Terms", icon: "≡", make: () => ({ items: [{ term: "", text: "" }] }) },
  { type: "quiz", label: "Quiz", icon: "?", make: () => ({ question: "", choices: ["", ""], answer: 0, explain: "" }) },
  { type: "skillset", label: "Skillset", icon: "◫", make: () => ({ mode: "explore", skills: [{ name: "", hard: [""], soft: [""] }], start: 0, label: "Example", position: "", skill: "", items: [""], highlight: "", hard: [""], soft: [""], note: "" }) },
  { type: "traits", label: "Trait list", icon: "☰", make: () => ({ tone: "hard", title: "", items: [""], note: "" }) },
  { type: "spots", label: "Floor & Ceiling", icon: "▮", make: () => ({ title: "", caption: "", start: 0, views: SPOTS_VIEWS.map((v) => ({ ...v })) }) },
  { type: "video", label: "Video", icon: "◼", make: () => ({ url: "", caption: "" }) },
  { type: "image", label: "Image", icon: "▣", make: () => ({ url: "", caption: "", alt: "" }) },
  { type: "divider", label: "Divider", icon: "—", make: () => ({}) },
];
// A film block's plays, in order (an older block is its own one play).
export const clipsOf = (b) => (Array.isArray(b?.clips) && b.clips.length ? b.clips : b?.playId ? [{ id: "c0", playId: b.playId, key: b.key, who: b.who, game: b.game, in: b.in ?? null, out: b.out ?? null, fx: b.fx || [], view: b.view || "original", zoom: b.zoom || [] }] : []);

export const newBlock = (type) => ({ id: newId("b"), type, ...BLOCK_TYPES.find((t) => t.type === type).make() });

export const CALLOUT_TONES = {
  key: { label: "Key point", color: "#2563eb", bg: "#eff6ff" },
  watch: { label: "What to watch", color: "#b45309", bg: "#fffbeb" },
  tip: { label: "Coaching tip", color: "#15803d", bg: "#f0fdf4" },
  caution: { label: "Common mistake", color: "#b91c1c", bg: "#fef2f2" },
};

export const SIM_OVERLAYS = {
  "": "None",
  zoneBlocking: "Zone blocking (covered / uncovered)",
  zoneRead: "Zone read (the read end)",
  "zoneRead:sit": "Zone read (end sits)",
  zoneKick: "Split zone kick-out",
  "zoneTrack:bang": "Back's track: bang",
  "zoneTrack:bend": "Back's track: bend",
  "zoneTrack:bounce": "Back's track: bounce",
  frontFits: "Front run fits",
  "frontFits:quick": "Front run fits (quick)",
};

// ── Firestore ──
export async function loadTree() {
  const snap = await getDoc(doc(db, ...TREE_DOC));
  const nodes = snap.exists() ? snap.data().nodes : null;
  return Array.isArray(nodes) && nodes.length ? { nodes, saved: true } : { nodes: DEFAULT_TREE, saved: false };
}
export const saveTree = (nodes) => setDoc(doc(db, ...TREE_DOC), { nodes: nodes.map(cleanNode), updatedAt: serverTimestamp() });

export async function loadPage(id) {
  const snap = await getDoc(doc(db, PAGES, id));
  if (snap.exists() && Array.isArray(snap.data().blocks)) return { blocks: snap.data().blocks, saved: true };
  return { blocks: DEFAULT_PAGES[id] || [], saved: false };
}
// (Firestore rejects undefined — round-trip through JSON drops it.)
export const savePage = (id, blocks) => setDoc(doc(db, PAGES, id), { blocks: JSON.parse(JSON.stringify(blocks)), updatedAt: serverTimestamp() });

const NODE_KEYS = ["id", "parent", "kind", "slug", "title", "summary", "icon", "group", "minutes", "status", "order"];
const cleanNode = (n) => Object.fromEntries(NODE_KEYS.map((k) => [k, n[k] ?? (k === "parent" ? null : k === "minutes" || k === "order" ? 0 : "")]));

// ── The tree, indexed. `all` includes drafts (admins see them, marked). ──
export function buildIndex(nodes, { all = true } = {}) {
  const list = nodes.filter((n) => all || n.status === "live");
  const byId = Object.fromEntries(list.map((n) => [n.id, n]));
  const kids = {};
  for (const n of list) if (n.parent === null || byId[n.parent]) (kids[n.parent ?? "root"] ||= []).push(n);
  for (const k of Object.keys(kids)) kids[k].sort((a, c) => (a.order ?? 0) - (c.order ?? 0));
  const children = (id) => kids[id ?? "root"] || [];
  const chain = (id) => {
    const out = [];
    for (let n = byId[id]; n; n = byId[n.parent]) out.unshift(n);
    return out;
  };
  const href = (id) => `${U_PATH}/${chain(id).map((n) => n.slug).join("/")}`;
  const bySlugs = (slugs) => {
    let parent = null;
    let node = null;
    for (const s of slugs) {
      node = children(parent).find((c) => c.slug === s);
      if (!node) return null;
      parent = node.id;
    }
    return node;
  };
  // Reading order in a track: its overview, then every unit's intro and
  // lessons, depth first.
  const sequence = (trackId) => {
    const out = [];
    const walk = (n) => { out.push(n); children(n.id).forEach(walk); };
    if (byId[trackId]) walk(byId[trackId]);
    return out;
  };
  const lessonsUnder = (id) => {
    const out = [];
    const walk = (n) => { if (n.kind === "lesson") out.push(n); children(n.id).forEach(walk); };
    children(id).forEach(walk);
    if (byId[id]?.kind === "lesson") out.push(byId[id]);
    return out;
  };
  const tracks = children(null).filter((n) => n.kind === "track");
  return { byId, children, chain, href, bySlugs, sequence, lessonsUnder, tracks };
}

// ── Progress: this browser's (localStorage) until U has accounts behind
// it. { [nodeId]: completedAt }, and the last page opened. ──
const DONE_KEY = "weU:done";
const LAST_KEY = "weU:last";
export function loadProgress() {
  try { return JSON.parse(localStorage.getItem(DONE_KEY)) || {}; } catch { return {}; }
}
export function setDone(id, done) {
  const p = loadProgress();
  if (done) p[id] = Date.now(); else delete p[id];
  try { localStorage.setItem(DONE_KEY, JSON.stringify(p)); } catch { /* storage blocked */ }
  return p;
}
export function loadLast() {
  try { return localStorage.getItem(LAST_KEY) || null; } catch { return null; }
}
export function saveLast(id) {
  try { localStorage.setItem(LAST_KEY, id); } catch { /* storage blocked */ }
}

export function youTubeId(url) {
  const s = String(url || "").trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|v=|embed\/|shorts\/|live\/)([\w-]{11})/);
  return m ? m[1] : null;
}
