// src/pages/DraftChallenge.jsx — /draftsim/daily (and /draftsim/daily/{date})
//
// The Daily Draft (user, 2026-12-18): today's Draft Sim challenge — the same
// teams, seed and twist for everyone, one try each — with a leaderboard of
// raw scores (final when you finish) and social scores (settle as more
// people finish), and past days. Challenges are set in Admin → Mock Draft →
// Daily Draft; the model and scoring live in utils/draftChallenge/.
//
// Reads: the day's challenge doc, its leaderboard snapshot, your own entry
// (signed in), the archive snapshot on the Past tab, NFL branding. The run
// itself loads the normal sim data (ChallengeSim).
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../context/AuthContext";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { fetchNflBranding } from "../utils/draftProfileData";
import { teamHaul } from "../utils/draftSim/engine";
import { etDate, prettyDate, THEMES, twistChips, brokenRules, ruleText } from "../utils/draftChallenge/challenges";
import { rawScore, SOCIAL_MIN } from "../utils/draftChallenge/scoring";
import { ChallengeSim, SimFrame, Column } from "./DraftSim";
import { useIsMobile } from "../components/MockDraftKit";
import { GOLD, LINE, MUTED, SOFT, BODY, BEBAS, fmt, ordinal } from "../components/draftSim/simKit";

const CARD = { background: "#0e1626", border: `1px solid ${LINE}`, borderRadius: 14 };
const H = { fontFamily: BEBAS, color: "#fff", letterSpacing: "0.03em", margin: 0 };
const btn = (primary) => ({
  border: primary ? "none" : `1px solid ${GOLD}`, borderRadius: 999, padding: "12px 22px", cursor: "pointer",
  background: primary ? GOLD : "transparent", color: primary ? "#111" : "#fff", fontFamily: BEBAS, fontSize: 20, letterSpacing: "0.06em",
});
const entryId = (date, uid) => `${date}_${uid}`;

export default function DraftChallenge() {
  const { date: dateParam } = useParams();
  const today = etDate();
  const date = dateParam || today;
  const isToday = date === today;
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const { user, profile, login } = useAuth();
  const admin = profile?.role === "admin";
  const [challenge, setChallenge] = useState(undefined); // undefined = loading, null = none
  const [board, setBoard] = useState(null);
  const [mine, setMine] = useState(undefined);
  const [branding, setBranding] = useState({});
  const [tab, setTab] = useState("today");
  const [playing, setPlaying] = useState(false);
  const [testRun, setTestRun] = useState(false);
  const [result, setResult] = useState(null); // this run: { raw, letter, broken, picks }
  const [submit, setSubmit] = useState("idle"); // idle | waiting | saving | saved | error | closed

  useEffect(() => {
    let live = true;
    setChallenge(undefined);
    getDoc(doc(db, "draftChallenges", date))
      .then((snap) => live && setChallenge(snap.exists() ? snap.data() : null))
      .catch(() => live && setChallenge(null));
    getSiteSnapshot(`draftChallenge_${date}`).then((b) => live && setBoard(b));
    fetchNflBranding().then((b) => live && setBranding(b || {})).catch(() => {});
    return () => { live = false; };
  }, [date]);
  useEffect(() => {
    if (!user) { setMine(null); return undefined; }
    let live = true;
    getDoc(doc(db, "draftChallengeEntries", entryId(date, user.uid)))
      .then((snap) => live && setMine(snap.exists() ? snap.data() : null))
      .catch(() => live && setMine(null));
    return () => { live = false; };
  }, [user, date]);

  // Signed in after finishing signed out → post the score now.
  useEffect(() => {
    if (submit === "waiting" && user && result && mine === null) post(result);
  }, [submit, user, mine]); // eslint-disable-line react-hooks/exhaustive-deps

  const post = async (r) => {
    if (!isToday) { setSubmit("closed"); return; }
    setSubmit("saving");
    try {
      const rec = { date, uid: user.uid, username: profile?.username || "", raw: r.raw, letter: r.letter || null, broken: r.broken, picks: r.picks, finishedAt: serverTimestamp() };
      await setDoc(doc(db, "draftChallengeEntries", entryId(date, user.uid)), rec);
      setMine(rec);
      setSubmit("saved");
    } catch (e) {
      console.error("Daily Draft entry error:", e);
      setSubmit("error");
    }
  };

  const onFinish = (sim) => {
    const hauls = sim.userTeams.map((t) => teamHaul(sim, t));
    const score = rawScore(hauls, challenge);
    const picks = hauls.flatMap((h) => h.rows.map((row) => ({
      id: row.prospect.id, overall: row.pick.overall, round: row.pick.round, team: h.team,
      name: `${row.prospect.First} ${row.prospect.Last}`.trim(), pos: row.prospect.Position,
    })));
    const r = { ...score, picks, hauls };
    setResult(r);
    if (testRun) return;
    if (user) { if (mine === null) post(r); } else setSubmit("idle");
  };

  if (playing && challenge) {
    return (
      <SimFrame isMobile={isMobile}>
        <ChallengeSim challenge={challenge} isMobile={isMobile} onFinish={onFinish} onExit={() => setPlaying(false)}
          result={() => <RunResult r={result} challenge={challenge} test={testRun} submit={submit} signedIn={!!user} board={board}
            onSignIn={() => { setSubmit("waiting"); login(); }} onBack={() => { setPlaying(false); setTab("board"); }} />} />
      </SimFrame>
    );
  }

  const played = !!mine;
  const canPlay = challenge && isToday && (!played || admin);
  const start = (test) => { setTestRun(test); setResult(null); setSubmit("idle"); setPlaying(true); window.scrollTo(0, 0); };
  return (
    <SimFrame isMobile={isMobile}>
      <Column isMobile={isMobile}>
        <div style={{ padding: isMobile ? "16px 4px 40px" : "28px 0 60px", color: "#fff" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
            <h1 style={{ ...H, fontSize: isMobile ? 40 : 56 }}>Daily Draft</h1>
            <span style={{ color: MUTED, fontFamily: BODY, fontWeight: 700 }}>{prettyDate(date)}</span>
            {!isToday && <Link to="/draftsim/daily" style={{ color: GOLD, fontFamily: BODY, fontWeight: 800, fontSize: 13 }}>Today&apos;s draft →</Link>}
          </div>
          <div style={{ display: "flex", gap: 4, borderBottom: `1px solid ${LINE}`, margin: "14px 0 18px" }}>
            {[["today", isToday ? "Today" : "Challenge"], ["board", "Leaderboard"], ["past", "Past"]].map(([k, label]) => (
              <button key={k} type="button" onClick={() => setTab(k)} style={{
                background: "none", border: "none", cursor: "pointer", padding: "10px 14px", color: tab === k ? "#fff" : MUTED,
                fontFamily: BEBAS, fontSize: 20, letterSpacing: "0.05em", borderBottom: `3px solid ${tab === k ? GOLD : "transparent"}`, marginBottom: -1,
              }}>{label}</button>
            ))}
          </div>

          {tab === "today" && (challenge === undefined ? <p style={{ color: MUTED, fontFamily: BODY }}>Loading…</p>
            : !challenge ? <Empty text={isToday ? "No Daily Draft today — check back tomorrow." : "No Daily Draft that day."} />
            : (
              <ChallengeCard c={challenge} branding={branding} isMobile={isMobile}>
                {mine && <MyEntry e={mine} board={board} />}
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 18 }}>
                  {canPlay && !played && <button type="button" style={btn(true)} onClick={() => start(false)}>Start today&apos;s draft</button>}
                  {played && isToday && <span style={{ color: SOFT, fontFamily: BODY, fontWeight: 700, alignSelf: "center" }}>You&apos;ve played today — back tomorrow for a new one.</span>}
                  {admin && challenge && <button type="button" style={btn(false)} onClick={() => start(true)}>Test run (admin, not posted)</button>}
                  {!user && isToday && <span style={{ color: MUTED, fontFamily: BODY, fontSize: 12, alignSelf: "center" }}>Play signed out, then sign in at the end to post your score.</span>}
                </div>
              </ChallengeCard>
            ))}
          {tab === "board" && <Leaderboard board={board} me={profile?.username} />}
          {tab === "past" && <Past onOpen={(d) => { navigate(`/draftsim/daily/${d}`); setTab("today"); }} />}
        </div>
      </Column>
    </SimFrame>
  );
}

function Empty({ text }) {
  return <div style={{ ...CARD, padding: 24, color: SOFT, fontFamily: BODY }}>{text}</div>;
}

function ChallengeCard({ c, branding, isMobile, children }) {
  const theme = THEMES[c.theme] || THEMES.team;
  return (
    <div style={{ ...CARD, padding: isMobile ? 16 : 24 }}>
      <div style={{ color: GOLD, fontFamily: BODY, fontWeight: 900, fontSize: 12, letterSpacing: "0.14em" }}>{theme.label.toUpperCase()} · {c.year} CLASS</div>
      <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 10 }}>
        {(c.teams || []).map((t) => {
          const b = branding[t] || {};
          const src = b.LogoDark || b.Logo1;
          return src ? <img key={t} src={src} alt={t} style={{ width: isMobile ? 48 : 64, height: isMobile ? 48 : 64, objectFit: "contain" }} /> : <span key={t} style={{ ...H, fontSize: 28 }}>{t}</span>;
        })}
        <h2 style={{ ...H, fontSize: isMobile ? 30 : 40 }}>{c.title || theme.label}</h2>
      </div>
      {c.story && <p style={{ color: SOFT, fontFamily: BODY, fontSize: 15, lineHeight: 1.5, margin: "12px 0 0" }}>{c.story}</p>}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 14 }}>
        {twistChips(c).map((x) => <span key={x} style={{ border: `1px solid ${LINE}`, background: "#0b1322", borderRadius: 999, padding: "5px 11px", color: "#fff", fontFamily: BODY, fontSize: 12, fontWeight: 800 }}>{x}</span>)}
      </div>
      {(c.rules || []).length > 0 && <p style={{ color: MUTED, fontFamily: BODY, fontSize: 12, margin: "10px 0 0" }}>Rules count: a pick that breaks one costs points, and a missed requirement costs more.</p>}
      {children}
    </div>
  );
}

// Your posted entry, with where it stands.
function MyEntry({ e, board }) {
  const row = board?.rows?.find((r) => r[0] === e.username);
  return (
    <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginTop: 18, padding: 14, borderRadius: 12, background: "#0b1322", border: `1px solid ${GOLD}` }}>
      <Score label="Raw score" value={fmt(e.raw)} sub={e.letter ? `Grade ${e.letter}` : ""} />
      <Score label="Social" value={row && row[2] != null ? row[2] : "…"} sub={board ? (board.settled ? `${ordinal(row?.[4] || 0)} of ${fmt(board.n)}` : `Settling — ${fmt(board.n)} of ${SOCIAL_MIN} in`) : "Updates through the day"} />
    </div>
  );
}
function Score({ label, value, sub }) {
  return (
    <div>
      <div style={{ color: MUTED, fontFamily: BODY, fontSize: 11, fontWeight: 900, letterSpacing: "0.12em" }}>{label.toUpperCase()}</div>
      <div style={{ ...H, fontSize: 44, color: GOLD }}>{value}</div>
      {sub && <div style={{ color: SOFT, fontFamily: BODY, fontSize: 12, fontWeight: 700 }}>{sub}</div>}
    </div>
  );
}

// The end of a run: raw score now, social later.
function RunResult({ r, challenge, test, submit, signedIn, onSignIn, onBack }) {
  if (!r) return <p style={{ color: MUTED, fontFamily: BODY, padding: 20 }}>Scoring…</p>;
  const broken = r.hauls.flatMap((h) => brokenRules(h.rows.map((x) => x.prospect), challenge.rules || []).map((b) => ({ ...b, team: h.team, pick: h.rows[b.index] })));
  return (
    <div style={{ padding: "24px 4px 60px", color: "#fff" }}>
      <div style={{ color: GOLD, fontFamily: BODY, fontWeight: 900, fontSize: 12, letterSpacing: "0.14em" }}>DAILY DRAFT · {prettyDate(challenge.date).toUpperCase()}</div>
      <h2 style={{ ...H, fontSize: 44, marginTop: 6 }}>{challenge.title || "Your draft"}</h2>
      <div style={{ ...CARD, padding: 18, marginTop: 14, display: "flex", gap: 28, flexWrap: "wrap" }}>
        <Score label="Raw score" value={fmt(r.raw)} sub={[r.letter && `Grade ${r.letter}`, r.parts.penalty ? `−${r.parts.penalty} for broken rules` : null].filter(Boolean).join(" · ")} />
        <Score label="Social score" value="…" sub="Settles as more people finish today's draft" />
      </div>
      {r.missed?.length > 0 && (
        <div style={{ ...CARD, padding: 14, marginTop: 12, borderColor: "#7a2b2b" }}>
          {r.missed.map((m, i) => <div key={`${m.type}-${i}`} style={{ color: "#ff9a8f", fontFamily: BODY, fontSize: 13, fontWeight: 700 }}>Missed the requirement: {ruleText(m)}</div>)}
        </div>
      )}
      {broken.length > 0 && (
        <div style={{ ...CARD, padding: 14, marginTop: 12, borderColor: "#7a2b2b" }}>
          {broken.map((b) => <div key={`${b.team}-${b.index}-${b.rule.type}`} style={{ color: "#ff9a8f", fontFamily: BODY, fontSize: 13, fontWeight: 700 }}>{b.pick.prospect.First} {b.pick.prospect.Last} broke “{ruleText(b.rule)}”</div>)}
        </div>
      )}
      <div style={{ ...CARD, marginTop: 12 }}>
        {r.picks.map((p) => (
          <div key={`${p.team}-${p.overall}`} style={{ display: "flex", gap: 12, padding: "10px 14px", borderBottom: `1px solid ${LINE}`, fontFamily: BODY }}>
            <span style={{ color: MUTED, fontWeight: 900, width: 64 }}>R{p.round} · {p.overall}</span>
            <span style={{ color: "#fff", fontWeight: 900 }}>{p.name}</span>
            <span style={{ color: MUTED, fontWeight: 800 }}>{p.pos}</span>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 16 }}>
        {test ? <span style={{ color: SOFT, fontFamily: BODY }}>Test run — not posted.</span>
          : !signedIn ? <button type="button" style={btn(true)} onClick={onSignIn}>Sign in to post your score</button>
          : <span style={{ color: SOFT, fontFamily: BODY, fontWeight: 700 }}>{{ saving: "Posting…", saved: "Posted to today's leaderboard ✓", error: "Couldn't post — try again later.", closed: "This day's closed — not posted.", waiting: "Signing in…" }[submit] || "Already posted today — this run wasn't counted."}</span>}
        <button type="button" style={btn(false)} onClick={onBack}>See the leaderboard</button>
      </div>
    </div>
  );
}

// compSnapshots/draftChallenge_{date}: { n, settled, rows: [[username, raw,
// social, letter, socialRank]] } — raw-sorted; a toggle sorts by social.
function Leaderboard({ board, me }) {
  const [by, setBy] = useState("raw");
  const rows = useMemo(() => {
    const list = [...(board?.rows || [])];
    return by === "social" ? list.sort((a, b) => (b[2] ?? -1) - (a[2] ?? -1)) : list;
  }, [board, by]);
  if (!board) return <Empty text="No scores yet — the leaderboard updates every few hours." />;
  return (
    <div style={CARD}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 14px", borderBottom: `1px solid ${LINE}`, flexWrap: "wrap" }}>
        {[["raw", "Raw"], ["social", "Social"]].map(([k, label]) => (
          <button key={k} type="button" onClick={() => setBy(k)} style={{ border: "none", borderRadius: 999, padding: "6px 14px", cursor: "pointer", fontFamily: BODY, fontWeight: 900, fontSize: 12, background: by === k ? GOLD : "#1a2438", color: by === k ? "#111" : "#fff" }}>{label}</button>
        ))}
        <span style={{ marginLeft: "auto", color: MUTED, fontFamily: BODY, fontSize: 12, fontWeight: 700 }}>
          {fmt(board.n)} drafters{board.settled ? "" : ` · social settles at ${SOCIAL_MIN}`}
        </span>
      </div>
      {rows.map((r, i) => (
        <div key={`${r[0]}-${i}`} style={{ display: "grid", gridTemplateColumns: "44px 1fr 70px 70px", gap: 8, alignItems: "center", padding: "9px 14px", borderBottom: `1px solid ${LINE}`, fontFamily: BODY, background: r[0] && r[0] === me ? "rgba(246,162,29,0.1)" : "transparent" }}>
          <span style={{ color: MUTED, fontWeight: 900 }}>{i + 1}</span>
          <span style={{ color: "#fff", fontWeight: 900, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r[0] || "Anonymous Scout"}</span>
          <span style={{ color: by === "raw" ? GOLD : "#fff", fontWeight: 900, textAlign: "right" }}>{fmt(r[1])}</span>
          <span style={{ color: by === "social" ? GOLD : SOFT, fontWeight: 900, textAlign: "right" }}>{r[2] ?? "—"}</span>
        </div>
      ))}
    </div>
  );
}

// compSnapshots/draftChallengeIndex: { items: [{ date, title, theme, teams, n }] }, newest first.
function Past({ onOpen }) {
  const [index, setIndex] = useState(undefined);
  useEffect(() => { getSiteSnapshot("draftChallengeIndex").then(setIndex); }, []);
  if (index === undefined) return <p style={{ color: MUTED, fontFamily: BODY }}>Loading…</p>;
  if (!index?.items?.length) return <Empty text="Past Daily Drafts show up here." />;
  return (
    <div style={CARD}>
      {index.items.map((it) => (
        <button key={it.date} type="button" onClick={() => onOpen(it.date)} style={{ display: "flex", width: "100%", gap: 12, alignItems: "center", padding: "12px 14px", border: "none", borderBottom: `1px solid ${LINE}`, background: "transparent", cursor: "pointer", textAlign: "left", fontFamily: BODY }}>
          <span style={{ color: MUTED, fontWeight: 800, width: 110 }}>{it.date}</span>
          <span style={{ color: "#fff", fontWeight: 900, flex: 1 }}>{it.title || THEMES[it.theme]?.label}</span>
          <span style={{ color: SOFT, fontWeight: 700 }}>{fmt(it.n)} played</span>
        </button>
      ))}
    </div>
  );
}
