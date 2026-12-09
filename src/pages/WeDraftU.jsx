// src/pages/WeDraftU.jsx
//
// /u — We-Draft U, the learning space (model: utils/weU.js; managed in
// Admin → We-Draft U). Admin-only for now (AdminRoute in App.js), noindex.
//
//   /u                      home: hero + continue, every track and its units
//   /u/{track}              a track's overview: its intro, then its units
//   /u/{track}/{unit}/…     a unit's intro, then what's inside it
//   /u/…/{lesson}           a lesson: the page, then complete + up next
//   /u/play                 Free Play: the sim, playable (weU/SimFreePlay.jsx)
//                           — "play" is reserved, never a track's slug
//
// Node pages are three columns on a wide screen — the track's outline, the
// page, "On this page" (from its headings, following the reader) — two
// below 1200px, and one on a phone with the outline behind a button.
// The look (Inter type, tokens, icons) is components/weU/ui.jsx.
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { useAuth } from "../context/AuthContext";
import Blocks, { headingAnchor } from "../components/weU/Blocks";
import { T, UFonts, Icon, Ring, Chip, DraftTag } from "../components/weU/ui";
import { U_NAME, U_PATH, buildIndex, loadTree, loadPage, loadProgress, setDone, loadLast, saveLast } from "../utils/weU";
import LoadingSpinner from "../components/LoadingSpinner";
import SimFreePlay from "../components/weU/SimFreePlay";

const PLAY_SLUG = "play";
const PLAY_PATH = `${U_PATH}/${PLAY_SLUG}`;
// The bands (home hero, page headers, Up next): the site blue, deepening to
// the right, with soft text on it.
const BAND = "linear-gradient(120deg, #0062bd 0%, #0055a5 45%, #003a75 100%)";
const SOFT = "rgba(255,255,255,0.78)";
const FAINT = "rgba(255,255,255,0.6)";

const CSS = `
/* (Up against the site navbar: cancels .wd-main's top padding.) */
.wu { margin-top: -25px; font-family: ${T.sans}; background: ${T.bg}; min-height: calc(100vh / var(--pz, 1) - 66px); color: ${T.ink}; -webkit-font-smoothing: antialiased; }
.wu a { text-decoration: none; color: inherit; }
.wu h1, .wu h2, .wu h3 { font-family: ${T.display}; }
.wu-wrap { max-width: 1800px; margin: 0 auto; padding: 0 32px; box-sizing: border-box; }
.wu-grid { display: grid; grid-template-columns: 280px minmax(0, 1fr) 220px; gap: 44px; align-items: start; padding: 36px 0 96px; }
.wu-grid.wu-notoc { grid-template-columns: 280px minmax(0, 1fr); }
/* (Sticky below the site's fixed 66px navbar.) */
.wu-sidecol { position: sticky; top: 90px; max-height: calc(100vh / var(--pz, 1) - 110px); overflow-y: auto; scrollbar-width: thin; }
.wu-side { background: #fff; border: 1px solid ${T.line}; border-radius: 16px; padding: 18px 10px 14px; box-shadow: ${T.shadow}; }
.wu-toc { position: sticky; top: 90px; }
.wu-main { min-width: 0; }
.wu-phero a { color: rgba(255,255,255,0.72); transition: color .15s; }
.wu-phero a:hover { color: #fff; }
.wu-outline-btn { display: none; }
.wu-seg a { transition: background .15s, color .15s, box-shadow .15s; }
.wu-seg a:hover { color: #fff; }
.wu-row { transition: background .15s; }
.wu-row:hover { background: #fafbfc; }
.wu-row:hover .wu-chev { transform: translateX(3px); color: ${T.ink}; }
.wu-chev { transition: transform .15s, color .15s; }
.wu-ol a { transition: background .12s, color .12s; }
.wu-ol a:hover { background: rgba(15,23,42,0.04); color: ${T.ink}; }
.wu-next { transition: transform .2s, box-shadow .2s; }
.wu-next:hover { transform: translateY(-2px); box-shadow: 0 20px 40px -18px rgba(6,11,22,0.6); }
.wu-btn { transition: transform .15s, box-shadow .15s, background .15s; }
.wu-btn:hover { transform: translateY(-1px); }
.wu-toc a { transition: color .15s, border-color .15s; }
.wu-toc a:hover { color: ${T.ink}; }
@media (max-width: 1199px) {
  .wu-grid, .wu-grid.wu-notoc { grid-template-columns: 250px minmax(0, 1fr); gap: 36px; }
  .wu-toc { display: none; }
}
@media (max-width: 899px) {
  .wu { margin-top: -8px; }
  .wu-wrap { padding: 0 16px; }
  .wu-grid, .wu-grid.wu-notoc { grid-template-columns: minmax(0, 1fr); gap: 0; padding-top: 18px; }
  .wu-sidecol { position: static; max-height: none; overflow: visible; }
  .wu-side { display: none; }
  .wu-side.open { display: block; margin-bottom: 20px; }
  .wu-phero-inner { padding: 22px 16px 26px !important; gap: 20px !important; }
  .wu-phero-aside { flex: 1 1 100% !important; }
  .wu-outline-btn { display: flex; }
  .wu-hero-title { font-size: 40px !important; }
  .wu-title { font-size: 34px !important; }
  .wu-brand-name, .wu-progress-label, .wu-row-meta { display: none !important; }
  .wu-logo { height: 22px !important; }
  .wu-hero-logo { height: 40px !important; }
  .wu-hero-inner { padding: 48px 16px 44px !important; }
  .wu-row { padding: 16px !important; gap: 14px !important; }
}
`;

// The We-Draft U wordmark: white letters, gold outline — for dark backgrounds.
const U_LOGO = "/weu/we-draft-u-logo.png";

const pad2 = (n) => String(n).padStart(2, "0");
// A row's number: its place among siblings in the same outline group (so
// Scouting's positions count 1, 2, 3… under "Positions").
const groupNumbers = (nodes) => {
  const seen = {};
  return nodes.map((n) => (seen[n.group || ""] = (seen[n.group || ""] || 0) + 1));
};
const lessonStats = (idx, id, progress) => {
  const lessons = idx.lessonsUnder(id);
  const done = lessons.filter((l) => progress[l.id]).length;
  return { lessons, done, pct: lessons.length ? done / lessons.length : 0 };
};

// ── The bar under the site navbar: the mark, the tracks, overall progress ──
function UBar({ idx, trackId, progress, playing }) {
  const all = idx.tracks.flatMap((t) => idx.lessonsUnder(t.id));
  const done = all.filter((l) => progress[l.id]).length;
  const segLink = (on) => ({
    fontSize: 13.5, fontWeight: 600, padding: "6px 14px", borderRadius: 8, whiteSpace: "nowrap",
    color: on ? T.ink : "rgba(255,255,255,0.72)", background: on ? "#fff" : "transparent",
    boxShadow: on ? "0 1px 2px rgba(15,23,42,0.08), 0 1px 1px rgba(15,23,42,0.04)" : "none",
  });
  return (
    <div style={{ background: "linear-gradient(90deg, #071633, #0a2350)", borderBottom: "1px solid rgba(246,162,29,0.35)" }}>
      <div className="wu-wrap" style={{ display: "flex", alignItems: "center", gap: 24, height: 64 }}>
        <Link to={U_PATH} aria-label={U_NAME} style={{ display: "flex", alignItems: "center", flexShrink: 0 }}>
          <img className="wu-logo" src={U_LOGO} alt={U_NAME} width={164} height={30} style={{ display: "block", height: 30, width: "auto" }} />
        </Link>
        <nav className="wu-seg" style={{ display: "flex", gap: 2, padding: 3, background: "rgba(255,255,255,0.08)", borderRadius: 11 }}>
          {idx.tracks.map((t) => <Link key={t.id} to={idx.href(t.id)} style={segLink(t.id === trackId)}>{t.title}</Link>)}
          <Link to={PLAY_PATH} style={{ ...segLink(playing), display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Icon name="sim" size={13} style={{ color: playing ? T.goldInk : T.gold }} />Free Play
          </Link>
        </nav>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
          <span className="wu-progress-label" style={{ fontSize: 13, color: "rgba(255,255,255,0.65)", fontWeight: 500 }}>
            <strong style={{ color: "#fff", fontWeight: 600 }}>{done}</strong> of {all.length} lessons
          </span>
          <Ring value={all.length ? done / all.length : 0} size={30} stroke={3.5} track="rgba(255,255,255,0.15)" />
        </div>
      </div>
    </div>
  );
}

// ── Home ──
function Home({ idx, progress }) {
  const lastId = loadLast();
  const last = lastId && idx.byId[lastId];
  const allLessons = idx.tracks.flatMap((t) => idx.lessonsUnder(t.id));
  const firstOpen = allLessons.find((l) => !progress[l.id]);
  const resume = last || firstOpen;
  const units = idx.tracks.reduce((s, t) => s + idx.children(t.id).length, 0);
  return (
    <>
      <section style={{
        position: "relative", overflow: "hidden", background: "#0055a5", color: "#fff",
        backgroundImage: [
          "radial-gradient(600px 300px at 85% 10%, rgba(246,162,29,0.22), transparent 70%)",
          "radial-gradient(700px 400px at 10% 110%, rgba(120,190,255,0.22), transparent 70%)",
          "repeating-linear-gradient(90deg, rgba(255,255,255,0.05) 0 1px, transparent 1px 96px)",
          BAND,
        ].join(","),
      }}>
        <div className="wu-wrap wu-hero-inner" style={{ padding: "76px 24px 72px", position: "relative" }}>
          <img className="wu-hero-logo" src={U_LOGO} alt={U_NAME} width={384} height={70} style={{ display: "block", height: 70, width: "auto", maxWidth: "100%", marginBottom: 22, filter: "drop-shadow(0 6px 18px rgba(0,0,0,0.25))" }} />
          <Chip tone="dark"><Icon name="sparkle" size={13} style={{ color: T.gold }} /> Admin preview</Chip>
          <h1 className="wu-hero-title" style={{ fontSize: 60, fontWeight: 800, lineHeight: 1.02, letterSpacing: "-0.025em", margin: "20px 0 18px", maxWidth: 780 }}>
            Learn the game the way{" "}
            <span style={{ background: `linear-gradient(90deg, #ffd27a, ${T.gold})`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>scouts</span>{" "}
            see it.
          </h1>
          <p style={{ fontSize: 18, lineHeight: 1.65, color: SOFT, maxWidth: 600, margin: 0 }}>
            The X's and O's behind every snap, and how evaluators judge the players running them — taught with live sim demonstrations you can watch rep after rep.
          </p>
          <div style={{ display: "flex", gap: 12, marginTop: 32, flexWrap: "wrap" }}>
            {resume && (
              <Link to={idx.href(resume.id)} className="wu-btn" style={{ display: "inline-flex", alignItems: "center", gap: 10, background: T.gold, color: T.navy, borderRadius: 12, padding: "13px 20px", fontWeight: 700, fontSize: 15, boxShadow: "0 10px 30px -10px rgba(246,162,29,0.7)", maxWidth: "100%", boxSizing: "border-box" }}>
                <Icon name="play" size={15} stroke={0} style={{ fill: "currentColor" }} />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{last ? `Continue: ${resume.title}` : "Start learning"}</span>
              </Link>
            )}
            <a href="#tracks" className="wu-btn" onClick={(e) => { e.preventDefault(); document.getElementById("tracks")?.scrollIntoView({ behavior: "smooth" }); }} style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#fff", border: "1px solid rgba(255,255,255,0.3)", background: "rgba(255,255,255,0.08)", borderRadius: 12, padding: "13px 20px", fontWeight: 600, fontSize: 15 }}>
              Browse tracks <Icon name="chevronDown" size={15} />
            </a>
            <Link to={PLAY_PATH} className="wu-btn" style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#fff", border: "1px solid rgba(255,255,255,0.3)", background: "rgba(255,255,255,0.08)", borderRadius: 12, padding: "13px 20px", fontWeight: 600, fontSize: 15 }}>
              <Icon name="sim" size={15} style={{ color: T.gold }} />Free play
            </Link>
          </div>
          <div style={{ display: "flex", gap: 36, marginTop: 48, flexWrap: "wrap" }}>
            {[[idx.tracks.length, "Tracks"], [units, "Units"], [allLessons.length, "Lessons"]].map(([n, l]) => (
              <div key={l}>
                <div style={{ fontFamily: T.display, fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em", fontVariantNumeric: "tabular-nums" }}>{n}</div>
                <div style={{ fontSize: 13, color: FAINT, fontWeight: 500 }}>{l}</div>
              </div>
            ))}
          </div>
        </div>
      </section>
      <div id="tracks" className="wu-wrap" style={{ padding: "64px 24px 96px", scrollMarginTop: 80 }}>
        {idx.tracks.map((t, i) => <TrackSection key={t.id} idx={idx} track={t} n={i + 1} progress={progress} />)}
      </div>
    </>
  );
}

function TrackSection({ idx, track, n, progress }) {
  const { lessons, done, pct } = lessonStats(idx, track.id, progress);
  return (
    <section style={{ marginBottom: 64 }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 20, marginBottom: 20, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 360px" }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: T.goldInk, marginBottom: 8, fontVariantNumeric: "tabular-nums" }}>Track {pad2(n)}</div>
          <Link to={idx.href(track.id)}>
            <h2 style={{ fontSize: 34, fontWeight: 800, letterSpacing: "-0.03em", margin: "0 0 8px" }}>{track.title}{track.status !== "live" && <DraftTag />}</h2>
          </Link>
          <p style={{ margin: 0, color: T.muted, fontSize: 16, lineHeight: 1.6, maxWidth: 640 }}>{track.summary}</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Ring value={pct} size={44} stroke={4} label={`${Math.round(pct * 100)}%`} />
          <div style={{ fontSize: 13, color: T.muted, lineHeight: 1.4 }}>
            <div style={{ color: T.ink, fontWeight: 600 }}>{done} of {lessons.length}</div>
            lessons done
          </div>
        </div>
      </div>
      <RowList idx={idx} nodes={idx.children(track.id)} progress={progress} />
    </section>
  );
}

// Units / lessons as one list in a single card — one row each, full width.
function RowList({ idx, nodes, progress }) {
  const nums = groupNumbers(nodes);
  let lastGroup = "";
  return (
    <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: T.radius, boxShadow: T.shadow, overflow: "hidden" }}>
      {nodes.map((node, i) => {
        const header = node.group && node.group !== lastGroup ? node.group : null;
        lastGroup = node.group || lastGroup;
        return (
          <div key={node.id}>
            {header && (
              <div style={{ padding: "11px 22px", fontSize: 12, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: T.muted, background: "#fafbfc", borderTop: i ? `1px solid ${T.line}` : "none", borderBottom: `1px solid ${T.line}` }}>{header}</div>
            )}
            <Row idx={idx} node={node} n={nums[i]} progress={progress} top={i > 0 && !header} />
          </div>
        );
      })}
    </div>
  );
}

function Row({ idx, node, n, progress, top }) {
  const isLesson = node.kind === "lesson";
  const { lessons, done, pct } = isLesson ? { lessons: [node], done: progress[node.id] ? 1 : 0, pct: progress[node.id] ? 1 : 0 } : lessonStats(idx, node.id, progress);
  const complete = lessons.length > 0 && done === lessons.length;
  const subs = isLesson ? [] : idx.children(node.id).filter((c) => c.kind === "unit");
  return (
    <Link to={idx.href(node.id)} className="wu-row" style={{ display: "flex", gap: 18, alignItems: "center", padding: "18px 22px", borderTop: top ? `1px solid ${T.line}` : "none" }}>
      <span style={{
        width: 44, height: 44, borderRadius: 12, flexShrink: 0, display: "grid", placeItems: "center",
        fontFamily: T.display, fontWeight: 700, fontSize: node.icon ? (String(node.icon).length > 3 ? 11 : 13) : 15, letterSpacing: node.icon ? "0.02em" : "-0.01em", fontVariantNumeric: "tabular-nums",
        background: complete ? T.green : "#f1f4f8", color: complete ? "#fff" : T.ink,
        boxShadow: complete ? "0 6px 16px -8px rgba(22,163,74,0.8)" : `inset 0 0 0 1px ${T.line}`,
      }}>{complete ? <Icon name="check" size={18} stroke={2.5} /> : node.icon || pad2(n)}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontWeight: 600, fontSize: 16, letterSpacing: "-0.01em" }}>{node.title}{node.status !== "live" && <DraftTag />}</span>
        {node.summary && <span style={{ display: "block", color: T.muted, fontSize: 14, lineHeight: 1.5, marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{node.summary}</span>}
        {subs.length > 0 && (
          <span style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 9 }}>
            {subs.map((s) => <Chip key={s.id} style={{ fontSize: 12, padding: "3px 9px" }}>{s.title}</Chip>)}
          </span>
        )}
      </span>
      <span style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 14, color: T.muted, fontSize: 13, fontWeight: 500 }}>
        <span className="wu-row-meta" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          {isLesson ? (
            node.minutes ? <><Icon name="clock" size={14} />{node.minutes} min</> : null
          ) : (
            <>
              {lessons.length > 0 && <Ring value={pct} size={20} stroke={3} />}
              {lessons.length} lesson{lessons.length === 1 ? "" : "s"}
            </>
          )}
        </span>
        <span className="wu-chev" style={{ color: T.faint, display: "inline-flex" }}><Icon name="chevronRight" size={18} /></span>
      </span>
    </Link>
  );
}

// ── The track's outline (left column) ──
function Outline({ idx, track, current, progress, open }) {
  const chain = new Set(idx.chain(current.id).map((n) => n.id));
  const { lessons, done, pct } = lessonStats(idx, track.id, progress);
  const lessonItem = (n) => {
    const on = n.id === current.id;
    const isDone = !!progress[n.id];
    return (
      <li key={n.id} style={{ listStyle: "none" }}>
        <Link to={idx.href(n.id)} style={{
          display: "flex", alignItems: "center", gap: 10, padding: "7px 10px", borderRadius: 8,
          color: on ? T.ink : T.text, fontWeight: on ? 600 : 450, fontSize: 13.5, background: on ? T.goldSoft : "transparent",
        }}>
          <span style={{
            width: 16, height: 16, borderRadius: 999, flexShrink: 0, display: "grid", placeItems: "center", position: "relative", zIndex: 1,
            background: isDone ? T.green : "#fff", color: "#fff",
            border: isDone ? "none" : `1.5px solid ${on ? T.gold : T.lineStrong}`, boxSizing: "border-box",
            boxShadow: on && !isDone ? "0 0 0 3px rgba(246,162,29,0.2)" : "none",
          }}>{isDone && <Icon name="check" size={10} stroke={3.5} />}</span>
          <span style={{ minWidth: 0 }}>{n.title}{n.status !== "live" && <DraftTag />}</span>
        </Link>
      </li>
    );
  };
  const unitItem = (n, depth) => {
    const on = n.id === current.id;
    const kids = idx.children(n.id);
    const expanded = chain.has(n.id) || depth === 0;
    const lessonKids = kids.filter((k) => k.kind === "lesson");
    const unitKids = kids.filter((k) => k.kind !== "lesson");
    return (
      <li key={n.id} style={{ listStyle: "none", marginTop: depth ? 2 : 6 }}>
        <Link to={idx.href(n.id)} style={{
          display: "flex", alignItems: "center", gap: 6, padding: "7px 10px", borderRadius: 8,
          fontSize: depth ? 13.5 : 14, fontWeight: 600, color: on ? T.goldInk : T.ink, background: on ? T.goldSoft : "transparent",
        }}>
          <Icon name={expanded && kids.length ? "chevronDown" : "chevronRight"} size={14} style={{ color: T.faint, marginLeft: -2 }} />
          <span style={{ minWidth: 0 }}>{n.title}{n.status !== "live" && <DraftTag />}</span>
        </Link>
        {expanded && kids.length > 0 && (
          <ul style={{ margin: "2px 0 4px", padding: `0 0 0 ${depth ? 12 : 14}px` }}>
            {lessonKids.length > 0 && (
              <li style={{ listStyle: "none", position: "relative" }}>
                {/* the rail through the lesson dots */}
                <span style={{ position: "absolute", left: 17.25, top: 15, bottom: 15, width: 1.5, background: T.lineStrong }} />
                <ul style={{ margin: 0, padding: 0 }}>{lessonKids.map(lessonItem)}</ul>
              </li>
            )}
            {unitKids.map((k) => unitItem(k, depth + 1))}
          </ul>
        )}
      </li>
    );
  };
  let lastGroup = "";
  return (
    <aside className={`wu-side${open ? " open" : ""}`}>
      <Link to={idx.href(track.id)} style={{ display: "flex", alignItems: "center", gap: 12, padding: "0 10px 16px", marginBottom: 4, borderBottom: `1px solid ${T.line}` }}>
        <Ring value={pct} size={38} stroke={3.5} label={`${Math.round(pct * 100)}`} />
        <span>
          <span style={{ display: "block", fontFamily: T.display, fontWeight: 700, fontSize: 17, letterSpacing: "-0.02em" }}>{track.title}</span>
          <span style={{ display: "block", fontSize: 12.5, color: T.muted, marginTop: 1 }}>{done} of {lessons.length} lessons</span>
        </span>
      </Link>
      <ul className="wu-ol" style={{ margin: 0, padding: 0 }}>
        {idx.children(track.id).map((u) => {
          const header = u.group && u.group !== lastGroup ? u.group : null;
          lastGroup = u.group || lastGroup;
          return [
            header && <li key={`g-${u.id}`} style={{ listStyle: "none", fontSize: 11.5, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: T.faint, padding: "18px 10px 4px" }}>{header}</li>,
            u.kind === "lesson" ? lessonItem(u) : unitItem(u, 0),
          ];
        })}
      </ul>
    </aside>
  );
}

// "On this page", following the reader.
function Toc({ headings }) {
  const [active, setActive] = useState(null);
  useEffect(() => {
    const els = headings.map((h) => document.getElementById(headingAnchor(h.text))).filter(Boolean);
    if (!els.length) return undefined;
    const onScroll = () => {
      let cur = els[0].id;
      for (const el of els) if (el.getBoundingClientRect().top < 160) cur = el.id;
      setActive(cur);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [headings]);
  if (headings.length < 2) return null;
  return (
    <>
      <div style={{ fontSize: 12.5, fontWeight: 600, color: T.ink, marginBottom: 12 }}>On this page</div>
      {headings.map((h) => {
        const id = headingAnchor(h.text);
        const on = id === active;
        return (
          <a key={h.id} href={`#${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }); }} style={{
            display: "block", fontSize: 13, lineHeight: 1.45, padding: "5px 0 5px 14px",
            color: on ? T.ink : T.muted, fontWeight: on ? 600 : 450, borderLeft: `2px solid ${on ? T.gold : T.line}`,
          }}>{h.text}</a>
        );
      })}
    </>
  );
}

// The reading bar along the very top of the window.
function ReadingBar() {
  const [p, setP] = useState(0);
  useEffect(() => {
    const on = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setP(max > 0 ? Math.min(1, window.scrollY / max) : 0);
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => { window.removeEventListener("scroll", on); window.removeEventListener("resize", on); };
  }, []);
  return <div aria-hidden="true" style={{ position: "fixed", top: 0, left: 0, height: 3, width: `${p * 100}%`, background: `linear-gradient(90deg, #ffd27a, ${T.gold})`, zIndex: 10001, transition: "width 0.1s linear" }} />;
}

// ── The dark band across the top of a page (as the home hero, shorter):
// breadcrumbs, the eyebrow, the title, the summary, the chips; `aside` on
// the right (progress). crumbs: [{ label, to }]. ──
const HERO_BG = [
  "radial-gradient(560px 260px at 88% 0%, rgba(246,162,29,0.2), transparent 70%)",
  "radial-gradient(640px 320px at 0% 120%, rgba(120,190,255,0.2), transparent 70%)",
  "repeating-linear-gradient(90deg, rgba(255,255,255,0.05) 0 1px, transparent 1px 96px)",
  BAND,
].join(",");
function PageHero({ crumbs, eyebrow, title, summary, chips, aside }) {
  return (
    <section className="wu-phero" style={{ background: "#0055a5", backgroundImage: HERO_BG, color: "#fff" }}>
      <div className="wu-wrap wu-phero-inner" style={{ display: "flex", alignItems: "flex-end", gap: 40, flexWrap: "wrap", padding: "30px 32px 38px" }}>
        <div style={{ flex: "1 1 560px", minWidth: 0 }}>
          <nav style={{ fontSize: 13, color: SOFT, marginBottom: 18, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
            {crumbs.map((c, i) => (
              <span key={c.to || c.label} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                {i > 0 && <Icon name="chevronRight" size={13} style={{ color: FAINT }} />}
                {c.to ? <Link to={c.to}>{c.label}</Link> : <span style={{ color: "#fff" }}>{c.label}</span>}
              </span>
            ))}
          </nav>
          {eyebrow && <Chip tone="dark" style={{ color: T.gold }}>{eyebrow}</Chip>}
          <h1 className="wu-title" style={{ fontSize: 52, fontWeight: 800, lineHeight: 1.02, letterSpacing: "-0.03em", margin: "14px 0 12px" }}>{title}</h1>
          {summary && <p style={{ fontSize: 18, lineHeight: 1.6, color: SOFT, margin: "0 0 4px", maxWidth: 760 }}>{summary}</p>}
          {chips && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 18 }}>{chips}</div>}
        </div>
        {aside && <div className="wu-phero-aside" style={{ flex: "0 0 auto" }}>{aside}</div>}
      </div>
    </section>
  );
}

// The hero's progress card: a ring, the count, and where to pick up.
function ProgressCard({ value, title, sub, action }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 18, background: "rgba(0,20,50,0.22)", border: "1px solid rgba(255,255,255,0.16)", borderRadius: 16, padding: "16px 20px", minWidth: 260 }}>
      <Ring value={value} size={64} stroke={5} track="rgba(255,255,255,0.2)" label={`${Math.round(value * 100)}%`} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontFamily: T.display, fontWeight: 700, fontSize: 16 }}>{title}</div>
        <div style={{ fontSize: 13, color: SOFT, marginTop: 2 }}>{sub}</div>
        {action}
      </div>
    </div>
  );
}

// ── A node's page ──
function NodePage({ idx, node, progress, onToggleDone }) {
  const [page, setPage] = useState(null);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const chain = idx.chain(node.id);
  const track = chain[0];
  useEffect(() => {
    let live = true;
    setPage(null);
    setOutlineOpen(false);
    saveLast(node.id);
    loadPage(node.id).then((p) => live && setPage(p)).catch(() => live && setPage({ blocks: [], saved: false }));
    window.scrollTo(0, 0);
    return () => { live = false; };
  }, [node.id]);

  const seq = idx.sequence(track.id);
  const at = seq.findIndex((n) => n.id === node.id);
  const prev = at > 0 ? seq[at - 1] : null;
  const next = at >= 0 && at < seq.length - 1 ? seq[at + 1] : null;
  const isLesson = node.kind === "lesson";
  const kids = idx.children(node.id);
  const headings = useMemo(() => (page?.blocks || []).filter((b) => b.type === "heading" && b.text && (Number(b.level) || 2) === 2), [page]);
  const sims = (page?.blocks || []).filter((b) => b.type === "sim").length;
  const parent = chain.length > 1 ? chain[chain.length - 2] : null;
  const siblings = parent ? idx.children(parent.id).filter((c) => c.kind === "lesson") : [];
  const lessonNo = isLesson ? siblings.findIndex((s) => s.id === node.id) + 1 : 0;
  const eyebrow = node.kind === "track" ? "Track" : isLesson ? parent?.title : chain.length > 2 ? chain[chain.length - 2].title : track.title;
  const done = !!progress[node.id];
  const { lessons, done: unitDone, pct } = lessonStats(idx, node.id, progress);
  const parentStats = parent ? lessonStats(idx, parent.id, progress) : null;
  const resume = lessons.find((l) => !progress[l.id]);
  const hasToc = headings.length >= 2;

  const chips = isLesson ? (
    <>
      {siblings.length > 1 && <Chip tone="dark">Lesson {lessonNo} of {siblings.length}</Chip>}
      {node.minutes ? <Chip tone="dark"><Icon name="clock" size={13} />{node.minutes} min</Chip> : null}
      {sims > 0 && <Chip tone="dark"><Icon name="sim" size={13} />{sims} sim demo{sims === 1 ? "" : "s"}</Chip>}
      {node.status !== "live" && <Chip tone="dark" style={{ color: T.gold }}>Draft</Chip>}
    </>
  ) : (
    <>
      <Chip tone="dark"><Icon name="layers" size={13} />{kids.length} {node.kind === "track" ? "units" : kids.some((k) => k.kind === "unit") ? "sections" : "lessons"}</Chip>
      {lessons.length > 0 && <Chip tone="dark"><Icon name="book" size={13} />{lessons.length} lesson{lessons.length === 1 ? "" : "s"}</Chip>}
      {node.status !== "live" && <Chip tone="dark" style={{ color: T.gold }}>Draft</Chip>}
    </>
  );
  const heroBtn = { display: "inline-flex", alignItems: "center", gap: 6, marginTop: 10, fontSize: 13, fontWeight: 600, borderRadius: 9, padding: "7px 12px", cursor: "pointer", fontFamily: T.sans };
  const aside = isLesson ? (
    <ProgressCard value={done ? 1 : parentStats ? parentStats.pct : 0}
      title={done ? "Lesson complete" : parent ? parent.title : track.title}
      sub={parentStats ? `${parentStats.done} of ${parentStats.lessons.length} lessons done` : ""}
      action={(
        <button type="button" className="wu-btn" onClick={() => onToggleDone(node.id, !done)} style={{ ...heroBtn, border: done ? "1px solid rgba(74,222,128,0.4)" : "none", background: done ? "transparent" : T.gold, color: done ? "#86efac" : T.navy }}>
          <Icon name="check" size={14} stroke={2.5} />{done ? "Completed" : "Mark complete"}
        </button>
      )} />
  ) : lessons.length > 0 ? (
    <ProgressCard value={pct} title={`${unitDone} of ${lessons.length} lessons`} sub={unitDone === lessons.length ? "All done" : "done so far"}
      action={resume && (
        <Link to={idx.href(resume.id)} className="wu-btn" style={{ ...heroBtn, background: T.gold, color: T.navy }}>
          <Icon name="play" size={12} stroke={0} style={{ fill: "currentColor" }} />{unitDone ? "Continue" : "Start"}
        </Link>
      )} />
  ) : null;

  return (
    <>
      <ReadingBar />
      <PageHero
        crumbs={[{ label: U_NAME, to: U_PATH }, ...chain.slice(0, -1).map((c) => ({ label: c.title, to: idx.href(c.id) }))]}
        eyebrow={eyebrow} title={node.title} summary={node.summary} chips={chips} aside={aside} />
    <div className="wu-wrap">
      <div className={`wu-grid${hasToc ? "" : " wu-notoc"}`}>
        <div className="wu-sidecol">
          <button type="button" className="wu-outline-btn" onClick={() => setOutlineOpen((o) => !o)} style={{ width: "100%", alignItems: "center", gap: 10, background: "#fff", border: `1px solid ${T.line}`, borderRadius: 12, padding: "11px 14px", fontWeight: 600, fontSize: 14, color: T.ink, marginBottom: 14, cursor: "pointer", fontFamily: T.sans, boxShadow: T.shadow }}>
            <Icon name="menu" size={16} />
            <span style={{ flex: 1, textAlign: "left" }}>{track.title} outline</span>
            <Icon name={outlineOpen ? "chevronDown" : "chevronRight"} size={16} style={{ color: T.faint }} />
          </button>
          <Outline idx={idx} track={track} current={node} progress={progress} open={outlineOpen} />
        </div>

        <main className="wu-main">
          {!page ? (
            <LoadingSpinner size={36} minHeight="200px" />
          ) : page.blocks.length ? (
            <Blocks blocks={page.blocks} />
          ) : (
            <div style={{ border: `1.5px dashed ${T.lineStrong}`, borderRadius: T.radius, padding: "22px 24px", color: T.muted, fontSize: 14.5, margin: "0 0 28px", display: "flex", alignItems: "center", gap: 12 }}>
              <Icon name="book" size={18} /> No content on this page yet — add it in Admin → We-Draft U.
            </div>
          )}

          {!isLesson && kids.length > 0 && (
            <section style={{ marginTop: 40 }}>
              <h2 style={{ fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em", margin: "0 0 16px" }}>In this {node.kind === "track" ? "track" : "unit"}</h2>
              <RowList idx={idx} nodes={kids} progress={progress} />
            </section>
          )}

          {isLesson && (
            <div style={{ marginTop: 48, padding: "20px 22px", background: done ? T.greenSoft : T.surface, border: `1px solid ${done ? "rgba(22,163,74,0.25)" : T.line}`, borderRadius: T.radius, display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", boxShadow: done ? "none" : T.shadow }}>
              <span style={{ width: 40, height: 40, borderRadius: 999, display: "grid", placeItems: "center", background: done ? T.green : T.goldSoft, color: done ? "#fff" : T.goldInk, flexShrink: 0 }}>
                <Icon name={done ? "check" : "book"} size={18} stroke={done ? 3 : 2} />
              </span>
              <div style={{ flex: "1 1 200px" }}>
                <div style={{ fontWeight: 600, fontSize: 15.5 }}>{done ? "Lesson complete" : "Finished this lesson?"}</div>
                <div style={{ fontSize: 13.5, color: T.muted, marginTop: 2 }}>{done ? "Checked off in your outline." : "Mark it complete to track your progress."}</div>
              </div>
              <button type="button" className="wu-btn" onClick={() => onToggleDone(node.id, !done)} style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "10px 16px", borderRadius: 10, border: done ? "1px solid rgba(22,163,74,0.35)" : "none", background: done ? "#fff" : T.ink, color: done ? T.green : "#fff", fontWeight: 600, fontSize: 14, cursor: "pointer", fontFamily: T.sans }}>
                <Icon name="check" size={15} stroke={2.5} />{done ? "Completed" : "Mark complete"}
              </button>
            </div>
          )}

          {next && (
            <Link to={idx.href(next.id)} onClick={isLesson && !done ? () => onToggleDone(node.id, true) : undefined} className="wu-next" style={{
              display: "flex", alignItems: "center", gap: 18, marginTop: 16, padding: "22px 24px", borderRadius: T.radius, color: "#fff",
              background: `radial-gradient(400px 160px at 100% 0%, rgba(246,162,29,0.25), transparent 70%), ${BAND}`,
            }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 12.5, fontWeight: 600, color: SOFT, marginBottom: 4 }}>Up next{next.kind !== "lesson" ? ` · ${next.kind === "unit" ? "Unit" : "Track"}` : ""}</span>
                <span style={{ display: "block", fontFamily: T.display, fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em" }}>{next.title}</span>
              </span>
              <span style={{ width: 44, height: 44, borderRadius: 999, background: T.gold, color: T.navy, display: "grid", placeItems: "center", flexShrink: 0 }}>
                <Icon name="arrowRight" size={20} stroke={2.5} />
              </span>
            </Link>
          )}
          {prev && (
            <Link to={idx.href(prev.id)} style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 16, fontSize: 14, color: T.muted, fontWeight: 500 }}>
              <Icon name="arrowLeft" size={15} /> Previous: <span style={{ color: T.ink, fontWeight: 600 }}>{prev.title}</span>
            </Link>
          )}
        </main>

        {hasToc && <aside className="wu-toc"><Toc headings={headings} /></aside>}
      </div>
    </div>
    </>
  );
}

// ── Free Play: the sim, yours to run ──
function FreePlayPage() {
  useEffect(() => { window.scrollTo(0, 0); }, []);
  return (
    <>
      <PageHero crumbs={[{ label: U_NAME, to: U_PATH }, { label: "Free Play" }]}
        eyebrow={<><Icon name="sim" size={13} />Live sim</>} title="Free Play"
        summary="Call any formation and play against any front and coverage, then snap it and run it yourself. Rep it as many times as you like — the best way to see what the lessons are teaching." />
      <div className="wu-wrap" style={{ paddingTop: 32, paddingBottom: 96 }}>
        <SimFreePlay />
      </div>
    </>
  );
}

export default function WeDraftU() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [tree, setTree] = useState(null);
  const [progress, setProgress] = useState(loadProgress);
  useEffect(() => {
    loadTree().then((t) => setTree(t.nodes)).catch(() => setTree([]));
  }, []);
  // Drafts show to admins (marked); everyone else only gets live pages.
  const idx = useMemo(() => (tree ? buildIndex(tree, { all: isAdmin }) : null), [tree, isAdmin]);
  const slugs = pathname.replace(/^\/u\/?/, "").split("/").filter(Boolean);
  const playing = slugs.length === 1 && slugs[0] === PLAY_SLUG;
  const node = idx && slugs.length && !playing ? idx.bySlugs(slugs) : null;
  useEffect(() => {
    if (idx && slugs.length && !playing && !node) navigate(U_PATH, { replace: true });
  }, [idx, node, slugs.length, playing, navigate]);

  const toggleDone = (id, on) => setProgress(setDone(id, on));
  const trackId = node ? idx.chain(node.id)[0]?.id : null;
  const title = playing ? `Free Play | ${U_NAME} | We-Draft.com` : node ? `${node.title} | ${U_NAME} | We-Draft.com` : `${U_NAME} | We-Draft.com`;

  return (
    <div className="wu">
      <style>{CSS}</style>
      <UFonts />
      <Helmet>
        <title>{title}</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      {!idx ? (
        <LoadingSpinner size={48} minHeight="calc(60vh / var(--pz, 1))" />
      ) : (
        <>
          <UBar idx={idx} trackId={trackId} progress={progress} playing={playing} />
          {playing ? <FreePlayPage /> : node ? <NodePage idx={idx} node={node} progress={progress} onToggleDone={toggleDone} /> : <Home idx={idx} progress={progress} />}
        </>
      )}
    </div>
  );
}
