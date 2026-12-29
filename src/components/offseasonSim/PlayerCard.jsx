// src/components/offseasonSim/PlayerCard.jsx
//
// A player's card in the NFL Offseason Sim — every move on him happens
// here: re-sign or tag (your expiring players), release or restructure
// (your players under contract), offers (free agents, periodic mode), and
// the Board star. Opens from any name.
import { useEffect, useMemo, useState } from "react";
import PopLayer, { popMaxHeight } from "../portalSim/PopLayer";
import { Headshot } from "../draftSim/simKit";
import { GOLD, LINE, MUTED, SOFT, BEBAS, PANEL, rgba, money, teamLook, TeamLogo, Ovr, Chip, Btn, contractText, tierOf, tenderLabel } from "./parts";
import { headshotOf } from "../../utils/offseasonSim/data";
import { POS_LABEL } from "../../utils/offseasonSim/config";
import { minSalary, gtdWanted, firstYearHit, moneyScore, round2 } from "../../utils/offseasonSim/value";
import { buildIndex, capRoom } from "../../utils/offseasonSim/roster";
import { restructureSavings, cutSavings } from "../../utils/offseasonSim/cpu";
import {
  offerResign, clearResign, resignOdds, tagPlayer, tagAmount, releasePlayer, restructurePlayer,
  toggleBoard, userOffer, pullOffer, offerBlock, utilityOf, tenderPlayer, tenderAmount, TENDER_LEVELS,
} from "../../utils/offseasonSim/engine";

const pct = (n) => `${Math.round(n * 100)}%`;
const RIGHTS = {
  erfa: { label: "ERFA", long: "Exclusive-rights free agent", why: "Two or fewer accrued seasons: tender him at the minimum and he can't go anywhere. No tender and he's unrestricted." },
  rfa: { label: "RFA", long: "Restricted free agent", why: "Three accrued seasons: a one-year tender keeps him (offer sheets aren't simulated). No tender and he's unrestricted." },
};

function Stat({ label, value, sub }) {
  return (
    <div style={{ flex: "1 1 110px", background: "#0c1424", border: `1px solid ${LINE}`, borderRadius: 10, padding: "8px 10px" }}>
      <div style={{ fontSize: 10, fontWeight: 900, color: MUTED, letterSpacing: ".12em", textTransform: "uppercase" }}>{label}</div>
      <div style={{ fontWeight: 900, color: "#fff", fontSize: 15, marginTop: 2 }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: MUTED, marginTop: 1 }}>{sub}</div>}
    </div>
  );
}

// APY / years / guaranteed — the offer being written.
function OfferEditor({ state, p, initial, accent, onSend, sendLabel, block }) {
  const { cfg } = state;
  const floor = minSalary(cfg, p.exp);
  const [apy, setApy] = useState(initial?.apy ?? p.ask);
  const [yrs, setYrs] = useState(initial?.yrs ?? p.yrsAsk);
  const [gtd, setGtd] = useState(initial?.gtd ?? gtdWanted(cfg, p.proj));
  useEffect(() => { setApy(initial?.apy ?? p.ask); setYrs(initial?.yrs ?? p.yrsAsk); setGtd(initial?.gtd ?? gtdWanted(cfg, p.proj)); }, [p.id, initial, p.ask, p.yrsAsk, p.proj, cfg]);
  const max = Math.max(p.ask * 1.8, floor * 2);
  const offer = { apy: round2(Math.max(floor, apy)), yrs, gtd };
  const ms = moneyScore(cfg, p, offer);
  const why = block ? block(offer) : null;
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <label style={{ display: "grid", gap: 6 }}>
        <span style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 900, color: SOFT }}>
          <span>Per year</span><span style={{ color: "#fff", fontSize: 16 }}>{money(offer.apy)}</span>
        </span>
        <input type="range" min={floor} max={max} step={0.05} value={Math.min(max, Math.max(floor, apy))} onChange={(e) => setApy(Number(e.target.value))} style={{ accentColor: accent }} />
        <span style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: MUTED }}>
          <span>Min {money(floor)}</span>
          <button type="button" onClick={() => setApy(p.ask)} style={{ background: "none", border: 0, color: accent, fontWeight: 900, cursor: "pointer", fontSize: 11 }}>His ask {money(p.ask)}</button>
          <span>{money(max)}</span>
        </span>
      </label>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span style={{ fontSize: 12, fontWeight: 900, color: SOFT, marginRight: 4 }}>Years</span>
        {[1, 2, 3, 4, 5].map((y) => (
          <button key={y} type="button" onClick={() => setYrs(y)}
            style={{ width: 36, padding: "6px 0", borderRadius: 8, fontWeight: 900, cursor: "pointer", border: `1px solid ${y === yrs ? accent : LINE}`, background: y === yrs ? rgba(accent, 0.2) : "transparent", color: y === yrs ? "#fff" : SOFT }}>
            {y}
          </button>
        ))}
        <span style={{ fontSize: 11, color: MUTED, marginLeft: 6 }}>wants {p.yrsAsk}</span>
      </div>
      <label style={{ display: "grid", gap: 6 }}>
        <span style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 900, color: SOFT }}>
          <span>Guaranteed</span><span style={{ color: "#fff" }}>{pct(gtd)} <span style={{ color: MUTED, fontWeight: 700 }}>(expects {pct(gtdWanted(cfg, p.proj))})</span></span>
        </span>
        <input type="range" min={0} max={1} step={0.05} value={gtd} onChange={(e) => setGtd(Number(e.target.value))} style={{ accentColor: accent }} />
      </label>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 12.5, color: SOFT }}>
        <span>Total {money(offer.apy * yrs)} · {money(offer.apy * yrs * gtd)} guaranteed · {state.season} cap hit {money(firstYearHit(cfg, offer.apy, yrs))}</span>
        <Chip color={ms >= 1.05 ? "#2fbf71" : ms >= 0.97 ? "#7fd08a" : ms >= 0.88 ? "#e3c23d" : "#ff7b7b"}>
          {ms >= 1.05 ? "Above his ask" : ms >= 0.97 ? "At his ask" : ms >= 0.88 ? "A little light" : "Well short"}
        </Chip>
      </div>
      {why && <div style={{ fontSize: 12, color: "#ff9b9b", fontWeight: 700 }}>{why}</div>}
      <div><Btn tone="solid" accent={accent} disabled={!!why} onClick={() => onSend(offer)}>{sendLabel}</Btn></div>
    </div>
  );
}

export default function PlayerCard({ state, pid, branding, act, onClose }) {
  const p = state.players[pid];
  const user = state.user;
  const mine = teamLook(branding, user);
  const home = teamLook(branding, p?.to || p?.from || p?.team);
  const idx = useMemo(() => buildIndex(state), [state]);
  if (!p) return null;
  const onBoard = state.board.includes(pid);
  const ownExpiring = state.phase === "resign" && p.from === user && p.status === "expiring";
  const ownContract = p.status === "contract" && p.team === user && state.phase !== "done";
  const fa = p.status === "fa" && state.phase === "fa";
  const room = capRoom(state, idx, user, { pending: true });

  // Where his offers stand (periodic): each club's grade of its offer, best first.
  const standings = fa ? Object.entries(p.offers).map(([a, o]) => ({ a, o, ...utilityOf(state, idx, p, a, o) })).sort((x, y) => y.u - x.u) : [];
  const myRank = standings.findIndex((s) => s.a === user);

  return (
    <PopLayer>
      <div role="dialog" aria-modal="true" onClick={onClose}
        style={{ position: "fixed", inset: 0, background: "rgba(3,7,15,.72)", zIndex: 20000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px 12px", overscrollBehavior: "contain" }}>
        <div onClick={(e) => e.stopPropagation()}
          style={{ width: "min(640px, 100%)", maxHeight: popMaxHeight(40), overflowY: "auto", background: PANEL, border: `1px solid ${LINE}`, borderRadius: 14, boxShadow: "0 30px 80px rgba(0,0,0,.6)" }}>
          {/* Header in his club's colors */}
          <div style={{ position: "relative", padding: "18px 18px 14px", background: `linear-gradient(135deg, ${home.c1}, ${rgba(home.c1, 0.55)} 60%, ${PANEL})`, overflow: "hidden" }}>
            {home.logo && <img src={home.logo} alt="" style={{ position: "absolute", right: -20, top: -20, width: 180, height: 180, objectFit: "contain", opacity: 0.12 }} />}
            <button type="button" onClick={onClose} aria-label="Close" style={{ position: "absolute", right: 12, top: 10, zIndex: 2, background: "rgba(0,0,0,.3)", border: 0, color: "#fff", width: 30, height: 30, borderRadius: 8, cursor: "pointer", fontSize: 16 }}>✕</button>
            <div style={{ display: "flex", gap: 14, alignItems: "center", position: "relative" }}>
              <Headshot pl={{ h: headshotOf(p), lg: home.logo }} size={84} ring={home.accent} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontFamily: BEBAS, fontSize: 34, lineHeight: 1, color: "#fff" }}>{p.n}</div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6, color: "#e8eefa", fontWeight: 800, fontSize: 13, flexWrap: "wrap" }}>
                  <span>{POS_LABEL[p.pos]}</span><span>·</span><span>{p.age != null ? `${Math.floor(p.age)} years old` : ""}</span><span>·</span>
                  <TeamLogo branding={branding} abbr={p.from || p.team} size={18} />
                  {p.to && p.to !== p.from && <><span>→</span><TeamLogo branding={branding} abbr={p.to} size={18} /></>}
                </div>
                <div style={{ marginTop: 8, display: "flex", gap: 8, alignItems: "center" }}>
                  <Ovr r={p.proj} size={15} /><span style={{ color: "#fff", fontWeight: 900, fontSize: 13 }}>{tierOf(p.proj)}</span>
                  {p.tests && p.status === "expiring" && <Chip color="#f0a04b">Wants to test the market</Chip>}
                  {p.rights && p.status === "expiring" && <Chip color="#8fb8ff">{RIGHTS[p.rights].long}</Chip>}
                </div>
              </div>
            </div>
          </div>

          <div style={{ padding: 16, display: "grid", gap: 14 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Stat label="Last deal" value={contractText(p.apy, p.yrs)} sub={p.rk ? "Rookie contract" : `Signed ${p.end - p.yrs + 1}`} />
              {p.status === "contract"
                ? <Stat label={`${state.season} cap hit`} value={money(p.cap)} sub={`Through ${p.end}${p.restructured ? " · restructured" : ""}`} />
                : <Stat label="Asking" value={contractText(p.ask, p.yrsAsk)} sub={`Expects ${pct(gtdWanted(state.cfg, p.proj))} guaranteed`} />}
              <Stat label={`${state.played} role`} value={p.role >= 0.7 ? "Starter" : p.role >= 0.35 ? "Rotation" : p.role > 0 ? "Reserve" : "Didn't play"} sub={p.g ? `${p.g} games` : "—"} />
            </div>

            {(p.status === "signed" || p.status === "resigned") && p.deal && (
              <div style={{ padding: 12, borderRadius: 10, background: rgba(teamLook(branding, p.to).c1, 0.35), border: `1px solid ${LINE}`, color: "#fff", fontWeight: 800 }}>
                {p.deal.tag ? "Franchise tagged" : p.deal.tender ? `Tendered (${tenderLabel(p.deal.tender)})` : p.status === "resigned" ? "Re-signed" : "Signed"} with the {teamLook(branding, p.to).nick}: {contractText(p.deal.apy, p.deal.yrs)}{p.deal.tag || p.deal.tender ? "" : `, ${pct(p.deal.gtd ?? 0)} guaranteed`}
                {p.mix?.length > 1 && <div style={{ fontSize: 12, color: SOFT, marginTop: 4, fontWeight: 700 }}>Also in on him: {p.mix.filter((m) => m.team !== p.to).map((m) => teamLook(branding, m.team).nick).join(", ")}</div>}
              </div>
            )}
            {p.status === "retired" && <div style={{ color: SOFT, fontWeight: 800 }}>Retired.</div>}
            {p.status === "unsigned" && <div style={{ color: SOFT, fontWeight: 800 }}>Still a free agent — nobody signed him.</div>}

            {/* Re-sign or tag (your own, the opening period) */}
            {ownExpiring && (() => {
              const odds = p.resignOffer ? resignOdds(state, p, p.resignOffer) : null;
              return (
                <div style={{ display: "grid", gap: 12 }}>
                  <div style={{ fontFamily: BEBAS, fontSize: 22, color: "#fff" }}>Re-sign him</div>
                  {p.resignOffer && (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <Chip color={mine.accent}>{p.resignOffer.tag ? `Franchise tag · ${money(p.resignOffer.apy)}` : p.resignOffer.tender ? `${tenderLabel(p.resignOffer.tender)} · ${money(p.resignOffer.apy)}` : `Offer · ${contractText(p.resignOffer.apy, p.resignOffer.yrs)}`}</Chip>
                      <Chip color={odds.verdict === "yes" ? "#2fbf71" : odds.verdict === "close" ? "#e3c23d" : "#ff7b7b"}>
                        {odds.tag || odds.tender ? "He can't say no" : odds.verdict === "yes" ? "He'll sign this" : odds.verdict === "close" ? "Close — he wants a bit more" : "He won't take this"}
                      </Chip>
                      <Btn small tone="danger" onClick={() => act(clearResign, pid)}>Withdraw</Btn>
                    </div>
                  )}
                  {/* ERFA / RFA: the tender keeps him a year */}
                  {p.rights && (
                    <div style={{ display: "grid", gap: 8, padding: 12, borderRadius: 10, border: `1px solid ${LINE}`, background: "#0c1424" }}>
                      <div style={{ fontWeight: 900, color: "#fff" }}>{RIGHTS[p.rights].long}</div>
                      <div style={{ fontSize: 12, color: SOFT }}>{RIGHTS[p.rights].why}</div>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        {(p.rights === "erfa" ? ["erfa"] : TENDER_LEVELS.map((l) => l.key)).map((lvl) => (
                          <Btn key={lvl} small tone={p.resignOffer?.tender === lvl ? "solid" : "ghost"} accent={mine.accent} onClick={() => act(tenderPlayer, pid, lvl)}>
                            {tenderLabel(lvl)} · {money(tenderAmount(state, p, lvl))}
                          </Btn>
                        ))}
                      </div>
                      <div style={{ fontSize: 11.5, color: MUTED }}>Or offer him a longer deal below.</div>
                    </div>
                  )}
                  <OfferEditor state={state} p={p} initial={p.resignOffer?.tag || p.resignOffer?.tender ? null : p.resignOffer} accent={mine.accent} sendLabel={p.resignOffer && !p.resignOffer.tag && !p.resignOffer.tender ? "Update offer" : "Offer to re-sign"}
                    onSend={(o) => act(offerResign, pid, o)} />
                  {!p.rights && (
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", paddingTop: 10, borderTop: `1px solid ${LINE}` }}>
                      <Btn accent={mine.accent} onClick={() => act(tagPlayer, pid)} title="One year, fully guaranteed — one per club">Franchise tag · {money(tagAmount(state, p))}</Btn>
                      <span style={{ fontSize: 12, color: MUTED }}>One a club. Tagging him removes any other tag.</span>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Your player under contract: release / restructure */}
            {ownContract && (() => {
              const save = restructureSavings(state.cfg, p);
              return (
                <div style={{ display: "grid", gap: 10 }}>
                  <div style={{ fontFamily: BEBAS, fontSize: 22, color: "#fff" }}>Cap moves</div>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                    <Btn tone="danger" onClick={() => { if (window.confirm(`Release ${p.n}? Saves ${money(cutSavings(p))}, leaves ${money(p.dead)} in dead money.`)) { act(releasePlayer, pid); onClose(); } }}>
                      Release · saves {money(cutSavings(p))}
                    </Btn>
                    <span style={{ fontSize: 12, color: MUTED }}>Dead money {money(p.dead)}</span>
                  </div>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                    <Btn accent={mine.accent} disabled={!save} onClick={() => act(restructurePlayer, pid)}>Restructure · saves {money(save)}</Btn>
                    <span style={{ fontSize: 12, color: MUTED }}>{save ? "Base salary over the minimum becomes bonus spread over five years." : p.restructured ? "Already restructured." : "Nothing to convert (rookie deal, low base, 33+, or final year)."}</span>
                  </div>
                </div>
              );
            })()}

            {/* Free agent (periodic): your offer, and where it stands */}
            {fa && (
              <div style={{ display: "grid", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ fontFamily: BEBAS, fontSize: 22, color: "#fff" }}>{p.offers[user] ? "Your offer" : "Make an offer"}</div>
                  <span style={{ fontSize: 12, color: MUTED }}>Cap room with offers out: <b style={{ color: room < 0 ? "#ff7b7b" : "#fff" }}>{money(room)}</b></span>
                </div>
                {standings.length > 0 && (
                  <div style={{ display: "grid", gap: 6 }}>
                    <div style={{ fontSize: 12, fontWeight: 900, color: SOFT }}>{standings.length} {standings.length === 1 ? "club is" : "clubs are"} in on him</div>
                    {standings.slice(0, 5).map((s, i) => (
                      <div key={s.a} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: s.a === user ? "#fff" : SOFT, fontWeight: s.a === user ? 900 : 700 }}>
                        <span style={{ width: 18, color: MUTED }}>{i + 1}</span>
                        <TeamLogo branding={branding} abbr={s.a} size={20} />
                        <span style={{ flex: 1 }}>{teamLook(branding, s.a).nick}{s.a === user ? " (you)" : ""}</span>
                        {s.a === user && <span>{contractText(s.o.apy, s.o.yrs)}</span>}
                        <div style={{ width: 90, height: 6, borderRadius: 3, background: "#0c1424", overflow: "hidden" }}>
                          <div style={{ width: `${Math.max(6, Math.min(100, (s.u / standings[0].u) * 100))}%`, height: "100%", background: s.a === user ? mine.accent : "#3a4a68" }} />
                        </div>
                      </div>
                    ))}
                    {myRank > 4 && <div style={{ fontSize: 12, color: SOFT }}>You · #{myRank + 1}</div>}
                  </div>
                )}
                <OfferEditor state={state} p={p} initial={p.offers[user]} accent={mine.accent}
                  sendLabel={p.offers[user] ? "Update offer" : "Send offer"}
                  block={(o) => {
                    const why = offerBlock(state, pid, { ...o, hit: firstYearHit(state.cfg, o.apy, o.yrs) });
                    return why === "cap" ? "Not enough cap room with your other offers out." : why === "min" ? "Below the league minimum." : null;
                  }}
                  onSend={(o) => act(userOffer, pid, o)} />
                {p.offers[user] && <div><Btn small tone="danger" onClick={() => act(pullOffer, pid)}>Pull offer</Btn></div>}
                <div style={{ fontSize: 12, color: MUTED }}>Players weigh money, years and guarantees first — then winning, the role they'd have, and home. Offers stand until you pull them; answers come when the window ends.</div>
              </div>
            )}

            {state.phase !== "done" && p.status !== "contract" && !p.to && p.from !== user && (
              <div style={{ display: "flex", alignItems: "center", gap: 10, paddingTop: 10, borderTop: `1px solid ${LINE}` }}>
                <Btn small accent={GOLD} onClick={() => act(toggleBoard, pid)}>{onBoard ? "★ On your Board" : "☆ Add to Board"}</Btn>
              </div>
            )}
          </div>
        </div>
      </div>
    </PopLayer>
  );
}
