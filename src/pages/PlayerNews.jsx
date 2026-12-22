// src/pages/PlayerNews.jsx
//
// /player/{slug}/news — "{First} {Last} News | NFL Draft Updates": a prospect's
// always-fresh hub (utils/playerHubs.js — what's in it and where each number
// comes from). WX content managed in Admin → Content → WX → Player News
// (components/AdminPlayerHubs.jsx). Two jobs: an original scouting report,
// and a page that moves every week — his draft stock read like a stock quote
// (big board + position rank, the Weekly Mock, the Draft Sim), a draft
// timeline, and dated updates.
//
// Every admin Save is a dated edition: the latest here, a past one at
// /player/{slug}/news/{date} (noindex, follow; its numbers frozen as they
// read that day). Unreleased (live false): admins only, with a preview
// banner; 404 + noindex for everyone else.
//
// SEO: one H1 (the header), an H2 a section, H3s inside; visible "Updated"
// time + <time> elements; NewsArticle (datePublished / dateModified) +
// Person + BreadcrumbList + FAQPage JSON-LD that matches what's on the page.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db } from "../firebase";
import LoadingSpinner from "../components/LoadingSpinner";
import { takePlayerBySlug, takeSchoolByName } from "../utils/playerPrefetch";
import { PreviewBanner, ReadError } from "./ClassIntro";
import { useIsAdmin } from "../utils/prospectYears";
import { NFL_TEAMS } from "../utils/coachHistory";
import { fetchNflBranding } from "../utils/draftProfileData";
import { fetchEventYear } from "../utils/events";
import { useProDayBadges, ProDayBadge, BadgeFont } from "../components/events/EventKit";
import { GENERIC_PRO_DAY } from "../utils/proDayIcon";
import { CareerStop, useCareerPath } from "../components/PlayerEligibilityInfo";
import { DRAFT_EVENTS, parseDay } from "../utils/draftCalendar";
import { gradeLabel, gradeLook } from "../utils/gradeScale";
import { weeklyYearHref } from "../utils/weeklyMockNews";
import {
  HUB_YEARS, hubPath, hubEditionPath, hubTitle, isHubDate, hubDateLabel, tsMs, agoLabel, ordinal,
  loadHub, loadHubEditionDates, loadWeeklyMockHistory, mockHistoryFor, loadGradeSeries, loadCurrentRank,
  loadSimSummary, hubStats, hubTimeline, hubUpdatedMs, traitTally,
} from "../utils/playerHubs";

const SITE = "https://we-draft.com";
const GOLD = "#f6a21d";
const BLUE = "#0055a5";
const NAVY = "#070d18";
const INK = "#1c2330";
const MUTED = "#5a6475";
const LINE = "#e2e7ef";
const UP = "#15803d";
const DOWN = "#c0392b";
const BODY = "Arial, sans-serif";
const HEAD = "'Arial Black', Arial, sans-serif";
const COLUMN = 1280;
const RAIL = 330;
const NUM = { fontVariantNumeric: "tabular-nums" };
const paragraphs = (t) => String(t || "").split(/\n{2,}/).map((s) => s.trim()).filter(Boolean);
// "Simmons'" / "Smith's".
const poss = (n) => `${n}${/s$/i.test(String(n)) ? "'" : "'s"}`;
const teamName = (abbr) => NFL_TEAMS[abbr] || abbr || "";
const nick = (abbr) => teamName(abbr).split(" ").pop();
const fmtDay = (ms, opts = { month: "short", day: "numeric" }) => (ms ? new Date(ms).toLocaleDateString("en-US", { ...opts, timeZone: "America/New_York" }) : "");
const dayMs = (date) => new Date(`${date}T12:00:00`).getTime();
const heightText = (h) => {
  const m = String(h || "").match(/^\s*(\d)\s*['-]\s*(\d{1,2})/);
  return m ? `${m[1]}'${m[2]}"` : String(h || "");
};
function ageOn(birthday, on = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(birthday || ""))) return null;
  const b = new Date(`${birthday}T12:00:00`);
  let a = on.getFullYear() - b.getFullYear();
  if (on.getMonth() < b.getMonth() || (on.getMonth() === b.getMonth() && on.getDate() < b.getDate())) a -= 1;
  return a;
}

function useIsMobile() {
  const [m, setM] = useState(() => typeof window !== "undefined" && window.innerWidth < 768);
  useEffect(() => { const f = () => setM(window.innerWidth < 768); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  return m;
}

function useMinWidth(px) {
  const [m, setM] = useState(() => typeof window !== "undefined" && window.innerWidth >= px);
  useEffect(() => { const f = () => setM(window.innerWidth >= px); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, [px]);
  return m;
}

function useWidth(ref) {
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return undefined;
    // Measured on the next frame: setting the width inside the callback can
    // re-trigger the observer (a scrollbar appearing) — "ResizeObserver loop".
    let raf = 0;
    const ro = new ResizeObserver(([e]) => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setW(Math.round(e.contentRect.width))); });
    ro.observe(ref.current);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [ref]);
  return w;
}

// A rank move as the stock tiles show it: rank 9 → 4 is ▲5 (green).
function Delta({ from, to, small, invert = true, suffix = "" }) {
  if (from == null || to == null || from === to) {
    return <span style={{ ...NUM, fontFamily: BODY, fontSize: small ? 11 : 12, fontWeight: 900, color: "#8a94a6" }}>{from === to && from != null ? "— no change" : ""}</span>;
  }
  const up = invert ? to < from : to > from;
  const n = Math.abs(to - from);
  return (
    <span style={{ ...NUM, display: "inline-flex", alignItems: "center", gap: 3, padding: small ? "1px 6px" : "2px 8px", borderRadius: 999, fontFamily: BODY, fontSize: small ? 11 : 12, fontWeight: 900, color: up ? UP : DOWN, background: up ? "#e8f6ee" : "#fdecea" }}>
      <span aria-hidden="true">{up ? "▲" : "▼"}</span>{n}{suffix}
      <span className="wd-sr">{up ? " up" : " down"}</span>
    </span>
  );
}

export default function PlayerNews() {
  const { slug = "", edition: editionParam = "" } = useParams();
  const edition = isHubDate(editionParam) ? editionParam : "";
  const isMobile = useIsMobile();
  const { isAdmin, authReady } = useIsAdmin();
  const [player, setPlayer] = useState(undefined);
  const [hub, setHub] = useState(undefined);
  const [readError, setReadError] = useState("");
  const [live, setLive] = useState(null); // the live numbers
  const [editions, setEditions] = useState([]);

  // ── The player ──
  useEffect(() => {
    let on = true;
    setPlayer(undefined);
    // The boot prefetch (utils/playerPrefetch.js) already started it on a cold landing.
    takePlayerBySlug(slug)
      .then((s) => on && setPlayer(s.empty ? null : { id: s.docs[0].id, ...s.docs[0].data() }))
      .catch(() => on && setPlayer(null));
    return () => { on = false; };
  }, [slug]);

  // ── His hub (or the edition) — an admin with nothing saved gets an empty draft ──
  useEffect(() => {
    if (!authReady || !player?.id) return undefined;
    let on = true;
    setHub(undefined);
    setReadError("");
    const empty = { live: false, dek: "", updates: [], report: [], timeline: [], hideAuto: [] };
    loadHub(player.id, edition).then((h) => {
      if (on) setHub(h || (isAdmin && !edition ? empty : null));
    }).catch((e) => {
      if (!on) return;
      if (isAdmin && !edition) { setReadError(e?.code || e?.message || "read refused"); setHub(empty); } else setHub(null);
    });
    loadHubEditionDates(player.id, isAdmin).then((d) => on && setEditions(d));
    return () => { on = false; };
  }, [authReady, isAdmin, player?.id, edition]);

  // ── The live numbers (every read is a snapshot doc or a small query) ──
  useEffect(() => {
    if (!player?.id || !HUB_YEARS.includes(String(player.Eligible))) return undefined;
    let on = true;
    const safe = (p, fallback) => p.catch(() => fallback);
    Promise.all([
      safe(loadCurrentRank(player), null),
      safe(loadGradeSeries(player.id), []),
      safe(loadWeeklyMockHistory(player.Eligible), { weeks: [], players: {} }),
      safe(loadSimSummary(player), null),
      safe(fetchEventYear(player.Eligible), {}),
      safe(getDocs(collection(db, "players", player.id, "evaluations")).then((s) => s.docs.map((d) => d.data())), []),
      safe(getDoc(doc(db, "playerPhotos", player.id)).then((s) => (s.exists() ? s.data() : null)), null),
      safe(player.School ? takeSchoolByName(player.School).then((s) => (s.empty ? null : s.docs[0].data())) : Promise.resolve(null), null),
      safe(fetchNflBranding(), {}),
    ]).then(([rank, series, mockHistory, sim, events, evals, photo, school, branding]) => {
      if (on) setLive({ rank, series, mock: mockHistoryFor(mockHistory, player.id), sim, events, evals, photo, school, branding });
    });
    return () => { on = false; };
  }, [player]);

  const ready = player !== undefined && (player === null || (hub !== undefined && (hub === null || live)));
  useEffect(() => { if (ready) window.prerenderReady = true; }, [ready]);

  if (!ready) return <LoadingSpinner size={48} minHeight="calc(60vh / var(--pz, 1))" />;
  if (editionParam && !edition) return <Navigate to={hubPath(slug)} replace />;
  if (!player || !hub || !HUB_YEARS.includes(String(player.Eligible)) || (!hub.live && !isAdmin)) {
    return (
      <>
        <Helmet><meta name="robots" content="noindex" /></Helmet>
        <div style={{ textAlign: "center", color: "red", fontWeight: "bold" }}>404 – Route not found</div>
      </>
    );
  }
  return <HubPage player={player} hub={hub} live={live} edition={edition} editions={editions} isAdmin={isAdmin} readError={readError} isMobile={isMobile} />;
}

function HubPage({ player, hub, live, edition, editions, isAdmin, readError, isMobile }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const wide = useMinWidth(1100);
  const badgeFor = useProDayBadges(true);
  const name = `${player.First} ${player.Last}`;
  const last = player.Last;
  const year = String(player.Eligible);
  const pos = player.Position || "";
  const school = player.School || "";
  const branding = live.branding || {};
  const editionMs = edition ? dayMs(edition) + 12 * 3600e3 : Infinity;

  // The numbers — frozen for a past edition, live otherwise.
  const mock = useMemo(() => live.mock.filter((m) => m.publishedMs <= editionMs), [live.mock, editionMs]);
  const series = useMemo(() => (live.series || []).filter((p) => dayMs(p.d) <= editionMs), [live.series, editionMs]);
  const stats = edition && hub.stats ? hub.stats : hubStats({ rank: live.rank, mock, sim: live.sim });
  const inMock = mock.filter((m) => m.overall != null);
  const lastMock = inMock[inMock.length - 1] || null;
  const prevMock = inMock.length > 1 ? inMock[inMock.length - 2] : null;
  const lastMockWeek = mock[mock.length - 1] || null;
  const boardPoints = useMemo(() => {
    const pts = series.map((p) => ({ t: dayMs(p.d), cr: p.cr, pr: p.pr }));
    if (!edition && stats.cr != null) {
      const lastPt = pts[pts.length - 1];
      const nowT = live.rank?.builtMs || Date.now();
      if (!lastPt || nowT > lastPt.t + 3600e3) pts.push({ t: nowT, cr: stats.cr, pr: stats.pr, now: true });
    }
    return pts;
  }, [series, stats.cr, stats.pr, edition, live.rank?.builtMs]);
  // The move the tiles show: against his rank a week (or more) before the latest.
  const prevBoard = (() => {
    const lastPt = boardPoints[boardPoints.length - 1];
    if (!lastPt) return null;
    return [...boardPoints].reverse().find((p) => p.t <= lastPt.t - 6 * 86400e3) || null;
  })();

  const updatedMs = edition ? tsMs(hub.publishedAt) : hubUpdatedMs(hub, lastMock && lastMockWeek?.latest ? lastMock.publishedMs : 0);
  const publishedMs = tsMs(hub.firstPublishedAt) || tsMs(hub.updatedAt) || updatedMs;
  const updates = [...(hub.updates || [])].filter((u) => u.title || u.text).sort((a, b) => (b.at || 0) - (a.at || 0));
  const report = (hub.report || []).filter((s) => s.heading || s.text);
  const timeline = useMemo(() => hubTimeline({ hub, player, events: live.events }), [hub, player, live.events]);
  // The scouting report: Overview, then the community's traits (the full
  // list + the ones the admin wrote about), then any other sections.
  const tally = useMemo(() => traitTally(live.evals || []), [live.evals]);
  const pickedTraits = useMemo(() => {
    const count = Object.fromEntries([...tally.strengths, ...tally.weaknesses].map((x) => [x.t, x.n]));
    return (hub.traits || []).filter((x) => x.t && String(x.text || "").trim()).map((x) => ({ ...x, n: count[x.t] || 0 }));
  }, [hub.traits, tally]);
  const overview = report.find((s2) => /^overview$/i.test(String(s2.heading || "").trim())) || null;
  const otherSections = report.filter((s2) => s2 !== overview);
  const headshot = live.photo?.headshot?.url || "";
  const schoolLogoDark = live.school?.LogoDark || live.school?.Logo1 || "";
  const color1 = live.school?.Color1 || BLUE;
  const age = ageOn(player.Birthday);
  const draftDay = parseDay(DRAFT_EVENTS.find((e) => e.id === "draft-r1")?.date || "");
  const draftAge = draftDay ? ageOn(player.Birthday, draftDay) : null;
  const seniorBowl = timeline.find((t) => t.key === "senior-bowl");

  // ── SEO ──
  const url = `${SITE}${edition ? hubEditionPath(player.Slug, edition) : hubPath(player.Slug)}`;
  const h1 = hubTitle(player);
  const title = edition ? `${name} News — ${hubDateLabel(edition, { month: "long", day: "numeric", year: "numeric" })} Edition | We-Draft.com` : `${h1} | We-Draft.com`;
  const facts = [
    stats.cr ? `No. ${stats.cr} on the We-Draft.com big board${stats.pr ? ` (${pos}${stats.pr})` : ""}` : "",
    stats.mock ? `mocked No. ${stats.mock.overall} to the ${teamName(stats.mock.team)}` : "",
  ].filter(Boolean);
  const autoDescription = `Latest ${name} NFL Draft news and updates${facts.length ? `: ${facts.join(", ")}` : ""}. Scouting report, draft stock and ${year} draft timeline for the ${school} ${pos}.`;
  const metaDescription = (hub.dek ? `${String(hub.dek).replace(/\s+/g, " ").trim()} ${facts.length ? `${facts.join(", ")}.` : ""}` : autoDescription).slice(0, 300);
  const faq = buildFaq({ player, name, last, year, pos, stats, sim: live.sim, seniorBowl, draftDay, mockDate: stats.mock?.date });
  const image = headshot || "";
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", "@id": `${SITE}/#website`, url: SITE, name: "We-Draft.com" },
      {
        "@type": "WebPage", "@id": `${url}#webpage`, url, name: title, description: metaDescription, inLanguage: "en-US",
        isPartOf: { "@id": `${SITE}/#website` }, breadcrumb: { "@id": `${url}#breadcrumb` }, about: { "@id": `${url}#person` },
        ...(updatedMs ? { dateModified: new Date(updatedMs).toISOString() } : {}),
      },
      {
        "@type": "NewsArticle", "@id": `${url}#article`, headline: h1, description: metaDescription, mainEntityOfPage: { "@id": `${url}#webpage` },
        ...(publishedMs ? { datePublished: new Date(publishedMs).toISOString() } : {}),
        ...(updatedMs ? { dateModified: new Date(updatedMs).toISOString() } : {}),
        ...(image ? { image: [image] } : {}),
        author: { "@type": "Organization", name: "We-Draft.com", url: SITE },
        publisher: { "@type": "Organization", name: "We-Draft.com", url: SITE, logo: { "@type": "ImageObject", url: `${SITE}/logo512.png` } },
        about: { "@id": `${url}#person` }, articleSection: `${year} NFL Draft`,
        keywords: [`${name}`, `${name} NFL Draft`, `${name} news`, `${name} scouting report`, `${name} mock draft`, `${year} NFL Draft`, `${school} ${pos}`].join(", "),
      },
      {
        "@type": "Person", "@id": `${url}#person`, name, url: `${SITE}/player/${player.Slug}`,
        ...(image ? { image } : {}),
        ...(player.Birthday && /^\d{4}-\d{2}-\d{2}$/.test(player.Birthday) ? { birthDate: player.Birthday } : {}),
        ...(player.Height ? { height: heightText(player.Height) } : {}),
        ...(player.Weight ? { weight: { "@type": "QuantitativeValue", value: Number(player.Weight), unitCode: "LBR" } } : {}),
        ...(school ? { memberOf: { "@type": "SportsTeam", name: `${school} football`, sport: "American football" } } : {}),
        jobTitle: `${school} ${pos}`.trim(),
      },
      {
        "@type": "BreadcrumbList", "@id": `${url}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${SITE}/` },
          { "@type": "ListItem", position: 2, name: `${year} NFL Draft Big Board`, item: `${SITE}/community/${year}` },
          { "@type": "ListItem", position: 3, name, item: `${SITE}/player/${player.Slug}` },
          { "@type": "ListItem", position: 4, name: "News", item: `${SITE}${hubPath(player.Slug)}` },
        ],
      },
      ...(!edition && faq.length ? [{
        "@type": "FAQPage", "@id": `${url}#faq`,
        mainEntity: faq.map((q) => ({ "@type": "Question", name: q.q, acceptedAnswer: { "@type": "Answer", text: q.a } })),
      }] : []),
    ],
  };
  const robots = !hub.live ? "noindex, nofollow" : edition ? "noindex, follow" : "index, follow, max-image-preview:large";

  // ── Tabs (like the player page): every panel is in the page for search
  // engines; only the open one shows. ?tab= deep-links one. ──
  const tabs = [
    ["news", "News", "News"],
    ["stock", "Draft Stock", "Stock"],
    ["report", "Scouting Report", "Report"],
    ["timeline", "Timeline", "Timeline"],
    ["bio", "Bio & FAQ", "Bio"],
  ];
  const tabKeys = tabs.map((t) => t[0]);
  const urlTab = searchParams.get("tab");
  const tab = tabKeys.includes(urlTab) ? urlTab : "news";
  const tabTop = useRef(null);
  const openTab = (key) => {
    const next = new URLSearchParams(searchParams);
    if (key === "news") next.delete("tab"); else next.set("tab", key);
    setSearchParams(next, { replace: true });
    const el = tabTop.current;
    if (el && el.getBoundingClientRect().top < 0) window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - (isMobile ? 66 : 80), behavior: "smooth" });
  };
  const board = live.rank?.board || [];
  const upNext = timeline.filter((t) => t.status !== "done" && t.status !== "missed").slice(0, 3);
  const bioRows = [
    ["Position", pos], ["School", school], ["Draft class", year],
    ["Height", player.Height ? heightText(player.Height) : ""], ["Weight", player.Weight ? `${player.Weight} lbs` : ""],
    ["Age", age != null ? `${age}${draftAge != null && draftAge !== age ? ` (${draftAge} on draft day)` : ""}` : ""],
    ["High school", player.HighSchool || ""], ["Recruiting", player.RecruitStars ? `${player.RecruitStars}-star, class of ${player.RecruitYear || "—"}` : ""],
  ].filter(([, v]) => v);

  const pad = isMobile ? 14 : 0;
  const panel = (key, children) => (
    <div role="tabpanel" id={`panel-${key}`} aria-labelledby={`tab-${key}`} hidden={tab !== key} className={tab === key ? "wd-hub-rise" : undefined}
      {...(isMobile ? { onTouchStart: swipe.start, onTouchEnd: swipe.end } : {})}>
      {children}
    </div>
  );
  const swipe = useSwipe(tabKeys, tab, openTab);
  return (
    <>
      <Helmet>
        <title>{title}</title>
        <meta name="description" content={metaDescription} />
        <link rel="canonical" href={url} />
        <meta name="robots" content={robots} />
        <meta property="og:type" content="article" />
        <meta property="og:site_name" content="We-Draft.com" />
        <meta property="og:title" content={edition ? title : h1} />
        <meta property="og:description" content={metaDescription} />
        <meta property="og:url" content={url} />
        {image && <meta property="og:image" content={image} />}
        {publishedMs ? <meta property="article:published_time" content={new Date(publishedMs).toISOString()} /> : null}
        {updatedMs ? <meta property="article:modified_time" content={new Date(updatedMs).toISOString()} /> : null}
        {updatedMs ? <meta property="og:updated_time" content={new Date(updatedMs).toISOString()} /> : null}
        <meta name="twitter:card" content={image ? "summary_large_image" : "summary"} />
        <meta name="twitter:title" content={edition ? title : h1} />
        <meta name="twitter:description" content={metaDescription} />
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      </Helmet>
      <style>{HUB_CSS}</style>
      <BadgeFont />
      <article className="wd-hub" style={{ maxWidth: COLUMN, margin: `${isMobile ? -14 : -12}px auto 0`, padding: isMobile ? "0 0 64px" : "10px 28px 72px", fontFamily: BODY, color: INK }}>
        <div style={{ padding: `0 ${pad}px` }}>
          {!hub.live && <PreviewBanner where="Admin → Content → WX → Player News" />}
          {readError && <ReadError code={readError} />}
        </div>

        {/* ── Hero ── */}
        <header style={{
          position: "relative", overflow: "hidden", color: "#fff", borderRadius: isMobile ? 0 : 20,
          background: `radial-gradient(circle at 100% 0%, ${color1}aa 0, transparent 55%), radial-gradient(circle at 0% 120%, ${BLUE}cc 0, transparent 50%), ${NAVY}`,
          boxShadow: isMobile ? "none" : "0 18px 44px rgba(7,13,24,0.32)",
        }}>
          <div aria-hidden="true" className="wd-hub-grid" />
          <div style={{ position: "relative", display: "flex", alignItems: "flex-end", gap: isMobile ? 0 : 20, padding: isMobile ? "14px 16px 0" : "22px 40px 0", minHeight: isMobile ? 0 : 260 }}>
            <div style={{ flex: 1, minWidth: 0, paddingBottom: isMobile ? 14 : 26, position: "relative", zIndex: 1 }}>
              <nav aria-label="Breadcrumb" style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.04em", color: "rgba(255,255,255,0.65)" }}>
                <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", gap: 6 }}>
                  <li><Link to="/" className="wd-hub-crumb">Home</Link> ›</li>
                  <li><Link to={`/community/${year}`} className="wd-hub-crumb">{year} Big Board</Link> ›</li>
                  <li><Link to={`/player/${player.Slug}`} className="wd-hub-crumb">{name}</Link> ›</li>
                  <li aria-current="page" style={{ color: "#fff" }}>News</li>
                </ol>
              </nav>
              <div style={{ marginTop: isMobile ? 12 : 16, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontFamily: HEAD, fontSize: isMobile ? 11 : 13, letterSpacing: isMobile ? "0.08em" : "0.14em", textTransform: "uppercase", color: GOLD }}>
                {schoolLogoDark && <img src={schoolLogoDark} alt="" width={22} height={22} style={{ width: 22, height: 22, objectFit: "contain" }} />}
                <span>{year} NFL Draft · {pos} · {school}</span>
              </div>
              <h1 style={{ margin: "6px 0 0", fontFamily: HEAD, fontWeight: 900, textTransform: "uppercase", lineHeight: 0.98, letterSpacing: "-0.01em" }}>
                <span style={{ display: "block", fontSize: isMobile ? 36 : 60 }}>{name} News</span>
                <span style={{ display: "block", marginTop: 4, fontSize: isMobile ? 17 : 25, color: "rgba(255,255,255,0.78)", letterSpacing: "0.02em" }}>
                  <span aria-hidden="true" style={{ color: GOLD }}>| </span>NFL Draft Updates
                </span>
              </h1>
              <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13, fontWeight: 800, color: "rgba(255,255,255,0.85)" }}>
                {edition ? (
                  <span style={{ padding: "4px 10px", borderRadius: 999, background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.25)" }}>
                    {hubDateLabel(edition, { month: "long", day: "numeric", year: "numeric" })} edition
                  </span>
                ) : updatedMs ? (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <span aria-hidden="true" className="wd-hub-pulse" />
                    Updated <time dateTime={new Date(updatedMs).toISOString()} title={new Date(updatedMs).toLocaleString("en-US", { timeZone: "America/New_York" })}>{agoLabel(updatedMs)}</time>
                  </span>
                ) : null}
              </div>
            </div>
            {headshot && (
              <img src={headshot} alt={`${name}, ${school} ${pos}`} width={isMobile ? 150 : 320} height={isMobile ? 109 : 232} fetchpriority="high"
                style={isMobile
                  ? { position: "absolute", right: -6, bottom: 0, width: 150, height: "auto", objectFit: "contain", filter: "drop-shadow(0 8px 18px rgba(0,0,0,0.45))", zIndex: 0 }
                  : { width: 320, height: "auto", alignSelf: "flex-end", objectFit: "contain", filter: "drop-shadow(0 10px 22px rgba(0,0,0,0.45))" }} />
            )}
          </div>
          {/* The quote strip */}
          <Ticker stats={stats} prevBoard={prevBoard} prevMock={prevMock} pos={pos} isMobile={isMobile} branding={branding} sim={live.sim} boardPoints={boardPoints} />
        </header>

        {edition && (
          <div style={{ margin: isMobile ? "14px 14px 0" : "14px 0 0", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "12px 16px", borderRadius: 12, background: "#fff8e6", border: `1px solid ${GOLD}`, fontSize: 14, fontWeight: 700, color: "#3a4352" }}>
            <span>You're reading the <strong>{hubDateLabel(edition, { month: "long", day: "numeric", year: "numeric" })}</strong> edition — numbers as they stood that day.</span>
            <Link to={hubPath(player.Slug)} style={{ marginLeft: "auto", color: BLUE, fontWeight: 900, textDecoration: "none" }}>See the latest →</Link>
          </div>
        )}

        {/* ── Tabs ── */}
        <div ref={tabTop} style={{ marginTop: isMobile ? 4 : 18 }} />
        <HubTabs tabs={tabs} active={tab} onChange={openTab} isMobile={isMobile} color={color1} />

        <div style={{ display: wide ? "grid" : "block", gridTemplateColumns: wide ? `minmax(0, 1fr) ${RAIL}px` : undefined, gap: 36, alignItems: "start", padding: `0 ${pad}px` }}>
          <div style={{ minWidth: 0 }}>
            {/* ── News ── */}
            {panel("news", (
              <>
                {paragraphs(hub.dek).length > 0 && (
                  <div style={{ margin: isMobile ? "16px 2px 0" : "22px 0 0", padding: isMobile ? "0 0 0 14px" : "2px 0 2px 20px", borderLeft: `4px solid ${GOLD}`, fontSize: isMobile ? 17 : 19, lineHeight: 1.6, fontWeight: 600, color: "#2a3140" }}>
                    {paragraphs(hub.dek).map((t, i) => <p key={i} style={{ margin: i ? "12px 0 0" : 0 }}>{t}</p>)}
                  </div>
                )}
                <Section id="latest" title={`Latest ${name} News`} isMobile={isMobile}>
                  {updates.length ? (
                    <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 0 }}>
                      {updates.map((u, i) => (
                        <li key={u.id || i} style={{ position: "relative", padding: "16px 0 18px 22px", borderTop: i ? `1px solid ${LINE}` : "none" }}>
                          <span aria-hidden="true" style={{ position: "absolute", left: 0, top: 22, width: 10, height: 10, borderRadius: 999, background: i === 0 ? GOLD : "#c3cad6", boxShadow: i === 0 ? `0 0 0 4px ${GOLD}33` : "none" }} />
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", color: MUTED }}>
                            {u.at ? <time dateTime={new Date(u.at).toISOString()}>{fmtDay(u.at, { month: "long", day: "numeric", year: "numeric" })}</time> : null}
                            {i === 0 && !edition && <span style={{ padding: "2px 8px", borderRadius: 999, background: GOLD, color: "#fff", letterSpacing: "0.08em" }}>Latest</span>}
                          </div>
                          {u.title && <h3 style={{ margin: "6px 0 0", fontFamily: HEAD, fontSize: isMobile ? 19 : 22, lineHeight: 1.15, color: INK }}>{u.title}</h3>}
                          {paragraphs(u.text).map((t, j) => <p key={j} style={{ margin: "8px 0 0", fontSize: isMobile ? 16 : 17, lineHeight: 1.65, color: "#2f3746" }}>{t}</p>)}
                        </li>
                      ))}
                    </ol>
                  ) : isAdmin ? <Empty>No updates yet — add one in Admin → Content → WX → Player News.</Empty> : null}
                </Section>
                <Section id="stock-glance" title={`${name} Draft Stock This Week`} isMobile={isMobile}
                  kicker={`The latest read on ${last} — the full chart is on the Draft Stock tab.`}>
                  <StockCard name={name} last={last} pos={pos} mock={mock} boardPoints={boardPoints} isMobile={isMobile} branding={branding} compact onMore={() => openTab("stock")} />
                </Section>
                {editions.length > 1 && (
                  <section aria-labelledby="editions-h" style={{ marginTop: 34 }}>
                    <h2 id="editions-h" style={{ margin: 0, fontSize: 12, fontWeight: 900, letterSpacing: "0.1em", color: MUTED, textTransform: "uppercase" }}>Past editions</h2>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
                      {editions.map((d, i) => {
                        const here = edition ? d === edition : i === 0;
                        return (
                          <Link key={d} to={i === 0 ? hubPath(player.Slug) : hubEditionPath(player.Slug, d)} aria-current={here ? "page" : undefined} style={{
                            padding: "6px 11px", borderRadius: 8, fontSize: 12, fontWeight: 800, textDecoration: "none",
                            background: here ? NAVY : "#fff", color: here ? "#fff" : NAVY, border: `1px solid ${LINE}`,
                          }}>{hubDateLabel(d)}{i === 0 ? " · Latest" : ""}</Link>
                        );
                      })}
                    </div>
                  </section>
                )}
              </>
            ))}

            {/* ── Draft stock ── */}
            {panel("stock", (
              <>
                <Section id="draft-stock" title={`${name} Draft Stock`} isMobile={isMobile}
                  kicker={`Where ${last} stands on the We-Draft.com big board, among ${year} ${pos}s, and in the Weekly Mock, week to week.`}>
                  <StockCard name={name} last={last} pos={pos} mock={mock} boardPoints={boardPoints} isMobile={isMobile} branding={branding} />
                </Section>
                {!wide && board.length > 0 && (
                  <Section id="position-board" title={`${year} ${pos} Rankings`} isMobile={isMobile}>
                    <PositionBoard board={board} me={player.id} pos={pos} year={year} />
                  </Section>
                )}
                {mock.length > 0 && (
                  <Section id="mock-draft" title={`${name} Mock Draft History`} isMobile={isMobile}
                    kicker={`Where ${last} has landed in every We-Draft.com Weekly Mock Draft this season.`}>
                    <MockHistory mock={mock} branding={branding} isMobile={isMobile} year={year} />
                  </Section>
                )}
                {!edition && live.sim?.n > 0 && (
                  <Section id="draft-sim" title={`Where Fans Draft ${name}`} isMobile={isMobile}
                    kicker={`Every time a Draft Sim user picks ${last}, it counts here — the round he goes in and the teams that take him.`}>
                    <SimPanel sim={live.sim} last={last} branding={branding} isMobile={isMobile} year={year} />
                  </Section>
                )}
              </>
            ))}

            {/* ── Scouting report ── */}
            {panel("report", (
              <Section id="scouting-report" title={`${name} Scouting Report`} isMobile={isMobile}
                kicker={`Built on what We-Draft.com scouts see in ${last} — the traits they tag most, and his community draft grade.`}>
                <GradeCard stats={stats} pos={pos} year={year} scouts={series[series.length - 1]?.n} isMobile={isMobile} />
                {overview && <ReportSection s={overview} isMobile={isMobile} first />}
                <TraitBoard tally={tally} picked={pickedTraits} last={last} isMobile={isMobile} />
                {[["s", "Strengths", UP], ["w", "Weaknesses", DOWN]].map(([side, label, color]) => {
                  const list = pickedTraits.filter((x) => x.side === side);
                  return list.length > 0 && (
                    <div key={side} style={{ marginTop: 30 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span aria-hidden="true" style={{ width: 6, height: 26, borderRadius: 3, background: color }} />
                        <span style={{ fontFamily: HEAD, fontSize: isMobile ? 20 : 24, color: NAVY, textTransform: "uppercase" }}>{poss(last)} {label}</span>
                      </div>
                      {list.map((x) => (
                        <div key={x.t} id={`trait-${slugify(x.t)}`} style={{ marginTop: 18, scrollMarginTop: 140 }}>
                          <h3 style={{ margin: 0, fontFamily: HEAD, fontSize: isMobile ? 18 : 20, color: INK }}>{x.t}</h3>
                          {x.n ? <div style={{ marginTop: 3, fontSize: 12, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", color }}>{side === "s" ? "Strength" : "Weakness"} · tagged by {x.n} scout{x.n === 1 ? "" : "s"}</div> : null}
                          {paragraphs(x.text).map((t, j) => <p key={j} style={{ margin: "8px 0 0", fontSize: isMobile ? 16 : 17.5, lineHeight: 1.72, color: "#2f3746" }}>{t}</p>)}
                        </div>
                      ))}
                    </div>
                  );
                })}
                {otherSections.map((s2, i) => <ReportSection key={s2.id || i} s={s2} isMobile={isMobile} />)}
                {!report.length && !pickedTraits.length && isAdmin && <div style={{ marginTop: 20 }}><Empty>Pick the traits to write about in Admin → Content → WX → Player News.</Empty></div>}
                <Link to={`/player/${player.Slug}`} style={{ display: "inline-block", marginTop: 22, color: BLUE, fontWeight: 900, fontSize: 14, textDecoration: "none" }}>Read every {last} evaluation →</Link>
              </Section>
            ))}

            {/* ── Timeline ── */}
            {panel("timeline", (
              <Section id="timeline" title={`${name} ${year} NFL Draft Timeline`} isMobile={isMobile}
                kicker={draftDay && !edition ? `${Math.max(0, Math.ceil((draftDay.getTime() - Date.now()) / 86400000))} days until Round 1.` : ""}>
                <Timeline items={timeline} isMobile={isMobile} player={player} espnId={String(live.photo?.headshot?.espnId || "")} badgeFor={badgeFor} name={name} />
              </Section>
            ))}

            {/* ── Bio + FAQ ── */}
            {panel("bio", (
              <>
                <Section id="bio" title={`${name} Bio`} isMobile={isMobile}>
                  <dl style={{ margin: 0, display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, 1fr)", gap: 1, background: LINE, border: `1px solid ${LINE}`, borderRadius: 14, overflow: "hidden" }}>
                    {bioRows.map(([k, v]) => (
                      <div key={k} style={{ background: "#fff", padding: "12px 14px" }}>
                        <dt style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: MUTED }}>{k}</dt>
                        <dd style={{ margin: "4px 0 0", fontSize: 15, fontWeight: 800, color: INK }}>{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <div style={{ marginTop: 14, display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <Link to={`/player/${player.Slug}`} className="wd-hub-btn wd-hub-btn--solid">{name} full profile</Link>
                    <Link to={`/community/${year}/${pos.toLowerCase()}`} className="wd-hub-btn">{year} {pos} rankings</Link>
                  </div>
                </Section>
                {!edition && faq.length > 0 && (
                  <Section id="faq" title={`${name} Draft FAQ`} isMobile={isMobile}>
                    <div style={{ display: "grid", gap: 0 }}>
                      {faq.map((q, i) => (
                        <div key={q.q} style={{ padding: "14px 0", borderTop: i ? `1px solid ${LINE}` : "none" }}>
                          <h3 style={{ margin: 0, fontFamily: HEAD, fontSize: isMobile ? 16 : 17, color: INK }}>{q.q}</h3>
                          <p style={{ margin: "6px 0 0", fontSize: 16, lineHeight: 1.6, color: "#2f3746" }}>{q.a}</p>
                        </div>
                      ))}
                    </div>
                  </Section>
                )}
              </>
            ))}
          </div>

          {/* ── The rail (wide screens): his position board, what's next, quick facts ── */}
          {wide && (
            <aside aria-label={`${name} at a glance`} style={{ position: "sticky", top: 150, display: "grid", gap: 18, marginTop: 30 }}>
              {board.length > 0 && (
                <RailCard title={`${year} ${pos} Board`} more={{ to: `/community/${year}/${pos.toLowerCase()}`, text: `All ${year} ${pos}s` }}>
                  <PositionBoard board={board} me={player.id} pos={pos} year={year} compact />
                </RailCard>
              )}
              {upNext.length > 0 && (
                <RailCard title="Up Next" more={tab === "timeline" ? null : { onClick: () => openTab("timeline"), text: "Full timeline" }}>
                  <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 12 }}>
                    {upNext.map((e) => (
                      <li key={e.key} style={{ display: "grid", gridTemplateColumns: "40px 1fr", gap: 12, alignItems: "center" }}>
                        <EventMarker e={e} badgeFor={badgeFor} size={40} />
                        <span style={{ minWidth: 0 }}>
                          <span style={{ display: "block", fontSize: 11, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", color: MUTED }}>{whenText(e)}</span>
                          <span style={{ display: "block", fontSize: 14, fontWeight: 900, color: INK, lineHeight: 1.25 }}>{e.title}</span>
                          {e.detail && <span style={{ display: "block", marginTop: 1, fontSize: 12.5, fontWeight: 700, color: e.status === "set" || e.status === "done" ? UP : MUTED }}>{e.detail}</span>}
                        </span>
                      </li>
                    ))}
                  </ol>
                </RailCard>
              )}
              <RailCard title="Quick Facts">
                <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "auto 1fr", gap: "7px 14px", fontSize: 13.5 }}>
                  {bioRows.slice(0, 6).map(([k, v]) => (
                    <div key={k} style={{ display: "contents" }}>
                      <dt style={{ fontWeight: 800, color: MUTED }}>{k}</dt>
                      <dd style={{ margin: 0, fontWeight: 900, color: INK, textAlign: "right" }}>{v}</dd>
                    </div>
                  ))}
                </dl>
              </RailCard>
            </aside>
          )}
        </div>
      </article>
    </>
  );
}

// Swipe sideways on a phone to move between tabs (mostly-horizontal swipes
// only, never from inside a form or a chart).
function useSwipe(keys, active, onChange) {
  const at = useRef(null);
  return {
    start: (e) => {
      const t = e.touches[0];
      at.current = e.target.closest?.("[data-noswipe], input, textarea, select, svg") ? null : { x: t.clientX, y: t.clientY };
    },
    end: (e) => {
      const s = at.current; at.current = null;
      if (!s) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - s.x, dy = t.clientY - s.y;
      if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
      const next = keys[keys.indexOf(active) + (dx < 0 ? 1 : -1)];
      if (next) onChange(next);
    },
  };
}

// The tab bar: the player page's — a sticky pill bar on phones, underlined
// uppercase tabs over a school-color rule on computers.
function HubTabs({ tabs, active, onChange, isMobile, color }) {
  const onKey = (e) => {
    const i = tabs.findIndex((t) => t[0] === active);
    const j = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : -1;
    if (j >= 0 && j < tabs.length && e.key.startsWith("Arrow")) { e.preventDefault(); onChange(tabs[j][0]); }
  };
  if (isMobile) {
    return (
      <div style={{ position: "sticky", top: "var(--wd-nav-offset, 66px)", zIndex: 20, padding: "10px 10px", background: "rgba(244,246,249,0.94)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)" }}>
        <div role="tablist" aria-label="Sections" onKeyDown={onKey} style={{ display: "flex", background: "#e6ebf1", borderRadius: 999, padding: 4, gap: 2 }}>
          {tabs.map(([key, , short]) => {
            const on = key === active;
            return (
              <button key={key} id={`tab-${key}`} type="button" role="tab" aria-selected={on} aria-controls={`panel-${key}`} tabIndex={on ? 0 : -1} onClick={() => onChange(key)}
                style={{ flex: 1, border: "none", borderRadius: 999, padding: "9px 2px", cursor: "pointer", fontFamily: "inherit",
                  background: on ? color : "transparent", color: on ? "#fff" : "#526077", fontWeight: 900, fontSize: 11.5,
                  letterSpacing: "0.04em", textTransform: "uppercase", whiteSpace: "nowrap",
                  boxShadow: on ? "0 3px 10px rgba(0,0,0,0.18)" : "none", transition: "background .18s ease, color .18s ease" }}>
                {short}
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <div style={{ position: "sticky", top: "calc(var(--wd-nav-offset, 66px) + 14px)", zIndex: 20, background: "rgba(255,255,255,0.96)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", paddingTop: 12 }}>
      <div role="tablist" aria-label="Sections" onKeyDown={onKey} style={{ display: "flex", alignItems: "flex-end", gap: 30 }}>
        {tabs.map(([key, label]) => {
          const on = key === active;
          return (
            <button key={key} id={`tab-${key}`} type="button" role="tab" aria-selected={on} aria-controls={`panel-${key}`} tabIndex={on ? 0 : -1} onClick={() => onChange(key)}
              className="wd-hub-tab"
              style={{ background: "none", border: "none", margin: 0, padding: "0 0 8px", cursor: "pointer", fontFamily: HEAD, whiteSpace: "nowrap",
                color: on ? NAVY : "#9aa5b4", fontSize: 14, letterSpacing: "0.1em", textTransform: "uppercase",
                borderBottom: `3px solid ${on ? GOLD : "transparent"}`, transition: "color .15s ease" }}>
              {label}
            </button>
          );
        })}
      </div>
      <div style={{ height: 3, borderRadius: 2, background: color }} />
    </div>
  );
}

function RailCard({ title, more, children }) {
  return (
    <section style={{ border: `1px solid ${LINE}`, borderRadius: 16, background: "#fff", boxShadow: "0 6px 20px rgba(0,30,70,0.05)", overflow: "hidden" }}>
      <h2 style={{ margin: 0, padding: "12px 16px", fontFamily: HEAD, fontSize: 13, letterSpacing: "0.1em", textTransform: "uppercase", color: "#fff", background: NAVY }}>{title}</h2>
      <div style={{ padding: "14px 16px" }}>{children}</div>
      {more && (more.to
        ? <Link to={more.to} className="wd-hub-more">{more.text} →</Link>
        : <button type="button" onClick={more.onClick} className="wd-hub-more">{more.text} →</button>)}
    </section>
  );
}

// His position group, best first: the top of the board, then the few around
// him if he's further down. Links go to each player's page.
function PositionBoard({ board, me, pos, year, compact }) {
  const myIdx = board.findIndex((r) => r.id === me);
  const top = compact ? 8 : 10;
  let rows = board.slice(0, top).map((r, i) => ({ ...r, i }));
  if (myIdx >= top) rows = [...rows.slice(0, top - 3), { gap: true }, ...board.slice(myIdx - 1, myIdx + 2).map((r, k) => ({ ...r, i: myIdx - 1 + k }))];
  return (
    <ol style={{ listStyle: "none", margin: 0, padding: 0, ...(compact ? {} : { border: `1px solid ${LINE}`, borderRadius: 14, overflow: "hidden", background: "#fff" }) }}>
      {rows.map((r, k) => r.gap ? (
        <li key={`gap${k}`} aria-hidden="true" style={{ textAlign: "center", color: "#b3bccb", fontWeight: 900, lineHeight: "18px" }}>⋯</li>
      ) : (
        <li key={r.id}>
          <Link to={`/player/${r.slug}`} className="wd-hub-row" style={{
            display: "grid", gridTemplateColumns: "34px 22px 1fr auto", alignItems: "center", gap: 10, textDecoration: "none", color: INK,
            padding: compact ? "7px 8px" : "10px 14px", borderRadius: compact ? 10 : 0, borderTop: !compact && k ? `1px solid ${LINE}` : "none",
            background: r.id === me ? "#fff6e3" : undefined, boxShadow: r.id === me ? `inset 3px 0 0 ${GOLD}` : "none",
          }}>
            <span style={{ ...NUM, fontFamily: HEAD, fontSize: 13, color: r.id === me ? "#b06f00" : MUTED }}>{pos}{r.pr}</span>
            {r.logo ? <img src={r.logo} alt="" width={22} height={22} loading="lazy" style={{ width: 22, height: 22, objectFit: "contain" }} /> : <span />}
            <span style={{ minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 14, fontWeight: 900, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.name}</span>
              {!compact && r.school && <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: MUTED }}>{r.school}</span>}
            </span>
            <span style={{ ...NUM, fontSize: 12, fontWeight: 800, color: MUTED }}>#{r.cr}</span>
          </Link>
        </li>
      ))}
      {!compact && (
        <li style={{ borderTop: `1px solid ${LINE}` }}>
          <Link to={`/community/${year}/${pos.toLowerCase()}`} className="wd-hub-more" style={{ borderTop: "none" }}>All {year} {pos} rankings →</Link>
        </li>
      )}
    </ol>
  );
}

function Section({ id, title, kicker, children, isMobile }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} style={{ marginTop: isMobile ? 30 : 38, scrollMarginTop: 80 }}>
      <h2 id={`${id}-h`} style={{ margin: 0, fontFamily: HEAD, fontSize: isMobile ? 22 : 28, lineHeight: 1.1, color: NAVY, textTransform: "uppercase", letterSpacing: "-0.005em" }}>{title}</h2>
      {kicker && <p style={{ margin: "6px 0 0", fontSize: 14, fontWeight: 600, color: MUTED, lineHeight: 1.5 }}>{kicker}</p>}
      <div style={{ marginTop: 14 }}>{children}</div>
    </section>
  );
}

const Empty = ({ children }) => (
  <div style={{ border: "2px dashed #d5dbe4", background: "#f8fafc", borderRadius: 14, padding: "20px 16px", textAlign: "center", color: MUTED, fontWeight: 700, fontSize: 14 }}>{children}</div>
);

// ── The quote strip: four tiles across the bottom of the hero ──
function Ticker({ stats, prevBoard, prevMock, pos, isMobile, branding, sim, boardPoints = [] }) {
  const trend = (k) => {
    const v = boardPoints.map((p) => p[k]).filter((n) => n != null);
    return v.length > 1 ? (v[v.length - 1] < v[0] ? "#4ade80" : v[v.length - 1] > v[0] ? "#f87171" : "#cbd5e1") : null;
  };
  const tiles = [
    { label: "Big Board", value: stats.cr ? `#${stats.cr}` : "—", sub: stats.of ? `of ${stats.of} in class` : "", delta: prevBoard && stats.cr ? <Delta from={prevBoard.cr} to={stats.cr} small /> : null, spark: trend("cr") && <Spark values={boardPoints.map((p) => p.cr)} color={trend("cr")} /> },
    { label: `${pos} Rank`, value: stats.pr ? `${pos}${stats.pr}` : "—", sub: stats.pr ? `${ordinal(stats.pr)} ${pos} in class` : "", delta: prevBoard && stats.pr ? <Delta from={prevBoard.pr} to={stats.pr} small /> : null, spark: trend("pr") && <Spark values={boardPoints.map((p) => p.pr)} color={trend("pr")} /> },
    {
      label: "Weekly Mock", value: stats.mock ? `No. ${stats.mock.overall}` : "—",
      sub: stats.mock ? teamName(stats.mock.team) : "Not in the latest mock",
      logo: stats.mock ? branding[stats.mock.team]?.LogoDark || branding[stats.mock.team]?.Logo1 : "",
      delta: prevMock && stats.mock ? <Delta from={prevMock.overall} to={stats.mock.overall} small /> : null,
    },
    { label: "Draft Sim", value: sim?.n ? `Pick ${Math.round(sim.med)}` : "—", sub: sim?.n ? `median of ${sim.n.toLocaleString()} user picks` : "No user picks yet", delta: null },
  ];
  return (
    <div style={{ position: "relative", display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, 1fr)", borderTop: "1px solid rgba(255,255,255,0.14)", background: "rgba(0,0,0,0.28)", backdropFilter: "blur(2px)" }}>
      {tiles.map((t, i) => (
        <div key={t.label} style={{
          padding: isMobile ? "11px 14px 12px" : "14px 20px 16px", minWidth: 0,
          borderLeft: (isMobile ? i % 2 : i) ? "1px solid rgba(255,255,255,0.12)" : "none",
          borderTop: isMobile && i > 1 ? "1px solid rgba(255,255,255,0.12)" : "none",
        }}>
          <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.14em", textTransform: "uppercase", color: GOLD }}>{t.label}</div>
          <div style={{ marginTop: 3, display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            {t.logo && <img loading="lazy" src={t.logo} alt="" width={26} height={26} style={{ width: 26, height: 26, objectFit: "contain", flexShrink: 0 }} />}
            <span style={{ ...NUM, fontFamily: HEAD, fontSize: isMobile ? 24 : 30, lineHeight: 1, whiteSpace: "nowrap" }}>{t.value}</span>
            {t.delta}
            {!isMobile && t.spark && <span style={{ marginLeft: "auto" }}>{t.spark}</span>}
          </div>
          <div style={{ marginTop: 4, fontSize: 12, fontWeight: 700, color: "rgba(255,255,255,0.68)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.sub}</div>
        </div>
      ))}
    </div>
  );
}

// ── The draft stock chart: big board rank / position rank / Weekly Mock pick ──
// Read like a stock quote: the latest value big, the move since the start of
// the range in green (up the board) or red (down), a smooth line in the same
// color, the y axis on the right, rank 1 at the top.
const RANGES = [["1m", "1M", 31], ["3m", "3M", 92], ["all", "All", Infinity]];
function StockCard({ name, last, pos, mock, boardPoints, isMobile, branding, compact, onMore }) {
  const mockPts = mock.map((m) => ({ t: m.publishedMs, v: m.overall, team: m.team, label: fmtDay(m.publishedMs) }));
  const inMock = mockPts.filter((p) => p.v != null);
  const series = [
    boardPoints.length ? { key: "board", label: "Big Board", points: boardPoints.map((p) => ({ t: p.t, v: p.cr, now: p.now, label: p.now ? "Now" : fmtDay(p.t) })), fmt: (v) => `#${v}`, what: "big board rank" } : null,
    boardPoints.length ? { key: "pos", label: `${pos} Rank`, points: boardPoints.map((p) => ({ t: p.t, v: p.pr, now: p.now, label: p.now ? "Now" : fmtDay(p.t) })), fmt: (v) => `${pos}${v}`, what: `${pos} rank` } : null,
    inMock.length ? { key: "mock", label: "Weekly Mock", points: mockPts, fmt: (v) => `No. ${v}`, what: "Weekly Mock pick" } : null,
  ].filter(Boolean);
  const [key, setKey] = useState(() => series[0]?.key || "board");
  const [range, setRange] = useState("all");
  const s = series.find((x) => x.key === key) || series[0];
  if (!s) return <Empty>His draft stock chart starts with his first Weekly Mock or big board ranking.</Empty>;
  const allShown = s.points.filter((p) => p.v != null);
  const spanDays = allShown.length > 1 ? (allShown[allShown.length - 1].t - allShown[0].t) / 86400e3 : 0;
  const ranges = RANGES.filter(([, , d]) => d === Infinity || spanDays > d);
  const cut = (RANGES.find((r) => r[0] === range) || RANGES[2])[2];
  const endT = allShown.length ? allShown[allShown.length - 1].t : Date.now();
  const inRange = cut === Infinity ? s.points : s.points.filter((p) => p.t >= endT - cut * 86400e3);
  const pts = inRange.filter((p) => p.v != null);
  const first = pts[0];
  const lastPt = pts[pts.length - 1];
  const moved = first && lastPt && first !== lastPt ? first.v - lastPt.v : 0;
  const tone = moved > 0 ? UP : moved < 0 ? DOWN : BLUE;
  const best = allShown.reduce((b, p) => (b == null || p.v < b ? p.v : b), null);
  const worst = allShown.reduce((b, p) => (b == null || p.v > b ? p.v : b), null);
  const since = first?.label === "Now" ? "now" : first?.label || "";
  const summary = !first || first === lastPt
    ? `${poss(last)} ${s.what} tracking starts ${since} — check back as it moves.`
    : moved > 0 ? `${last} has climbed ${moved} spot${moved === 1 ? "" : "s"} since ${since}: ${s.fmt(first.v)} → ${s.fmt(lastPt.v)}.`
      : moved < 0 ? `${last} has slipped ${-moved} spot${moved === -1 ? "" : "s"} since ${since}: ${s.fmt(first.v)} → ${s.fmt(lastPt.v)}.`
        : `${last} has held at ${s.fmt(lastPt.v)} since ${since}.`;
  const pill = (on) => ({
    border: "none", borderRadius: 999, padding: isMobile ? "7px 10px" : "7px 14px", fontSize: 12, fontWeight: 900, cursor: "pointer", fontFamily: BODY, whiteSpace: "nowrap",
    background: on ? NAVY : "transparent", color: on ? "#fff" : "#3a4352", transition: "background .15s ease",
  });
  return (
    <div style={{ border: `1px solid ${LINE}`, borderRadius: 18, background: "#fff", boxShadow: "0 10px 30px rgba(0,30,70,0.07)", overflow: "hidden" }}>
      <div style={{ padding: isMobile ? "14px 14px 0" : "20px 22px 0" }}>
        <div role="tablist" aria-label="Chart" data-noswipe style={{ display: "inline-flex", gap: 2, padding: 3, borderRadius: 999, background: "#eef2f7", maxWidth: "100%", overflowX: "auto" }}>
          {series.map((x) => (
            <button key={x.key} type="button" role="tab" aria-selected={x.key === s.key} onClick={() => setKey(x.key)} style={pill(x.key === s.key)}>{x.label}</button>
          ))}
        </div>
        <div style={{ marginTop: 14, display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.1em", textTransform: "uppercase", color: MUTED }}>{name} · {s.label}</div>
            <div style={{ marginTop: 4, display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
              <span style={{ ...NUM, fontFamily: HEAD, fontSize: isMobile ? 38 : 48, lineHeight: 1, color: NAVY, letterSpacing: "-0.02em" }}>{lastPt ? s.fmt(lastPt.v) : "—"}</span>
              {first && lastPt && first !== lastPt && (
                <span style={{ ...NUM, fontSize: isMobile ? 14 : 15, fontWeight: 900, color: tone, whiteSpace: "nowrap" }}>
                  {moved > 0 ? "▲" : moved < 0 ? "▼" : "■"} {moved === 0 ? "No change" : `${Math.abs(moved)} spot${Math.abs(moved) === 1 ? "" : "s"}`}
                  <span style={{ color: MUTED, fontWeight: 700 }}> since {since}</span>
                </span>
              )}
            </div>
          </div>
          {!compact && ranges.length > 1 && (
            <div role="group" aria-label="Range" data-noswipe style={{ display: "flex", gap: 2 }}>
              {ranges.map(([k, label]) => (
                <button key={k} type="button" aria-pressed={range === k} onClick={() => setRange(k)} style={{
                  border: "none", borderRadius: 8, padding: "5px 10px", fontSize: 12, fontWeight: 900, cursor: "pointer", fontFamily: BODY,
                  background: range === k ? "#e6edf7" : "transparent", color: range === k ? NAVY : "#8a94a6",
                }}>{label}</button>
              ))}
            </div>
          )}
        </div>
      </div>
      <LineChart key={`${s.key}-${range}`} series={{ ...s, points: inRange }} tone={tone} isMobile={isMobile} branding={branding} compact={compact} />
      {!compact && allShown.length > 2 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", borderTop: `1px solid ${LINE}` }}>
          {[["Best", s.fmt(best)], ["Lowest", s.fmt(worst)], ["Data points", allShown.length]].map(([k, v], i) => (
            <div key={k} style={{ padding: isMobile ? "10px 12px" : "12px 22px", borderLeft: i ? `1px solid ${LINE}` : "none" }}>
              <div style={{ fontSize: 10.5, fontWeight: 900, letterSpacing: "0.1em", textTransform: "uppercase", color: MUTED }}>{k}</div>
              <div style={{ ...NUM, marginTop: 2, fontFamily: HEAD, fontSize: 18, color: NAVY }}>{v}</div>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", padding: isMobile ? "12px 14px 14px" : "14px 22px 18px", borderTop: `1px solid ${LINE}`, background: "#fafbfd" }}>
        <p style={{ margin: 0, flex: 1, minWidth: 200, fontSize: 14, fontWeight: 700, color: "#3a4352", lineHeight: 1.5 }}>{summary}</p>
        {onMore && <button type="button" onClick={onMore} className="wd-hub-btn" style={{ padding: "8px 14px", fontSize: 12, cursor: "pointer" }}>Full chart →</button>}
      </div>
    </div>
  );
}

// Monotone cubic through the points (never overshoots a rank it didn't hit).
function smoothPath(ps) {
  const n = ps.length;
  if (!n) return "";
  if (n === 1) return `M${ps[0].x},${ps[0].y}`;
  const dx = [], m = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = Math.max(0.01, ps[i + 1].x - ps[i].x); m[i] = (ps[i + 1].y - ps[i].y) / dx[i]; }
  const t = [m[0]];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  t[n - 1] = m[n - 2];
  let d = `M${ps[0].x.toFixed(1)},${ps[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${(ps[i].x + h).toFixed(1)},${(ps[i].y + t[i] * h).toFixed(1)} ${(ps[i + 1].x - h).toFixed(1)},${(ps[i + 1].y - t[i + 1] * h).toFixed(1)} ${ps[i + 1].x.toFixed(1)},${ps[i + 1].y.toFixed(1)}`;
  }
  return d;
}

function niceTicks(lo, hi, count = 4) {
  const span = Math.max(1, hi - lo);
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(Math.max(1, Math.round(v)));
  return [...new Set(out)];
}

// Rank 1 is the top. Weeks he wasn't in the mock break the line.
function LineChart({ series, tone, isMobile, branding, compact }) {
  const box = useRef(null);
  const width = useWidth(box) || (isMobile ? 340 : 760);
  const [hover, setHover] = useState(null);
  const H = compact ? (isMobile ? 160 : 180) : isMobile ? 230 : 300;
  const P = { l: isMobile ? 10 : 18, r: 52, t: 24, b: 30 };
  const pts = series.points;
  const vals = pts.map((p) => p.v).filter((v) => v != null);
  const vMin = Math.min(...vals);
  const vMax = Math.max(...vals);
  const padV = Math.max(2, Math.round((vMax - vMin) * 0.18));
  const lo = Math.max(1, vMin - padV);
  const hi = vMax + padV;
  const t0 = pts[0]?.t || 0;
  const t1 = pts[pts.length - 1]?.t || 1;
  const x = (t) => (t1 === t0 ? (P.l + width - P.r) / 2 : P.l + ((t - t0) / (t1 - t0)) * (width - P.l - P.r));
  const y = (v) => P.t + ((v - lo) / Math.max(1, hi - lo)) * (H - P.t - P.b);
  const segs = [];
  let cur = [];
  pts.forEach((p) => { if (p.v == null) { if (cur.length) segs.push(cur); cur = []; } else cur.push(p); });
  if (cur.length) segs.push(cur);
  const xy = (seg) => seg.map((p) => ({ x: x(p.t), y: y(p.v) }));
  const line = (seg) => smoothPath(xy(seg));
  const area = (seg) => `${line(seg)} L${x(seg[seg.length - 1].t).toFixed(1)},${H - P.b} L${x(seg[0].t).toFixed(1)},${H - P.b} Z`;
  const ticks = (() => {
    const t = niceTicks(lo, hi, compact ? 3 : 4);
    const top = Math.ceil(lo);
    return t.length && t[0] - top > (hi - lo) * 0.12 ? [top, ...t] : t.length ? t : [top];
  })();
  const shown = pts.filter((p) => p.v != null);
  const lastPt = shown[shown.length - 1];
  const minGap = isMobile ? 58 : 76;
  const xLabels = (() => {
    if (pts.length < 2) return pts;
    const lastP = pts[pts.length - 1];
    const keep = [pts[0]];
    pts.slice(1, -1).forEach((p) => {
      if (x(p.t) - x(keep[keep.length - 1].t) >= minGap && x(lastP.t) - x(p.t) >= minGap) keep.push(p);
    });
    return [...keep, lastP];
  })();
  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    let best = null;
    shown.forEach((p) => { const d = Math.abs(x(p.t) - px); if (!best || d < best.d) best = { d, p }; });
    setHover(best?.p || null);
  };
  const hp = hover;
  const gid = `hubfill-${series.key}`;
  const logos = series.key === "mock" && !compact && shown.length <= 14;
  const logoOf = (team) => branding[team]?.Logo1 || branding[team]?.LogoDark || "";
  return (
    <div ref={box} data-noswipe style={{ position: "relative", margin: "8px 0 4px" }}>
      <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} role="img"
        aria-label={`${series.label} over time: ${shown.map((p) => `${p.label} ${series.fmt(p.v)}`).join(", ")}`}
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} style={{ display: "block", touchAction: "pan-y" }}>
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={tone} stopOpacity="0.22" />
            <stop offset="70%" stopColor={tone} stopOpacity="0.04" />
            <stop offset="100%" stopColor={tone} stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={P.l} x2={width - P.r} y1={y(v)} y2={y(v)} stroke="#eef1f6" />
            {/* (no axis label where the latest-value tag sits) */}
            {!(lastPt && Math.abs(y(v) - y(lastPt.v)) < 15) && <text x={width - P.r + 10} y={y(v) + 4} textAnchor="start" fontSize="11" fontWeight="700" fill="#9aa3b2" style={NUM}>{series.fmt(v).replace(/^No\. /, "")}</text>}
          </g>
        ))}
        <line x1={P.l} x2={width - P.r} y1={H - P.b} y2={H - P.b} stroke="#dfe4ec" />
        {xLabels.map((p, i) => (
          <text key={p.t} x={x(p.t)} y={H - 9} textAnchor={i === 0 && pts.length > 1 ? "start" : i === xLabels.length - 1 && pts.length > 1 ? "end" : "middle"} fontSize="11" fontWeight="700" fill="#9aa3b2">{p.label}</text>
        ))}
        {segs.map((seg, i) => <path key={`a${i}`} d={area(seg)} fill={`url(#${gid})`} className="wd-hub-fade" />)}
        {segs.map((seg, i) => <path key={`l${i}`} d={line(seg)} pathLength="1" className="wd-hub-draw" fill="none" stroke={tone} strokeWidth={compact ? 2.4 : 2.8} strokeLinejoin="round" strokeLinecap="round" />)}
        {shown.length < 2 && lastPt && <line x1={P.l} x2={width - P.r} y1={y(lastPt.v)} y2={y(lastPt.v)} stroke={tone} strokeWidth="1.5" strokeDasharray="4 5" opacity="0.5" />}
        {logos && shown.map((p) => logoOf(p.team) && (
          <image key={`lg${p.t}`} href={logoOf(p.team)} x={x(p.t) - 10} y={y(p.v) - 30 < 0 ? y(p.v) + 10 : y(p.v) - 30} width="20" height="20" preserveAspectRatio="xMidYMid meet" opacity={hp && hp !== p ? 0.35 : 1} />
        ))}
        {!compact && shown.length <= (isMobile ? 8 : 18) && shown.map((p) => p !== lastPt && <circle key={p.t} cx={x(p.t)} cy={y(p.v)} r="3" fill="#fff" stroke={tone} strokeWidth="2" />)}
        {hp && (
          <g pointerEvents="none">
            <line x1={x(hp.t)} x2={x(hp.t)} y1={P.t - 8} y2={H - P.b} stroke={NAVY} strokeOpacity="0.35" strokeDasharray="3 3" />
            <line x1={P.l} x2={width - P.r} y1={y(hp.v)} y2={y(hp.v)} stroke={NAVY} strokeOpacity="0.15" strokeDasharray="3 3" />
            <circle cx={x(hp.t)} cy={y(hp.v)} r="6" fill="#fff" stroke={tone} strokeWidth="3" />
          </g>
        )}
        {lastPt && (
          <g>
            <circle cx={x(lastPt.t)} cy={y(lastPt.v)} r="12" fill={tone} opacity="0.22" className="wd-hub-ring" />
            <circle cx={x(lastPt.t)} cy={y(lastPt.v)} r="5.5" fill={tone} stroke="#fff" strokeWidth="2.2" />
          </g>
        )}
        {/* The latest value, tagged on the axis like a quote. */}
        {lastPt && (() => {
          const ty = Math.min(Math.max(y(lastPt.v), P.t + 2), H - P.b - 2);
          const text = series.fmt(lastPt.v).replace(/^No\. /, "");
          const w = 12 + text.length * 7.4;
          return (
            <g>
              <path d={`M${width - P.r + 2},${ty} l6,-10 h${w} v20 h-${w} z`} fill={tone} />
              <text x={width - P.r + 8 + w / 2} y={ty + 4} textAnchor="middle" fontSize="11.5" fontWeight="900" fill="#fff" style={NUM}>{text}</text>
            </g>
          );
        })()}
      </svg>
      {hp && (
        <div style={{
          position: "absolute", top: 0, left: Math.min(Math.max(4, x(hp.t) - 74), width - 152), width: 148, pointerEvents: "none",
          background: "#fff", color: INK, borderRadius: 12, padding: "8px 11px", border: `1px solid ${LINE}`, boxShadow: "0 10px 26px rgba(7,13,24,0.16)", fontSize: 12, fontWeight: 800,
          transform: `translateY(${y(hp.v) - 70 < 0 ? y(hp.v) + 16 : y(hp.v) - 66}px)`, transition: "left .08s linear",
        }}>
          <div style={{ color: MUTED, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em" }}>{hp.label === "Now" ? "Today" : hp.label}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3 }}>
            {hp.team && logoOf(hp.team) && <img loading="lazy" src={logoOf(hp.team)} alt="" width={18} height={18} style={{ objectFit: "contain" }} />}
            <span style={{ ...NUM, fontSize: 16, fontFamily: HEAD, color: NAVY }}>{series.fmt(hp.v)}</span>
            {hp.team && <span style={{ color: MUTED }}>{nick(hp.team)}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

// A tiny trend line for the hero's tiles.
function Spark({ values, color }) {
  const v = values.filter((n) => n != null);
  if (v.length < 2) return null;
  const W = 64, H = 24;
  const lo = Math.min(...v), hi = Math.max(...v);
  const ps = v.map((n, i) => ({ x: (i / (v.length - 1)) * (W - 4) + 2, y: hi === lo ? H / 2 : 3 + ((n - lo) / (hi - lo)) * (H - 6) }));
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" style={{ display: "block", flexShrink: 0 }}>
      <path d={smoothPath(ps)} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
      <circle cx={ps[ps.length - 1].x} cy={ps[ps.length - 1].y} r="2.5" fill={color} />
    </svg>
  );
}

// ── Weekly Mock history, newest first ──
function MockHistory({ mock, branding, isMobile, year }) {
  const rows = [...mock].reverse();
  return (
    <ol style={{ listStyle: "none", margin: 0, padding: 0, border: `1px solid ${LINE}`, borderRadius: 14, overflow: "hidden", background: "#fff" }}>
      {rows.map((m, i) => {
        const prev = rows.slice(i + 1).find((r) => r.overall != null);
        const logo = m.team ? branding[m.team]?.Logo1 || branding[m.team]?.LogoDark : "";
        const href = m.latest ? weeklyYearHref(year) : m.mockId ? `/mocks/${m.mockId}/view` : "";
        const body = (
          <>
            <time dateTime={new Date(m.publishedMs).toISOString()} style={{ width: isMobile ? 54 : 110, flexShrink: 0, fontSize: 12, fontWeight: 900, color: MUTED, textTransform: "uppercase", letterSpacing: "0.04em" }}>
              {fmtDay(m.publishedMs, isMobile ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" })}
            </time>
            {m.overall != null ? (
              <>
                <span style={{ ...NUM, width: isMobile ? 74 : 92, flexShrink: 0, whiteSpace: "nowrap", fontFamily: HEAD, fontSize: isMobile ? 17 : 20, color: NAVY }}>No. {m.overall}</span>
                {logo ? <img loading="lazy" src={logo} alt="" width={28} height={28} style={{ width: 28, height: 28, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 28 }} />}
                <span style={{ flex: 1, minWidth: 0, fontWeight: 800, fontSize: isMobile ? 14 : 15, color: INK, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {isMobile ? nick(m.team) : teamName(m.team)}<span style={{ color: MUTED, fontWeight: 700 }}> · Rd {m.round}</span>
                </span>
                {prev ? <Delta from={prev.overall} to={m.overall} small /> : <span style={{ fontSize: 11, fontWeight: 900, color: BLUE }}>FIRST</span>}
              </>
            ) : (
              <span style={{ flex: 1, fontSize: 14, fontWeight: 700, color: "#8a94a6" }}>Not drafted in this mock</span>
            )}
            {m.latest && <span style={{ marginLeft: 6, padding: "2px 7px", borderRadius: 999, background: GOLD, color: "#fff", fontSize: 10, fontWeight: 900, letterSpacing: "0.06em" }}>LATEST</span>}
          </>
        );
        const style = { display: "flex", alignItems: "center", gap: isMobile ? 8 : 12, padding: isMobile ? "11px 12px" : "12px 16px", borderTop: i ? `1px solid ${LINE}` : "none", textDecoration: "none", color: "inherit" };
        return <li key={m.id}>{href ? <Link to={href} className="wd-hub-row" style={style} aria-label={`${fmtDay(m.publishedMs, { month: "long", day: "numeric" })} Weekly Mock Draft`}>{body}</Link> : <div style={style}>{body}</div>}</li>;
      })}
    </ol>
  );
}

// ── Draft Sim: rounds + teams ──
function SimPanel({ sim, last, branding, isMobile, year }) {
  const max = Math.max(...sim.r, 1);
  const teamTotal = sim.t.reduce((t, x) => t + x.n, 0) || 1;
  const stat = (label, value, sub) => (
    <div style={{ padding: isMobile ? "12px 12px" : "14px 16px", background: "#fff", minWidth: 0 }}>
      <div style={{ fontSize: isMobile ? 10 : 10.5, fontWeight: 900, letterSpacing: isMobile ? "0.05em" : "0.1em", textTransform: "uppercase", color: MUTED, whiteSpace: "nowrap" }}>{label}</div>
      <div style={{ ...NUM, marginTop: 3, fontFamily: HEAD, fontSize: isMobile ? 22 : 26, color: NAVY, lineHeight: 1.05 }}>{value}</div>
      {sub && <div style={{ marginTop: 2, fontSize: 12, fontWeight: 700, color: MUTED }}>{sub}</div>}
    </div>
  );
  const top = sim.r.indexOf(max) + 1;
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 1, background: LINE, border: `1px solid ${LINE}`, borderRadius: 14, overflow: "hidden" }}>
        {stat("User picks", sim.n.toLocaleString(), sim.w ? `${sim.w.toLocaleString()} this week` : "")}
        {stat("Median pick", Math.round(sim.med), `Round ${Math.min(7, Math.ceil(sim.med / 32))}`)}
        {stat("Usual range", `${sim.lo}–${sim.hi}`, "middle half of picks")}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 14 }}>
        <div style={{ border: `1px solid ${LINE}`, borderRadius: 14, padding: isMobile ? 14 : 18, background: "#fff" }}>
          <h3 style={{ margin: 0, fontFamily: HEAD, fontSize: 15, textTransform: "uppercase", color: INK }}>The round he goes</h3>
          <p style={{ margin: "4px 0 10px", fontSize: 13, color: MUTED, fontWeight: 600 }}>Most often in round {top} ({Math.round((max / sim.n) * 100)}% of picks).</p>
          <div style={{ display: "grid", gap: 6 }}>
            {sim.r.map((n, i) => n > 0 || i < 3 ? (
              <div key={i} style={{ display: "grid", gridTemplateColumns: "34px 1fr 42px", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 900, color: MUTED }}>Rd {i + 1}</span>
                <span style={{ height: 14, borderRadius: 999, background: "#eef2f7", overflow: "hidden" }}>
                  <span style={{ display: "block", height: "100%", width: `${(n / max) * 100}%`, borderRadius: 999, background: i + 1 === top ? GOLD : "#9fb2cc" }} />
                </span>
                <span style={{ ...NUM, fontSize: 12, fontWeight: 900, color: INK, textAlign: "right" }}>{Math.round((n / sim.n) * 100)}%</span>
              </div>
            ) : null)}
          </div>
        </div>
        <div style={{ border: `1px solid ${LINE}`, borderRadius: 14, padding: isMobile ? 14 : 18, background: "#fff" }}>
          <h3 style={{ margin: 0, fontFamily: HEAD, fontSize: 15, textTransform: "uppercase", color: INK }}>The teams that take him</h3>
          <p style={{ margin: "4px 0 10px", fontSize: 13, color: MUTED, fontWeight: 600 }}>When users draft as these teams and pick {last}.</p>
          <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
            {sim.t.slice(0, 5).map(({ t, n }) => (
              <li key={t} style={{ display: "grid", gridTemplateColumns: "26px 1fr 42px", alignItems: "center", gap: 10 }}>
                {branding[t]?.Logo1 ? <img loading="lazy" src={branding[t].Logo1} alt="" width={26} height={26} style={{ width: 26, height: 26, objectFit: "contain" }} /> : <span />}
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 13.5, fontWeight: 800, color: INK, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{teamName(t)}</span>
                  <span style={{ display: "block", marginTop: 3, height: 6, borderRadius: 999, background: "#eef2f7" }}>
                    <span style={{ display: "block", height: "100%", width: `${(n / teamTotal) * 100}%`, borderRadius: 999, background: branding[t]?.Color1 || BLUE }} />
                  </span>
                </span>
                <span style={{ ...NUM, fontSize: 12, fontWeight: 900, textAlign: "right" }}>{Math.round((n / sim.n) * 100)}%</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <Link to={year === "2027" ? "/draftsim" : `/draftsim/${year}`} className="wd-hub-btn wd-hub-btn--solid" style={{ justifySelf: "start" }}>Draft {last} yourself in the Draft Sim →</Link>
    </div>
  );
}

// ── Timeline ──
const slugify = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function ReportSection({ s, isMobile, first }) {
  return (
    <div style={{ marginTop: first ? 22 : 28 }}>
      {s.heading && <h3 style={{ margin: 0, fontFamily: HEAD, fontSize: isMobile ? 18 : 20, color: BLUE, textTransform: "uppercase", letterSpacing: "0.02em" }}>{s.heading}</h3>}
      {paragraphs(s.text).map((t, j) => <p key={j} style={{ margin: "8px 0 0", fontSize: isMobile ? 16 : 17.5, lineHeight: 1.72, color: "#2f3746" }}>{t}</p>)}
    </div>
  );
}

// His community draft grade (the player page's round grade) with his ranks.
function GradeCard({ stats, pos, year, scouts, isMobile }) {
  const label = gradeLabel(stats.g);
  if (!label) return null;
  const look = gradeLook(label) || {};
  return (
    <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 14 : 20, padding: isMobile ? 14 : "18px 22px", borderRadius: 16, background: `linear-gradient(135deg, ${NAVY}, #13243d)`, color: "#fff" }}>
      <span style={{ flexShrink: 0, width: isMobile ? 62 : 74, height: isMobile ? 62 : 74, borderRadius: 14, display: "grid", placeItems: "center", background: look.bg || BLUE, border: `3px solid ${look.border || "#fff"}`, fontFamily: HEAD, fontSize: isMobile ? 20 : 24 }}>{look.short || "—"}</span>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", color: GOLD }}>Community draft grade</div>
        <div style={{ marginTop: 2, fontFamily: HEAD, fontSize: isMobile ? 22 : 28, lineHeight: 1.1, textTransform: "uppercase" }}>{label}</div>
        <div style={{ marginTop: 4, fontSize: 13, fontWeight: 700, color: "rgba(255,255,255,0.75)" }}>
          {[stats.cr ? `No. ${stats.cr} on the ${year} big board` : "", stats.pr ? `${pos}${stats.pr}` : "", scouts ? `${scouts} scout grade${scouts === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")}
        </div>
      </div>
    </div>
  );
}

// Every trait the community tags him with — strengths and weaknesses side by
// side, a bar for how many scouts said it; the ones written up link down.
function TraitBoard({ tally, picked, last, isMobile }) {
  if (!tally.strengths.length && !tally.weaknesses.length) return null;
  const max = Math.max(1, ...[...tally.strengths, ...tally.weaknesses].map((x) => x.n));
  const written = new Set(picked.map((x) => x.t));
  return (
    <div style={{ marginTop: 26 }}>
      <h3 style={{ margin: 0, fontFamily: HEAD, fontSize: 15, letterSpacing: "0.06em", textTransform: "uppercase", color: INK }}>What the community sees</h3>
      <p style={{ margin: "4px 0 0", fontSize: 13, color: MUTED, fontWeight: 600 }}>Every trait We-Draft.com scouts tag in their {last} evaluations, most-tagged first.</p>
      <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 14 }}>
        {[["Strengths", tally.strengths, UP, "#e8f6ee"], ["Weaknesses", tally.weaknesses, DOWN, "#fdecea"]].map(([label, list, c, bg]) => (
          <div key={label} style={{ border: `1px solid ${LINE}`, borderRadius: 14, overflow: "hidden", background: "#fff" }}>
            <div style={{ padding: "10px 14px", background: bg, color: c, fontSize: 12, fontWeight: 900, letterSpacing: "0.1em", textTransform: "uppercase" }}>{label}</div>
            {!list.length ? <div style={{ padding: "12px 14px", fontSize: 13, fontWeight: 700, color: MUTED }}>None tagged yet.</div> : (
              <ol style={{ listStyle: "none", margin: 0, padding: "6px 0" }}>
                {list.slice(0, 8).map((x) => {
                  const body = (
                    <>
                      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 800, color: INK }}>{x.t}</span>
                        {written.has(x.t) && <span style={{ fontSize: 10.5, fontWeight: 900, color: BLUE, letterSpacing: "0.06em" }}>READ ↓</span>}
                        <span style={{ ...NUM, fontSize: 12, fontWeight: 900, color: MUTED }}>{x.n}</span>
                      </span>
                      <span style={{ display: "block", marginTop: 4, height: 5, borderRadius: 999, background: "#eef2f7" }}>
                        <span style={{ display: "block", height: "100%", width: `${(x.n / max) * 100}%`, borderRadius: 999, background: c }} />
                      </span>
                    </>
                  );
                  const st = { display: "block", padding: "7px 14px", textDecoration: "none" };
                  return <li key={x.t}>{written.has(x.t) ? <a href={`#trait-${slugify(x.t)}`} className="wd-hub-row" style={st}>{body}</a> : <div style={st}>{body}</div>}</li>;
                })}
              </ol>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

const STATUS = {
  done: { label: "Done", color: UP, bg: "#e8f6ee" },
  set: { label: "Invited", color: BLUE, bg: "#e6f0fa" },
  open: { label: "TBA", color: "#8a5a00", bg: "#fff4e0" },
  missed: { label: "Didn't take part", color: "#6b7280", bg: "#f1f3f6" },
  upcoming: { label: "Upcoming", color: NAVY, bg: "#e3e9f2" },
};
const whenText = (e) => e.dateLabel || (e.date ? e.date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Date TBA");

// An event's mark: its logo in a white disc, a school's pro day badge, or a dot.
function EventMarker({ e, badgeFor, size = 44 }) {
  // His school's badge; the generic NFL one once badges have loaded and his
  // school has none.
  const badge = e.proDay ? badgeFor?.(e.proDay) || (badgeFor?.saved ? GENERIC_PRO_DAY : null) : null;
  return (
    <span style={{ width: size, height: size, flexShrink: 0, borderRadius: "50%", background: "#fff", boxShadow: `0 0 0 3px ${e.status === "set" || e.status === "done" ? GOLD : LINE}, 0 2px 6px rgba(0,0,0,0.08)`, display: "grid", placeItems: "center", overflow: "hidden" }}>
      {badge ? <ProDayBadge badge={badge} id={e.key} size={Math.round(size * 0.86)} /> : e.logo ? <img loading="lazy" src={e.logo} alt="" width={size} height={size} style={{ width: "72%", height: "72%", objectFit: "contain" }} />
        : <span style={{ width: 12, height: 12, borderRadius: 999, background: e.own ? BLUE : "#c3cad6" }} />}
    </span>
  );
}

// ── Timeline: his draft season (Admin → Events lists), then how he got here
// — his player page's Career Path (schools, transfers, high school). ──
function Timeline({ items, isMobile, player, espnId, badgeFor, name }) {
  const { rows } = useCareerPath(player, espnId, null);
  // The draft-season rows are above; the path keeps his schools.
  const path = rows.filter((r) => !String(r.key).startsWith("event-") && r.key !== "draft");
  const size = isMobile ? 38 : 44;
  return (
    <>
      <h3 style={{ margin: "0 0 14px", fontFamily: HEAD, fontSize: 15, letterSpacing: "0.06em", textTransform: "uppercase", color: MUTED }}>Draft season</h3>
      <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {items.map((e, i) => {
          const st = STATUS[e.status] || STATUS.upcoming;
          const title = e.to ? <Link to={e.to} style={{ color: INK, textDecoration: "none" }} className="wd-hub-link">{e.title}</Link> : e.title;
          return (
            <li key={e.key} style={{ position: "relative", display: "flex", gap: isMobile ? 12 : 16, alignItems: "flex-start", paddingBottom: i < items.length - 1 ? 18 : 0 }}>
              {i < items.length - 1 && <span aria-hidden="true" style={{ position: "absolute", left: size / 2 - 1.5, top: size / 2, bottom: -size / 2 + 18, width: 3, borderRadius: 2, background: LINE }} />}
              <span style={{ position: "relative", zIndex: 1, display: "flex" }}><EventMarker e={e} badgeFor={badgeFor} size={size} /></span>
              <div style={{ flex: 1, minWidth: 0, paddingTop: 2 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {e.date && !e.dateLabel ? <time dateTime={e.date.toISOString().slice(0, 10)} style={{ fontSize: 12, fontWeight: 900, letterSpacing: "0.04em", textTransform: "uppercase", color: MUTED }}>{whenText(e)}</time>
                    : <span style={{ fontSize: 12, fontWeight: 900, letterSpacing: "0.04em", textTransform: "uppercase", color: MUTED }}>{whenText(e)}</span>}
                  <span style={{ padding: "2px 8px", borderRadius: 999, background: st.bg, color: st.color, fontSize: 10.5, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase" }}>{st.label}</span>
                </div>
                <div style={{ marginTop: 3, fontFamily: HEAD, fontSize: isMobile ? 16 : 17, color: INK }}>{title}</div>
                {e.detail && <p style={{ margin: "2px 0 0", fontSize: 14, fontWeight: 700, color: e.status === "set" || e.status === "done" ? UP : MUTED }}>{e.detail}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      {path.length > 0 && (
        <>
          <h3 style={{ margin: "30px 0 14px", fontFamily: HEAD, fontSize: 15, letterSpacing: "0.06em", textTransform: "uppercase", color: MUTED }}>How {name} got here</h3>
          <div>
            {path.map((r, i) => <CareerStop key={r.key} {...r} isMobile={isMobile} last={i === path.length - 1} />)}
          </div>
        </>
      )}
    </>
  );
}

// ── FAQ (also the FAQPage JSON-LD — answers only from what the page shows) ──
function buildFaq({ player, name, last, year, pos, stats, sim, seniorBowl, draftDay, mockDate }) {
  const out = [];
  if (stats.mock || sim?.n) {
    const parts = [];
    if (stats.mock) parts.push(`In the latest We-Draft.com Weekly Mock Draft${mockDate ? ` (${hubDateLabel(mockDate, { month: "long", day: "numeric", year: "numeric" })})` : ""}, ${last} goes No. ${stats.mock.overall} overall to the ${teamName(stats.mock.team)}.`);
    if (sim?.n) parts.push(`In the Draft Sim, users take him around pick ${Math.round(sim.med)}${sim.t?.length ? `, most often for the ${sim.t.slice(0, 2).map((x) => nick(x.t)).join(" and ")}` : ""}.`);
    out.push({ q: `Where is ${name} projected to be drafted?`, a: parts.join(" ") });
  }
  if (stats.cr) {
    out.push({ q: `What is ${poss(name)} ranking in the ${year} NFL Draft?`, a: `${last} is No. ${stats.cr} on the We-Draft.com community big board${stats.pr ? ` and the No. ${stats.pr} ${pos} in the ${year} class` : ""}.` });
  }
  out.push({
    q: `When is ${name} eligible for the NFL Draft?`,
    a: `${last} is in the ${year} NFL Draft class${player.Declared ? " and has declared for the draft" : ""}.${draftDay && year === "2027" ? ` Round 1 is ${draftDay.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}.` : ""}`,
  });
  if (seniorBowl) {
    const a = seniorBowl.status === "set" || seniorBowl.status === "done"
      ? `Yes — ${last} is on the ${year} Senior Bowl roster${seniorBowl.detail && seniorBowl.detail !== "Invited" ? ` (${seniorBowl.detail})` : ""}.`
      : seniorBowl.status === "missed" ? `No — ${last} didn't take part in the ${year} Senior Bowl.`
        : `No Senior Bowl invite has been announced for ${last} yet. The ${year} Senior Bowl is ${seniorBowl.date ? seniorBowl.date.toLocaleDateString("en-US", { month: "long", day: "numeric" }) : "in late January"}.`;
    out.push({ q: `Is ${name} going to the Senior Bowl?`, a });
  }
  if (player.Height || player.Weight) {
    out.push({ q: `How tall is ${name}?`, a: `${last} is listed at ${[player.Height ? heightText(player.Height) : "", player.Weight ? `${player.Weight} pounds` : ""].filter(Boolean).join(" and ")}.` });
  }
  if (player.HighSchool) {
    out.push({ q: `Where did ${name} go to high school?`, a: `${last} played at ${player.HighSchool} High School${player.RecruitStars ? ` and signed as a ${player.RecruitStars}-star recruit${player.RecruitYear ? ` in the class of ${player.RecruitYear}` : ""}` : ""}.` });
  }
  return out;
}

const HUB_CSS = `
.wd-hub .wd-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.wd-hub-grid { position: absolute; inset: 0; background-image: linear-gradient(rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px); background-size: 32px 32px; mask-image: linear-gradient(180deg, #000 0%, transparent 85%); -webkit-mask-image: linear-gradient(180deg, #000 0%, transparent 85%); pointer-events: none; }
.wd-hub-crumb { color: inherit; text-decoration: none; }
.wd-hub-crumb:hover { color: #fff; text-decoration: underline; }
.wd-hub-pulse { width: 9px; height: 9px; border-radius: 999px; background: #34d399; box-shadow: 0 0 0 0 rgba(52,211,153,0.6); animation: wdHubPulse 2s infinite; }
@keyframes wdHubPulse { 0% { box-shadow: 0 0 0 0 rgba(52,211,153,0.55); } 70% { box-shadow: 0 0 0 9px rgba(52,211,153,0); } 100% { box-shadow: 0 0 0 0 rgba(52,211,153,0); } }
.wd-hub-ring { transform-box: fill-box; transform-origin: center; animation: wdHubRing 2.4s ease-out infinite; }
@keyframes wdHubRing { 0% { transform: scale(0.6); opacity: 0.45; } 100% { transform: scale(1.6); opacity: 0; } }
.wd-hub-btn { display: inline-flex; align-items: center; padding: 10px 16px; border-radius: 999px; border: 2px solid ${NAVY}; color: ${NAVY}; background: #fff; font-family: ${HEAD}; font-size: 13px; text-decoration: none; text-transform: uppercase; letter-spacing: 0.02em; }
.wd-hub-btn--solid { background: ${NAVY}; color: #fff; }
.wd-hub-btn:hover { filter: brightness(1.12); }
.wd-hub-row:hover { background: #f7f9fc; }
.wd-hub-link:hover { color: ${BLUE} !important; text-decoration: underline !important; }
.wd-hub-draw { stroke-dasharray: 1; stroke-dashoffset: 1; animation: wdHubDraw 1.1s cubic-bezier(.4,0,.2,1) forwards; }
@keyframes wdHubDraw { to { stroke-dashoffset: 0; } }
.wd-hub-fade { opacity: 0; animation: wdHubFade .8s .35s ease forwards; }
@keyframes wdHubFade { to { opacity: 1; } }
.wd-hub-rise { animation: wdHubRise .25s ease; }
@keyframes wdHubRise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.wd-hub-tab:hover { color: ${NAVY} !important; }
.wd-hub-more { display: block; width: 100%; padding: 11px 16px; border: none; border-top: 1px solid ${LINE}; background: #fafbfd; color: ${BLUE}; font: 900 13px ${BODY}; text-align: left; text-decoration: none; cursor: pointer; }
.wd-hub-more:hover { background: #f1f5fb; }
@media (prefers-reduced-motion: reduce) { .wd-hub-pulse, .wd-hub-ring, .wd-hub-draw, .wd-hub-fade, .wd-hub-rise { animation: none; stroke-dashoffset: 0; opacity: 1; } }
`;
