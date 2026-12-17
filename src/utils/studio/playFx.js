// src/utils/studio/playFx.js
//
// Edits on a play in a breakdown video (user, 2026-11-28): each use of a
// play in a section (an `assign` item: { play, in, out, overlay, fx }) can
// carry fx — this video only, never the Film Manager's play:
//
//   { id, kind: "pause",  at, dur }            freeze on the frame at `at` for dur s
//   { id, kind: "rewind", at, back, speed }    at `at`, run back `back` s (speed× — 2
//                                              by default), then play forward again to `at`
//   { id, kind: "circle", at, until, x, y, r, style, who, look, tagDx, tagDy }
//                                              a mark on a player, the Film Manager's way (user,
//                                              2026-11-28): placed where it disappears (until, game
//                                              time), showing from `at` (the play's start by default);
//                                              older ones carry dur instead of until — style
//                                              (user, 2026-11-28, plug and play): ring (generic,
//                                              default), fmcircle / fmarrow (the Film Manager's
//                                              marks), playerid (Video Assets' Player
//                                              Identification — who = the player named on it,
//                                              null = the video's player); from when the play
//                                              reaches `at`, for dur s (x, y, r: 0–1 of
//                                              the film window — r of its height)
//   { id, kind: "cut",    at, to }             skip the game time from `at` to `to` — to
//                                              combine camera angles (user, 2026-12-17: reach
//                                              back to the other angle, cut out what's between;
//                                              set in the wash). Pauses / rewinds inside it drop.
//   { id, kind: "draw",   at, dur, pts, color, arrow } a line drawn on (pts: [[x, y]] 0–1),
//                                              held dur s; an arrowhead only when arrow
//                                              (user, 2026-11-28: none by default)
//
// `at` is always a time in the game file (the play's own clock). Pauses and
// rewinds make the play longer on the video's timeline; circles and
// drawings ride along.
//
// editOf(item) lays the play out as segments:
//   fwd  { from, to }         plays forward
//   hold { at }               the frame at `at`, still
//   rev  { from, to, speed }  plays backward (from > to)
// each { start, len } in the play's own (output) seconds.

export const FX_DEFAULTS = { pause: { dur: 1.5 }, rewind: { back: 2, speed: 2 }, circle: { r: 0.12, style: "ring", look: "wd" }, draw: { dur: 2.5, color: "#f6a21d", arrow: false } };

const ORDER = { pause: 0, rewind: 1, cut: 2 };
export function editOf(item) {
  const a = Number(item.in) || 0;
  const b = Math.max(a, Number(item.out) || 0);
  const segs = [];
  let t = 0;
  const push = (s) => { if (s.len > 0.0005) { segs.push({ ...s, start: t }); t += s.len; } };
  let cur = a;
  // Cuts (merged where they overlap), clipped to the play.
  const skips = cutsOf(item);
  const inSkip = (x) => skips.some((k) => x >= k.at - 0.0005 && x < k.to);
  const cuts = [
    ...(item.fx || []).filter((f) => (f.kind === "pause" || f.kind === "rewind") && f.at > a && f.at < b && !inSkip(f.at)),
    ...skips.map((k) => ({ kind: "cut", at: k.at, to: k.to })),
  ].sort((x, y) => x.at - y.at || ORDER[x.kind] - ORDER[y.kind]);
  cuts.forEach((f) => {
    if (f.at > cur) { push({ kind: "fwd", from: cur, to: f.at, len: f.at - cur }); cur = f.at; }
    if (f.kind === "cut") { cur = Math.max(cur, f.to); return; }
    if (f.kind === "pause") push({ kind: "hold", at: f.at, len: Math.max(0, Number(f.dur) || 0) });
    else {
      const to = Math.max(a, f.at - Math.max(0, Number(f.back) || 0));
      const speed = Math.max(0.25, Number(f.speed) || 2);
      push({ kind: "rev", from: f.at, to, speed, len: (f.at - to) / speed });
      push({ kind: "fwd", from: to, to: f.at, len: f.at - to, replay: true });
    }
  });
  if (b > cur) push({ kind: "fwd", from: cur, to: b, len: b - cur });
  return { segs, len: t };
}
export const editLen = (item) => editOf(item).len;

// The play's cuts, in order, merged where they overlap and clipped to in / out
// (one never takes the whole play — at least 0.3 s is left after it).
export function cutsOf(item) {
  const a = Number(item.in) || 0;
  const b = Math.max(a, Number(item.out) || 0);
  const list = (item.fx || []).filter((f) => f.kind === "cut" && Number.isFinite(f.at) && Number.isFinite(f.to))
    .map((f) => ({ id: f.id, at: Math.max(a, Math.min(f.at, f.to)), to: Math.min(b, Math.max(f.at, f.to)) }))
    .filter((k) => k.to - k.at > 0.04 && k.at < b - 0.0005)
    .sort((x, y) => x.at - y.at);
  const out = [];
  list.forEach((k) => {
    const last = out[out.length - 1];
    if (last && k.at <= last.to + 0.0005) last.to = Math.max(last.to, k.to);
    else out.push({ ...k });
  });
  return out;
}
// The wash keyframes after a new cut from `at` to `to` (user, 2026-12-17: "the area after the cut
// needs to be default zoom and pan that i can then edit"): the angle before keeps its framing up to
// the cut (held there); the new angle starts full frame — its keyframes from when it was one shot go;
// later angles (past the next existing cut) keep theirs. cuts: the play's cuts before this one.
// washAt(keys, t) → the view (FilmPlayer's). Unkeyed (one framing): it holds up to the cut.
export function keysAfterCut({ keys = [], keyed = false, start = 0, cuts = [], at, to, washAt }) {
  const kf = (t, v) => ({ t: Math.round(t * 100) / 100, x: v.x, y: v.y, z: v.z || 1 });
  const FULLV = { x: 0.5, y: 0.5, z: 1 };
  if (!keys.length) return [];
  const base = keyed ? keys : [kf(Math.min(start, at), keys[0])];
  const nextAt = cuts.map((k) => k.at).filter((x) => x >= to - 0.0005).sort((a, b) => a - b)[0] ?? Infinity;
  return [
    ...base.filter((k) => k.t < at - 0.0005),
    kf(at, washAt(base, at)),
    kf(to, FULLV),
    ...(nextAt < Infinity && !base.some((k) => Math.abs(k.t - nextAt) < 0.0005) ? [kf(nextAt, FULLV)] : []),
    ...base.filter((k) => k.t >= nextAt - 0.0005),
  ].sort((a, b) => a.t - b.t);
}

// Where a game time lands after the cuts: itself, or the end of the cut it's in.
export const pastCuts = (item, at) => { const k = cutsOf(item).find((x) => at >= x.at - 0.0005 && at < x.to); return k ? k.to : at; };

// The play's frame at its own (output) second `local` → { src, mode: fwd | hold | rev }.
export function srcAt(item, local, ed = editOf(item)) {
  if (!ed.segs.length) return { src: Number(item.in) || 0, mode: "hold" };
  const s = ed.segs.find((x) => local < x.start + x.len) || ed.segs[ed.segs.length - 1];
  const u = Math.max(0, Math.min(s.len, local - s.start));
  if (s.kind === "hold") return { src: s.at, mode: "hold" };
  if (s.kind === "rev") return { src: s.from - u * s.speed, mode: "rev" };
  return { src: s.from + u, mode: "fwd" };
}

// When (output seconds) the play first reaches game time `at` going forward.
export function localOf(item, at, ed = editOf(item)) {
  const s = ed.segs.find((x) => x.kind === "fwd" && !x.replay && at >= x.from - 0.0005 && at <= x.to + 0.0005)
    || ed.segs.find((x) => x.kind === "hold" && Math.abs(x.at - at) < 0.0005);
  if (!s) return null;
  return s.kind === "hold" ? s.start : s.start + (at - s.from);
}

// The circles / drawings showing at `local`: [{ fx, p (0–1 into it), age (s) }].
// A circle with `until` runs to when the play reaches that moment — through a pause there.
export function untilOf(item, f, ed = editOf(item)) {
  let to = localOf(item, f.until, ed);
  if (to == null) return f.until >= (Number(item.out) || 0) ? ed.len : null;
  const hold = ed.segs.find((x) => x.kind === "hold" && Math.abs(x.at - f.until) < 0.0005);
  if (hold) to = hold.start + hold.len;
  return to;
}
export function marksAt(item, local, ed = editOf(item)) {
  return (item.fx || []).filter((f) => f.kind === "circle" || f.kind === "draw").flatMap((f) => {
    const from = f.at <= (Number(item.in) || 0) + 0.0005 ? 0 : localOf(item, f.at, ed);
    if (from == null) return [];
    const to = f.kind === "circle" && f.until != null ? untilOf(item, f, ed) : null;
    const dur = Math.max(0.2, to != null ? to - from : Number(f.dur) || 2);
    if (local < from || local >= from + dur) return [];
    return [{ fx: f, p: (local - from) / dur, age: local - from }];
  });
}

export const CIRCLE_STYLES = [["draftcircle", "Draft circle"], ["draftarrow", "Draft arrow"], ["ring", "Generic ring"], ["fmcircle", "Film Manager circle"], ["fmarrow", "Film Manager arrow"], ["playerid", "Player ID (name tag)"]];

// The Draft look (user, 2026-12-11: Draft Breakdowns — "more exciting draft
// themed circle and arrow", in faster, a cool effect but not over the top).
// opts.theme "draft" draws the generic ring and the Film Manager circle /
// arrow this way too.
const DRAFT_NAVY = "#0b1f3a";
const DRAFT_UP = { ring: "draftcircle", fmcircle: "draftcircle", fmarrow: "draftarrow" };
const easeOut = (k) => 1 - (1 - k) ** 3;
const easeBack = (k) => { const c = 1.9; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; };
/** A draft circle / arrow around (px, py), size s (the circle's radius), age s since it came on.
 *  logo (an image — the NFL Draft logo): the circle's inside starts as it, then wipes away to him. */
export function drawDraftMark(ctx, kind, px, py, s, age, color = "#f6a21d", logo = null) {
  const IN = 0.14;
  const k = Math.min(1, age / IN);
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (kind === "arrow") {
    // Drops in from above (a little bounce), then bobs; a target ring pulses at its tip as it lands.
    const drop = (1 - easeBack(k)) * s * 1.3;
    const bob = age > IN ? Math.sin((age - IN) * 4.5) * s * 0.07 : 0;
    const ty = py - drop - Math.abs(bob);
    const land = (age - IN * 0.8) / 0.35;
    if (land > 0 && land < 1) {
      ctx.save();
      ctx.globalAlpha *= (1 - land) * 0.8;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, s * 0.08);
      ctx.beginPath();
      ctx.ellipse(px, py + s * 0.08, s * (0.35 + 0.7 * easeOut(land)), s * (0.12 + 0.24 * easeOut(land)), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    const len = s * 2.3;
    const head = s * 0.95;
    const hw = s * 0.66;
    const sw = s * 0.25;
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(px, ty);
      ctx.lineTo(px - hw, ty - head);
      ctx.lineTo(px - sw, ty - head);
      ctx.lineTo(px - sw, ty - len);
      ctx.lineTo(px + sw, ty - len);
      ctx.lineTo(px + sw, ty - head);
      ctx.lineTo(px + hw, ty - head);
      ctx.closePath();
    };
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = Math.max(8, s * 0.3);
    ctx.shadowOffsetY = Math.max(2, s * 0.06);
    path();
    const g = ctx.createLinearGradient(px - hw, 0, px + hw, 0);
    g.addColorStop(0, "#ffe2a3");
    g.addColorStop(0.42, color);
    g.addColorStop(1, color);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = Math.max(2.5, s * 0.1);
    ctx.strokeStyle = DRAFT_NAVY;
    ctx.stroke();
    // One glint down it after it lands.
    const gl = (age - IN) / 0.45;
    if (gl > 0 && gl < 1) {
      ctx.save();
      path();
      ctx.clip();
      const y = ty - len - s * 0.4 + (len + s * 0.8) * gl;
      const b = ctx.createLinearGradient(0, y - s * 0.35, 0, y + s * 0.35);
      b.addColorStop(0, "rgba(255,255,255,0)");
      b.addColorStop(0.5, "rgba(255,255,255,0.75)");
      b.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = b;
      ctx.fillRect(px - hw, y - s * 0.35, hw * 2, s * 0.7);
      ctx.restore();
    }
  } else {
    // Pops on (a touch big, settling) with the NFL Draft logo inside, which wipes away to him
    // (user, 2026-12-11: nothing outside the ring).
    const r = s * (1 + 0.28 * (1 - easeOut(k)));
    const lw = Math.max(4, s * 0.12);
    // The inside (user, 2026-12-11): the NFL Draft logo on navy, held a beat, then wiped
    // off on a diagonal (a gold edge leading) — gone by WIPE_END.
    const WIPE_AT = 0.22;
    const WIPE_END = 0.48;
    if (logo && logo.width && age < WIPE_END) {
      const w = easeOut(Math.max(0, Math.min(1, (age - WIPE_AT) / (WIPE_END - WIPE_AT))));
      const R = r - lw * 0.4;
      const edgeX = -R + 2 * R * w; // the wipe's edge, across the circle on the diagonal
      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, R, 0, Math.PI * 2);
      ctx.clip();
      ctx.translate(px, py);
      ctx.rotate(-Math.PI / 4);
      ctx.beginPath();
      ctx.rect(edgeX, -R, 2 * R, 2 * R);
      ctx.clip();
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = DRAFT_NAVY;
      ctx.globalAlpha *= 0.94;
      ctx.fillRect(-R, -R, 2 * R, 2 * R);
      ctx.globalAlpha /= 0.94;
      const box = R * 1.3;
      const sc = Math.min(box / logo.width, box / logo.height);
      const lw2 = logo.width * sc;
      const lh2 = logo.height * sc;
      ctx.drawImage(logo, -lw2 / 2, -lh2 / 2, lw2, lh2);
      ctx.restore();
      if (w > 0 && w < 1) {
        // The gold edge, sweeping across.
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, R, 0, Math.PI * 2);
        ctx.clip();
        ctx.translate(px, py);
        ctx.rotate(-Math.PI / 4);
        const eg = ctx.createLinearGradient(edgeX - R * 0.12, 0, edgeX + R * 0.04, 0);
        eg.addColorStop(0, "rgba(246,162,29,0)");
        eg.addColorStop(0.75, "rgba(255,226,163,0.9)");
        eg.addColorStop(1, color);
        ctx.fillStyle = eg;
        ctx.fillRect(edgeX - R * 0.12, -R, R * 0.16, 2 * R);
        ctx.restore();
      }
    }
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = Math.max(6, s * 0.22);
    ctx.strokeStyle = DRAFT_NAVY;
    ctx.lineWidth = lw + Math.max(3, s * 0.07);
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = Math.max(1.5, s * 0.025);
    ctx.beginPath(); ctx.arc(px, py, r - lw * 0.9, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

// Draws them over the film window `box` (canvas units). opts.drawFm: the Film
// Manager's drawMark (kind, x, y, size, color). Player ID marks are drawn by
// the studio (they're async — AdminVideoAssets.drawPlayerId).
export function drawMarks(ctx, box, marks, opts = {}) {
  marks.forEach(({ fx, age, p }) => {
    if (fx.kind === "circle" && fx.style === "playerid") return;
    const style = fx.kind === "circle" ? (opts.theme === "draft" && DRAFT_UP[fx.style || "ring"]) || fx.style || "ring" : null;
    const draft = style === "draftcircle" || style === "draftarrow";
    // (The Draft marks are fully on from their first frame — user, 2026-12-11: no blank frames before them.)
    const fade = Math.min(draft ? 1 : age / 0.2, ((1 - p) * (age / Math.max(0.0001, p))) / 0.25);
    ctx.save();
    ctx.globalAlpha = Math.max(0, fade);
    if (draft) {
      drawDraftMark(ctx, style === "draftarrow" ? "arrow" : "circle", box.x + fx.x * box.w, box.y + fx.y * box.h, Math.max(8, (fx.r || 0.12) * box.h), age, fx.color || "#f6a21d", opts.logo || null);
    } else if (fx.kind === "circle" && (fx.style === "fmcircle" || fx.style === "fmarrow") && opts.drawFm) {
      const r = Math.max(8, (fx.r || 0.12) * box.h) * (0.7 + 0.3 * Math.min(1, age / 0.2));
      opts.drawFm(ctx, fx.style === "fmarrow" ? "arrow" : "circle", box.x + fx.x * box.w, box.y + fx.y * box.h, r, fx.color || "#f6a21d");
    } else if (fx.kind === "circle") {
      const cx = box.x + fx.x * box.w;
      const cy = box.y + fx.y * box.h;
      const r = Math.max(8, (fx.r || 0.12) * box.h) * (0.6 + 0.4 * Math.min(1, age / 0.25));
      // The rest dimmed, a gold ring around him.
      ctx.save();
      ctx.beginPath();
      ctx.rect(box.x, box.y, box.w, box.h);
      ctx.arc(cx, cy, r, 0, Math.PI * 2, true);
      ctx.fillStyle = "rgba(0,0,0,0.38)";
      ctx.fill("evenodd");
      ctx.restore();
      ctx.lineWidth = Math.max(4, box.h * 0.008);
      ctx.strokeStyle = fx.color || "#f6a21d";
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.kind === "draw" && fx.pts?.length > 1) {
      // Drawn on over its first 0.7 s, then held.
      const pts = fx.pts.map(([x, y]) => [box.x + x * box.w, box.y + y * box.h]);
      const lens = [0];
      for (let i = 1; i < pts.length; i += 1) lens.push(lens[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const total = lens[lens.length - 1] || 1;
      const upTo = total * Math.min(1, age / 0.7);
      ctx.lineWidth = Math.max(5, box.h * 0.009);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = fx.color || "#f6a21d";
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      let end = pts[0];
      let prev = pts[0];
      for (let i = 1; i < pts.length; i += 1) {
        if (lens[i] <= upTo) { ctx.lineTo(pts[i][0], pts[i][1]); prev = pts[i - 1]; end = pts[i]; continue; } // eslint-disable-line no-continue
        const k = (upTo - lens[i - 1]) / Math.max(0.0001, lens[i] - lens[i - 1]);
        end = [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k];
        prev = pts[i - 1];
        ctx.lineTo(end[0], end[1]);
        break;
      }
      ctx.stroke();
      // The arrowhead (when it has one), once it's drawn out.
      if (fx.arrow && upTo >= total - 0.5) {
        const ang = Math.atan2(end[1] - prev[1], end[0] - prev[0]);
        const hl = Math.max(18, box.h * 0.035);
        ctx.fillStyle = ctx.strokeStyle;
        ctx.beginPath();
        ctx.moveTo(end[0] + Math.cos(ang) * hl * 0.4, end[1] + Math.sin(ang) * hl * 0.4);
        ctx.lineTo(end[0] - Math.cos(ang - 0.5) * hl, end[1] - Math.sin(ang - 0.5) * hl);
        ctx.lineTo(end[0] - Math.cos(ang + 0.5) * hl, end[1] - Math.sin(ang + 0.5) * hl);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  });
}
