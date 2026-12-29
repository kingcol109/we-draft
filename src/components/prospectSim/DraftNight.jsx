// src/components/prospectSim/DraftNight.jsx — draft night (Prospect Sim).
//
// Built ON the Draft Sim (user, 2026-12-19: "use the draft sim as the
// backbone"): the same hook (useDraftSim — its pacing, clock, "the pick is
// in", the pick card) and the same broadcast screen (SimBroadcast — the
// stage, the bar with its speeds and Skip To, the Draft / Draft Board /
// Roster tabs and the live desk). Every team is CPU; he's slotted into the
// real 2027 class (draft.js startDraftNight). Where a Draft Sim user's war
// room would be, the console's first tab is his: YOUR NIGHT — his agent
// talking, teams calling, the agent's decisions, and the controls.
//
// Pacing is the user's: the Draft Sim's speeds (Normal / Broadcast /
// Instant), Next Pick, and Skip To the next moment or his range. Any skip
// stops at a decision point (a team's call, one of the agent's decisions —
// draft.js DRAFT_DECISIONS), and at his pick.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useDraftSim from "../draftSim/useDraftSim";
import SimBroadcast, { SIM_CSS } from "../draftSim/SimBroadcast";
import { ANALYSTS } from "../../utils/draftSim/analysts";
import { stepCpu, currentPick } from "../../utils/draftSim/engine";
import { GOLD, LINE, MUTED, SOFT, BEBAS, H, label, Panel, Btn, Choice, Logo, Avatar, useMobile } from "./ui";
import { POSITIONS, projection } from "../../utils/prospectSim/core";
import { questionsFor, fillQuestion, teamWants, answerScore } from "../../utils/prospectSim/interviews";
import { interviewBonus } from "../../utils/prospectSim/game";
import { startDraftNight, prospectEntry, boardWithYou, yourPick, dueDecision, applyDecision, boardSpot, YOU_ID } from "../../utils/prospectSim/draft";
import { AGENT_NAME } from "../../utils/prospectSim/desk";

const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"}`;
const teamName = (data, t) => { const b = data?.branding?.[t]; return b?.Team ? `${b.City || ""} ${b.Team}`.trim() : t; };
const nick = (data, t) => data?.branding?.[t]?.Team || t;
const teamLogo = (data, t) => data?.branding?.[t]?.LogoDark || data?.branding?.[t]?.Logo1 || "";
const teamColor = (data, t) => data?.branding?.[t]?.Color1 || "#13233f";
const analyst = (id) => ANALYSTS.find((a) => a.id === id) || ANALYSTS[0];

// The agent's running commentary, from where the draft is: honest about
// when it's too early, and steady when he slides (user, 2026-12-19).
const pickLine = (list, n) => list[Math.abs(n) % list.length];
const roundOfPick = (sim, overall) => sim.picks.find((p) => p.overall === overall)?.round || 1;
export function agentTalk({ game, sim, pr, data, spot }) {
  const pick = sim.done ? null : currentPick(sim);
  const last = game.player.last;
  const first = game.player.first;
  const pos = POSITIONS[game.player.pos];
  const youInt = game.interest || {};
  const n = sim.idx;
  if (!pick) return "Stay close to the phone.";
  const rd = pick.round || roundOfPick(sim, pick.overall);
  const myRd = pr.round || 8;
  const liked = (youInt[pick.owner] ?? 0) >= 50;
  // A team that likes him on the clock — only worth a breath if he's anywhere near.
  if (liked && (!pr.lo || pick.overall >= pr.lo - 12)) {
    return game.visits?.includes(pick.owner)
      ? pickLine([`The ${nick(data, pick.owner)} are on the clock. You were in their building last month. Breathe.`, `${nick(data, pick.owner)} on the clock. Their GM told me you were the best visit they had. Doesn't mean it's tonight.`], n)
      : pickLine([`The ${nick(data, pick.owner)} are on the clock. They've asked about you more than once.`, `${nick(data, pick.owner)}. They like you. Whether they like you HERE is a different question.`], n);
  }
  const made = sim.idx > 0 ? sim.picks[sim.idx - 1] : null;
  const p = made?.selection && sim.byId[made.selection];
  if (p && p.Position === pos.sim && p.id !== YOU_ID && (!pr.lo || pick.overall >= pr.lo - 40)) {
    const gone = sim.picks.filter((x) => x.selection && sim.byId[x.selection]?.Position === pos.sim && x.selection !== YOU_ID).length;
    return `${p.First} ${p.Last} just went. That's ${gone} ${pos.sim}${gone === 1 ? "" : "s"} off the board.${spot?.posRank && gone >= spot.posRank - 1 ? ` You're next in line, ${last}.` : ""}`;
  }
  // Too early: he's honest about it.
  if (pr.lo && rd < myRd) {
    const day = myRd >= 4 ? "Day 3" : myRd >= 2 ? "Day 2" : "later tonight";
    if (rd === 1 && myRd >= 2) return pickLine([`Round 1 is probably too early for us. Enjoy the show — our phone starts ringing ${day}.`, `Nobody's calling in the first round, ${first}, and that's okay. Most teams have you ${day}.`, `Realistically? Not tonight. Watch who goes — it tells us who's left for ${day}.`], n);
    if (pr.lo - pick.overall > 25) return pickLine([`${pr.lo - pick.overall} picks until your range. Eat something. It's a long night.`, `Still early for us. Teams have you around pick ${pr.lo}.`, `If a team jumps early, great. Mostly we're waiting.`], n);
  }
  if (pr.lo && pick.overall >= pr.lo && pick.overall <= pr.hi) return pickLine(["This is your range. Phone face up. Every ring could be it.", "We're in it now. Any of these teams could be the one.", `Your window, ${first}. Breathe.`], n);
  if (pr.lo && pick.overall < pr.lo) return pickLine(["Getting close. A team could jump up for you here.", `Couple of picks from your range. Stay ready.`], n);
  // Sliding past his range.
  if (pr.hi && pick.overall > pr.hi) {
    const past = pick.overall - pr.hi;
    if (past <= 12) return pickLine([`We're past where the board had you. That's fine — it only takes one.`, `A little past your range. Happens every year. Someone's going to feel like they stole you.`], n);
    if (past <= 40) return pickLine([`I'm working the phones. A couple of teams told me you're still on their board.`, `I know. It stings. Teams are taking need right now — you're the best player left at your spot.`, `The slide is a chip on your shoulder. Use it.`], n);
    return pickLine([`Head up, ${first}. The team that gets you thinks it stole you. That's a good way to start a career.`, `If it comes to free agency, we pick the team. That's real leverage. Hang in.`, `Some of the best players I've represented went late. Stay with me.`], n);
  }
  return pickLine(["Stay close to the phone.", "Projections are guesses. It only takes one team."], n);
}
// What a team says on the call — never "we're taking you": either way it
// stays open-ended, so the pick itself is the reveal.
const CALL_CLOSE = [
  "\"Appreciate the time, {first}. Keep that phone close.\" Click.",
  "\"Good talk. We'll see how the board falls.\" Click.",
  "\"That's what we needed to hear. Stay by the phone.\" Click.",
  "\"We've got a few things to sort out up here. Talk soon.\" Click.",
  "\"Thanks, {first}. Enjoy tonight, whatever happens.\" Click.",
];
export function DraftNight({ game, data, school, onDone, onNewGame }) {
  const logo = school?.LogoDark || school?.Logo1 || "";
  // The engine state (him on every team's board) and the data the broadcast
  // reads (the board with him in it; a draft-night opening on the desk).
  const prepared = useMemo(() => {
    if (!data || data.error || !data.board) return null;
    const initial = startDraftNight(game, data, { logo });
    const spot = boardSpot(game, data.board);
    const entry = { ...prospectEntry(game, logo), positionRank: spot?.posRank || null };
    const name = `${game.player.first} ${game.player.last}`;
    const opening = [
      { analyst: analyst("wedraft"), text: `The ${data.year} NFL Draft is LIVE.`, lines: [`${name} (${game.player.pos}, ${game.player.school}) is in the green room${spot ? ` — No. ${spot.overall} on the We-Draft.com Big Board, ${spot.pos}${spot.posRank} in the class` : ""}.`], delay: 0 },
    ];
    return { initial, data: { ...data, board: boardWithYou(data.board, entry), opening } };
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!prepared) return <Panel>{data?.error ? "Couldn't load the 2027 draft." : "Setting up draft night…"}</Panel>;
  return <Night game={game} data={prepared.data} initial={prepared.initial} onDone={onDone} onNewGame={onNewGame} />;
}

function Night({ game, data, initial, onDone, onNewGame }) {
  const m = useMobile();
  const s = useDraftSim(data, { userTeams: [], rounds: 7, seed: game.seed, cpuTrades: "less", variance: "normal", initial, speed: "normal" });
  const [decision, setDecision] = useState(null); // { kind: "call" | "agent", … }
  const [skip, setSkip] = useState(null); // null | { to (overall pick), label }
  const [started, setStarted] = useState(false);
  const [focus, setFocus] = useState(0);
  // A team said yes: no skipping past the card going in (his pick gets its
  // full Draft Sim reveal).
  const [taking, setTaking] = useState(false);
  const fired = useRef({});
  const passed = useRef({});
  const asked = useRef([]); // tonight's call interviews
  const posted = useRef({});
  const checked = useRef(-1);
  const timed = useRef("normal"); // the last timed speed (skips go back to it)
  const pr = projection(game.stock.rank);
  const spot = useMemo(() => boardSpot(game, data.board.filter((r) => r.id !== YOU_ID)), [game.stock.rank]); // eslint-disable-line react-hooks/exhaustive-deps
  const sim = s.sim;
  const landed = yourPick(sim);
  const finished = !!landed || sim.done;
  const pick = sim.done ? null : currentPick(sim);

  // On the clock for pick 1, held until the user starts the draft.
  useEffect(() => { s.start(); s.setPaused(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (s.speed !== "instant") timed.current = s.speed; }, [s.speed]);

  const say = useCallback((id, text) => s.post([{ analyst: analyst(id), text }]), [s]);
  // Stop: back to a timed speed, held (a decision) or rolling (his range).
  const stop = useCallback((hold) => {
    setSkip(null);
    if (s.speed === "instant") s.setSpeed(timed.current);
    if (hold) s.setPaused(true);
  }, [s]);
  const go = (mode) => {
    setStarted(true);
    setSkip(mode);
    if (mode) s.setSpeed("instant");
    s.setPaused(false);
  };

  // Before every pick: an agent decision due, or a team about to take him
  // (it calls first). Skips stop at either, and pause at their pick.
  useEffect(() => {
    if (decision || finished || !pick || !["clock", "simming"].includes(s.phase)) return;
    if (checked.current === sim.idx) return;
    checked.current = sim.idx;
    const d = dueDecision(sim, game, fired.current);
    if (d) {
      fired.current[d.id] = true;
      stop(true);
      setDecision({ kind: "agent", ...d });
      setFocus((f) => f + 1);
      return;
    }
    let peek = null;
    try { peek = stepCpu(sim).events.find((e) => e.type === "pick"); } catch { peek = null; }
    if (peek?.prospect?.id === YOU_ID && !passed.current[peek.team]) {
      const pool = { ...game, results: { ...game.results, interviews: [...game.results.interviews, ...asked.current] } };
      const q = questionsFor(pool, "call", 1, peek.team)[0] || null;
      stop(true);
      setDecision({ kind: "call", team: peek.team, pick: peek.pick, q });
      setFocus((f) => f + 1);
      return;
    }
    if (skip && pick.overall >= skip.to) stop(true);
  }, [sim, s.phase, decision, finished, skip]); // eslint-disable-line react-hooks/exhaustive-deps

  // (A pick made and it wasn't him after all — a trade got there first: the controls come back.)
  useEffect(() => { if (taking && !landed) setTaking(false); }, [sim.idx]); // eslint-disable-line react-hooks/exhaustive-deps

  // The desk on his night: a run at his position, close to his range, a slide.
  useEffect(() => {
    const made = sim.idx > 0 ? sim.picks[sim.idx - 1] : null;
    if (!made?.selection || made.selection === YOU_ID || landed) return;
    const p = sim.byId[made.selection];
    const pos = POSITIONS[game.player.pos].sim;
    if (p?.Position === pos && !posted.current.next) {
      const gone = sim.picks.filter((x) => x.selection && sim.byId[x.selection]?.Position === pos && x.selection !== YOU_ID).length;
      if (gone >= 2 && spot?.posRank && gone >= spot.posRank - 1) {
        posted.current.next = true;
        say("wedraft", `${gone} ${pos}s off the board. ${game.player.first} ${game.player.last} is the top ${pos} left on the We-Draft.com Big Board.`);
      }
    }
    if (pr.lo && made.overall === Math.max(1, pr.lo - 6) && !posted.current.close) {
      posted.current.close = true;
      say("makali", `${game.player.last} is about to hear his name and I am NOT ready. Somebody's getting a star.`);
    }
    if (pr.hi && made.overall === pr.hi + 1 && !posted.current.slide) {
      posted.current.slide = true;
      say("isaac", `${game.player.last} still on the board at ${made.overall + 1}. I had him gone well before this. Somebody's about to get a steal.`);
    }
  }, [sim.idx]); // eslint-disable-line react-hooks/exhaustive-deps

  // His pick: the broadcast's pick card holds (paused) and one voice reacts
  // (We-Draft.com's own post comes with the pick, like every pick).
  useEffect(() => {
    if (!landed || posted.current.landed) return;
    posted.current.landed = true;
    setSkip(null);
    if (s.speed === "instant") s.setSpeed(timed.current);
    setFocus((f) => f + 1);
    const value = (spot?.overall || game.stock.rank) - landed.pick;
    setTimeout(() => {
      s.setPaused(true);
      if (value >= 0) say("makali", `The ${nick(data, landed.team)} got a STAR. ${game.player.last} is going to be a problem for the whole league. LOVE IT.`);
      else say("isaac", `Value pick for the ${nick(data, landed.team)} at ${landed.pick}. ${game.player.last} went ${-value} spots after where We-Draft.com users had him.`);
    }, 2600);
  }, [landed]); // eslint-disable-line react-hooks/exhaustive-deps

  // A team's call: one question; a good answer and they turn the card in.
  const answerTeam = (a) => {
    const sc = answerScore(a, teamWants(decision.team, game.seed)) + interviewBonus(game);
    const take = sc + ((game.interest?.[decision.team] ?? 40) - 50) / 80 > -0.25;
    asked.current = [...asked.current, { q: decision.q?.id, team: decision.team, where: "call", score: sc }];
    if (!take) passed.current[decision.team] = true;
    else setTaking(true);
    setStarted(true);
    setDecision({ ...decision, answered: true, take, close: CALL_CLOSE[(sim.idx + (take ? 1 : 3)) % CALL_CLOSE.length].replace("{first}", game.player.first) });
    setTimeout(() => {
      if (!take) {
        s.patchSim((st) => ({ ...st, teamBoards: { ...st.teamBoards, [decision.team]: { ...st.teamBoards[decision.team], [YOU_ID]: 9999 } } }));
        checked.current = -1;
      }
      setDecision(null);
      s.setPaused(false);
    }, 1800);
  };
  const chooseAgent = (c) => {
    s.patchSim((st) => applyDecision(st, decision, c));
    checked.current = sim.idx; // (its moment is used)
    setStarted(true);
    setDecision({ ...decision, answered: true, result: c.result });
    setTimeout(() => { setDecision(null); s.setPaused(false); }, 1600);
  };

  const youInt = game.interest || {};
  const likers = Object.entries(youInt).filter(([, v]) => v >= 50).sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([team, v]) => ({ team, v, next: sim.picks.slice(sim.idx).find((p) => p.owner === team)?.overall }));
  const toRange = pick && pr.lo ? pr.lo - pick.overall : null;
  const talk = agentTalk({ game, sim, pr, data, spot });
  // Skip targets, each a pick: the next team that likes him, his range, the next round.
  const targets = [];
  if (pick && !finished) {
    const nextLiked = likers.filter((t) => t.next && t.next > pick.overall).sort((a, b) => a.next - b.next)[0];
    if (nextLiked) targets.push({ key: "liked", to: nextLiked.next, label: `${nick(data, nextLiked.team).toUpperCase()} · PICK ${nextLiked.next}` });
    if (pr.lo && toRange > 3 && (!nextLiked || Math.abs(nextLiked.next - (pr.lo - 2)) > 2)) targets.push({ key: "range", to: pr.lo - 2, label: `YOUR RANGE · PICK ${pr.lo - 2}` });
    const nextRound = sim.picks.slice(sim.idx).find((x) => x.round > (pick.round || 1));
    if (nextRound && !targets.some((t) => Math.abs(t.to - nextRound.overall) <= 2)) targets.push({ key: "round", to: nextRound.overall, label: `ROUND ${nextRound.round}` });
  }
  const intro = !started && sim.idx === 0;

  // ── The decision card.
  let decide = null;
  if (decision?.kind === "call") {
    const pos = POSITIONS[game.player.pos].label;
    decide = (
      <>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <Logo src={teamLogo(data, decision.team)} size={m ? 48 : 56} />
          <div style={{ minWidth: 0 }}>
            <div style={{ ...label, color: GOLD }}>📞 INCOMING CALL · THEY'RE ON THE CLOCK AT {decision.pick?.overall}</div>
            <div style={{ ...H, fontSize: m ? 24 : 30, lineHeight: 1.05 }}>{teamName(data, decision.team).toUpperCase()}</div>
          </div>
        </div>
        {!decision.answered && decision.q ? (
          <>
            <div style={{ fontSize: m ? 16 : 18, fontWeight: 800, margin: "12px 0", lineHeight: 1.35 }}>"{fillQuestion(decision.q.q, { team: teamName(data, decision.team), last: game.player.last, pos })}"</div>
            <div style={{ display: "grid", gap: 8 }}>{decision.q.answers.map((a) => <Choice key={a.text} onClick={() => answerTeam(a)}>{fillQuestion(a.text, { pos: pos.toLowerCase() })}</Choice>)}</div>
          </>
        ) : !decision.answered ? <Btn style={{ marginTop: 12 }} onClick={() => answerTeam({ fit: {} })}>ANSWER</Btn> : (
          <div className="ps-pop" style={{ fontSize: 19, fontWeight: 800, marginTop: 14, lineHeight: 1.35, color: SOFT }}>{decision.close}</div>
        )}
      </>
    );
  } else if (decision?.kind === "agent") {
    const fill = (t) => t.replace(/\{team\}/g, decision.team ? nick(data, decision.team) : "team").replace(/\{n\}/g, decision.n || "").replace(/\{last\}/g, game.player.last);
    decide = (
      <>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          {decision.team ? <Logo src={teamLogo(data, decision.team)} size={46} /> : <Avatar initials="MH" color="#1b3156" size={44} />}
          <div style={{ minWidth: 0 }}>
            <div style={{ ...label, color: GOLD }}>YOUR AGENT · {AGENT_NAME.toUpperCase()}</div>
            <div style={{ ...H, fontSize: m ? 22 : 26, lineHeight: 1.05 }}>DECISION</div>
          </div>
        </div>
        <div style={{ fontSize: m ? 16 : 17, fontWeight: 800, margin: "12px 0", lineHeight: 1.4 }}>"{fill(decision.text)}"</div>
        {!decision.answered
          ? <div style={{ display: "grid", gap: 8 }}>{decision.choices.map((c) => <Choice key={c.label} onClick={() => chooseAgent(c)}>{fill(c.label)}</Choice>)}</div>
          : <div className="ps-pop" style={{ fontSize: 16, fontWeight: 800, color: SOFT }}>{decision.result}</div>}
      </>
    );
  }

  const ctl = (key, text, onClick, primary = false, on = false) => (
    <button key={key} onClick={onClick} className="ps-choice" style={{
      flex: "1 1 auto", minHeight: 44, padding: "0 14px", borderRadius: 12, cursor: "pointer", fontFamily: BEBAS, fontSize: 18, letterSpacing: "0.05em", whiteSpace: "nowrap",
      border: `1px solid ${primary || on ? GOLD : LINE}`, background: on ? "rgba(246,162,29,.16)" : primary ? GOLD : "#0b1426", color: primary && !on ? "#111" : "#fff",
    }}>{text}</button>
  );
  const status = taking ? "ON THE CLOCK…" : intro ? "THE DRAFT IS ABOUT TO START" : skip ? `SKIPPING TO ${skip.label}…` : s.paused ? `PAUSED · PICK ${pick?.overall || ""}` : "LIVE";

  // ── YOUR NIGHT: the console's first tab.
  const night = (
    <div style={{ display: "grid", gap: 10, padding: m ? 10 : 12, alignContent: "start" }}>
      {finished ? (
        <Panel glow className="ps-pop" style={{ textAlign: "center", background: landed ? `linear-gradient(180deg, ${teamColor(data, landed.team)}cc 0%, #111c33 75%)` : "linear-gradient(180deg,#2a2210 0%,#111c33 70%)" }}>
          {landed ? (
            <>
              <div style={{ ...label, color: GOLD }}>WITH THE {ordinal(landed.pick).toUpperCase()} PICK IN THE {data.year} NFL DRAFT</div>
              <div style={{ display: "flex", justifyContent: "center", margin: "8px 0" }}><Logo src={teamLogo(data, landed.team)} size={m ? 76 : 92} /></div>
              <div style={{ ...H, fontSize: m ? 24 : 32, lineHeight: 1.05 }}>THE {teamName(data, landed.team).toUpperCase()} SELECT</div>
              <div style={{ ...H, fontSize: m ? 30 : 42, color: GOLD, lineHeight: 1.05, marginTop: 4 }}>{game.player.first.toUpperCase()} {game.player.last.toUpperCase()}</div>
              <div style={{ fontWeight: 800, color: SOFT, marginTop: 6 }}>{POSITIONS[game.player.pos].label} · {game.player.school} · Round {landed.round}, pick {landed.inRound}</div>
            </>
          ) : <div style={{ ...H, fontSize: m ? 24 : 30 }}>UNDRAFTED — THE PHONES START RINGING FOR UDFA DEALS</div>}
          <Btn style={{ marginTop: 14 }} onClick={() => onDone({ draft: { landed }, interviews: asked.current })}>SEE YOUR SCORE</Btn>
        </Panel>
      ) : (
        <>
          <div style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "4px 2px" }}>
            <Avatar initials="MH" color="#1b3156" size={40} />
            <div style={{ minWidth: 0 }}>
              <div style={{ ...label, fontSize: 10 }}>YOUR AGENT · {AGENT_NAME.toUpperCase()}</div>
              <div key={intro ? "intro" : talk} className="ps-fade" style={{ fontSize: m ? 15 : 16, fontWeight: 700, marginTop: 2, lineHeight: 1.4 }}>
                {intro ? `Big night, ${game.player.first}. The We-Draft.com Big Board has you ${spot ? `No. ${spot.overall}` : `around ${pr.lo}`}. Teams have you ${pr.round ? `in Round ${pr.round}` : "late"}. Whatever happens, we handle it together.` : talk}
              </div>
            </div>
          </div>
          {decision ? (
            <Panel glow className="ps-pop" style={{ background: decision.kind === "call" ? `linear-gradient(120deg, ${teamColor(data, decision.team)}55 0%, #111c33 60%)` : "linear-gradient(120deg,#2a2210 0%,#111c33 60%)" }}>{decide}</Panel>
          ) : (
            <Panel style={{ padding: m ? 12 : 14 }}>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <div style={{ ...label, color: GOLD }}>{status}</div>
                <div style={{ color: SOFT, fontSize: 12, fontWeight: 800 }}>{toRange > 0 ? `${toRange} picks until your range` : pr.lo ? "You're in your range" : ""}</div>
              </div>
              {!taking && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
                {intro || s.paused ? ctl("go", intro ? "▶ START THE DRAFT" : "▶ RESUME", () => go(null), true) : ctl("pause", "❚❚ PAUSE", () => { setSkip(null); if (s.speed === "instant") s.setSpeed(timed.current); s.setPaused(true); })}
                {!intro && ctl("next", "NEXT PICK", () => { setSkip(null); s.setPaused(false); s.skip(); })}
                {targets.map((t) => ctl(t.key, `⏩ ${t.label}`, () => go(t), false, skip?.key === t.key))}
              </div>}
              {!taking && <div style={{ color: MUTED, fontSize: 11, fontWeight: 700, marginTop: 8 }}>A skip sims straight to that pick and pauses there. It still stops for every call and every decision.</div>}
            </Panel>
          )}
          {likers.length > 0 && (
            <Panel style={{ padding: m ? 12 : 14 }}>
              <div style={{ ...label, fontSize: 10 }}>TEAMS THAT LIKE YOU</div>
              <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
                {likers.map((t) => (
                  <div key={t.team} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, fontWeight: 800, opacity: t.next ? 1 : 0.45 }}>
                    <Logo src={teamLogo(data, t.team)} size={24} />
                    <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{teamName(data, t.team)}{game.visits?.includes(t.team) ? <span style={{ color: GOLD }}> · visited</span> : null}</span>
                    <span style={{ fontFamily: BEBAS, fontSize: 16, color: SOFT, whiteSpace: "nowrap" }}>{t.next ? `NEXT: ${t.next}` : "NO PICKS LEFT"}</span>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </>
      )}
      {onNewGame && <div style={{ display: "flex", justifyContent: "center" }}><button onClick={onNewGame} style={{ minHeight: 34, padding: "0 12px", background: "transparent", border: `1px solid ${LINE}`, borderRadius: 999, color: MUTED, fontSize: 12, fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>New game</button></div>}
    </div>
  );

  const view = {
    ...s,
    barTitle: `${data.year} NFL DRAFT · ${game.player.first.toUpperCase()} ${game.player.last.toUpperCase()}`,
    gameTab: { key: "night", label: "Your Night", badge: decision ? 1 : 0, node: night, focus },
    skipTo: [
      ["Next Pick", !finished && !decision && !taking, () => { setSkip(null); s.setPaused(false); s.skip(); }, "Make the pick now"],
      ...targets.map((t) => [t.label, !finished && !decision && !taking, () => go(t), `Sim to pick ${t.to} and pause`]),
    ],
  };
  return (
    <div style={{ height: "100%", minHeight: 0, display: "flex", flexDirection: "column" }}>
      <style>{SIM_CSS}</style>
      <SimBroadcast s={view} data={data} isMobile={m} fill={!m} />
    </div>
  );
}
