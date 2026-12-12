// src/pages/HomeSimPulse.jsx
//
// The Draft Sim this week, at the top of the home page's right rail (over
// Latest; user, 2026-12-12): sims run and picks made in the last 7 days,
// the team fans draft as most, the hottest riser in the sim (Community's
// Rising This Week, No. 1) and the way in. One read — compSnapshots/
// simInsights (utils/draftSim/insights.js, rebuilt every 3 hours) — plus
// the NFL logos (_nflBranding).
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { INSIGHTS_DOC } from "../utils/draftSim/insights";
import { SIM_YEAR } from "../utils/draftSim/years";

const GOLD = "#f6a21d";
const HEAT = ["", "Heating up", "Rising", "Surging"];
const fmt = (n) => Number(n || 0).toLocaleString();

const CSS = `
.hsp{position:relative;overflow:hidden;border-radius:var(--r-lg,18px);color:#fff;margin-bottom:28px;
  background:radial-gradient(420px 220px at 100% 0%,rgba(246,162,29,.22),transparent 70%),linear-gradient(150deg,#0055a5 0%,#0a2a55 55%,#071426 100%);
  box-shadow:0 14px 34px rgba(0,40,90,.25);border:1px solid rgba(255,255,255,.08)}
.hsp::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(135deg,rgba(255,255,255,.035) 0 2px,transparent 2px 16px);pointer-events:none}
.hsp>*{position:relative;z-index:1}
.hsp-head{display:flex;align-items:center;gap:8px;padding:16px 18px 0;font:800 11px Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:rgba(255,255,255,.8)}
.hsp-dot{width:8px;height:8px;border-radius:50%;background:#ef4444;animation:hspPulse 1.6s ease-in-out infinite}
@keyframes hspPulse{0%,100%{opacity:1}50%{opacity:.35}}
.hsp-title{font:900 22px "Arial Black",Arial,sans-serif;letter-spacing:-.01em;padding:6px 18px 0;margin:0}
.hsp-stats{display:grid;grid-template-columns:1fr 1fr 1fr;margin:14px 18px 0;border:1px solid rgba(255,255,255,.12);border-radius:12px;background:rgba(0,0,0,.18)}
.hsp-stat{padding:10px 8px;text-align:center;min-width:0}
.hsp-stat+.hsp-stat{border-left:1px solid rgba(255,255,255,.12)}
.hsp-stat b{display:block;font:900 20px "Arial Black",Arial,sans-serif;line-height:1.1}
.hsp-stat small{display:block;font:800 9.5px Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:rgba(255,255,255,.65);margin-top:3px}
.hsp-stat img{width:30px;height:24px;object-fit:contain;display:block;margin:0 auto}
.hsp-trend{display:flex;align-items:center;gap:12px;margin:12px 18px 0;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1);text-decoration:none;color:#fff;transition:background .15s}
.hsp-trend:hover{background:rgba(255,255,255,.12)}
.hsp-shot{width:54px;height:54px;border-radius:50%;flex-shrink:0;overflow:hidden;position:relative;background:radial-gradient(circle at 50% 38%,#2a3a5c,#0a1120 75%);box-shadow:0 0 0 2px ${GOLD}}
.hsp-shot img{position:absolute;left:50%;bottom:0;height:92%;width:auto;max-width:none;transform:translateX(-50%)}
.hsp-kick{font:800 9.5px Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:${GOLD}}
.hsp-name{font:900 16px "Arial Black",Arial,sans-serif;line-height:1.1;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hsp-meta{display:flex;align-items:center;gap:6px;margin-top:3px;font:700 12px Arial,sans-serif;color:rgba(255,255,255,.78)}
.hsp-meta img{width:16px;height:16px;object-fit:contain}
.hsp-cta{display:flex;align-items:center;justify-content:center;gap:10px;margin:14px 18px 0;padding:12px 16px;border-radius:999px;background:${GOLD};color:#1a1205 !important;font:900 14px Arial,sans-serif;letter-spacing:.04em;text-decoration:none;box-shadow:0 10px 24px rgba(246,162,29,.35);transition:transform .15s}
.hsp-cta:hover{transform:translateY(-2px)}
.hsp-sub{display:block;text-align:center;padding:10px 18px 16px;font:700 12.5px Arial,sans-serif;color:rgba(255,255,255,.8) !important;text-decoration:none}
.hsp-sub:hover{color:#fff !important}
.hsp-skel{height:300px;border-radius:var(--r-lg,18px);background:#e9eef5;margin-bottom:28px}
@media (prefers-reduced-motion:reduce){.hsp-dot{animation:none}}
`;

export default function HomeSimPulse() {
  const [state, setState] = useState(undefined);
  useEffect(() => {
    let alive = true;
    Promise.all([getSiteSnapshot(INSIGHTS_DOC), getSiteSnapshot("_nflBranding").catch(() => null)])
      .then(([doc, br]) => { if (alive) setState(doc ? { doc, teams: br?.teams || {} } : null); })
      .catch(() => { if (alive) setState(null); });
    return () => { alive = false; };
  }, []);

  if (state === undefined) return <><style>{CSS}</style><div className="hsp-skel" aria-hidden="true" /></>;
  if (!state) return null;
  const { doc, teams } = state;
  const week = doc.totals?.week || {};
  const y = doc.years?.[SIM_YEAR] || {};
  const topTeam = y.week?.teams?.[0]?.t || null;
  const logo = (t) => teams[t]?.LogoDark || teams[t]?.Logo1 || "";
  const riser = (y.risers || [])[0];
  const pl = riser ? doc.players?.[riser.id] : null;

  return (
    <section className="hsp" aria-labelledby="hsp-title">
      <style>{CSS}</style>
      <div className="hsp-head"><span className="hsp-dot" />Draft Sim · this week</div>
      <h2 className="hsp-title" id="hsp-title">What fans are drafting</h2>

      <div className="hsp-stats">
        <div className="hsp-stat"><b>{fmt(week.sims)}</b><small>Sims run</small></div>
        <div className="hsp-stat"><b>{fmt(week.picks)}</b><small>Picks made</small></div>
        <div className="hsp-stat" title={topTeam ? `Most drafted as: ${teams[topTeam]?.Team || topTeam}` : undefined}>
          {topTeam && logo(topTeam) ? <img src={logo(topTeam)} alt={topTeam} /> : <b>{topTeam || "—"}</b>}
          <small>Top team</small>
        </div>
      </div>

      {pl && (
        <Link to={pl.sl ? `/player/${pl.sl}` : "/draftsim/community"} className="hsp-trend">
          <span className="hsp-shot">{pl.h ? <img src={pl.h} alt="" /> : null}</span>
          <span style={{ minWidth: 0, flex: 1 }}>
            <span className="hsp-kick">{HEAT[riser.level] || "Trending"} in the sim</span>
            <span className="hsp-name" style={{ display: "block" }}>{pl.F} {pl.L}</span>
            <span className="hsp-meta">
              {pl.lg && <img src={pl.lg} alt={pl.s || ""} title={pl.s || ""} />}
              <span>{pl.pos}</span>
              {riser.t && logo(riser.t) && <><span aria-hidden="true">·</span><img src={logo(riser.t)} alt={riser.t} title={`Taken most by ${teams[riser.t]?.Team || riser.t} fans this week`} /></>}
            </span>
          </span>
        </Link>
      )}

      <Link to="/draftsim" className="hsp-cta">▶ Run the {SIM_YEAR} Draft Sim</Link>
      <Link to="/draftsim/community" className="hsp-sub">See what the community drafts →</Link>
    </section>
  );
}
