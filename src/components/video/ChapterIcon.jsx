// src/components/video/ChapterIcon.jsx
//
// A chapter's icon on the videos' progress bar (utils/video/progressBar.js),
// picked in each package's chapter / section list (user, 2026-12-01):
//   drawn icons    (no emoji) — Strength ↑, Weakness ↓, star, crown, play …
//   the package's  the new school's logo (Portal), the NFL team's (Reactions),
//                  position labels QB / WR … (Recruiting Wrap-Ups)
//   emoji          (Game Review keeps them), anything typed (≤ 4), the number.
// And the ★ that makes a chapter the FEATURED one (the section the video sells).
import { useEffect, useRef, useState } from "react";
import { drawBadge, iconImageUrls, VEC_ICONS } from "../../utils/video/progressBar";
import { loadDataImage } from "../SocialMakerKit";

/** The logo icons as loaded images (from data URLs — an export's canvas stays readable): { url: Image }. */
export function useIconImages(icons) {
  const key = iconImageUrls(icons).join("|");
  const [imgs, setImgs] = useState({});
  useEffect(() => {
    let c = false;
    (async () => {
      const out = {};
      for (const u of key.split("|").filter(Boolean)) {
        const d = await loadDataImage(u).catch(() => null); // eslint-disable-line no-await-in-loop
        if (d?.href) out[u] = await new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = d.href; }); // eslint-disable-line no-await-in-loop
      }
      if (!c) setImgs(out);
    })();
    return () => { c = true; };
  }, [key]);
  return imgs;
}

const BLUE = "#0055a5";
const NAVY = "#00264d";
const EMOJI = ["🎬", "🏈", "🎯", "💪", "⚡", "🧠", "🛡️", "🔥", "⭐", "📈", "👀", "❓", "🏆", "🏁", "📺"];

/** The icon as the bar draws it, small (a logo as an <img>). */
export function IconSwatch({ spec, size = 28, fallback = "" }) {
  const ref = useRef(null);
  const s = String(spec || "");
  const img = s.startsWith("img:");
  useEffect(() => {
    if (img) return;
    const c = ref.current;
    if (!c) return;
    const k = 2;
    c.width = size * k;
    c.height = size * k;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, c.width, c.height);
    drawBadge(ctx, size, size, size - 2, s || fallback, { fill: NAVY, color: "#ffffff" });
  }, [s, size, fallback, img]);
  if (img) return <img src={s.slice(4)} alt="" style={{ width: size, height: size, borderRadius: "50%", background: "#fff", objectFit: "contain", border: "1px solid #d5dce6", boxSizing: "border-box", padding: 2 }} />;
  return <canvas ref={ref} style={{ width: size, height: size, display: "block" }} />;
}

/** The round button that opens the picker. */
export function IconButton({ spec, fallback, open, onClick, title = "This chapter's icon on the progress bar" }) {
  return (
    <button type="button" onClick={onClick} title={title}
      style={{ width: 32, height: 32, flexShrink: 0, borderRadius: 16, border: `2px solid ${open ? BLUE : "transparent"}`, background: "none", cursor: "pointer", padding: 0, display: "grid", placeItems: "center" }}>
      <IconSwatch spec={spec} fallback={fallback} size={28} />
    </button>
  );
}

/** ★ — this chapter is the featured one. */
export function FeatureStar({ on, onClick }) {
  return (
    <button type="button" onClick={onClick} title={on ? "The featured section — the one the video sells (special on the progress bar)" : "Make this the featured section"}
      style={{ border: "none", background: "none", cursor: "pointer", fontSize: 17, lineHeight: 1, padding: "0 2px", color: on ? "#f6a21d" : "#c5ccd6" }}>{on ? "★" : "☆"}</button>
  );
}

/** The picker. value: the chapter's own pick (undefined = its default); extras: [{ spec, label }]
 *  (logos, position labels); emoji: show the emoji row; onPick(spec | null) — null = back to the default. */
export function IconPicker({ value, extras = [], emoji = false, onPick, onClose }) {
  const tile = (spec, label, key = spec) => (
    <button key={key} type="button" title={label} onClick={() => { onPick(spec); onClose?.(); }}
      style={{ border: `2px solid ${value === spec ? BLUE : "transparent"}`, borderRadius: 18, background: "none", padding: 1, cursor: "pointer", display: "grid", placeItems: "center" }}>
      <IconSwatch spec={spec} size={28} />
    </button>
  );
  const typed = value && !value.startsWith("vec:") && !value.startsWith("img:") && !/\p{Extended_Pictographic}/u.test(value) && !extras.some((x) => x.spec === value) ? value : "";
  return (
    <div style={{ display: "grid", gap: 6, padding: "8px 10px", borderRadius: 8, background: "#f6f8fb", border: "1px solid #e3e8ef" }}>
      {extras.length > 0 && <div style={{ display: "flex", gap: 3, flexWrap: "wrap", alignItems: "center" }}>{extras.map((x) => tile(x.spec, x.label))}</div>}
      <div style={{ display: "flex", gap: 3, flexWrap: "wrap", alignItems: "center" }}>{VEC_ICONS.map(([n, label]) => tile(`vec:${n}`, label))}</div>
      {emoji && <div style={{ display: "flex", gap: 3, flexWrap: "wrap", alignItems: "center" }}>{EMOJI.map((e) => tile(e, e))}</div>}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <input placeholder="or type" maxLength={4} value={typed} onChange={(e) => onPick(e.target.value)}
          title="Up to 4 letters / numbers (QB, 3, W1 …)" style={{ width: 72, fontSize: 12, fontWeight: 800, padding: "4px 6px", border: "1px solid #d5dce6", borderRadius: 6 }} />
        <button type="button" onClick={() => { onPick(""); onClose?.(); }} style={{ border: "none", background: "none", color: "#7a8597", cursor: "pointer", fontWeight: 900, fontSize: 11 }} title="Just the chapter's number">Number</button>
        {value != null && <button type="button" onClick={() => { onPick(null); onClose?.(); }} style={{ border: "none", background: "none", color: "#7a8597", cursor: "pointer", fontWeight: 900, fontSize: 11 }}>↺ Default</button>}
      </div>
    </div>
  );
}
