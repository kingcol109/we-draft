// src/components/AdminPress.jsx
//
// Admin → Content → Press (user, 2026-12-27): everything behind the writers'
// pages (/press) in one place.
//   Writers       who to reach, their team, where it stands (pressWriters)
//   Message       the first message, filled in for a writer with this week's
//                 numbers; the wording is editable (pressSettings/outreach)
//   Questions     what writers asked from "Need a number we don't show?"
//                 (pressRequests, written by api/press-request.js)
//   Weekly email  AdminWriterEmail.jsx
//   Team pages    each team's page, embed code and link
// Nothing is sent from here: messages open in the mail app or are copied.
import { useCallback, useEffect, useMemo, useState } from "react";
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import { NFL_TEAMS, NFL_TEAM_ABBRS } from "../utils/coachHistory";
import { loadPressWeek, embedCode, EMBEDS } from "../utils/pressData";
import { TEMPLATES, DEFAULT_SIGNATURE, PLACEHOLDERS, fillTemplate, kitUrl, templateFor } from "../utils/pressOutreach";
import AdminWriterEmail from "./AdminWriterEmail";

const BLUE = "#0b4f9c";
const MUTED = "#6b7585";
const TEAMS = [...NFL_TEAM_ABBRS].sort((a, b) => NFL_TEAMS[a].localeCompare(NFL_TEAMS[b]));
const STATUSES = [["new", "Not contacted", "#eef2f8", "#3a4352"], ["sent", "Messaged", "#fff3d6", "#7a4b00"], ["replied", "Replied", "#e3efff", "#0b4f9c"], ["linked", "Linked to us", "#e7f6ec", "#1a7f37"], ["passed", "Not interested", "#f3f3f3", "#6b7585"]];
const input = { width: "100%", boxSizing: "border-box", border: "2px solid #d8dee8", borderRadius: 10, padding: "8px 12px", fontSize: 14, fontFamily: "inherit", background: "#fff", color: "#1d2430" };
const label = { display: "block", fontSize: 12, fontWeight: 900, color: MUTED };
const row = { background: "#fff", border: "1px solid #e3e8ef", borderRadius: 12, padding: "12px 14px" };
const btn = (primary) => ({ border: `2px solid ${primary ? BLUE : "#d8dee8"}`, background: primary ? BLUE : "#fff", color: primary ? "#fff" : BLUE, borderRadius: 999, padding: "7px 14px", fontWeight: 900, fontSize: 13, cursor: "pointer", textDecoration: "none", display: "inline-block" });
const grid = (min) => ({ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`, gap: 10 });
const day = (t) => (t?.toDate ? t.toDate().toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
const ms = (t) => t?.toMillis?.() || 0;

function Copy({ text, children }) {
  const [done, setDone] = useState(false);
  return <button type="button" style={btn(false)} onClick={() => navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1600); }, () => {})}>{done ? "Copied" : children}</button>;
}

const TeamSelect = ({ value, onChange, none = "National (no team)" }) => (
  <select value={value} onChange={(e) => onChange(e.target.value)} style={input}>
    <option value="">{none}</option>
    {TEAMS.map((t) => <option key={t} value={t}>{NFL_TEAMS[t]}</option>)}
  </select>
);

const BLANK = { name: "", outlet: "", team: "", email: "", handle: "", notes: "", link: "" };
function WriterFields({ w, set }) {
  const field = (k, l, more = {}) => <label style={label}>{l}<input value={w[k] || ""} onChange={(e) => set(k, e.target.value)} style={input} {...more} /></label>;
  return (
    <div style={grid(200)}>
      {field("name", "Name")}
      {field("outlet", "Outlet")}
      <label style={label}>Team<TeamSelect value={w.team || ""} onChange={(v) => set("team", v)} /></label>
      {field("email", "Email", { type: "email" })}
      {field("handle", "X or Instagram")}
      {field("link", "Article that linked to us", { type: "url", placeholder: "https://" })}
      <label style={{ ...label, gridColumn: "1 / -1" }}>Notes<textarea value={w.notes || ""} onChange={(e) => set("notes", e.target.value)} rows={2} style={{ ...input, resize: "vertical" }} /></label>
    </div>
  );
}

function Writers({ writers, run, onMessage }) {
  const [draft, setDraft] = useState(null);
  const [open, setOpen] = useState(null); // { id, ...fields }
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const pick = (w) => Object.fromEntries(Object.keys(BLANK).map((k) => [k, String(w[k] || "").trim()]));
  const add = () => run(async () => { await addDoc(collection(db, "pressWriters"), { ...pick(draft), status: "new", createdAt: serverTimestamp(), updatedAt: serverTimestamp() }); setDraft(null); });
  const save = () => run(async () => { await updateDoc(doc(db, "pressWriters", open.id), { ...pick(open), updatedAt: serverTimestamp() }); setOpen(null); });
  const needle = q.trim().toLowerCase();
  const shown = writers.filter((w) => (!status || w.status === status) && (!needle || `${w.name} ${w.outlet} ${NFL_TEAMS[w.team] || "national"}`.toLowerCase().includes(needle)));
  return (
    <>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        <button type="button" style={btn(true)} onClick={() => setDraft(draft ? null : BLANK)}>{draft ? "Close" : "Add a writer"}</button>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a name, outlet or team" aria-label="Find a writer" style={{ ...input, width: 260 }} />
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" style={{ ...input, width: 190 }}>
          <option value="">Everyone ({writers.length})</option>
          {STATUSES.map(([k, l]) => <option key={k} value={k}>{l} ({writers.filter((w) => w.status === k).length})</option>)}
        </select>
      </div>
      {draft && (
        <div style={{ ...row, marginBottom: 12, borderColor: BLUE }}>
          <WriterFields w={draft} set={(k, v) => setDraft((d) => ({ ...d, [k]: v }))} />
          <button type="button" disabled={!draft.name.trim()} style={{ ...btn(true), marginTop: 10, opacity: draft.name.trim() ? 1 : 0.5 }} onClick={add}>Save writer</button>
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {shown.map((w) => {
          const st = STATUSES.find(([k]) => k === w.status) || STATUSES[0];
          const editing = open?.id === w.id;
          return (
            <div key={w.id} style={row}>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                  <b>{w.name}</b> <span style={{ color: MUTED, fontSize: 13 }}>{[w.outlet, NFL_TEAMS[w.team] || "National"].filter(Boolean).join(" · ")}</span>
                  <div style={{ color: MUTED, fontSize: 12 }}>
                    {[w.email, w.handle].filter(Boolean).join(" · ") || "No contact yet"}{w.sentAt ? ` · messaged ${day(w.sentAt)}` : ""}
                    {/^https?:\/\//.test(w.link || "") && <> · <a href={w.link} target="_blank" rel="noopener noreferrer">their article</a></>}
                  </div>
                </div>
                <select value={w.status || "new"} aria-label={`Status of ${w.name}`} onChange={(e) => { const v = e.target.value; run(() => updateDoc(doc(db, "pressWriters", w.id), { status: v, updatedAt: serverTimestamp(), ...(v === "sent" && !w.sentAt ? { sentAt: serverTimestamp() } : {}) })); }}
                  style={{ border: "none", borderRadius: 999, padding: "7px 12px", fontWeight: 900, fontSize: 13, background: st[2], color: st[3] }}>
                  {STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <button type="button" style={btn(true)} onClick={() => onMessage(w.id)}>Write message</button>
                <button type="button" style={btn(false)} onClick={() => setOpen(editing ? null : { ...w })}>{editing ? "Close" : "Edit"}</button>
              </div>
              {editing && (
                <div style={{ marginTop: 12 }}>
                  <WriterFields w={open} set={(k, v) => setOpen((o) => ({ ...o, [k]: v }))} />
                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                    <button type="button" style={btn(true)} onClick={save}>Save</button>
                    <button type="button" style={{ ...btn(false), color: "#b42318" }} onClick={() => { if (window.confirm(`Remove ${w.name} from the list?`)) run(() => deleteDoc(doc(db, "pressWriters", w.id))); }}>Remove</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {!shown.length && <div style={{ color: MUTED }}>{writers.length ? "No writer matches." : "No writers yet. Add the first one above."}</div>}
      </div>
    </>
  );
}

function Message({ writers, writerId, setWriterId, week, settings, saveSettings, run }) {
  const saved = writers.find((w) => w.id === writerId) || null;
  const [team, setTeam] = useState("NYJ");
  const w = useMemo(() => saved || { team }, [saved, team]);
  const [kind, setKind] = useState("");
  const key = kind || templateFor(w);
  const [edit, setEdit] = useState(null); // { key, subject, body, signature } while the wording is being changed
  const tpl = useMemo(() => edit || { ...TEMPLATES[key], ...(settings.templates?.[key] || {}) }, [edit, key, settings]);
  const signature = edit ? edit.signature : settings.signature || DEFAULT_SIGNATURE;
  const filled = useMemo(() => fillTemplate(tpl, w, week, signature), [tpl, w, week, signature]);
  // What's shown can be changed for this one message; a new writer, wording or week starts it over.
  const [mine, setMine] = useState(filled);
  useEffect(() => { setMine(filled); }, [filled.subject, filled.body]); // eslint-disable-line react-hooks/exhaustive-deps
  const isDm = key === "dm";
  const unsigned = !isDm && mine.body.includes("[Your name]");
  const sent = () => run(() => updateDoc(doc(db, "pressWriters", saved.id), { status: ["replied", "linked"].includes(saved.status) ? saved.status : "sent", sentAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  return (
    <div style={{ display: "grid", gap: 14, maxWidth: 820 }}>
      <div style={grid(220)}>
        <label style={label}>Writer
          <select value={saved ? writerId : ""} onChange={(e) => { setWriterId(e.target.value); setKind(""); setEdit(null); }} style={input}>
            <option value="">Someone not on the list</option>
            {writers.map((x) => <option key={x.id} value={x.id}>{x.name}{x.outlet ? `, ${x.outlet}` : ""}</option>)}
          </select>
        </label>
        {!saved && <label style={label}>Team<TeamSelect value={team} onChange={(v) => { setTeam(v); setKind(""); setEdit(null); }} /></label>}
        <label style={label}>Message
          <select value={key} onChange={(e) => { setKind(e.target.value); setEdit(null); }} style={input}>
            {Object.entries(TEMPLATES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
          </select>
        </label>
      </div>
      {edit && (
        <div style={{ ...row, borderColor: "#f2b632", background: "#fffaf0", display: "grid", gap: 10 }}>
          <b>Change the wording for every &ldquo;{TEMPLATES[key].label}&rdquo;</b>
          {!isDm && <label style={label}>Subject<input value={edit.subject} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} style={input} /></label>}
          <label style={label}>Message<textarea rows={14} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} style={{ ...input, resize: "vertical", lineHeight: 1.55 }} /></label>
          <label style={label}>Your signature (used in every email)<textarea rows={3} value={edit.signature} onChange={(e) => setEdit({ ...edit, signature: e.target.value })} style={{ ...input, resize: "vertical" }} /></label>
          <div style={{ fontSize: 12, color: MUTED }}>These fill in by themselves: {PLACEHOLDERS.join("  ")}</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" style={btn(true)} onClick={() => saveSettings({ signature: edit.signature, templates: { ...(settings.templates || {}), [key]: { subject: edit.subject, body: edit.body } } }).then((ok) => { if (ok) setEdit(null); })}>Save wording</button>
            <button type="button" style={btn(false)} onClick={() => setEdit({ ...edit, subject: TEMPLATES[key].subject, body: TEMPLATES[key].body })}>Back to the original</button>
            <button type="button" style={btn(false)} onClick={() => setEdit(null)}>Cancel</button>
          </div>
        </div>
      )}
      {!week?.week && <div style={{ color: MUTED }}>{week ? "This week's mock isn't up, so there's no number from this week in the message." : "Loading this week's numbers…"}</div>}
      <div style={{ ...row, display: "grid", gap: 10 }}>
        {!isDm && <label style={label}>Subject<input value={mine.subject} onChange={(e) => setMine({ ...mine, subject: e.target.value })} style={input} /></label>}
        <label style={label}>Message{isDm ? ` (${mine.body.length} characters)` : ""}<textarea rows={isDm ? 7 : 20} value={mine.body} onChange={(e) => setMine({ ...mine, body: e.target.value })} style={{ ...input, resize: "vertical", lineHeight: 1.55 }} /></label>
        {unsigned && <div style={{ color: "#b42318", fontWeight: 800, fontSize: 13 }}>Add your name first: use &ldquo;Change the wording&rdquo; to set your signature once.</div>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {!isDm && <a style={btn(true)} href={`mailto:${encodeURIComponent(saved?.email || "")}?subject=${encodeURIComponent(mine.subject)}&body=${encodeURIComponent(mine.body.replace(/\n/g, "\r\n"))}`}>Open in email</a>}
          {!isDm && <Copy text={mine.subject}>Copy subject</Copy>}
          <Copy text={mine.body}>Copy message</Copy>
          {saved && <button type="button" style={btn(false)} onClick={sent}>Mark as messaged</button>}
          {!edit && <button type="button" style={btn(false)} onClick={() => setEdit({ subject: tpl.subject, body: tpl.body, signature })}>Change the wording</button>}
        </div>
        <div style={{ fontSize: 12, color: MUTED }}>
          {saved ? `Their link is their own (${kitUrl(saved).split("?")[1] || ""}), so their visits and copies show up under it in Google Analytics.${saved.sentAt ? ` Last messaged ${day(saved.sentAt)}.` : ""}` : "Add the writer to the list to give them their own tracked link."}
        </div>
      </div>
    </div>
  );
}

function Questions({ requests, run, writers }) {
  const [done, setDone] = useState(false);
  const list = requests.filter((r) => (r.status === "done") === done);
  const known = (r) => writers.some((w) => w.email && w.email.toLowerCase() === String(r.email).toLowerCase());
  return (
    <>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        {[[false, "Open"], [true, "Answered"]].map(([v, l]) => <button key={l} type="button" aria-pressed={done === v} style={btn(done === v)} onClick={() => setDone(v)}>{l} ({requests.filter((r) => (r.status === "done") === v).length})</button>)}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {list.map((r) => (
          <div key={r.id} style={row}>
            <b>{r.name}</b> <span style={{ color: MUTED, fontSize: 13 }}>{[r.outlet, NFL_TEAMS[r.team], r.email, day(r.createdAt)].filter(Boolean).join(" · ")}</span>
            <p style={{ margin: "6px 0 10px", whiteSpace: "pre-wrap", lineHeight: 1.55, overflowWrap: "anywhere" }}>{r.question}</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <a style={btn(true)} href={`mailto:${encodeURIComponent(r.email)}?subject=${encodeURIComponent("Your question for We-Draft.com")}&body=${encodeURIComponent(`Hi ${String(r.name).split(/\s+/)[0]},\r\n\r\n\r\n\r\nYou asked:\r\n${r.question}`)}`}>Reply by email</a>
              <button type="button" style={btn(false)} onClick={() => run(() => updateDoc(doc(db, "pressRequests", r.id), { status: r.status === "done" ? "open" : "done" }))}>{r.status === "done" ? "Reopen" : "Mark answered"}</button>
              {!known(r) && <button type="button" style={btn(false)} onClick={() => run(() => addDoc(collection(db, "pressWriters"), { ...BLANK, name: r.name, outlet: r.outlet || "", team: NFL_TEAMS[r.team] ? r.team : "", email: r.email, status: "replied", notes: "Asked a question on /press", createdAt: serverTimestamp(), updatedAt: serverTimestamp() }))}>Add to writers</button>}
              <button type="button" style={{ ...btn(false), color: "#b42318" }} onClick={() => { if (window.confirm(`Delete the question from ${r.name}?`)) run(() => deleteDoc(doc(db, "pressRequests", r.id))); }}>Delete</button>
            </div>
          </div>
        ))}
        {!list.length && <div style={{ color: MUTED }}>{done ? "Nothing answered yet." : "No open questions."}</div>}
      </div>
    </>
  );
}

function TeamPages() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ ...row, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <b style={{ flex: "1 1 200px" }}>Press home and trends</b>
        <a style={btn(false)} href="/press" target="_blank" rel="noreferrer">Open home</a>
        <a style={btn(false)} href="/press/trends" target="_blank" rel="noreferrer">Open trends</a>
      </div>
      {TEAMS.map((t) => (
        <div key={t} style={{ ...row, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <b style={{ flex: "1 1 200px" }}>{NFL_TEAMS[t]}</b>
          <a style={btn(false)} href={`/press/${t.toLowerCase()}`} target="_blank" rel="noreferrer">Open</a>
          <Copy text={kitUrl({ team: t })}>Copy link</Copy>
          {EMBEDS.map(([k, l]) => <Copy key={k} text={embedCode(t, k)}>{`Embed: ${l.toLowerCase()}`}</Copy>)}
        </div>
      ))}
    </div>
  );
}

export default function AdminPress() {
  const [tab, setTab] = useState("writers");
  const [data, setData] = useState(null); // { writers, requests, settings }
  const [week, setWeek] = useState(null);
  const [error, setError] = useState("");
  const [writerId, setWriterId] = useState("");
  const load = useCallback(async () => {
    const [w, r, s] = await Promise.all([getDocs(collection(db, "pressWriters")), getDocs(collection(db, "pressRequests")), getDoc(doc(db, "pressSettings", "outreach"))]);
    const rows = (x) => x.docs.map((d) => ({ id: d.id, ...d.data() }));
    setData({ writers: rows(w).sort((a, b) => String(a.name).localeCompare(String(b.name))), requests: rows(r).sort((a, b) => ms(b.createdAt) - ms(a.createdAt)), settings: s.exists() ? s.data() : {} });
  }, []);
  const fail = (e) => setError(e?.code === "permission-denied" ? "The database rules for this tab aren't live yet. They go up with the next ship; until then the message and team pages work, but nothing can be saved." : `That didn't save: ${e?.message || e}`);
  useEffect(() => { load().catch((e) => { setData({ writers: [], requests: [], settings: {} }); fail(e); }); }, [load]);
  useEffect(() => { loadPressWeek(db).then(setWeek, () => setWeek({ week: null })); }, []);
  // Every change: do it, then read the lists again. → whether it worked.
  const run = async (fn) => { setError(""); try { await fn(); await load(); return true; } catch (e) { fail(e); return false; } };
  if (!data) return <div style={{ padding: 30, color: MUTED }}>Loading…</div>;
  const openQs = data.requests.filter((r) => r.status !== "done").length;
  const tabs = [["writers", "Writers"], ["message", "Message"], ["questions", `Questions${openQs ? ` (${openQs})` : ""}`], ["email", "Weekly email"], ["pages", "Team pages"]];
  return (
    <div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14, paddingBottom: 12, borderBottom: "1px solid #e3e8ef" }}>
        {tabs.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} style={btn(tab === k)} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {error && <div role="alert" style={{ background: "#fdecea", color: "#8a1c12", borderRadius: 10, padding: "10px 14px", marginBottom: 12, fontWeight: 700, fontSize: 14 }}>{error}</div>}
      {tab === "writers" && <Writers writers={data.writers} run={run} onMessage={(id) => { setWriterId(id); setTab("message"); }} />}
      {tab === "message" && <Message key={writerId} writers={data.writers} writerId={writerId} setWriterId={setWriterId} week={week} settings={data.settings} run={run} saveSettings={(x) => run(() => setDoc(doc(db, "pressSettings", "outreach"), { ...x, updatedAt: serverTimestamp() }))} />}
      {tab === "questions" && <Questions requests={data.requests} writers={data.writers} run={run} />}
      {tab === "email" && <AdminWriterEmail />}
      {tab === "pages" && <TeamPages />}
    </div>
  );
}
