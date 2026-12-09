// src/utils/studio/editLog.js
//
// A Draft Breakdown's edit log (user, 2026-12-09: "lets wire it" — the edit
// metadata tied to the video's retention and CTR, as Game Reviews have it,
// components/gameReview/EditPerformance.jsx). Saved onto the breakdown's
// videoSaves/{mode}_{playerId} doc — the same doc that holds his thumbnail
// and the linked YouTube video (ytVideoId) — with each export.
//
// Same shape as the Game Review log (v, kind, duration, open, counts,
// cutsPerMin, avgClipSecs, chapters, events) plus what a breakdown has:
// face cam takes, film plays (their label + trait), graphics on plays, the
// verdict's reveals, the progress bar.
//
// Pure: everything comes in from the studio (BreakdownStudio.jsx).
//   segs      [{ key, label }]          the sections, in order
//   marks     { segKey | revealN: sec } section starts (+ reveals)
//   duration  sec
//   spans     faceSpans(clips)          the face cam takes [{ start, end }]
//   layout    filmLayout(...)           the film [{ seg, pass, start, end, src, overlay, fx, tagText }]
//   reveals   ["reveal1", …] + revealName(i)
//   extra     { barOn, featured, thumbSavedAt, fps, res }
const r1 = (n) => Math.round((Number(n) || 0) * 10) / 10;

export function breakdownEditLog({ kind = "draft", segs = [], marks = {}, duration = 0, spans = [], layout = [], reveals = [], revealName = (i) => `Reveal ${i}`, extra = {} }) {
  const events = [];
  const keys = segs.map((s) => s.key);
  const startOf = (k, i) => (i === 0 ? 0 : marks?.[k]);
  // Chapters: every section with a time.
  const chapters = segs.map((s, i) => ({ t: startOf(s.key, i), label: s.label || s.key })).filter((c) => Number.isFinite(c.t) && c.t < duration);
  // The open: the first section (the cold open / intro), up to the second's start.
  const openEnd = keys.length > 1 && Number.isFinite(marks?.[keys[1]]) ? marks[keys[1]] : 0;
  if (chapters.length) events.push({ t: 0, kind: "open", label: chapters[0].label });
  chapters.forEach((c, i) => { if (i) events.push({ t: r1(c.t), kind: "chapter", label: c.label }); });
  // Verdict reveals.
  reveals.forEach((id, i) => { if (Number.isFinite(marks?.[id])) events.push({ t: r1(marks[id]), kind: "reveal", label: revealName(i + 1) }); });
  // Face cam cuts: between takes.
  spans.forEach((s, i) => { if (i && s.start < duration) events.push({ t: r1(s.start), kind: "cut", label: "Face cam cut" }); });
  // The film: each play's first showing (its label + trait), a loop's repeats, graphics on it.
  let graphics = 0;
  let fx = 0;
  const firsts = layout.filter((x) => x.pass === 0);
  layout.forEach((x) => {
    const src = x.src || {};
    if (x.pass === 0) {
      const bits = [src.opp ? `vs ${src.opp}` : "", src.year || "", src.label || "", x.tagText || (src.traits || [])[0] || ""].filter(Boolean);
      events.push({ t: r1(x.start), kind: "play", label: `Play${bits.length ? ` · ${bits.join(" · ")}` : ""}`, seg: x.seg, grade: src.label || "", trait: x.tagText || (src.traits || [])[0] || "" });
      const ov = x.overlay?.kind;
      if (ov && ov !== "none") { graphics += 1; events.push({ t: r1(x.start), kind: "graphic", label: { scoutcard: "Scout card", playerid: "Player ID", result: "Result" }[ov] || ov }); }
      fx += (x.fx || []).length;
    }
  });
  events.sort((a, b) => a.t - b.t);
  const faceCuts = Math.max(0, spans.length - 1);
  const filmCuts = Math.max(0, layout.length - 1);
  const shots = spans.length + layout.length;
  const cuts = faceCuts + filmCuts;
  const grades = {};
  firsts.forEach((x) => { const g = x.src?.label || "Untagged"; grades[g] = (grades[g] || 0) + 1; });
  return {
    v: 1, kind, duration: r1(duration),
    open: { on: openEnd > 0, dur: r1(openEnd), thumb: !!extra.thumbSavedAt },
    counts: {
      clips: shots, cuts, faceCuts, filmCuts, takes: spans.length, chapters: chapters.length, sides: 0,
      plays: firsts.length, loops: layout.length - firsts.length, graphics, fx, reveals: reveals.filter((id) => Number.isFinite(marks?.[id])).length,
      washed: firsts.filter((x) => x.src?.keys?.length).length,
    },
    grades,
    cutsPerMin: duration > 0 ? r1(cuts / (duration / 60)) : 0,
    avgClipSecs: shots ? r1(duration / shots) : 0,
    chapters: chapters.map((c) => ({ t: r1(c.t), label: c.label })),
    look: { barOn: !!extra.barOn, featured: extra.featured || null, fps: extra.fps || null, res: extra.res || null },
    thumbSavedAt: extra.thumbSavedAt || null,
    events,
  };
}
