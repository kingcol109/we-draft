// src/components/draftSim/SimSetupGuide.jsx
//
// Under the Draft Sim's setup screen (/draftsim, /draftsim/2028 — the New
// Draft tab): what fans draft, so the page has something to read and
// links to follow below the controls (2026-12-15 — the page was ~250
// words with no links to the 32 team pages; the team picker is buttons).
// Everything comes from the community insights doc the Community tab
// reads (compSnapshots/simInsights, utils/draftSim/insights.js — one
// cached read):
//   - the fans' first round (each slot, the player its team's fans take most)
//   - rising this week
//   - every team's sim page (/draftsim/{team}), by division: its first
//     pick and the player its fans take there
// Nothing here changes the setup controls above it. onReady: the doc's in
// (or failed), so the page can tell Prerender.io it's ready.
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { SIM_YEARS, ROUND_CAPS, REDRAFT_YEARS } from "../../utils/draftSim/years";
import { simHeadline } from "../../utils/draftSim/meta";
import { DYNASTY_YEARS } from "../../utils/dynastySim/engine";
import { getSiteSnapshot } from "../../utils/siteSnapshots";
import { SIM_YEAR } from "../../utils/draftSim/data";
import { INSIGHTS_DOC } from "../../utils/draftSim/insights";
import { NFL_DIVISIONS } from "../NFLTeamRail";
import { useSchoolLogos } from "./SimCommunity";
import { RedraftLinks } from "./RedraftGuide";
import {
  GOLD, LINE, MUTED, SOFT, BODY, KIT_CSS, pct, fmt, nameOf, Headshot, PlayerName, Meta, Rising, builtMs, updatedText,
} from "./simKit";

const WD_BLUE = "#0055a5";
const RISERS = 5;

export default function SimSetupGuide({ year, setup, names, isMobile, onReady }) {
  const [doc, setDoc] = useState(undefined);
  useEffect(() => {
    let live = true;
    getSiteSnapshot(INSIGHTS_DOC).then((d) => live && setDoc(d || null)).catch(() => live && setDoc(null));
    return () => { live = false; };
  }, []);
  useEffect(() => { if (doc !== undefined) onReady?.(); }, [doc, onReady]);
  // Older docs have no dark logos on their players: the schools', looked up.
  const schoolLogos = useSchoolLogos(doc?.players && !Object.values(doc.players).some((p) => p.lg) ? doc.players : null);
  const players = useMemo(() => Object.fromEntries(Object.entries(doc?.players || {}).map(([id, p]) => [id, { ...p, lg: p.lg || schoolLogos[p.s] || "" }])), [doc, schoolLogos]);

  const branding = setup?.branding || {};
  const yearPath = year === SIM_YEAR ? "" : `/${year}`;
  const hubPath = (t) => `/draftsim${yearPath}/${t.toLowerCase()}`;
  const logo = (t) => branding[t]?.LogoDark || branding[t]?.Logo1 || "";
  // This week's, else all time's (a quiet week for the 2028 class).
  const cls = doc?.years?.[year];
  const period = cls?.week?.firstRound?.length ? "week" : "all";
  const y = cls?.[period];
  const firstRound = y?.firstRound || [];
  const risers = (cls?.risers || []).slice(0, RISERS);
  // Each team's first pick in the setup's order (this class's).
  const firstPickOf = useMemo(() => {
    const out = {};
    (setup?.order || []).forEach((p) => { const t = p.Traded || p.Team; if (t && (!out[t] || p.Pick < out[t])) out[t] = p.Pick; });
    return out;
  }, [setup]);
  if (doc === undefined) return null;
  const updated = updatedText(builtMs(doc?.builtAt));

  return (
    <div style={{ fontFamily: BODY, color: "#fff", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: isMobile ? 14 : 18, marginTop: isMobile ? 22 : 30, paddingBottom: 30 }}>
      <style>{KIT_CSS}</style>

      {firstRound.length > 0 && (
        <section className="tsh-card">
          <div className="tsh-kick">What fans draft{period === "week" ? " this week" : ""}{updated ? ` · ${updated}` : ""}</div>
          <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 6 }}>The fans&apos; {year} first round</h2>
          <p style={{ color: SOFT, fontSize: 14, lineHeight: 1.5, margin: "0 0 10px" }}>
            Every mock draft run in the simulator, added up: at each pick, the player that team&apos;s fans take most.
          </p>
          {firstRound.map((p) => {
            const team = p.team;
            const pl = players[p.id];
            return (
              <div key={p.overall} className="tsh-row" style={{ borderTop: `1px solid ${LINE}`, borderRadius: 0, gap: isMobile ? 8 : 14 }}>
                <span style={{ width: isMobile ? 26 : 34, flexShrink: 0, fontFamily: "'Bebas Neue', 'Arial Black', Arial, sans-serif", fontSize: isMobile ? 24 : 30, lineHeight: 1, color: p.overall <= 10 ? GOLD : "#fff" }}>{p.overall}</span>
                {team && (logo(team)
                  ? <Link to={hubPath(team)} title={`${names.teamName(team)} mock draft simulator`} style={{ flexShrink: 0 }}><img src={logo(team)} alt={names.teamName(team)} style={{ width: isMobile ? 26 : 32, height: isMobile ? 26 : 32, objectFit: "contain", display: "block" }} /></Link>
                  : <span style={{ width: 32, flexShrink: 0 }} />)}
                <Headshot pl={pl} size={isMobile ? 44 : 52} />
                <div style={{ flex: 1, minWidth: 0 }}><PlayerName pl={pl} size={isMobile ? 14 : 15.5} /><Meta pl={pl} school={!isMobile} /></div>
                <div style={{ textAlign: "right", flexShrink: 0 }} title={team ? `${p.n} of the ${names.nickname(team)}' ${p.of} first-round picks` : `${p.n} of ${p.of} picks`}>
                  <div style={{ fontWeight: 900, fontSize: 15 }}>{pct(p.n, p.of)}%</div>
                  <div style={{ color: MUTED, fontSize: 10.5, fontWeight: 700, whiteSpace: "nowrap" }}>of their picks</div>
                </div>
              </div>
            );
          })}
          <Link to="/draftsim/community" style={{ display: "inline-block", marginTop: 12, color: GOLD, fontWeight: 900, fontSize: 13.5, textDecoration: "none" }}>See everything fans draft →</Link>
        </section>
      )}

      {risers.length > 0 && (
        <Rising risers={risers} players={players} sub="The players fans are taking more and more" accent={GOLD} c1={WD_BLUE}
          teamLogo={(r) => (r.t ? logo(r.t) : "")} />
      )}

      <section className="tsh-card">
        <div className="tsh-kick">32 team pages</div>
        <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 6 }}>{year} mock draft simulator by team</h2>
        <p style={{ color: SOFT, fontSize: 14, lineHeight: 1.5, margin: "0 0 6px" }}>
          Each team&apos;s page has what its fans draft: their pick at every slot, their 7-round mock and the positions they go after.
        </p>
        {NFL_DIVISIONS.map(([division, abbrs]) => (
          <div key={division}>
            <h3 style={{ margin: "14px 0 4px", fontSize: 10.5, fontWeight: 900, color: "#5d6c86", letterSpacing: ".14em", textTransform: "uppercase" }}>{division}</h3>
            {abbrs.map((t) => {
              const fans = (y?.teamMocks?.[t] || []).find((m) => m.id);
              const pl = fans ? players[fans.id] : null;
              const first = firstPickOf[t];
              return (
                <Link key={t} to={hubPath(t)} className="tsh-row" style={{ borderTop: `1px solid ${LINE}`, borderRadius: 0, gap: 12, textDecoration: "none", color: "#fff" }}>
                  {logo(t) ? <img src={logo(t)} alt="" style={{ width: 30, height: 30, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 30, flexShrink: 0, fontSize: 10, fontWeight: 900 }}>{t}</span>}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 900, fontSize: 14.5 }}>{names.teamName(t)} mock draft simulator</div>
                    <div style={{ color: MUTED, fontSize: 12.5, fontWeight: 700, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {[first ? `First pick No. ${first}` : null, pl ? `fans take ${nameOf(pl)} at No. ${fans.overall}` : null].filter(Boolean).join(" · ") || "No picks yet"}
                    </div>
                  </div>
                  <span style={{ color: GOLD, fontWeight: 900, flexShrink: 0 }} aria-hidden>›</span>
                </Link>
              );
            })}
          </div>
        ))}
        {doc?.totals?.week?.sims > 0 && (
          <div style={{ color: MUTED, fontSize: 11.5, fontWeight: 700, marginTop: 12 }}>{fmt(doc.totals.week.sims)} mock drafts run this week.</div>
        )}
      </section>

      {/* Links, not the setup's year buttons, so each re-draft page can be found. */}
      <section className="tsh-card">
        <div className="tsh-kick">Past drafts</div>
        <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 6 }}>Re-draft a past NFL Draft</h2>
        <p style={{ color: SOFT, fontSize: 14, lineHeight: 1.5, margin: "0 0 12px" }}>
          Go back to any draft since {REDRAFT_YEARS[REDRAFT_YEARS.length - 1]} and do it over: the real order, the real class, and every pick checked against what really happened.
        </p>
        <RedraftLinks />
      </section>

      <SimAbout year={year} />
    </div>
  );
}

// What the simulator is and the questions people search (user, 2026-12-21
// SEO pass, Ahrefs: "free", "with trades", "with grades", "7 rounds"), in
// text crawlers read, plus the FAQ as structured data. Everything it says
// must stay true of the sim: guests can draft (only My Board needs an
// account), trades both ways, a grade on every pick and the class, rounds
// from ROUND_CAPS.
export function simFaq(year) {
  const rounds = ROUND_CAPS[year] || 7;
  const roundsText = rounds === 7 ? "all 7 rounds" : `${rounds} rounds`;
  return [
    ["Is the mock draft simulator free?", "Yes. It's free and you don't need an account to draft. Sign in to draft off your own big board and track your drafts on your sim profile."],
    ["Can you make trades in the mock draft simulator?", "Yes. Trade picks with other teams while you're on the clock, and the CPU teams make trades of their own (you can turn those off)."],
    [`How many rounds does the ${year} mock draft simulator go?`, `The ${year} class drafts ${roundsText}${rounds === 7 ? ", then the UDFA Frenzy for the players who went undrafted" : ""}. You can also stop after fewer rounds.`],
    ["Does the simulator grade my mock draft?", "Yes. In Draft Sim mode a desk of analysts reacts to every pick live, every pick gets a grade, and the results page grades your whole draft class. Mock Draft mode skips the grades so you can post the finished mock."],
    ["Which draft classes can I simulate?", `The ${SIM_YEARS.join(" and ")} NFL Drafts, plus dynasty fantasy rookie drafts for ${DYNASTY_YEARS.join(", ")}. You can also re-draft every NFL Draft from ${REDRAFT_YEARS[REDRAFT_YEARS.length - 1]} to ${REDRAFT_YEARS[0]}.`],
  ];
}

function SimAbout({ year }) {
  const rounds = ROUND_CAPS[year] || 7;
  const faq = simFaq(year);
  const next = SIM_YEARS.find((y) => y !== year);
  const ld = {
    "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };
  const link = { color: GOLD, fontWeight: 800, textDecoration: "none" };
  return (
    <section className="tsh-card">
      <Helmet><script type="application/ld+json">{JSON.stringify(ld)}</script></Helmet>
      <div className="tsh-kick">How it works</div>
      <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 8 }}>About the {simHeadline(year)}</h2>
      <p style={{ color: SOFT, fontSize: 14, lineHeight: 1.6, margin: "0 0 10px" }}>
        We-Draft.com&apos;s NFL mock draft simulator lets you run the {year} NFL Draft yourself, free and with no account needed.
        Draft for one team, several or all 32 through {rounds === 7 ? "all 7 rounds" : `${rounds} rounds`} and make trades, while every other team
        picks the way its front office actually drafts: the community big board, positional value, each staff&apos;s own pick history
        and what fans take in the sim.
      </p>
      <p style={{ color: SOFT, fontSize: 14, lineHeight: 1.6, margin: "0 0 12px" }}>
        A desk of analysts reacts live to every card, every pick gets a grade, and your whole class gets one at the end.
        {next ? <> Looking further ahead? Try the <Link to={`/draftsim/${next}`} style={link}>{simHeadline(next)}</Link>.</> : null}
        {" "}Playing fantasy? Run a <Link to={`/draftsim/dynasty/${DYNASTY_YEARS[0]}`} style={link}>{DYNASTY_YEARS[0]} dynasty rookie mock draft</Link>.
        {" "}Or see <Link to="/draftsim/community" style={link}>what fans draft in the simulator</Link>.
      </p>
      <h3 style={{ margin: "16px 0 2px", fontSize: 15, fontWeight: 900 }}>Mock draft simulator FAQ</h3>
      {faq.map(([q, a]) => (
        <div key={q} style={{ borderTop: `1px solid ${LINE}`, padding: "10px 0" }}>
          <h4 style={{ margin: "0 0 4px", fontSize: 14, fontWeight: 900 }}>{q}</h4>
          <p style={{ margin: 0, color: SOFT, fontSize: 13.5, lineHeight: 1.55 }}>{a}</p>
        </div>
      ))}
    </section>
  );
}
