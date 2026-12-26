// src/components/AdminWriterEmail.jsx
//
// Admin → Content → Writer Email (user, 2026-12-26): the weekly email to
// draft writers, built from this week's mock and fan numbers
// (utils/pressEmail.js — the same words as the /press pages). No email
// provider is set up yet, so for now: preview it, then copy the HTML into
// the provider (or paste it rendered into Gmail). When a provider is
// connected, its send goes here, using the same writerEmail() output.
//
// For every writer, or one team's writers (that team's picks, quotes and
// graphic first). The note at the top is saved in this browser per week.
import { useEffect, useMemo, useState } from "react";
import { db } from "../firebase";
import { NFL_TEAMS, NFL_TEAM_ABBRS } from "../utils/coachHistory";
import { loadPressWeek, copyRich, YEAR, weekPublished, teamPicks } from "../utils/pressData";
import { writerEmail } from "../utils/pressEmail";
import { firstPickImageUrl } from "./FirstPickGraphic";

const BLUE = "#0b4f9c";
const MUTED = "#6b7585";
const noteKey = (weekId, team) => `wd-writer-email-note:${weekId}:${team || "all"}`;

function Copy({ label, plain, html = "" }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={() => copyRich(plain, html).then(() => { setDone(true); setTimeout(() => setDone(false), 1600); }, () => {})}
      style={{ border: `2px solid ${done ? "#1a7f37" : "#d8dee8"}`, background: done ? "#1a7f37" : "#fff", color: done ? "#fff" : BLUE, borderRadius: 999, padding: "7px 14px", fontWeight: 900, fontSize: 13, cursor: "pointer" }}>
      {done ? "Copied" : label}
    </button>
  );
}

export default function AdminWriterEmail() {
  const [state, setState] = useState(null);
  const [team, setTeam] = useState("");
  const [note, setNote] = useState("");
  const [subject, setSubject] = useState("");
  const [view, setView] = useState("html");
  useEffect(() => { loadPressWeek(db).then(setState, () => setState({ week: null })); }, []);
  const weekId = state?.summary?.weekId || "";
  useEffect(() => { if (weekId) setNote(localStorage.getItem(noteKey(weekId, team)) || ""); setSubject(""); }, [weekId, team]);
  const saveNote = (v) => { setNote(v); if (weekId) localStorage.setItem(noteKey(weekId, team), v); };

  const email = useMemo(() => {
    if (!state?.week || !state.pulse) return null;
    const first = team ? teamPicks(state.week, team)[0] : null;
    const img = first ? firstPickImageUrl(team, YEAR, true, first.overall, weekId, first.player.id, "auto") : null;
    return writerEmail(state, { team, note, firstPickImage: img });
  }, [state, team, note, weekId]);

  if (!state) return <div style={{ padding: 30, color: MUTED }}>Loading this week&apos;s mock…</div>;
  if (!state.week || !state.pulse) return <div style={{ padding: 30, color: MUTED }}>This week&apos;s mock or its fan numbers aren&apos;t up yet.</div>;
  const subj = subject || email.subject;
  const label = { fontSize: 11, fontWeight: 900, color: MUTED, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4 };
  const input = { width: "100%", boxSizing: "border-box", border: "2px solid #d8dee8", borderRadius: 10, padding: "8px 12px", fontSize: 14 };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(320px, 420px) minmax(0, 1fr)", gap: 20, alignItems: "start", padding: "8px 0 40px" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ background: "#fff8ea", border: "2px solid #f2b632", borderRadius: 12, padding: "10px 14px", fontSize: 13, lineHeight: 1.55 }}>
          <b>Email provider: not connected.</b> For now, copy the email into your provider (HTML) or into Gmail (rendered). Once a provider is set up, sending goes here with this same email.
        </div>
        <div>
          <div style={label}>Week</div>
          <div style={{ fontWeight: 900 }}>{YEAR} mock, {weekPublished(state.week)}</div>
        </div>
        <div>
          <div style={label}>Who it&apos;s for</div>
          <select value={team} onChange={(e) => setTeam(e.target.value)} style={input}>
            <option value="">Every writer (league-wide)</option>
            {[...NFL_TEAM_ABBRS].sort((a, b) => NFL_TEAMS[a].localeCompare(NFL_TEAMS[b])).map((t) => <option key={t} value={t}>{NFL_TEAMS[t]} writers</option>)}
          </select>
        </div>
        <div>
          <div style={label}>Subject</div>
          <input value={subj} onChange={(e) => setSubject(e.target.value)} style={input} />
          <div style={{ fontSize: 12, color: MUTED, marginTop: 4 }}>Preview text: {email.preheader}</div>
        </div>
        <div>
          <div style={label}>Note at the top (optional)</div>
          <textarea value={note} onChange={(e) => saveNote(e.target.value)} rows={5} placeholder="A line or two from you this week. Blank lines start a new paragraph." style={{ ...input, resize: "vertical", fontFamily: "inherit" }} />
          <div style={{ fontSize: 12, color: MUTED, marginTop: 4 }}>Saved in this browser for this week{team ? ` and the ${NFL_TEAMS[team]}` : ""}.</div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <Copy label="Copy subject" plain={subj} />
          <Copy label="Copy HTML (for a provider)" plain={email.html.replace(/<title>[^<]*<\/title>/, `<title>${subj.replace(/</g, "&lt;")}</title>`)} />
          <Copy label="Copy for Gmail (rendered)" plain={email.text} html={email.html} />
          <Copy label="Copy plain text" plain={email.text} />
        </div>
        <div style={{ fontSize: 12, color: MUTED, lineHeight: 1.55 }}>
          Links carry utm tags (campaign writers-{"{date}"}{team ? `-${team.toLowerCase()}` : ""}) so email clicks show in GA4, and the press links carry ?ref=email-… so copies from them are counted too.
        </div>
      </div>
      <div>
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          {[["html", "Email"], ["text", "Plain text"]].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setView(k)} style={{ border: "none", borderRadius: 999, padding: "6px 14px", fontWeight: 900, fontSize: 13, cursor: "pointer", background: view === k ? BLUE : "#eef2f8", color: view === k ? "#fff" : BLUE }}>{l}</button>
          ))}
        </div>
        {view === "html"
          ? <iframe title="Email preview" srcDoc={email.html} style={{ width: "100%", height: 1100, border: "1px solid #d8dee8", borderRadius: 12, background: "#eef2f8" }} />
          : <pre style={{ whiteSpace: "pre-wrap", background: "#fff", border: "1px solid #d8dee8", borderRadius: 12, padding: 16, fontSize: 13, lineHeight: 1.55, margin: 0 }}>{email.text}</pre>}
      </div>
    </div>
  );
}
