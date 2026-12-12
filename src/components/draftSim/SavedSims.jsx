// src/components/draftSim/SavedSims.jsx
//
// The Draft Sim page's My Drafts tab: every sim the signed-in user saved
// from the results screen (users/{uid}/draftSims, written by
// SimResults.jsx's Save), newest first — their teams' picks with each
// pick's grade and the team's, shareable as text (each pick, the grade,
// then the link — utils/draftSim/share.js), public or private (a public
// one-team sim shows on Recent Drafts — utils/draftSim/publicSims.js), or
// deleted. UserProfile.js lists the same docs on the profile.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { collection, getDocs, orderBy, query } from "firebase/firestore";
import { db } from "../../firebase";
import { useAuth } from "../../context/AuthContext";
import { simShareText } from "../../utils/draftSim/share";
import { deleteSim, setPostVisibility, listable, visibilityOf, VISIBILITIES } from "../../utils/draftSim/publicSims";
import { textOn } from "../../utils/teamColors";
import LoadingSpinner from "../LoadingSpinner";
import { ShareIcon } from "../ShareSheet";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const BODY = "Arial, sans-serif";
export const PANEL = { background: "#0e1626", border: "1px solid #1f2b42", borderRadius: 16, overflow: "hidden" };
const gradeColor = (l = "") => (l.startsWith("A") ? "#3fb950" : l.startsWith("B") ? "#58a6ff" : l.startsWith("C") ? GOLD : "#f85149");
export const action = { display: "inline-flex", alignItems: "center", gap: 5, border: "1px solid #2a3a58", background: "#121c2f", color: "#fff", borderRadius: 999, padding: "6px 12px", fontSize: 11, fontWeight: 900, letterSpacing: "0.05em", textDecoration: "none", cursor: "pointer", fontFamily: "inherit" };

// One team's saved haul: its colors, grade and picks. t: share.js
// haulRecords' shape ({ team, grade, picks }); maxPicks: show that many,
// with a "show all" for the rest.
export function SavedTeamCard({ t, branding, teamName, maxPicks = Infinity }) {
  const [all, setAll] = useState(false);
  const b = branding[t.team] || {};
  const c1 = b.Color1 || BLUE;
  const picks = t.picks || [];
  const shown = all ? picks : picks.slice(0, maxPicks);
  return (
    <div style={{ borderRadius: 12, overflow: "hidden", border: `1px solid ${b.Color2 || "#1f2b42"}` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", background: c1, color: textOn(c1, b.Color2 || GOLD) }}>
        {(b.LogoDark || b.Logo1) && <img src={b.LogoDark || b.Logo1} alt="" style={{ width: 28, height: 28, objectFit: "contain" }} />}
        <Link to={`/nfl/${t.team.toLowerCase()}`} style={{ flex: 1, minWidth: 0, color: "inherit", fontWeight: 900, fontSize: 15, textTransform: "uppercase", textDecoration: "none" }}>{teamName(t.team)}</Link>
        <span style={{ background: "rgba(0,0,0,0.3)", color: "#fff", borderRadius: 8, padding: "2px 10px", fontSize: 20, fontWeight: 900 }}>{t.grade}</span>
      </div>
      <div style={{ background: "#0b1322", padding: "4px 0" }}>
        {shown.map((p) => (
          <div key={p.overall} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 12px", fontSize: 12 }}>
            <span style={{ width: 54, flexShrink: 0, color: "#6f7f99", fontWeight: 900, fontSize: 11 }}>R{p.round} · {p.overall}</span>
            <span style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {p.slug
                ? <Link to={`/player/${p.slug}`} target="_blank" rel="noopener noreferrer" style={{ color: "#fff", fontWeight: 900, textTransform: "uppercase", textDecoration: "none" }}>{p.first} {p.last}</Link>
                : <span style={{ color: "#fff", fontWeight: 900, textTransform: "uppercase" }}>{p.first} {p.last}</span>}
              <span style={{ color: "#8b9bb4", fontFamily: BODY }}> · {p.pos}{p.school ? ` · ${p.school}` : ""}{p.via ? ` · via ${p.via}` : ""}</span>
            </span>
            <span style={{ width: 24, textAlign: "right", fontWeight: 900, color: gradeColor(p.grade) }}>{p.grade}</span>
          </div>
        ))}
        {picks.length > shown.length && (
          <button onClick={() => setAll(true)} style={{ display: "block", width: "100%", background: "none", border: "none", color: GOLD, fontFamily: "inherit", fontWeight: 900, fontSize: 11, letterSpacing: "0.06em", padding: "6px 12px", cursor: "pointer", textAlign: "left" }}>
            SHOW ALL {picks.length} PICKS ▾
          </button>
        )}
        {/* Next year's picks traded for or away (this year's are the picks above). */}
        {t.future && (t.future.got.length > 0 || t.future.gave.length > 0) && (
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 5, padding: "6px 12px 4px", borderTop: "1px solid #18233a" }}>
            {[...t.future.got.map((m) => ({ ...m, got: true })), ...t.future.gave].map((m, i) => (
              <span key={i} title={m.got ? `From the ${teamName(m.team)}` : `To the ${teamName(m.team)}`} style={{
                padding: "3px 8px", borderRadius: 7, fontSize: 11, fontWeight: 900, fontFamily: BODY,
                background: m.got ? "rgba(63,185,80,0.14)" : "rgba(248,81,73,0.12)", color: m.got ? "#7ee08a" : "#ff8a80", border: `1px solid ${m.got ? "#2f6b3a" : "#6b2f2f"}`,
              }}>{m.got ? "+" : "−"} {m.year} R{m.round} <span style={{ fontWeight: 700, opacity: 0.8 }}>{m.got ? "from" : "to"} {m.team}</span></span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// A carried-over pair's second year, over its cards.
export const YearLabel = ({ year }) => (
  <div style={{ color: GOLD, fontWeight: 900, fontSize: 11, letterSpacing: "0.14em", padding: "2px 2px 0" }}>{year} DRAFT · CARRIED OVER</div>
);

// branding: { [abbr]: { City, Team, Color1, Color2, LogoDark, Logo1 } } (the sim's setup).
export default function SavedSims({ branding = {}, isMobile }) {
  const { user, profile, login } = useAuth();
  const [sims, setSims] = useState(null);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    if (!user) { setSims(null); return undefined; }
    let live = true;
    getDocs(query(collection(db, "users", user.uid, "draftSims"), orderBy("createdAt", "desc")))
      .then((snap) => live && setSims(snap.docs.map((d) => ({ id: d.id, ...d.data() }))))
      .catch((e) => { console.error("Saved draft sims load error:", e); if (live) setSims([]); });
    return () => { live = false; };
  }, [user]);

  const teamName = (t) => { const b = branding[t] || {}; return b.Team ? `${b.City || ""} ${b.Team}`.trim() : t; };
  const remove = async (id) => {
    if (!window.confirm("Delete this saved draft?")) return;
    try {
      await deleteSim(user.uid, id);
      setSims((list) => list.filter((s) => s.id !== id));
    } catch (e) {
      console.error("Saved draft sim delete error:", e);
      alert("Couldn't delete that draft — try again.");
    }
  };
  // Who sees it on User Drafts: Public (their username), Anonymous or Hidden.
  const setVisibility = async (s, visibility) => {
    if (busy || visibility === visibilityOf(s)) return;
    setBusy(s.id);
    try {
      await setPostVisibility(user.uid, profile?.username, s, visibility);
      setSims((list) => list.map((x) => (x.id === s.id ? { ...x, visibility } : x)));
    } catch (e) {
      console.error("Saved draft sim visibility error:", e);
      alert("Couldn't change that — try again.");
    } finally {
      setBusy("");
    }
  };

  const empty = (children) => <div style={{ ...PANEL, padding: 28, textAlign: "center", color: "#c9d4e5", fontFamily: BODY, fontSize: 14, lineHeight: 1.6 }}>{children}</div>;
  if (!user) {
    return empty(<>
      Sign in to see the drafts you&apos;ve saved.
      <div><button onClick={login} style={{ ...action, background: GOLD, color: "#fff", border: "none", marginTop: 12, padding: "9px 18px" }}>SIGN IN</button></div>
    </>);
  }
  if (!sims) return <LoadingSpinner label="Loading your drafts" size={32} minHeight="30vh" />;
  if (!sims.length) return empty(<>No saved drafts yet. Finish a draft and hit <strong style={{ color: "#fff" }}>Save to Profile</strong> — it shows up here.</>);

  // A card per draft, side by side: its class, then its tools under it.
  return (
    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fill, minmax(340px, 1fr))", gap: 12, alignItems: "start" }}>
      {sims.map((s) => {
        const text = simShareText({ year: s.year, teams: s.teams || [], teamName, next: s.next || null });
        const date = s.createdAt?.toDate ? s.createdAt.toDate().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "";
        return (
          <div key={s.id} style={PANEL}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap", padding: "8px 12px 0" }}>
              <span style={{ color: "#fff", fontWeight: 900, fontSize: 11, letterSpacing: "0.14em" }}>{s.next ? `${s.year} + ${s.next.year}` : s.year} DRAFT SIM</span>
              <span style={{ color: "#8b9bb4", fontSize: 11, fontFamily: BODY }}>{[date, s.rounds ? `${s.rounds} round${s.rounds === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")}</span>
            </div>
            <div style={{ display: "grid", gap: 8, padding: "8px 10px" }}>
              {(s.teams || []).map((t) => <SavedTeamCard key={t.team} t={t} branding={branding} teamName={teamName} />)}
              {/* A carried-over pair: its next year, under this one. */}
              {s.next && (s.next.teams || []).length > 0 && <YearLabel year={s.next.year} />}
              {s.next && (s.next.teams || []).map((t) => <SavedTeamCard key={`next-${t.team}`} t={t} branding={branding} teamName={teamName} />)}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", padding: "0 10px 10px" }}>
              {listable(s) && <VisibilityPicker value={visibilityOf(s)} onChange={(v) => setVisibility(s, v)} busy={busy === s.id} hasName={!!profile?.username} />}
              <a href={`sms:?&body=${encodeURIComponent(text)}`} style={{ ...action, display: "inline-flex", alignItems: "center", gap: 6 }}><ShareIcon name="message" size={14} />TEXT</a>
              <a href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" style={{ ...action, display: "inline-flex", alignItems: "center", gap: 6 }}><ShareIcon name="x" size={13} />POST</a>
              <button onClick={() => remove(s.id)} style={{ ...action, color: "#f85149", marginLeft: "auto" }}>DELETE</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Public / Anonymous / Hidden, as one segmented switch.
export function VisibilityPicker({ value, onChange, busy, hasName }) {
  return (
    <span role="radiogroup" aria-label="Who sees this draft" style={{ display: "inline-flex", border: "1px solid #2a3a58", borderRadius: 999, overflow: "hidden", opacity: busy ? 0.6 : 1 }}>
      {VISIBILITIES.map(([k, label, note]) => {
        const off = k === "public" && !hasName;
        const on = value === k;
        return (
          <button key={k} role="radio" aria-checked={on} disabled={busy || off} onClick={() => onChange(k)} title={off ? "Set a username on your profile to post by name" : note}
            style={{ border: "none", padding: "5px 11px", cursor: off ? "not-allowed" : "pointer", fontFamily: "inherit", fontWeight: 900, fontSize: 10, letterSpacing: "0.06em",
              background: on ? (k === "hidden" ? "#2a3a58" : k === "public" ? "#163a24" : "rgba(246,162,29,0.18)") : "transparent",
              color: on ? (k === "public" ? "#7ee2a0" : k === "hidden" ? "#fff" : GOLD) : off ? "#4a5a75" : "#9fb0c8" }}>
            {label.toUpperCase()}
          </button>
        );
      })}
    </span>
  );
}

