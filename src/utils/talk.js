// src/utils/talk.js
//
// Talk — We-Draft.com's boards (/talk, under Draft in the nav) and the
// player pages' Talk tab are one system. Every post lives in a "talk"
// collection, so one collection-group query can read across all of them:
//   players/{playerId}/talk/{postId}   a player's thread (type "player") —
//                                      shown on his page's Talk tab AND on
//                                      /talk/players and the /talk front page
//   boards/{boardId}/talk/{postId}     topic boards (type "topic") and NFL
//                                      team boards (type "nfl", id = abbr
//                                      lowercased)
//   …/talk/{postId}/replies/{replyId}  one level of replies
// Post: { uid, authorName, type, board, boardName, slug, title, text, tag,
//         up: [uid], down: [uid], score, replyCount, createdAt }
// Votes are uid arrays on the doc with score = up − down kept in step
// (firestore.rules checks it), so a feed costs one read per post.
// Sorting: New = createdAt, Top = score, Hot = the last HOT_DAYS of posts
// ranked here in the browser (hotRank) — Reddit's formula.
// Signed in to post, vote or report; anyone can read.

// accent: the board's color (icons, header). Icons: components/talk/BoardIcon.jsx.
export const TOPIC_BOARDS = [
  { id: "general", name: "General", blurb: "Anything draft — questions, news, film, whatever's on your mind.", accent: "#0055a5" },
  { id: "hot-takes", name: "Hot Takes", blurb: "Say it with your chest. Get ratioed or get proven right.", accent: "#ea580c" },
  { id: "mock-drafts", name: "Mock Drafts", blurb: "Share your mocks, pick apart everyone else's.", accent: "#15803d" },
  { id: "class-2027", name: "2027 Draft Class", blurb: "The next class up — risers, fallers and sleepers.", accent: "#7c3aed" },
  { id: "transfer-portal", name: "Transfer Portal", blurb: "Who's moving, where they land and who won the portal.", accent: "#0e7490" },
];
export const ALL_BOARD = { blurb: "Every board and every player thread in one feed.", accent: "#0055a5" };
export const PLAYERS_BOARD = { blurb: "Every prospect has a thread — the same posts as his page's Talk tab.", accent: "#b45309" };

export const NFL_ABBRS = ["ARI", "ATL", "BAL", "BUF", "CAR", "CHI", "CIN", "CLE", "DAL", "DEN", "DET", "GB", "HOU", "IND", "JAX", "KC",
  "LAC", "LAR", "LV", "MIA", "MIN", "NE", "NO", "NYG", "NYJ", "PHI", "PIT", "SEA", "SF", "TB", "TEN", "WAS"];

export const TITLE_MAX = 120;
export const BODY_MAX = 2000; // board posts
export const TAKE_MAX = 280; // player posts (quick takes) and the min for replies
export const REPLY_MAX = 1000;
export const PAGE = 20;
export const HOT_DAYS = 7;
export const HOT_POOL = 100;

// Quick-take tags (optional, one a post). Keys are stored; firestore.rules
// lists the same keys.
export const TALK_TAGS = [
  { key: "r1lock", label: "Round 1 Lock", bg: "#0055a5" },
  { key: "riser", label: "Riser", bg: "#15803d" },
  { key: "faller", label: "Faller", bg: "#b91c1c" },
  { key: "sleeper", label: "Sleeper", bg: "#6d28d9" },
  { key: "underrated", label: "Underrated", bg: "#0e7490" },
  { key: "overrated", label: "Overrated", bg: "#c2410c" },
];
export const TAG_BY_KEY = Object.fromEntries(TALK_TAGS.map((t) => [t.key, t]));

// Board from a /talk/:board slug → { kind, id, name } (null = unknown).
//   "players" → every player thread; a topic id; an NFL abbr (lowercase).
export function boardFromSlug(slug, nflName) {
  const s = String(slug || "").toLowerCase();
  if (!s) return { kind: "all", id: "", name: "All of Talk", ...ALL_BOARD };
  if (s === "players") return { kind: "players", id: "players", name: "Player Threads", ...PLAYERS_BOARD };
  const t = TOPIC_BOARDS.find((b) => b.id === s);
  if (t) return { kind: "topic", id: t.id, name: t.name, blurb: t.blurb, accent: t.accent };
  const abbr = s.toUpperCase();
  if (NFL_ABBRS.includes(abbr)) return { kind: "nfl", id: s, abbr, name: nflName ? nflName(abbr) : abbr };
  return null;
}

// Where a post's board links to.
export function postBoardLink(p) {
  if (p.type === "player") return p.slug ? `/player/${p.slug}` : "/talk/players";
  return `/talk/${p.board}`;
}

const toMs = (ts) => (ts?.toDate ? ts.toDate().getTime() : ts instanceof Date ? ts.getTime() : typeof ts === "number" ? ts : 0);
export { toMs };

// Reddit's hot: log10 of the score's size, signed, plus age (newer wins;
// 45,000 s ≈ 12.5 h is worth one order of magnitude of votes).
export function hotRank(p) {
  const s = p.score || 0;
  const order = Math.log10(Math.max(Math.abs(s), 1));
  const sign = s > 0 ? 1 : s < 0 ? -1 : 0;
  return sign * order + (toMs(p.createdAt) || Date.now()) / 1000 / 45000;
}

export const ago = (ms) => {
  if (!ms) return "now";
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d`;
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: s > 86400 * 300 ? "numeric" : undefined });
};

// Where a reply notice links: the board, or the player page's Talk tab.
export function postThreadLink(p) {
  return p.type === "player" && p.slug ? `/player/${p.slug}?tab=talk` : postBoardLink(p);
}

// The userMessages doc a reply sends the post's author (kind "talkReply";
// the profile Messages tab draws it). firestore.rules (talkReplyNotice)
// allows exactly these keys and checks the reply and the post. createdAt
// comes from the reply data (a serverTimestamp sentinel).
export function talkReplyMessage(post, replyPath, reply, fromUid) {
  const where = post.boardName ? ` in ${post.boardName}` : "";
  return {
    toUid: post.uid, kind: "talkReply", fromUid, fromName: reply.authorName,
    subject: `${reply.authorName} replied to your post${where}`.slice(0, 160),
    original: String(post.title || post.text || "").slice(0, 200),
    message: reply.text,
    link: postThreadLink(post), linkLabel: "View thread",
    postPath: post.path, replyPath,
    createdAt: reply.createdAt, read: false,
  };
}

// Up/down vote toggles: next arrays for `uid` pressing `dir` (1 / -1).
export function nextVote(post, uid, dir) {
  const up = (post.up || []).filter((u) => u !== uid);
  const down = (post.down || []).filter((u) => u !== uid);
  const was = (post.up || []).includes(uid) ? 1 : (post.down || []).includes(uid) ? -1 : 0;
  if (was !== dir) (dir === 1 ? up : down).push(uid);
  return { up, down, score: up.length - down.length };
}
