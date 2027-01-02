// src/components/portal/TeamTargets.jsx
//
// A team's Targets tab (/portal/{team}/targets — pages/TransferPortal.jsx,
// which puts the lists together): who its fans want. The Draft Sim's team
// statistics, told as targets (user, 2027-01-02).
//
//   TopTarget   the No. 1 in the school's colors: why he fits, how many of
//               its fans' runs signed him, where the mock portal has him
//   TargetList  everyone, in order: the admin's picks, then the fans' by how
//               often they sign him, then the sim's fits. Movement since
//               yesterday; where the mock has him
//   Needs       position by position: what it lost, what it needs, who its
//               fans sign for it
//   Results     targets who've picked a school: got him, or got away
//   Away        where fans send its own players in the portal
//   Missing     "who's missing?" → api/portal-report.js, for the admin
//
// No money anywhere: the sim's prices aren't real ones. Every player here is
// in the portal now (We-Draft.com doesn't project who will enter).
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import TransferStars from "../TransferStars";
import { formatHeight } from "../boardKit";
import { fetchPortalTeamPage } from "../../utils/portalData";
import { portalTeamSlug } from "../../utils/portalTeams";
import { BLUE, BODY, CARD, FanHead, GOLD, GREY, HEAD, Headshot, INK, OddsRow, PlayerName, SchoolLogo, Tag, ago, schoolName } from "./FanBits";

const GREEN = "#2e7d32";
const RED = "#c0392b";
const SHOW = 10;
const EARLY_RUNS = 10;
const POS_ONE = { QB: "quarterback", RB: "running back", WR: "receiver", TE: "tight end", OL: "offensive lineman", EDGE: "edge rusher", DL: "defensive lineman", LB: "linebacker", DB: "defensive back", K: "kicker", P: "punter" };
const SUB_ONE = { OT: "offensive tackle", IOL: "interior lineman", CB: "cornerback", S: "safety" };
const SPOT = { OL: "on the offensive line", IOL: "inside on the offensive line", DL: "on the defensive line", EDGE: "off the edge", DB: "in the secondary" };
const spot = (t) => SPOT[t.sub] || (SUB_ONE[t.sub] ? `at ${SUB_ONE[t.sub]}` : SPOT[t.pos] || `at ${POS_ONE[t.pos] || t.pos}`);
const plural = (n, one) => `${words(n)} ${n === 1 ? one : one.endsWith("lineman") ? one.replace("lineman", "linemen") : `${one}s`}`;
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const words = (n) => WORDS[n] || String(n);

// Why he fits, in a sentence or two — only what the data says.
function whyText(t, T) {
  const lead = {
    hole: `${T} needs a starter ${spot(t)}`, upgrade: `${T} could upgrade ${spot(t)}`,
    talent: `${T} needs more talent ${spot(t)}`, depth: `${T} is thin ${spot(t)}`,
  }[t.kind];
  const fit = { starter: "he'd start", rotation: "he'd play right away", depth: "he'd add depth" }[t.fit];
  const one = lead ? `${lead}${fit ? `, and ${fit}` : ""}.` : "";
  const years = t.e > 0 ? `He has ${words(t.e)} season${t.e === 1 ? "" : "s"} left` : "";
  const home = t.mi != null && t.mi <= 250 ? `${years ? " and" : "He"} grew up about ${Math.max(5, Math.round(t.mi / 5) * 5)} miles from campus` : "";
  return [one, years || home ? `${years}${home}.` : ""].filter(Boolean).join(" ");
}

function Move({ t }) {
  if (t.nw) return <span title="New since yesterday" style={{ fontFamily: BODY, fontSize: 10, fontWeight: 900, color: BLUE, letterSpacing: "0.04em" }}>NEW</span>;
  if (!t.mv) return null;
  const up = t.mv > 0;
  return <span title={`${up ? "Up" : "Down"} ${Math.abs(t.mv)} since yesterday`} aria-label={`${up ? "Up" : "Down"} ${Math.abs(t.mv)} since yesterday`} style={{ fontFamily: BODY, fontSize: 11, fontWeight: 900, color: up ? GREEN : RED, whiteSpace: "nowrap" }}>{up ? "▲" : "▼"} {Math.abs(t.mv)}</span>;
}

// How many of this school's fans sign him. Nothing until he's been signed.
function Share({ t, runs, color, wide = false }) {
  if (!t.sims) return null;
  const few = runs < EARLY_RUNS;
  return (
    <span style={{ display: "block", width: wide ? "100%" : undefined }}>
      <span style={{ display: "block", fontFamily: HEAD, fontSize: 18, fontWeight: 900, lineHeight: 1, color: INK, fontVariantNumeric: "tabular-nums" }}>{few ? `${t.sims} of ${runs}` : `${t.pct}%`}</span>
      <span style={{ display: "block", marginTop: 3, fontFamily: BODY, fontSize: 11, fontWeight: 700, color: GREY, whiteSpace: "nowrap" }}>{few ? "fans signed him" : "of fans sign him"}</span>
      <span aria-hidden="true" style={{ display: "block", marginTop: 5, height: 5, borderRadius: 3, background: "#e9eef5", overflow: "hidden" }}><span style={{ display: "block", height: "100%", width: `${Math.max(3, Math.min(100, t.bar))}%`, background: color, borderRadius: 3 }} /></span>
    </span>
  );
}
const srcTag = (t) => (t.src === "pick" ? <Tag color={INK} bg={GOLD}>We-Draft pick</Tag> : t.src === "fit" ? <Tag>Sim fit</Tag> : null);

// "Mock portal: Georgia" — or that it has him here.
function MockLine({ m, teams, here, T, dark = false }) {
  if (!m?.[0]) return null;
  const mine = m[0] === here;
  return (
    <Link to={`/portal/mock/${m[0]}`} style={{ display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none", fontFamily: BODY, fontSize: 12, fontWeight: 800, color: dark ? "#fff" : mine ? GREEN : GREY }}>
      <SchoolLogo brand={teams?.[m[0]]} name={schoolName(teams, m[0])} size={20} dark={dark} />
      {mine ? `Mock has him at ${T}` : `Mock: ${schoolName(teams, m[0])}`}
    </Link>
  );
}

function TopTarget({ t, T, teamSlug, runs, teams, mock, c1, c2, mark, isMobile }) {
  // His season, off his old school's page (the read behind every player card).
  const [line, setLine] = useState("");
  useEffect(() => {
    let live = true;
    setLine("");
    fetchPortalTeamPage(portalTeamSlug(t.from)).then((d) => { if (live) setLine((d?.roster || []).find((r) => String(r.id) === String(t.id))?.sl || ""); }).catch(() => {});
    return () => { live = false; };
  }, [t.id, t.from]);
  const m = mock?.[t.id];
  const why = whyText(t, T);
  const size = [t.ht && formatHeight(t.ht), t.wt && `${t.wt} lbs`].filter(Boolean).join(", ");
  const from = teams?.[portalTeamSlug(t.from)];
  const box = { background: "rgba(0,0,0,0.38)", borderRadius: 12, padding: isMobile ? "12px 14px" : "14px 18px", fontFamily: BODY };
  const small = { fontSize: 12, fontWeight: 800, color: "rgba(255,255,255,0.8)" };
  return (
    <section aria-label={`${T}'s top transfer portal target`} style={{ position: "relative", overflow: "hidden", borderRadius: 16, marginBottom: 14, color: "#fff", background: `linear-gradient(120deg, rgba(0,0,0,0.25), rgba(0,0,0,0.55)), ${c1}`, borderBottom: `6px solid ${c2}` }}>
      {mark && <img src={mark} alt="" aria-hidden="true" style={{ position: "absolute", right: isMobile ? -60 : 40, top: isMobile ? -30 : -40, width: isMobile ? 260 : 380, height: isMobile ? 260 : 380, objectFit: "contain", opacity: 0.13 }} />}
      <div style={{ position: "relative", display: "flex", alignItems: "flex-end", gap: isMobile ? 4 : 20, padding: isMobile ? "16px 0 0 16px" : "22px 24px 0 26px" }}>
        <div style={{ flex: 1, minWidth: 0, paddingBottom: isMobile ? 14 : 20 }}>
          <div style={{ fontFamily: BODY, fontSize: isMobile ? 13 : 15, fontWeight: 900, color: "#fff" }}>{T}&apos;s No. 1 target</div>
          <h2 style={{ margin: "4px 0 0", fontFamily: HEAD, fontWeight: 900, textTransform: "uppercase", letterSpacing: "-0.02em", lineHeight: 0.95, overflowWrap: "anywhere" }}>
            <PlayerName p={t} style={{ fontSize: isMobile ? (t.n.length > 16 ? 23 : 27) : t.n.length > 18 ? 38 : 46 }} />
          </h2>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 10, fontFamily: BODY, fontSize: isMobile ? 13 : 15, fontWeight: 800 }}>
            {t.s ? <TransferStars stars={t.s} size="sm" /> : null}
            <span>{t.sub || t.pos}{size ? `, ${size}` : ""}</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><SchoolLogo brand={from} name={t.from} size={22} dark />from {t.from}</span>
          </div>
          {line && t.pos !== "OL" && <div style={{ marginTop: 8, fontFamily: BODY, fontSize: isMobile ? 13 : 14, fontWeight: 700, color: "rgba(255,255,255,0.9)" }}>Last season: {line.replace(/ · /g, ", ")}</div>}
        </div>
        <Headshot p={t} brand={from} size={isMobile ? 138 : 250} height={isMobile ? 112 : 186} round={false} dark ours />
      </div>
      <div style={{ position: "relative", display: "grid", gap: 10, gridTemplateColumns: isMobile ? "1fr" : "minmax(0, 1.3fr) minmax(0, 1fr)", padding: isMobile ? "0 12px 14px" : "0 24px 20px" }}>
        {(why || t.sims > 0) && (
          <div style={box}>
            {t.sims > 0 && <div style={{ fontFamily: HEAD, fontSize: isMobile ? 17 : 20, fontWeight: 900, lineHeight: 1.15 }}>{runs >= EARLY_RUNS ? `${t.pct}% of ${T} fans sign him` : `${t.sims} of ${runs} fans signed him`}</div>}
            {why && <div style={{ marginTop: t.sims > 0 ? 6 : 0, fontSize: 14, fontWeight: 600, lineHeight: 1.5 }}>{why}</div>}
          </div>
        )}
        {m?.[2]?.length > 0 && (
          <div style={box}>
            <div style={small}>In the mock portal{m[3] ? " (a toss-up)" : ""}</div>
            <div style={{ marginTop: 6, fontFamily: HEAD, fontSize: isMobile ? 15 : 17, fontWeight: 900, lineHeight: 1.2 }}>{m[0] === teamSlug ? `He lands at ${T}` : m[0] ? `He lands at ${schoolName(teams, m[0])}` : "No school yet"}</div>
            <div style={{ marginTop: 8 }}><OddsRow odds={m[2]} teams={teams} here={teamSlug} dark /></div>
          </div>
        )}
      </div>
    </section>
  );
}

function TargetRow({ t, noFans, rank, runs, teams, mock, teamSlug, T, color, isMobile }) {
  const from = teams?.[portalTeamSlug(t.from)];
  const facts = [t.sub || t.pos, t.from, !isMobile && t.e > 0 ? `${t.e} yr${t.e === 1 ? "" : "s"} left` : ""].filter(Boolean).join(", ");
  const num = (
    <span style={{ width: isMobile ? 26 : 38, flexShrink: 0, textAlign: "center" }}>
      <span style={{ display: "block", fontFamily: HEAD, fontSize: isMobile ? 17 : 22, fontWeight: 900, lineHeight: 1.1, color: INK }}>{rank}</span>
      <Move t={t} />
    </span>
  );
  const share = <Share t={t} runs={runs} color={color} />;
  return (
    <li style={{ display: "flex", alignItems: isMobile ? "flex-start" : "center", gap: isMobile ? 10 : 14, padding: isMobile ? "12px 12px" : "12px 18px", borderTop: rank > 1 ? "1px solid #eef1f5" : "none" }}>
      {num}
      <Headshot p={t} brand={from} size={isMobile ? 46 : 54} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "3px 8px" }}>
          <PlayerName p={t} style={{ fontFamily: HEAD, fontSize: isMobile ? 16 : 19, fontWeight: 900, lineHeight: 1.15, color: BLUE }} />
          {t.s && !isMobile ? <TransferStars stars={t.s} size="sm" /> : null}
          {noFans && t.src === "fit" ? null : srcTag(t)}
        </div>
        <div style={{ marginTop: isMobile ? 5 : 3, display: "flex", alignItems: "center", gap: 6, fontFamily: BODY, fontSize: 13, fontWeight: 700, color: GREY }}>{t.s && isMobile ? <TransferStars stars={t.s} size="sm" /> : null}<SchoolLogo brand={from} name={t.from} size={18} />{facts}</div>
        {isMobile && <div style={{ marginTop: 6 }}><MockLine m={mock?.[t.id]} teams={teams} here={teamSlug} T={T} /></div>}
      </div>
      {!isMobile && <div style={{ width: 190, flexShrink: 0 }}><MockLine m={mock?.[t.id]} teams={teams} here={teamSlug} T={T} /></div>}
      {!noFans && <div style={{ width: isMobile ? 84 : 130, flexShrink: 0 }}>{share}</div>}
    </li>
  );
}

// The needs, biggest first: what left, and who fans sign for it.
function Needs({ needs, left, byPos, runs, T, needLevel, color, isMobile, teams }) {
  const open = needs.filter(([, v]) => v >= 0.5);
  const set = needs.filter(([, v]) => v < 0.5).map(([pos]) => pos);
  return (
    <section id="needs" aria-label={`${T} team needs`} style={{ marginTop: 26, scrollMarginTop: 90 }}>
      <FanHead isMobile={isMobile} sub={`What ${T} needs after its departures, and who fans sign for each spot.`}>{T} Team Needs</FanHead>
      <div style={{ ...CARD, overflow: "hidden" }}>
        {open.map(([pos, v], i) => {
          const [label, c] = needLevel(v);
          const gone = left[pos] || 0;
          const list = (byPos[pos] || []).slice(0, 3);
          return (
            <div key={pos} style={{ padding: isMobile ? "14px 12px" : "16px 18px", borderTop: i ? "1px solid #e6ebf2" : "none" }}>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 12px" }}>
                <h3 style={{ margin: 0, fontFamily: HEAD, fontSize: isMobile ? 18 : 21, fontWeight: 900, color: INK, minWidth: 52 }}>{pos}</h3>
                <Tag color="#fff" bg={c}>{label}</Tag>
                <span style={{ fontFamily: BODY, fontSize: 13, fontWeight: 700, color: GREY }}>{gone ? `Lost ${plural(gone, POS_ONE[pos] || pos)}` : "No one's left"}</span>
              </div>
              {list.length > 0 ? (
                <ol style={{ listStyle: "none", margin: "10px 0 0", padding: 0, display: "grid", gap: 8 }}>
                  {list.map((t) => (
                    <li key={t.id} style={{ display: "flex", alignItems: "center", gap: 10, fontFamily: BODY }}>
                      <Headshot p={t} brand={teams?.[portalTeamSlug(t.from)]} size={38} />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <PlayerName p={t} style={{ fontSize: 15, fontWeight: 900, color: BLUE }} />
                        <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: GREY }}>{t.sub || t.pos}, {t.from}</span>
                      </span>
                      {t.s ? <TransferStars stars={t.s} size="sm" /> : null}
                      <span style={{ width: 92, textAlign: "right", fontSize: 13, fontWeight: 900, color: t.sims ? INK : GREY, fontVariantNumeric: "tabular-nums" }}>{t.sims ? (runs >= EARLY_RUNS ? `${t.pct}% of fans` : `${t.sims} of ${runs} fans`) : "Sim fit"}</span>
                    </li>
                  ))}
                </ol>
              ) : <div style={{ marginTop: 8, fontFamily: BODY, fontSize: 13, fontWeight: 700, color: GREY }}>No favorite yet. <Link to={`/portal/${pos.toLowerCase()}`} style={{ color }}>See every {pos} in the portal</Link></div>}
            </div>
          );
        })}
        {set.length > 0 && <div style={{ padding: isMobile ? "12px" : "12px 18px", borderTop: open.length ? "1px solid #e6ebf2" : "none", fontFamily: BODY, fontSize: 13, fontWeight: 700, color: GREY }}>Set for now: {set.join(", ")}</div>}
      </div>
    </section>
  );
}

function Results({ list, T, teams, isMobile }) {
  const got = list.filter((r) => r.got).length;
  return (
    <section aria-label={`${T} targets who have committed`} style={{ marginTop: 26 }}>
      <FanHead isMobile={isMobile} sub={`${T} has landed ${got} of the ${list.length} targets who've picked a school.`}>Got Him, or Got Away</FanHead>
      <ol style={{ ...CARD, listStyle: "none", margin: 0, padding: 0, overflow: "hidden" }}>
        {list.map((r, i) => (
          <li key={r.id} style={{ display: "flex", alignItems: "center", gap: isMobile ? 10 : 14, padding: isMobile ? "11px 12px" : "12px 18px", borderTop: i ? "1px solid #eef1f5" : "none", borderLeft: `5px solid ${r.got ? GREEN : "#c3cad4"}`, fontFamily: BODY }}>
            <Headshot p={r} brand={teams?.[portalTeamSlug(r.to)]} size={isMobile ? 42 : 48} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <PlayerName p={r} style={{ fontFamily: HEAD, fontSize: isMobile ? 15 : 17, fontWeight: 900, color: BLUE }} />
              <span style={{ display: "block", marginTop: 2, fontSize: 13, fontWeight: 700, color: GREY }}>{r.sub || r.pos}, {r.from}{r.rank ? `. Was No. ${r.rank} with fans` : ""}</span>
            </span>
            <SchoolLogo brand={teams?.[portalTeamSlug(r.to)]} name={r.to} size={isMobile ? 30 : 36} />
            <span style={{ width: isMobile ? 74 : 120, fontSize: 13, fontWeight: 900, color: r.got ? GREEN : GREY }}>{r.got ? "Got him" : r.to}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Away({ list, mock, teams, T, isMobile, color }) {
  const [all, setAll] = useState(false);
  const rows = list.filter((p) => mock?.[p.id]?.[2]?.length);
  if (!rows.length) return null;
  return (
    <section aria-label={`Where fans send ${T}'s portal players`} style={{ marginTop: 26 }}>
      <FanHead isMobile={isMobile} sub="The schools that land each one most in the mock portal.">Where Fans Send {T}&apos;s Players</FanHead>
      <ol style={{ ...CARD, listStyle: "none", margin: 0, padding: 0, overflow: "hidden" }}>
        {(all ? rows : rows.slice(0, 5)).map((p, i) => (
          <li key={p.id} style={{ display: "flex", flexWrap: isMobile ? "wrap" : "nowrap", alignItems: "center", gap: isMobile ? "6px 10px" : 14, padding: isMobile ? "11px 12px" : "11px 18px", borderTop: i ? "1px solid #eef1f5" : "none" }}>
            <Headshot p={p} brand={teams?.[portalTeamSlug(T)]} size={42} />
            <span style={{ flex: 1, minWidth: 0, fontFamily: BODY }}>
              <PlayerName p={p} style={{ fontSize: 16, fontWeight: 900, color: BLUE }} />
              <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: GREY }}>{p.sub || p.pos}</span>
            </span>
            {p.s ? <TransferStars stars={p.s} size="sm" /> : null}
            <span style={{ width: isMobile ? "100%" : 250, paddingLeft: isMobile ? 52 : 0, boxSizing: "border-box" }}><OddsRow odds={mock[p.id][2]} teams={teams} /></span>
          </li>
        ))}
      </ol>
      {rows.length > 5 && !all && <button type="button" onClick={() => setAll(true)} style={moreBtn(color)}>Show all {rows.length}</button>}
    </section>
  );
}
const moreBtn = (c) => ({ display: "block", width: "100%", minHeight: 44, marginTop: 8, borderRadius: 10, border: `2px solid ${c}`, background: "#fff", color: c, fontFamily: BODY, fontSize: 14, fontWeight: 900, cursor: "pointer" });

// "Missing someone?" — a report for the admin, never straight onto the page.
export function MissingSomeone({ T, isMobile, color }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", status: "in", other: "", link: "", website: "" });
  const [state, setState] = useState(""); // "" | sending | sent | an error
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const field = { width: "100%", boxSizing: "border-box", minHeight: 44, border: "1px solid #c9d3e1", borderRadius: 9, padding: "8px 11px", fontFamily: BODY, fontSize: 16, fontWeight: 600, color: INK, background: "#fff" };
  const label = { display: "grid", gap: 4, fontFamily: BODY, fontSize: 13, fontWeight: 800, color: GREY };
  const send = async (e) => {
    e.preventDefault();
    if (!f.name.trim()) { setState("Add the player's name."); return; }
    setState("sending");
    try {
      const r = await fetch("/api/portal-report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, team: T }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "That didn't send. Please try again.");
      setState("sent");
    } catch (err) { setState(err.message || "That didn't send. Please try again."); }
  };
  if (state === "sent") return <div role="status" style={{ ...CARD, marginTop: 26, padding: 16, fontFamily: BODY, fontSize: 15, fontWeight: 800, color: GREEN }}>Thanks. We&apos;ll check it and add him.</div>;
  return (
    <section aria-label="Missing someone?" style={{ ...CARD, marginTop: 26, padding: isMobile ? 14 : "16px 18px", fontFamily: BODY }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 14px" }}>
        <span style={{ flex: 1, minWidth: 200, fontSize: 15, fontWeight: 700, color: INK, lineHeight: 1.45 }}><b>Missing someone?</b> Tell us about a move that isn&apos;t here yet.</span>
        {!open && <button type="button" onClick={() => setOpen(true)} style={{ minHeight: 44, padding: "0 18px", borderRadius: 10, border: `2px solid ${color}`, background: "#fff", color, fontFamily: BODY, fontSize: 14, fontWeight: 900, cursor: "pointer" }}>Report a move</button>}
      </div>
      {open && (
        <form onSubmit={send} style={{ display: "grid", gap: 12, marginTop: 14 }}>
          <label style={label}>Player<input value={f.name} onChange={set("name")} maxLength={80} autoComplete="off" style={field} /></label>
          <label style={label}>What happened
            <select value={f.status} onChange={set("status")} style={field}>
              <option value="in">{T} player entered the portal</option>
              <option value="to">Committed to {T}</option>
              <option value="left">{T} player committed somewhere else</option>
              <option value="stay">{T} player withdrew and is staying</option>
            </select>
          </label>
          {(f.status === "to" || f.status === "left") && <label style={label}>{f.status === "to" ? "From which school" : "To which school"}<input value={f.other} onChange={set("other")} maxLength={80} autoComplete="off" style={field} /></label>}
          <label style={label}>Link to the news (optional)<input value={f.link} onChange={set("link")} maxLength={300} inputMode="url" autoComplete="off" style={field} /></label>
          <input value={f.website} onChange={set("website")} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: -9999, width: 1, height: 1 }} />
          {state && state !== "sending" && <div role="alert" style={{ fontSize: 14, fontWeight: 800, color: RED }}>{state}</div>}
          <button type="submit" disabled={state === "sending"} style={{ minHeight: 46, borderRadius: 10, border: "none", background: color, color: "#fff", fontFamily: BODY, fontSize: 15, fontWeight: 900, cursor: "pointer" }}>{state === "sending" ? "Sending…" : "Send it"}</button>
        </form>
      )}
    </section>
  );
}

// list: [{ …row, src: pick | fan | fit, sims, pct, mv, nw }] in order.
export default function TeamTargets({ T, teamSlug, team, teams, list, results, needs, left, fans, updated, needLevel, c1, c2, ink, hidden, isMobile, isAdmin }) {
  const [all, setAll] = useState(false);
  const runs = fans?.runs || 0;
  const mock = fans?.mock;
  const most = Math.max(1, ...list.map((t) => t.sims || 0));
  const rows = list.map((t) => ({ ...t, bar: (100 * (t.sims || 0)) / most }));
  // The best by fans at each need: signed most, then the sim's fits.
  const byPos = {};
  [...rows].sort((a, b) => (b.sims || 0) - (a.sims || 0) || (b.s || 0) - (a.s || 0)).forEach((t) => (byPos[t.pos] = byPos[t.pos] || []).push(t));
  const placed = new Set([...rows, ...results].map((t) => String(t.id)));
  (fans?.more || []).filter((t) => !placed.has(String(t.id)) && !hidden(t)).forEach((t) => (byPos[t.pos] = byPos[t.pos] || []).push(t));
  Object.values(byPos).forEach((l) => l.sort((a, b) => (b.pct || 0) - (a.pct || 0) || (b.sims || 0) - (a.sims || 0)));
  (fans?.fits || []).filter((t) => !hidden(t)).forEach((t) => { const l = (byPos[t.pos] = byPos[t.pos] || []); if (l.length < 3 && !l.some((x) => String(x.id) === String(t.id)) && !results.some((r) => String(r.id) === String(t.id))) l.push(t); });
  const fanCount = rows.filter((t) => t.src === "fan").length;
  const shown = all ? rows : rows.slice(0, SHOW);
  return (
    <div>
      {rows[0] ? <TopTarget t={rows[0]} T={T} teamSlug={teamSlug} runs={runs} teams={teams} mock={mock} c1={c1} c2={c2} mark={team.LogoDark || team.Logo1} isMobile={isMobile} />
        : <div style={{ ...CARD, padding: "36px 20px", marginBottom: 14, textAlign: "center", fontFamily: BODY, fontSize: 15, fontWeight: 700, color: GREY }}>{isAdmin ? "No targets yet. Add them in Admin → Players → Transfer Portal → Targets; fan picks join as people run this portal." : `No ${T} targets yet. Run the portal below and yours could be the first.`}</div>}
      <Link to={`/portalsim/${teamSlug}`} style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 52, boxSizing: "border-box", background: c1, color: ink, borderRadius: 12, padding: "10px 16px", marginBottom: 24, fontFamily: HEAD, fontWeight: 900, fontSize: isMobile ? 15 : 17, textAlign: "center", textDecoration: "none" }}>
        {rows[0] ? `Think you can land him? Run the ${T} portal` : `Run the ${T} portal`}
      </Link>
      {rows.length > 0 && (
        <section aria-label={`${T} transfer portal targets`}>
          <FanHead isMobile={isMobile} sub={<>
            {fanCount ? `Ranked by how often ${T} fans sign them in the Portal Sim, over ${runs.toLocaleString("en-US")} run${runs === 1 ? "" : "s"}${runs < EARLY_RUNS ? ". It's early, so this can move fast" : ""}.` : `Players in the portal who fit what ${T} needs.`}
            {updated ? <span style={{ color: "#7a8597" }}> Updated {ago(updated)}.</span> : null}
          </>}>{fanCount ? `Who ${T} Fans Want` : `${T} Targets`}</FanHead>
          <ol style={{ ...CARD, listStyle: "none", margin: 0, padding: 0, overflow: "hidden" }}>
            {shown.map((t, i) => <TargetRow key={t.id} t={t} noFans={!fanCount} rank={i + 1} runs={runs} teams={teams} mock={mock} teamSlug={teamSlug} T={T} color={c1} isMobile={isMobile} />)}
          </ol>
          {rows.length > SHOW && !all && <button type="button" onClick={() => setAll(true)} style={moreBtn(c1)}>Show all {rows.length} targets</button>}
          <Link to={`/portal/mock/${teamSlug}`} style={{ display: "block", padding: "13px 4px 0", fontFamily: BODY, fontSize: 15, fontWeight: 900, color: BLUE, textDecoration: "none" }}>See who {T} lands in the mock portal</Link>
        </section>
      )}
      {results.length > 0 && <Results list={results} T={T} teams={teams} isMobile={isMobile} />}
      {needs.length > 0 && <Needs needs={needs} left={left} byPos={byPos} runs={runs} T={T} needLevel={needLevel} color={BLUE} isMobile={isMobile} teams={teams} />}
      <Away list={fans?.away || []} mock={mock} teams={teams} T={T} isMobile={isMobile} color={c1} />
      <MissingSomeone T={T} isMobile={isMobile} color={BLUE} />
    </div>
  );
}
