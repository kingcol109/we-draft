// Admin → Email: the weekly email (user, 2026-12-30) — write an issue, see
// it, test it, schedule it for a Tuesday, watch it go out.
// Data: api/weekly-email.js → server/weeklyEmail. The preview is the very
// message that's sent (utils/weeklyEmail.js).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { auth } from "../firebase";
import { BLOCKS, easternDate, easternMs, issueProblems, nextTuesdays, renderWeekly } from "../utils/weeklyEmail";

const BLUE = "#0055a5", INK = "#1b2533", SUB = "#667085", LINE = "#e6ebf2", RED = "#b42318", GREEN = "#1a7f37";
const BODY = "Arial, sans-serif";
const card = { background: "#fff", borderRadius: 14, border: `1px solid ${LINE}`, boxShadow: "0 4px 16px rgba(15,27,45,.06)", padding: 20, marginBottom: 18, fontFamily: BODY, color: INK };
const input = { width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 15, fontFamily: BODY, color: INK, border: "1px solid #cfd7e3", borderRadius: 8, background: "#fff" };
const heading = { fontSize: 18, fontWeight: 900, margin: 0 };
const btn = (kind = "plain", off = false) => ({ padding: "10px 16px", borderRadius: 8, fontFamily: BODY, fontWeight: 900, fontSize: 14, cursor: off ? "default" : "pointer", opacity: off ? 0.45 : 1, ...(kind === "main" ? { background: BLUE, color: "#fff", border: `1px solid ${BLUE}` } : { background: "#fff", color: kind === "danger" ? RED : BLUE, border: "1px solid #cfd7e3" }) });
const small = { background: "none", border: 0, padding: "6px 8px", color: BLUE, fontWeight: 900, fontSize: 13, fontFamily: BODY, cursor: "pointer" };
const STATUS = { draft: ["Draft", SUB], scheduled: ["Scheduled", BLUE], sending: ["Sending", "#8a6d00"], sent: ["Sent", GREEN], stopped: ["Stopped", RED] };
const when = (ms) => (ms ? new Date(ms).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) + " ET" : "");
const people = (n) => `${n.toLocaleString("en-US")} ${n === 1 ? "person" : "people"}`;

async function call(body, query = "") {
  const t = await auth.currentUser?.getIdToken();
  const r = await fetch(`/api/weekly-email${query}`, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", Authorization: `Bearer ${t || ""}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data) throw new Error(data?.error || (r.status === 404 || r.ok ? "The email server isn't running here. Restart npm start, or use the live site." : `Request failed (${r.status}).`));
  return data;
}

function Field({ label, children }) {
  return (
    <label style={{ display: "block", marginBottom: 12 }}>
      <span style={{ display: "block", fontSize: 12, fontWeight: 900, color: SUB, marginBottom: 4 }}>{label}</span>
      {children}
    </label>
  );
}
const Note = ({ note }) => (note ? <div role={note.ok ? "status" : "alert"} style={{ marginTop: 12, fontSize: 14, color: note.ok ? GREEN : RED }}>{note.text}</div> : null);

function Settings({ info, onSaved }) {
  const { settings } = info;
  const [address, setAddress] = useState(settings.address);
  const [from, setFrom] = useState(settings.from?.email || "");
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setNote(null);
    try { await call({ action: "settings", address, from }); setNote({ ok: true, text: "Saved." }); onSaved(); } catch (err) { setNote({ text: err.message }); }
    setBusy(false);
  };
  return (
    <form onSubmit={save} style={{ borderTop: `1px solid ${LINE}`, marginTop: 16, paddingTop: 16 }}>
      <Field label="Sent from">
        <select value={from} onChange={(e) => setFrom(e.target.value)} style={input}>
          {!settings.senders.length && <option value="">No addresses set up</option>}
          {settings.senders.map((s) => <option key={s.email} value={s.email}>{s.name ? `${s.name} (${s.email})` : s.email}</option>)}
        </select>
      </Field>
      <Field label="Mailing address, shown at the bottom of every issue (required by US law; a PO box is fine)"><input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} style={input} placeholder="PO Box 123, City, ST 12345" /></Field>
      <button type="submit" disabled={busy || !from} style={btn("plain", busy || !from)}>{busy ? "Saving…" : "Save settings"}</button>
      <Note note={note} />
    </form>
  );
}

function BlockRow({ b, i, last, onChange, onMove, onRemove, locked }) {
  const [label, fields] = BLOCKS[b.type];
  return (
    <div style={{ border: `1px solid ${LINE}`, borderRadius: 10, padding: 12, marginBottom: 10, background: b.off ? "#f6f7f9" : "#fff" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: Object.keys(fields).length && !b.off ? 8 : 0 }}>
        <b style={{ fontSize: 14, flex: 1, color: b.off ? SUB : INK }}>{label}{b.off ? " (left out)" : ""}</b>
        {!locked && (
          <>
            <button type="button" style={small} disabled={i === 0} aria-label={`Move ${label} up`} onClick={() => onMove(-1)}>↑</button>
            <button type="button" style={small} disabled={last} aria-label={`Move ${label} down`} onClick={() => onMove(1)}>↓</button>
            <button type="button" style={small} onClick={() => onChange({ off: !b.off })}>{b.off ? "Include" : "Leave out"}</button>
            <button type="button" style={{ ...small, color: RED }} onClick={onRemove}>Remove</button>
          </>
        )}
      </div>
      {!b.off && Object.entries(fields).map(([k, [hint, max, kind]]) => (kind === "long"
        ? <textarea key={k} value={b[k]} maxLength={max} rows={6} aria-label={hint} placeholder={hint} onChange={(e) => onChange({ [k]: e.target.value })} style={{ ...input, resize: "vertical", lineHeight: 1.5 }} />
        : <input key={k} value={b[k]} maxLength={max} aria-label={hint} placeholder={hint} onChange={(e) => onChange({ [k]: e.target.value })} style={{ ...input, marginBottom: 6 }} />))}
    </div>
  );
}

function Editor({ id, info, onClose, onChanged }) {
  const [issue, setIssue] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState("");
  const [phone, setPhone] = useState(false);
  const [confirm, setConfirm] = useState(""); // "send" | "delete"
  const [testTo, setTestTo] = useState(auth.currentUser?.email || "");
  const tuesdays = useMemo(() => nextTuesdays(Date.now()), []);
  const [day, setDay] = useState(tuesdays.find((d) => easternMs(d, "10:00") > Date.now()));
  const [time, setTime] = useState("10:00");
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(async () => {
    const d = await call(null, `?issue=${encodeURIComponent(id)}`);
    if (alive.current) { setIssue(d.issue); setDirty(false); }
    return d.issue;
  }, [id]);
  useEffect(() => { load().catch((e) => alive.current && setNote({ text: e.message })); }, [load]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const draft = issue?.status === "draft";
  const problems = issue ? issueProblems(issue) : [];
  const preview = useMemo(() => (issue ? renderWeekly(issue, { address: info.settings.address, campaign: easternDate(issue.sendAt || Date.now()) }) : null), [issue, info.settings.address]);
  const edit = (patch) => { setIssue((x) => ({ ...x, ...patch })); setDirty(true); setNote(null); };
  const blocks = issue?.blocks || [];
  const move = (i, by) => { const l = [...blocks]; [l[i], l[i + by]] = [l[i + by], l[i]]; edit({ blocks: l }); };
  const add = (type) => edit({ blocks: [...blocks, { id: window.crypto.randomUUID().slice(0, 8), type, off: false, ...Object.fromEntries(Object.keys(BLOCKS[type][1]).map((k) => [k, ""])) }] });

  const save = async () => {
    if (!dirty) return issue.rev;
    const { rev } = await call({ action: "save", id, rev: issue.rev, issue });
    if (alive.current) { setIssue((x) => ({ ...x, rev })); setDirty(false); }
    return rev;
  };
  // Saves first, so what's on screen is what's tested, scheduled or sent.
  const act = async (name, fn, done) => {
    setBusy(name); setNote(null); setConfirm("");
    try { await fn(); if (alive.current && done) setNote({ ok: true, text: done }); } catch (e) { if (alive.current) setNote({ text: e.message }); }
    if (alive.current) setBusy("");
    onChanged();
  };
  const sendAll = () => act("send", async () => {
    const action = { action: "send", id, rev: await save() };
    let x;
    try { await call(action); } finally { x = await load(); }
    // A long list goes in stretches; keep it going while this is open.
    for (let i = 0; x.status === "sending" && !x.note && i < 60 && alive.current; i += 1) { await call({ action: "continue", id }); x = await load(); }
  });

  if (!issue) return <div style={card}>{note ? <Note note={note} /> : "Loading…"} <button type="button" style={small} onClick={onClose}>Back</button></div>;
  const [label, color] = STATUS[issue.status] || STATUS.draft;
  const c = issue.counts;
  const noAddress = !info.settings.address;
  return (
    <div style={card}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
        <button type="button" style={{ ...small, paddingLeft: 0 }} onClick={() => { if (!dirty || window.confirm("Leave without saving your changes?")) onClose(); }}>← All issues</button>
        <h2 style={{ ...heading, flex: 1 }}>{issue.subject || "New issue"}</h2>
        <b style={{ color, fontSize: 14 }}>{label}{issue.status === "scheduled" ? ` for ${when(issue.sendAt)}` : ""}</b>
      </div>
      {issue.note && <div role="status" style={{ background: "#fff8e6", border: "1px solid #f0d28a", borderRadius: 8, padding: "10px 12px", fontSize: 14, marginBottom: 14 }}>{issue.note}</div>}
      {c && <div style={{ fontSize: 14, marginBottom: 14 }}>Sent to {people(c.sent)}{c.failed ? `, ${c.failed} didn't go out` : ""}{c.unknown ? `, ${c.unknown} unclear (not retried, so nobody gets it twice)` : ""}. {issue.unsubs || 0} unsubscribed from it.</div>}

      {draft && (
        <fieldset disabled={!!busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <Field label="Subject"><input value={issue.subject} maxLength={150} onChange={(e) => edit({ subject: e.target.value })} style={input} /></Field>
          <Field label="Preview line, shown after the subject in the inbox (optional)"><input value={issue.preheader} maxLength={200} onChange={(e) => edit({ preheader: e.target.value })} style={input} /></Field>
          {blocks.map((b, i) => <BlockRow key={b.id} b={b} i={i} last={i === blocks.length - 1} onChange={(p) => edit({ blocks: blocks.map((x) => (x.id === b.id ? { ...x, ...p } : x)) })} onMove={(by) => move(i, by)} onRemove={() => edit({ blocks: blocks.filter((x) => x.id !== b.id) })} />)}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 14 }}>
            <span style={{ fontSize: 13, fontWeight: 900, color: SUB }}>Add</span>
            {Object.entries(BLOCKS).map(([type, [name]]) => <button key={type} type="button" style={btn()} onClick={() => add(type)}>{name}</button>)}
          </div>
          <button type="button" style={btn("main", !dirty)} disabled={!dirty} onClick={() => act("save", save, "Saved.")}>{busy === "save" ? "Saving…" : dirty ? "Save draft" : "Saved"}</button>
        </fieldset>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "20px 0 8px" }}>
        <h3 style={{ fontSize: 15, fontWeight: 900, margin: 0, flex: 1 }}>Preview</h3>
        {[["Desktop", false], ["Phone", true]].map(([name, v]) => <button key={name} type="button" aria-pressed={phone === v} style={btn(phone === v ? "main" : "plain")} onClick={() => setPhone(v)}>{name}</button>)}
      </div>
      <iframe title="Email preview" sandbox="" srcDoc={preview.html} style={{ display: "block", width: phone ? 375 : "100%", maxWidth: "100%", height: 620, margin: "0 auto", border: `1px solid ${LINE}`, borderRadius: 10, background: "#eef1f5" }} />

      <fieldset disabled={!!busy} style={{ border: 0, padding: 0, margin: "20px 0 0", minWidth: 0 }}>
        <Field label="Send a test to">
          <span style={{ display: "flex", gap: 8 }}>
            <input type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} style={input} />
            <button type="button" style={{ ...btn("plain", !testTo), whiteSpace: "nowrap" }} disabled={!testTo} onClick={() => act("test", async () => { await save(); await call({ action: "test", id, to: testTo.trim() }); }, `Test sent to ${testTo.trim()}.`)}>{busy === "test" ? "Sending…" : "Send test"}</button>
          </span>
        </Field>

        {draft && (
          <>
            {(problems.length > 0 || noAddress) && (
              <div style={{ fontSize: 14, color: "#7a5200", marginBottom: 12, lineHeight: 1.5 }}><b>Before it can go out:</b> {[noAddress && "Add the mailing address in Settings.", ...problems].filter(Boolean).join(" ")}</div>
            )}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <select aria-label="Tuesday" value={day} onChange={(e) => setDay(e.target.value)} style={{ ...input, width: "auto" }}>{tuesdays.map((d) => <option key={d} value={d}>{new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}</option>)}</select>
              <input aria-label="Time, Eastern" type="time" step={600} value={time} onChange={(e) => setTime(e.target.value)} style={{ ...input, width: "auto" }} /><span style={{ fontSize: 13, color: SUB }}>ET</span>
              <button type="button" style={btn("main", problems.length > 0 || noAddress || !time)} disabled={problems.length > 0 || noAddress || !time} onClick={() => act("schedule", async () => { const rev = await save(); await call({ action: "schedule", id, rev, at: easternMs(day, time) }); await load(); }, "Scheduled.")}>{busy === "schedule" ? "Scheduling…" : "Approve and schedule"}</button>
              <button type="button" style={btn("plain", problems.length > 0 || noAddress)} disabled={problems.length > 0 || noAddress} onClick={() => setConfirm("send")}>Send now…</button>
              <button type="button" style={btn("danger")} onClick={() => setConfirm("delete")}>Delete…</button>
            </div>
          </>
        )}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {issue.status === "scheduled" && <button type="button" style={btn()} onClick={() => act("un", async () => { await call({ action: "unschedule", id }); await load(); }, "Back to a draft. It won't go out until you schedule it again.")}>Unschedule and edit</button>}
          {issue.status === "stopped" && <button type="button" style={btn("main")} onClick={() => setConfirm("send")}>{c ? "Send to the rest…" : "Send now…"}</button>}
          {issue.status === "stopped" && !c && <button type="button" style={btn()} onClick={() => act("un", async () => { await call({ action: "unschedule", id }); await load(); }, "Back to a draft.")}>Edit</button>}
          {issue.status === "sending" && !busy && <button type="button" style={btn()} onClick={() => act("send", async () => { await call({ action: "continue", id }); await load(); })}>Keep sending</button>}
        </div>
      </fieldset>
      {(issue.status === "sending" || busy === "send") && (
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 12, fontSize: 14 }}>
          <span role="status">{busy === "send" ? "Sending. Keep this open until it finishes." : "This issue is going out."}</span>
          <button type="button" style={btn("danger")} onClick={() => call({ action: "stop", id }).then(load, (e) => setNote({ text: e.message }))}>Stop</button>
        </div>
      )}
      {confirm && (
        <div role="alertdialog" aria-label="Confirm" style={{ marginTop: 14, padding: 14, border: `1.5px solid ${confirm === "delete" ? RED : BLUE}`, borderRadius: 10, fontSize: 14 }}>
          <div style={{ marginBottom: 10 }}>{confirm === "delete" ? "Delete this draft? It can't be brought back." : `Send "${issue.subject}" now? ${people(info.audience)} signed up${c ? "; anyone who already got it is skipped" : ""}. This can't be undone.`}</div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" style={btn(confirm === "delete" ? "danger" : "main")} onClick={confirm === "delete" ? () => act("delete", async () => { await call({ action: "delete", id }); onClose(); }) : sendAll}>{confirm === "delete" ? "Delete draft" : "Send now"}</button>
            <button type="button" style={btn()} onClick={() => setConfirm("")}>Cancel</button>
          </div>
        </div>
      )}
      <Note note={note} />
    </div>
  );
}

export default function AdminWeeklyEmail() {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => call().then((d) => { setInfo(d); setError(""); }, (e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const create = async (copyOf) => {
    setBusy(true); setError("");
    try { const { id } = await call({ action: "create", copyOf }); setOpen(id); load(); } catch (e) { setError(e.message); }
    setBusy(false);
  };

  if (!info) return <div style={{ ...card, color: error ? RED : SUB, fontSize: 14 }}>{error ? `Couldn't load the weekly email: ${error}` : "Loading…"}</div>;
  if (open) return <Editor key={open} id={open} info={info} onClose={() => { setOpen(""); load(); }} onChanged={load} />;
  const { settings, provider } = info;
  return (
    <div style={card}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <h2 style={{ ...heading, flex: 1 }}>Weekly email</h2>
        <button type="button" aria-expanded={showSettings} style={btn()} onClick={() => setShowSettings(!showSettings)}>Settings</button>
        <button type="button" style={btn("main", busy)} disabled={busy} onClick={() => create()}>New issue</button>
      </div>
      <div style={{ fontSize: 14, color: SUB, marginTop: 6, lineHeight: 1.5 }}>
        Goes to {people(info.audience)}{settings.from ? ` from ${settings.from.email}` : ""} through {provider.name}. {info.usedToday.toLocaleString("en-US")} of {provider.dailyLimit.toLocaleString("en-US")} sent in the last 24 hours. Nothing goes out until you schedule or send it.
      </div>
      {(provider.problem || !settings.from || !settings.address) && <div role="status" style={{ marginTop: 12, background: "#fff8e6", border: "1px solid #f0d28a", borderRadius: 8, padding: "10px 12px", fontSize: 14 }}>{[provider.problem, !settings.from && "GMAIL_SENDERS has no address to send from.", !settings.address && "Add a mailing address in Settings before the first issue goes out. Drafts and tests work without it."].filter(Boolean).join(" ")}</div>}
      {error && <Note note={{ text: error }} />}
      {showSettings && <Settings info={info} onSaved={load} />}
      <div style={{ marginTop: 16 }}>
        {!info.issues.length && <div style={{ borderTop: `1px solid ${LINE}`, paddingTop: 12, color: SUB, fontSize: 14 }}>No issues yet.</div>}
        {info.issues.map((x) => {
          const [label, color] = STATUS[x.status] || STATUS.draft;
          return (
            <div key={x.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 12px", padding: "10px 0", borderTop: `1px solid ${LINE}` }}>
              <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                <button type="button" onClick={() => setOpen(x.id)} style={{ background: "none", border: 0, padding: 0, textAlign: "left", fontFamily: BODY, fontSize: 15, fontWeight: 900, color: INK, cursor: "pointer", overflowWrap: "anywhere" }}>{x.subject || "No subject yet"}</button>
                <div style={{ fontSize: 13, color: SUB }}>{x.status === "scheduled" ? when(x.sendAt) : x.sentAt ? when(x.sentAt) : `Edited ${when(x.updatedAt)}`}{x.counts ? `, ${people(x.counts.sent)}, ${x.unsubs || 0} unsubscribed` : ""}</div>
              </div>
              <b style={{ color, fontSize: 13 }}>{label}</b>
              <button type="button" style={small} disabled={busy} onClick={() => create(x.id)}>Duplicate</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
