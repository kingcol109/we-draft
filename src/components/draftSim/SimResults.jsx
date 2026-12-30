// src/components/draftSim/SimResults.jsx
//
// The end of a Draft Sim: the user's teams' report cards (engine teamHaul —
// value for the slot balanced against the needs answered, on one scale for
// every team) with Isaac's take on each
// grade, every team's grade, and the full draft round by round.
//
// No account is needed to play. From here the user can share (a branded
// image to save, post to X or text) or save their own teams' picks — never
// the CPU's — to their profile (users/{uid}/draftSims, listed on the sim's
// My Drafts tab and UserProfile.js). Saving signed out opens the sign-in / sign-up modal and
// saves as soon as they're in.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { haulRecords, simShareText, simCallToAction, mockShareText, simUrl } from "../../utils/draftSim/share";
import { shareRow } from "../MockShareCard";
import { SimReportStory, BoardStory } from "./SimShareCards";
import { loadHeadshot } from "./simHeadshots";
import { useAuth } from "../../context/AuthContext";
import { teamHaul, needName, groupedNeeds, pickName } from "../../utils/draftSim/engine";
import { gradeTake } from "../../utils/draftSim/analysts";
import { teamNamer, isRedraft } from "../../utils/draftSim/data";
import { PROFILE_PATH } from "../../utils/draftSim/simProfile";
import { NFL_TEAM_ABBRS } from "../../utils/coachHistory";
import { textOn } from "../../utils/teamColors";
import { renderShareImage } from "../../utils/exportImages";
import ShareSheet, { ShareIcon, ShareImagePreview, ShareToggle, shareActions } from "../ShareSheet";
import { Avatar, Verified } from "./SimFeed";
import { saveSim, postSim, setPostVisibility, RECENT_PATH } from "../../utils/draftSim/publicSims";
import { VisibilityPicker } from "./SavedSims";
import { SimProfileTile } from "./SimProfile";
import { DockSpot } from "../../ads/SimAdDock";
import { useAdsState } from "../../ads/adRuntime";
import { SignUpPanel, TileBadges } from "./SimBadges";
import MockExport from "./MockExport";
import { PlayerName } from "./FitName";
import { ProspectCardProvider, PlayerLink } from "./ProspectCard";
import { UdfaClassCard } from "./UdfaFrenzy";

// Fewer user picks than this and a finished draft isn't posted to User Drafts.
const POST_MIN_PICKS = 3;
// udfa: the UDFA Frenzy's signings (UdfaFrenzy.jsx udfaSummary) — under each report card.

const BLUE = "#0055a5";
const GOLD_HEX = "#f6a21d";
// The accent: gold, or a sister site's own (We-Draft Hoops' orange).
const GOLD = "var(--wd-sim-accent, #f6a21d)";
const BODY = "Arial, sans-serif";
const PANEL = { background: "#0e1626", border: "1px solid #1f2b42", borderRadius: 16, overflow: "hidden" };
const HEAD = { padding: "10px 14px", color: "#fff", fontWeight: 900, fontSize: 12, letterSpacing: "0.14em", borderBottom: "1px solid #1f2b42" };
const gradeColor = (l) => (l.startsWith("A") ? "#3fb950" : l.startsWith("B") ? "#58a6ff" : l.startsWith("C") ? GOLD : "#f85149");
const teamLogo = (b) => b.LogoDark || b.Logo1;
const schoolLogo = (p) => p.logoDark || p.logo;
const btn = { border: "none", borderRadius: 999, padding: "9px 16px", cursor: "pointer", fontFamily: "inherit", fontWeight: 900, fontSize: 12, letterSpacing: "0.06em", whiteSpace: "nowrap" };

// mock: a Mock Draft mode run — the export-as-mock-draft panel up top.
// onUndo (Mock Draft mode): take back the last pick, back into the draft.
// onCarry (a finished class with a next one — pages/DraftSim.jsx): draft
// the next class on top of this one (carryYear; carrying while it loads).
// onUdfa (a 7-round Draft Sim finished without the UDFA Frenzy — pages/
// DraftSim.jsx): run it now, on this draft's undrafted.
// head: false leaves the title and buttons off (DoubleResults has its own).
// counted: this run counts toward the Sim Profile (default settings — utils/draftSim/simProfile.js onDefaults).
// badges: the badges this run unlocked (useSimBadges runEarned) — under the
// profile snapshot, or signed out in the sign-up pitch in its place (a Mock
// Draft's: across the top); badgeTotal: how many there are to earn.
// A prospect's name opens his card (ProspectCard.jsx).
export default function SimResults(props) {
  return (
    <ProspectCardProvider sim={props.sim} data={props.data} isMobile={props.isMobile}>
      <ResultsBody {...props} />
    </ProspectCardProvider>
  );
}

function ResultsBody({ sim, data, ctx, speed, isMobile, onRerun, onNew, mock = false, counted = false, onUndo, badges = [], badgeTotal = 0, onCarry, carryYear, carrying = false, head = true, udfa = null, onUdfa }) {
  const { user, login, signup } = useAuth();
  const ads = useAdsState();
  const brand = (t) => data.branding[t] || {};
  const userHauls = useMemo(() => sim.userTeams.map((t) => teamHaul(sim, t)), [sim]);
  // Isaac's line per team, picked once (it draws on the desk's rng).
  const takes = useMemo(() => Object.fromEntries(userHauls.map((h) => [h.team, data.gradeTake ? data.gradeTake(h) : gradeTake(h, ctx)])), [userHauls, ctx, data]);
  const league = useMemo(() => (data.league?.teams || NFL_TEAM_ABBRS).map((t) => teamHaul(sim, t)).filter((h) => h.rows.length).sort((a, b) => b.score - a.score), [sim, data]);
  const hasMine = userHauls.some((h) => h.rows.length);
  // A re-draft or a dynasty draft isn't saved, shared or posted as a mock.
  const redraft = isRedraft(data.year) && !data.dynasty;
  const dynasty = !!data.dynasty;
  // A sister site's sim (Hoops): the report cards and the draft, nothing saved, shared or posted.
  const solo = dynasty || !!data.hoops;
  const quiet = redraft || solo;
  const showAds = !data.hoops && (ads.live || ads.preview);
  const title = dynasty ? `${data.year} DYNASTY DRAFT` : redraft ? `${data.year} RE-DRAFT` : `${data.year} ${data.league?.name || "NFL"} ${mock ? "MOCK DRAFT" : "DRAFT SIM"}`;

  // What's next, as tiles side by side (user, 2026-12-16): the UDFA Frenzy,
  // the carry-over, and (signed in, Draft Sim) their Sim Profile.
  // The profile on its own (UDFA and the carry-over done or not offered):
  // its wide layout, the row to itself (user, 2026-12-20).
  const profileWide = !isMobile && !onUdfa && !(onCarry && carryYear);
  const tiles = [
    onUdfa && <UdfaPanel key="udfa" onUdfa={onUdfa} isMobile={isMobile} />,
    onCarry && carryYear && <CarryPanel key="carry" year={carryYear} onCarry={onCarry} busy={carrying} isMobile={isMobile} />,
    !mock && !solo && user && <SimProfileTile key="profile" branding={data.branding} year={data.year} counted={counted} wide={profileWide} names={teamNamer(data.branding).teamName}>{badges.length ? <TileBadges badges={badges} max={isMobile ? 4 : profileWide ? 8 : 5} /> : null}</SimProfileTile>,
  ].filter(Boolean);
  const carry = tiles.length ? (
    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : `repeat(${tiles.length}, minmax(0, 1fr))`, gap: 12, marginBottom: 12 }}>{tiles}</div>
  ) : null;
  // Posted to User Drafts: one team of theirs, a regular run (not a re-draft
  // or dynasty draft), its own results (not a tab of DoubleResults).
  // A pick or two isn't a mock: User Drafts lists 3+ picks only (RecentSims
  // MIN_PICKS), so shorter runs aren't posted at all — no write, no wasted read.
  const postsHere = head && !mock && !quiet && userHauls.length === 1 && userHauls[0].rows.length >= POST_MIN_PICKS;
  const makePostRec = () => ({ year: data.year, rounds: roundsOf(sim), speed: speed || null, teams: haulRecords(userHauls) });

  // Mock Draft mode: no grades and no badges — the export and the draft itself.
  if (mock) {
    return (
      <div className="wd-sim-in">
        {head && <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <div style={{ marginRight: "auto" }}>
            <div style={{ color: GOLD, fontSize: 11, fontWeight: 900, letterSpacing: "0.16em" }}>FINAL · {title}</div>
            <div style={{ color: "#fff", fontSize: isMobile ? 24 : 34, fontWeight: 900, lineHeight: 1 }}>THE MOCK IS COMPLETE</div>
          </div>
          <button onClick={onRerun} style={{ ...btn, background: "#1a2438", color: "#fff" }}>START OVER</button>
          <button onClick={onNew} style={{ ...btn, background: "#1a2438", color: "#fff" }}>SETTINGS</button>
        </div>}
        {carry}
        <FullDraft sim={sim} data={data} isMobile={isMobile} cols={isMobile ? 1 : 4} action={<MockShare sim={sim} data={data} isMobile={isMobile} />} />
        {/* Post it as a mock draft, under the picks. */}
        {!redraft && <div style={{ marginTop: 12 }}><MockExport sim={sim} year={data.year} isMobile={isMobile} onUndo={onUndo} /></div>}
      </div>
    );
  }

  return (
    <div className="wd-sim-in">
      {head && <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <div style={{ marginRight: "auto", flexBasis: isMobile ? "100%" : "auto" }}>
          <div style={{ color: GOLD, fontSize: 11, fontWeight: 900, letterSpacing: "0.16em" }}>FINAL · {title}</div>
          <div style={{ color: "#fff", fontSize: isMobile ? 24 : 34, fontWeight: 900, lineHeight: 1 }}>THE DRAFT IS COMPLETE</div>
        </div>
        {/* Mobile: Save under the title, then New Sim across the bottom.
            Share sits on the report card, beside the grade (on the full
            draft when the user only watched). */}
        {isMobile ? (
          <div style={{ flexBasis: "100%", display: "grid", gridTemplateColumns: "1fr", gap: 8 }}>
            {hasMine && !quiet && <div style={{ display: "grid" }}><SaveButton sim={sim} data={data} hauls={userHauls} speed={speed} full /></div>}
            <button onClick={onNew} style={{ ...btn, padding: "12px 16px", fontSize: 13, background: GOLD, color: "#fff" }}>NEW SIM</button>
            {!solo && <Link to={RECENT_PATH} style={{ ...btn, textAlign: "center", textDecoration: "none", background: "#1a2438", color: "#fff" }}>SEE USER DRAFTS →</Link>}
            <PostNotice sim={sim} makeRec={makePostRec} enabled={postsHere} />
          </div>
        ) : (
          <>
            {hasMine && !quiet && <SaveButton sim={sim} data={data} hauls={userHauls} speed={speed} />}
            <button onClick={onNew} style={{ ...btn, background: "#1a2438", color: "#fff" }}>NEW SIM</button>
            {!solo && <Link to={RECENT_PATH} style={{ ...btn, textDecoration: "none", background: "#1a2438", color: "#fff" }}>USER DRAFTS</Link>}
            <PostNotice sim={sim} makeRec={makePostRec} enabled={postsHere} full />
          </>
        )}
      </div>}
      {carry}

      {/* Signed in, the right column is only the ad now — no ads, no column. */}
      <div style={{ display: "grid", gridTemplateColumns: isMobile || ((user || redraft || data.hoops) && !dynasty && !showAds) ? "1fr" : "minmax(0, 1fr) 400px", gap: 12, alignItems: "start", marginBottom: 12 }}>
        <div style={{ display: "grid", gap: 12, minWidth: 0 }}>
          {userHauls.map((h, i) => <ReportCard key={h.team} h={h} b={brand(h.team)} take={takes[h.team]} isMobile={isMobile}
            action={i === 0 && !solo && <SimShare sim={sim} data={data} hauls={userHauls} isMobile={isMobile} />} />)}
          {udfa && userHauls.map((h) => udfa[h.team] && <UdfaClassCard key={`udfa-${h.team}`} team={h.team} summary={udfa[h.team]} sim={sim} data={data} isMobile={isMobile} />)}
          {userHauls.length === 0 && <FullDraft sim={sim} data={data} isMobile={isMobile} cols={isMobile ? 1 : 3}
            action={solo ? null : <SimShare sim={sim} data={data} hauls={userHauls} isMobile={isMobile} size="big" />} />}
        </div>
        {/* The user's Sim Profile beside their report card; every team's grade at the bottom. */}
        {dynasty ? (
          <FullDraft sim={sim} data={data} isMobile={isMobile} cols={1} />
        ) : user || redraft || data.hoops ? (showAds &&
          <div style={{ display: "grid", gap: 12, minWidth: 0 }}>
            {/* An ad where the Sim Profile was — it's a tile up top now (user, 2026-12-16). */}
            {/* The page's one sim-results container (ads/SimAdDock.jsx) is laid over this. */}
            <DockSpot name="sim-results" size={isMobile ? "rect" : "sidebar"} />
          </div>
        ) : (
          <div style={{ display: "grid", gap: 12, minWidth: 0, alignContent: "start" }}>
            <SignUpPanel badges={badges} total={badgeTotal} login={login} signup={signup} />
          </div>
        )}
      </div>

      {userHauls.length > 0 && <FullDraft sim={sim} data={data} isMobile={isMobile} cols={isMobile ? 1 : 4} />}
      <div style={{ marginTop: 12 }}><LeagueGrades league={league} sim={sim} brand={brand} cols={isMobile ? 2 : 4} /></div>
    </div>
  );
}

// Needs by name (groupedNeeds — a guard and a center are one Interior
// O-Line, "(1 of 2)" while only one's filled).
const needLabel = (n) => `${needName(n.key)}${n.count && n.count.filled < n.count.of ? ` (${n.count.filled} of ${n.count.of})` : ""}`;
const names = (list) => list.map(needLabel).join(", ");

// action: the Share button, beside the grade (the first card only).
function ReportCard({ h, b, take, isMobile, action }) {
  const c1 = b.Color1 || BLUE;
  const c2 = b.Color2 || GOLD_HEX;
  return (
    <div style={PANEL}>
      <div style={{ display: "flex", alignItems: "center", gap: 14, padding: isMobile ? 12 : "14px 18px", background: `linear-gradient(115deg, ${c1}, ${c1} 60%, ${c2} 160%)`, color: textOn(c1, c2) }}>
        {teamLogo(b) && <img src={teamLogo(b)} alt="" style={{ width: isMobile ? 48 : 64, height: isMobile ? 48 : 64, objectFit: "contain" }} />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.16em", opacity: 0.85 }}>DRAFT REPORT CARD</div>
          <div style={{ fontSize: isMobile ? 20 : 28, fontWeight: 900, textTransform: "uppercase", lineHeight: 1.05 }}>{b.City} {b.Team || h.team}</div>
        </div>
        {action}
        <div style={{ textAlign: "center", background: "rgba(0,0,0,0.3)", borderRadius: 12, padding: isMobile ? "6px 12px" : "8px 18px" }}>
          <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.14em", color: "#fff", opacity: 0.8 }}>GRADE</div>
          <div style={{ fontSize: isMobile ? 30 : 40, fontWeight: 900, lineHeight: 1, color: "#fff" }}>{h.letter}</div>
        </div>
      </div>
      {take && (
        <div style={{ display: "flex", gap: 10, padding: "12px 16px", borderBottom: "1px solid #1f2b42", background: "rgba(var(--wd-sim-accent-rgb, 246, 162, 29), 0.06)" }}>
          <Avatar analyst={take.analyst} size={34} />
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap", color: "#fff", fontWeight: 900, fontSize: 12 }}>{take.analyst.name}{take.analyst.verified && <Verified />} <span style={{ color: "#6f7f99", fontWeight: 700, fontFamily: BODY }}>{take.analyst.handle}</span></div>
            <div style={{ color: "#dbe4f0", fontSize: 14, fontFamily: BODY, lineHeight: 1.4, marginTop: 2 }}>{take.text}</div>
          </div>
        </div>
      )}
      {/* The grade balances value and needs: the pressing needs the team
          came in with (as many as it had picks) — met early, answered only
          late (round 3 on), or left open. */}
      {h.needs?.items?.length > 0 && (
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", padding: "10px 16px", borderBottom: "1px solid #1f2b42", fontSize: 12, fontFamily: BODY }}>
          <span style={{ color: "#4ade80", fontWeight: 800 }}>Needs met: {groupedNeeds(h.needs).met.length ? names(groupedNeeds(h.needs).met) : "none"}</span>
          {groupedNeeds(h.needs).late.length > 0 && <span style={{ color: GOLD, fontWeight: 800 }}>Answered late: {groupedNeeds(h.needs).late.map((n) => `${needLabel(n)} (R${n.round})`).join(", ")}</span>}
          {groupedNeeds(h.needs).open.length > 0 && <span style={{ color: "#ff8a9a", fontWeight: 800 }}>Still open: {names(groupedNeeds(h.needs).open)}</span>}
        </div>
      )}
      {h.rows.length === 0 && <div style={{ padding: 16, color: "#8b9bb4", fontFamily: BODY, fontSize: 13 }}>No picks in this sim — they traded out.</div>}
      {/* Two columns read down, like the rest of the sim: the first half of the picks on the left. */}
      <div style={isMobile || h.rows.length < 3 ? { display: "grid" } : { display: "grid", gridTemplateColumns: "1fr 1fr", gridTemplateRows: `repeat(${Math.ceil(h.rows.length / 2)}, auto)`, gridAutoFlow: "column" }}>
        {h.rows.map(({ pick, prospect, letter, need }) => (
          <div key={pick.overall} style={{ display: "flex", alignItems: "center", gap: 9, padding: "8px 14px", borderBottom: "1px solid #18233a", minWidth: 0 }}>
            <span style={{ color: "#6f7f99", fontWeight: 900, fontSize: 11, width: 52, flexShrink: 0, lineHeight: 1.2 }}>R{pick.round}<br />No. {pick.overall}</span>
            {schoolLogo(prospect) ? <img src={schoolLogo(prospect)} alt="" style={{ width: 24, height: 24, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 24, flexShrink: 0 }} />}
            <span style={{ flex: 1, minWidth: 0 }}>
              <PlayerLink p={prospect} newTab={false} style={{ display: "block", textDecoration: "none" }}><PlayerName p={prospect} style={{ color: "#fff", fontWeight: 900, fontSize: 13 }} /></PlayerLink>
              <span style={{ display: "block", color: "#8b9bb4", fontSize: 11, fontFamily: BODY, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {prospect.Position} · {prospect.School} · Board #{prospect.rank}{pick.via ? ` · via ${pick.via}` : ""}
              </span>
              {need && (
                <span style={{ display: "block", color: need.label === "Crowded Room" ? "#ff8a9a" : "#4ade80", fontSize: 11, fontWeight: 800, fontFamily: BODY }}>
                  {need.label === "Crowded Room" ? "Crowded room" : "Need met"}: {needName(need.key)} ({need.label})
                </span>
              )}
            </span>
            <span style={{ fontWeight: 900, fontSize: 17, color: gradeColor(letter), width: 30, textAlign: "center", flexShrink: 0 }}>{letter}</span>
          </div>
        ))}
      </div>
      {/* Every trade the team made, under its picks: what it got and what it gave up. */}
      {h.trades?.length > 0 && (
        <div style={{ padding: "10px 16px", display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ color: "#8b9bb4", fontSize: 10, fontWeight: 900, letterSpacing: "0.16em" }}>TRADES</div>
          {h.trades.map((t, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12, fontFamily: BODY }}>
              <span style={{ color: "#fff", fontWeight: 900, fontFamily: "inherit" }}>With {t.partner}</span>
              <span style={{ color: "#4ade80", fontWeight: 800 }}>Got {t.got.map(pickName).join(", ")}</span>
              <span style={{ color: "#ff8a9a", fontWeight: 800 }}>Gave {t.gave.map(pickName).join(", ")}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Every team's grade, read down the columns (two: 1–16, then 17–32).
function LeagueGrades({ league, sim, brand, cols = 2 }) {
  const rows = Math.ceil(league.length / cols) || 1;
  return (
    <div style={PANEL}>
      <div style={HEAD}>EVERY TEAM&apos;S GRADE</div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, auto)`, gridAutoFlow: "column" }}>
        {league.map((h, i) => (
          <div key={h.team} style={{ display: "flex", alignItems: "center", gap: 7, padding: "6px 10px", borderBottom: "1px solid #18233a", minWidth: 0, background: sim.userTeams.includes(h.team) ? "rgba(var(--wd-sim-accent-rgb, 246, 162, 29), 0.1)" : "transparent" }}>
            <span style={{ color: "#6f7f99", fontWeight: 900, fontSize: 11, width: 16, textAlign: "right", flexShrink: 0 }}>{i + 1}</span>
            {teamLogo(brand(h.team)) && <img src={teamLogo(brand(h.team))} alt="" style={{ width: 20, height: 20, objectFit: "contain", flexShrink: 0 }} />}
            <span style={{ flex: 1, minWidth: 0, color: "#dbe4f0", fontWeight: 800, fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{brand(h.team).Team || h.team}</span>
            <span style={{ fontWeight: 900, fontSize: 13, color: gradeColor(h.letter), flexShrink: 0 }}>{h.letter}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// The whole draft, one round at a time, down the columns like the live
// sim's Draft tab. action: the Share button, at the right of the header.
function FullDraft({ sim, data, isMobile, cols, action }) {
  const rounds = [...new Set(sim.picks.map((p) => p.round))];
  const [round, setRound] = useState(rounds[0]);
  const picks = sim.picks.filter((p) => p.round === round && p.selection);
  return (
    <div style={PANEL}>
      <div style={{ ...HEAD, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span style={{ marginRight: 6 }}>FULL DRAFT</span>
        {rounds.length > 1 && rounds.map((r) => (
          <button key={r} onClick={() => setRound(r)} aria-pressed={round === r} style={{ border: "none", borderRadius: 999, padding: "4px 10px", cursor: "pointer", fontFamily: "inherit", fontSize: 11, fontWeight: 900, background: round === r ? GOLD : "#1a2438", color: round === r ? "#fff" : "#9fb0c8" }}>R{r}</button>
        ))}
        {action && <span style={{ marginLeft: "auto" }}>{action}</span>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${Math.ceil(picks.length / cols) || 1}, auto)`, gridAutoFlow: "column", gap: 6, padding: 10 }}>
        {picks.map((p) => {
          const pl = sim.byId[p.selection];
          const b = data.branding[p.owner] || {};
          const mine = sim.userTeams.includes(p.owner);
          return (
            <div key={p.overall} style={{ display: "flex", alignItems: "center", gap: 7, padding: "6px 8px", borderRadius: 10, minWidth: 0, background: "#121c2f", border: `1px solid ${mine ? GOLD : "#1a2640"}` }}>
              <span style={{ color: "#6f7f99", fontWeight: 900, fontSize: 11, width: 22, textAlign: "right", flexShrink: 0 }}>{p.overall}</span>
              {teamLogo(b) && <img src={teamLogo(b)} alt="" style={{ width: 22, height: 22, objectFit: "contain", flexShrink: 0 }} />}
              <span style={{ minWidth: 0, flex: 1 }}>
                <PlayerLink p={pl} newTab={false} style={{ display: "block", textDecoration: "none" }}><PlayerName p={pl} style={{ color: "#fff", fontSize: 12, fontWeight: 900 }} /></PlayerLink>
                <span style={{ display: "block", color: "#8b9bb4", fontSize: 10, fontWeight: 800, textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{pl.Position} {pl.School}{p.via ? ` · VIA ${p.via}` : ""}</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── User Drafts: a finished one-team run is posted there (utils/draftSim/
// publicSims.js), anonymously, signed in or not (user, 2026-12-12) — after
// POST_GRACE_MS on the results (with "Don't post" meanwhile), or right away
// if they leave first. Signed in, they pick how it shows: Public (their
// username), Anonymous or Hidden. One post per run, kept by the run's sim
// (the results remount when a tab comes back). ──
const POST_GRACE_MS = 10000;
const postStates = new WeakMap(); // sim → { status, id, owned, visibility, at, saved }
const postListeners = new WeakMap(); // sim → Set(fn)
const leaveTimers = new WeakMap(); // sim → the post-on-leave timer
function setPostState(sim, patch) {
  const next = { ...(postStates.get(sim) || {}), ...patch };
  postStates.set(sim, next);
  (postListeners.get(sim) || new Set()).forEach((fn) => fn(next));
  return next;
}
function usePostState(sim) {
  const [state, setState] = useState(() => postStates.get(sim) || null);
  useEffect(() => {
    if (!sim) return undefined;
    const set = postListeners.get(sim) || new Set();
    postListeners.set(sim, set);
    set.add(setState);
    setState(postStates.get(sim) || null);
    return () => set.delete(setState);
  }, [sim]);
  return state;
}
// The post for a sim, if it went up (DoubleResults saves under its first year's).
export const postOfSim = (sim) => postStates.get(sim) || null;

// makeRec: the run's record ({ year, rounds, speed, teams }); enabled: a
// one-team run of the user's that posts.
export function PostNotice({ sim, makeRec, enabled, full }) {
  const { user, profile } = useAuth();
  const state = usePostState(sim);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const recRef = useRef(makeRec);
  recRef.current = makeRec;
  const uidRef = useRef(user?.uid || null);
  uidRef.current = user?.uid || null;

  const post = async () => {
    const cur = postStates.get(sim);
    if (!cur || cur.status !== "pending") return;
    setPostState(sim, { status: "posting" });
    try {
      const { id, owned } = await postSim(recRef.current(), uidRef.current);
      setPostState(sim, { status: "posted", id, owned, visibility: "anonymous" });
    } catch (e) {
      console.error("Draft sim post error:", e);
      setPostState(sim, { status: "error" });
    }
  };
  useEffect(() => {
    if (!enabled || !sim) return undefined;
    clearTimeout(leaveTimers.get(sim));
    const cur = postStates.get(sim) || setPostState(sim, { status: "pending", at: Date.now() + POST_GRACE_MS });
    if (cur.status !== "pending") return undefined;
    const t = setTimeout(post, Math.max(0, cur.at - Date.now()));
    const tick = setInterval(() => setNow(Date.now()), 1000);
    // Leaving before the wait's up (New Sim, another page): post it now —
    // a beat later, so a remount (a tab coming back; React's dev double
    // mount) carries on with the wait instead.
    return () => { clearTimeout(t); clearInterval(tick); leaveTimers.set(sim, setTimeout(post, 100)); };
  }, [enabled, sim]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!enabled || !state) return null;
  const line = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", color: "#9fb0c8", fontSize: 12, fontFamily: BODY, ...(full ? { flexBasis: "100%" } : {}) };
  const link = <Link to={RECENT_PATH} style={{ color: GOLD, fontWeight: 900, textDecoration: "none" }}>User Drafts</Link>;
  if (state.status === "pending" || state.status === "posting") {
    const left = Math.max(0, Math.ceil((state.at - now) / 1000));
    return (
      <div style={line}>
        <span>Posting to {link} anonymously{state.status === "pending" ? ` in ${left}s` : "…"}</span>
        {state.status === "pending" && <button onClick={() => setPostState(sim, { status: "skipped" })} style={{ ...btn, padding: "4px 10px", fontSize: 10, background: "transparent", color: "#c9d4e5", border: "1px solid #2a3a58" }}>DON&apos;T POST</button>}
      </div>
    );
  }
  if (state.status === "skipped") return <div style={line}><span>Not posted to {link}.</span></div>;
  if (state.status === "error") return <div style={line}><span>Couldn&apos;t post to {link}.</span></div>;
  // Posted: signed in when it went up → theirs to change.
  if (!state.owned || !user) return <div style={line}><span>✓ Posted anonymously to {link}.</span></div>;
  const setVisibility = async (v) => {
    if (busy || v === state.visibility) return;
    setBusy(true);
    try {
      await setPostVisibility(user.uid, profile?.username, { id: state.id, ...recRef.current() }, v, { saved: !!state.saved });
      setPostState(sim, { visibility: v });
    } catch (e) {
      console.error("Draft sim visibility error:", e);
      alert("Couldn't change that — try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div style={line}>
      <span>On {link}:</span>
      <VisibilityPicker value={state.visibility} onChange={setVisibility} busy={busy} hasName={!!profile?.username} />
    </div>
  );
}

// ── Save to profile: the user's teams' picks only, at the post's id when
// it's theirs (so the two stay one draft — My Drafts changes the post). ──
// full: fill its cell (the mobile button grid), any note under the button.
// makeRec: what to save, when it's not this one sim (DoubleResults: both years).
// postSim: the run whose post this save goes with (DoubleResults: its first year).
export function SaveButton({ sim, data, hauls, speed, full, makeRec, postSim: postRun }) {
  const { user, login } = useAuth();
  const [state, setState] = useState("idle"); // idle | waiting (for sign-in) | saving | saved | error
  const save = async (uid) => {
    setState("saving");
    try {
      const rec = makeRec ? makeRec() : { year: data.year, rounds: roundsOf(sim), speed: speed || null, teams: haulRecords(hauls) };
      const post = postOfSim(postRun || sim);
      const mine = post && post.status === "posted" && post.owned;
      await saveSim(uid, rec, mine ? { postId: post.id, visibility: post.visibility } : { visibility: post?.status === "posted" ? "anonymous" : "hidden" });
      if (mine) setPostState(postRun || sim, { saved: true });
      setState("saved");
    } catch (e) {
      console.error("Draft sim save error:", e);
      setState("error");
    }
  };
  // Signed in from the modal → save right away.
  useEffect(() => {
    if (state === "waiting" && user) save(user.uid);
  }, [state, user]); // eslint-disable-line react-hooks/exhaustive-deps
  const onClick = () => {
    if (state === "saving" || state === "saved") return;
    if (user) save(user.uid);
    else { setState("waiting"); login(); }
  };
  if (state === "saved") {
    return <Link to={`${PROFILE_PATH}?view=drafts`} style={{ ...btn, background: "#163a24", color: "#7ee2a0", textDecoration: "none", ...(full ? { textAlign: "center", whiteSpace: "normal" } : {}) }}>{full ? "SAVED ✓ MY DRAFTS" : "SAVED ✓ VIEW MY DRAFTS"}</Link>;
  }
  return (
    <span style={{ display: full ? "flex" : "inline-flex", flexDirection: full ? "column-reverse" : "row", alignItems: full ? "stretch" : "center", gap: full ? 6 : 8 }}>
      {state === "waiting" && <span style={{ color: "#9fb0c8", fontSize: 11, fontFamily: BODY, maxWidth: full ? "none" : 200 }}>Sign in or create a free account — it saves as soon as you&apos;re in.</span>}
      <button onClick={onClick} disabled={state === "saving"} style={{ ...btn, background: "#1a2438", color: "#fff", border: `1px solid ${GOLD}`, ...(full ? { whiteSpace: "normal" } : {}) }}>
        {state === "saving" ? "SAVING…" : state === "error" ? "SAVE FAILED — RETRY" : "SAVE TO PROFILE"}
      </button>
    </span>
  );
}

// ── Share: one SHARE button opens the branded image with Save, 𝕏 and
// Message. 𝕏 can't take an image by link, so on a phone it goes through the
// share sheet with the image attached (pick X there); on a computer it opens
// the post with the picks as text (xText, if given, else text). The image
// carries the team and school logos, inlined as data URLs before the
// capture (utils/exportImages.js) — an external logo can taint the canvas
// and blank the export. ──
// size: "big" (Mock Draft mode, beside FULL DRAFT) or "card" (on the
// report card, beside the grade). toggles: optional switches under the
// image ([{ label, on, set }]) that change the card — each combination is
// built once and kept. ready: false while the card is still getting what it
// shows (the headshots) — the capture waits for it.
function ShareFlow({ card, text, xText = text, fileName, title, isMobile, size, showText = true, toggles = [], ready = true }) {
  const cardRef = useRef(null);
  const building = useRef("");
  const [images, setImages] = useState({}); // version → { url }
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const version = toggles.length ? toggles.map((t) => (t.on ? 1 : 0)).join("") : "one";
  const image = images[version] || null;

  const build = async () => {
    if (!ready || images[version] || building.current === version || !cardRef.current) return;
    building.current = version;
    setFailed(false);
    try {
      const url = await renderShareImage(cardRef.current, {
        pixelRatio: 1.5, backgroundColor: "#06162c", // 720 × 900 → 1080 × 1350, an Instagram post
      });
      setImages((m) => ({ ...m, [version]: { url } }));
    } catch (e) {
      setFailed(true);
    } finally {
      if (building.current === version) building.current = "";
    }
  };
  const openShare = () => { setOpen(true); build(); };
  // The toggle flipped with the dialog open: build that version (the card
  // has re-rendered by now).
  useEffect(() => { if (open) build(); }, [version, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggleRow = toggles.map((t) => <ShareToggle key={t.label} label={t.label} on={t.on} onChange={t.set} />);

  // 𝕏 Post opens X itself with the post written, phone or not — no share
  // sheet in between (Save Image is there to attach the picture).
  const intent = `https://twitter.com/intent/tweet?text=${encodeURIComponent(xText)}`;
  const saveImage = () => {
    if (!image) return;
    const a = document.createElement("a");
    a.download = fileName;
    a.href = image.url;
    a.click();
  };

  const trigger = size === "big"
    ? { ...btn, background: GOLD, color: "#fff", padding: isMobile ? "10px 22px" : "12px 30px", fontSize: isMobile ? 14 : 16, letterSpacing: "0.08em", boxShadow: "0 4px 14px rgba(var(--wd-sim-accent-rgb, 246, 162, 29), 0.35)" }
    : { ...btn, background: "rgba(0,0,0,0.3)", color: "#fff", border: "2px solid rgba(255,255,255,0.55)", padding: isMobile ? "8px 12px" : "12px 22px", fontSize: isMobile ? 12 : 15 };
  return (
    <>
      <button onClick={openShare} style={trigger}><span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}><ShareIcon name="share" size={isMobile ? 15 : 17} />SHARE</span></button>

      {/* The share image, drawn off screen — at the page root, so it
          inherits nothing from wherever the button sits. */}
      {createPortal(<div style={{ position: "absolute", left: -9999, top: 0 }} aria-hidden="true">{card(cardRef)}</div>, document.body)}

      {/* The site's share dialog (ShareSheet.jsx) — a sheet from the bottom
          on a phone, with the message as it'll be sent. */}
      <ShareSheet dark open={open} onClose={() => setOpen(false)} title={title}
        preview={<ShareImagePreview src={image?.url} alt="Your draft, ready to share" failed={failed} />}
        below={<>{toggleRow}{isMobile && showText && <div className="wdss-text">{text}</div>}</>}
        primary={[{ label: "Save image", icon: "download", onClick: saveImage, disabled: !image }]}
        actions={[shareActions.x(intent), shareActions.text(text), shareActions.copy(text)]} />
    </>
  );
}
// X caps a post at 280 characters: the title, as many lines as fit, then
// the call to action.
const X_LIMIT = 280;
function fitPost(title, lines, cta) {
  const out = [title];
  for (const line of lines) {
    if ([...out, line, "", cta].join("\n").length > X_LIMIT) break;
    out.push(line);
  }
  return [...out, "", cta].join("\n");
}

// Mock Draft mode: round one as a board (every pick, team colors and
// logos); the text is every pick (utils/draftSim/share.js mockShareText).
function MockShare({ sim, data, isMobile }) {
  const name = (t) => { const b = data.branding[t] || {}; return b.Team ? `${b.City || ""} ${b.Team}`.trim() : t; };
  const roundOne = sim.picks.filter((p) => p.round === 1 && p.selection);
  const multi = sim.picks.some((p) => p.round > 1);
  const rows = roundOne.map((p) => ({ ...shareRow(data.branding, { pickNumber: p.overall, team: p.owner, player: sim.byId[p.selection], via: p.via }), logo: teamLogo(data.branding[p.owner] || {}) }));
  const eyebrow = `${data.year} MOCK DRAFT${multi ? " · RD 1" : ""}`;
  // The whole mock is too long for one X post: round one from the top, by
  // team abbreviation, as far as it fits.
  const xText = fitPost(`My ${data.year} NFL Mock Draft`,
    roundOne.map((p) => { const pl = sim.byId[p.selection]; return `${p.overall}. ${p.owner} ${pl.First} ${pl.Last}`; }),
    simCallToAction(data.year));
  return (
    <ShareFlow size="big" isMobile={isMobile} title="Share your mock" showText={false}
      fileName={`WeDraft_MockDraft_${data.year}.png`}
      text={mockShareText({ year: data.year, sim, teamName: name })} xText={xText}
      card={(ref) => <BoardStory ref={ref} eyebrow={eyebrow} title={`My ${data.year} Mock Draft`} site={simUrl(data.year).toUpperCase()} rows={rows} />} />
  );
}

// The Draft Sim: the user's teams' report cards, or round one when they
// only watched.
function SimShare({ sim, data, hauls, isMobile, size = "card" }) {
  // Grades are off the image and the message unless they turn them on.
  const [grades, setGrades] = useState(false);
  // Headshots in place of the school logos (simHeadshots.js), loaded the
  // first time they're turned on.
  const [photos, setPhotos] = useState(false);
  const [headshots, setHeadshots] = useState(null);
  const name = (t) => { const b = data.branding[t] || {}; return b.Team ? `${b.City || ""} ${b.Team}`.trim() : t; };
  const mine = hauls.filter((h) => h.rows.length);
  const pickIds = mine.flatMap((h) => h.rows.map((r) => r.prospect?.id).filter(Boolean)).join(",");
  useEffect(() => {
    if (!photos || headshots) return undefined;
    let live = true;
    const ids = pickIds.split(",").filter(Boolean);
    Promise.all(ids.map(loadHeadshot)).then((urls) => { if (live) setHeadshots(Object.fromEntries(ids.map((id, i) => [id, urls[i]]))); });
    return () => { live = false; };
  }, [photos, headshots, pickIds]);
  // No teams of their own: share the first round.
  const roundOne = sim.picks.filter((p) => p.round === 1 && p.selection);

  // Each pick, the grade, then the link (utils/draftSim/share.js); a
  // watch-only sim shares the top of round one.
  const text = mine.length
    ? simShareText({ year: data.year, teams: haulRecords(mine), teamName: name, grades })
    : [
      `My ${data.year} NFL Draft Sim`,
      ...roundOne.slice(0, 10).map((p) => { const pl = sim.byId[p.selection]; return `${p.overall}. ${name(p.owner)} — ${pl.First} ${pl.Last}`; }),
      "",
      simCallToAction(data.year),
    ].join("\n");

  const site = simUrl(data.year).toUpperCase();
  const teams = mine.map((h) => ({ haul: h, brand: data.branding[h.team] || {}, name: name(h.team) }));
  const rows = roundOne.map((p) => ({ ...shareRow(data.branding, { pickNumber: p.overall, team: p.owner, player: sim.byId[p.selection], via: p.via }), logo: teamLogo(data.branding[p.owner] || {}) }));
  return (
    <ShareFlow size={size} isMobile={isMobile} title="Share your draft" text={text} fileName={`WeDraft_DraftSim_${data.year}.png`}
      toggles={mine.length ? [{ label: "Include grades", on: grades, set: setGrades }, { label: "Headshots", on: photos, set: setPhotos }] : []}
      ready={!photos || !!headshots}
      card={(ref) => mine.length
        ? <SimReportStory ref={ref} year={data.year} site={site} teams={teams} grades={grades} headshots={photos ? headshots : null} />
        : <BoardStory ref={ref} eyebrow={`${data.year} NFL DRAFT SIM`} title={`My ${data.year} Draft Sim`} site={site} rows={rows} />} />
  );
}


const roundsOf = (sim) => Math.max(1, ...sim.picks.map((p) => p.round));

// The finished-draft tiles (user, 2026-12-16): graphics, not paragraphs —
// a big figure, a short title, one line, the button.
function ActionTile({ hue, kicker, figure, figureNote, title, line, button, onClick, disabled = false }) {
  return (
    <div style={{ position: "relative", overflow: "hidden", borderRadius: 16, border: `1px solid ${hue}`, padding: "16px 18px", display: "flex", flexDirection: "column", gap: 10,
      background: `radial-gradient(360px 200px at 100% 0%, ${hue}33, transparent 70%), #0e1626` }}>
      <div style={{ color: hue, fontSize: 11, fontWeight: 900, letterSpacing: "0.16em" }}>{kicker}</div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 10 }}>
        <div style={{ fontSize: 64, fontWeight: 900, lineHeight: 0.85, color: hue }}>{figure}</div>
        {figureNote && <div style={{ color: "#9fb0c8", fontSize: 10, fontWeight: 900, letterSpacing: "0.14em", paddingBottom: 4 }}>{figureNote}</div>}
      </div>
      <div style={{ color: "#fff", fontSize: 22, fontWeight: 900, lineHeight: 1.05 }}>{title}</div>
      <div style={{ color: "#9fb0c8", fontSize: 13, fontFamily: BODY, lineHeight: 1.4 }}>{line}</div>
      <button onClick={onClick} disabled={disabled} style={{ ...btn, marginTop: "auto", alignSelf: "flex-start", padding: "11px 18px", fontSize: 13, background: hue, color: "#fff", opacity: disabled ? 0.7 : 1 }}>{button}</button>
    </div>
  );
}

// A 7-round Draft Sim finished without the UDFA Frenzy: run it now.
const UDFA_HUE = "#3fb950";
function UdfaPanel({ onUdfa }) {
  return (
    <ActionTile hue={UDFA_HUE} kicker="THE SIGNING ISN'T OVER" figure="$1M" figureNote="PER TEAM"
      title="UDFA FRENZY" line="3:00 of live bidding on everyone left on the board." button="START THE FRENZY →" onClick={onUdfa} />
  );
}

// Under a finished class's results: draft the next class on top of it.
function CarryPanel({ year, onCarry, busy }) {
  return (
    <ActionTile hue={GOLD_HEX} kicker="KEEP IT GOING" figure={year} title="CARRY IT OVER"
      line="Same teams and settings. Every team keeps its picks; needs move a year on."
      button={busy ? `LOADING ${year}…` : `DRAFT ${year} →`} onClick={onCarry} disabled={busy} />
  );
}

// A carried-over pair's results (pages/DraftSim.jsx): one header for both —
// one Save, which keeps both years as one draft (users/{uid}/draftSims:
// this year's as always, the next year's under `next`) — and a tab a year,
// each that year's own results (SimResults, no header of its own).
// legs: [first, second], each { sim, data, ctx, speed, mock, counted,
// badges, badgeTotal }. onUndo: the second year's (Mock Draft mode).
export function DoubleResults({ legs, isMobile, onRerun, onNew, onUndo }) {
  const [at, setAt] = useState(1);
  const hauls = useMemo(() => legs.map((l) => l.sim.userTeams.map((t) => teamHaul(l.sim, t))), [legs]);
  const mock = !!legs[1].mock;
  const hasMine = hauls.some((h) => h.some((x) => x.rows.length));
  const years = legs.map((l) => l.data.year);
  const makeRec = () => ({
    year: years[0], rounds: roundsOf(legs[0].sim), speed: legs[1].speed || legs[0].speed || null, teams: haulRecords(hauls[0]),
    next: { year: years[1], rounds: roundsOf(legs[1].sim), teams: haulRecords(hauls[1]) },
  });
  const grade = (i) => (hauls[i].length === 1 && hauls[i][0].rows.length ? hauls[i][0].letter : "");
  const leg = legs[at];
  const tab = (on) => ({
    border: `2px solid ${on ? GOLD : "#24324d"}`, background: on ? "rgba(var(--wd-sim-accent-rgb, 246, 162, 29), 0.14)" : "#0e1626", color: "#fff", borderRadius: 999,
    padding: "8px 16px", cursor: "pointer", fontFamily: "inherit", fontWeight: 900, fontSize: 12, letterSpacing: "0.08em",
  });
  return (
    <div className="wd-sim-in">
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <div style={{ marginRight: "auto", flexBasis: isMobile ? "100%" : "auto" }}>
          <div style={{ color: GOLD, fontSize: 11, fontWeight: 900, letterSpacing: "0.16em" }}>FINAL · {years[0]} + {years[1]} NFL {mock ? "MOCK DRAFTS" : "DRAFT SIM"}</div>
          <div style={{ color: "#fff", fontSize: isMobile ? 24 : 34, fontWeight: 900, lineHeight: 1 }}>BOTH DRAFTS ARE COMPLETE</div>
        </div>
        {mock ? (
          <>
            <button onClick={onRerun} style={{ ...btn, background: "#1a2438", color: "#fff" }}>START OVER</button>
            <button onClick={onNew} style={{ ...btn, background: "#1a2438", color: "#fff" }}>SETTINGS</button>
          </>
        ) : (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", flexBasis: isMobile ? "100%" : "auto" }}>
            {hasMine && <SaveButton sim={legs[0].sim} data={legs[0].data} hauls={hauls[0]} speed={legs[0].speed} makeRec={makeRec} postSim={legs[0].sim} />}
            <button onClick={onNew} style={{ ...btn, background: GOLD, color: "#fff" }}>NEW SIM</button>
            <Link to={RECENT_PATH} style={{ ...btn, textDecoration: "none", background: "#1a2438", color: "#fff" }}>USER DRAFTS</Link>
          </div>
        )}
      </div>
      <div role="tablist" style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        {legs.map((l, i) => (
          <button key={years[i]} role="tab" aria-selected={at === i} onClick={() => setAt(i)} style={tab(at === i)}>
            {years[i]} DRAFT{grade(i) && !mock ? <span style={{ marginLeft: 8, color: gradeColor(grade(i)) }}>{grade(i)}</span> : null}
          </button>
        ))}
      </div>
      <SimResults key={at} sim={leg.sim} data={leg.data} ctx={leg.ctx} speed={leg.speed} isMobile={isMobile} onRerun={onRerun} onNew={onNew}
        mock={mock} counted={leg.counted} badges={leg.badges || []} badgeTotal={leg.badgeTotal || 0} onUndo={at === 1 ? onUndo : undefined} head={false} />
    </div>
  );
}

// Between the two drafts of a "2027 + 2028" run (pages/DraftSim.jsx,
// config.double), broadcast-style: a banner in the user's team colors (its
// grade, how many picks, the best value, needs answered) beside what's up
// next (their first pick in the next draft, and the button to begin); then
// the class they just drafted — each pick with his school and grade
// (watching: round 1's top ten) — the needs a year on, as chips (answered,
// now a need, shifted), and the next draft's first round as it stands (the
// tiered order, the picks traded in the first draft carried), with the
// next-year picks that changed hands. prepare(): readies the next run (→ its
// config — carry.data / changes / moved), once, on arrival.
const NEED_GROUPS = [
  { key: "answered", label: "ANSWERED", color: "#4ade80", test: (c) => c.to.includes("Set") },
  { key: "need", label: "NOW A NEED", color: "#ff8a9a", test: (c) => c.to.includes("Upgrade Needed") },
  { key: "shifted", label: "SHIFTED", color: GOLD_HEX, test: () => true },
];
const stripes = "repeating-linear-gradient(115deg, rgba(255,255,255,0.035) 0 2px, transparent 2px 22px)";

export function CarryInterlude({ leg, nextYear, prepare, onBegin, isMobile }) {
  const [next, setNext] = useState(null);
  const [failed, setFailed] = useState(false);
  const started = useRef(false);
  const load = () => {
    setFailed(false);
    prepare().then(setNext).catch((e) => { console.error("Draft sim carry over error:", e); setFailed(true); });
  };
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const { sim, data } = leg;
  const brand = (t) => data.branding[t] || {};
  const { teamName, nickname } = teamNamer(data.branding);
  const mineSet = new Set(sim.userTeams);
  const hauls = useMemo(() => sim.userTeams.map((t) => teamHaul(sim, t)).filter((h) => h.rows.length), [sim]);
  const lead = hauls[0] || null;
  const team = lead?.team || sim.userTeams[0] || null;
  const b = team ? brand(team) : {};
  const c1 = b.Color1 || BLUE;
  const c2 = b.Color2 || GOLD_HEX;
  const onC1 = team ? textOn(c1, c2) : "#fff";
  const top = sim.picks.filter((p) => p.round === 1 && p.selection).slice(0, 10);

  const order = next ? next.carry.data.order : [];
  const round1 = order.filter((p) => p.Round === 1).sort((a, b2) => a.Pick - b2.Pick);
  const firstMine = order.filter((p) => mineSet.has(p.Traded || p.Team) && p.Round <= (next?.rounds || 7)).sort((a, b2) => a.Pick - b2.Pick)[0] || null;
  const moved = next?.carry.moved || [];
  const needMoves = (next?.carry.changes || []).filter((c) => mineSet.has(c.team));
  const grouped = NEED_GROUPS.map((g, i) => ({ ...g, list: needMoves.filter((c) => g.test(c) && !NEED_GROUPS.slice(0, i).some((x) => x.test(c))) })).filter((g) => g.list.length);
  const valueOf = (r) => (r.prospect.rank ? r.pick.overall - r.prospect.rank : null);
  const best = lead ? lead.rows.reduce((a, r) => (valueOf(r) != null && (a == null || valueOf(r) > valueOf(a)) ? r : a), null) : null;
  const answered = needMoves.filter((c) => c.to.includes("Set")).length;

  const kicker = { fontSize: 11, fontWeight: 900, letterSpacing: "0.18em" };
  const sub = { color: "#8b9bb4", fontSize: 11, fontWeight: 800, fontFamily: BODY };
  const section = (title, right = null) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderBottom: "1px solid #1f2b42" }}>
      <span style={{ width: 4, height: 16, borderRadius: 2, background: GOLD }} />
      <span style={{ color: "#fff", fontWeight: 900, fontSize: 13, letterSpacing: "0.14em" }}>{title}</span>
      {right && <span style={{ marginLeft: "auto" }}>{right}</span>}
    </div>
  );
  const stat = (label, value, color = "#fff", small = "") => (
    <div style={{ background: "rgba(0,0,0,0.28)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 12, padding: isMobile ? "8px 10px" : "10px 16px", minWidth: isMobile ? 0 : 110 }}>
      <div style={{ ...kicker, fontSize: 9, color: "rgba(255,255,255,0.7)" }}>{label}</div>
      <div style={{ color, fontWeight: 900, fontSize: isMobile ? 22 : 30, lineHeight: 1.05, whiteSpace: "nowrap" }}>{value}</div>
      {small && <div style={{ color: "rgba(255,255,255,0.75)", fontSize: 11, fontWeight: 800, fontFamily: BODY, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 180 }}>{small}</div>}
    </div>
  );
  const beginBtn = (big) => (failed ? (
    <button onClick={load} style={{ ...btn, padding: big ? "16px 26px" : "12px 18px", fontSize: big ? 16 : 13, background: "#1a2438", color: "#fff", border: `1px solid ${GOLD}` }}>COULDN&apos;T LOAD {nextYear} — RETRY</button>
  ) : (
    <button onClick={() => next && onBegin(next)} disabled={!next} className={next ? "wd-sim-in" : undefined} style={{
      ...btn, padding: big ? "16px 28px" : "13px 22px", fontSize: big ? 17 : 14, letterSpacing: "0.08em",
      background: next ? `linear-gradient(90deg, ${GOLD}, #ffcc66)` : "#1a2438", color: next ? "#111" : "#9fb0c8",
      boxShadow: next ? "0 10px 30px rgba(var(--wd-sim-accent-rgb, 246, 162, 29), 0.3)" : "none", cursor: next ? "pointer" : "wait", width: isMobile ? "100%" : "auto",
    }}>
      {next ? `BEGIN THE ${nextYear} DRAFT ▶` : `SHUFFLING THE ${nextYear} ORDER…`}
    </button>
  ));

  return (
    <div className="wd-sim-in" style={{ display: "grid", gap: 14, padding: isMobile ? 0 : 4 }}>
      {/* The banner. */}
      <div style={{ position: "relative", overflow: "hidden", borderRadius: 18, border: `1px solid ${team ? c2 : "#1f2b42"}`, background: `${stripes}, linear-gradient(120deg, ${c1} 0%, ${c1} 45%, #0b1220 120%)` }}>
        {team && teamLogo(b) && (
          <img src={teamLogo(b)} alt="" style={{ position: "absolute", right: isMobile ? -40 : 300, top: "50%", transform: "translateY(-50%)", height: "150%", opacity: 0.1, pointerEvents: "none" }} />
        )}
        <div style={{ position: "relative", display: "flex", gap: 18, alignItems: "stretch", flexWrap: isMobile ? "wrap" : "nowrap", padding: isMobile ? 16 : "24px 28px" }}>
          <div style={{ flex: 1, minWidth: 0, color: onC1 }}>
            <span style={{ ...kicker, display: "inline-block", background: "rgba(0,0,0,0.35)", color: "#fff", borderRadius: 6, padding: "5px 10px" }}>THE {data.year} DRAFT IS IN THE BOOKS</span>
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 10 }}>
              {team && teamLogo(b) && <img src={teamLogo(b)} alt="" style={{ width: isMobile ? 52 : 80, height: isMobile ? 52 : 80, objectFit: "contain", flexShrink: 0 }} />}
              <div style={{ color: "#fff", fontWeight: 900, fontSize: isMobile ? 26 : 46, lineHeight: 0.95, textTransform: "uppercase", textShadow: "0 2px 18px rgba(0,0,0,0.35)" }}>
                {team ? <>{nickname(team)}<br /><span style={{ fontSize: "0.62em", opacity: 0.9 }}>{data.year} draft class</span></> : <>On to {nextYear}</>}
              </div>
            </div>
            {lead && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
                {stat("GRADE", lead.letter, gradeColor(lead.letter))}
                {stat("PICKS", lead.rows.length)}
                {best && valueOf(best) > 0 && stat("BEST VALUE", `+${valueOf(best)}`, "#4ade80", `${best.prospect.First} ${best.prospect.Last}`)}
                {next && stat("NEEDS ANSWERED", answered)}
              </div>
            )}
          </div>
          {/* Up next. */}
          <div style={{ flex: isMobile ? "1 1 100%" : "0 0 300px", background: "rgba(5,10,20,0.62)", border: "1px solid rgba(255,255,255,0.14)", borderRadius: 14, padding: 18, display: "flex", flexDirection: "column", justifyContent: "center", gap: 10, backdropFilter: "blur(2px)" }}>
            <div style={{ ...kicker, color: GOLD }}>UP NEXT</div>
            <div style={{ color: "#fff", fontWeight: 900, fontSize: 28, lineHeight: 1 }}>{nextYear} NFL DRAFT</div>
            <div style={{ color: "#c9d4e5", fontSize: 13, fontFamily: BODY, minHeight: 18 }}>
              {!next ? "Carrying every pick and trade over…"
                : firstMine ? <>{sim.userTeams.length > 1 ? "Your first pick" : `The ${nickname(firstMine.Traded || firstMine.Team)} pick first at`}: <strong style={{ color: GOLD }}>No. {firstMine.Pick}</strong> · Round {firstMine.Round}{firstMine.Traded ? ` (via ${firstMine.Team})` : ""}</>
                  : team ? "No picks in the rounds you're drafting — you'll watch this one." : "Every team on the CPU."}
            </div>
            {beginBtn(false)}
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(0, 1fr) minmax(0, 1.3fr)", gap: 14, alignItems: "start" }}>
        <div style={{ display: "grid", gap: 14, minWidth: 0 }}>
          {/* The class just drafted. */}
          <div style={PANEL}>
            {section(hauls.length ? `YOUR ${data.year} CLASS` : `${data.year} ROUND 1 · TOP 10`)}
            {hauls.length ? hauls.map((h) => (
              <div key={h.team}>
                {hauls.length > 1 && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 16px", background: (brand(h.team).Color1 || BLUE) + "33" }}>
                    {teamLogo(brand(h.team)) && <img src={teamLogo(brand(h.team))} alt="" style={{ width: 22, height: 22, objectFit: "contain" }} />}
                    <span style={{ color: "#fff", fontWeight: 900, fontSize: 12, flex: 1 }}>{teamName(h.team).toUpperCase()}</span>
                    <span style={{ color: gradeColor(h.letter), fontWeight: 900, fontSize: 16 }}>{h.letter}</span>
                  </div>
                )}
                {h.rows.map(({ pick, prospect, letter }) => (
                  <div key={pick.overall} style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 16px", borderBottom: "1px solid #18233a" }}>
                    <div style={{ width: 46, flexShrink: 0, textAlign: "center", lineHeight: 1.1 }}>
                      <div style={{ color: GOLD, fontWeight: 900, fontSize: 10, letterSpacing: "0.1em" }}>RD {pick.round}</div>
                      <div style={{ color: "#fff", fontWeight: 900, fontSize: 17 }}>{pick.overall}</div>
                    </div>
                    {schoolLogo(prospect) ? <img src={schoolLogo(prospect)} alt="" style={{ width: 34, height: 34, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 34, flexShrink: 0 }} />}
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", color: "#fff", fontWeight: 900, fontSize: 15, textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{prospect.First} {prospect.Last}</span>
                      <span style={{ display: "block", ...sub }}>{prospect.Position} · {prospect.School}{pick.via ? ` · via ${pick.via}` : ""}</span>
                    </span>
                    {letter && <span style={{ flexShrink: 0, minWidth: 34, textAlign: "center", borderRadius: 8, padding: "3px 6px", background: "rgba(0,0,0,0.3)", color: gradeColor(letter), fontWeight: 900, fontSize: 15 }}>{letter}</span>}
                  </div>
                ))}
              </div>
            )) : top.map((p) => {
              const pl = sim.byId[p.selection];
              return (
                <div key={p.overall} style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 16px", borderBottom: "1px solid #18233a" }}>
                  <span style={{ color: "#fff", fontWeight: 900, fontSize: 16, width: 24, textAlign: "right" }}>{p.overall}</span>
                  {teamLogo(brand(p.owner)) && <img src={teamLogo(brand(p.owner))} alt="" style={{ width: 30, height: 30, objectFit: "contain" }} />}
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", color: "#fff", fontWeight: 900, fontSize: 14, textTransform: "uppercase", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{pl.First} {pl.Last}</span>
                    <span style={{ display: "block", ...sub }}>{pl.Position} · {pl.School}</span>
                  </span>
                  {schoolLogo(pl) && <img src={schoolLogo(pl)} alt="" style={{ width: 26, height: 26, objectFit: "contain" }} />}
                </div>
              );
            })}
          </div>

          {/* Needs a year on. */}
          {grouped.length > 0 && (
            <div style={PANEL}>
              {section(`NEEDS HEADING INTO ${nextYear}`)}
              <div style={{ display: "grid", gap: 12, padding: "12px 16px 16px" }}>
                {grouped.map((g) => (
                  <div key={g.key}>
                    <div style={{ ...kicker, fontSize: 10, color: g.color, marginBottom: 6 }}>{g.label} · {g.list.length}</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {g.list.map((c) => (
                        <span key={`${c.team}-${c.key}`} title={`${c.from.join(", ") || "—"} → ${c.to.join(", ")}`} style={{
                          padding: "5px 10px", borderRadius: 999, fontSize: 12, fontWeight: 900, fontFamily: BODY,
                          background: `${g.color}1f`, color: g.color, border: `1px solid ${g.color}55`,
                        }}>{sim.userTeams.length > 1 ? `${c.team} · ` : ""}{needName(c.key)}</span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* The next draft's first round. */}
        <div style={PANEL}>
          {section(`${nextYear} ROUND 1`, next ? <span style={{ ...sub, fontSize: 10, letterSpacing: "0.12em" }}>TIERED ORDER</span> : null)}
          {!next ? (
            <div style={{ padding: 28, textAlign: "center", color: failed ? "#ff8a9a" : "#6f7f99", fontSize: 13, fontFamily: BODY }}>{failed ? `Couldn't load the ${nextYear} draft.` : `Shuffling the ${nextYear} order…`}</div>
          ) : (
            <div style={{ padding: 12 }}>
              {/* Down the columns: 1–8 in the first, 9–16 the next… */}
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${isMobile ? 2 : 4}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${Math.ceil(round1.length / (isMobile ? 2 : 4))}, auto)`, gridAutoFlow: "column", gap: 6 }}>
                {round1.map((p, i) => {
                  const owner = p.Traded || p.Team;
                  const ob = brand(owner);
                  const mine = mineSet.has(owner);
                  const oc1 = ob.Color1 || BLUE;
                  return (
                    <div key={p.Pick} className="wd-sim-in" style={{
                      display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 10, minWidth: 0, animationDelay: `${i * 18}ms`,
                      background: mine ? `linear-gradient(120deg, ${oc1}, ${oc1}aa)` : "#121c2f", border: `1px solid ${mine ? GOLD : "#1a2640"}`,
                      boxShadow: mine ? "0 0 0 1px rgba(var(--wd-sim-accent-rgb, 246, 162, 29), 0.35), 0 6px 18px rgba(0,0,0,0.3)" : "none",
                    }}>
                      <span style={{ color: mine ? "#fff" : "#6f7f99", fontWeight: 900, fontSize: 13, width: 22, textAlign: "right", flexShrink: 0 }}>{p.Pick}</span>
                      {teamLogo(ob) && <img src={teamLogo(ob)} alt="" style={{ width: 32, height: 32, objectFit: "contain", flexShrink: 0 }} />}
                      <span style={{ minWidth: 0 }}>
                        <span style={{ display: "block", color: "#fff", fontWeight: 900, fontSize: 14, letterSpacing: "0.04em" }}>{owner}</span>
                        {p.Traded ? <span style={{ display: "block", color: mine ? "#fff" : GOLD, fontSize: 10, fontWeight: 900, letterSpacing: "0.06em" }}>VIA {p.Team}</span>
                          : mine ? <span style={{ display: "block", color: "#fff", fontSize: 10, fontWeight: 900, letterSpacing: "0.06em" }}>YOUR PICK</span> : null}
                      </span>
                    </div>
                  );
                })}
              </div>
              {moved.length > 0 && (
                <div style={{ marginTop: 14 }}>
                  <div style={{ ...kicker, fontSize: 10, color: "#c9d4e5", marginBottom: 8 }}>{nextYear} PICKS THAT CHANGED HANDS IN {data.year}</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {moved.map((m, i) => {
                      const mine = mineSet.has(m.to) || mineSet.has(m.from);
                      const logo = (t) => teamLogo(brand(t)) && <img src={teamLogo(brand(t))} alt={t} style={{ width: 18, height: 18, objectFit: "contain" }} />;
                      return (
                        <span key={i} title={`${teamName(m.to)} hold ${m.original === m.to ? "their own" : `the ${nickname(m.original)}'`} round ${m.round} pick${m.from !== m.original ? `, from the ${nickname(m.from)}` : ""}`} style={{
                          display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 9px", borderRadius: 999, fontSize: 11, fontWeight: 900, fontFamily: BODY,
                          background: mine ? "rgba(var(--wd-sim-accent-rgb, 246, 162, 29), 0.16)" : "#0b1322", color: mine ? GOLD : "#c9d4e5", border: `1px solid ${mine ? GOLD : "#24324d"}`,
                        }}>
                          {logo(m.from)}<span style={{ opacity: 0.7 }}>→</span>{logo(m.to)}
                          <span>{m.to} · R{m.round}{m.original !== m.to ? ` (${m.original})` : ""}</span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
              <div style={{ ...sub, marginTop: 14, lineHeight: 1.5, fontWeight: 700 }}>
                The {nextYear} order is a year away, so it&apos;s shuffled within tiers: the teams projected to pick 1–10, 11–20 and 21–32 are each drawn at random within their group, and every round follows round 1. {Number(nextYear) + 1} picks can be traded too.
              </div>
            </div>
          )}
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "center", padding: "4px 0 10px" }}>{beginBtn(true)}</div>
    </div>
  );
}
