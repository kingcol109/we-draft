// src/components/terminal/XParts.jsx — We-Draft X pieces (utils/x.js):
//   XRating      the member's 0–100 rating, typed or nudged, saved on commit
//   PlayerFits   Scout's Fits tab — schools for a player, by fit tier
//   TeamFits     a team's "Players who fit" — by position, with filters
// Fit scores come from utils/xMatch.mjs; what shows is the tier, the
// reasons and a bar — never the value behind it.
import React, { useEffect, useMemo, useState } from "react";
import { T } from "./theme";
import { ratingColor, eligText, xKey } from "../../utils/x";
import { FIT_TIERS, LEVELS, MATCH_GROUPS, GROUP_NAME, TIER_NAME, fitTier, roomKey, schoolsFor, playersFor, projectedLevel } from "../../utils/xMatch.mjs";
import { openingOf } from "../../utils/terminalTeams";

const logoSrc = (l) => (!l ? "" : l.startsWith("http") ? l : `https://${l}`);
export const TeamLogo = ({ src, size = 30 }) => (src
  ? <img src={logoSrc(src)} alt="" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} style={{ width: size, height: size, objectFit: "contain", flex: "0 0 auto" }} />
  : <span style={{ width: size, height: size, flex: "0 0 auto" }} />);

// ── Rating ──
export function XRating({ value, onSave, size = "md" }) {
  const [t, setT] = useState(value ?? "");
  useEffect(() => { setT(value ?? ""); }, [value]);
  const commit = (v) => {
    const s = String(v).trim();
    if (s === "" && value == null) return;
    const n = s === "" ? null : Math.max(0, Math.min(100, Math.round(Number(s))));
    if (s !== "" && !Number.isFinite(n)) { setT(value ?? ""); return; }
    if (n === (value ?? null)) { setT(value ?? ""); return; }
    onSave(n);
  };
  const big = size === "md";
  const c = ratingColor(t === "" ? null : Number(t));
  return (
    <div title="Your rating, 0–100 — only you see it" onClick={(e) => e.stopPropagation()}
      style={{ display: "flex", alignItems: "center", gap: 6, background: T.panel2, borderRadius: 12, padding: big ? "6px 10px" : "3px 6px", boxShadow: `inset 0 0 0 2px ${c}55` }}>
      {big && <span className="st-label" style={{ fontSize: 11 }}>Rating</span>}
      <input value={t} inputMode="numeric" placeholder="–" onChange={(e) => setT(e.target.value.replace(/[^\d]/g, "").slice(0, 3))}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); const n = Math.max(0, Math.min(100, (Number(t) || 0) + (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 5 : 1))); setT(n); }
          if (e.key === "Escape") { setT(value ?? ""); e.currentTarget.blur(); }
        }}
        style={{ width: big ? 46 : 34, textAlign: "center", fontFamily: T.head, fontSize: big ? 26 : 18, lineHeight: 1, color: c, background: "transparent", border: 0, padding: 0 }} />
      {big && <span style={{ fontSize: 12, color: T.faint }}>/ 100</span>}
    </div>
  );
}

const FitBar = ({ score }) => {
  const ft = fitTier(score);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, minWidth: 92 }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: ft?.[2] || T.faint }}>{ft?.[1] || "—"}</span>
      <span style={{ width: 86, height: 5, borderRadius: 5, background: "rgba(255,255,255,.08)", overflow: "hidden" }}>
        <span style={{ display: "block", height: "100%", width: `${Math.max(4, Math.min(100, score))}%`, background: ft?.[2] || T.faint }} />
      </span>
    </div>
  );
};
const SLOT = { start: "Would compete to start", rotation: "Rotation", depth: "Depth", buried: "Deep room" };
const LevelTabs = ({ level, setLevel, counts }) => (
  <div className="st-seg">
    {[["", "All levels"], ...LEVELS].map(([k, l]) => <button key={k || "all"} type="button" className={level === k ? "on" : ""} onClick={() => setLevel(k)}>{l}{counts?.[k] != null ? ` · ${counts[k]}` : ""}</button>)}
  </div>
);

// ── Schools for a player ──
// Runs on the button, not on every player opened (user, 2026-12-05), and
// shows the best five — more on request.
const SHOW = 5;
export function PlayerFits({ x, xr, onOpenTeam }) {
  const [level, setLevel] = useState("");
  const [run, setRun] = useState(null); // the xr the fits were run for
  const [count, setCount] = useState(SHOW);
  useEffect(() => { setRun(null); setCount(SHOW); }, [xr]);
  useEffect(() => { setCount(SHOW); }, [level]);
  const all = useMemo(() => (x && run ? schoolsFor(run, x.teams, x.bands, { max: 400 }) : []), [x, run]);
  const matching = useMemo(() => all.filter(({ t }) => !level || t.level === level), [all, level]);
  const shown = matching.slice(0, count);
  if (!x) return <div className="st-live" style={{ color: T.dim }}>Loading teams…</div>;
  if (!xr) return <div className="st-card" style={{ color: T.dim }}>We don't have him on a 2026 college roster, so there's nothing to match yet.</div>;
  if (xr.e === 0) return <div className="st-card" style={{ color: T.dim }}>He's in his final season of eligibility — no college fits to find.</div>;
  const counts = { "": all.length, ...Object.fromEntries(LEVELS.map(([k]) => [k, all.filter(({ t }) => t.level === k).length])) };
  const proj = projectedLevel(xr.v, x.bands);
  if (!run) {
    return (
      <div className="st-card" style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>Find his best fits</div>
          <div style={{ fontSize: 13.5, color: T.dim, marginTop: 4 }}>Matches him against every team's room, needs and level, and his hometown.</div>
        </div>
        <button type="button" className="st-btn st-btn-gold" style={{ minHeight: 42, padding: "0 20px" }} onClick={() => setRun(xr)}>Find fits</button>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="st-card" style={{ display: "flex", gap: 26, flexWrap: "wrap", alignItems: "center" }}>
        <div><div className="st-label" style={{ fontSize: 11.5 }}>Projects as</div><div style={{ fontSize: 18, fontWeight: 700, marginTop: 3 }}>{proj.label}</div></div>
        <div><div className="st-label" style={{ fontSize: 11.5 }}>Eligibility</div><div style={{ fontSize: 18, fontWeight: 700, marginTop: 3 }}>{eligText(xr.e, true) || "—"}</div></div>
        <div><div className="st-label" style={{ fontSize: 11.5 }}>Hometown</div><div style={{ fontSize: 18, fontWeight: 700, marginTop: 3 }}>{xr.home || "—"}</div></div>
        {xr.ts && <div><div className="st-label" style={{ fontSize: 11.5 }}>Transfer stars</div><div style={{ fontSize: 18, fontWeight: 700, marginTop: 3, color: T.gold }}>{"★".repeat(xr.ts)}</div></div>}
        {xr.c < 0.35 && <span style={{ fontSize: 12.5, color: T.gold, maxWidth: 300 }}>Limited data on him — treat these as a starting point.</span>}
      </div>
      <LevelTabs level={level} setLevel={setLevel} counts={counts} />
      {!shown.length && <div className="st-card" style={{ color: T.dim }}>No realistic fits{level ? " at this level" : ""}.</div>}
      {FIT_TIERS.map(([min, label, color], i) => {
        const max = i ? FIT_TIERS[i - 1][0] : 101;
        const list = shown.filter(({ f }) => f.score >= min && f.score < max);
        if (!list.length) return null;
        return (
          <div key={label}>
            <div style={{ fontFamily: T.head, fontSize: 24, letterSpacing: ".03em", color, margin: "6px 0 6px" }}>{label}</div>
            {list.map(({ t, f }) => (
              <div key={t.id} className="st-row" onClick={() => onOpenTeam?.(t)} style={{ display: "flex", alignItems: "center", gap: 14, padding: "11px 14px", borderRadius: 12, background: T.panel, marginBottom: 6, cursor: onOpenTeam ? "pointer" : "default" }}>
                <TeamLogo src={t.logo} size={34} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{t.school} <span style={{ fontWeight: 500, fontSize: 12.5, color: T.faint }}>· {t.conf} · {TIER_NAME[t.tier]}</span></div>
                  <div style={{ fontSize: 12.5, color: T.dim, marginTop: 2 }}>{f.reasons.join(" · ")}</div>
                </div>
                <div style={{ fontSize: 12, color: T.faint, textAlign: "right", minWidth: 110 }}>
                  <div>{SLOT[f.slot]}</div>
                  <div>Need: <span style={{ color: openingOf(t.need[roomKey(xr.g, t)])[2] }}>{openingOf(t.need[roomKey(xr.g, t)])[1]}</span></div>
                </div>
                <FitBar score={f.score} />
              </div>
            ))}
          </div>
        );
      })}
      {matching.length > count && <button type="button" className="st-btn" style={{ alignSelf: "flex-start" }} onClick={() => setCount((n) => n + SHOW)}>Show {Math.min(SHOW, matching.length - count)} more</button>}
      <div style={{ fontSize: 12, color: T.faint, lineHeight: 1.6 }}>
        Fit weighs the level he's shown he can play at, where he'd slot in the room each team has coming back, how much the team needs his position, and distance from home.
      </div>
    </div>
  );
}

// ── Players for a team ──
export function TeamFits({ x, team, ratings, onOpenPlayer, onRate }) {
  const xt = useMemo(() => x?.teams.find((t) => t.school === team?.school) || null, [x, team]);
  const groups = useMemo(() => (xt ? MATCH_GROUPS.filter((g) => xt.room[g] || xt.need[g] != null) : []), [xt]);
  const [group, setGroup] = useState("");
  useEffect(() => {
    if (!xt) return;
    const best = [...groups].sort((a, b) => (xt.need[b] || 0) - (xt.need[a] || 0))[0];
    setGroup(best || "QB");
  }, [xt]); // eslint-disable-line react-hooks/exhaustive-deps
  const [portal, setPortal] = useState(false);
  const [minElig, setMinElig] = useState(1);
  const [state, setState] = useState("");
  const [count, setCount] = useState(SHOW);
  useEffect(() => { setCount(SHOW); }, [group, portal, minElig, state, xt]);
  const list = useMemo(() => (xt && group ? playersFor(xt, x.players, x.bands, {
    group, max: 80, filter: (p) => (!portal || p.f === "p") && (p.e ?? 0) >= minElig && (!state || p.st === state),
  }) : []), [x, xt, group, portal, minElig, state]);
  const states = useMemo(() => [...new Set((x?.players || []).map((p) => p.st).filter(Boolean))].sort(), [x]);
  if (!x) return <div className="st-live" style={{ color: T.dim }}>Loading players…</div>;
  if (!xt) return <div className="st-card" style={{ color: T.dim }}>No matching data for {team?.school} yet.</div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="st-seg" style={{ flexWrap: "wrap" }}>
        {groups.map((g) => {
          const o = openingOf(xt.need[g]);
          return <button key={g} type="button" className={group === g ? "on" : ""} onClick={() => setGroup(g)}>{g}<span style={{ display: "inline-block", width: 7, height: 7, borderRadius: 7, background: o[2], marginLeft: 6, verticalAlign: "middle" }} /></button>;
        })}
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <div className="st-seg">
          <button type="button" className={!portal ? "on" : ""} onClick={() => setPortal(false)}>Everyone</button>
          <button type="button" className={portal ? "on" : ""} onClick={() => setPortal(true)}>In the portal</button>
        </div>
        <select value={minElig} onChange={(e) => setMinElig(Number(e.target.value))} style={{ padding: "8px 10px", fontSize: 13 }}>
          {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}+ season{n === 1 ? "" : "s"} left</option>)}
        </select>
        <select value={state} onChange={(e) => setState(e.target.value)} style={{ padding: "8px 10px", fontSize: 13 }}>
          <option value="">Any home state</option>
          {states.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <span style={{ fontSize: 12.5, color: T.faint, marginLeft: "auto" }}>
          {GROUP_NAME[group]} need: <b style={{ color: openingOf(xt.need[group])[2] }}>{openingOf(xt.need[group])[1]}</b>
        </span>
      </div>
      {!list.length && <div className="st-card" style={{ color: T.dim }}>No realistic fits with these filters.</div>}
      {list.slice(0, count).map(({ p, f }) => (
        <div key={p.id} className="st-row" onClick={() => onOpenPlayer(p)} style={{ display: "flex", alignItems: "center", gap: 14, padding: "10px 14px", borderRadius: 12, background: T.panel, cursor: "pointer" }}>
          <TeamLogo src={x.teamById.get(p.team)?.logo} size={30} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14.5 }}>
              {p.n} <span style={{ fontWeight: 500, fontSize: 12.5, color: T.faint }}>· {p.pos} · {p.school}</span>
              {p.f === "p" && <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, color: T.gold, background: "rgba(255,255,255,.06)", borderRadius: 6, padding: "2px 7px" }}>Portal</span>}
            </div>
            <div style={{ fontSize: 12.5, color: T.dim, marginTop: 2 }}>{[eligText(p.e, true), p.ts ? `${p.ts}★ transfer` : "", p.home, projectedLevel(p.v, x.bands).label, ...f.reasons.slice(0, 2)].filter(Boolean).join(" · ")}</div>
          </div>
          {onRate && <XRating size="sm" value={ratings?.[xKey(p)] ?? null} onSave={(n) => onRate(p, n)} />}
          <FitBar score={f.score} />
        </div>
      ))}
      {list.length > count && <button type="button" className="st-btn" style={{ alignSelf: "flex-start" }} onClick={() => setCount((n) => n + SHOW)}>Show {Math.min(SHOW, list.length - count)} more</button>}
    </div>
  );
}
