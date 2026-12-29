// src/pages/OffseasonSim.jsx
//
// /offseasonsim — the NFL Offseason Sim (user, 2026-12-12). ADMIN ONLY (App.js
// AdminRoute) until We-Draft.com licenses the contract data (nflverse / Over
// The Cap). Engine: utils/offseasonSim/ (engine.js has the phases).
//
// Setup → the re-sign period (your expiring players, cap moves, ☆ players
// around the league) → free agency, Periodic (windows) or Frenzy (the live
// clock) → the final report for every club.
import { useMemo, useState } from "react";
import { NFL_DIVISIONS } from "../components/NFLTeamRail";
import { useOffseasonSim } from "../components/offseasonSim/useOffseasonSim";
import PlayerCard from "../components/offseasonSim/PlayerCard";
import {
  GOLD, INK, LINE, MUTED, SOFT, BEBAS, PANEL, rgba, money, teamLook, TeamLogo, Ovr, Chip, Btn, PlayerRow,
  NeedStrip, Section, Empty, contractText, byPosThenRating, tenderLabel, dealWord,
} from "../components/offseasonSim/parts";
import { POSITIONS, POS_LABEL } from "../utils/offseasonSim/config";
import { buildIndex, capRoom, pendingOf, needsOf, needLevels, onRoster, capHitOf } from "../utils/offseasonSim/roster";
import { resignCall, tenderCall, targetsFor, STYLE_LINES, styleOf } from "../utils/offseasonSim/cpu";
import { resignOdds, freeAgents, windowName, lastWindow, VERDICTS, utilityOf, toggleBoard, tenderAmount } from "../utils/offseasonSim/engine";
import { bidAmount, bidBlock, userBid, frenzyRoom, decideIn } from "../utils/offseasonSim/frenzy";

const PAGE = 60;
const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export default function OffseasonSim() {
  const sim = useOffseasonSim();
  const [card, setCard] = useState(null);
  const branding = sim.data?.branding || {};

  return (
    <div style={{ background: "#0a1120", minHeight: "100vh", color: "#fff", fontFamily: "Arial, sans-serif", padding: "0 0 60px" }}>
      <div style={{ maxWidth: 1180, margin: "0 auto", padding: "14px 12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderRadius: 10, background: "#2a1a0a", border: "1px solid #6b4a14", color: "#ffcf7a", fontSize: 12.5, fontWeight: 800, marginBottom: 14 }}>
          ADMIN ONLY — contract data is from nflverse / Over The Cap and isn't licensed for public use yet.
        </div>
        {sim.error && <Section title="Couldn't load the offseason"><Empty>{sim.error}</Empty></Section>}
        {!sim.error && !sim.data && <Section title="Loading the league…"><Empty>Contracts, rosters and the 2027 draft order.</Empty></Section>}
        {sim.data && !sim.state && <Setup data={sim.data} onStart={sim.start} />}
        {sim.state && <Run sim={sim} branding={branding} openCard={setCard} />}
      </div>
      {card && sim.state && <PlayerCard state={sim.state} pid={card} branding={branding} act={sim.act} onClose={() => setCard(null)} />}
    </div>
  );
}

// ── Setup ──────────────────────────────────────────────────────────────
function Setup({ data, onStart }) {
  const [team, setTeam] = useState(null);
  const [mode, setMode] = useState("periodic");
  const look = team ? teamLook(data.branding, team) : null;
  return (
    <div>
      <div style={{ fontFamily: BEBAS, fontSize: 46, lineHeight: 1, letterSpacing: ".01em" }}>NFL Offseason Simulator</div>
      <div style={{ color: SOFT, marginTop: 6, fontSize: 14 }}>
        {data.season} offseason · contracts as of {data.asOf} · {data.rows.filter((r) => r.end <= data.played).length} expiring deals
      </div>
      <Section title="Free agency" kicker="Mode">
        <div style={{ display: "flex", gap: 10, padding: 14, flexWrap: "wrap" }}>
          {[
            ["periodic", "Periodic", "Turn-based windows, Legal Tampering to Pre-Draft. Offer APY, years and guarantees; clubs answer, players decide when each window ends."],
            ["frenzy", "Frenzy", "The live clock. Bid Low / Medium / High; a player signs when nobody tops his offer for 15 seconds. Three minutes, then it's over."],
          ].map(([k, label, text]) => (
            <button key={k} type="button" onClick={() => setMode(k)}
              style={{ flex: "1 1 260px", textAlign: "left", padding: 14, borderRadius: 12, cursor: "pointer", background: mode === k ? rgba(GOLD, 0.12) : INK, border: `2px solid ${mode === k ? GOLD : LINE}`, color: "#fff" }}>
              <div style={{ fontFamily: BEBAS, fontSize: 26 }}>{label}</div>
              <div style={{ color: SOFT, fontSize: 13, marginTop: 4 }}>{text}</div>
            </button>
          ))}
        </div>
        <div style={{ padding: "0 14px 14px", color: MUTED, fontSize: 12.5 }}>Both open with the re-sign period: re-sign or tag your own expiring players, release or restructure to make room, and ☆ players around the league to follow when the market opens.</div>
      </Section>
      <Section title="Pick your team" kicker="Front office">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: 12, padding: 14 }}>
          {NFL_DIVISIONS.map(([division, abbrs]) => (
            <div key={division}>
              <div style={{ fontSize: 10, fontWeight: 900, color: MUTED, letterSpacing: ".14em", textTransform: "uppercase", marginBottom: 6 }}>{division}</div>
              <div style={{ display: "flex", gap: 6 }}>
                {abbrs.map((a) => {
                  const t = teamLook(data.branding, a);
                  const rec = data.teams[a];
                  return (
                    <button key={a} type="button" onClick={() => setTeam(a)} title={t.name}
                      style={{ flex: 1, padding: "8px 4px", borderRadius: 10, cursor: "pointer", background: team === a ? rgba(t.accent, 0.22) : INK, border: `2px solid ${team === a ? t.accent : LINE}`, color: SOFT }}>
                      <TeamLogo branding={data.branding} abbr={a} size={34} />
                      <div style={{ fontSize: 10, fontWeight: 900, marginTop: 3 }}>{rec ? `${rec.w}-${rec.l}` : a}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Section>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <Btn tone="solid" accent={look?.accent || GOLD} disabled={!team} onClick={() => onStart({ team, mode })}>
          {team ? `Start the offseason as the ${look.nick} →` : "Pick a team"}
        </Btn>
      </div>
    </div>
  );
}

// ── The run ────────────────────────────────────────────────────────────
function tabsFor(state) {
  if (state.phase === "resign") return ["My Expiring", "Cap & Roster", "League Expiring", "My Board", "War Room"];
  if (state.phase === "fa") return ["Results", "Free Agents", "My Board", "Cap & Roster", "War Room"];
  if (state.phase === "frenzy") return ["Free Agents", "My Board", "The Wire", "Cap & Roster", "War Room"];
  return ["Final", "League", "Biggest Contracts", "Cap & Roster"];
}

function Run({ sim, branding, openCard }) {
  const { state } = sim;
  const tabs = tabsFor(state);
  const [tabByPhase, setTabByPhase] = useState({});
  const phaseKey = `${state.phase}|${state.window}`;
  const tab = tabByPhase[phaseKey] || tabs[0];
  const setTab = (t) => setTabByPhase((m) => ({ ...m, [phaseKey]: t }));
  const look = teamLook(branding, state.user);
  const idx = useMemo(() => buildIndex(state), [state]);
  const common = { state, idx, branding, openCard, act: sim.act, look };

  return (
    <div>
      <Header sim={sim} idx={idx} look={look} branding={branding} />
      {state.phase === "frenzy" && <FrenzyStage sim={sim} idx={idx} look={look} />}
      <div style={{ display: "flex", gap: 4, margin: "12px 0", overflowX: "auto" }}>
        {tabs.map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)}
            style={{ padding: "9px 14px", borderRadius: 10, border: `1px solid ${t === tab ? look.accent : LINE}`, background: t === tab ? rgba(look.accent, 0.16) : INK, color: t === tab ? "#fff" : SOFT, fontWeight: 900, fontSize: 13, cursor: "pointer", whiteSpace: "nowrap" }}>
            {t}{t === "My Board" ? ` (${state.board.length})` : ""}
          </button>
        ))}
      </div>
      {tab === "My Expiring" && <ExpiringTab {...common} />}
      {tab === "Cap & Roster" && <RosterTab {...common} />}
      {(tab === "League Expiring" || tab === "Free Agents") && <MarketTab {...common} />}
      {tab === "My Board" && <BoardTab {...common} />}
      {tab === "War Room" && <WarRoomTab {...common} />}
      {tab === "Results" && <ResultsTab {...common} />}
      {tab === "The Wire" && <WireTab {...common} />}
      {tab === "Final" && <FinalTab {...common} />}
      {tab === "League" && <LeagueTab {...common} />}
      {tab === "Biggest Contracts" && <BiggestTab {...common} />}
    </div>
  );
}

function Header({ sim, idx, look, branding }) {
  const { state } = sim;
  const t = state.teams[state.user];
  const room = state.phase === "frenzy" ? frenzyRoom(state, state.user, idx) : capRoom(state, idx, state.user, { pending: true });
  const phaseLabel = state.phase === "resign" ? "Re-sign period" : state.phase === "fa" ? `Free agency · ${windowName(state)}` : state.phase === "frenzy" ? "Free agency · Frenzy" : "Offseason complete";
  const next = state.phase === "resign" ? (state.mode === "frenzy" ? "Start free agency →" : "Open free agency →")
    : state.phase === "fa" ? (state.window >= lastWindow(state) ? "Close the market →" : `End ${windowName(state)} →`) : null;
  return (
    <div style={{ position: "sticky", top: "var(--wd-nav-offset, 66px)", zIndex: 50, borderRadius: 14, overflow: "hidden", border: `1px solid ${LINE}`, background: `linear-gradient(120deg, ${look.c1}, ${rgba(look.c1, 0.7)} 55%, ${PANEL})`, boxShadow: "0 10px 30px rgba(0,0,0,.35)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 16px", flexWrap: "wrap" }}>
        <TeamLogo branding={branding} abbr={state.user} size={52} />
        <div style={{ minWidth: 0, flex: "1 1 220px" }}>
          <div style={{ fontFamily: BEBAS, fontSize: 30, lineHeight: 1 }}>{look.name}</div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 5, flexWrap: "wrap" }}>
            <Chip color="#fff">{phaseLabel}</Chip>
            <Chip color={look.accent} title={STYLE_LINES[t.style]}>Staff read: {styleOf(state, state.user).label}</Chip>
            <span style={{ fontSize: 12, color: "#dfe7f5", fontWeight: 700 }}>{t.rec.w}-{t.rec.l}{t.rec.t ? `-${t.rec.t}` : ""} in {state.played}</span>
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: 10, fontWeight: 900, color: "#dfe7f5", letterSpacing: ".14em", textTransform: "uppercase" }}>{state.season} cap space</div>
          <div style={{ fontFamily: BEBAS, fontSize: 32, lineHeight: 1, color: room < 0 ? "#ff8a8a" : "#fff" }}>{money(room)}</div>
          <div style={{ fontSize: 11, color: "#dfe7f5" }}>of {money(state.cfg.cap)}{state.phase === "fa" && pendingOf(state, state.user) ? ` · ${money(pendingOf(state, state.user))} in offers` : ""}</div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {next && <Btn tone="solid" accent={look.accent === look.c1 ? GOLD : look.accent} disabled={sim.busy} onClick={sim.advance}>{sim.busy ? "Working…" : next}</Btn>}
          <Btn onClick={() => { if (window.confirm("Start over? This run is lost.")) sim.reset(); }}>New sim</Btn>
        </div>
      </div>
      {state.phase === "fa" && (
        <div style={{ display: "flex", gap: 4, padding: "0 16px 10px" }}>
          {state.cfg.windows.map((w, i) => (
            <div key={w} title={w} style={{ flex: 1, height: 5, borderRadius: 3, background: i < state.window ? look.accent : i === state.window ? "#fff" : "rgba(255,255,255,.18)" }} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Re-sign period ─────────────────────────────────────────────────────
function ExpiringTab({ state, idx, branding, openCard, look }) {
  const mine = Object.values(state.players).filter((p) => p.from === state.user && (p.status === "expiring" || p.status === "retired")).sort((a, b) => b.proj - a.proj);
  const offered = mine.filter((p) => p.resignOffer);
  const cost = offered.reduce((n, p) => n + p.resignOffer.hit, 0);
  return (
    <Section title={`Expiring contracts (${mine.length})`} kicker={`Offers out: ${offered.length} · ${money(cost)} against the ${state.season} cap`}
      right={<span style={{ fontSize: 12, color: MUTED }}>Room after these: <b style={{ color: "#fff" }}>{money(capRoom(state, idx, state.user) - cost)}</b></span>}>
      {mine.length === 0 && <Empty>No expiring deals.</Empty>}
      {mine.map((p) => {
        const odds = p.resignOffer ? resignOdds(state, p, p.resignOffer) : null;
        return (
          <PlayerRow key={p.id} p={p} branding={branding} accent={look.accent} onOpen={() => openCard(p.id)} dim={p.status === "retired"}
            middle={p.status === "retired" ? <Chip color={MUTED}>Retired</Chip> : (
              <div style={{ display: "grid", gap: 4 }}>
                <span>Asking <b style={{ color: "#fff" }}>{contractText(p.ask, p.yrsAsk)}</b>{p.tests ? <span style={{ color: "#f0a04b" }}> · wants to test the market</span> : null}{p.rights ? <> <Chip color="#8fb8ff">{p.rights.toUpperCase()}</Chip></> : null}</span>
                {p.resignOffer && (
                  <span>
                    <Chip color={look.accent}>{p.resignOffer.tag ? `Tag ${money(p.resignOffer.apy)}` : p.resignOffer.tender ? `${tenderLabel(p.resignOffer.tender)} ${money(p.resignOffer.apy)}` : contractText(p.resignOffer.apy, p.resignOffer.yrs)}</Chip>{" "}
                    <Chip color={odds.verdict === "yes" ? "#2fbf71" : odds.verdict === "close" ? "#e3c23d" : "#ff7b7b"}>{odds.verdict === "yes" ? "Will sign" : odds.verdict === "close" ? "Close" : "Won't sign"}</Chip>
                  </span>
                )}
              </div>
            )}
            actions={p.status === "retired" ? null : <Btn small tone={p.resignOffer ? "ghost" : "solid"} accent={look.accent} onClick={() => openCard(p.id)}>{p.resignOffer ? "Edit" : p.rights ? "Tender" : "Re-sign"}</Btn>}
          />
        );
      })}
    </Section>
  );
}

// ── Cap & Roster ───────────────────────────────────────────────────────
function RosterTab({ state, idx, branding, openCard, look }) {
  const t = state.teams[state.user];
  const roster = idx.roster[state.user];
  const levels = needLevels(state, idx, state.user);
  const counts = {};
  roster.forEach((p) => { counts[p.pos] = (counts[p.pos] || 0) + 1; });
  const contracts = roster.reduce((n, p) => n + capHitOf(p), 0);
  const leaving = Object.values(state.players).filter((p) => p.from === state.user && !onRoster(p, state.user) && p.status !== "contract");
  return (
    <div>
      <Section title="The cap" kicker={`${state.season} salary cap ${money(state.cfg.cap)}`}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", padding: 14 }}>
          {[
            ["Contracts", money(contracts), `${roster.length} players`],
            ["Dead money", money(t.dead), "cuts + void years"],
            ["Rookie pool", money(t.rookie), `${t.picks.length || "?"} picks`],
            ["Cap space", money(capRoom(state, idx, state.user)), state.phase === "fa" ? `${money(capRoom(state, idx, state.user, { pending: true }))} with offers out` : ""],
          ].map(([k, v, sub]) => (
            <div key={k} style={{ flex: "1 1 150px", background: INK, border: `1px solid ${LINE}`, borderRadius: 10, padding: "8px 12px" }}>
              <div style={{ fontSize: 10, fontWeight: 900, color: MUTED, letterSpacing: ".12em", textTransform: "uppercase" }}>{k}</div>
              <div style={{ fontFamily: BEBAS, fontSize: 26 }}>{v}</div>
              <div style={{ fontSize: 11, color: MUTED }}>{sub}</div>
            </div>
          ))}
        </div>
        <div style={{ padding: "0 14px 14px" }}><NeedStrip levels={levels} counts={counts} /></div>
      </Section>
      {POSITIONS.map((pos) => {
        const list = roster.filter((p) => p.pos === pos).sort((a, b) => b.proj - a.proj);
        const gone = leaving.filter((p) => p.pos === pos);
        return (
          <Section key={pos} title={POS_LABEL[pos]} kicker={`${list.length} under contract for ${state.season}`}>
            {list.length === 0 && <Empty>Nobody.</Empty>}
            {list.map((p, i) => (
              <PlayerRow key={p.id} p={p} branding={branding} accent={look.accent} onOpen={() => openCard(p.id)}
                middle={<span>{i < state.cfg.starters[pos] ? <b style={{ color: "#fff" }}>Starter · </b> : null}{state.season} cap hit <b style={{ color: "#fff" }}>{money(capHitOf(p))}</b>{p.status === "contract" ? ` · through ${p.end}` : ` · ${p.camp ? "camp deal" : dealWord(p)} ${contractText(p.deal.apy, p.deal.yrs)}`}</span>}
                actions={p.status === "contract" && state.phase !== "done" ? <Btn small onClick={() => openCard(p.id)}>Cap moves</Btn> : p.status === "signed" ? <Chip color="#2fbf71">New</Chip> : null}
              />
            ))}
            {gone.map((p) => (
              <PlayerRow key={p.id} p={p} branding={branding} accent={look.accent} onOpen={() => openCard(p.id)} dim
                middle={<span style={{ color: "#ff9b9b" }}>{goneText(state, branding, p)}</span>} />
            ))}
          </Section>
        );
      })}
    </div>
  );
}
function goneText(state, branding, p) {
  if (p.status === "retired") return "Retired";
  if (p.status === "expiring") return p.resignOffer ? "Offer out to re-sign" : "Expiring — no offer";
  if (p.status === "cut") return "Released";
  if (p.status === "signed") return `Signed with the ${teamLook(branding, p.to).nick} · ${contractText(p.deal.apy, p.deal.yrs)}`;
  if (p.status === "fa") return p.cutBy ? "Released — free agent" : "Free agent";
  if (p.status === "unsigned") return "Unsigned";
  return "";
}

// ── The market (League Expiring / Free Agents) ─────────────────────────
function MarketTab({ state, idx, branding, openCard, act, look }) {
  const [pos, setPos] = useState(null);
  const [sort, setSort] = useState("rating");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const resign = state.phase === "resign";
  const frenzy = state.phase === "frenzy";
  const levels = needLevels(state, idx, state.user);
  const pool = resign
    ? Object.values(state.players).filter((p) => p.status === "expiring" && p.from !== state.user)
    : freeAgents(state);
  const list = pool
    .filter((p) => (!pos || p.pos === pos) && (!q || p.n.toLowerCase().includes(q.toLowerCase())))
    .sort(sort === "ask" ? (a, b) => b.ask - a.ask : sort === "age" ? (a, b) => (a.age ?? 99) - (b.age ?? 99) : (a, b) => b.proj - a.proj);
  return (
    <Section title={resign ? `Expiring around the league (${pool.length})` : `Free agents (${pool.length})`}
      kicker={resign ? "☆ players to follow — they hit the market unless their club keeps them" : frenzy ? "Bid Low / Medium / High — he signs when nobody tops it for 15 seconds" : "Offers go out now — answers when the window ends"}>
      <div style={{ padding: 14, display: "grid", gap: 10, borderBottom: `1px solid ${LINE}` }}>
        <NeedStrip levels={levels} value={pos} onPick={(v) => { setPos(v); setShown(PAGE); }} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search players"
            style={{ flex: "1 1 200px", padding: "8px 10px", borderRadius: 8, border: `1px solid ${LINE}`, background: INK, color: "#fff", fontWeight: 700 }} />
          {[["rating", "Best"], ["ask", "Asking"], ["age", "Youngest"]].map(([k, label]) => (
            <Btn key={k} small tone={sort === k ? "solid" : "ghost"} accent={look.accent} onClick={() => setSort(k)}>{label}</Btn>
          ))}
        </div>
      </div>
      {list.length === 0 && <Empty>Nobody here.</Empty>}
      {list.slice(0, shown).map((p) => (
        <MarketRow key={p.id} p={p} state={state} idx={idx} branding={branding} openCard={openCard} act={act} look={look} />
      ))}
      {list.length > shown && <div style={{ padding: 12, textAlign: "center" }}><Btn onClick={() => setShown(shown + PAGE)}>Show more ({list.length - shown} left)</Btn></div>}
    </Section>
  );
}

function MarketRow({ p, state, idx, branding, openCard, act, look }) {
  const user = state.user;
  const star = state.board.includes(p.id);
  if (state.phase === "frenzy") {
    const f = state.frenzy;
    const leader = f.leader[p.id];
    const left = decideIn(state, p.id);
    return (
      <PlayerRow p={p} branding={branding} accent={look.accent} onOpen={() => openCard(p.id)} star={star} onStar={() => act(toggleBoard, p.id)}
        middle={
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span>Ask <b style={{ color: "#fff" }}>{contractText(p.ask, p.yrsAsk)}</b></span>
            {leader && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "2px 8px", borderRadius: 8, background: leader === user ? rgba(look.accent, 0.22) : "#1a2540" }}>
                <TeamLogo branding={branding} abbr={leader} size={18} /><b style={{ color: "#fff" }}>{money(f.top[p.id])}</b>
                <span style={{ color: left < 5000 ? "#ff8a8a" : MUTED }}>{Math.ceil(left / 1000)}s</span>
              </span>
            )}
            {(f.bidders[p.id] || []).length > 1 && <span style={{ color: MUTED }}>{f.bidders[p.id].length} clubs</span>}
          </div>
        }
        actions={["low", "market", "high"].map((k) => {
          const block = bidBlock(state, user, p.id, k, idx);
          return (
            <Btn key={k} small tone={k === "high" ? "solid" : "ghost"} accent={look.accent} disabled={!!block} onClick={() => act(userBid, p.id, k)}
              title={block === "leading" ? "You're leading" : block === "cap" ? "Not enough cap room" : undefined}>
              {k === "low" ? "Low" : k === "market" ? "Med" : "High"} {money(bidAmount(state, p.id, k))}
            </Btn>
          );
        })}
      />
    );
  }
  const mine = p.offers?.[user];
  const n = Object.keys(p.offers || {}).length;
  let standing = null;
  if (mine) {
    const ranked = Object.entries(p.offers).map(([a, o]) => ({ a, u: utilityOf(state, idx, p, a, o).u })).sort((x, y) => y.u - x.u);
    const at = ranked.findIndex((r) => r.a === user);
    standing = at === 0 ? "Leading" : `#${at + 1} of ${n}`;
  }
  return (
    <PlayerRow p={p} branding={branding} accent={look.accent} onOpen={() => openCard(p.id)} star={star} onStar={() => act(toggleBoard, p.id)}
      middle={
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span>Asking <b style={{ color: "#fff" }}>{contractText(p.ask, p.yrsAsk)}</b></span>
          {p.cutBy && <Chip color="#f0a04b">Released</Chip>}
          {p.rights && <Chip color="#8fb8ff" title={p.status === "expiring" ? "His club can keep him with a tender" : "Not tendered — unrestricted"}>{p.status === "expiring" ? p.rights.toUpperCase() : `${p.rights.toUpperCase()} · not tendered`}</Chip>}
          {state.phase === "fa" && n > 0 && !mine && <span style={{ color: MUTED }}>{n} {n === 1 ? "offer" : "offers"}</span>}
          {mine && <Chip color={standing === "Leading" ? "#2fbf71" : "#e3c23d"}>You: {money(mine.apy)} · {standing}</Chip>}
        </div>
      }
      actions={state.phase === "fa" ? <Btn small tone={mine ? "ghost" : "solid"} accent={look.accent} onClick={() => openCard(p.id)}>{mine ? "Edit offer" : "Offer"}</Btn> : null}
    />
  );
}

// ── Board ──────────────────────────────────────────────────────────────
function BoardTab({ state, idx, branding, openCard, act, look }) {
  const list = state.board.map((id) => state.players[id]).filter(Boolean).sort(byPosThenRating);
  if (!list.length) return <Section title="My Board"><Empty>☆ players in League Expiring or Free Agents to follow them here.</Empty></Section>;
  const live = state.phase === "fa" || state.phase === "frenzy";
  return (
    <Section title={`My Board (${list.length}/${state.cfg.boardMax})`} kicker="Players you're following">
      {list.map((p) => (live && p.status === "fa"
        ? <MarketRow key={p.id} p={p} state={state} idx={idx} branding={branding} openCard={openCard} act={act} look={look} />
        : (
          <PlayerRow key={p.id} p={p} branding={branding} accent={look.accent} onOpen={() => openCard(p.id)} star onStar={() => act(toggleBoard, p.id)}
            middle={<span>{p.status === "expiring" ? `Expiring · asking ${contractText(p.ask, p.yrsAsk)}${p.rights ? ` · ${p.rights.toUpperCase()}` : ""}` : p.status === "resigned" ? `Stayed with the ${teamLook(branding, p.to).nick}${p.deal?.tag ? " (tagged)" : p.deal?.tender ? " (tendered)" : ""} · ${contractText(p.deal.apy, p.deal.yrs)}` : p.status === "signed" ? `Signed with the ${teamLook(branding, p.to).nick} · ${contractText(p.deal.apy, p.deal.yrs)}` : p.status === "retired" ? "Retired" : p.status === "unsigned" ? "Unsigned" : ""}</span>} />
        )))}
    </Section>
  );
}

// ── War Room: the staff's plan for your club (the CPU brain's advice) ──
const WANT_WORD = { hole: "Need a starter", upgrade: "Upgrade", depth: "Depth" };
function WarRoomTab({ state, idx, branding, openCard, look }) {
  const t = state.teams[state.user];
  const needs = needsOf(state, idx, state.user);
  const top = [];
  needs.forEach((n) => { if (top.length < 4 && !top.some((x) => x.pos === n.pos)) top.push(n); });
  const resign = state.phase === "resign";
  const market = resign ? Object.values(state.players).filter((p) => p.status === "expiring" && p.from !== state.user) : freeAgents(state);
  const room = capRoom(state, idx, state.user, { pending: true }) - t.cushion;
  const calls = resign
    ? Object.values(state.players).filter((p) => p.from === state.user && p.status === "expiring").sort((a, b) => b.proj - a.proj).slice(0, 12)
      .map((p) => {
        if (!p.rights) return { p, call: resignCall(state, idx, state.user, p) };
        // ERFA / RFA: the staff's tender call.
        const lvl = tenderCall(state, idx, state.user, p);
        return { p, call: lvl ? { keep: true, why: "tender", text: `Tender him — ${tenderLabel(lvl)}, ${money(tenderAmount(state, p, lvl))}` } : { keep: false, why: "untender" } };
      })
    : [];
  const WHY = { starter: "Keep — he starts for us", depth: "Keep — good depth at the right price", price: "Let him walk — the price is past what he's worth to us", level: "Let him walk — we can do better", rebuild: "Let him walk — doesn't fit where we're headed", untender: "Don't tender him — not worth the spot" };
  return (
    <div>
      <div style={{ borderRadius: 14, padding: 16, marginBottom: 14, border: `1px solid ${LINE}`, background: `linear-gradient(120deg, ${rgba(look.c1, 0.85)}, ${PANEL})` }}>
        <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: ".14em", color: "#dfe7f5", textTransform: "uppercase" }}>{look.nick} front office · the plan</div>
        <div style={{ fontFamily: BEBAS, fontSize: 34, lineHeight: 1.05, marginTop: 4 }}>{styleOf(state, state.user).label}</div>
        <div style={{ color: "#e8eefa", fontWeight: 700, marginTop: 6 }}>"{STYLE_LINES[t.style]}"</div>
        <div style={{ color: SOFT, fontSize: 12.5, marginTop: 8 }}>The staff's read of where the {look.nick} are. It's advice; you run the club.</div>
      </div>
      {calls.length > 0 && (
        <Section title="Our expiring players" kicker="The staff's calls">
          {calls.map(({ p, call }) => (
            <PlayerRow key={p.id} p={p} branding={branding} accent={look.accent} onOpen={() => openCard(p.id)}
              middle={<span style={{ color: call.keep ? "#7fd08a" : "#f0a04b", fontWeight: 800 }}>{call.text || WHY[call.why] || (call.keep ? "Keep" : "Let him walk")}{call.keep && call.apy ? ` · up to ${contractText(call.apy, call.yrs)}` : ""}</span>} />
          ))}
        </Section>
      )}
      {top.map((need) => {
        const want = { ...need, min: need.kind === "depth" ? need.min : Math.max(need.min, need.cur + 3) };
        const picks = targetsFor(state, state.user, want, market.filter((p) => p.pos === need.pos), { budgetLeft: Math.max(2, room) }).slice(0, 4);
        return (
          <Section key={need.pos} title={`${POS_LABEL[need.pos]} — ${WANT_WORD[need.kind]}`} kicker={need.cur ? `Our best right now: ${need.cur}` : "Nobody there"}>
            {picks.length === 0 && <Empty>No one {resign ? "expiring" : "on the market"} the staff likes at our price.</Empty>}
            {picks.map(({ p, worth }) => (
              <PlayerRow key={p.id} p={p} branding={branding} accent={look.accent} onOpen={() => openCard(p.id)}
                middle={<span>Asking {contractText(p.ask, p.yrsAsk)} · staff would pay up to <b style={{ color: "#fff" }}>{money(worth)}</b>{resign ? " if he gets there" : ""}</span>} />
            ))}
          </Section>
        );
      })}
    </div>
  );
}

// ── Results (periodic) ─────────────────────────────────────────────────
function LogLine({ l, state, branding, openCard }) {
  const p = state.players[l.id];
  const to = teamLook(branding, l.team);
  const text = {
    sign: `${l.from === l.team ? "re-signed with" : "signed with"} the ${to.nick} · ${contractText(l.apy, l.yrs)}${l.late ? " (late, prove-it deal)" : l.rivals ? ` (beat ${l.rivals} ${l.rivals === 1 ? "club" : "clubs"})` : ""}`,
    resign: `re-signed · ${contractText(l.apy, l.yrs)}`,
    tag: `franchise tagged · ${money(l.apy)}`,
    tender: `tendered · ${money(l.apy)}`,
    camp: `signed a camp deal with the ${to.nick} · ${money(l.apy)}`,
    walk: "is heading to free agency",
    cut: `released · saves ${money(l.save)}`,
    restructure: `restructured · saves ${money(l.save)}`,
    retire: "retired",
    depth: `signed with the ${to.nick} · ${contractText(l.apy, l.yrs)} (depth)`,
  }[l.type];
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 14px", borderBottom: `1px solid ${LINE}`, fontSize: 13 }}>
      <TeamLogo branding={branding} abbr={p.from || p.team} size={22} />
      {(l.type === "sign" || l.type === "depth") && l.from !== l.team && <><span style={{ color: MUTED }}>→</span><TeamLogo branding={branding} abbr={l.team} size={22} /></>}
      <Ovr r={p.proj} size={11} />
      <span style={{ color: SOFT }}><button type="button" onClick={() => openCard(p.id)} style={{ background: "none", border: 0, padding: 0, color: "#fff", fontWeight: 900, cursor: "pointer" }}>{p.n}</button> <span style={{ color: MUTED }}>{p.pos}</span> {text}</span>
    </div>
  );
}

function ResultsTab({ state, branding, openCard, look }) {
  const resignDone = state.phase === "fa" && state.window === 0;
  const entries = resignDone ? state.log.filter((l) => l.w === 0) : state.log.filter((l) => l.w === state.window);
  const mine = entries.filter((l) => l.team === state.user || state.players[l.id]?.from === state.user);
  const around = entries.filter((l) => !mine.includes(l) && l.type !== "walk" && l.type !== "restructure").sort((a, b) => (b.apy || b.save || 0) - (a.apy || a.save || 0));
  return (
    <div>
      <Section title={resignDone ? "The re-sign period" : `${windowName(state, state.window - 1)} — results`} kicker={`The ${look.nick}`}>
        {mine.length === 0 && <Empty>Quiet for us.</Empty>}
        {mine.map((l, i) => <LogLine key={`${l.type}${l.id}${i}`} l={l} state={state} branding={branding} openCard={openCard} />)}
      </Section>
      <Section title="Around the league" kicker={`${around.length} moves`}>
        {around.length === 0 && <Empty>Nothing yet.</Empty>}
        {around.slice(0, 80).map((l, i) => <LogLine key={`${l.type}${l.id}${i}`} l={l} state={state} branding={branding} openCard={openCard} />)}
      </Section>
    </div>
  );
}

// ── Frenzy ─────────────────────────────────────────────────────────────
function FrenzyStage({ sim, idx, look }) {
  const { state } = sim;
  const f = state.frenzy;
  if (!f) return null;
  const user = state.user;
  const leading = state.faIds.filter((id) => state.players[id].status === "fa" && f.leader[id] === user).length;
  const outbid = state.faIds.filter((id) => state.players[id].status === "fa" && f.leader[id] && f.leader[id] !== user && (f.bidders[id] || []).includes(user)).length;
  const signed = state.log.filter((l) => l.type === "sign" && l.team === user).length;
  const tiles = [["Board", state.board.length], ["Leading", leading], ["Outbid", outbid], ["Signed", signed]];
  return (
    <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 14, padding: 14, borderRadius: 14, border: `1px solid ${LINE}`, background: PANEL, flexWrap: "wrap" }}>
      <div style={{ fontFamily: BEBAS, fontSize: 54, lineHeight: 1, minWidth: 120, color: f.clock - f.t < 30000 ? "#ff8a8a" : "#fff" }}>{mmss(f.clock - f.t)}</div>
      <div style={{ display: "flex", gap: 8 }}>
        {!sim.clockOn
          ? <Btn tone="solid" accent={look.accent} onClick={() => sim.setClockOn(true)}>{f.t ? "Resume" : "Start the clock"}</Btn>
          : <Btn onClick={() => sim.setClockOn(false)}>Pause</Btn>}
        <Btn disabled={sim.busy} onClick={sim.simToEnd}>Sim to the end</Btn>
      </div>
      <div style={{ display: "flex", gap: 8, flex: 1, justifyContent: "flex-end", flexWrap: "wrap" }}>
        {tiles.map(([k, v]) => (
          <div key={k} style={{ minWidth: 84, textAlign: "center", padding: "6px 10px", borderRadius: 10, background: INK, border: `1px solid ${LINE}` }}>
            <div style={{ fontFamily: BEBAS, fontSize: 26, lineHeight: 1 }}>{v}</div>
            <div style={{ fontSize: 10, fontWeight: 900, color: MUTED, letterSpacing: ".12em", textTransform: "uppercase" }}>{k}</div>
          </div>
        ))}
      </div>
      {!f.t && <div style={{ width: "100%", fontSize: 12.5, color: SOFT }}>Bids placed before the clock go out the second it starts. Your room counts the offers you're leading: <b style={{ color: "#fff" }}>{money(frenzyRoom(state, user, idx))}</b>.</div>}
    </div>
  );
}

function WireTab({ state, branding, openCard }) {
  const signs = state.log.filter((l) => l.type === "sign" && l.t != null).slice().reverse();
  return (
    <Section title="The Wire" kicker="Signings, newest first">
      {signs.length === 0 && <Empty>Nobody's signed yet.</Empty>}
      {signs.slice(0, 120).map((l, i) => <LogLine key={`${l.id}${i}`} l={l} state={state} branding={branding} openCard={openCard} />)}
    </Section>
  );
}

// ── Final ──────────────────────────────────────────────────────────────
const verdictColor = (label) => VERDICTS.find((v) => v.label === label)?.color || SOFT;
function FinalTab({ state, branding, openCard, look }) {
  const f = state.final[state.user];
  const P = state.players;
  const group = (title, ids, line) => (
    <Section title={`${title} (${ids.length})`}>
      {ids.length === 0 && <Empty>None.</Empty>}
      {ids.map((id) => P[id]).sort((a, b) => (b.deal?.apy || 0) - (a.deal?.apy || 0) || b.proj - a.proj).map((p) => (
        <PlayerRow key={p.id} p={p} branding={branding} accent={look.accent} onOpen={() => openCard(p.id)} middle={line(p)} />
      ))}
    </Section>
  );
  const rank = Object.values(state.final).sort((a, b) => b.rel - a.rel).findIndex((x) => x.abbr === state.user) + 1;
  return (
    <div>
      <div style={{ borderRadius: 14, padding: 18, marginBottom: 14, border: `1px solid ${LINE}`, background: `linear-gradient(120deg, ${look.c1}, ${PANEL})`, display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}>
        <TeamLogo branding={branding} abbr={state.user} size={72} />
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: ".14em", color: "#dfe7f5", textTransform: "uppercase" }}>The {look.nick} offseason</div>
          <div style={{ fontFamily: BEBAS, fontSize: 44, lineHeight: 1, color: verdictColor(f.verdict) }}>{f.verdict}</div>
          <div style={{ color: "#e8eefa", fontWeight: 700, marginTop: 6 }}>#{rank} of 32 · {f.signed.length} signed · {f.resigned.length} kept · {f.lost.length} gone · {money(f.capLeft)} left</div>
        </div>
      </div>
      {group("Signed", f.signed, (p) => contractText(p.deal.apy, p.deal.yrs) + (p.depth ? " · depth" : ""))}
      {group("Kept", f.resigned, (p) => `${p.deal?.tag ? "Tagged" : p.deal?.tender ? "Tendered" : "Re-signed"} · ${contractText(p.deal.apy, p.deal.yrs)}`)}
      {group("Gone", f.lost, (p) => goneText(state, branding, p))}
    </div>
  );
}

function LeagueTab({ state, branding }) {
  const rows = Object.values(state.final).sort((a, b) => b.rel - a.rel);
  return (
    <Section title="Every club's offseason" kicker="Roster strength against the league — the draft is still to come">
      {rows.map((r, i) => {
        const t = teamLook(branding, r.abbr);
        const top = r.signed.slice(0, 3).map((id) => state.players[id]).filter(Boolean);
        return (
          <div key={r.abbr} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderBottom: `1px solid ${LINE}`, background: r.abbr === state.user ? rgba(t.accent, 0.1) : "transparent", flexWrap: "wrap" }}>
            <span style={{ width: 22, color: MUTED, fontWeight: 900 }}>{i + 1}</span>
            <TeamLogo branding={branding} abbr={r.abbr} size={30} />
            <div style={{ flex: "1 1 160px", minWidth: 0 }}>
              <div style={{ fontWeight: 900 }}>{t.name}</div>
              <div style={{ fontSize: 12, color: MUTED }}>{state.cfg.styles[r.style]?.label} · {r.signed.length} signed · {money(r.spent)} new money · {money(r.capLeft)} left</div>
            </div>
            <div style={{ flex: "1 1 220px", fontSize: 12, color: SOFT }}>{top.map((p) => `${p.n} (${p.pos})`).join(", ") || "—"}</div>
            <Chip color={verdictColor(r.verdict)}>{r.verdict}</Chip>
          </div>
        );
      })}
    </Section>
  );
}

function BiggestTab({ state, branding, openCard }) {
  const deals = state.log.filter((l) => l.type === "sign").sort((a, b) => b.apy - a.apy).slice(0, 25);
  return (
    <Section title="Biggest contracts" kicker="New deals, by APY">
      {deals.map((l, i) => (
        <div key={l.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 14px", borderBottom: `1px solid ${LINE}` }}>
          <span style={{ width: 22, color: MUTED, fontWeight: 900 }}>{i + 1}</span>
          <div style={{ flex: 1 }}><LogLine l={l} state={state} branding={branding} openCard={openCard} /></div>
        </div>
      ))}
    </Section>
  );
}
