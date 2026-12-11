// src/pages/CreatorPage.jsx — /creator/:id, a We-Draft.com creator's page
// (user, 2026-12-11), in their own colors. Left: Recent (their newest public
// evaluations, with headshots). Right: their title card + socials, then tabs —
// Evaluations (Spotlights, and a search of everyone they've graded when they
// turn it on), Rankings (their Whiteboard), Mock Drafts, Takes (their posts).
// Opt-in and set up in We-Draft+ → Creator; reached from their name's hover
// card. Data: utils/creatorPage.js.
// The title card also has Follow (signed-in visitors; the count for
// everyone), a stat strip (evaluations · ranked · mock drafts · takes) and
// when they were last active ("Board updated …", "Last evaluation …"). A
// pinned Take (page.pin) sits above the tabs and first in Takes.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { useAuth } from "../context/AuthContext";
import {
  agoText, followerCount, isFollowing, loadBoardRanks, loadCreatorMocks, loadCreatorPage, loadPlayerDetails, loadPlayerIndex, loadPublicEvals,
  loadSchoolLogos, loadTakes, selectedMocks, setFollowing, spotlightIds, tagHref,
} from "../utils/creatorPage";
import { BOARD_POSITIONS } from "../utils/scoutTerminal";
import { fetchNflBranding } from "../utils/draftProfileData";
import { gradeDisplay } from "../components/boardKit";
import { textOn } from "../utils/teamColors";
import UserAvatar from "../components/UserAvatar";
import { SOCIAL_PLATFORMS, toHandle } from "../components/VerifiedNameBadge";
import LoadingSpinner from "../components/LoadingSpinner";
import verifiedBadge from "../assets/verified.png";
import BebasNeue from "../assets/fonts/BebasNeue-Regular.ttf";

const WD = { base: "#0a3a6e", corner: "#f6a21d" };
const BEBAS = "'Bebas Neue', 'Arial Black', Arial, sans-serif";
const BODY = "Arial, sans-serif";
const INK = "#0f1b2d";
const DIM = "#64748b";
const FAINT = "#94a3b8";
const dayOf = (ms) => (ms ? new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");

// The route: their page when it's public — or, for the creator themself,
// while it's still private (with a note that only they can see it).
export default function CreatorPage() {
  const { id } = useParams();
  const { user: me, authReady } = useAuth();
  const [info, setInfo] = useState(undefined); // undefined = loading, null = no page
  useEffect(() => {
    if (!authReady) return undefined;
    let live = true;
    setInfo(undefined);
    loadCreatorPage(id, me?.uid || null).then((x) => live && setInfo(x));
    return () => { live = false; };
  }, [id, me?.uid, authReady]);

  if (info === undefined) return <LoadingSpinner size={36} minHeight="60vh" />;
  if (!info) {
    return (
      <div style={{ maxWidth: 560, margin: "80px auto", padding: "0 20px", textAlign: "center", fontFamily: BODY }}>
        <Helmet><title>Page not found | We-Draft.com</title><meta name="robots" content="noindex" /></Helmet>
        <div style={{ fontFamily: BEBAS, fontSize: 34, color: INK }}>This page isn't available</div>
        <p style={{ color: DIM, fontWeight: 700 }}>It may have been turned off by its creator.</p>
        <Link to="/" style={{ color: "#0055a5", fontWeight: 900 }}>Go to We-Draft.com</Link>
      </div>
    );
  }
  return <CreatorPageView info={info} />;
}

const CSS = `
@font-face{font-family:"Bebas Neue";src:url(${BebasNeue}) format("truetype");font-display:swap;}
.cp-page{margin-top:-25px;background:#f3f6fa;font-family:${BODY};color:${INK}}
.cp-page.cp-embedded{margin-top:0}
.cp-page a{text-decoration:none;color:inherit}
.cp-wrap{max-width:1800px;margin:0 auto;padding:22px 28px 60px;display:grid;grid-template-columns:380px minmax(0,1fr);gap:26px;align-items:start}
.cp-rail{grid-column:1;grid-row:1 / span 2}
.cp-main{grid-column:2;display:grid;gap:18px;min-width:0}
.cp-card{background:#fff;border-radius:16px;border:1px solid #e6ebf2;box-shadow:0 4px 16px rgba(15,27,45,.06)}
.cp-lift{transition:transform .12s, box-shadow .12s}
.cp-lift:hover{transform:translateY(-1px);box-shadow:0 8px 22px rgba(15,27,45,.12)}
.cp-tabs{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none}
.cp-tabs::-webkit-scrollbar{display:none}
.cp-clamp{display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden}
/* Phones: the name shrinks and wraps instead of being cut off. */
@media (max-width:600px){.cp-name{font-size:40px!important;align-items:flex-start!important}.cp-name-text{white-space:normal!important;overflow-wrap:anywhere}.cp-name img{margin-top:4px}}
.cp-narrow .cp-wrap{grid-template-columns:minmax(0,1fr)}
.cp-narrow .cp-rail{grid-column:1;grid-row:2}
.cp-narrow .cp-main{grid-column:1;grid-row:1}
@media (max-width: 900px){
  .cp-wrap{grid-template-columns:minmax(0,1fr);padding:14px 12px 50px}
  .cp-rail{grid-column:1;grid-row:2}
  .cp-main{grid-column:1;grid-row:1}
}
@media (max-width: 767px){ .cp-page{margin-top:-8px} }
.cp-row{transition:background .12s}
.cp-row:hover{background:#f6f9fd !important}
.cp-board{display:grid;grid-auto-flow:column;grid-template-columns:repeat(4,minmax(0,1fr));grid-template-rows:repeat(var(--r4),auto);gap:6px}
.cp-pick{transition:transform .1s, box-shadow .1s}
.cp-pick:hover{transform:translateY(-1px);box-shadow:0 6px 16px rgba(15,27,45,.12)}
.cp-scroll{scrollbar-width:thin}
@keyframes cpInL{from{transform:translateX(60px);opacity:0}to{transform:none;opacity:1}}
@keyframes cpInR{from{transform:translateX(-60px);opacity:0}to{transform:none;opacity:1}}
@keyframes cpPop{from{transform:translateY(-6px);opacity:0}to{transform:none;opacity:1}}
.cp-slide-l{animation:cpInL .32s ease-out}
.cp-slide-r{animation:cpInR .32s ease-out}
.cp-pop{animation:cpPop .2s ease-out}
@media (max-width: 1100px){ .cp-page:not(.cp-embedded) .cp-board{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(var(--r2),auto)} }
@media (max-width: 600px){
  .cp-board{grid-auto-flow:row !important;grid-template-columns:minmax(0,1fr) !important;grid-template-rows:none !important}
  .cp-spot-head{justify-content:center;text-align:center}
  .cp-spot-meta{justify-content:center}
}
`;

function GradeChip({ grade, size = 44 }) {
  const g = gradeDisplay(grade);
  if (!g) return null;
  return (
    <span title={grade} style={{ width: size, height: size, borderRadius: 10, background: g.bg, border: `2px solid ${g.border}`, color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontFamily: BEBAS, fontSize: size * 0.46, flexShrink: 0, letterSpacing: ".02em" }}>{g.short}</span>
  );
}
function Headshot({ src, name, size, t }) {
  return (
    <span style={{ width: size, height: size, borderRadius: "50%", flexShrink: 0, overflow: "hidden", background: `linear-gradient(160deg, ${t.base}, ${t.base}cc)`, boxShadow: `0 0 0 3px #fff, 0 0 0 5px ${t.corner}`, display: "inline-flex", alignItems: "flex-end", justifyContent: "center" }}>
      {src ? <img src={src} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center top" }} />
        : <span style={{ alignSelf: "center", color: "#fff", fontFamily: BEBAS, fontSize: size * 0.42 }}>{String(name || "?").split(" ").map((w) => w[0]).join("").slice(0, 2)}</span>}
    </span>
  );
}
const Tags = ({ strengths = [], weaknesses = [], max = 4, small = false }) => {
  const st = { fontSize: small ? 10.5 : 11.5, fontWeight: 900, borderRadius: 999, padding: small ? "2px 7px" : "3px 9px" };
  return strengths.length || weaknesses.length ? (
    <div style={{ display: "flex", gap: small ? 4 : 6, flexWrap: "wrap" }}>
      {strengths.slice(0, max).map((s) => <span key={`s${s}`} style={{ ...st, color: "#166534", background: "#dcfce7" }}>✓ {s}</span>)}
      {weaknesses.slice(0, Math.max(1, max - 1)).map((s) => <span key={`w${s}`} style={{ ...st, color: "#991b1b", background: "#fee2e2" }}>✕ {s}</span>)}
    </div>
  ) : null;
};

// College logos for the schools on screen (cached across the page).
function useSchoolLogos(names) {
  const key = [...new Set((names || []).filter(Boolean))].sort().join("|");
  const [logos, setLogos] = useState({});
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    loadSchoolLogos(key.split("|")).then((m) => live && setLogos((cur) => ({ ...cur, ...m })));
    return () => { live = false; };
  }, [key]);
  return logos;
}
// Player details (headshots) for the ids on screen.
function useDetails(ids) {
  const key = [...new Set((ids || []).filter(Boolean))].join(",");
  const [details, setDetails] = useState({});
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    Promise.all(key.split(",").map((id) => loadPlayerDetails(id).then((d) => [id, d]))).then((rows) => {
      if (live) setDetails((cur) => ({ ...cur, ...Object.fromEntries(rows.filter(([, d]) => d)) }));
    });
    return () => { live = false; };
  }, [key]);
  return details;
}
const SchoolLogo = ({ src, size = 20, style }) => (src ? <img src={src} alt="" loading="lazy" style={{ width: size, height: size, objectFit: "contain", flexShrink: 0, ...style }} /> : null);
const PosPill = ({ pos, t }) => (pos ? <span style={{ background: t.base, color: "#fff", borderRadius: 6, padding: "2px 7px", fontSize: 11, fontWeight: 900, letterSpacing: ".06em", boxShadow: `inset 0 -2px 0 ${t.corner}` }}>{pos}</span> : null);
const SectionHead = ({ children, t, right }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
    <span style={{ fontFamily: BEBAS, fontSize: 30, letterSpacing: ".03em", lineHeight: 1 }}>{children}</span>
    <span style={{ flex: 1, height: 3, borderRadius: 2, background: t.corner }} />
    {right}
  </div>
);

// The page. info: { uid, page, user: { username, avatar, theme, socials },
// private? }. embedded: inside We-Draft+ → Creator → My Page as the live
// preview (no page title / meta, no pull-up under the navbar, one column).
export function CreatorPageView({ info, embedded = false, tab: tabProp }) {
  const { uid, user, page } = info;
  const t = user.theme || WD;
  const [evals, setEvals] = useState(null);
  const [ranks, setRanks] = useState(undefined);
  const [mocks, setMocks] = useState(null);
  const [takes, setTakes] = useState(null);
  const [branding, setBranding] = useState({});
  const [details, setDetails] = useState({}); // id → player details (headshots)
  const [index, setIndex] = useState(null);
  const needRanks = page.ranks || page.evals;

  // Their public evaluations (only those — loadPublicEvals): Recent, the
  // Spotlights, the search, and "Show evaluation" on Rankings and mock picks.
  useEffect(() => {
    let live = true;
    setEvals(null);
    loadPublicEvals(uid).then((r) => live && setEvals(r));
    return () => { live = false; };
  }, [uid]);
  useEffect(() => {
    if (!needRanks) return undefined;
    let live = true;
    setRanks(undefined);
    loadBoardRanks(uid, page.cls).then((r) => live && setRanks(r));
    return () => { live = false; };
  }, [uid, needRanks, page.cls]);
  useEffect(() => {
    if (!page.mocks) return undefined;
    let live = true;
    setMocks(null);
    loadCreatorMocks(uid).then((r) => live && setMocks(r));
    fetchNflBranding().then((b) => live && setBranding(b || {})).catch(() => {});
    return () => { live = false; };
  }, [uid, page.mocks]);
  useEffect(() => {
    if (!page.takes) return undefined;
    let live = true;
    setTakes(null);
    loadTakes(uid).then((r) => live && setTakes(r));
    return () => { live = false; };
  }, [uid, page.takes, info.takesKey]);
  const pinned = page.takes && page.pin ? (takes || []).find((k) => k.id === page.pin) || null : null;
  // The stat strip: what they've put out (counts of what the page loads).
  const pubMocks = (mocks || []).filter((m) => !m.private).length;
  const stats = [
    page.evals && evals && [evals.length, evals.length === 1 ? "evaluation" : "evaluations"],
    page.ranks && ranks && [ranks.overall.length, "ranked"],
    page.mocks && mocks && pubMocks > 0 && [pubMocks, pubMocks === 1 ? "mock draft" : "mock drafts"],
    page.takes && takes && takes.length > 0 && [takes.length >= 50 ? "50+" : takes.length, takes.length === 1 ? "take" : "takes"],
  ].filter(Boolean);
  const active = [
    page.ranks && ranks?.at && `Board updated ${agoText(ranks.at)}`,
    page.evals && evals?.[0]?.at && `Last evaluation ${agoText(evals[0].at)}`,
  ].filter(Boolean);
  useEffect(() => { if (page.search) loadPlayerIndex().then(setIndex); }, [page.search]);

  const recent = useMemo(() => (evals || []).slice(0, 8), [evals]);
  const spots = useMemo(() => (evals && ranks !== undefined ? spotlightIds(page, evals, ranks) : []), [evals, ranks, page]);
  // Headshots + details for what's on screen.
  const wanted = useMemo(() => [...new Set([...recent.map((e) => e.id), ...spots])].join(","), [recent, spots]);
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    Promise.all(wanted.split(",").map((id) => loadPlayerDetails(id).then((d) => [id, d]))).then((rows) => {
      if (live) setDetails((cur) => ({ ...cur, ...Object.fromEntries(rows.filter(([, d]) => d)) }));
    });
    return () => { live = false; };
  }, [wanted]);

  const logos = useSchoolLogos(Object.values(details).map((d) => d.school));

  const tabs = [
    ...(page.evals || page.search ? [["evals", "Evaluations"]] : []),
    ...(page.ranks ? [["ranks", "Rankings"]] : []),
    ...(page.mocks ? [["mocks", "Mock Drafts"]] : []),
    ...(page.takes ? [["takes", "Takes"]] : []),
  ];
  const [tab, setTabState] = useState(() => (!embedded && new URLSearchParams(window.location.search).get("tab")) || "");
  // The editor drives the preview's tab (tabProp) so it shows what's being edited.
  useEffect(() => { if (tabProp) setTabState(tabProp); }, [tabProp]);
  const cur = tabs.some(([k]) => k === tab) ? tab : tabs[0]?.[0] || "";
  const setTab = (k) => {
    setTabState(k);
    if (!embedded) { const u = new URL(window.location.href); u.searchParams.set("tab", k); window.history.replaceState(window.history.state, "", u); }
  };

  const links = SOCIAL_PLATFORMS.filter((p) => user.socials?.[p.key]);
  const title = `${user.username} — NFL Draft Evaluations, Rankings & Mock Drafts | We-Draft.com`;
  const desc = page.tagline || `${user.username}'s NFL Draft prospect evaluations, Whiteboard rankings, mock drafts and takes on We-Draft.com.`;
  const evalById = useMemo(() => new Map((evals || []).map((e) => [e.id, e])), [evals]);

  return (
    <div className={`cp-page${embedded ? " cp-embedded cp-narrow" : ""}`}>
      <style>{CSS}</style>
      {!embedded && (
        <Helmet>
          <title>{title}</title>
          <meta name="description" content={desc} />
          <meta property="og:title" content={title} />
          <meta property="og:description" content={desc} />
          {/* Their share card (api/creator-og.js, server/creatorOgImage.mjs) — public pages only. */}
          {!info.private && info.profileId && <meta property="og:image" content={`https://we-draft.com/api/creator-og?id=${encodeURIComponent(info.profileId)}`} />}
          {!info.private && info.profileId && <meta property="og:image:width" content="1200" />}
          {!info.private && info.profileId && <meta property="og:image:height" content="630" />}
          {!info.private && info.profileId && <meta name="twitter:card" content="summary_large_image" />}
          {info.private && <meta name="robots" content="noindex" />}
        </Helmet>
      )}
      {info.private && !embedded && (
        <div style={{ background: "#fff7e6", borderBottom: "1px solid #f6d58f", color: "#7a4b00", textAlign: "center", padding: "10px 16px", fontSize: 13.5, fontWeight: 800 }}>
          Only you can see this. Open your page to the public in We-Draft+ → Creator → Settings.
        </div>
      )}

      <div className="cp-wrap">
        {/* ── Left: Recent ── */}
        <aside className="cp-rail">
          {page.evals && (
            <div className="cp-card" style={{ padding: "16px 14px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "0 2px 12px" }}>
                <span style={{ fontFamily: BEBAS, fontSize: 26, letterSpacing: ".03em", lineHeight: 1 }}>Recent</span>
                <span style={{ flex: 1, height: 3, borderRadius: 2, background: t.corner }} />
              </div>
              {evals === null ? <div style={{ color: DIM, fontWeight: 700, fontSize: 13.5, padding: 4 }}>Loading…</div>
                : !recent.length ? <div style={{ color: DIM, fontWeight: 700, fontSize: 13.5, padding: 4 }}>No public evaluations yet.</div>
                : (
                  <div style={{ display: "grid", gap: 8 }}>
                    {recent.map((e) => <RecentRow key={e.id} e={e} d={details[e.id] || {}} t={t} logo={logos[details[e.id]?.school]} />)}
                  </div>
                )}
            </div>
          )}
        </aside>

        {/* ── Right: title card, socials, tabs ── */}
        <main className="cp-main">
          <section style={{ position: "relative", borderRadius: 20, overflow: "hidden", color: "#fff", background: `radial-gradient(120% 170% at 100% 0%, ${t.corner}d0 0%, ${t.corner}00 55%), linear-gradient(120deg, ${t.base} 0%, ${t.base} 100%)`, boxShadow: "0 10px 30px rgba(15,27,45,.18)" }}>
            <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 5, background: t.corner }} />
            <div style={{ padding: "26px 26px 22px", display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
              <UserAvatar avatar={user.avatar} name={user.username} size={92} ring="#fff" ringWidth={4} style={{ boxShadow: "0 8px 24px rgba(0,0,0,.3)" }} />
              <div style={{ flex: 1, minWidth: 220 }}>
                <span style={{ display: "inline-block", background: t.corner, color: textOn(t.corner), borderRadius: 999, padding: "3px 10px", fontSize: 10.5, fontWeight: 900, letterSpacing: ".14em", fontFamily: "'Arial Black', Arial, sans-serif" }}>WE-DRAFT.COM CREATOR</span>
                <h1 className="cp-name" style={{ margin: "8px 0 0", display: "flex", alignItems: "center", gap: 10, fontFamily: BEBAS, fontWeight: 400, fontSize: 52, lineHeight: 1, letterSpacing: ".02em" }}>
                  <span className="cp-name-text" style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user.username}</span>
                  <img src={verifiedBadge} alt="Verified" style={{ width: 28, height: 28, flexShrink: 0 }} />
                </h1>
                {page.tagline && <div style={{ marginTop: 6, fontSize: 15.5, fontWeight: 700, color: "rgba(255,255,255,.9)" }}>{page.tagline}</div>}
                {active.length > 0 && <div style={{ marginTop: 8, fontSize: 12.5, fontWeight: 800, color: "rgba(255,255,255,.72)", letterSpacing: ".02em" }}>{active.join(" · ")}</div>}
              </div>
              <FollowBox info={info} t={t} embedded={embedded} />
            </div>
            {stats.length > 0 && (
              <div className="cp-stats" style={{ display: "flex", gap: 0, flexWrap: "wrap", margin: "0 26px 18px", background: "rgba(0,0,0,.16)", border: "1px solid rgba(255,255,255,.16)", borderRadius: 14, overflow: "hidden" }}>
                {stats.map(([n, l]) => (
                  <div key={l} style={{ flex: "1 1 110px", padding: "10px 14px", borderRight: "1px solid rgba(255,255,255,.12)" }}>
                    <div style={{ fontFamily: BEBAS, fontSize: 30, lineHeight: 1, letterSpacing: ".02em" }}>{n}</div>
                    <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: ".1em", textTransform: "uppercase", opacity: 0.75, marginTop: 2 }}>{l}</div>
                  </div>
                ))}
              </div>
            )}
            {links.length > 0 && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", padding: "0 26px 26px" }}>
                {links.map((p) => (
                  <a key={p.key} href={p.href(user.socials[p.key])} target="_blank" rel="noopener noreferrer"
                    style={{ display: "inline-flex", alignItems: "center", gap: 9, background: "rgba(255,255,255,.13)", border: "1px solid rgba(255,255,255,.24)", color: "#fff", borderRadius: 12, padding: "7px 14px 7px 7px", fontSize: 13, fontWeight: 900 }}>
                    <span style={{ width: 28, height: 28, borderRadius: 8, background: p.bg, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{p.icon}</span>
                    <span style={{ lineHeight: 1.15 }}><span style={{ display: "block", fontSize: 10.5, opacity: 0.75, letterSpacing: ".06em" }}>{p.label.toUpperCase()}</span>@{toHandle(user.socials[p.key])}</span>
                  </a>
                ))}
              </div>
            )}
          </section>

          {pinned && cur !== "takes" && <TakeCard k={pinned} t={t} pinned />}

          {tabs.length > 0 && (
            <div className="cp-tabs" role="tablist">
              {tabs.map(([k, l]) => {
                const on = cur === k;
                return (
                  <button key={k} type="button" role="tab" aria-selected={on} onClick={() => setTab(k)}
                    style={{ flexShrink: 0, border: 0, cursor: "pointer", borderRadius: 12, padding: "10px 18px 8px", fontFamily: BEBAS, fontSize: 22, letterSpacing: ".04em", lineHeight: 1,
                      background: on ? t.base : "#fff", color: on ? "#fff" : INK, boxShadow: on ? `inset 0 -4px 0 ${t.corner}` : "inset 0 0 0 1px #e2e8f0" }}>{l}</button>
                );
              })}
            </div>
          )}

          {cur === "evals" && <EvalsTab page={page} t={t} evals={evals} spots={spots} details={details} logos={logos} index={index} username={user.username} />}
          {cur === "ranks" && <RanksTab page={page} t={t} ranks={ranks} evalById={evalById} />}
          {cur === "mocks" && <MocksTab page={page} t={t} mocks={mocks} branding={branding} evalById={evalById} />}
          {cur === "takes" && <TakesTab t={t} takes={takes} pin={page.takes ? page.pin : ""} />}

          <div style={{ textAlign: "center", fontSize: 13, fontWeight: 700, color: DIM, marginTop: 6 }}>
            Make your own evaluations, board and mock drafts on <Link to="/" style={{ color: "#0055a5", fontWeight: 900 }}>We-Draft.com</Link>
          </div>
        </main>
      </div>
    </div>
  );
}

const Empty = ({ children }) => <div className="cp-card" style={{ padding: "22px 20px", color: DIM, fontWeight: 700 }}>{children}</div>;

// ── Evaluations: the search (when on), then the Spotlights ──
function EvalsTab({ page, t, evals, spots, details, logos, index, username }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState("");
  if (evals === null) return <Empty>Loading…</Empty>;
  const qq = q.trim().toLowerCase();
  const hits = page.search && qq.length >= 2 ? evals.filter((e) => {
    const p = index?.get(e.id);
    return `${e.name} ${p?.school || ""} ${p?.pos || ""}`.toLowerCase().includes(qq);
  }).slice(0, 12) : [];
  const byId = new Map(evals.map((e) => [e.id, e]));
  return (
    <div style={{ display: "grid", gap: 16 }}>
      {page.search && (
        <div className="cp-card" style={{ padding: 16 }}>
          <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(""); }} placeholder={`Search any player ${username} has graded`}
            style={{ width: "100%", boxSizing: "border-box", border: "2px solid #e2e8f0", borderRadius: 12, padding: "12px 14px", fontSize: 16, fontFamily: BODY, fontWeight: 700, outline: "none", color: INK, background: "#fff" }} />
          {qq.length >= 2 && (
            <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
              {!hits.length && <div style={{ color: DIM, fontWeight: 700, fontSize: 13.5, padding: "4px 2px" }}>No grade on anyone matching that.</div>}
              {hits.map((e) => {
                const p = index?.get(e.id) || {};
                return (
                  <div key={e.id} style={{ borderRadius: 12, background: "#f7f9fc" }}>
                    <button type="button" onClick={() => setOpen(open === e.id ? "" : e.id)} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", border: 0, background: "transparent", padding: "10px 12px", cursor: "pointer", textAlign: "left", fontFamily: BODY, color: INK }}>
                      <GradeChip grade={e.grade} size={34} />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ fontWeight: 900, fontSize: 15 }}>{p.name || e.name}</span>
                        <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: DIM }}>{[p.pos, p.school, p.cls].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span style={{ fontSize: 12.5, fontWeight: 900, color: t.base, textTransform: "uppercase" }}>{e.grade}</span>
                      <span style={{ color: FAINT, fontWeight: 900 }}>{open === e.id ? "▴" : "▾"}</span>
                    </button>
                    {open === e.id && (
                      <div style={{ padding: "0 14px 14px 58px", display: "grid", gap: 8 }}>
                        {e.evaluation && <div style={{ fontSize: 14, lineHeight: 1.6, color: "#334155", whiteSpace: "pre-line" }}>{e.evaluation}</div>}
                        <Tags strengths={e.strengths} weaknesses={e.weaknesses} max={6} />
                        {p.slug && <Link to={`/player/${p.slug}`} style={{ color: t.base, fontWeight: 900, fontSize: 13 }}>Full player page →</Link>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      {page.evals && (
        !spots.length ? <Empty>No public evaluations yet.</Empty> : (
          <>
            <SectionHead t={t}>Spotlights</SectionHead>
            {spots.map((id) => <Spotlight key={id} e={byId.get(id)} d={details[id] || {}} t={t} logo={logos[details[id]?.school]} />)}
          </>
        )
      )}
    </div>
  );
}
// Recent (left column): headshot, grade, strengths & weaknesses; the
// evaluation itself behind "Show evaluation".
function RecentRow({ e, d, t, logo }) {
  const [open, setOpen] = useState(false);
  const name = d.name || e.name;
  const nm = <span style={{ fontWeight: 900, fontSize: 14.5, color: INK }}>{name}</span>;
  return (
    <div style={{ padding: "12px 10px", borderRadius: 14, background: "#f7f9fc", display: "grid", gap: 8 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <Headshot src={d.headshot} name={name} size={52} t={t} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.slug ? <Link to={`/player/${d.slug}`}>{nm}</Link> : nm}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 700, color: DIM, marginTop: 2, minWidth: 0 }}>
            <SchoolLogo src={logo} size={15} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{[d.pos, d.school].filter(Boolean).join(" · ")}</span>
          </div>
          <div style={{ fontSize: 11, fontWeight: 700, color: FAINT, marginTop: 1 }}>{dayOf(e.at)}</div>
        </div>
        <GradeChip grade={e.grade} size={34} />
      </div>
      <Tags strengths={e.strengths} weaknesses={e.weaknesses} max={3} small />
      {e.evaluation && (
        <div>
          <button type="button" onClick={() => setOpen((o) => !o)}
            style={{ border: 0, background: "none", padding: 0, color: t.base, fontWeight: 900, fontSize: 12, cursor: "pointer", fontFamily: BODY, letterSpacing: ".03em" }}>
            {open ? "Hide evaluation ▴" : "Show evaluation ▾"}
          </button>
          {open && <div style={{ marginTop: 6, fontSize: 13, lineHeight: 1.55, color: "#334155", whiteSpace: "pre-line", borderLeft: `3px solid ${t.corner}`, paddingLeft: 10 }}>{e.evaluation}</div>}
        </div>
      )}
    </div>
  );
}

// The little arrow under a number (Rankings, the mock board) that opens their
// evaluation of that player — shown only when they have a public one.
function EvalArrow({ t, open, onClick, small = false }) {
  const sz = small ? 16 : 22;
  return (
    <span role="button" tabIndex={0} aria-label={open ? "Hide evaluation" : "Show evaluation"} title={open ? "Hide evaluation" : "Show evaluation"}
      onClick={(ev) => { ev.stopPropagation(); onClick(); }} onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); ev.stopPropagation(); onClick(); } }}
      style={{ marginTop: small ? 2 : 4, width: sz, height: sz, borderRadius: "50%", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", background: open ? t.base : `${t.base}14`, color: open ? "#fff" : t.base, fontSize: small ? 9 : 11, lineHeight: 1, transition: "transform .15s", transform: open ? "rotate(180deg)" : "none" }}>▼</span>
  );
}

// Their evaluation of a player, opened in place ("Show evaluation") — only
// their public evaluations ever reach the page (loadPublicEvals).
function EvalPanel({ e, t }) {
  return (
    <div style={{ display: "grid", gap: 8, background: "#f7f9fc", borderRadius: 12, padding: "12px 14px", borderLeft: `4px solid ${t.corner}` }}>
      {e.grade && (
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <GradeChip grade={e.grade} size={34} />
          <span style={{ fontSize: 12, fontWeight: 900, color: INK, textTransform: "uppercase", letterSpacing: ".05em" }}>{e.grade}</span>
          <span style={{ marginLeft: "auto", fontSize: 11.5, fontWeight: 700, color: FAINT }}>{dayOf(e.at)}</span>
        </div>
      )}
      <Tags strengths={e.strengths} weaknesses={e.weaknesses} max={5} small />
      {e.evaluation && <div style={{ fontSize: 13.5, lineHeight: 1.6, color: "#1e293b", whiteSpace: "pre-line" }}>{e.evaluation}</div>}
    </div>
  );
}
function EvalToggle({ e, t, open, onToggle }) {
  if (!e) return null;
  return (
    <button type="button" onClick={onToggle}
      style={{ border: `1.5px solid ${t.base}`, background: open ? t.base : "#fff", color: open ? "#fff" : t.base, borderRadius: 999, padding: "4px 11px", fontSize: 11.5, fontWeight: 900, letterSpacing: ".04em", cursor: "pointer", fontFamily: BODY, whiteSpace: "nowrap", flexShrink: 0 }}>
      {open ? "Hide evaluation ▴" : "Show evaluation ▾"}
    </button>
  );
}

// A Spotlight: a player card — the header band in their colors holds the
// circle headshot (school logo badge), the name and facts, and the grade;
// below, the traits and the evaluation.
function Spotlight({ e, d, t, logo }) {
  const [more, setMore] = useState(false);
  // "Read more" only when the 5-line clamp actually cuts text off,
  // measured (and re-measured when the card's width changes).
  const textRef = useRef(null);
  const [clipped, setClipped] = useState(false);
  const text = e?.evaluation || "";
  useEffect(() => {
    const el = textRef.current;
    if (!el || more) return undefined;
    const check = () => setClipped(el.scrollHeight > el.clientHeight + 2);
    check();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(check) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [text, more]);
  if (!e) return null;
  const name = d.name || e.name;
  const long = more || clipped;
  const g = gradeDisplay(e.grade);
  const nm = <span style={{ fontFamily: BEBAS, fontSize: 42, lineHeight: 0.95, letterSpacing: ".02em", color: "#fff" }}>{name}</span>;
  return (
    <article className="cp-card" style={{ overflow: "hidden" }}>
      <div className="cp-spot-head" style={{ position: "relative", display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap", padding: "20px 22px", color: "#fff", background: `radial-gradient(120% 200% at 100% 0%, ${t.corner}b0 0%, ${t.corner}00 55%), ${t.base}` }}>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 4, background: t.corner }} />
        <span style={{ position: "relative", flexShrink: 0 }}>
          <Headshot src={d.headshot} name={name} size={112} t={t} />
          {logo && (
            <span style={{ position: "absolute", right: -6, bottom: -2, width: 44, height: 44, borderRadius: "50%", background: "#fff", boxShadow: "0 3px 10px rgba(0,0,0,.3)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
              <SchoolLogo src={logo} size={32} />
            </span>
          )}
        </span>
        <div style={{ flex: "1 1 240px", minWidth: 0 }}>
          {d.slug ? <Link to={`/player/${d.slug}`}>{nm}</Link> : nm}
          <div className="cp-spot-meta" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 8, fontSize: 13.5, fontWeight: 800, color: "rgba(255,255,255,.9)" }}>
            {d.pos && <span style={{ background: "#fff", color: t.base, borderRadius: 6, padding: "2px 8px", fontSize: 11.5, fontWeight: 900, letterSpacing: ".06em" }}>{d.pos}</span>}
            {d.school && <span>{d.school}</span>}
            {d.cls && <span style={{ opacity: 0.8 }}>· {d.cls} class</span>}
          </div>
        </div>
        {g && (
          <div style={{ display: "flex", alignItems: "center", gap: 12, background: "rgba(255,255,255,.12)", border: "1px solid rgba(255,255,255,.22)", borderRadius: 14, padding: "10px 14px", flexShrink: 0 }}>
            <GradeChip grade={e.grade} size={54} />
            <span style={{ lineHeight: 1.1 }}>
              <span style={{ display: "block", fontSize: 10.5, fontWeight: 900, letterSpacing: ".12em", opacity: 0.75 }}>MY GRADE</span>
              <span style={{ display: "block", fontSize: 14, fontWeight: 900, textTransform: "uppercase", maxWidth: 130 }}>{e.grade}</span>
            </span>
          </div>
        )}
      </div>
      <div style={{ padding: "16px 22px 18px", display: "grid", gap: 12 }}>
        <Tags strengths={e.strengths} weaknesses={e.weaknesses} max={5} />
        {e.evaluation && (
          <div style={{ borderLeft: `4px solid ${t.corner}`, paddingLeft: 14 }}>
            <div ref={textRef} className={more ? "" : "cp-clamp"} style={{ WebkitLineClamp: more ? "unset" : 5, fontSize: 15, lineHeight: 1.65, color: "#1e293b", whiteSpace: "pre-line" }}>{e.evaluation}</div>
            {long && <button type="button" onClick={() => setMore((m) => !m)} style={{ border: 0, background: "none", padding: "6px 0 0", color: t.base, fontWeight: 900, fontSize: 13, cursor: "pointer", fontFamily: BODY }}>{more ? "Show less" : "Read more"}</button>}
          </div>
        )}
        <div style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 12, fontWeight: 700, color: FAINT, borderTop: "1px solid #eef2f7", paddingTop: 10 }}>
          <span>Evaluated {dayOf(e.at)}</span>
          {d.slug && <Link to={`/player/${d.slug}`} style={{ marginLeft: "auto", color: t.base, fontWeight: 900, fontSize: 13 }}>Full player page →</Link>}
        </div>
      </div>
    </article>
  );
}

// ── Rankings: their Whiteboard, overall or by position ──
const PAGE_SIZE = 10; // Rankings: 10 at a time, then "Show 10 more".

function RanksTab({ page, t, ranks, evalById }) {
  const [pos, setPosState] = useState("ALL");
  const [count, setCount] = useState(PAGE_SIZE);
  const [openId, setOpenId] = useState("");
  const setPos = (k) => { setPosState(k); setCount(PAGE_SIZE); setOpenId(""); };
  const ids = !ranks ? [] : pos === "ALL" ? ranks.overall : ranks.byPos[pos] || [];
  const all = page.depth ? ids.slice(0, pos === "ALL" ? Math.max(page.depth * 5, 25) : page.depth) : ids;
  const shown = all.slice(0, count);
  const details = useDetails(shown);
  const logos = useSchoolLogos(shown.map((id) => ranks?.names.get(id)?.school));
  if (ranks === undefined) return <Empty>Loading…</Empty>;
  if (!ranks) return <Empty>No rankings yet.</Empty>;
  const posList = BOARD_POSITIONS.filter((p) => ranks.byPos[p]?.length);
  let lastRound = "";
  return (
    <div className="cp-card" style={{ overflow: "hidden" }}>
      <div style={{ padding: "18px 20px 14px", background: `linear-gradient(180deg, ${t.base}0f, #fff)`, borderBottom: "1px solid #eef2f7" }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
          <span style={{ fontFamily: BEBAS, fontSize: 36, letterSpacing: ".03em", lineHeight: 1 }}>{page.cls} Big Board</span>
          <span style={{ fontSize: 13, fontWeight: 800, color: DIM }}>{pos === "ALL" ? "Overall" : `${pos} rankings`} · {page.depth ? `top ${page.depth} at each position` : "every ranked player"}</span>
          {ranks.at > 0 && <span style={{ marginLeft: "auto", fontSize: 12, fontWeight: 900, color: t.base, background: `${t.base}12`, borderRadius: 999, padding: "4px 10px" }}>Updated {agoText(ranks.at)}</span>}
        </div>
        <div className="cp-tabs">
          {[["ALL", "Overall"], ...posList.map((p) => [p, p])].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setPos(k)}
              style={{ flexShrink: 0, border: `2px solid ${pos === k ? t.base : "#d5deea"}`, background: pos === k ? t.base : "#fff", color: pos === k ? "#fff" : INK, borderRadius: 999, padding: "6px 14px", fontSize: 12.5, fontWeight: 900, letterSpacing: ".06em", cursor: "pointer", fontFamily: BODY, boxShadow: pos === k ? `inset 0 -3px 0 ${t.corner}` : "none" }}>{l}</button>
          ))}
        </div>
      </div>
      <div>
        {shown.map((id, i) => {
          const p = ranks.names.get(id) || {};
          const d = details[id] || {};
          const pub = evalById.get(id);
          const ev = page.rankGrades ? pub : null;
          const rd = pos === "ALL" ? ranks.roundOf?.get(id) || "" : "";
          const divider = rd && rd !== lastRound;
          if (rd) lastRound = rd;
          const top = i < 3;
          const nm = <span style={{ fontFamily: BEBAS, fontSize: 27, lineHeight: 1, letterSpacing: ".02em", color: INK }}>{p.name}</span>;
          return (
            <div key={id}>
              {divider && (
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 20px 6px", background: "#f7f9fc", borderTop: i ? "1px solid #eef2f7" : "none" }}>
                  <span style={{ fontFamily: BEBAS, fontSize: 19, letterSpacing: ".08em", color: t.base }}>{rd === "UDFA" ? "Undrafted" : rd.replace("ROUND", "Round")}</span>
                  <span style={{ flex: 1, height: 2, background: `${t.corner}88`, borderRadius: 1 }} />
                </div>
              )}
              <div className="cp-row" style={{ padding: "12px 20px", borderTop: divider || !i ? "none" : "1px solid #eef2f7", background: "#fff", boxShadow: top ? `inset 4px 0 0 ${t.corner}` : "none" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <span style={{ width: 46, flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center" }}>
                  <span style={{ fontFamily: BEBAS, fontSize: top ? 46 : 38, lineHeight: 1, color: top ? t.base : "#9fb0c6" }}>{i + 1}</span>
                  {pub && <EvalArrow t={t} open={openId === id} onClick={() => setOpenId(openId === id ? "" : id)} />}
                </span>
                <Headshot src={d.headshot} name={p.name} size={58} t={t} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  {p.slug || d.slug ? <Link to={`/player/${p.slug || d.slug}`}>{nm}</Link> : nm}
                  <span style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap", marginTop: 5, fontSize: 12.5, fontWeight: 800, color: DIM }}>
                    <PosPill pos={p.pos || d.pos} t={t} />
                    {p.school && <span>{p.school}</span>}
                  </span>
                </span>
                {logos[p.school] && <SchoolLogo src={logos[p.school]} size={42} />}
                {ev && gradeDisplay(ev.grade) && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, marginLeft: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 900, color: DIM, textTransform: "uppercase", textAlign: "right", maxWidth: 96, lineHeight: 1.15 }}>{ev.grade}</span>
                    <GradeChip grade={ev.grade} size={38} />
                  </span>
                )}
              </div>
              {openId === id && pub && <div className="cp-pop" style={{ marginTop: 10, marginLeft: 60 }}><EvalPanel e={pub} t={t} /></div>}
              </div>
            </div>
          );
        })}
      </div>
      {all.length > shown.length && (
        <div style={{ padding: "12px 20px 16px", borderTop: "1px solid #eef2f7" }}>
          <button type="button" onClick={() => setCount((c) => c + PAGE_SIZE)}
            style={{ display: "block", width: "100%", border: `2px solid ${t.base}`, background: "#fff", color: t.base, borderRadius: 12, padding: "10px 14px", fontSize: 13.5, fontWeight: 900, letterSpacing: ".05em", textTransform: "uppercase", cursor: "pointer", fontFamily: BODY }}>
            Show {Math.min(PAGE_SIZE, all.length - shown.length)} more · {shown.length} of {all.length}
          </button>
        </div>
      )}
    </div>
  );
}

// ── Mock drafts: the ones they picked (else their newest) ──
// A whole draft → the board, 4 columns of 8 filled down each column (rounds
// scroll); a Draft Sim of a few teams → each team's haul.
function MocksTab({ page, t, mocks, branding, evalById }) {
  const sel = useMemo(() => selectedMocks(page, mocks), [page, mocks]);
  const [k, setK] = useState("");
  if (mocks === null) return <Empty>Loading…</Empty>;
  if (!sel.length) return <Empty>No public mock drafts yet.</Empty>;
  const m = sel.find((x) => x.key === k) || sel[0];
  return (
    <div style={{ display: "grid", gap: 14 }}>
      {sel.length > 1 && (
        <div className="cp-tabs" style={{ gap: 8 }}>
          {sel.map((x) => {
            const on = x.key === m.key;
            return (
              <button key={x.key} type="button" onClick={() => setK(x.key)}
                style={{ flexShrink: 0, textAlign: "left", border: `2px solid ${on ? t.base : "#dbe3ee"}`, background: on ? t.base : "#fff", color: on ? "#fff" : INK, borderRadius: 12, padding: "8px 14px", cursor: "pointer", fontFamily: BODY, maxWidth: 300 }}>
                <span style={{ display: "block", fontSize: 10.5, fontWeight: 900, letterSpacing: ".1em", opacity: 0.75 }}>{kindLabel(x).toUpperCase()} · {x.year}</span>
                <span style={{ display: "block", fontSize: 13.5, fontWeight: 900, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{mockTitle(x, branding)}</span>
              </button>
            );
          })}
        </div>
      )}
      <MockView key={m.key} m={m} t={t} branding={branding} evalById={evalById} />
    </div>
  );
}
const teamName = (b, abbr) => (b?.Team ? `${b.City || ""} ${b.Team}`.trim() : abbr);
export const kindLabel = (m) => (m.kind === "sim" ? "Draft Sim" : m.official ? "Weekly Mock" : "Mock draft");
export function mockTitle(m, branding = {}) {
  if (m.kind === "written") return m.name;
  if (m.full) return `${m.year} Mock Draft · all 32 teams`;
  return m.teams.map((x) => teamName(branding[x.team], x.team)).join(" · ");
}
function MockView({ m, t, branding, evalById }) {
  const [intro, setIntro] = useState(false);
  return (
    <div className="cp-card" style={{ overflow: "hidden" }}>
      <div style={{ position: "relative", padding: "18px 22px 16px", color: "#fff", background: `radial-gradient(120% 260% at 100% 0%, ${t.corner}c0 0%, ${t.corner}00 55%), ${t.base}` }}>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 4, background: t.corner }} />
        <span style={{ display: "inline-block", background: t.corner, color: textOn(t.corner), borderRadius: 999, padding: "3px 10px", fontSize: 10.5, fontWeight: 900, letterSpacing: ".12em" }}>{(m.official ? "We-Draft.com Weekly Mock" : kindLabel(m)).toUpperCase()}</span>
        <div style={{ fontFamily: BEBAS, fontSize: 36, lineHeight: 1, letterSpacing: ".02em", marginTop: 8 }}>{mockTitle(m, branding)}</div>
        <div style={{ fontSize: 13, fontWeight: 800, opacity: 0.88, marginTop: 4 }}>
          {m.year} NFL Draft · {m.rounds} round{m.rounds === 1 ? "" : "s"} · {dayOf(m.at)}
          {m.kind === "written" && <> · <Link to={`/mocks/${m.id}/view`} style={{ color: "#fff", textDecoration: "underline" }}>Open full mock</Link></>}
        </div>
        {m.intro && (
          <div style={{ marginTop: 10 }}>
            {intro && <div style={{ fontSize: 14, lineHeight: 1.6, whiteSpace: "pre-line", marginBottom: 8, maxWidth: 900 }}>{m.intro}</div>}
            <button type="button" onClick={() => setIntro((x) => !x)} style={{ border: 0, background: "rgba(255,255,255,.16)", color: "#fff", borderRadius: 8, padding: "5px 10px", fontSize: 12, fontWeight: 900, cursor: "pointer", fontFamily: BODY }}>{intro ? "Hide intro" : "Read the intro"}</button>
          </div>
        )}
      </div>
      {m.full ? <MockBoard m={m} t={t} branding={branding} evalById={evalById} /> : <MockHauls m={m} t={t} branding={branding} evalById={evalById} />}
    </div>
  );
}
// One round at a time: ‹ › (or a round's chip) slides to the next.
function MockBoard({ m, t, branding, evalById }) {
  const rounds = useMemo(() => {
    const by = new Map();
    m.picks.forEach((p) => { if (!by.has(p.round)) by.set(p.round, []); by.get(p.round).push(p); });
    return [...by.entries()].sort((a, b) => a[0] - b[0]);
  }, [m]);
  const logos = useSchoolLogos(m.picks.map((p) => p.school));
  const [at, setAt] = useState(0);
  const [dir, setDir] = useState(1);
  const [open, setOpen] = useState(null); // the pick (overall) opened
  const [evalOpen, setEvalOpen] = useState(false); // …with their evaluation open
  const go = (i) => { if (i < 0 || i >= rounds.length || i === at) return; setDir(i > at ? 1 : -1); setAt(i); setOpen(null); setEvalOpen(false); };
  const [r, picks] = rounds[Math.min(at, rounds.length - 1)] || [1, []];
  const sel = picks.find((p) => p.overall === open);
  const arrow = (i, label) => (
    <button type="button" aria-label={label} onClick={() => go(i)} disabled={i < 0 || i >= rounds.length}
      style={{ width: 38, height: 38, borderRadius: "50%", border: 0, background: i < 0 || i >= rounds.length ? "#eef2f7" : t.base, color: i < 0 || i >= rounds.length ? "#b6c2d2" : "#fff", fontSize: 22, fontWeight: 900, cursor: i < 0 || i >= rounds.length ? "default" : "pointer", lineHeight: 1, flexShrink: 0 }}>{label === "Previous round" ? "‹" : "›"}</button>
  );
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", borderBottom: "1px solid #eef2f7" }}>
        {arrow(at - 1, "Previous round")}
        <div style={{ flex: 1, minWidth: 0, textAlign: "center" }}>
          <div style={{ fontFamily: BEBAS, fontSize: 30, letterSpacing: ".05em", color: t.base, lineHeight: 1 }}>Round {r}</div>
          <div style={{ fontSize: 12, fontWeight: 800, color: FAINT, marginTop: 2 }}>Picks {picks[0]?.overall}–{picks[picks.length - 1]?.overall} · tap a pick for more</div>
        </div>
        {arrow(at + 1, "Next round")}
      </div>
      {rounds.length > 1 && (
        <div className="cp-tabs" style={{ justifyContent: "center", padding: "10px 16px 0" }}>
          {rounds.map(([n], i) => (
            <button key={n} type="button" onClick={() => go(i)}
              style={{ flexShrink: 0, border: `2px solid ${i === at ? t.base : "#d5deea"}`, background: i === at ? t.base : "#fff", color: i === at ? "#fff" : INK, borderRadius: 999, padding: "4px 12px", fontSize: 12, fontWeight: 900, letterSpacing: ".05em", cursor: "pointer", fontFamily: BODY }}>R{n}</button>
          ))}
        </div>
      )}
      <div style={{ overflow: "hidden" }}>
        <section key={r} className={dir > 0 ? "cp-slide-l" : "cp-slide-r"} style={{ padding: "14px 16px 16px" }}>
          <div className="cp-board" style={{ "--r4": Math.ceil(picks.length / 4), "--r2": Math.ceil(picks.length / 2) }}>
            {picks.map((p) => (
              <PickCell key={p.overall} p={p} b={branding[p.team] || {}} logo={logos[p.school]} hasEval={evalById.has(p.id)} t={t}
                on={open === p.overall} onClick={() => { setOpen(open === p.overall ? null : p.overall); setEvalOpen(false); }}
                evalOpen={open === p.overall && evalOpen} onEval={() => { const shut = open === p.overall && evalOpen; setOpen(shut ? null : p.overall); setEvalOpen(!shut); }} />
            ))}
          </div>
          {sel && <PickNote key={sel.overall} p={sel} b={branding[sel.team] || {}} logo={logos[sel.school]} t={t} e={evalById.get(sel.id)} ev={evalOpen} setEv={setEvalOpen} />}
        </section>
      </div>
    </div>
  );
}
function PickCell({ p, b, logo, hasEval, t, on, onClick, evalOpen, onEval }) {
  const c1 = b.Color1 || "#334155";
  return (
    <button type="button" className="cp-pick" onClick={onClick}
      style={{ display: "flex", alignItems: "center", gap: 9, width: "100%", minWidth: 0, textAlign: "left", cursor: "pointer", fontFamily: BODY, color: INK, background: on ? "#eef4ff" : "#fff", borderStyle: "solid", borderWidth: "1px 1px 1px 5px", borderColor: `${on ? c1 : "#e3e9f1"} ${on ? c1 : "#e3e9f1"} ${on ? c1 : "#e3e9f1"} ${c1}`, borderRadius: 10, padding: "7px 9px" }}>
      <span style={{ width: 26, flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center" }}>
        <span style={{ fontFamily: BEBAS, fontSize: 21, color: "#7d8ea6", lineHeight: 1 }}>{p.overall}</span>
        {hasEval && <EvalArrow t={t} small open={evalOpen} onClick={onEval} />}
      </span>
      {b.Logo1 ? <img src={b.Logo1} alt={p.team} style={{ width: 30, height: 30, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 30, fontSize: 11, fontWeight: 900 }}>{p.team}</span>}
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontWeight: 900, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
        <span style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 2 }}>
          {logo ? <SchoolLogo src={logo} size={17} /> : <span style={{ fontSize: 10.5, fontWeight: 800, color: FAINT }}>{p.school}</span>}
          <span style={{ fontSize: 11.5, fontWeight: 900, color: DIM, letterSpacing: ".04em" }}>{p.pos}</span>
        </span>
      </span>
      {p.via && <span title={`via ${p.via}`} style={{ fontSize: 9.5, fontWeight: 900, color: FAINT, flexShrink: 0, letterSpacing: ".05em" }}>TRADE</span>}
    </button>
  );
}
function PickNote({ p, b, logo, t, e, ev, setEv }) {
  const c1 = b.Color1 || t.base;
  return (
    <div className="cp-pop" style={{ marginTop: 12, borderRadius: 12, border: `2px solid ${c1}`, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", background: c1, color: textOn(c1) }}>
        {(b.LogoDark || b.Logo1) && <img src={b.LogoDark || b.Logo1} alt="" style={{ width: 38, height: 38, objectFit: "contain" }} />}
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 11.5, fontWeight: 900, letterSpacing: ".08em", opacity: 0.85 }}>PICK {p.overall} · {teamName(b, p.team).toUpperCase()}{p.via ? ` · VIA ${p.via}` : ""}</span>
          <span style={{ fontFamily: BEBAS, fontSize: 28, lineHeight: 1 }}>{p.name}</span>
        </span>
        {logo && <span style={{ width: 40, height: 40, borderRadius: "50%", background: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><SchoolLogo src={logo} size={30} /></span>}
      </div>
      <div style={{ padding: "12px 14px", display: "grid", gap: 10, background: "#fff" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: DIM }}>{[p.pos, p.school].filter(Boolean).join(" · ")}</span>
          <span style={{ flex: 1 }} />
          <EvalToggle e={e} t={t} open={ev} onToggle={() => setEv((x) => !x)} />
          {p.slug && <Link to={`/player/${p.slug}`} style={{ color: t.base, fontWeight: 900, fontSize: 13 }}>Player page →</Link>}
        </div>
        {ev && e && <EvalPanel e={e} t={t} />}
        {p.note && <div style={{ fontSize: 14, lineHeight: 1.6, color: "#1e293b", whiteSpace: "pre-line" }}>{p.note}</div>}
      </div>
    </div>
  );
}
function MockHauls({ m, t, branding, evalById }) {
  const details = useDetails(m.picks.map((p) => p.id));
  const logos = useSchoolLogos(m.picks.map((p) => p.school));
  const [open, setOpen] = useState(null);
  const many = m.picks.length > 12;
  return (
    <div className="cp-scroll" style={{ maxHeight: many ? 880 : "none", overflowY: many ? "auto" : "visible" }}>
      {m.teams.map((tm) => {
        const b = branding[tm.team] || {};
        const c1 = b.Color1 || t.base;
        const picks = m.picks.filter((p) => p.team === tm.team);
        return (
          <section key={tm.team}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 20px", background: c1, color: textOn(c1), position: "sticky", top: 0, zIndex: 2 }}>
              {(b.LogoDark || b.Logo1) && <img src={b.LogoDark || b.Logo1} alt="" style={{ width: 44, height: 44, objectFit: "contain" }} />}
              <span style={{ flex: 1, fontFamily: BEBAS, fontSize: 28, lineHeight: 1, letterSpacing: ".03em" }}>{teamName(b, tm.team)}</span>
              {tm.grade && <span style={{ textAlign: "center" }}><span style={{ display: "block", fontSize: 10, fontWeight: 900, letterSpacing: ".1em", opacity: 0.8 }}>DRAFT GRADE</span><span style={{ fontFamily: BEBAS, fontSize: 34, lineHeight: 1 }}>{tm.grade}</span></span>}
            </div>
            {picks.map((p, i) => {
              const d = details[p.id] || {};
              const e = evalById.get(p.id);
              const k = `${p.overall}-${i}`;
              const nm = <span style={{ fontFamily: BEBAS, fontSize: 25, lineHeight: 1, letterSpacing: ".02em", color: INK }}>{p.name}</span>;
              return (
                <div key={k} className="cp-row" style={{ padding: "11px 20px", borderTop: i ? "1px solid #eef2f7" : "none", background: "#fff", display: "grid", gap: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    <span style={{ width: 62, flexShrink: 0, textAlign: "center" }}>
                      <span style={{ display: "block", fontSize: 10.5, fontWeight: 900, color: FAINT, letterSpacing: ".08em" }}>RD {p.round}</span>
                      <span style={{ fontFamily: BEBAS, fontSize: 30, lineHeight: 1, color: c1 }}>#{p.overall}</span>
                    </span>
                    <Headshot src={d.headshot} name={p.name} size={54} t={t} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      {p.slug ? <Link to={`/player/${p.slug}`}>{nm}</Link> : nm}
                      <span style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap", marginTop: 5 }}>
                        <SchoolLogo src={logos[p.school]} size={20} />
                        <PosPill pos={p.pos} t={t} />
                        {p.via && <span style={{ fontSize: 12, fontWeight: 800, color: FAINT }}>via {p.via}</span>}
                      </span>
                    </span>
                    <EvalToggle e={e} t={t} open={open === k} onToggle={() => setOpen(open === k ? null : k)} />
                    {p.grade && <span style={{ fontFamily: BEBAS, fontSize: 24, minWidth: 44, textAlign: "center", borderRadius: 10, padding: "4px 8px", background: "#eef2f7", color: INK }}>{p.grade}</span>}
                  </div>
                  {open === k && e && <EvalPanel e={e} t={t} />}
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

// ── Takes: their posts, with tagged players and teams ──
export function TakeTags({ tags, t, onRemove }) {
  if (!tags?.length) return null;
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {tags.map((g) => {
        const href = tagHref(g);
        const body = (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 900, borderRadius: 999, padding: "4px 10px", background: g.kind === "team" ? "#eef2f7" : `${t.base}14`, color: g.kind === "team" ? INK : t.base, border: `1px solid ${g.kind === "team" ? "#dbe3ee" : `${t.base}33`}` }}>
            {g.kind === "team" ? "🏈" : "@"} {g.name}
            {onRemove && <button type="button" aria-label={`Remove ${g.name}`} onClick={(e) => { e.preventDefault(); onRemove(g); }} style={{ border: 0, background: "none", padding: 0, marginLeft: 2, cursor: "pointer", color: "inherit", fontWeight: 900 }}>✕</button>}
          </span>
        );
        return href && !onRemove ? <Link key={`${g.kind}${g.id}`} to={href}>{body}</Link> : <span key={`${g.kind}${g.id}`}>{body}</span>;
      })}
    </div>
  );
}
// One Take; pinned: the Pinned label and a heavier frame.
function TakeCard({ k, t, pinned = false }) {
  return (
    <article className="cp-card" style={{ padding: "16px 18px", borderLeft: `5px solid ${t.corner}`, display: "grid", gap: 10, ...(pinned ? { boxShadow: `0 0 0 2px ${t.base}22, 0 6px 18px rgba(15,27,45,.08)` } : {}) }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 800, color: FAINT }}>
        {pinned && <span style={{ background: t.base, color: "#fff", borderRadius: 999, padding: "2px 9px", fontSize: 10.5, fontWeight: 900, letterSpacing: ".1em", boxShadow: `inset 0 -2px 0 ${t.corner}` }}>📌 PINNED TAKE</span>}
        <span>{dayOf(k.at)}{k.edited ? " · edited" : ""}</span>
      </div>
      <div style={{ fontSize: 15.5, lineHeight: 1.65, color: "#1e293b", whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{k.text}</div>
      <TakeTags tags={k.tags} t={t} />
    </article>
  );
}
function TakesTab({ t, takes, pin }) {
  if (takes === null) return <Empty>Loading…</Empty>;
  if (!takes.length) return <Empty>No takes yet.</Empty>;
  const list = pin && takes.some((k) => k.id === pin) ? [takes.find((k) => k.id === pin), ...takes.filter((k) => k.id !== pin)] : takes;
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {list.map((k) => <TakeCard key={k.id} k={k} t={t} pinned={k.id === pin} />)}
    </div>
  );
}

// Follow: a signed-in visitor follows / unfollows (signed out → sign in);
// everyone sees the count. On their own page (and the editor's preview)
// just the count.
function FollowBox({ info, t, embedded }) {
  const { user: me, openAuthModal } = useAuth() || {};
  const pid = info.profileId;
  const own = embedded || (me?.uid && me.uid === info.uid);
  const [count, setCount] = useState(null);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!pid) return undefined;
    let live = true;
    followerCount(pid).then((n) => live && setCount(n));
    return () => { live = false; };
  }, [pid]);
  useEffect(() => {
    if (!pid || !me?.uid || own) { setOn(false); return undefined; }
    let live = true;
    isFollowing(pid, me.uid).then((v) => live && setOn(v));
    return () => { live = false; };
  }, [pid, me?.uid, own]);
  if (!pid) return null;
  const toggle = async () => {
    if (!me?.uid) { openAuthModal?.("signin"); return; }
    if (info.private) return;
    setBusy(true);
    const next = !on;
    try {
      await setFollowing(pid, me.uid, next);
      setOn(next);
      setCount((c) => (c == null ? c : Math.max(0, c + (next ? 1 : -1))));
    } catch { /* stays as it was */ } finally { setBusy(false); }
  };
  const n = count == null ? "" : count;
  return (
    <div style={{ display: "grid", justifyItems: "center", gap: 6, flexShrink: 0 }}>
      {!own && (
        <button type="button" onClick={toggle} disabled={busy || info.private}
          style={{ border: on ? "2px solid rgba(255,255,255,.6)" : 0, background: on ? "transparent" : t.corner, color: on ? "#fff" : textOn(t.corner), borderRadius: 999, padding: on ? "9px 22px" : "11px 26px",
            fontFamily: BEBAS, fontSize: 22, letterSpacing: ".06em", lineHeight: 1, cursor: busy ? "default" : "pointer", boxShadow: on ? "none" : "0 6px 18px rgba(0,0,0,.25)", minWidth: 130 }}>
          {on ? "Following ✓" : "+ Follow"}
        </button>
      )}
      <span style={{ fontSize: 12.5, fontWeight: 900, color: "rgba(255,255,255,.85)", letterSpacing: ".04em" }}>
        {n === "" ? "" : `${n} ${n === 1 ? "follower" : "followers"}`}
      </span>
    </div>
  );
}
