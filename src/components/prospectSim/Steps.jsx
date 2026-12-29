// src/components/prospectSim/Steps.jsx — what fills the middle of the
// Prospect Sim: setup, the build, a free week, each event week, draft
// night and the results. Each gets the game and hands back a new one.
import { useEffect, useMemo, useRef, useState } from "react";
import { GOLD, LINE, MUTED, SOFT, BODY, BEBAS, H, label, GOOD, BAD, BLUE, Panel, Btn, Choice, Tag, Logo, Avatar, KeepInView, useMobile } from "./ui";
import {
  POSITIONS, STORYLINES, SMALL_SCHOOLS, ATTR_SHORT, ATTR_LABELS, makeRng, newSeed, ovrOf,
} from "../../utils/prospectSim/core";
import { fillText } from "../../utils/prospectSim/events";
import { skillAttrs } from "../../utils/prospectSim/drills";
import { SEASON_LENGTHS, DEFAULT_LENGTH, weekCount, periodOf } from "../../utils/prospectSim/calendar";
import { activitiesFor, GROUPS } from "../../utils/prospectSim/activities";
import { weekAdvice, failures } from "../../utils/prospectSim/agent";
import { GAMES } from "../../sim/drills/positionDrills";
import { FieldDrill, prospectOf } from "./FieldDrill";
import { doActivity, newGame, weeksOf } from "../../utils/prospectSim/game";
import { TrainingGame } from "./Minigames";
import { visitCandidates, VISIT_PICKS, needTeams } from "../../utils/prospectSim/draft";
import { AGENT_NAME } from "../../utils/prospectSim/desk";

const G5 = ["AAC", "CUSA", "MAC", "Mountain West", "Sun Belt"];
// 16px: anything smaller makes iOS zoom in on focus.
const inp = { background: "#0b1426", border: `1px solid ${LINE}`, color: "#fff", borderRadius: 12, padding: "12px 12px", minHeight: 48, fontFamily: BODY, fontSize: 16, fontWeight: 700, minWidth: 0 };
const teamName = (data, t) => { const b = data?.branding?.[t]; return b?.Team ? `${b.City || ""} ${b.Team}`.trim() : t; };
const teamLogo = (data, t) => data?.branding?.[t]?.LogoDark || data?.branding?.[t]?.Logo1 || "";

export function StepTitle({ kicker, title, sub }) {
  const m = useMobile();
  return (
    <div style={{ marginBottom: 14, minWidth: 0 }}>
      {kicker && <div style={{ ...label, color: GOLD }}>{kicker}</div>}
      <div style={{ ...H, fontSize: m ? 28 : 34, lineHeight: 1.05, overflowWrap: "anywhere" }}>{title}</div>
      {sub && <div style={{ color: SOFT, fontWeight: 700, fontSize: 14, marginTop: 4, lineHeight: 1.35 }}>{sub}</div>}
    </div>
  );
}
export function AgentSays({ text }) {
  if (!text) return null;
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "flex-start", background: "rgba(75,139,214,.08)", border: "1px solid rgba(75,139,214,.3)", borderRadius: 16, padding: "12px 14px", marginBottom: 14 }}>
      <Avatar initials="MH" color="#1b3156" size={38} />
      <div style={{ minWidth: 0 }}><div style={{ ...label, fontSize: 10 }}>YOUR AGENT · {AGENT_NAME.toUpperCase()}</div><div style={{ fontSize: 15, fontWeight: 700, marginTop: 2, lineHeight: 1.4 }}>{text}</div></div>
    </div>
  );
}

// A name from the We-Draft.com database (names: { firsts, lasts } — the
// page builds them from the player search index). Type to search, or open
// the list and pick; 🎲 deals a random one. Only names on the list count.
export function NamePicker({ placeholder, value, onChange, pool }) {
  const [q, setQ] = useState(value);
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  useEffect(() => { setQ(value); }, [value]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  const matches = useMemo(() => {
    // (Once a name is picked, the list opens to everyone again.)
    const qq = q === value ? "" : q.trim().toLowerCase();
    if (!qq) return pool.slice(0, 200);
    const starts = pool.filter((n) => n.toLowerCase().startsWith(qq));
    const has = pool.filter((n) => !n.toLowerCase().startsWith(qq) && n.toLowerCase().includes(qq));
    return [...starts, ...has].slice(0, 200);
  }, [q, pool, value]);
  const pick = (n) => { onChange(n); setQ(n); setOpen(false); };
  const random = () => { if (pool.length) pick(pool[Math.floor(Math.random() * pool.length)]); };
  const loading = !pool.length;
  return (
    <div ref={boxRef} style={{ position: "relative", flex: "1 1 200px", minWidth: 0 }}>
      <div style={{ display: "flex", gap: 6 }}>
        <input style={{ ...inp, flex: 1, borderColor: value ? GOLD : LINE }} placeholder={loading ? "Loading names…" : placeholder} value={q} disabled={loading}
          aria-label={placeholder} autoComplete="off"
          onFocus={() => setOpen(true)}
          onChange={(e) => { setQ(e.target.value); setOpen(true); if (value) onChange(""); }}
          onKeyDown={(e) => { if (e.key === "Enter" && matches[0]) { e.preventDefault(); pick(matches[0]); } if (e.key === "Escape") setOpen(false); }} />
        <button type="button" onClick={() => setOpen((o) => !o)} disabled={loading} aria-label={`${placeholder} list`} style={{ ...inp, width: 48, padding: 0, cursor: "pointer", color: SOFT }}>▾</button>
        <button type="button" onClick={random} disabled={loading} aria-label={`Random ${placeholder.toLowerCase()}`} style={{ ...inp, width: 48, padding: 0, cursor: "pointer" }}>🎲</button>
      </div>
      {open && !loading && (
        <div className="ps-scroll ps-fade" role="listbox" style={{ position: "absolute", zIndex: 30, left: 0, right: 0, top: "calc(100% + 6px)", maxHeight: 260, overflowY: "auto", background: "#0d182d", border: `1px solid ${LINE}`, borderRadius: 12, boxShadow: "0 14px 30px rgba(0,0,0,.5)" }}>
          {matches.length ? matches.map((n) => (
            <button key={n} type="button" role="option" aria-selected={n === value} onClick={() => pick(n)} style={{ display: "block", width: "100%", textAlign: "left", minHeight: 44, padding: "0 14px", background: n === value ? "rgba(246,162,29,.14)" : "transparent", border: "none", borderBottom: `1px solid ${LINE}`, color: "#fff", fontFamily: BODY, fontSize: 15, fontWeight: 700, cursor: "pointer" }}>{n}</button>
          )) : <div style={{ padding: 14, color: MUTED, fontSize: 13, fontWeight: 700 }}>No one in our database by that name.</div>}
        </div>
      )}
    </div>
  );
}

// ── Setup: pick a storyline; name (from the database), position, school;
// season length; phone.
export function Setup({ seed: fixedSeed, story: fixedStory = null, schools, names, onStart }) {
  const m = useMobile();
  const [seed] = useState(() => fixedSeed || newSeed());
  const [story, setStory] = useState(fixedStory);
  const st = story ? STORYLINES[story] : null;
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [pos, setPos] = useState("WR");
  const [school, setSchool] = useState("");
  const [q, setQ] = useState("");
  const [length, setLength] = useState(DEFAULT_LENGTH);
  const [phone, setPhone] = useState(true);
  const small = st?.schools === "small";
  const all = useMemo(() => {
    const fbs = Object.values(schools).filter((t) => (small ? G5.includes(t.Conference) : true)).map((t) => ({ name: t.School, logo: t.LogoDark || t.Logo1 }));
    return small ? [...fbs, ...SMALL_SCHOOLS.map((name) => ({ name, logo: "" }))] : fbs;
  }, [schools, small]);
  // A storyline change can rule the school out (Small School Jump).
  useEffect(() => { if (school && all.length && !all.some((s) => s.name === school)) setSchool(""); }, [all]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return all.filter((s) => !qq || s.name.toLowerCase().includes(qq)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 48);
  }, [all, q]);
  // No real player's exact name.
  const real = !!(first && last && names?.real?.has(`${first} ${last}`.toLowerCase()));
  const ok = story && first && last && !real && school;
  const start = () => {
    const p = POSITIONS[pos];
    const rng = makeRng(seed + 9);
    const player = { first, last, pos, school, height: rng.int(p.height[0], p.height[1]), weight: rng.int(p.weight[0], p.weight[1]) };
    onStart(newGame({ seed, player, storyline: story, length, phone }));
  };
  const keys = Object.keys(STORYLINES);
  const surprise = () => setStory(keys[Math.floor(Math.random() * keys.length)]);
  return (
    <div style={{ display: "grid", gap: 14, maxWidth: 820, margin: "0 auto" }}>
      <Panel glow className="ps-pop">
        <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
          <div style={{ ...label, color: GOLD }}>CHOOSE YOUR STORY</div>
          <button type="button" onClick={surprise} style={{ marginLeft: "auto", minHeight: 40, padding: "0 14px", borderRadius: 999, border: `1px solid ${LINE}`, background: "#0b1426", color: SOFT, fontFamily: BODY, fontSize: 13, fontWeight: 800, cursor: "pointer" }}>🎲 Surprise me</button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 8, marginTop: 10 }}>
          {keys.map((k) => (
            <Choice key={k} on={story === k} onClick={() => setStory(k)} sub={STORYLINES[k].pitch}>
              <span style={{ fontFamily: BEBAS, fontSize: m ? 22 : 24, letterSpacing: "0.03em", color: story === k ? GOLD : "#fff" }}>{STORYLINES[k].label}</span>
            </Choice>
          ))}
        </div>
      </Panel>
      <Panel>
        <div style={label}>WHO ARE YOU</div>
        <div style={{ color: MUTED, fontSize: 12, fontWeight: 700, marginTop: 4 }}>Pick a first and a last name from the We-Draft.com database — search, open the list, or roll the dice.</div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 8 }}>
          <NamePicker placeholder="First name" value={first} onChange={setFirst} pool={names?.firsts || []} />
          <NamePicker placeholder="Last name" value={last} onChange={setLast} pool={names?.lasts || []} />
        </div>
        {real && <div style={{ color: BAD, fontSize: 13, fontWeight: 800, marginTop: 8 }}>{first} {last} is a real player — mix it up.</div>}
        <select style={{ ...inp, width: "100%", marginTop: 10 }} value={pos} onChange={(e) => setPos(e.target.value)} aria-label="Position">
          {Object.entries(POSITIONS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
        </select>
        <div style={{ ...label, marginTop: 16 }}>SCHOOL{small ? " · SMALL SCHOOLS ONLY" : ""}{school ? <span style={{ color: GOLD }}> · {school.toUpperCase()}</span> : null}</div>
        <input style={{ ...inp, width: "100%", marginTop: 8, boxSizing: "border-box" }} placeholder="Search schools" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="ps-scroll" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10, maxHeight: 200, overflowY: "auto" }}>
          {list.map((s) => (
            <button key={s.name} onClick={() => setSchool(s.name)} style={{ border: `1px solid ${school === s.name ? GOLD : LINE}`, background: school === s.name ? "rgba(246,162,29,.14)" : "#0b1426", color: "#fff", borderRadius: 999, padding: "8px 12px", minHeight: 40, display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 800, cursor: "pointer", fontFamily: BODY }}>
              {s.logo ? <img src={s.logo} alt="" style={{ width: 18, height: 18, objectFit: "contain" }} /> : null}{s.name}
            </button>
          ))}
        </div>
      </Panel>
      <Panel>
        <div style={label}>SEASON LENGTH</div>
        <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
          {Object.entries(SEASON_LENGTHS).map(([k, s]) => (
            <Choice key={k} on={length === k} onClick={() => setLength(k)} sub={s.blurb} right={<span style={{ fontFamily: BEBAS, fontSize: 20, color: GOLD, whiteSpace: "nowrap" }}>{weekCount(k, { storyline: story || undefined })} WEEKS</span>}>
              {s.label}
            </Choice>
          ))}
        </div>
        <div style={{ ...label, marginTop: 16 }}>YOUR PHONE</div>
        <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
          <Choice on={phone} onClick={() => setPhone(true)} sub="Texts from family, friends, your agent and scouts — some are decisions that change your draft." right={<Tag color={GOOD}>ON</Tag>}>Phone on</Choice>
          <Choice on={!phone} onClick={() => setPhone(false)} sub="Just football. No texts." right={<Tag color={MUTED}>OFF</Tag>}>Phone off</Choice>
        </div>
      </Panel>
      {!ok && <div style={{ color: MUTED, fontSize: 13, fontWeight: 700, textAlign: "center" }}>{!story ? "Choose your story" : !first || !last ? "Pick your name" : real ? "Pick a name that isn't a real player" : "Pick a school"} to start.</div>}
      <div><Btn disabled={!ok} onClick={start}>SIGN WITH AN AGENT · START</Btn></div>
    </div>
  );
}

export function Ratings({ game }) {
  return (
    <div style={{ marginTop: 16 }}>
      <div style={label}>RATINGS · {ovrOf(game)} OVR</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {Object.entries(game.ratings).map(([k, v]) => (
          <span key={k} title={ATTR_LABELS[k]} style={{ background: "#0b1426", border: `1px solid ${LINE}`, borderRadius: 10, padding: "5px 9px", fontSize: 12, fontWeight: 800 }}>
            <span style={{ color: MUTED }}>{ATTR_SHORT[k] || k}</span> <span style={{ color: v >= 85 ? GOLD : "#fff" }}>{v}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

// ── A free week: pick what to do with it (one thing), do it, see the week.
const TAG_COLORS = { TRAIN: "#e0803a", MIND: BLUE, BODY: GOOD, LIFE: "#c2577a", BUZZ: GOLD, TEAMS: "#9b7bf0", athletic: "#e0803a", football: "#3aa0e0", "3D": "#3aa0e0", FILM: "#3aa0e0", PROS: "#3aa0e0" };
export function FreeWeek({ game, week, data, onDone, onNext }) {
  const m = useMobile();
  const [act, setAct] = useState(null);
  const [team, setTeam] = useState(null);
  const [lines, setLines] = useState(null);
  const options = activitiesFor(game, week.n);
  // the block this week leads up to, and the agent's pick for it
  const { period, next, weeksAway } = periodOf(weeksOf(game), game.wi);
  const advice = useMemo(() => weekAdvice(game, period, { options, next, weeksAway, weekN: week.n }), [game.wi]); // eslint-disable-line react-hooks/exhaustive-deps
  const advised = options.find((a) => a.id === advice?.id) || null;
  const fails = period.key === "retry" ? failures(game) : null;
  const redo = new Set(fails ? [
    ...options.filter((a) => (a.tests || []).some((t) => fails.tests.some((f) => f.test.id === t)) && a.train).map((a) => a.id),
    ...fails.lostGames.map((id) => `drill:${id}`),
  ] : []);
  const [open, setOpen] = useState(() => new Set([advised?.group || period.focus || "football"]));
  const toggle = (k) => setOpen((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const run = (a, exec, t, note) => {
    const res = doActivity(game, a, { exec, team: t, note });
    setLines(res.lines);
    onDone(res.game);
  };
  const pick = (a) => { setAct(a); if (!a.train && !a.team && a.game !== "field") run(a, 0.5, null); };
  if (game.weekDone) {
    return (
      <Panel className="ps-pop">
        <StepTitle kicker="WEEK COMPLETE" title={act ? act.label.toUpperCase() : "WEEK DONE"} />
        {(lines || []).map((l) => <div key={l} style={{ fontWeight: 800, color: GOOD, fontSize: 14, marginTop: 4 }}>{l}</div>)}
        <Btn style={{ marginTop: 16 }} onClick={onNext}>ADVANCE TO NEXT WEEK →</Btn>
      </Panel>
    );
  }
  if (act?.team && !team) {
    const teams = data?.needs ? needTeams(data.needs, game.player.pos).slice(0, 10) : [];
    return (
      <Panel className="ps-pop">
        <StepTitle kicker="PRIVATE WORKOUT" title="WHO DO YOU WORK OUT FOR?" sub="Teams that need your position." />
        <div style={{ display: "grid", gap: 8 }}>
          {teams.map((t) => <Choice key={t.team} onClick={() => setTeam(t.team)} left={<Logo src={teamLogo(data, t.team)} size={30} />} sub={t.labels.filter((l) => l !== "Set").join(" · ")} right={<span style={{ fontFamily: BEBAS, fontSize: 18, color: GOLD, whiteSpace: "nowrap" }}>{game.interest?.[t.team] ?? 0} INT</span>}>{teamName(data, t.team)}</Choice>)}
        </div>
        <Btn primary={false} style={{ marginTop: 12 }} onClick={() => setAct(null)}>BACK</Btn>
      </Panel>
    );
  }
  if (act && act.game === "field") {
    return (
      <Panel className="ps-pop">
        <StepTitle kicker={`FOOTBALL · ${act.tag}`} title={act.label.toUpperCase()} sub="One rep, graded. Win it and the work sticks." />
        <KeepInView dep={act.id}><FieldDrill key={act.id} game={act.fieldGame} prospect={prospectOf(game)} seed={game.seed + 53 * (game.wi + 1)} level={1} onDone={(r) => run(act, r.grade, team, `${r.win ? "Won the rep" : "Lost the rep"} — ${r.text}`)} /></KeepInView>
      </Panel>
    );
  }
  if (act && (act.train || act.team)) {
    return (
      <Panel className="ps-pop">
        <StepTitle kicker={act.tag} title={act.label.toUpperCase()} sub={act.game && act.game !== "meter" ? act.blurb : "Hit the middle for the best week."} />
        <KeepInView dep={act.id}><TrainingGame key={act.id} game={game} activity={act} onDone={(r) => run(act, r.exec, team, r.note)} /></KeepInView>
      </Panel>
    );
  }
  const kicker = `${period.kicker(next?.title || "the draft")}${next ? ` · ${weeksAway <= 0 ? "THIS WEEK" : weeksAway === 1 ? "1 WEEK OUT" : `${weeksAway} WEEKS OUT`}` : ""}`;
  return (
    <Panel className="ps-pop">
      <StepTitle kicker={kicker} title="HOW DO YOU SPEND THIS WEEK?" sub={`${period.label.toUpperCase()} — ${period.blurb}`} />
      {advice && (
        <div style={{ marginBottom: 12 }}>
          <AgentSays text={advice.text} />
          {advised && <Btn style={{ marginTop: -6 }} onClick={() => pick(advised)}>DO IT: {advised.label.toUpperCase()} →</Btn>}
        </div>
      )}
      {fails && (fails.tests.length > 0 || fails.lostGames.length > 0) && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
          <span style={{ ...label, fontSize: 10, alignSelf: "center" }}>WHAT WENT WRONG:</span>
          {fails.tests.map((f) => <Tag key={f.test.id} color={BAD}>{f.test.label} {f.display}</Tag>)}
          {fails.lostGames.map((id) => <Tag key={id} color={BAD}>ALL-STAR · {(GAMES[id]?.title || id)}</Tag>)}
        </div>
      )}
      <div style={{ display: "grid", gap: 8 }}>
        {GROUPS.map((g) => {
          const list = options.filter((a) => a.group === g.key);
          if (!list.length) return null;
          const isOpen = open.has(g.key);
          const focus = period.focus === g.key;
          return (
            <div key={g.key} style={{ border: `1px solid ${focus ? "rgba(246,162,29,.45)" : LINE}`, borderRadius: 16, overflow: "hidden", background: "rgba(255,255,255,.02)" }}>
              <button type="button" onClick={() => toggle(g.key)} aria-expanded={isOpen} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: m ? "10px 12px" : "10px 14px", background: "transparent", border: 0, color: "#fff", cursor: "pointer", fontFamily: BODY, textAlign: "left" }}>
                <span style={{ ...H, fontSize: 22 }}>{g.label.toUpperCase()}</span>
                <span style={{ color: MUTED, fontSize: 12, fontWeight: 800 }}>{list.length}</span>
                {focus && <Tag color={GOLD}>THIS BLOCK</Tag>}
                {advised?.group === g.key && <Tag color={BLUE}>AGENT'S PICK INSIDE</Tag>}
                <span style={{ marginLeft: "auto", fontFamily: BEBAS, fontSize: 22, color: GOLD }}>{isOpen ? "−" : "+"}</span>
              </button>
              {isOpen && (
                <div style={{ display: "grid", gap: 6, padding: m ? "0 8px 8px" : "0 10px 10px" }}>
                  {!m && <div style={{ color: MUTED, fontSize: 12, fontWeight: 700, margin: "-4px 4px 4px" }}>{g.blurb}</div>}
                  {list.map((a) => <ActivityRow key={a.id} a={a} game={game} onClick={() => pick(a)} advised={advised?.id === a.id} redo={redo.has(a.id)} />)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
// One free-week choice, one row: what it is on the left, what it does in
// the middle (the ratings it trains with where they stand now, the gamble),
// what it brings on at the right. Phones: the chips go under.
function effectChips(a, game) {
  const chips = [];
  const keys = [...(a.train?.attrs || []), ...(a.train?.skill ? skillAttrs(game, a.train.skill) : [])];
  keys.forEach((k) => chips.push({ k, text: `${ATTR_LABELS[k] || k} ${game.ratings[k] ?? ""}`, color: "#9fc3ff" }));
  if (a.stock) chips.push({ k: "stock", text: `▲ ${a.stock} stock`, color: GOOD });
  if (a.game === "field" && a.risk && a.risk !== 1) chips.push({ k: "risk", text: a.risk > 1 ? "RISKY REP" : "SAFE REP", color: a.risk > 1 ? BAD : GOOD });
  if (a.odds) chips.push({ k: "odds", text: `${Math.round(a.odds[0] * 100)}%: ▲ ${a.odds[1].stock} stock · else ▼ ${-a.odds[2].stock}`, color: GOLD });
  if (a.flag === "prepped") chips.push({ k: "prep", text: "Next interview +", color: GOLD });
  if (a.team) chips.push({ k: "team", text: `+${a.interest} interest, one team`, color: "#c9b3ff" });
  return chips;
}
function ActivityRow({ a, game, onClick, advised, redo }) {
  const m = useMobile();
  const chips = effectChips(a, game);
  const chipRow = chips.length > 0 && (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 5, minWidth: 0 }}>
      {chips.map((c) => <span key={c.k} style={{ fontSize: 11, fontWeight: 800, color: c.color, background: "rgba(255,255,255,.04)", border: `1px solid ${LINE}`, borderRadius: 999, padding: "3px 8px", whiteSpace: "nowrap" }}>{c.text}</span>)}
    </div>
  );
  return (
    <button type="button" className="ps-choice" onClick={onClick} style={{
      display: "grid", gridTemplateColumns: m ? "minmax(0,1fr) auto" : "minmax(0,1.05fr) minmax(0,1.15fr) 120px", alignItems: "center", gap: m ? 8 : 14,
      textAlign: "left", width: "100%", minHeight: 52, padding: m ? "9px 12px" : "8px 14px", borderRadius: 14, border: `1px solid ${advised ? "rgba(75,139,214,.7)" : LINE}`, background: "#0b1426", color: "#fff", cursor: "pointer", fontFamily: BODY,
    }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <Tag color={TAG_COLORS[a.tag] || TAG_COLORS[a.group] || BLUE}>{a.tag}</Tag>
          <span style={{ fontSize: 15, fontWeight: 900, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.label}</span>
          {advised && <Tag color={BLUE}>AGENT'S PICK</Tag>}
          {redo && <Tag color={BAD}>REDO</Tag>}
        </div>
        <div style={{ color: MUTED, fontSize: 12, fontWeight: 700, marginTop: 3, lineHeight: 1.3 }}>{a.blurb}</div>
        {m && chipRow && <div style={{ marginTop: 6 }}>{chipRow}</div>}
      </div>
      {!m && <div style={{ minWidth: 0 }}>{chipRow}</div>}
      {!m && <div style={{ textAlign: "right", color: SOFT, fontSize: 11, fontWeight: 800, lineHeight: 1.25 }}>{a.brings && <><span style={{ color: MUTED, fontSize: 9, letterSpacing: "0.08em" }}>BRINGS ON</span><br />{a.brings}</>}</div>}
    </button>
  );
}

// ── Top-30 visits: pick the teams here (the decision area); START VISITS
// takes over the screen (EventRoom.jsx VisitsRoom), one building at a time.
export function VisitPicker({ game, data, onStart, onSkip }) {
  const m = useMobile();
  const [picked, setPicked] = useState([]);
  if (!data || data.error) return <Panel>{data?.error ? "Couldn't load the 2027 teams." : "Loading the league's needs…"}</Panel>;
  const list = visitCandidates(game, data.needs);
  return (
    <Panel className="ps-pop">
      <StepTitle kicker={`PICK UP TO ${VISIT_PICKS}`} title="TOP-30 VISITS" sub={`Every team here has a real need at ${POSITIONS[game.player.pos].label}. Each visit: a quiz on you, a quiz on them, and questions with no right answer.`} />
      <div style={{ display: "grid", gap: 6 }}>
        {list.map((t) => {
          const on = picked.includes(t.team);
          return (
            <Choice key={t.team} on={on} onClick={() => setPicked(on ? picked.filter((x) => x !== t.team) : picked.length < VISIT_PICKS ? [...picked, t.team] : picked)}
              disabled={!on && picked.length >= VISIT_PICKS}
              left={<Logo src={teamLogo(data, t.team)} size={32} />} sub={t.labels.filter((l) => l !== "Set").join(" · ")}
              right={<span style={{ fontFamily: BEBAS, fontSize: 20, color: on ? GOLD : SOFT, whiteSpace: "nowrap" }}>{on ? "✓ " : ""}{t.interest} INT</span>}>
              {teamName(data, t.team)}
            </Choice>
          );
        })}
      </div>
      {!list.length && <div style={{ color: SOFT }}>No team lists a need at his position right now.</div>}
      <div style={m ? { position: "sticky", bottom: "calc(var(--wd-anchor, 0px) + 10px)", marginTop: 14, zIndex: 5 } : { marginTop: 14 }}>
        <Btn disabled={!picked.length && !!list.length} onClick={() => (picked.length ? onStart(picked) : onSkip())}>{picked.length ? `START VISITS (${picked.length} OF ${VISIT_PICKS}) →` : list.length ? `PICK UP TO ${VISIT_PICKS} TEAMS` : "SKIP"}</Btn>
      </div>
    </Panel>
  );
}

// ── An event card (the event deck).
export function EventCard({ ev, game, onAnswer, onClose }) {
  return (
    <Panel glow className="ps-pop" style={{ background: "linear-gradient(120deg,#2a2210 0%,#111c33 55%)" }}>
      <div style={{ ...label, color: GOLD }}>NEWS THIS WEEK</div>
      <div style={{ fontSize: 20, fontWeight: 800, margin: "6px 0 14px", lineHeight: 1.3 }}>{fillText(ev.text, game, { phase: "workouts" })}</div>
      {ev.done ? (
        <>
          {ev.result && <div style={{ color: SOFT, fontWeight: 700, marginBottom: 6 }}>{ev.result}</div>}
          <EffectLine effect={ev.effect} />
          <Btn style={{ marginTop: 12 }} onClick={onClose}>CONTINUE</Btn>
        </>
      ) : ev.choices ? (
        <div style={{ display: "grid", gap: 8 }}>{ev.choices.map((c) => <Choice key={c.label} onClick={() => onAnswer(ev, c)}>{c.label}</Choice>)}</div>
      ) : <Btn onClick={() => onAnswer(ev, null)}>OK</Btn>}
    </Panel>
  );
}
function EffectLine({ effect = {} }) {
  const bits = [];
  if (effect.stock) bits.push(`${effect.stock > 0 ? "▲" : "▼"} Stock ${Math.abs(effect.stock)}`);
  Object.entries(effect.attrs || {}).forEach(([k, v]) => bits.push(`${v > 0 ? "+" : ""}${v} ${ATTR_LABELS[k]}`));
  if (effect.interest) bits.push(`${effect.interest > 0 ? "+" : ""}${effect.interest} team interest`);
  return bits.length ? <div style={{ fontWeight: 900, fontSize: 14, color: GOLD }}>{bits.join(" · ")}</div> : null;
}

