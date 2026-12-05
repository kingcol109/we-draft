// src/components/terminal/PlayerTabs.jsx — the Scouting Terminal's Info,
// Stats and Community tabs, drawn for the dark terminal (not the player
// page's white cards):
//   InfoPanel       the player page's Info data (PlayerEligibilityInfo.jsx
//                   useCareerPath / playerAnswers, utils/eligibility.js) —
//                   facts, eligibility sentence, career path (dark stops),
//                   In Their Own Words
//   StatsPanel      his ESPN college career, season by season per category
//                   (PlayerEspnStats.js fetchEspnCareer), dark team logos
//   CommunityPanel  everyone's evaluations (utils/scoutTerminal.js
//                   loadCommunity — the player page's math) + the player
//                   page link
import React, { useEffect, useState } from "react";
import { T, Face, GradePill, fmtDate } from "./theme";
import { CareerStop, playerAnswers, useCareerPath } from "../PlayerEligibilityInfo";
import { fetchEspnCareer } from "../PlayerEspnStats";
import { eligibilityInfo } from "../../utils/eligibility";
import { loadCommunity, tsMs } from "../../utils/scoutTerminal";

const H = ({ children, style }) => <div className="st-label" style={{ marginBottom: 12, ...style }}>{children}</div>;

function Fact({ k, v, title }) {
  return (
    <div title={title} style={{ background: T.panel2, borderRadius: 12, padding: "12px 16px", minWidth: 130 }}>
      <div style={{ fontSize: 12, color: T.faint, fontWeight: 600 }}>{k}</div>
      <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4 }}>{v}</div>
    </div>
  );
}

// ── Info ──────────────────────────────────────────────────────────────────
export function InfoPanel({ player, isAdmin, isMobile }) {
  const raw = player.raw || {};
  const { rows, hometown, born, age } = useCareerPath(raw, player.espnId, null);
  const answers = playerAnswers(raw, isAdmin);
  const text = eligibilityInfo(raw);
  const facts = [
    hometown && ["Hometown", hometown],
    player.hs && ["High school", player.hs],
    born?.text && ["Born", born.text],
    age && ["Current age", String(age)],
    born?.rookieAge && ["Rookie age", born.rookieAge, `Age at Week 1 of the ${raw.Eligible} NFL season (Sept. 1)`],
    player.ht && ["Height", player.ht],
    player.wt && ["Weight", `${player.wt} lbs`],
    (raw.RecruitStars || player.stars) && ["Recruiting", `${raw.RecruitStars || player.stars}-star${raw.RecruitRank ? ` · No. ${raw.RecruitRank}` : ""}`],
  ].filter(Boolean);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 980 }}>
      {facts.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          {facts.map(([k, v, t]) => <Fact key={k} k={k} v={v} title={t} />)}
        </div>
      )}
      {text && (
        <div className="st-card">
          <H>College eligibility</H>
          <div style={{ fontSize: 15, lineHeight: 1.65, color: T.text }}>{text}</div>
        </div>
      )}
      {rows.length > 0 && (
        <div className="st-card">
          <H style={{ marginBottom: 16 }}>Career path</H>
          {rows.map((r, i) => <CareerStop key={r.key} {...r} dark isMobile={isMobile} last={i === rows.length - 1} />)}
        </div>
      )}
      {answers.length > 0 && (
        <div className="st-card">
          <H>In his own words</H>
          {answers.map((a, i) => (
            <div key={i} style={{ padding: "12px 0", borderTop: i ? `1px solid ${T.line}` : 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14.5 }}>{a.q}</div>
              <div style={{ color: T.dim, fontSize: 14.5, lineHeight: 1.6, marginTop: 6 }}>“{a.a}”</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Stats ─────────────────────────────────────────────────────────────────
const darkLogo = (t) => {
  const logos = t?.logos || [];
  return (logos.find((l) => (l.rel || []).includes("dark")) || logos[0])?.href || "";
};

export function StatsPanel({ espnId }) {
  const [career, setCareer] = useState(undefined);
  useEffect(() => {
    let live = true;
    setCareer(undefined);
    if (!espnId) { setCareer(null); return undefined; }
    fetchEspnCareer(espnId).then((j) => {
      if (!live) return;
      const cats = (j?.categories || []).filter((c) => c.name !== "scoring" && c.statistics?.length);
      setCareer(cats.length ? { cats, teams: j.teams || {} } : null);
    });
    return () => { live = false; };
  }, [espnId]);

  if (career === undefined) return <div className="st-live" style={{ color: T.dim, padding: 30 }}>Loading stats…</div>;
  if (!career) return <div className="st-card" style={{ color: T.dim }}>No college stats for him yet.</div>;

  const cell = { padding: "10px 12px", textAlign: "right", whiteSpace: "nowrap", fontSize: 14 };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {career.cats.map((c) => {
        const seasons = [...c.statistics].sort((a, b) => (a.season?.year || 0) - (b.season?.year || 0));
        return (
          <div key={c.name} className="st-card" style={{ padding: "16px 8px 8px" }}>
            <H style={{ paddingLeft: 12, marginBottom: 6 }}>{c.displayName}</H>
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", width: "100%" }}>
                <thead>
                  <tr>
                    <th style={{ ...cell, textAlign: "left", fontSize: 12, color: T.faint, fontWeight: 600 }}>Season</th>
                    {(c.labels || []).map((l, i) => <th key={i} title={c.displayNames?.[i] || l} style={{ ...cell, fontSize: 12, color: T.faint, fontWeight: 600 }}>{l}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {seasons.map((s, i) => {
                    const team = career.teams[s.teamSlug];
                    const logo = darkLogo(team);
                    return (
                      <tr key={i} style={{ borderTop: `1px solid ${T.line}` }}>
                        <td style={{ ...cell, textAlign: "left" }}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                            <b>{s.season?.year}</b>
                            {logo && <img src={logo} alt="" style={{ width: 20, height: 20, objectFit: "contain" }} referrerPolicy="no-referrer" />}
                            <span style={{ color: T.dim, fontSize: 13 }}>{team?.abbreviation || ""}</span>
                          </span>
                        </td>
                        {(s.stats || []).map((v, j) => <td key={j} style={cell}>{v}</td>)}
                      </tr>
                    );
                  })}
                  {seasons.length > 1 && c.totals?.length > 0 && (
                    <tr style={{ borderTop: `1px solid ${T.line2}` }}>
                      <td style={{ ...cell, textAlign: "left", color: T.gold, fontWeight: 700 }}>Career</td>
                      {c.totals.map((v, j) => <td key={j} style={{ ...cell, fontWeight: 700 }}>{v}</td>)}
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Community ─────────────────────────────────────────────────────────────
function Bars({ items, color, soft }) {
  if (!items.length) return <div style={{ color: T.faint, fontSize: 13.5 }}>None yet.</div>;
  return items.map((x) => (
    <div key={x.term} style={{ marginBottom: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, marginBottom: 5 }}>
        <span>{x.term}</span><span style={{ color: T.dim }}>{Math.round(x.pct)}%</span>
      </div>
      <div style={{ height: 6, borderRadius: 6, background: soft }}>
        <div style={{ width: `${Math.max(4, Math.min(100, x.pct))}%`, height: "100%", borderRadius: 6, background: color }} />
      </div>
    </div>
  ));
}

export function CommunityPanel({ player, isClean, showPageLink }) {
  const [sum, setSum] = useState(undefined);
  useEffect(() => {
    let live = true;
    setSum(undefined);
    loadCommunity(player.id, player.raw?.Eligible, isClean).then((s) => { if (live) setSum(s); }).catch(() => { if (live) setSum(null); });
    return () => { live = false; };
  }, [player.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const link = showPageLink && player.slug && (
    <a href={`/player/${player.slug}`} target="_blank" rel="noopener noreferrer" className="st-btn">Player page ↗</a>
  );
  if (sum === undefined) return <div className="st-live" style={{ color: T.dim, padding: 30 }}>Loading the community…</div>;
  if (!sum) return <div className="st-card" style={{ color: T.dim }}>Couldn't load community evaluations. {link}</div>;

  const spread = Object.entries(sum.spread).sort((a, b) => b[1] - a[1]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 1000 }}>
      <div className="st-card" style={{ display: "flex", alignItems: "center", gap: 22, flexWrap: "wrap" }}>
        <div>
          <div className="st-label">Community grade</div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 8 }}>
            {sum.label ? <GradePill grade={sum.label} /> : <span style={{ color: T.faint }}>–</span>}
            <span style={{ fontFamily: T.head, fontSize: 30, letterSpacing: ".02em" }}>{sum.label || "Not graded yet"}</span>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <Fact k="Evaluations" v={sum.count} />
          <Fact k="Grades that count" v={sum.graded} />
        </div>
        <div style={{ flex: 1 }} />
        {link}
      </div>

      {spread.length > 0 && (
        <div className="st-card">
          <H>How he's graded</H>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {spread.map(([g, n]) => (
              <span key={g} style={{ display: "inline-flex", alignItems: "center", gap: 8, background: T.panel2, borderRadius: 10, padding: "6px 10px 6px 6px", fontSize: 13.5 }}>
                <GradePill grade={g} size="sm" /><span style={{ color: T.dim }}>{n}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 14 }}>
        <div className="st-card"><H style={{ color: T.str }}>Strengths</H><Bars items={sum.strengths} color={T.str} soft={T.strSoft} /></div>
        <div className="st-card"><H style={{ color: T.weak }}>Weaknesses</H><Bars items={sum.weaknesses} color={T.weak} soft={T.weakSoft} /></div>
      </div>

      {sum.fits.length > 0 && (
        <div className="st-card">
          <H>NFL fits</H>
          {sum.fits.map((f) => (
            <div key={f.team} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderTop: `1px solid ${T.line}`, fontSize: 14 }}>
              <span>{f.team}</span><span style={{ color: T.dim }}>{f.n}</span>
            </div>
          ))}
        </div>
      )}

      <div className="st-card">
        <H>Public evaluations{sum.feed.length ? ` · ${sum.feed.length}` : ""}</H>
        {sum.feed.length === 0 && <div style={{ color: T.faint, fontSize: 13.5 }}>Nobody has written one publicly yet.</div>}
        {sum.feed.map((e) => (
          <div key={e.id} style={{ padding: "14px 0", borderTop: `1px solid ${T.line}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Face name={e.username} size={30} />
              <b style={{ fontSize: 14 }}>{e.username}</b>
              {e.verified && <span style={{ fontSize: 11, fontWeight: 700, color: T.gold, background: T.goldSoft, borderRadius: 999, padding: "2px 8px" }}>Verified</span>}
              {e.grade && <GradePill grade={e.grade} size="sm" />}
              <div style={{ flex: 1 }} />
              <span style={{ fontSize: 12.5, color: T.faint }}>{fmtDate(tsMs(e.updatedAt), { month: "short", day: "numeric", year: "numeric" })}</span>
            </div>
            <div style={{ fontSize: 14.5, color: T.dim, lineHeight: 1.65, marginTop: 8, whiteSpace: "pre-wrap" }}>{e.evaluation}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
