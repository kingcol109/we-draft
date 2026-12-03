// src/components/weU/Graphics.jsx
//
// We-Draft U's broadcast-style graphics (blocks in utils/weU.js):
//   traits   — a hard (blue) or soft (gold) list of example traits
//   skillset — mode "list":  a position's skills (WIDE RECEIVER / SKILLS)
//              mode "split": one skill broken into HARD + SOFT spots
//              (WIDE RECEIVER / CATCH POINT)
//              mode "explore": the skills down the left, pick one, its
//              HARD + SOFT spots on the right (SkillExplorer); the
//              position fills the top, "= {result}" closes it
//              (result defaults to "{name} Ability")
// Gradient panels with field lines and a big watermark word; the items
// slide in when the graphic scrolls into view (skipped for reduced motion).
import { useEffect, useRef, useState } from "react";
import { T } from "./ui";

const BLUE = ["#0d5fb8", "#062f63"];
const GOLD = ["#f7ae2b", "#d9780a"];
const NAVY = ["#0b1f44", "#050c1c"];
const ACCENT = "#f6a21d";

const CSS = `
.wug { position: relative; overflow: hidden; border-radius: 20px; color: #fff; font-family: ${T.display}; box-shadow: 0 2px 4px rgba(15,23,42,.08), 0 24px 48px -20px rgba(6,47,99,.55); isolation: isolate; }
.wug::before { content: ""; position: absolute; inset: 0; z-index: -1; opacity: .5;
  background: repeating-linear-gradient(90deg, transparent 0 79px, rgba(255,255,255,.07) 79px 81px); }
.wug::after { content: ""; position: absolute; inset: 0; z-index: -1; pointer-events: none;
  background: radial-gradient(120% 80% at 100% 0%, rgba(255,255,255,.18), transparent 55%); }
.wug-mark { position: absolute; z-index: -1; right: -2%; bottom: -14%; font-size: clamp(120px, 22vw, 260px); font-weight: 800; font-style: italic; letter-spacing: -.04em; line-height: 1; color: rgba(255,255,255,.07); white-space: nowrap; pointer-events: none; text-transform: uppercase; }
.wug-kicker { display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; padding: 6px 12px; border-radius: 999px; background: rgba(0,0,0,.22); }
.wug-kicker i { width: 7px; height: 7px; border-radius: 9px; background: ${ACCENT}; box-shadow: 0 0 0 3px rgba(246,162,29,.3); }
.wug-item { opacity: 1; transform: none; transition: opacity .5s ease, transform .5s cubic-bezier(.2,.8,.2,1); }
.wug.wug-pre .wug-item { opacity: 0; transform: translateX(-22px); }
.wug-num { flex-shrink: 0; width: 44px; height: 44px; border-radius: 12px; display: grid; place-items: center; font-size: 16px; font-weight: 800; letter-spacing: .02em; background: rgba(255,255,255,.14); box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.28); font-variant-numeric: tabular-nums; }
.wug-row { display: flex; align-items: center; gap: 16px; padding: 10px 14px; margin: 0 -14px; border-radius: 14px; transition: background .2s, transform .2s; }
@media (hover: hover) { .wug-row:hover { background: rgba(255,255,255,.08); transform: translateX(4px); } }
.wug-split { display: grid; grid-template-columns: minmax(0,1fr) 56px minmax(0,1fr); align-items: stretch; }
.wug-plus { position: relative; display: flex; justify-content: center; }
.wug-plus::before { content: ""; position: absolute; top: 0; bottom: 0; width: 2px; background: rgba(255,255,255,.22); }
.wug-plus span { position: relative; align-self: center; width: 46px; height: 46px; border-radius: 99px; display: grid; place-items: center; font-size: 28px; font-weight: 800; color: #0b1220; background: ${ACCENT}; box-shadow: 0 0 0 6px rgba(246,162,29,.22); }
.wug-col { border-radius: 16px; padding: 18px 20px 16px; }
@media (prefers-reduced-motion: reduce) { .wug.wug-pre .wug-item { opacity: 1; transform: none; } }
@media (max-width: 640px) {
  .wug-split { grid-template-columns: minmax(0,1fr); gap: 0; }
  .wug-plus { height: 64px; }
  .wug-plus::before { top: 50%; bottom: auto; left: 0; right: 0; width: auto; height: 2px; }
  .wug-num { width: 36px; height: 36px; font-size: 14px; border-radius: 10px; }
}
`;

const clean = (list) => (list || []).map((x) => String(x).trim()).filter(Boolean);
const grad = ([a, b]) => `linear-gradient(135deg, ${a} 0%, ${b} 100%)`;

// Hidden until the graphic is on screen, then the rows slide in.
function useReveal() {
  const ref = useRef(null);
  const [shown, setShown] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (shown || !ref.current) return undefined;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setShown(true); io.disconnect(); } }, { threshold: 0.25 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [shown]);
  return [ref, shown];
}

function Rows({ items, size = 30, start = 0, highlight = "", numbered = true }) {
  const hl = highlight.trim().toLowerCase();
  return (
    <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 2 }}>
      {items.map((it, i) => {
        const on = hl && it.toLowerCase() === hl;
        return (
          <li key={i} className="wug-item" style={{ transitionDelay: `${(start + i) * 80}ms` }}>
            <div className="wug-row" style={on ? { background: "rgba(246,162,29,.16)", boxShadow: `inset 4px 0 0 ${ACCENT}` } : undefined}>
              {numbered ? (
                <span className="wug-num" style={on ? { background: ACCENT, color: "#0b1220", boxShadow: "none" } : undefined}>{String(i + 1).padStart(2, "0")}</span>
              ) : (
                <span style={{ width: 18, height: 5, borderRadius: 3, background: "#fff", flexShrink: 0 }} />
              )}
              <span style={{ fontSize: `clamp(${Math.round(size * 0.72)}px, 3.4vw, ${size}px)`, fontWeight: 800, textTransform: "uppercase", letterSpacing: "-0.01em", lineHeight: 1.12, color: on ? ACCENT : "#fff" }}>{it}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const Kicker = ({ children }) => (children ? <span className="wug-kicker"><i />{children}</span> : null);

const Title = ({ top, bottom }) => (
  <div style={{ textAlign: "center", margin: "14px 0 26px" }}>
    <div style={{ fontSize: "clamp(34px, 6vw, 64px)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "-0.02em", lineHeight: 0.98, textShadow: "0 4px 24px rgba(0,0,0,.25)" }}>{top}</div>
    {bottom && (
      <div style={{ display: "inline-block", marginTop: 8, padding: "2px 18px 4px", transform: "skewX(-10deg)", background: ACCENT, borderRadius: 6 }}>
        <span style={{ display: "inline-block", transform: "skewX(10deg)", fontSize: "clamp(24px, 4.2vw, 42px)", fontWeight: 800, fontStyle: "italic", textTransform: "uppercase", color: "#0b1220", letterSpacing: "-0.01em" }}>{bottom}</span>
      </div>
    )}
  </div>
);

const Note = ({ children }) => (children ? <figcaption style={{ fontSize: 15, color: T.muted, marginTop: 12, lineHeight: 1.5, fontFamily: T.sans }}>{children}</figcaption> : null);

export function TraitsGraphic({ block }) {
  const [ref, shown] = useReveal();
  const soft = block.tone === "soft";
  const items = clean(block.items);
  return (
    <figure style={{ margin: "12px 0 36px" }}>
      <style>{CSS}</style>
      <div ref={ref} className={`wug${shown ? "" : " wug-pre"}`} style={{ background: grad(soft ? GOLD : BLUE), padding: "22px 30px 24px" }}>
        <span className="wug-mark">{soft ? "Soft" : "Hard"}</span>
        <Kicker>{block.title}</Kicker>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: "0 36px", marginTop: 16 }}>
          {items.map((it, i) => (
            <div key={i} className="wug-item" style={{ transitionDelay: `${i * 80}ms` }}>
              <div className="wug-row">
                <span className="wug-num" style={soft ? { background: "rgba(0,0,0,.14)", boxShadow: "inset 0 0 0 1.5px rgba(255,255,255,.35)" } : undefined}>{String(i + 1).padStart(2, "0")}</span>
                <span style={{ fontSize: "clamp(22px, 3vw, 28px)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "-0.01em", lineHeight: 1.12 }}>{it}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
      <Note>{block.note}</Note>
    </figure>
  );
}

export function SkillsetGraphic({ block }) {
  const [ref, shown] = useReveal();
  const list = block.mode === "list";
  const hard = clean(block.hard);
  const soft = clean(block.soft);
  const col = (label, items, colors, start) => (
    <div className="wug-col" style={{ background: grad(colors), boxShadow: "0 10px 30px -12px rgba(0,0,0,.5)" }}>
      <div style={{ fontSize: "clamp(20px, 2.6vw, 26px)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.02em", marginBottom: 8 }}>{label}</div>
      <Rows items={items} size={24} start={start} numbered={false} />
    </div>
  );
  return (
    <figure style={{ margin: "12px 0 36px" }}>
      <style>{CSS}</style>
      <div ref={ref} className={`wug${shown ? "" : " wug-pre"}`} style={{ background: grad(NAVY), padding: "22px 30px 30px" }}>
        <span className="wug-mark">{list ? block.position?.split(" ").pop() : block.skill}</span>
        <Kicker>{block.label}</Kicker>
        <Title top={block.position} bottom={block.skill} />
        {list ? (
          <div style={{ maxWidth: 640, margin: "0 auto" }}>
            <Rows items={clean(block.items)} size={36} highlight={block.highlight || ""} />
          </div>
        ) : (
          <>
            <div className="wug-split">
              {col("Hard spots", hard, BLUE, 0)}
              <div className="wug-plus"><span>+</span></div>
              {col("Soft spots", soft, GOLD, hard.length)}
            </div>
            {block.skill && (
              <div className="wug-item" style={{ transitionDelay: `${(hard.length + soft.length) * 80 + 120}ms`, textAlign: "center", marginTop: 22, fontSize: "clamp(18px, 2.4vw, 24px)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                <span style={{ color: "rgba(255,255,255,.6)" }}>= </span>
                <span style={{ color: ACCENT }}>{String(block.result || "").trim() || `${block.skill} Ability`}</span>
              </div>
            )}
          </>
        )}
      </div>
      <Note>{block.note}</Note>
    </figure>
  );
}

// ── Skill explorer (skillset mode "explore"): the position's skills down
// the left — pick one — and its HARD + SOFT spots on the right. ──
const EXPLORE_CSS = `
.wug-cq { container-type: inline-size; }
.wug-head { text-align: center; font-size: clamp(34px, 11.5cqw, 150px); font-weight: 800; text-transform: uppercase; letter-spacing: -.03em; line-height: .92; white-space: nowrap; margin: 4px 0 22px; padding-bottom: 18px; border-bottom: 4px solid ${ACCENT}; text-shadow: 0 6px 28px rgba(0,0,0,.3); }
.wug-explore { display: grid; grid-template-columns: minmax(220px, 300px) minmax(0, 1fr); gap: 28px; align-items: start; }
.wug-skills { display: grid; gap: 6px; }
.wug-skill { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 14px; padding: 12px 14px; border-radius: 14px; color: #fff; font-family: ${T.display}; background: rgba(255,255,255,.05); box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); transition: background .2s, transform .2s, box-shadow .2s; }
@media (hover: hover) { .wug-skill:hover { background: rgba(255,255,255,.1); transform: translateX(3px); } }
.wug-skill:focus-visible { box-shadow: inset 0 0 0 2px ${ACCENT}; }
.wug-skill.on { background: rgba(246,162,29,.16); box-shadow: inset 4px 0 0 ${ACCENT}, inset 0 0 0 1px rgba(246,162,29,.4); }
.wug-skill.on .wug-num { background: ${ACCENT}; color: #0b1220; box-shadow: none; }
.wug-skill-name { font-size: clamp(17px, 2vw, 22px); font-weight: 800; text-transform: uppercase; letter-spacing: -.01em; line-height: 1.1; }
.wug-skill.on .wug-skill-name { color: ${ACCENT}; }
.wug-pane { container-type: inline-size; min-width: 0; }
@keyframes wugIn { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
.wug-anim { animation: wugIn .42s cubic-bezier(.2,.8,.2,1) both; }
@container (max-width: 560px) {
  .wug-pane .wug-split { grid-template-columns: minmax(0,1fr); }
  .wug-pane .wug-plus { height: 64px; }
  .wug-pane .wug-plus::before { top: 50%; bottom: auto; left: 0; right: 0; width: auto; height: 2px; }
}
@media (prefers-reduced-motion: reduce) { .wug-anim { animation: none; } }
@media (max-width: 760px) {
  .wug-explore { grid-template-columns: minmax(0, 1fr); gap: 20px; }
  .wug-skills { grid-template-columns: 1fr 1fr; }
  .wug-skill { padding: 10px; gap: 10px; }
}
`;

export function SkillExplorer({ block }) {
  const [ref, shown] = useReveal();
  const skills = (block.skills || []).filter((s) => s && String(s.name || "").trim());
  const [pick, setPick] = useState(Math.min(Number(block.start) || 0, Math.max(0, skills.length - 1)));
  const sk = skills[pick] || { name: "", hard: [], soft: [] };
  const hard = clean(sk.hard);
  const soft = clean(sk.soft);
  const col = (label, items, colors, delay) => (
    <div className="wug-col wug-anim" style={{ background: grad(colors), boxShadow: "0 10px 30px -12px rgba(0,0,0,.5)", animationDelay: `${delay}ms` }}>
      <div style={{ fontSize: "clamp(20px, 2.4vw, 25px)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.02em", marginBottom: 8 }}>{label}</div>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
        {items.map((it, i) => (
          <li key={i} className="wug-anim" style={{ animationDelay: `${delay + 60 + i * 60}ms`, display: "flex", alignItems: "center", gap: 14, fontSize: "clamp(18px, 2.2vw, 23px)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "-0.01em", lineHeight: 1.15 }}>
            <span style={{ width: 18, height: 5, borderRadius: 3, background: "#fff", flexShrink: 0 }} />{it}
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <figure style={{ margin: "12px 0 36px" }}>
      <style>{CSS + EXPLORE_CSS}</style>
      <div ref={ref} className={`wug wug-cq${shown ? "" : " wug-pre"}`} style={{ background: grad(NAVY), padding: "18px 30px 30px" }}>
        <span className="wug-mark">{sk.name}</span>
        <div className="wug-head">{block.position}</div>
        <div className="wug-explore">
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 800, letterSpacing: ".16em", textTransform: "uppercase", color: "rgba(255,255,255,.55)", margin: "0 0 10px 2px" }}>{block.skillsLabel || "Skills · pick one"}</div>
            <div className="wug-skills" role="tablist" aria-label={`${block.position || ""} skills`}>
              {skills.map((s, i) => (
                <button key={i} type="button" role="tab" aria-selected={i === pick} className={`wug-skill wug-item${i === pick ? " on" : ""}`} style={{ transitionDelay: `${i * 80}ms` }} onClick={() => setPick(i)}>
                  <span className="wug-num">{String(i + 1).padStart(2, "0")}</span>
                  <span className="wug-skill-name">{s.name}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="wug-pane" role="tabpanel" key={`p${pick}`}>
            <div className="wug-split">
              {col("Hard spots", hard, BLUE, 0)}
              <div className="wug-plus wug-anim" style={{ animationDelay: "120ms" }}><span>+</span></div>
              {col("Soft spots", soft, GOLD, 160)}
            </div>
            <div className="wug-anim" style={{ animationDelay: `${260 + (hard.length + soft.length) * 50}ms`, textAlign: "center", marginTop: 20, fontSize: "clamp(18px, 2.4vw, 24px)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.04em" }}>
              <span style={{ color: "rgba(255,255,255,.6)" }}>= </span>
              <span style={{ color: ACCENT }}>{String(sk.result || "").trim() || `${sk.name} Ability`}</span>
            </div>
          </div>
        </div>
      </div>
      <Note>{block.note}</Note>
    </figure>
  );
}
