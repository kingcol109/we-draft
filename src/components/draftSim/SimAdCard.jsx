// src/components/draftSim/SimAdCard.jsx
//
// The Draft Sim ad at the top of the player page's right column (below the
// live scoreboard when he's playing), and above Videos on the Community
// Board. A prospect in a class the sim drafts gets "Where does {Last} go?"
// and that class's sim; a board for a class the sim drafts gets that class;
// anyone else, the default class. `compact` is the one-line strip the board
// shows on mobile. Imports nothing heavy (years.js, not the sim's data).
// A player in the Transfer Portal gets the Portal Sim instead (user,
// 2026-12-01): "Where does {Last} land?" → /portalsim.
//
// A prospect users have drafted enough (SIM_MIN picks) gets his sim card
// instead (user, 2026-12-11): his average draft position and the three
// teams users take him for most, each logo linking to that team's sim page
// (/draftsim/{team}), over the same Run the Draft Sim button —
// compSnapshots/simPlayers_{year} (utils/draftSim/insights.js
// buildSimPlayers) and _nflBranding.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { SIM_YEAR, SIM_YEARS } from "../../utils/draftSim/years";
import { activePortalSeason } from "../../utils/eligibility";
import { getSiteSnapshot } from "../../utils/siteSnapshots";
import { BEBAS, brightOf, rgba } from "./simKit";

const GOLD = "#f6a21d";
const STYLE = `.wd-sim-ad { transition: transform .15s, box-shadow .15s; } .wd-sim-ad:hover { transform: translateY(-2px); box-shadow: 0 12px 28px rgba(0,0,0,0.28); }`;

const SIM_MIN = 5;
const TEAMS = 3;
const TEAM_SHARE = 15;
// One load a class per visit (the player page re-renders a lot).
const loads = {};
const once = (key, fn) => (loads[key] = loads[key] || fn().catch(() => null));

// His sim summary ({ n, avg, med, lo, hi, t }) and the NFL branding, or null.
function useSimCard(player, year, on) {
  const [card, setCard] = useState(null);
  const id = player?.id;
  useEffect(() => {
    if (!on || !id) return undefined;
    let live = true;
    setCard(null);
    Promise.all([once(`sim_${year}`, () => getSiteSnapshot(`simPlayers_${year}`)), once("branding", () => getSiteSnapshot("_nflBranding"))]).then(([snap, br]) => {
      const me = snap?.players?.[id];
      if (live && me && me.n >= SIM_MIN) setCard({ ...me, branding: br?.teams || {} });
    });
    return () => { live = false; };
  }, [on, id, year]);
  return card;
}

const roundOf = (pick) => Math.min(7, Math.ceil(pick / 32));

export default function SimAdCard({ player, year: classYear, compact }) {
  const want = String(classYear || player?.Eligible || "");
  const year = SIM_YEARS.includes(want) ? want : SIM_YEAR;
  const mine = String(player?.Eligible) === year && player?.Last;
  const to = `/draftsim${year === SIM_YEAR ? "" : `/${year}`}`;
  const sim = useSimCard(player, year, !!mine && !compact && !player?.InPortal);
  const base = {
    display: "block", textDecoration: "none", borderRadius: 14, overflow: "hidden", border: `2px solid ${GOLD}`,
    background: "radial-gradient(400px 160px at 20% -30%, #12305c 0%, #070d18 75%), #070d18", boxShadow: "0 8px 22px rgba(0,0,0,0.18)",
    color: "#fff", fontFamily: "Arial, sans-serif",
  };

  if (player?.InPortal && !compact) {
    const pyear = activePortalSeason();
    return (
      <Link to="/portalsim" className="wd-sim-ad" aria-label={`Run the ${pyear} Transfer Portal Simulator`} style={{ ...base, position: "relative", padding: "16px 16px 14px" }}>
        <style>{STYLE}</style>
        <img src="/logos/transfer-portal-white.svg" alt="" aria-hidden="true" style={{ position: "absolute", right: -26, top: -10, height: 150, opacity: 0.08, transform: "rotate(-8deg)", pointerEvents: "none" }} />
        <span style={{ position: "relative", display: "inline-flex", alignItems: "center", gap: 6, background: "#c8102e", borderRadius: 5, padding: "2px 8px", fontWeight: 900, fontSize: 10, letterSpacing: "0.14em" }}>
          <img src="/logos/transfer-portal-white.svg" alt="" aria-hidden="true" style={{ width: 12, height: 12 }} />PORTAL SIM
        </span>
        <div style={{ position: "relative", fontFamily: "'Arial Black', Arial, sans-serif", fontWeight: 900, fontSize: 20, lineHeight: 1.1, textTransform: "uppercase", margin: "8px 0 6px" }}>
          Where does <span style={{ color: GOLD }}>{player.Last}</span> land?
        </div>
        <div style={{ position: "relative", fontSize: 13, lineHeight: 1.5, color: "rgba(255,255,255,0.82)", marginBottom: 12 }}>
          Take over any FBS program in the {pyear} transfer portal, make NIL offers and try to land him before anyone else does.
        </div>
        <span style={{ position: "relative", display: "block", textAlign: "center", background: GOLD, color: "#fff", borderRadius: 8, padding: "9px 12px", fontWeight: 900, fontSize: 13, letterSpacing: "0.06em", textTransform: "uppercase" }}>
          Run the Portal Sim →
        </span>
      </Link>
    );
  }

  if (compact) {
    return (
      <Link to={to} className="wd-sim-ad" aria-label={`Run the ${year} Mock Draft Simulator`} style={{
        ...base, display: "flex", alignItems: "center", gap: 8, borderRadius: 10, padding: "7px 8px 7px 10px",
      }}>
        <style>{STYLE}</style>
        <span style={{ flexShrink: 0, background: "#c8102e", borderRadius: 4, padding: "2px 6px", fontWeight: 900, fontSize: 9, letterSpacing: "0.12em" }}>DRAFT SIM</span>
        <span style={{ flex: 1, minWidth: 0, fontFamily: "'Arial Black', Arial, sans-serif", fontWeight: 900, fontSize: 13, lineHeight: 1.1, textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {year} Draft <span style={{ color: GOLD }}>Simulator</span>
        </span>
        <span style={{ flexShrink: 0, background: GOLD, color: "#fff", borderRadius: 6, padding: "5px 9px", fontWeight: 900, fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase" }}>
          Draft →
        </span>
      </Link>
    );
  }

  if (sim) return <SimCard player={player} sim={sim} year={year} to={to} base={base} />;

  return (
    <Link to={to} className="wd-sim-ad" aria-label={`Run the ${year} Mock Draft Simulator`} style={{ ...base, padding: "16px 16px 14px" }}>
      <style>{STYLE}</style>
      <span style={{ display: "inline-block", background: "#c8102e", borderRadius: 5, padding: "2px 8px", fontWeight: 900, fontSize: 10, letterSpacing: "0.14em" }}>DRAFT SIM</span>
      <div style={{ fontFamily: "'Arial Black', Arial, sans-serif", fontWeight: 900, fontSize: 20, lineHeight: 1.1, textTransform: "uppercase", margin: "8px 0 6px" }}>
        {mine ? <>Where does <span style={{ color: GOLD }}>{player.Last}</span> go?</> : <>{year} Mock Draft <span style={{ color: GOLD }}>Simulator</span></>}
      </div>
      <div style={{ fontSize: 13, lineHeight: 1.5, color: "rgba(255,255,255,0.82)", marginBottom: 12 }}>
        {mine
          ? `Run the ${year} NFL Draft live — make every pick, trade up for him, and get a grade from the analyst desk.`
          : `Make every pick in the ${year} NFL Draft — trades, a live analyst desk and a grade for your class.`}
      </div>
      <span style={{ display: "block", textAlign: "center", background: GOLD, color: "#fff", borderRadius: 8, padding: "9px 12px", fontWeight: 900, fontSize: 13, letterSpacing: "0.06em", textTransform: "uppercase" }}>
        Run the {year} NFL Mock Draft Simulator →
      </span>
    </Link>
  );
}

const CARD_CSS = `@import url("https://fonts.googleapis.com/css2?family=Bebas+Neue&display=swap");
.wd-simc-team{transition:background .15s,border-color .15s}
.wd-simc-team:hover{background:rgba(255,255,255,.07)!important}
.wd-simc-team:hover .wd-simc-logo{transform:scale(1.08)}
.wd-simc-logo{transition:transform .15s}
.wd-simc-go{transition:filter .15s,transform .15s}
.wd-simc-go:hover{filter:brightness(1.08);transform:translateY(-1px)}
@media (prefers-reduced-motion: reduce){.wd-simc-team:hover .wd-simc-logo,.wd-simc-go:hover{transform:none}}`;

// His sim card: average draft position, his usual range, and the three teams
// users take him for most (logo → that team's sim page).
function SimCard({ player, sim, year, to, base: frame }) {
  // Rounded to a pick (user, 2026-12-11).
  const adp = Math.max(1, Math.round(sim.avg ?? sim.med));
  // The teams that can take him in his range today, as a share of their
  // picks of him — only the real contenders (user, 2026-12-11: "dont feel
  // like you have to fit 3 if data is light. jeremiah smith should just get
  // 1"): the leader, then any with TEAM_SHARE% or more.
  const base = sim.tnN || sim.n;
  const teams = (sim.tn || sim.t || []).map((x) => ({ ...x, share: Math.round((100 * x.n) / base) }))
    .filter((x, i) => i === 0 || x.share >= TEAM_SHARE).slice(0, TEAMS);
  const hub = (abbr) => `/draftsim${year === SIM_YEAR ? "" : `/${year}`}/${abbr.toLowerCase()}`;
  const range = sim.lo != null && sim.hi != null && sim.lo !== sim.hi ? `Usually picks ${sim.lo}–${sim.hi}` : null;
  return (
    <div style={{ ...frame, display: "block", padding: "16px 16px 14px", position: "relative" }}>
      <style>{CARD_CSS}</style>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={{ display: "inline-block", background: "#c8102e", borderRadius: 5, padding: "2px 8px", fontWeight: 900, fontSize: 10, letterSpacing: "0.14em" }}>DRAFT SIM</span>
        <span style={{ fontSize: 10.5, fontWeight: 800, color: "rgba(255,255,255,0.6)", letterSpacing: ".04em" }}>{sim.n.toLocaleString()} fan picks</span>
      </div>
      <div style={{ fontFamily: "'Arial Black', Arial, sans-serif", fontWeight: 900, fontSize: 20, lineHeight: 1.1, textTransform: "uppercase", margin: "8px 0 12px" }}>
        Where does <span style={{ color: GOLD }}>{player.Last}</span> go?
      </div>

      {/* Average draft position */}
      <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "10px 14px", borderRadius: 12, background: "linear-gradient(100deg, rgba(246,162,29,0.16), rgba(246,162,29,0.03))", border: "1px solid rgba(246,162,29,0.35)", marginBottom: 12 }}>
        <div style={{ fontFamily: BEBAS, fontSize: 52, lineHeight: 0.9, color: GOLD, letterSpacing: ".01em" }}>{adp}</div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 900, fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase" }}>Avg draft position</div>
          <div style={{ fontSize: 12.5, color: "rgba(255,255,255,0.75)", marginTop: 3, fontWeight: 700 }}>
            Round {roundOf(adp)}{range ? ` · ${range}` : ""}
          </div>
        </div>
      </div>

      {/* The teams that take him most */}
      {teams.length > 0 && (
        <>
          <div style={{ fontWeight: 900, fontSize: 10.5, letterSpacing: ".14em", textTransform: "uppercase", color: "rgba(255,255,255,0.6)", margin: "0 2px 6px" }}>Fans draft him to</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 14 }}>
            {teams.map(({ t, share }, i) => {
              const b = sim.branding[t] || {};
              const accent = brightOf(b.Color1, b.Color2);
              const name = b.Team || t;
              return (
                <Link key={t} to={hub(t)} className="wd-simc-team" aria-label={`${b.City || ""} ${name} mock draft simulator`.trim()}
                  style={{ position: "relative", display: "flex", alignItems: "center", gap: 10, padding: "7px 10px", borderRadius: 10, textDecoration: "none", color: "#fff", overflow: "hidden",
                    background: `linear-gradient(90deg, ${rgba(accent, 0.22)} 0%, ${rgba(accent, 0.22)} ${share}%, rgba(255,255,255,0.03) ${share}%)`, border: `1px solid ${rgba(accent, 0.35)}` }}>
                  {teams.length > 1 && <span style={{ fontFamily: BEBAS, fontSize: 18, width: 12, color: "rgba(255,255,255,0.55)" }}>{i + 1}</span>}
                  {b.LogoDark || b.Logo1
                    ? <img className="wd-simc-logo" src={b.LogoDark || b.Logo1} alt="" style={{ width: 30, height: 30, objectFit: "contain", flexShrink: 0, filter: "drop-shadow(0 2px 6px rgba(0,0,0,.45))" }} />
                    : <span style={{ width: 30, fontWeight: 900, fontSize: 11 }}>{t}</span>}
                  <span style={{ flex: 1, minWidth: 0, fontWeight: 900, fontSize: 13.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
                  <span style={{ fontFamily: BEBAS, fontSize: 22, lineHeight: 1 }}>{share}<span style={{ fontSize: 13, opacity: 0.75 }}>%</span></span>
                </Link>
              );
            })}
          </div>
        </>
      )}

      <Link to={to} className="wd-simc-go" aria-label={`Run the ${year} Mock Draft Simulator`}
        style={{ display: "block", textAlign: "center", background: GOLD, color: "#fff", borderRadius: 8, padding: "9px 12px", fontWeight: 900, fontSize: 13, letterSpacing: "0.06em", textTransform: "uppercase", textDecoration: "none", boxShadow: "0 6px 18px rgba(246,162,29,0.3)" }}>
        Run the {year} NFL Mock Draft Simulator →
      </Link>
    </div>
  );
}
