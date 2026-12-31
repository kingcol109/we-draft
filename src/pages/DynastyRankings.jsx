// src/pages/DynastyRankings.jsx
//
// The dynasty rookie rankings — /dynasty/{year} (2027–2030; user,
// 2026-12-31): the community board for fantasy. A class's QBs, RBs, WRs and
// TEs ranked by community grade × a position weight
// (utils/dynasty/rankings.js) until the admin hand-ranks them (Admin →
// Content → WX → Dynasty), Superflex or 1QB (?format=1qb). No My / Comm
// Grade columns — this season's stats and PPR points instead. A name opens
// his fantasy card (components/dynasty/DynastyPlayerCard.jsx); the link
// itself is his player page, for a new tab and for Google.
//
// /devy is every underclassman, 2028–2030, in one list (user, 2026-12-31),
// for "devy rankings" searches, which peak in May. It's the one the admin
// ranks; each of those classes' pages shows its own players from it. 2030's
// player pages are admin-only (utils/prospectYears.js), so until that class
// is released its names open the fantasy card and link nowhere.
//
// Reads: the class snapshots (compSnapshots/class_{year}_{pos}, cached for
// the session) and config/dynastyRanks; devy also 2029's latest Weekly Mock.
// Stats ship with the site
// (utils/dynasty/stats.json).
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import LoadingSpinner from "../components/LoadingSpinner";
import DynastyPlayerCard from "../components/dynasty/DynastyPlayerCard";
import { BOARD_MODERN_STYLE, formatHeight } from "../components/boardKit";
import { useIsMobile } from "../components/MockDraftKit";
import { isUnreleasedYear, useIsAdmin } from "../utils/prospectYears";
import { loadDynastyList } from "../utils/dynasty/data";
import { DYNASTY_META_YEARS, dynastyPath as dynastySimPath } from "../utils/dynastySim/meta";
import { DEVY, DEVY_YEARS, RECRUIT_GRADE_YEARS, classOf, listOfYear, DYNASTY_RANK_YEARS, DYNASTY_RANK_POSITIONS, FORMATS, MOCK_GRADE_YEARS, STAT_COLS, rankingsOf, statText } from "../utils/dynasty/rankings";
import STATS from "../utils/dynasty/stats.json";

const SITE = "https://we-draft.com";
const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const INK = "#0f1b2d";
const MUTED = "#5b6b84";
const BODY = "Arial, sans-serif";
const PLURAL = { QB: "quarterbacks", RB: "running backs", WR: "wide receivers", TE: "tight ends" };
const POS_COLOR = { QB: "#b3261e", RB: "#15803d", WR: "#0055a5", TE: "#a15c00" };
export const dynastyRankPath = (year) => (year === DEVY ? "/devy" : `/dynasty/${year}`);

export default function DynastyRankings({ devy = false }) {
  const { year } = useParams();
  if (devy || year === DEVY) return devy ? <Rankings key={DEVY} year={DEVY} /> : <Navigate to={dynastyRankPath(DEVY)} replace />;
  if (!DYNASTY_RANK_YEARS.includes(year)) return <Navigate to={dynastyRankPath(DYNASTY_RANK_YEARS[0])} replace />;
  return <Rankings key={year} year={year} />;
}

function Rankings({ year }) {
  const isMobile = useIsMobile();
  const { isAdmin } = useIsAdmin();
  const devy = year === DEVY;
  const list = listOfYear(year);
  const hasPage = (p) => isAdmin || !isUnreleasedYear(p.year);
  const [params, setParams] = useSearchParams();
  const format = params.get("format") === "1qb" ? "1qb" : "sf";
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [pos, setPos] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState({ key: "rank", dir: 1 });
  const [open, setOpen] = useState(null); // a player id
  const contentRef = useRef(null);

  useEffect(() => {
    let live = true;
    window.prerenderReady = false;
    loadDynastyList(list).then((d) => live && setData(d))
      .catch((e) => { console.error("Dynasty rankings load error:", e); if (live) setError(true); })
      .finally(() => { setTimeout(() => { window.prerenderReady = true; }, 0); });
    return () => { live = false; };
  }, [list]);

  const { ranked, unranked } = useMemo(() => {
    if (!data) return { ranked: [], unranked: [] };
    const all = rankingsOf(data, format);
    return list === DEVY && !devy ? classOf(all, year) : all;
  }, [data, format, list, devy, year]);
  // Both formats' ranks, for the card.
  const ranksOf = useMemo(() => {
    if (!data) return {};
    const out = {};
    FORMATS.forEach((f) => (list === DEVY && !devy ? classOf(rankingsOf(data, f.key), year) : rankingsOf(data, f.key)).ranked
      .forEach((p) => { (out[p.id] = out[p.id] || {})[f.key] = { rank: p.rank, posRank: p.posRank, devyRank: p.devyRank }; }));
    return out;
  }, [data, list, devy, year]);

  const setFormat = (key) => setParams((prev) => { const n = new URLSearchParams(prev); if (key === "1qb") n.set("format", "1qb"); else n.delete("format"); return n; }, { replace: true });
  const choosePos = (p) => { setPos(p); setSort({ key: "rank", dir: 1 }); };
  const q = search.trim().toLowerCase();
  const match = (p) => (!pos || p.pos === pos) && (!q || `${p.name} ${p.school}`.toLowerCase().includes(q));
  const cols = pos ? STAT_COLS[pos] : null;
  const valueOf = (p) => (sort.key === "ppr" ? p.ppr : p.stats ? cols?.find((c) => c.key === sort.key)?.get(p.stats) ?? null : null);
  const rows = ranked.filter(match);
  if (sort.key !== "rank") {
    // No stats last, either way.
    rows.sort((a, b) => { const [x, y] = [valueOf(a), valueOf(b)]; return x == null || y == null ? (x == null) - (y == null) || a.rank - b.rank : (x - y) * sort.dir || a.rank - b.rank; });
  } else if (sort.dir < 0) rows.reverse();
  const sortBy = (key, low) => setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: key === "rank" || low ? 1 : -1 }));
  const rest = unranked.filter(match);

  // ── SEO: "{year} dynasty rookie rankings" (Ahrefs, 2026-12-31) ──
  const formatName = FORMATS.find((f) => f.key === format).label;
  const name = devy ? "Devy Rankings" : `${year} Dynasty Rookie Rankings`;
  const title = devy ? "Devy Rankings: Superflex & 1QB, 2028–2030 Classes | We-Draft.com" : `${year} Dynasty Rookie Rankings: Superflex & 1QB | We-Draft.com`;
  const hand = !!data?.hand[format]; // ranked by hand in Admin → Content → WX → Dynasty
  const covers = (years) => years.find((y) => devy || y === year);
  const mockYear = covers(MOCK_GRADE_YEARS);
  const hsYear = covers(RECRUIT_GRADE_YEARS);
  // How the order started, for the intro.
  const fills = [mockYear && `our mock draft fills in for ungraded ${mockYear} players`, hsYear && `${hsYear} players start from their recruiting rankings`].filter(Boolean).join(" and ");
  const startText = hand ? "We start with community grades and what each position is worth in fantasy, then rank the players ourselves."
    : year === hsYear ? "These players are still in high school, so they start from their recruiting rankings, weighted by position."
      : `Every player starts with his community grade, then his position is weighted for fantasy value.${fills ? ` ${fills[0].toUpperCase()}${fills.slice(1)}.` : ""}`;
  const top3 = ranked.slice(0, 3).map((p) => p.name);
  const description = `${devy ? "Devy rankings of the 2028, 2029 and 2030 draft classes" : `${year} dynasty rookie rankings`} for Superflex and 1QB leagues${top3.length ? `, led by ${top3.slice(0, 2).join(", ")} and ${top3[2] || ""}`.replace(/ and $/, "") : ""}: every QB, RB, WR and TE${year === hsYear ? " in the class, before they play a college game" : " with college stats, strengths, weaknesses and the NFL teams drafting them"}.`;
  const url = `${SITE}${dynastyRankPath(year)}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Community Board", item: `${SITE}/community` },
        { "@type": "ListItem", position: 2, name, item: url },
      ] },
      ...(ranked.length ? [{
        "@type": "ItemList", name, url, itemListOrder: "https://schema.org/ItemListOrderAscending", numberOfItems: Math.min(50, ranked.length),
        itemListElement: ranked.slice(0, 50).map((p) => ({ "@type": "ListItem", position: p.rank, name: p.name, ...(isUnreleasedYear(p.year) ? {} : { url: `${SITE}/player/${p.slug}` }) })),
      }] : []),
    ],
  };
  const openPlayer = open && data ? data.players.find((p) => p.id === open) : null;
  const pill = (on) => ({ padding: isMobile ? "7px 13px" : "8px 18px", fontFamily: "inherit", fontSize: isMobile ? 12 : 14, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.04em", cursor: "pointer", whiteSpace: "nowrap", textDecoration: "none", display: "inline-block" });

  return (
    <div className="wdb">
      <style>{BOARD_MODERN_STYLE}</style>
      <Helmet>
        <title>{title}</title>
        <meta name="description" content={description} />
        <link rel="canonical" href={url} />
        <meta property="og:type" content="website" />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:url" content={url} />
        <meta property="og:site_name" content="We-Draft.com" />
        <meta property="og:image" content={`${SITE}/draftsim-og/default.png`} />
        <meta name="twitter:card" content="summary_large_image" />
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      </Helmet>
      <div ref={contentRef} className="wd-content" style={{ maxWidth: 1000, margin: "0 auto", padding: isMobile ? "10px 10px 60px" : "16px 24px 60px", fontFamily: "'Arial Black', Arial, sans-serif", color: INK }}>
        <div className="wdb-hero" style={{ background: BLUE, borderRadius: 16, padding: isMobile ? "14px 12px" : "18px 20px", textAlign: "center", color: "#fff" }}>
          <h1 style={{ margin: 0, fontSize: isMobile ? 22 : 36, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.02em", lineHeight: 1.05 }}>{devy ? <>Devy <span style={{ color: GOLD }}>Rankings</span></> : <>{year} Dynasty <span style={{ color: GOLD }}>Rookie Rankings</span></>}</h1>
          <div style={{ marginTop: 6, fontSize: isMobile ? 11 : 13, fontWeight: 700, color: "rgba(255,255,255,0.85)", fontFamily: BODY }}>{devy ? "2028, 2029 and 2030 draft classes" : "QB, RB, WR and TE"} · {formatName} · {hand ? "Ranked by We-Draft.com" : devy ? "Every underclassman in one list" : year === hsYear ? "High school seniors" : mockYear ? "Community grades and our mock draft" : "Built from community grades"}</div>
        </div>

        <div style={{ display: "flex", justifyContent: "center", gap: 8, flexWrap: "wrap", margin: "14px 0 10px" }}>
          {[...DYNASTY_RANK_YEARS, DEVY].map((y) => <Link key={y} to={`${dynastyRankPath(y)}${format === "1qb" ? "?format=1qb" : ""}`} aria-current={y === year ? "page" : undefined} className={`wdb-pill wdb-sel${y === year ? " on" : ""}`} style={pill()}>{y === DEVY ? "Devy" : y}</Link>)}
        </div>

        {ranked.length > 2 && (
          <p style={{ margin: "0 2px 14px", fontFamily: BODY, fontSize: isMobile ? 14 : 15, lineHeight: 1.6, color: "#3a4658" }}>
            {ranked.slice(0, 3).map((p, i) => <span key={p.id}>{["", ", ", " and "][i]}{hasPage(p) ? <Link to={`/player/${p.slug}`} style={{ color: BLUE, fontWeight: 800, textDecoration: "none" }}>{p.name}</Link> : <b>{p.name}</b>}</span>)} {devy ? `are the top players in our ${formatName} devy rankings, which put every underclassman from the 2028, 2029 and 2030 draft classes in one list.` : `lead the ${year} rookie class in ${formatName} dynasty leagues.`} {startText} NFL landing spots aren't part of it before the draft.{list === DEVY && !devy && <> The order comes from our <Link to={dynastyRankPath(DEVY)} style={{ color: BLUE, fontWeight: 800, textDecoration: "none" }}>devy rankings</Link>, which rank 2028, 2029 and 2030 together.</>}
          </p>
        )}

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
          <div role="group" aria-label="League format" style={{ display: "flex", gap: 6 }}>
            {FORMATS.map((f) => <button key={f.key} type="button" aria-pressed={format === f.key} onClick={() => setFormat(f.key)} className={`wdb-pill${format === f.key ? " on" : ""}`} style={pill()}>{f.label}</button>)}
          </div>
          <div role="group" aria-label="Position" style={{ display: "flex", gap: isMobile ? 5 : 6 }}>
            {["", ...DYNASTY_RANK_POSITIONS].map((p) => <button key={p || "all"} type="button" aria-pressed={pos === p} onClick={() => choosePos(p)} className={`wdb-pill wdb-sel${pos === p ? " on" : ""}`} style={pill()}>{p || "All"}</button>)}
          </div>
          <input type="search" className="wdb-input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search player or school" aria-label="Search players" style={{ flex: 1, minWidth: isMobile ? "100%" : 180, boxSizing: "border-box", padding: "9px 12px", fontSize: isMobile ? 16 : 14, fontFamily: BODY }} />
        </div>

        {error ? <div style={{ padding: 40, textAlign: "center", color: MUTED, fontWeight: 800 }}>The rankings didn't load. Refresh to try again.</div>
          : !data ? <LoadingSpinner label="Loading Rankings" size={48} minHeight="320px" />
            : (
              <div className="wdb-card" style={{ overflow: "hidden" }}>
                <div style={{ background: BLUE, color: "#fff", padding: isMobile ? "10px 12px" : "11px 18px", display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ flex: 1, fontSize: isMobile ? 13 : 15, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.05em" }}>{devy ? (pos ? `Devy ${PLURAL[pos]}` : "Devy players") : pos ? `${year} ${PLURAL[pos]}` : `${year} rookies`}</span>
                  <span style={{ fontSize: 12, fontWeight: 700, fontFamily: BODY, color: "rgba(255,255,255,0.85)" }}>{STATS.season} stats</span>
                </div>
                {!isMobile && <HeadRow cols={cols} sort={sort} sortBy={sortBy} />}
                {rows.map((p) => <Row key={p.id} p={p} showYear={devy} link={hasPage(p)} cols={cols} isMobile={isMobile} onOpen={() => setOpen(p.id)} />)}
                {!rows.length && !rest.length && <div style={{ padding: 30, textAlign: "center", color: MUTED, fontFamily: BODY, fontWeight: 700 }}>No players match.</div>}
                {rest.length > 0 && (
                  <>
                    <div style={{ padding: isMobile ? "10px 12px" : "10px 18px", background: "#f7f9fc", borderTop: "1px solid #e3e8ef", fontFamily: BODY, fontSize: 13, color: MUTED }}><b style={{ color: INK }}>Not ranked yet.</b> These players need a community grade first. You can grade them from their player pages.</div>
                    {rest.map((p) => <Row key={p.id} p={p} showYear={devy} link={hasPage(p)} cols={cols} isMobile={isMobile} onOpen={() => setOpen(p.id)} />)}
                  </>
                )}
              </div>
            )}

        <section style={{ marginTop: 22, padding: isMobile ? "16px 14px" : "18px 22px", borderRadius: 14, background: "#fff", border: "1px solid #e3e8ef", fontFamily: BODY, fontSize: 15, lineHeight: 1.6, color: "#3a4658" }}>
          <h2 style={{ margin: "0 0 6px", fontFamily: "'Arial Black', Arial, sans-serif", fontSize: isMobile ? 17 : 20, fontWeight: 900, color: BLUE, textTransform: "uppercase" }}>How these rankings work</h2>
          {devy && <p style={{ margin: "0 0 10px" }}>Devy is short for developmental. In a devy league you draft college players before they reach the NFL and keep their rights until they do. When two players rate the same, the one who gets to the NFL sooner ranks higher.</p>}
          Fans grade every prospect on We-Draft.com. We turn each player's community grade into points and weight them by position. In Superflex, quarterbacks keep their full value. In 1QB leagues they drop, because most teams only start one. Running backs and receivers get a small bump, and tight ends a small cut, since they take longest to help a fantasy team. {fills && `${fills[0].toUpperCase()}${fills.slice(1)}. `}PPR points count a point per catch and four per passing touchdown, without fumbles.{hand && " That gives us a starting order, and then we rank the players by hand."}
          <div style={{ marginTop: 14 }}>
            {(devy ? DEVY_YEARS : [year]).filter((y) => DYNASTY_META_YEARS.includes(y)).map((y) => <Link key={y} to={dynastySimPath(y)} style={{ display: "inline-block", margin: "0 8px 8px 0", padding: "11px 20px", borderRadius: 999, background: GOLD, color: INK, fontWeight: 900, fontSize: 14, textDecoration: "none", fontFamily: "'Arial Black', Arial, sans-serif" }}>Run a {y} dynasty mock draft →</Link>)}
          </div>
        </section>
      </div>
      {openPlayer && <DynastyPlayerCard p={openPlayer} hasPage={hasPage(openPlayer)} year={openPlayer.year} rankName={devy ? "devy rank" : "rank"} season={STATS.season} ranks={ranksOf[openPlayer.id]} format={format} isMobile={isMobile} onClose={() => setOpen(null)} />}
    </div>
  );
}

// Rank · position rank · logo · player · his stats · PPR points. With one
// position picked the stats are sortable columns; with every position each
// stat carries its own label.
const grid = (cols) => `44px 58px 38px minmax(150px, 1fr) ${cols ? cols.map(() => "68px").join(" ") : "392px"} 62px`;
function HeadRow({ cols, sort, sortBy }) {
  const head = (key, label, title, low, align = "center") => (
    <button key={key} type="button" title={title} aria-pressed={sort.key === key} onClick={() => sortBy(key, low)} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit", fontWeight: 900, textTransform: "uppercase", textAlign: align, whiteSpace: "nowrap" }}>
      {label}{sort.key === key ? (sort.dir > 0 ? " ▲" : " ▼") : ""}
    </button>
  );
  const plain = (t) => <span style={{ fontSize: 12, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", color: MUTED }}>{t}</span>;
  return (
    <div className="wdb-colhead" style={{ display: "grid", gridTemplateColumns: grid(cols), gap: 10, alignItems: "center" }}>
      {head("rank", "Rk", "Dynasty rank", true)}
      <span style={{ textAlign: "center" }}>{plain("Pos")}</span><span />
      {plain("Player")}
      {cols ? cols.map((c) => <span key={c.key} style={{ textAlign: "center", fontSize: 11 }}>{head(c.key, c.label, c.title, c.low)}</span>) : <span style={{ textAlign: "center" }}>{plain("Stats")}</span>}
      {head("ppr", "PPR", "PPR points this season", false)}
    </div>
  );
}

function Row({ p, showYear, link, cols, isMobile, onOpen }) {
  const size = [p.height ? formatHeight(p.height) : "", p.weight ? `${p.weight} lbs` : ""].filter(Boolean).join(", ");
  const stats = p.stats ? STAT_COLS[p.pos].map((c) => ({ ...c, v: c.get(p.stats) })) : null;
  const nameLook = { display: "block", color: BLUE, fontSize: 16, fontWeight: 900, lineHeight: 1.2, textDecoration: "none", overflowWrap: "anywhere" };
  const name = !link ? <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(); }} style={{ ...nameLook, background: "none", border: "none", padding: 0, textAlign: "left", fontFamily: "inherit", cursor: "pointer" }}>{p.name}</button> : (
    <Link to={`/player/${p.slug}`} onClick={(e) => { if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); e.stopPropagation(); onOpen(); }}
      style={nameLook}>{p.name}</Link>
  );
  const chip = <span style={{ display: "inline-block", minWidth: 40, boxSizing: "border-box", textAlign: "center", padding: "3px 6px", borderRadius: 6, background: POS_COLOR[p.pos], color: "#fff", fontSize: 12, fontWeight: 900 }}>{p.pos}{p.posRank || ""}</span>;
  const rank = <span style={{ textAlign: "center", fontSize: isMobile ? 17 : 19, fontWeight: 900, color: p.rank ? INK : "#b0b8c4", fontVariantNumeric: "tabular-nums" }}>{p.rank || "–"}</span>;
  const logo = p.logo ? <img src={p.logo} alt="" loading="lazy" style={{ width: 32, height: 32, objectFit: "contain", justifySelf: "center" }} /> : <span />;
  if (isMobile) {
    return (
      <div className="wdb-row" onClick={onOpen} style={{ display: "grid", gridTemplateColumns: "28px 32px minmax(0, 1fr) auto", gap: 9, alignItems: "center", padding: "10px 12px", cursor: "pointer" }}>
        {rank}{logo}
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>{chip}<div style={{ minWidth: 0 }}>{name}</div></div>
          <div style={{ marginTop: 3, fontFamily: BODY, fontSize: 12, fontWeight: 700, color: MUTED }}>{[p.school, showYear ? p.year : "", size].filter(Boolean).join(" · ")}</div>
          {!stats && RECRUIT_GRADE_YEARS.includes(p.year) && <div style={{ marginTop: 3, fontFamily: BODY, fontSize: 12, fontWeight: 700, color: INK }}>High school senior</div>}
          {stats && <div style={{ marginTop: 3, fontFamily: BODY, fontSize: 12, fontWeight: 700, color: INK, lineHeight: 1.45 }}>{stats.map((c, i) => <span key={c.key} style={{ whiteSpace: "nowrap" }}>{i ? " · " : ""}{statText(c.v)} {c.label}</span>).reduce((a, x) => [...a, x, " "], [])}</div>}
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 17, fontWeight: 900, color: BLUE }}>{statText(p.ppr)}</div>
          <div style={{ fontSize: 10, fontWeight: 900, color: MUTED }}>PPR</div>
        </div>
      </div>
    );
  }
  return (
    <div className="wdb-row" onClick={onOpen} style={{ display: "grid", gridTemplateColumns: grid(cols), gap: 10, alignItems: "center", padding: "10px 20px", cursor: "pointer" }}
      onMouseEnter={(e) => { e.currentTarget.style.background = "#f3f8ff"; }} onMouseLeave={(e) => { e.currentTarget.style.background = ""; }}>
      {rank}<span style={{ textAlign: "center" }}>{chip}</span>{logo}
      <div style={{ minWidth: 0 }}>{name}<div style={{ marginTop: 2, fontFamily: BODY, fontSize: 12, fontWeight: 700, color: MUTED }}>{[p.school, showYear ? p.year : "", size].filter(Boolean).join(" · ")}</div></div>
      {cols ? cols.map((c, i) => <span key={c.key} style={{ textAlign: "center", fontSize: 15, fontWeight: 800, fontFamily: BODY, fontVariantNumeric: "tabular-nums" }}>{stats ? statText(stats[i].v) : "—"}</span>)
        : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 4 }}>
            {stats ? stats.map((c) => (
              <div key={c.key} title={c.title} style={{ textAlign: "center" }}>
                <div style={{ fontSize: 15, fontWeight: 800, fontFamily: BODY, fontVariantNumeric: "tabular-nums" }}>{statText(c.v)}</div>
                <div style={{ fontSize: 10, fontWeight: 700, color: MUTED, fontFamily: BODY, textTransform: "uppercase", whiteSpace: "nowrap" }}>{c.label}</div>
              </div>
            )) : <span style={{ gridColumn: "1 / -1", textAlign: "center", fontFamily: BODY, fontSize: 13, color: MUTED }}>{RECRUIT_GRADE_YEARS.includes(p.year) ? "High school senior" : `No ${STATS.season} stats`}</span>}
          </div>
        )}
      <span style={{ textAlign: "center", fontSize: 18, fontWeight: 900, color: BLUE, fontVariantNumeric: "tabular-nums" }}>{statText(p.ppr)}</span>
    </div>
  );
}
