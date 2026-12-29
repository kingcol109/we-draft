// src/components/prospectSim/EventRoom.jsx — event weeks as TAKEOVERS
// (Prospect Sim, user 2026-12-19: "every event should feel like an event").
//
// An event week starts from a launch card in the decision area
// (EventLaunch). Starting it takes over the whole screen, dressed for the
// room he's in: Indianapolis for the combine, his school for its pro day,
// the all-star game's, and each team's own colors and logo for its visit
// (with its GM and head coach in the room). Interviews are part test, part
// gut (utils/prospectSim/tests.js): quizzes on himself and the team, a
// memory match, a play-call recall. It ends on a result screen — what
// changed — and Continue moves on to the next week.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GOLD, LINE, MUTED, SOFT, BODY, BEBAS, H, label, GOOD, BAD, Btn, Choice, Logo, KeepInView, useMobile } from "./ui";
import { POSITIONS, ATTR_LABELS, moveStock, addRating, ovrOf, projection } from "../../utils/prospectSim/core";
import { fillQuestion, teamWants, answerScore } from "../../utils/prospectSim/interviews";
import { interviewPlan, matchScore, recallScore, QUIZ_RIGHT, QUIZ_WRONG, MATCH_PAIRS, MATCH_PAR_MS, RECALL_MS } from "../../utils/prospectSim/tests";
import { ALL_STAR_SNAPS, COMBINE_TESTS, runTest, runTestValue, testBoost } from "../../utils/prospectSim/drills";
import { proDayPlan, proDayAgentText, rerunStock, failures } from "../../utils/prospectSim/agent";
import { GAMES, gamesFor, defaultGame } from "../../sim/drills/positionDrills";
import { AGENT_NAME } from "../../utils/prospectSim/desk";
import { meterSpeed, interviewBonus, spendPrep, deskPost } from "../../utils/prospectSim/game";
import { combineBuzz } from "../../utils/prospectSim/desk";
import { bumpInterest } from "../../utils/prospectSim/draft";
import { TestGame } from "./Minigames";
import { FieldDrill, prospectOf } from "./FieldDrill";
import { heightText, inchesText } from "../../utils/prospectSim/measurables";

const teamName = (data, t) => { const b = data?.branding?.[t]; return b?.Team ? `${b.City || ""} ${b.Team}`.trim() : t; };
const nickOf = (data, t) => data?.branding?.[t]?.Team || t;
const projText = (rank) => { const p = projection(rank); return p.round ? `ROUND ${p.round}` : "UDFA"; };
const staffName = (data, t, slot) => data?.staff?.[t]?.[slot]?.n || null;
const hexA = (hex, a) => (/^#[0-9a-f]{6}$/i.test(hex || "") ? `${hex}${Math.round(a * 255).toString(16).padStart(2, "0")}` : hex);

// Each room's look: { c1, c2, logo, kicker, title }.
export const COMBINE_LOOK = { c1: "#0a2a5c", c2: "#d50a0a", logo: "/logos/nfl-combine.png", kicker: "INDIANAPOLIS", title: "NFL SCOUTING COMBINE" };
export function teamLook(data, t) {
  const b = data?.branding?.[t] || {};
  return { c1: b.Color1 || "#13233f", c2: b.Color2 || "#0b1426", logo: b.LogoDark || b.Logo1 || "", kicker: "TOP-30 VISIT", title: teamName(data, t).toUpperCase() };
}
export function schoolLook(school, name) {
  return { c1: school?.Color || school?.Color1 || "#13233f", c2: school?.AltColor || school?.Color2 || "#0b1426", logo: school?.LogoDark || school?.Logo1 || "", kicker: "PRO DAY", title: String(name || "").toUpperCase() };
}
export const allStarLook = (week) => ({ c1: "#0d3b2e", c2: "#c8a24a", logo: week?.logo || "", kicker: "ALL-STAR WEEK", title: String(week?.title || "ALL-STAR GAME").toUpperCase() });

// ── The takeover: the whole screen, in the room's colors.
export function Takeover({ look, sub, step, children }) {
  const m = useMobile();
  const scroller = useRef(null);
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("wd-sim-lock");
    return () => { if (!document.querySelector("[data-sim-frame]")) html.classList.remove("wd-sim-lock"); };
  }, []);
  useEffect(() => { scroller.current?.scrollTo?.({ top: 0 }); }, [step]);
  // In fullscreen only the fullscreen element shows: render into it.
  const host = useFullscreenHost();
  return createPortal(
    <div className="ps-fade" role="dialog" aria-label={look.title} style={{ position: "fixed", inset: 0, zIndex: 10030, background: "#070d18", color: "#fff", fontFamily: BODY, display: "flex", flexDirection: "column" }}>
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: `radial-gradient(900px 520px at 12% -8%, ${hexA(look.c1, 0.85)} 0%, transparent 70%), radial-gradient(700px 500px at 105% 110%, ${hexA(look.c2, 0.35)} 0%, transparent 70%), #070d18`, pointerEvents: "none" }} />
      {look.logo && <img aria-hidden="true" alt="" src={look.logo} style={{ position: "absolute", right: m ? -60 : -40, bottom: m ? -40 : -60, width: m ? 280 : 520, height: m ? 280 : 520, objectFit: "contain", opacity: 0.07, pointerEvents: "none" }} />}
      <div style={{ position: "relative", flexShrink: 0, display: "flex", alignItems: "center", gap: m ? 10 : 16, padding: m ? "12px 14px" : "16px 28px", background: `linear-gradient(90deg, ${hexA(look.c1, 0.95)} 0%, ${hexA(look.c1, 0.55)} 55%, transparent 100%)`, borderBottom: `3px solid ${look.c2}` }}>
        {look.logo && <div style={{ width: m ? 46 : 64, height: m ? 46 : 64, borderRadius: 14, background: "rgba(0,0,0,.25)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Logo src={look.logo} size={m ? 36 : 50} /></div>}
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ ...label, color: "rgba(255,255,255,.8)", fontSize: m ? 10 : 11 }}>{look.kicker}{sub ? ` · ${sub}` : ""}</div>
          <div style={{ ...H, fontSize: m ? 24 : 40, lineHeight: 1, overflowWrap: "anywhere" }}>{look.title}</div>
        </div>
      </div>
      <div ref={scroller} className="ps-scroll" style={{ position: "relative", flex: 1, minHeight: 0, overflowY: "auto", padding: m ? "16px 14px 40px" : "28px 28px 60px" }}>
        <div style={{ maxWidth: 820, margin: "0 auto", display: "grid", gap: 16 }}>{children}</div>
      </div>
    </div>,
    host,
  );
}
// Where page-covering layers go: the fullscreen element when there is one
// (nothing outside it shows), else the body.
export function useFullscreenHost() {
  const get = () => (typeof document !== "undefined" ? document.fullscreenElement || document.body : null);
  const [host, setHost] = useState(get);
  useEffect(() => {
    const on = () => setHost(get());
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  return host;
}
// A glass card inside a takeover.
export function Glass({ children, style, className = "" }) {
  return <div className={className} style={{ background: "rgba(10,18,34,.78)", border: "1px solid rgba(255,255,255,.12)", borderRadius: 18, padding: 18, backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", minWidth: 0, ...style }}>{children}</div>;
}
function Progress({ n, of }) {
  return (
    <div style={{ display: "flex", gap: 5 }}>
      {Array.from({ length: of }, (_, i) => <span key={i} style={{ flex: 1, height: 5, borderRadius: 9, background: i < n ? GOLD : i === n ? "rgba(246,162,29,.45)" : "rgba(255,255,255,.12)" }} />)}
    </div>
  );
}

// ── The launch card (the decision area, before the takeover).
export function EventLaunch({ look, when, lines = [], cta, onStart, children }) {
  const m = useMobile();
  return (
    // (No overflow: hidden on the card itself — in the season's scrolling
    // grid that lets the row squash it; the watermark clips in its own box.)
    <div className="ps-pop" style={{ position: "relative", flexShrink: 0, borderRadius: 20, border: `1px solid ${hexA(look.c2, 0.6) || LINE}`, background: `linear-gradient(115deg, ${hexA(look.c1, 0.9)} 0%, #0c1528 70%)`, padding: m ? 16 : 22 }}>
      {look.logo && (
        <div aria-hidden="true" style={{ position: "absolute", inset: 0, overflow: "hidden", borderRadius: 20, pointerEvents: "none" }}>
          <img alt="" src={look.logo} style={{ position: "absolute", right: -20, top: "50%", transform: "translateY(-50%)", width: m ? 150 : 220, height: m ? 150 : 220, objectFit: "contain", opacity: 0.14 }} />
        </div>
      )}
      <div style={{ position: "relative", maxWidth: 560 }}>
        <div style={{ ...label, color: GOLD }}>{look.kicker}{when ? ` · ${when}` : ""}</div>
        <div style={{ ...H, fontSize: m ? 30 : 40, lineHeight: 1.02, marginTop: 2 }}>{look.title}</div>
        {lines.length > 0 && <div style={{ display: "grid", gap: 4, marginTop: 10 }}>{lines.map((l) => <div key={l} style={{ fontSize: 14, fontWeight: 700, color: SOFT }}>• {l}</div>)}</div>}
        {children}
        {onStart && <Btn style={{ marginTop: 16 }} block={m} onClick={onStart}>{cta}</Btn>}
      </div>
    </div>
  );
}

// ── The memory match: flip two, find the pairs. → onDone(flips)
function MatchGame({ faces, onDone }) {
  const m = useMobile();
  const deck = useMemo(() => {
    const cards = faces.flatMap((f, i) => [{ k: `${i}a`, f }, { k: `${i}b`, f }]);
    for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
    return cards;
  }, [faces]);
  const [open, setOpen] = useState([]);
  const [found, setFound] = useState([]);
  const [flips, setFlips] = useState(0);
  const [peek, setPeek] = useState(true); // a two-second look at the board first
  const t0 = useRef(0);
  const [ms, setMs] = useState(0);
  const [done, setDone] = useState(false);
  useEffect(() => { const t = setTimeout(() => { setPeek(false); t0.current = Date.now(); }, 2000); return () => clearTimeout(t); }, []);
  // The stopwatch.
  useEffect(() => {
    if (peek || done) return undefined;
    const id = setInterval(() => setMs(Date.now() - t0.current), 100);
    return () => clearInterval(id);
  }, [peek, done]);
  const flip = (i) => {
    if (peek || open.length >= 2 || open.includes(i) || found.includes(deck[i].f)) return;
    const next = [...open, i];
    setOpen(next);
    if (next.length < 2) return;
    setFlips((n) => n + 1);
    const [a, b] = next;
    const hit = deck[a].f === deck[b].f;
    setTimeout(() => {
      setOpen([]);
      if (hit) {
        const f = [...found, deck[a].f];
        setFound(f);
        if (f.length >= faces.length) { const took = Date.now() - t0.current; setDone(true); setMs(took); setTimeout(() => onDone(took, flips + 1), 400); }
      }
    }, hit ? 350 : 750);
  };
  // Small enough to see the whole board at once (phones: 4 × 3).
  const cols = m ? 4 : 6;
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
        <div style={{ ...label, color: GOLD }}>{peek ? "MEMORIZE THE BOARD…" : `FIND THE ${faces.length} PAIRS`}</div>
        <div style={{ fontFamily: BEBAS, fontSize: m ? 20 : 24, whiteSpace: "nowrap", color: ms > faces.length * MATCH_PAR_MS ? BAD : "#fff" }}>{(ms / 1000).toFixed(1)}s <span style={{ color: MUTED, fontSize: m ? 13 : 15 }}>PAR {(faces.length * MATCH_PAR_MS / 1000).toFixed(0)}s</span></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))`, gap: m ? 7 : 10, maxWidth: m ? "none" : 620 }}>
        {deck.map((c, i) => {
          const shown = peek || open.includes(i) || found.includes(c.f);
          return (
            <button key={c.k} type="button" aria-label={shown ? "Card" : "Face-down card"} onClick={() => flip(i)} style={{
              aspectRatio: "1 / 1", borderRadius: 14, cursor: "pointer", border: `1px solid ${found.includes(c.f) ? GOOD : "rgba(255,255,255,.16)"}`,
              background: shown ? "#f4f6fa" : "linear-gradient(135deg,#1b2c4e,#0c1528)", display: "flex", alignItems: "center", justifyContent: "center", transition: "background .2s", padding: 8,
            }}>
              {shown ? <img src={c.f} alt="" style={{ width: "72%", height: "72%", objectFit: "contain" }} /> : <span style={{ fontFamily: BEBAS, fontSize: 26, color: "rgba(255,255,255,.25)" }}>?</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Play-call recall: the call for a few seconds, then which was it.
function RecallTest({ item, onPick }) {
  const [hidden, setHidden] = useState(false);
  const t0 = useRef(0);
  const [ms, setMs] = useState(0);
  useEffect(() => { const t = setTimeout(() => { setHidden(true); t0.current = Date.now(); }, RECALL_MS); return () => clearTimeout(t); }, []);
  useEffect(() => {
    if (!hidden) return undefined;
    const id = setInterval(() => setMs(Date.now() - t0.current), 100);
    return () => clearInterval(id);
  }, [hidden]);
  if (!hidden) {
    return (
      <div style={{ textAlign: "center", padding: "14px 0" }}>
        <div style={{ ...label, color: GOLD }}>REMEMBER THIS CALL</div>
        <div style={{ ...H, fontSize: 34, margin: "10px 0 14px" }}>{item.call.toUpperCase()}</div>
        <div style={{ height: 5, borderRadius: 9, background: "rgba(255,255,255,.12)", overflow: "hidden" }}><div style={{ height: "100%", background: GOLD, animation: `psClock ${RECALL_MS}ms linear both` }} /></div>
      </div>
    );
  }
  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, marginBottom: 12 }}>
        <div style={{ fontSize: 18, fontWeight: 800 }}>"Now — what was the call? Quick."</div>
        <div style={{ fontFamily: BEBAS, fontSize: 24, color: ms > 4000 ? BAD : "#fff", whiteSpace: "nowrap" }}>{(ms / 1000).toFixed(1)}s</div>
      </div>
      <div style={{ display: "grid", gap: 8 }}>{item.answers.map((a) => <Choice key={a.text} onClick={() => onPick(a, Date.now() - t0.current)}>{a.text}</Choice>)}</div>
    </>
  );
}

// ── An interview room: the plan's items one at a time.
// → onDone(scores [{ q, team, where, kind, score, right? }])
function InterviewRoom({ game, items: planned, where, team = null, data, onDone, onStep }) {
  const m = useMobile();
  const wants = useMemo(() => (team ? teamWants(team, game.seed) : { honest: 1, confident: 0.75, team: 0.9, football: 1 }), [team, game.seed]);
  const [i, setI] = useState(0);
  const [scores, setScores] = useState([]);
  const [said, setSaid] = useState(null); // feedback on the last answer
  const faces = useMemo(() => {
    const logos = Object.values(data?.branding || {}).map((b) => b.Logo1 || b.LogoDark).filter(Boolean);
    const out = [];
    while (out.length < MATCH_PAIRS && logos.length) out.push(logos.splice(Math.floor(Math.random() * logos.length), 1)[0]);
    return out;
  }, [data]);
  // (No logos to deal, no memory test.)
  const items = useMemo(() => planned.filter((x) => x.kind !== "match" || faces.length >= 3), [planned, faces]);
  useEffect(() => { if (!items.length) onDone([]); }, [items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onStep?.(i); }, [i]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!items.length) return null;
  const item = items[i];
  const pos = POSITIONS[game.player.pos].label;
  const tName = team ? teamName(data, team) : "the team";
  const record = (score, extra = {}, feedback = null) => {
    const s = [...scores, { q: item.id, team, where, kind: item.kind, score, ...extra }];
    setScores(s);
    setSaid(feedback);
    setTimeout(() => {
      setSaid(null);
      if (i + 1 >= items.length) onDone(s);
      else setI(i + 1);
    }, feedback ? 1700 : 300);
  };
  const bonus = interviewBonus(game);
  const quiz = (a) => record((a.right ? QUIZ_RIGHT : QUIZ_WRONG) + bonus, { right: !!a.right }, { tone: a.right ? "good" : "bad", text: a.right ? `Correct. ${item.why || ""}` : `Not quite. ${item.why || ""}` });
  const gut = (a) => {
    const sc = answerScore(a, wants) + bonus;
    record(sc, {}, { tone: "flat", text: sc > 0.35 ? "Nods around the table. Somebody writes something down." : sc < -0.15 ? "A long pause. Nobody writes anything down." : "They move on to the next one." });
  };
  const kindLabel = { quiz: item.topic || "QUIZ", gut: "GUT CHECK", match: "MENTAL TEST · MEMORY", recall: "MENTAL TEST · PLAY CALL" }[item.kind];
  return (
    <Glass key={item.id} style={{ padding: m ? 16 : 22 }}>
      <Progress n={i} of={items.length} />
      <div style={{ ...label, color: GOLD, marginTop: 12 }}>{kindLabel} · {i + 1} OF {items.length}</div>
      {said ? (
        <div className="ps-pop" style={{ fontSize: 20, fontWeight: 800, lineHeight: 1.35, marginTop: 12, color: said.tone === "good" ? GOOD : said.tone === "bad" ? BAD : SOFT }}>{said.text}</div>
      ) : item.kind === "match" ? (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: SOFT, marginBottom: 10 }}>"Quick one. Every logo has a twin. The clock starts when the cards flip over — find them all, fast."</div>
          <MatchGame faces={faces} onDone={(took, flips) => { const sc = matchScore(took, faces.length); record(sc, { ms: took, flips }, { tone: sc > 0.5 ? "good" : sc < 0 ? "bad" : "flat", text: `${(took / 1000).toFixed(1)} seconds. ${sc > 0.5 ? "The psychologist smiles." : sc < 0 ? "The psychologist makes a note." : "Fine. Not special."}` }); }} />
        </div>
      ) : item.kind === "recall" ? (
        <div style={{ marginTop: 10 }}><RecallTest item={item} onPick={(a, took) => { const sc = recallScore(!!a.right, took); record(sc + bonus, { right: !!a.right, ms: took }, { tone: a.right ? (sc > 0.7 ? "good" : "flat") : "bad", text: a.right ? `Got it in ${(took / 1000).toFixed(1)} seconds.${sc > 0.7 ? " Word for word." : " Right, but slow."}` : `It was "${item.call}."` }); }} /></div>
      ) : (
        <>
          <div style={{ fontSize: m ? 18 : 21, fontWeight: 800, margin: "10px 0 14px", lineHeight: 1.35 }}>"{fillQuestion(item.q, { team: tName, last: game.player.last, pos })}"</div>
          <div style={{ display: "grid", gap: 8 }}>{item.answers.map((a) => <Choice key={a.text} onClick={() => (item.kind === "quiz" ? quiz(a) : gut(a))}>{fillQuestion(a.text, { pos: pos.toLowerCase() })}</Choice>)}</div>
        </>
      )}
    </Glass>
  );
}

// What an interview went: "3 of 4 right" and the total.
const interviewLine = (scores) => {
  const tests = scores.filter((s) => s.right != null);
  const right = tests.filter((s) => s.right).length;
  const match = scores.find((s) => s.flips != null);
  return [tests.length ? `${right} of ${tests.length} test questions right` : null, match ? `Memory test: ${match.flips} flips` : null].filter(Boolean).join(" · ");
};

// ── The combine: measurements, testing (a meter each), the formal interview.
export function CombineRoom({ game, data, facts, week, onDone }) {
  const m = useMobile();
  const [g, setG] = useState(game);
  const [i, setI] = useState(-1); // -1: measurements
  const [results, setResults] = useState([]);
  const [phase, setPhase] = useState("measure"); // measure | test | interview
  const items = useMemo(() => interviewPlan(game, { where: "combine", facts }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const test = COMBINE_TESTS[i];
  // A test's minigame: the stride, the cuts and the bench measure their own
  // number (value); the jumps are the meter (exec).
  const go = ({ exec, value }) => {
    const res = test.id === "bench" && value != null ? runTestValue(g, test, value) : runTest(g, test, exec);
    let next = res.stock ? moveStock(g, res.stock, `${test.label}: ${res.display}`) : g;
    const boost = testBoost(test, res);
    if (boost) next = addRating(next, boost);
    setResults([...results, { test, res }]);
    setG(next);
    setTimeout(() => { if (i + 1 >= COMBINE_TESTS.length) setPhase("interview"); else setI(i + 1); }, 900);
  };
  const interviewed = (scores) => {
    const w = g.weights?.interviews ?? 1;
    const total = scores.reduce((t, s) => t + s.score, 0);
    let next = spendPrep(moveStock(g, Math.round(total * 2 * w), "Combine interviews"));
    // The desk reacts to anything wild.
    combineBuzz(next, results).reverse().forEach((b) => { next = deskPost(next, { kind: "desk", ...b }); });
    next = { ...next, results: { ...next.results, combine: Object.fromEntries(results.map((x) => [x.test.id, x.res.display])), combineRaw: Object.fromEntries(results.map((x) => [x.test.id, x.res.value])), interviews: [...next.results.interviews, ...scores] } };
    onDone(next, {
      lines: [
        ...results.map(({ test: t, res }) => ({ label: t.label, value: res.display, tone: res.score >= 1 ? "good" : res.score <= -1 ? "bad" : "flat" })),
        { label: "Formal interview", value: interviewLine(scores) || "Done", tone: total > 0.5 ? "good" : total < 0 ? "bad" : "flat" },
      ],
    });
  };
  const frame = [["HEIGHT", heightText(g.player.height)], ["WEIGHT", `${g.player.weight} LBS`], ["ARM", inchesText(g.player.arm)], ["HAND", inchesText(g.player.hand)]];
  return (
    <Takeover look={COMBINE_LOOK} sub={week?.when || ""} step={`${phase}-${i}`}>
      {phase !== "interview" && <Glass>
        <div style={{ ...label, color: GOLD }}>{phase === "measure" ? "STEP 1 · THE WEIGH-IN" : "MEASURED"}</div>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${m ? 2 : 4}, minmax(0,1fr))`, gap: 8, marginTop: 10 }}>
          {frame.map(([k, v]) => (
            <div key={k} style={{ background: "rgba(255,255,255,.05)", border: "1px solid rgba(255,255,255,.1)", borderRadius: 12, padding: "8px 12px" }}>
              <div style={{ ...label, fontSize: 9 }}>{k}</div>
              <div style={{ fontFamily: BEBAS, fontSize: 28, lineHeight: 1.05 }}>{v}</div>
            </div>
          ))}
        </div>
        {phase === "measure" && <Btn style={{ marginTop: 14 }} block={m} onClick={() => { setPhase("test"); setI(0); }}>ON TO TESTING →</Btn>}
      </Glass>}
      {phase === "test" && (
        <Glass>
          <div style={{ ...label, color: GOLD }}>STEP 2 · TESTING</div>
          {results.map(({ test: t, res }) => (
            <div key={t.id} className="ps-pop" style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: `1px solid ${LINE}`, fontSize: 15, fontWeight: 800 }}>
              <span>{t.label}</span><span style={{ fontFamily: BEBAS, fontSize: 24, color: res.score >= 1 ? GOLD : res.score <= -1 ? BAD : "#fff" }}>{res.display}</span>
            </div>
          ))}
          {phase === "test" && test && (
            <KeepInView dep={i}><div style={{ marginTop: 14 }}><div style={{ ...H, fontSize: 26, marginBottom: 8 }}>{test.label.toUpperCase()} <span style={{ color: MUTED, fontSize: 17 }}>· {i + 1} OF {COMBINE_TESTS.length}</span></div><TestGame key={test.id} game={g} test={test} onDone={go} speed={meterSpeed(g, 1.1 + i * 0.12)} /></div></KeepInView>
          )}
        </Glass>
      )}
      {phase === "interview" && (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {results.map(({ test: t, res }) => <span key={t.id} style={{ background: "rgba(10,18,34,.78)", border: "1px solid rgba(255,255,255,.12)", borderRadius: 999, padding: "4px 10px", fontSize: 12, fontWeight: 800 }}>{t.label} <span style={{ color: res.score >= 1 ? GOLD : res.score <= -1 ? BAD : "#fff" }}>{res.display}</span></span>)}
          </div>
          <div style={{ ...H, fontSize: 26 }}>STEP 3 · THE FORMAL INTERVIEW</div>
          <InterviewRoom game={g} items={items} where="combine" data={data} onDone={interviewed} />
        </>
      )}
    </Takeover>
  );
}

// ── Top-30 visits: each team's building, one after another. picked: teams.
export function VisitsRoom({ game, data, facts, picked, onDone }) {
  const [at, setAt] = useState(0);
  const [g, setG] = useState(game);
  const [log, setLog] = useState([]);
  const team = picked[at];
  const items = useMemo(() => interviewPlan(g, { where: "visit", team, nick: nickOf(data, team), facts }), [team]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = (scores) => {
    const w = g.weights?.interviews ?? 1;
    const total = scores.reduce((t, s) => t + s.score, 0);
    let next = bumpInterest(g, team, 4 + Math.round(total * 14 * w));
    next = { ...spendPrep(next), visits: [...next.visits, team], results: { ...next.results, interviews: [...next.results.interviews, ...scores] } };
    const entry = { label: teamName(data, team), value: interviewLine(scores) || "Done", tone: total > 0.6 ? "good" : total < 0 ? "bad" : "flat" };
    if (at + 1 >= picked.length) onDone(next, { lines: [...log, entry], look: teamLook(data, team) });
    else { setG(next); setLog([...log, entry]); setAt(at + 1); }
  };
  const gm = staffName(data, team, "GM");
  const hc = staffName(data, team, "HC");
  return (
    <Takeover key={team} look={teamLook(data, team)} sub={`VISIT ${at + 1} OF ${picked.length}`} step={at}>
      <Glass style={{ display: "flex", gap: 14, alignItems: "center" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ ...label, color: GOLD }}>IN THE ROOM</div>
          <div style={{ fontSize: 16, fontWeight: 800, marginTop: 4, lineHeight: 1.4 }}>
            {[gm && `GM ${gm}`, hc && `Head coach ${hc}`].filter(Boolean).join(" · ") || `The ${nickOf(data, team)} front office`}
          </div>
          <div style={{ color: SOFT, fontSize: 13, fontWeight: 700, marginTop: 2 }}>A quiz on you, a quiz on them, and the questions with no right answer.</div>
        </div>
      </Glass>
      <InterviewRoom key={team} game={g} items={items} where="visit" team={team} data={data} onDone={done} />
    </Takeover>
  );
}

// ── Pro day at his school: the agent's plan for his combine numbers (stand on a number — safe — or run it again —
// risky: worse is worse than staying home), the re-runs, then on-field work in the 3D sim.
const REP_STOCK = (g, r, risk = 1) => Math.round((r.win ? 1 : -1) * (r.big ? 4 : 2) * (g.weights?.field ?? 1) * risk);
export function ProDayRoom({ game, school, onDone }) {
  const m = useMobile();
  const plan = useMemo(() => proDayPlan(game), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [calls, setCalls] = useState(() => Object.fromEntries(plan.map((p) => [p.test.id, p.call])));
  const [phase, setPhase] = useState(plan.length ? "plan" : "field");
  const [g, setG] = useState(game);
  const [i, setI] = useState(0);
  const [log, setLog] = useState([]);
  const reruns = plan.filter((p) => calls[p.test.id] === "rerun");
  const field = useMemo(() => {
    const list = gamesFor(game.player.pos);
    const lost = failures(game).lostGames.filter((id) => list.some((x) => x.id === id));
    // what went wrong at the all-star week first, then the rest of his position's games
    return [...new Set([...lost, ...list.map((x) => x.id)])].slice(0, 3).map((id) => GAMES[id]);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const rerun = (p) => ({ exec, value }) => {
    const res = p.test.id === "bench" && value != null ? runTestValue(g, p.test, value) : runTest(g, p.test, exec);
    const stock = rerunStock(g, p, res);
    const better = res.z >= p.z;
    let next = moveStock(g, stock, `Pro day re-run: ${p.test.label} ${res.display}`);
    if (better) next = { ...next, results: { ...next.results, combine: { ...next.results.combine, [p.test.id]: res.display }, combineRaw: { ...next.results.combineRaw, [p.test.id]: res.value } } };
    setLog([...log, { label: `${p.test.label} (re-run)`, value: `${p.display} → ${res.display}`, tone: better ? "good" : "bad", note: better ? "The new number counts." : "Worse — and every scout saw it." }]);
    setG(next);
    setTimeout(() => { if (i + 1 >= reruns.length) { setPhase("field"); setI(0); } else setI(i + 1); }, 1100);
  };
  const rep = (x) => (r) => {
    const stock = REP_STOCK(g, r, x.risk ?? 1);
    setG(stock ? moveStock(g, stock, `Pro day: ${x.title.toLowerCase()}`) : g);
    setLog([...log, { label: titleCase(x.title), value: r.win ? (r.big ? "ELITE" : "WON") : r.big ? "ROUGH" : "LOST", tone: r.win ? "good" : "bad", note: r.text, game: x.id, win: r.win }]);
    setI(i + 1);
  };
  const finish = () => onDone({ ...g, results: { ...g.results, proDay: log.map((x) => ({ id: x.game || x.label, label: x.value })) } },
    { lines: log.map((x) => ({ label: x.label, value: x.value, tone: x.tone === "good" ? "good" : "bad" })) });
  const steps = (phase === "plan" ? 0 : phase === "retest" ? 1 + i : 1 + reruns.length + i);
  return (
    <Takeover look={schoolLook(school, `${game.player.school} Pro Day`)} sub="SCOUTS FROM ALL 32 TEAMS" step={`${phase}-${i}`}>
      <Glass>
        <Progress n={phase === "plan" ? 0 : steps} of={reruns.length + field.length + 1} />
        {log.map((x, k) => (
          <div key={k} className="ps-pop" style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 0", borderBottom: `1px solid ${LINE}`, fontWeight: 800 }}>
            <span style={{ minWidth: 0 }}>{x.label}<span style={{ display: "block", color: MUTED, fontSize: 12 }}>{x.note}</span></span>
            <span style={{ fontFamily: BEBAS, fontSize: 22, color: x.tone === "good" ? GOOD : BAD, whiteSpace: "nowrap" }}>{x.value}</span>
          </div>
        ))}
        {phase === "plan" && (
          <div style={{ marginTop: 12 }}>
            <AgentBox text={proDayAgentText(plan)} />
            <div style={{ ...label, margin: "12px 0 6px" }}>YOUR COMBINE NUMBERS · STAND ON IT (SAFE) OR RUN IT AGAIN (RISKY)</div>
            <div style={{ display: "grid", gap: 8 }}>
              {plan.map((p) => {
                const c = calls[p.test.id];
                const opt = (val, text, color) => (
                  <button type="button" onClick={() => setCalls({ ...calls, [p.test.id]: val })} style={{ minHeight: 38, padding: "0 12px", borderRadius: 10, border: `1px solid ${c === val ? color : LINE}`, background: c === val ? `${color}22` : "transparent", color: c === val ? "#fff" : SOFT, fontFamily: BEBAS, fontSize: 16, letterSpacing: "0.04em", cursor: "pointer" }}>{text}</button>
                );
                return (
                  <div key={p.test.id} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: m ? "wrap" : "nowrap", padding: "10px 12px", borderRadius: 14, border: `1px solid ${LINE}`, background: "rgba(255,255,255,.03)" }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 900 }}>{p.test.label} <span style={{ fontFamily: BEBAS, fontSize: 20, color: p.z < -0.4 ? BAD : p.z > 0.6 ? GOOD : "#fff" }}>{p.display}</span>{p.call === "rerun" && <span style={{ color: GOLD, fontSize: 11, fontWeight: 900, marginLeft: 8 }}>AGENT: RE-RUN</span>}</div>
                      <div style={{ color: MUTED, fontSize: 12, fontWeight: 700 }}>{p.why}</div>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>{opt("stand", "STAND · SAFE", GOOD)}{opt("rerun", "RE-RUN · RISKY", BAD)}</div>
                  </div>
                );
              })}
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
              <Btn primary={false} style={{ width: "auto", flex: 1 }} onClick={() => setCalls(Object.fromEntries(plan.map((p) => [p.test.id, "stand"])))}>PLAY IT SAFE</Btn>
              <Btn primary={false} style={{ width: "auto", flex: 1 }} onClick={() => setCalls(Object.fromEntries(plan.map((p) => [p.test.id, p.call])))}>AGENT'S PLAN</Btn>
            </div>
            <Btn style={{ marginTop: 10 }} onClick={() => { setPhase(reruns.length ? "retest" : "field"); setI(0); }}>{reruns.length ? `START — RE-RUN ${reruns.length} →` : "START — ON-FIELD WORK →"}</Btn>
          </div>
        )}
        {phase === "retest" && reruns[i] && (
          <KeepInView dep={`r${i}`}><div style={{ marginTop: 14 }}>
            <div style={{ ...H, fontSize: 26, marginBottom: 4 }}>{reruns[i].test.label.toUpperCase()} <span style={{ color: MUTED, fontSize: 17 }}>· RE-RUN · BEAT {reruns[i].display}</span></div>
            <TestGame key={reruns[i].test.id} game={g} test={reruns[i].test} onDone={rerun(reruns[i])} />
          </div></KeepInView>
        )}
        {phase === "field" && (field[i]
          ? <KeepInView dep={`f${i}`}><div style={{ marginTop: 14 }}><FieldDrill key={field[i].id} game={field[i].id} prospect={prospectOf(g)} seed={g.seed + 31 * (i + 1)} level={0.95} label={`ON-FIELD ${i + 1} OF ${field.length}`} onDone={rep(field[i])} /></div></KeepInView>
          : <Btn style={{ marginTop: 14 }} onClick={finish}>FINISH YOUR PRO DAY</Btn>)}
      </Glass>
    </Takeover>
  );
}
const titleCase = (t) => t.toLowerCase().replace(/(^|[\s-])([a-z0-9])/g, (x) => x.toUpperCase());
function AgentBox({ text }) {
  return (
    <div style={{ background: "rgba(75,139,214,.1)", border: "1px solid rgba(75,139,214,.35)", borderRadius: 14, padding: "10px 14px" }}>
      <div style={{ ...label, fontSize: 10 }}>YOUR AGENT · {AGENT_NAME.toUpperCase()}</div>
      <div style={{ fontWeight: 700, marginTop: 2, lineHeight: 1.4 }}>{text}</div>
    </div>
  );
}

// ── The all-star week: practice reps in the 3D sim — a different one of his position's games each rep.
export function AllStarRoom({ game, week, onDone }) {
  const [g, setG] = useState(game);
  const [snaps, setSnaps] = useState([]);
  const list = useMemo(() => {
    const gs = gamesFor(game.player.pos);
    const first = defaultGame(game.player.pos);
    return [GAMES[first], ...gs.filter((x) => x.id !== first)].filter(Boolean);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = list[snaps.length % list.length];
  const rep = (r) => {
    const stock = REP_STOCK(g, r, cur.risk ?? 1);
    setSnaps([...snaps, { ...r, game: cur.id, title: cur.title }]);
    setG(stock ? moveStock(g, stock, `All-star practice: ${r.win ? "won" : "lost"} a ${cur.title.toLowerCase()} rep`) : g);
  };
  const finish = () => onDone({ ...g, results: { ...g.results, allStar: snaps.map((s) => ({ game: s.game, win: s.win, big: s.big })) } },
    { lines: snaps.map((s, k) => ({ label: `Rep ${k + 1} · ${titleCase(s.title)}: ${s.text}`, value: s.win ? "WON" : "LOST", tone: s.win ? "good" : "bad" })) });
  return (
    <Takeover look={allStarLook(week)} sub={week?.when || ""} step={snaps.length}>
      <Glass>
        <Progress n={snaps.length} of={ALL_STAR_SNAPS} />
        <div style={{ ...label, color: GOLD, marginTop: 12 }}>PRACTICE · REP {Math.min(snaps.length + 1, ALL_STAR_SNAPS)} OF {ALL_STAR_SNAPS} · EVERY SCOUT IS WATCHING</div>
        {snaps.map((s, k) => <div key={k} className="ps-pop" style={{ marginTop: 8, fontWeight: 800, color: s.win ? GOOD : BAD, fontSize: 15 }}>Rep {k + 1} · {titleCase(s.title)}: {s.text}</div>)}
        {snaps.length < ALL_STAR_SNAPS
          ? <div style={{ marginTop: 12 }}><FieldDrill key={snaps.length} game={cur.id} prospect={prospectOf(g)} seed={g.seed + 101 * (snaps.length + 1)} level={1.03} onDone={rep} /></div>
          : <Btn style={{ marginTop: 14 }} onClick={finish}>FINISH THE WEEK</Btn>}
      </Glass>
    </Takeover>
  );
}

// ── The result screen: what changed, then Continue (the next week).
export function ResultRoom({ look, title, before, after, lines = [], data, onContinue }) {
  const m = useMobile();
  const moved = before.stock.rank - after.stock.rank;
  const ovr = [ovrOf(before), ovrOf(after)];
  const rated = Object.keys(after.ratings).filter((k) => after.ratings[k] !== before.ratings[k]).map((k) => ({ k, d: after.ratings[k] - before.ratings[k], v: after.ratings[k] }));
  const teams = Object.keys(after.interest || {}).map((t) => ({ t, d: (after.interest[t] ?? 0) - (before.interest?.[t] ?? 0), v: after.interest[t] })).filter((x) => x.d).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 6);
  const tone = (x) => (x > 0 ? GOOD : x < 0 ? BAD : MUTED);
  const since = (after.stock.start ?? before.stock.rank) - after.stock.rank;
  const big = (k, v, color, small) => (
    <div style={{ background: "rgba(255,255,255,.05)", border: "1px solid rgba(255,255,255,.1)", borderRadius: 14, padding: "10px 14px", minWidth: 0 }}>
      <div style={{ ...label, fontSize: 10 }}>{k}</div>
      <div style={{ fontFamily: BEBAS, fontSize: m ? 30 : 36, lineHeight: 1.05, color }}>{v}</div>
      {small && <div style={{ color: SOFT, fontSize: 12, fontWeight: 800 }}>{small}</div>}
    </div>
  );
  return (
    <Takeover look={{ ...look, kicker: "RESULTS", title }} step="result">
      <Glass className="ps-pop">
        <div style={{ ...label, color: GOLD }}>WHAT CHANGED</div>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${m ? 2 : 4}, minmax(0,1fr))`, gap: 8, marginTop: 10 }}>
          {big("BIG BOARD", `#${after.stock.rank}`, tone(moved), moved ? `${moved > 0 ? "▲" : "▼"} ${Math.abs(moved)} from #${before.stock.rank}` : "Held steady")}
          {big("OVERALL", ovr[1], tone(ovr[1] - ovr[0]), ovr[1] !== ovr[0] ? `${ovr[1] > ovr[0] ? "+" : ""}${ovr[1] - ovr[0]}` : "No change")}
          {big("PROJECTION", projText(after.stock.rank), tone(moved), projText(before.stock.rank) !== projText(after.stock.rank) ? `Was ${projText(before.stock.rank)}` : "Same round")}
          {big("SINCE DECLARING", since === 0 ? "EVEN" : `${since > 0 ? "▲" : "▼"} ${Math.abs(since)}`, tone(since), `Started #${after.stock.start ?? before.stock.rank}`)}
        </div>
      </Glass>
      {lines.length > 0 && (
        <Glass>
          <div style={{ ...label, color: GOLD }}>THE WEEK</div>
          {lines.map((l) => (
            <div key={l.label} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 0", borderBottom: `1px solid ${LINE}`, fontWeight: 800, fontSize: 14 }}>
              <span style={{ minWidth: 0 }}>{l.label}</span><span style={{ color: l.tone === "good" ? GOOD : l.tone === "bad" ? BAD : "#fff", textAlign: "right" }}>{l.value}</span>
            </div>
          ))}
        </Glass>
      )}
      {(rated.length > 0 || teams.length > 0) && (
        <Glass>
          {rated.length > 0 && (
            <>
              <div style={{ ...label, color: GOLD }}>RATINGS</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                {rated.map((r) => <span key={r.k} style={{ background: "rgba(255,255,255,.05)", border: `1px solid ${LINE}`, borderRadius: 999, padding: "5px 10px", fontSize: 13, fontWeight: 800 }}>{ATTR_LABELS[r.k] || r.k} {r.v} <span style={{ color: tone(r.d) }}>{r.d > 0 ? "+" : ""}{r.d}</span></span>)}
              </div>
            </>
          )}
          {teams.length > 0 && (
            <>
              <div style={{ ...label, color: GOLD, marginTop: rated.length ? 14 : 0 }}>TEAM INTEREST</div>
              <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
                {teams.map((x) => (
                  <div key={x.t} style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 800, fontSize: 14 }}>
                    <Logo src={data?.branding?.[x.t]?.LogoDark || data?.branding?.[x.t]?.Logo1} size={24} />
                    <span style={{ flex: 1, minWidth: 0 }}>{teamName(data, x.t)}</span>
                    <span style={{ color: tone(x.d) }}>{x.d > 0 ? "+" : ""}{x.d}</span><span style={{ color: MUTED, width: 40, textAlign: "right" }}>{x.v}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Glass>
      )}
      <div><Btn block={m} onClick={onContinue}>CONTINUE TO NEXT WEEK →</Btn></div>
    </Takeover>
  );
}
