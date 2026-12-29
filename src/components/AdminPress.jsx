// src/components/AdminPress.jsx
//
// Admin → Content → Press (user, 2026-12-27): everything behind the writers'
// pages (/press) in one place.
//   Writers       who to reach, their team, their X handle, and the tags:
//                 verified, reached out (utils/pressWriters.js, shared with
//                 the phone's Go → Press)
//   Message       the first message, filled in for a writer with this week's
//                 numbers; the wording is editable (pressSettings/outreach)
//   Questions     what writers asked from "Need a number we don't show?"
//                 (pressRequests, written by api/press-request.js)
//   Weekly email  AdminWriterEmail.jsx
//   Team pages    each team's page, embed code and link
// Nothing is sent from here: a message is copied and pasted into X.
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import { NFL_TEAMS, NFL_TEAM_ABBRS } from "../utils/coachHistory";
import { loadPressWeek, embedCode, EMBEDS } from "../utils/pressData";
import { TEMPLATES, DEFAULT_SIGNATURE, PLACEHOLDERS, fillTemplate, kitUrl, templateFor } from "../utils/pressOutreach";
import { FIELDS, OUTCOMES, SHOWS, addWriter, byTeam, filterWriters, findOnX, loadWriters, reachedOut, removeWriter, saveWriter, sentDay, setReached, setStatus, setVerified, teamLabel, xUrl } from "../utils/pressWriters";
import AdminWriterEmail from "./AdminWriterEmail";

const BLUE = "#0b4f9c";
const MUTED = "#6b7585";
const TEAMS = [...NFL_TEAM_ABBRS].sort((a, b) => NFL_TEAMS[a].localeCompare(NFL_TEAMS[b]));
const web = (u) => /^https?:\/\//.test(u || "");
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

const BLANK = { name: "", outlet: "", team: "", role: "", email: "", handle: "", notes: "", link: "" };
function WriterFields({ w, set }) {
  const field = (k, l, more = {}) => <label style={label}>{l}<input value={w[k] || ""} onChange={(e) => set(k, e.target.value)} style={input} {...more} /></label>;
  return (
    <div style={grid(200)}>
      {field("name", "Name")}
      {field("outlet", "Outlet")}
      <label style={label}>Team<TeamSelect value={w.team || ""} onChange={(v) => set("team", v)} /></label>
      {field("handle", "X handle", { placeholder: "@name or their X link" })}
      {field("role", "What they do")}
      {field("link", "Article that linked to us", { type: "url", placeholder: "https://" })}
      <label style={{ ...label, gridColumn: "1 / -1" }}>Notes<textarea value={w.notes || ""} onChange={(e) => set("notes", e.target.value)} rows={2} style={{ ...input, resize: "vertical" }} /></label>
    </div>
  );
}

// A tag that's tapped on or off.
const tag = (on, bg, ink) => ({ border: `2px solid ${on ? bg : "#d8dee8"}`, background: on ? bg : "#fff", color: on ? ink : MUTED, borderRadius: 999, padding: "6px 12px", fontWeight: 900, fontSize: 13, cursor: "pointer", whiteSpace: "nowrap" });

// change(fn): save one writer and put the result in the list.
function Writers({ writers, change, onMessage }) {
  const [draft, setDraft] = useState(null);
  const [open, setOpen] = useState(null); // { id, ...fields }
  const [f, setF] = useState({ q: "", team: "", show: "" });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  // Someone tagged stays where they are until the filters change, so a run of taps doesn't shift the list.
  const ids = useMemo(() => new Set(filterWriters(writers, f).map((w) => w.id)), [f, writers.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = writers.filter((w) => ids.has(w.id)).sort(byTeam);
  const n = (show) => filterWriters(writers, { show }).length;
  return (
    <>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        <button type="button" style={btn(true)} onClick={() => setDraft(draft ? null : BLANK)}>{draft ? "Close" : "Add a writer"}</button>
        <input value={f.q} onChange={(e) => set("q", e.target.value)} placeholder="Find a name, outlet or handle" aria-label="Find a writer" style={{ ...input, width: 240 }} />
        <select value={f.team} onChange={(e) => set("team", e.target.value)} aria-label="Team" style={{ ...input, width: 210 }}>
          <option value="">Every team</option>
          <option value="national">National</option>
          {TEAMS.map((t) => <option key={t} value={t}>{NFL_TEAMS[t]}</option>)}
        </select>
        <select value={f.show} onChange={(e) => set("show", e.target.value)} aria-label="Show" style={{ ...input, width: 200 }}>
          {SHOWS.map(([k, l]) => <option key={k} value={k}>{l} ({n(k)})</option>)}
        </select>
      </div>
      {draft && (
        <div style={{ ...row, marginBottom: 12, borderColor: BLUE }}>
          <WriterFields w={draft} set={(k, v) => setDraft((d) => ({ ...d, [k]: v }))} />
          <button type="button" disabled={!draft.name.trim()} style={{ ...btn(true), marginTop: 10, opacity: draft.name.trim() ? 1 : 0.5 }} onClick={() => change(() => addWriter(db, { ...draft, verified: true })).then((ok) => { if (ok) setDraft(null); })}>Save writer</button>
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {shown.map((w, i) => {
          const editing = open?.id === w.id;
          const reached = reachedOut(w);
          const x = xUrl(w);
          return (
            <Fragment key={w.id}>
              {(!i || teamLabel(shown[i - 1]) !== teamLabel(w)) && <h3 style={{ margin: i ? "14px 0 0" : 0, fontSize: 16 }}>{teamLabel(w)}</h3>}
              <div style={row}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                    <b>{w.name}</b> <span style={{ color: MUTED, fontSize: 13 }}>{[w.outlet, w.role].filter(Boolean).join(" · ")}</span>
                    <div style={{ color: MUTED, fontSize: 12 }}>
                      {x ? <a href={x} target="_blank" rel="noopener noreferrer">{w.handle}</a> : <a href={findOnX(w)} target="_blank" rel="noopener noreferrer">No X handle, search for it</a>}
                      {w.email ? ` · ${w.email}` : ""}
                      {web(w.source) && <> · <a href={w.source} target="_blank" rel="noopener noreferrer">where they were found</a></>}
                      {web(w.link) && <> · <a href={w.link} target="_blank" rel="noopener noreferrer">their article</a></>}
                    </div>
                    {w.notes && <div style={{ fontSize: 12, marginTop: 2, overflowWrap: "anywhere" }}>{w.notes}</div>}
                  </div>
                  <button type="button" aria-pressed={!!w.verified} style={tag(w.verified, "#e7f6ec", "#1a7f37")} onClick={() => change(() => setVerified(db, w, !w.verified))}>{w.verified ? "✓ Verified" : "Verify"}</button>
                  <button type="button" aria-pressed={reached} style={tag(reached, "#fff3d6", "#7a4b00")} onClick={() => { if (["replied", "linked", "passed"].includes(w.status) && !window.confirm(`Put ${w.name} back to not reached out?`)) return; change(() => setReached(db, w, !reached)); }}>{reached ? `✓ Reached out${w.sentAt ? ` ${sentDay(w)}` : ""}` : "Reached out"}</button>
                  {reached && <select value={w.status} aria-label={`What came of it with ${w.name}`} onChange={(e) => { const v = e.target.value; change(() => setStatus(db, w, v)); }} style={{ ...input, width: "auto", padding: "6px 10px", fontSize: 13, fontWeight: 800 }}>{OUTCOMES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
                  <button type="button" style={btn(true)} onClick={() => onMessage(w.id)}>Message</button>
                  <button type="button" style={btn(false)} onClick={() => setOpen(editing ? null : { ...w })}>{editing ? "Close" : "Edit"}</button>
                </div>
                {editing && (
                  <div style={{ marginTop: 12 }}>
                    <WriterFields w={open} set={(k, v) => setOpen((o) => ({ ...o, [k]: v }))} />
                    <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                      <button type="button" style={btn(true)} onClick={() => change(() => saveWriter(db, { ...w, ...Object.fromEntries(FIELDS.map((k) => [k, open[k]])) })).then((ok) => { if (ok) setOpen(null); })}>Save</button>
                      <button type="button" style={{ ...btn(false), color: "#b42318" }} onClick={() => { if (window.confirm(`Remove ${w.name} from the list?`)) change(async () => { await removeWriter(db, w); return { id: w.id, gone: true }; }); }}>Remove</button>
                    </div>
                  </div>
                )}
              </div>
            </Fragment>
          );
        })}
        {!shown.length && <div style={{ color: MUTED }}>{writers.length ? "No writer matches." : "No writers yet. Add the first one above."}</div>}
      </div>
    </>
  );
}

function Message({ writers, writerId, setWriterId, week, settings, saveSettings, change }) {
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
  // Emails (someone who asked a question) get a subject and a mail button; everyone else is a message on X.
  const byMail = !!saved?.email;
  const x = xUrl(saved);
  const signed = tpl.body.includes("{signature}");
  const unsigned = mine.body.includes("[Your name]");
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
          <label style={label}>Subject (emails only)<input value={edit.subject} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} style={input} /></label>
          <label style={label}>Message<textarea rows={14} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} style={{ ...input, resize: "vertical", lineHeight: 1.55 }} /></label>
          <label style={label}>Your signature<textarea rows={3} value={edit.signature} onChange={(e) => setEdit({ ...edit, signature: e.target.value })} style={{ ...input, resize: "vertical" }} /></label>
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
        {byMail && <label style={label}>Subject<input value={mine.subject} onChange={(e) => setMine({ ...mine, subject: e.target.value })} style={input} /></label>}
        <label style={label}>Message<textarea rows={signed ? 20 : 9} value={mine.body} onChange={(e) => setMine({ ...mine, body: e.target.value })} style={{ ...input, resize: "vertical", lineHeight: 1.55 }} /></label>
        {unsigned && <div style={{ color: "#b42318", fontWeight: 800, fontSize: 13 }}>Add your name first: use &ldquo;Change the wording&rdquo; to set your signature once.</div>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {byMail && <a style={btn(true)} href={`mailto:${encodeURIComponent(saved?.email || "")}?subject=${encodeURIComponent(mine.subject)}&body=${encodeURIComponent(mine.body.replace(/\n/g, "\r\n"))}`}>Open in email</a>}
          {byMail && <Copy text={mine.subject}>Copy subject</Copy>}
          <Copy text={mine.body}>Copy message</Copy>
          {x && <a style={btn(true)} href={x} target="_blank" rel="noopener noreferrer">Open {saved.handle} on X</a>}
          {saved && !x && <a style={btn(false)} href={findOnX(saved)} target="_blank" rel="noopener noreferrer">Find them on X</a>}
          {saved && <button type="button" aria-pressed={reachedOut(saved)} style={tag(reachedOut(saved), "#fff3d6", "#7a4b00")} disabled={reachedOut(saved)} onClick={() => change(() => setReached(db, saved, true))}>{reachedOut(saved) ? `✓ Reached out ${sentDay(saved)}` : "Reached out"}</button>}
          {!edit && <button type="button" style={btn(false)} onClick={() => setEdit({ subject: tpl.subject, body: tpl.body, signature })}>Change the wording</button>}
        </div>
        <div style={{ fontSize: 12, color: MUTED }}>
          {saved ? `Their link is their own (${kitUrl(saved).split("?")[1] || ""}), so their visits and copies show up under it in Google Analytics.` : "Add the writer to the list to give them their own tracked link."}
        </div>
      </div>
    </div>
  );
}

function Questions({ requests, run, change, writers }) {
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
              {!known(r) && <button type="button" style={btn(false)} onClick={() => change(() => addWriter(db, { name: r.name, outlet: r.outlet, team: NFL_TEAMS[r.team] ? r.team : "", email: r.email, notes: "Asked a question on /press" }, { status: "replied" }))}>Add to writers</button>}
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
    const [w, r, s] = await Promise.all([loadWriters(db), getDocs(collection(db, "pressRequests")), getDoc(doc(db, "pressSettings", "outreach"))]);
    const rows = (x) => x.docs.map((d) => ({ id: d.id, ...d.data() }));
    setData({ writers: w, requests: rows(r).sort((a, b) => ms(b.createdAt) - ms(a.createdAt)), settings: s.exists() ? s.data() : {} });
  }, []);
  const fail = (e) => setError(e?.code === "permission-denied" ? "The database rules for this tab aren't live yet. They go up with the next ship; until then the message and team pages work, but nothing can be saved." : `That didn't save: ${e?.message || e}`);
  useEffect(() => { load().catch((e) => { setData({ writers: [], requests: [], settings: {} }); fail(e); }); }, [load]);
  useEffect(() => { loadPressWeek(db).then(setWeek, () => setWeek({ week: null })); }, []);
  // Every change: do it, then read the lists again. → whether it worked.
  const run = async (fn) => { setError(""); try { await fn(); await load(); return true; } catch (e) { fail(e); return false; } };
  // One writer's change: save it, then put what came back in the list (the list isn't loaded again).
  const change = async (fn) => {
    setError("");
    try {
      const w = await fn();
      setData((d) => ({ ...d, writers: w.gone ? d.writers.filter((x) => x.id !== w.id) : d.writers.some((x) => x.id === w.id) ? d.writers.map((x) => (x.id === w.id ? w : x)) : [...d.writers, w].sort(byTeam) }));
      return true;
    } catch (e) { fail(e); return false; }
  };
  if (!data) return <div style={{ padding: 30, color: MUTED }}>Loading…</div>;
  const openQs = data.requests.filter((r) => r.status !== "done").length;
  const tabs = [["writers", "Writers"], ["message", "Message"], ["questions", `Questions${openQs ? ` (${openQs})` : ""}`], ["email", "Weekly email"], ["pages", "Team pages"]];
  return (
    <div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14, paddingBottom: 12, borderBottom: "1px solid #e3e8ef" }}>
        {tabs.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} style={btn(tab === k)} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {error && <div role="alert" style={{ background: "#fdecea", color: "#8a1c12", borderRadius: 10, padding: "10px 14px", marginBottom: 12, fontWeight: 700, fontSize: 14 }}>{error}</div>}
      {tab === "writers" && <Writers writers={data.writers} change={change} onMessage={(id) => { setWriterId(id); setTab("message"); }} />}
      {tab === "message" && <Message key={writerId} writers={data.writers} writerId={writerId} setWriterId={setWriterId} week={week} settings={data.settings} change={change} saveSettings={(x) => run(() => setDoc(doc(db, "pressSettings", "outreach"), { ...x, updatedAt: serverTimestamp() }))} />}
      {tab === "questions" && <Questions requests={data.requests} writers={data.writers} run={run} change={change} />}
      {tab === "email" && <AdminWriterEmail />}
      {tab === "pages" && <TeamPages />}
    </div>
  );
}
