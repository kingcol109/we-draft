// src/components/events/SeniorBowlPerformances.jsx
//
// /events/senior-bowl/{year}/performances — the Senior Bowl Top Performers
// (utils/seniorBowlPerf.js), the Senior Bowl page's "Top Performers" tab
// (pages/EventPage.jsx renders it under the event's hero and tabs, and
// leaves the SEO to it). WX content, laid out like the Draft Risers
// (pages/Risers.jsx): one ranked list, one row per player — rank, his
// headshot with his school's logo as the mock pages show it (user,
// 2026-12-31: headshots here, no action shots), name, school, his team, the
// days he stood out, the admin's write-up. A past edition
// (/performances/2027-01-27) shows the list as published that day, noindex.
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "../../firebase";
import { useSchools } from "../DraftArchiveList";
import { loadPhotosDoc } from "../../utils/photoDocs";
import { playerHref, schoolHref, eventPath } from "../../utils/events";
import {
  SBP_DOC, SBP_EDITIONS, SBP_THEME, sbpDays, perfRanked, performancesPath,
  isPerfEditionDate, perfEditionId, perfEditionPath, perfEditionLabel, perfEditionDate,
} from "../../utils/seniorBowlPerf";

const SITE = "https://we-draft.com";
const BODY = "Arial, sans-serif";
const NAVY = "#0b1a2e";
const T = SBP_THEME;
const SR_ONLY = { position: "absolute", width: 1, height: 1, padding: 0, margin: -1, overflow: "hidden", clip: "rect(0, 0, 0, 0)", whiteSpace: "nowrap", border: 0 };
const nameOf = (r) => `${r.first} ${r.last}`;
// A school color dark enough for white type.
function dark(...cs) {
  for (const c of cs) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(c || "").trim());
    if (m) {
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
      if (0.299 * r + 0.587 * g + 0.114 * b < 160) return `#${m[1]}`;
    }
  }
  return NAVY;
}

export default function SeniorBowlPerformances({ year, edition: editionParam = "", isMobile }) {
  const edition = isPerfEditionDate(editionParam) ? editionParam : "";
  const [data, setData] = useState(undefined);
  const [photos, setPhotos] = useState(undefined);
  const [editions, setEditions] = useState([]);

  useEffect(() => {
    let live = true;
    setData(undefined); setPhotos(undefined);
    // Tests: a stand-in list (as pages/Risers.jsx takes window.__RISERS_TEST__).
    const read = window.__SBP_TEST__ ? Promise.resolve({ exists: () => true, data: () => window.__SBP_TEST__ })
      : edition ? getDoc(doc(db, SBP_EDITIONS, perfEditionId(year, edition))) : getDoc(doc(db, SBP_DOC, String(year)));
    read.then(async (s) => {
      const raw = s.exists() ? s.data() : null;
      const d = raw && edition ? { ...raw, updatedAt: raw.publishedAt } : raw;
      if (!live) return;
      setData(d);
      const ids = [...new Set((d?.players || []).map((r) => r.id).filter(Boolean))];
      const docs = await Promise.all(ids.map((id) => loadPhotosDoc(id).then((p) => [id, p]).catch(() => [id, null])));
      if (!live) return;
      setPhotos(Object.fromEntries(docs));
    }).catch((e) => { console.error("Senior Bowl performers load error:", e); if (live) { setData(null); setPhotos({}); } });
    return () => { live = false; };
  }, [year, edition]);

  useEffect(() => {
    let live = true;
    getDocs(query(collection(db, SBP_EDITIONS), where("year", "==", String(year))))
      .then((snap) => live && setEditions(snap.docs.map((d) => d.data().date).filter(isPerfEditionDate).sort().reverse()))
      .catch(() => live && setEditions([]));
    return () => { live = false; };
  }, [year]);

  // Prerender.io: ready once the list and its photos are in.
  const settled = data !== undefined && photos !== undefined;
  useEffect(() => { if (settled) window.prerenderReady = true; }, [settled]);

  const ordered = useMemo(() => perfRanked(data?.players || []), [data]);
  const schools = useSchools(ordered.map((r) => r.school));

  // ── SEO ──
  const editionName = edition ? perfEditionLabel(edition, { month: "long", day: "numeric", year: "numeric" }) : "";
  const title = edition ? `${year} Senior Bowl Top Performers — ${editionName} Edition` : `${year} Senior Bowl Top Performers: Practice Week Standouts | NFL Draft`;
  const named = ordered.slice(0, 3).map(nameOf);
  const description = ordered.length
    ? `The ${year} Senior Bowl's top performers from practice week and the game in Mobile${named.length ? `, led by ${named.join(", ")}` : ""}: who stood out each day and why it matters for the NFL Draft.`
    : `The ${year} Senior Bowl's top performers from practice week and the game in Mobile, Alabama: who stood out each day and what it means for their NFL Draft stock.`;
  const url = `${SITE}${edition ? perfEditionPath(year, edition) : performancesPath(year)}`;
  const updated = data?.updatedAt?.toDate ? data.updatedAt.toDate() : null;
  const listId = `${url}#performers`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage", "@id": `${url}#webpage`, url, name: title, description, inLanguage: "en-US",
        breadcrumb: { "@id": `${url}#breadcrumb` },
        ...(ordered.length ? { mainEntity: { "@id": listId } } : {}),
        ...(updated ? { dateModified: updated.toISOString() } : {}),
      },
      {
        "@type": "BreadcrumbList", "@id": `${url}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Events", item: `${SITE}/events` },
          { "@type": "ListItem", position: 2, name: `${year} Senior Bowl`, item: `${SITE}${eventPath("senior-bowl", year)}` },
          { "@type": "ListItem", position: 3, name: "Top Performers", item: `${SITE}${performancesPath(year)}` },
          ...(edition ? [{ "@type": "ListItem", position: 4, name: `${editionName} Edition`, item: url }] : []),
        ],
      },
      ...(ordered.length ? [{
        "@type": "ItemList", "@id": listId, name: `${year} Senior Bowl Top Performers`, url,
        itemListOrder: "https://schema.org/ItemListOrderDescending", numberOfItems: ordered.length,
        itemListElement: ordered.map((r, i) => ({
          "@type": "ListItem", position: i + 1, name: nameOf(r),
          ...(playerHref(r) ? { url: `${SITE}${playerHref(r)}` } : {}),
          ...(photos?.[r.id]?.headshot?.url ? { image: photos[r.id].headshot.url } : {}),
        })),
      }] : []),
    ],
  };

  return (
    <>
      <Helmet>
        <title>{title}</title>
        <meta name="description" content={description} />
        <link rel="canonical" href={url} />
        {edition && <meta name="robots" content="noindex, follow" />}
        <meta property="og:type" content="website" />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:url" content={url} />
        <meta property="og:site_name" content="We-Draft.com" />
        <meta property="og:image" content={`${SITE}/logos/senior-bowl.png`} />
        <meta name="twitter:card" content="summary" />
        <meta name="twitter:title" content={title} />
        <meta name="twitter:description" content={description} />
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      </Helmet>

      {edition && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "12px 16px", marginBottom: 14, borderRadius: 12, background: "#fff8e6", border: `1px solid ${T.gold}`, fontFamily: BODY, fontSize: 14, fontWeight: 700, color: "#3a4352" }}>
          <span>You're reading the <strong>{editionName}</strong> edition.</span>
          <Link to={performancesPath(year)} style={{ marginLeft: "auto", color: T.ink, fontWeight: 900, textDecoration: "none", whiteSpace: "nowrap" }}>See the latest →</Link>
        </div>
      )}

      <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap", margin: isMobile ? "0 2px 6px" : "0 0 6px" }}>
        <h2 style={{ margin: 0, fontSize: isMobile ? 22 : 30, fontWeight: 900, color: NAVY, textTransform: "uppercase", lineHeight: 1.05 }}>{year} Senior Bowl Top Performers</h2>
        {(edition || updated) && (
          <span style={{ fontFamily: BODY, fontSize: 12, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: "#7a8597" }}>
            {perfEditionLabel(edition || perfEditionDate(updated))} edition
          </span>
        )}
      </div>
      <p style={{ margin: isMobile ? "0 2px 16px" : "0 0 20px", fontFamily: BODY, fontSize: isMobile ? 15 : 16, lineHeight: 1.6, fontWeight: 600, color: "#3a4352" }}>
        The players who did the most for their draft stock in Mobile — ranked by We-Draft.com and updated through practice week and the game, with the days each one stood out.
      </p>

      {data === undefined ? (
        <div style={{ padding: 40, textAlign: "center", color: "#8a94a6", fontWeight: 800 }}>Loading…</div>
      ) : !ordered.length ? (
        <div style={{ border: `2px dashed ${T.red}44`, background: "#f8fafc", borderRadius: 14, padding: "24px 18px", color: "#5a6475", fontSize: 15, fontWeight: 700, fontFamily: BODY, textAlign: "center" }}>
          Top performers post here during Senior Bowl week — starting with the first day of practice.
        </div>
      ) : (
        <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 12 }}>
          {ordered.map((r, i) => (
            <li key={r.slug || r.id} id={r.slug} style={{ scrollMarginTop: 90 }}>
              <PerfRow r={r} rank={i + 1} headshot={photos?.[r.id]?.headshot?.url || ""} school={schools[r.school]} isMobile={isMobile} />
            </li>
          ))}
        </ol>
      )}

      {editions.length > 1 && (
        <section style={{ marginTop: 28 }}>
          <h2 style={{ margin: 0, fontSize: 12, fontWeight: 900, letterSpacing: "0.1em", color: "#5a6475", textTransform: "uppercase" }}>{year} Top Performers Editions</h2>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
            {editions.map((d, i) => {
              const here = edition ? d === edition : i === 0;
              return (
                <Link key={d} to={i === 0 ? performancesPath(year) : perfEditionPath(year, d)} aria-current={here ? "page" : undefined} style={{
                  padding: "6px 11px", borderRadius: 8, fontFamily: BODY, fontSize: 12, fontWeight: 800, textDecoration: "none",
                  background: here ? T.red : "#fff", color: here ? "#fff" : T.ink, border: "1px solid #ecd0ce",
                }}>{perfEditionLabel(d)}{i === 0 ? " · Latest" : ""}</Link>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}

function TeamChip({ team, big }) {
  if (!team) return null;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", padding: big ? "5px 12px" : "3px 9px", borderRadius: 999, background: T[team] || T.red, color: "#fff", fontSize: big ? 12 : 11, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase" }}>
      {team} Team
    </span>
  );
}
function Days({ r, big }) {
  const days = sbpDays(r);
  if (!days.length) return null;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
      <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", color: "#7a8597", fontFamily: BODY }}>Stood out</span>
      {days.map((d) => (
        <span key={d.key} title={d.long} style={{ padding: big ? "4px 10px" : "3px 8px", borderRadius: 6, background: d.key === "game" ? T.gold : T.tint, color: d.key === "game" ? "#1c1c1c" : T.ink, fontSize: big ? 12 : 11, fontWeight: 900, textTransform: "uppercase" }}>{d.label}</span>
      ))}
    </span>
  );
}
function Note({ note, size = 15 }) {
  if (!note) return null;
  return (
    <div style={{ fontSize: size, lineHeight: 1.6, fontWeight: 600, fontFamily: BODY, color: "#3a4352", borderLeft: `3px solid ${T.red}`, paddingLeft: 12 }}>
      {String(note).split(/\n{2,}/).map((p, i) => <p key={i} style={{ margin: i ? "8px 0 0" : 0 }}>{p}</p>)}
    </div>
  );
}
function NameLink({ r }) {
  const href = playerHref(r);
  return href ? <Link to={href} style={{ color: "inherit", textDecoration: "none" }}>{nameOf(r)}</Link> : <span>{nameOf(r)}</span>;
}

// One row, laid out like a mock pick (ViewMock's PickRow): the rank down the
// side in his school's colors, his headshot with the school's logo on its
// corner (just the logo when there's no headshot), him, then the write-up.
function PerfRow({ r, rank, headshot, school, isMobile }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [headshot]);
  const href = playerHref(r);
  const c1 = dark(school?.Color1, school?.Color2);
  const c2 = school?.Color2 && dark(school.Color2) !== c1 ? school.Color2 : T.gold;
  const logo = school?.Logo1 || "";
  const shot = headshot && !broken;
  const badge = isMobile ? 30 : 40;
  return (
    <article style={{ display: "flex", alignItems: "stretch", overflow: "hidden", borderRadius: 14, background: "#fff", border: "1px solid #e2e7ef", boxShadow: "0 4px 16px rgba(0,30,70,0.06)" }}>
      <div style={{ flexShrink: 0, width: isMobile ? 46 : 80, display: "grid", placeItems: "center", background: `linear-gradient(160deg, ${c1}, ${c1} 70%, ${c2})`, borderRight: `4px solid ${c2}`, color: "#fff", fontSize: isMobile ? 24 : 38, fontWeight: 900, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{rank}</div>
      <div style={{ flex: 1, minWidth: 0, padding: isMobile ? "10px 12px 12px" : "14px 20px", background: `linear-gradient(90deg, #fff 45%, ${c1}1a 100%)`, display: "grid", alignContent: "start", gap: isMobile ? 10 : 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 12 : 18 }}>
          <span style={{ position: "relative", flexShrink: 0, width: isMobile ? 96 : 140, height: isMobile ? 70 : 102, display: "grid", placeItems: "center" }}>
            {shot ? (
              <img src={headshot} alt={nameOf(r)} onError={() => setBroken(true)} loading={rank <= 4 ? "eager" : "lazy"} decoding="async" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", maxWidth: "none", objectFit: "contain", objectPosition: "bottom" }} />
            ) : logo ? <img src={logo} alt="" style={{ width: isMobile ? 60 : 84, height: isMobile ? 60 : 84, objectFit: "contain" }} /> : null}
            {shot && logo && <img src={logo} alt="" style={{ position: "absolute", right: -4, bottom: -4, width: badge, height: badge, maxWidth: "none", boxSizing: "border-box", objectFit: "contain", background: "#fff", borderRadius: "50%", padding: isMobile ? 5 : 6, boxShadow: "0 1px 4px rgba(0,0,0,0.25)" }} />}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 style={{ margin: 0, fontSize: isMobile ? 19 : 30, fontWeight: 900, lineHeight: 1.05, color: "#1c2330", textTransform: "uppercase", overflowWrap: "anywhere" }}>
              <NameLink r={r} /><span style={SR_ONLY}>{[r.pos, r.school].filter(Boolean).length ? ` – ${[r.pos, r.school].filter(Boolean).join(", ")}` : ""}</span>
            </h3>
            <div style={{ marginTop: 4, fontSize: isMobile ? 13 : 15, fontWeight: 800, fontFamily: BODY, color: "#5a6475" }}>
              {r.pos}{r.pos && r.school ? " · " : ""}{r.school && <Link to={schoolHref(r.school)} style={{ color: "inherit", textDecoration: "none" }}>{r.school}</Link>}
            </div>
            {!isMobile && (r.team || sbpDays(r).length > 0) && <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 9 }}><TeamChip team={r.team} big /><Days r={r} big /></div>}
          </div>
          {href && !isMobile && <Link to={href} style={{ alignSelf: "flex-start", padding: "9px 14px", borderRadius: 999, background: c1, color: "#fff", textDecoration: "none", fontSize: 12, fontWeight: 900, letterSpacing: "0.05em", textTransform: "uppercase", whiteSpace: "nowrap" }}>Profile →</Link>}
        </div>
        {isMobile && (r.team || sbpDays(r).length > 0) && <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}><TeamChip team={r.team} /><Days r={r} /></div>}
        <Note note={r.note} size={isMobile ? 15 : 16} />
      </div>
    </article>
  );
}
