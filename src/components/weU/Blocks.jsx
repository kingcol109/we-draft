// src/components/weU/Blocks.jsx
//
// We-Draft U's content blocks (the block types are listed in utils/weU.js).
// Used by the pages (pages/WeDraftU.jsx) and the manager's preview
// (components/AdminWeU.jsx), so what the admin previews is what shows.
// The sim player is loaded only on a page that has a sim block. The look
// comes from ./ui.jsx.
import { lazy, Suspense, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { CALLOUT_TONES, slugify, youTubeId } from "../../utils/weU";
import { T, Icon } from "./ui";
import FloorCeiling from "./FloorCeiling";
import { SkillExplorer, SkillsetGraphic, TraitsGraphic } from "./Graphics";

const SimDemo = lazy(() => import("./SimDemo"));
const FilmClip = lazy(() => import("./FilmClip"));

// A writer's note: admins only (dashed), never shown to readers.
function Todo({ text }) {
  const { profile } = useAuth();
  if (profile?.role !== "admin") return null;
  return (
    <aside style={{ border: `1.5px dashed ${T.gold}`, background: "#fffaf0", borderRadius: 12, padding: "12px 16px", margin: "4px 0 24px", fontSize: 15, lineHeight: 1.6, color: T.goldInk, fontFamily: T.sans }}>
      <strong style={{ fontSize: 11.5, letterSpacing: "0.08em", textTransform: "uppercase", display: "block", marginBottom: 2 }}>Writer's note · admins only</strong>
      {text || "Write this section."}
    </aside>
  );
}

const CSS = `
.wub-terms { display: grid; grid-template-columns: minmax(120px, 180px) 1fr; }
.wub-terms > div { display: contents; }
.wub-terms dt, .wub-terms dd { padding: 16px 20px; border-top: 1px solid ${T.line}; }
.wub-terms > div:first-child dt, .wub-terms > div:first-child dd { border-top: none; }
.wub-choice { transition: border-color .15s, background .15s, transform .15s; }
.wub-choice:not(:disabled):hover { border-color: ${T.ink} !important; transform: translateY(-1px); }
@media (max-width: 640px) {
  .wub-terms { grid-template-columns: 1fr; }
  .wub-terms dd { border-top: none !important; padding-top: 0 !important; }
}
`;

// ── Rich text: paragraphs (blank line), "- " bullets, **bold**, *italic*,
// [label](url). Built as elements — no HTML injection. ──
function inline(text, key = "i") {
  const out = [];
  const re = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let at = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > at) out.push(text.slice(at, m.index));
    const k = `${key}-${i++}`;
    if (m[1] != null) out.push(<strong key={k} style={{ color: T.ink, fontWeight: 600 }}>{m[1]}</strong>);
    else if (m[2] != null) out.push(<em key={k}>{m[2]}</em>);
    else {
      const url = m[4];
      const safe = /^(https?:\/\/|\/)/i.test(url) ? url : "#";
      out.push(
        <a key={k} href={safe} style={{ color: T.ink, fontWeight: 600, textDecoration: "underline", textDecorationColor: T.gold, textDecorationThickness: 2, textUnderlineOffset: 3 }} {...(/^https?:/i.test(safe) ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
          {m[3]}
        </a>
      );
    }
    at = re.lastIndex;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
export function RichText({ text, size = 19, color = T.text, last = false }) {
  const paras = String(text || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const p = { margin: "0 0 20px", fontSize: size, lineHeight: 1.75, color };
  return paras.map((para, i) => {
    const lines = para.split("\n");
    const style = last && i === paras.length - 1 ? { ...p, marginBottom: 0 } : p;
    if (lines.every((l) => /^\s*[-•]\s+/.test(l))) {
      return (
        <ul key={i} style={{ ...style, paddingLeft: 0, listStyle: "none" }}>
          {lines.map((l, j) => (
            <li key={j} style={{ display: "flex", gap: 12, marginBottom: 8 }}>
              <span style={{ width: 6, height: 6, borderRadius: 9, background: T.gold, marginTop: "0.7em", flexShrink: 0 }} />
              <span>{inline(l.replace(/^\s*[-•]\s+/, ""), `${i}-${j}`)}</span>
            </li>
          ))}
        </ul>
      );
    }
    return <p key={i} style={style}>{inline(lines.join(" "), String(i))}</p>;
  });
}

export const headingAnchor = (text) => `s-${slugify(text)}`;

const TONE_ICON = { key: "key", watch: "eye", tip: "bulb", caution: "alert" };

function Quiz({ block }) {
  const [pick, setPick] = useState(null);
  const answered = pick != null;
  const right = answered && pick === Number(block.answer);
  return (
    <div style={{ border: `1px solid ${T.line}`, borderRadius: T.radius, padding: "22px 22px 20px", background: T.surface, boxShadow: T.shadow }}>
      <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, color: T.goldInk, marginBottom: 10 }}>
        <Icon name="sparkle" size={14} /> Check your understanding
      </div>
      <div style={{ fontFamily: T.display, fontSize: 21, fontWeight: 700, color: T.ink, lineHeight: 1.4, letterSpacing: "-0.01em", marginBottom: 16 }}>{block.question}</div>
      <div style={{ display: "grid", gap: 8 }}>
        {(block.choices || []).map((c, i) => {
          const isAnswer = i === Number(block.answer);
          const chosen = pick === i;
          const state = !answered ? null : isAnswer ? "right" : chosen ? "wrong" : "dim";
          const color = state === "right" ? T.green : state === "wrong" ? T.red : T.ink;
          return (
            <button
              key={i}
              type="button"
              className="wub-choice"
              disabled={answered}
              onClick={() => setPick(i)}
              style={{
                display: "flex", alignItems: "center", gap: 12, textAlign: "left", padding: "12px 14px", borderRadius: 12, fontSize: 17, fontWeight: 500, fontFamily: T.sans,
                cursor: answered ? "default" : "pointer", color, opacity: state === "dim" ? 0.55 : 1,
                border: `1.5px solid ${state === "right" ? T.green : state === "wrong" ? T.red : T.line}`,
                background: state === "right" ? T.greenSoft : state === "wrong" ? "#fef2f2" : "#fff",
              }}
            >
              <span style={{
                width: 26, height: 26, borderRadius: 8, flexShrink: 0, display: "grid", placeItems: "center", fontSize: 12.5, fontWeight: 700,
                background: state === "right" ? T.green : state === "wrong" ? T.red : "#f1f4f8", color: state === "right" || state === "wrong" ? "#fff" : T.muted,
              }}>{state === "right" ? <Icon name="check" size={14} stroke={3} /> : String.fromCharCode(65 + i)}</span>
              {c}
            </button>
          );
        })}
      </div>
      {answered && (
        <div style={{ marginTop: 14, fontSize: 17, lineHeight: 1.65, color: T.text }}>
          <strong style={{ color: right ? T.green : T.red, fontWeight: 600 }}>{right ? "Correct." : "Not quite."}</strong> {block.explain}{" "}
          <button type="button" onClick={() => setPick(null)} style={{ border: "none", background: "none", color: T.ink, fontWeight: 600, cursor: "pointer", fontSize: 14, textDecoration: "underline", textUnderlineOffset: 3, fontFamily: T.sans, padding: 0 }}>Try again</button>
        </div>
      )}
    </div>
  );
}

const Caption = ({ children }) => <figcaption style={{ fontSize: 15, color: T.muted, marginTop: 10, lineHeight: 1.5 }}>{children}</figcaption>;

export function Block({ block }) {
  switch (block.type) {
    case "text":
      return <RichText text={block.text} />;
    case "heading":
      if (Number(block.level) === 4) {
        // Under a subheading — e.g. one hard spot under "Identifying the Hard Spots" (user, 2026-12-07).
        return <h4 style={{ margin: "26px 0 10px", fontSize: 18.5, fontWeight: 700, color: T.ink, fontFamily: T.display, letterSpacing: "-0.01em", lineHeight: 1.3, paddingLeft: 12, borderLeft: `3px solid ${T.gold}` }}>{block.text}</h4>;
      }
      if (Number(block.level) === 3) {
        return <h3 style={{ margin: "32px 0 12px", fontSize: 22, fontWeight: 700, color: T.ink, fontFamily: T.display, letterSpacing: "-0.02em", lineHeight: 1.25 }}>{block.text}</h3>;
      }
      return (
        <h2 id={headingAnchor(block.text)} style={{ margin: "52px 0 18px", fontSize: 31, fontWeight: 700, color: T.ink, fontFamily: T.display, letterSpacing: "-0.025em", lineHeight: 1.2, scrollMarginTop: 96 }}>
          {block.text}
        </h2>
      );
    case "callout": {
      const t = CALLOUT_TONES[block.tone] || CALLOUT_TONES.key;
      return (
        <aside style={{ display: "flex", gap: 14, background: t.bg, border: `1px solid ${t.color}22`, borderRadius: T.radius, padding: "18px 20px", margin: "8px 0 28px" }}>
          <span style={{ width: 32, height: 32, borderRadius: 10, background: "#fff", color: t.color, display: "grid", placeItems: "center", flexShrink: 0, boxShadow: `0 0 0 1px ${t.color}22` }}>
            <Icon name={TONE_ICON[block.tone] || "key"} size={16} />
          </span>
          <div style={{ minWidth: 0, paddingTop: 4 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: t.color, marginBottom: 6 }}>{block.title || t.label}</div>
            <RichText text={block.text} size={17.5} last />
          </div>
        </aside>
      );
    }
    case "terms":
      return (
        <dl className="wub-terms" style={{ margin: "8px 0 28px", border: `1px solid ${T.line}`, borderRadius: T.radius, background: T.surface, overflow: "hidden", boxShadow: T.shadow }}>
          {(block.items || []).map((it, i) => (
            <div key={i}>
              <dt style={{ fontWeight: 600, color: T.ink, fontSize: 17, background: "#fafbfc" }}>{it.term}</dt>
              <dd style={{ margin: 0, color: T.text, fontSize: 17.5, lineHeight: 1.7 }}>{inline(it.text || "", `t${i}`)}</dd>
            </div>
          ))}
        </dl>
      );
    case "sim":
      return (
        <div style={{ margin: "12px 0 32px" }}>
          <Suspense fallback={<div style={{ height: 420, borderRadius: T.radius, background: "#0b1220" }} />}>
            <SimDemo spec={block} />
          </Suspense>
        </div>
      );
    case "video": {
      const id = youTubeId(block.url);
      return (
        <figure style={{ margin: "12px 0 32px" }}>
          {id ? (
            <div style={{ position: "relative", paddingTop: "56.25%", borderRadius: T.radius, overflow: "hidden", background: "#000", boxShadow: T.shadow }}>
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${id}?rel=0`}
                title={block.caption || "Video"}
                allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }}
              />
            </div>
          ) : (
            <div style={{ aspectRatio: "16 / 9", borderRadius: T.radius, background: `linear-gradient(135deg, #0b1220, #1e293b)`, display: "grid", placeItems: "center", color: "#94a3b8" }}>
              <div style={{ textAlign: "center" }}>
                <span style={{ width: 56, height: 56, borderRadius: 999, border: "1.5px solid rgba(255,255,255,0.2)", display: "inline-grid", placeItems: "center", marginBottom: 12 }}>
                  <Icon name="play" size={20} stroke={0} style={{ fill: "currentColor", marginLeft: 3 }} />
                </span>
                <div style={{ fontSize: 14, fontWeight: 600 }}>Video coming soon</div>
              </div>
            </div>
          )}
          {block.caption && <Caption>{block.caption}</Caption>}
        </figure>
      );
    }
    case "image":
      return block.url ? (
        <figure style={{ margin: "12px 0 32px" }}>
          <img src={block.url} alt={block.alt || block.caption || ""} style={{ width: "100%", borderRadius: T.radius, display: "block", boxShadow: T.shadow }} />
          {block.caption && <Caption>{block.caption}</Caption>}
        </figure>
      ) : null;
    case "quiz":
      return <div style={{ margin: "12px 0 32px" }}><Quiz block={block} /></div>;
    case "skillset":
      return block.mode === "explore" ? <SkillExplorer block={block} /> : <SkillsetGraphic block={block} />;
    case "traits":
      return <TraitsGraphic block={block} />;
    case "todo":
      return <Todo text={block.text} />;
    case "film":
      return (
        <Suspense fallback={<div style={{ aspectRatio: "16 / 9", borderRadius: T.radius, background: "#0b1220", margin: "12px 0 32px" }} />}>
          <FilmClip block={block} />
        </Suspense>
      );
    case "spots":
      return <FloorCeiling block={block} />;
    case "divider":
      return <hr style={{ border: "none", height: 1, background: T.line, margin: "40px 0" }} />;
    default:
      return null;
  }
}

export default function Blocks({ blocks }) {
  return (
    <div style={{ fontFamily: T.sans }}>
      <style>{CSS}</style>
      {(blocks || []).map((b) => <Block key={b.id} block={b} />)}
    </div>
  );
}
