// src/utils/studio/followScript.js
//
// The teleprompter follows the voice (user, 2026-12-03: "it should follow where
// the recording is using voice recognition and position it so the current line
// is the first one. i might go off script a bit sometimes so it should be able
// to cope with that").
//
// scriptTokens(text) → the script's words, normalized, each with its place in
// the text. follow(tokens, pos, heard) → the new position (the index of the
// next word to say) from the last words heard. It moves only when the heard
// words line up with the script near where he is:
//   • the latest word heard has to match a script word (the anchor), and a
//     couple of the words before it have to match the words before that one,
//     in order (small skips either way are fine — a dropped or added word);
//   • little words (the, a, and …) count for less, so "and the" alone never
//     moves it;
//   • near (a few words back … ~40 ahead) needs a little; far ahead (he skipped
//     a paragraph) needs a lot more;
//   • off script → nothing lines up → it stays put until he's back on it.

const NUMS = {
  zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10",
  eleven: "11", twelve: "12", thirteen: "13", fourteen: "14", fifteen: "15", sixteen: "16", seventeen: "17", eighteen: "18", nineteen: "19", twenty: "20",
  first: "1st", second: "2nd", third: "3rd",
};
const STOP = new Set("a an the and or but so to of in on at for with from by as is are was were be been it its it's that this these those i im i'm you your we our he his him she her they them their there here then than just very really like what who how when where which do does did not no yes uh um oh".split(" ").map((w) => w.replace(/'/g, "")));

export const normWord = (w) => {
  const s = String(w || "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]/g, "");
  return NUMS[s] || s;
};

/** The script's words: [{ w (normalized), start, end (character offsets) }] — punctuation-only bits skipped. */
export function scriptTokens(text) {
  const out = [];
  const re = /\S+/g;
  let m;
  const s = String(text || "");
  while ((m = re.exec(s))) {
    // "five-star" / "2027-28" → its parts, each a word the recognizer may say.
    const parts = m[0].split(/[-–—/]/);
    let off = m.index;
    parts.forEach((p, k) => {
      const w = normWord(p);
      if (w) out.push({ w, start: off, end: off + p.length, last: k === parts.length - 1 });
      off += p.length + 1;
    });
  }
  return out;
}

function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return d[b.length];
}
// The recognizer's spelling vs the script's: equal, or close for longer words (names!).
export function same(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const n = Math.min(a.length, b.length);
  if (n < 4) return false;
  if (a.slice(0, 5) === b.slice(0, 5) && n >= 5) return true; // recruit / recruiting, commit / commits
  return lev(a, b) <= (Math.max(a.length, b.length) >= 7 ? 2 : 1);
}
const weight = (w) => (STOP.has(w) ? 0.4 : 1);

// How well the heard words (h, oldest → newest) end at script word `end`.
function scoreAt(tokens, end, h) {
  if (!same(tokens[end].w, h[h.length - 1])) return 0;
  let score = weight(h[h.length - 1]);
  let j = end - 1;
  let k = h.length - 2;
  let slack = 3; // skipped / added words allowed between matches
  while (k >= 0 && j >= 0 && slack >= 0) {
    if (same(tokens[j].w, h[k])) { score += weight(h[k]); j -= 1; k -= 1; }
    else if (j > 0 && same(tokens[j - 1].w, h[k])) { j -= 1; slack -= 1; } // a script word he skipped
    else { k -= 1; slack -= 1; } // a word he added
  }
  return score;
}

/**
 * tokens: scriptTokens(); pos: the next word to say; heard: the latest words heard (strings, oldest first).
 * → the new pos (pos when nothing lines up).
 */
export function follow(tokens, pos, heard, { back = 12, ahead = 40, near = 1.8, far = 3.6 } = {}) {
  if (!tokens.length) return pos;
  const h = heard.map(normWord).filter(Boolean).slice(-7);
  if (!h.length) return pos;
  let best = null;
  const lo = Math.max(0, pos - back);
  for (let end = lo; end < tokens.length; end += 1) {
    const s = scoreAt(tokens, end, h);
    if (!s) continue; // eslint-disable-line no-continue
    const dist = end - (pos - 1); // 0 = right where he is
    const need = dist < -1 ? near + 0.8 : dist <= ahead ? near : far; // going back needs a bit more (a re-read)
    if (s < need) continue; // eslint-disable-line no-continue
    const rank = s - Math.abs(dist) * 0.02;
    if (!best || rank > best.rank) best = { end, rank };
  }
  return best ? best.end + 1 : pos;
}

/** The words heard so far → the last few (for follow): the finished phrases' tail + what's being said now. */
export const heardTail = (finals, interim, n = 10) => `${finals} ${interim}`.split(/\s+/).filter(Boolean).slice(-n);
