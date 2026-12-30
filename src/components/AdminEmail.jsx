// Admin → Email: write and send an email from one of our Google
// Workspace addresses (user, 2026-12-30). Sent mail also lands in that
// address's Gmail Sent folder; replies come to its inbox.
// Data: api/email.js → server/gmail.js.
import { useCallback, useEffect, useRef, useState } from "react";
import { auth } from "../firebase";

const BLUE = "#0055a5";
const INK = "#1b2533";
const SUB = "#667085";
const LINE = "#e6ebf2";
const BODY = "Arial, sans-serif";
const STATUS = { sent: ["Sent", "#1a7f37"], failed: ["Not sent", "#b42318"], unknown: ["Check Sent folder", "#8a6d00"], sending: ["Sending", SUB] };

const card = { background: "#fff", borderRadius: 14, border: `1px solid ${LINE}`, boxShadow: "0 4px 16px rgba(15,27,45,.06)", padding: 20, marginBottom: 18 };
const input = { width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 15, fontFamily: BODY, color: INK, border: "1px solid #cfd7e3", borderRadius: 8, background: "#fff" };
const heading = { fontSize: 18, fontWeight: 900, color: INK, margin: "0 0 12px" };

const newId = () => window.crypto.randomUUID();
const EMPTY = { to: "", cc: "", bcc: "", subject: "", text: "" };

async function call(options = {}) {
  const t = await auth.currentUser?.getIdToken();
  const r = await fetch("/api/email", { ...options, headers: { "Content-Type": "application/json", Authorization: `Bearer ${t || ""}` } });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data) throw Object.assign(new Error(data?.error || `Request failed (${r.status}).`), { status: data?.status });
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

export default function AdminEmail() {
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [from, setFrom] = useState("");
  const [mail, setMail] = useState(EMPTY);
  const [showCc, setShowCc] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null); // { ok, text }
  const id = useRef(newId()); // one per email (api/email.js never sends an id twice)

  const load = useCallback(() => call().then(
    (d) => { setInfo(d); setLoadError(""); setFrom((f) => f || d.senders[0]?.email || ""); },
    (e) => setLoadError(e.message),
  ), []);
  useEffect(() => { load(); }, [load]);

  const set = (k) => (e) => { const v = e.target.value; setMail((m) => ({ ...m, [k]: v })); };
  const ready = info?.hasKey && info.senders.length > 0;
  const canSend = ready && !busy && from && mail.to.trim() && mail.subject.trim() && mail.text.trim();

  const send = async (e) => {
    e.preventDefault();
    if (!canSend) return;
    setBusy(true);
    setNote(null);
    try {
      await call({ method: "POST", body: JSON.stringify({ id: id.current, from, ...mail }) });
      setNote({ ok: true, text: `Sent to ${mail.to.trim()}.` });
      setMail(EMPTY);
      id.current = newId();
    } catch (err) {
      setNote({ ok: false, text: err.message });
      // Definitely didn't go out: the next try is a new email.
      if (err.status === "failed") id.current = newId();
    }
    setBusy(false);
    load();
  };

  if (loadError && !info) return <div style={{ ...card, color: "#b42318", fontFamily: BODY }}>Couldn't load email: {loadError}</div>;
  if (!info) return <div style={{ ...card, color: SUB, fontFamily: BODY }}>Loading…</div>;

  return (
    <div style={{ maxWidth: 820 }}>
      {!ready && (
        <div role="status" style={{ ...card, background: "#fff8e6", borderColor: "#f0d28a", fontFamily: BODY, fontSize: 14, color: INK, lineHeight: 1.5 }}>
          <b>Email isn't connected yet.</b> Missing: {[!info.hasKey && "GMAIL_SERVICE_ACCOUNT_KEY", !info.senders.length && "GMAIL_SENDERS"].filter(Boolean).join(" and ")}.
        </div>
      )}
      <form onSubmit={send} style={card}>
        <h2 style={heading}>New email</h2>
        <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <Field label="From">
            <select value={from} onChange={(e) => setFrom(e.target.value)} style={input}>
              {info.senders.map((s) => <option key={s.email} value={s.email}>{s.name ? `${s.name} (${s.email})` : s.email}</option>)}
            </select>
          </Field>
          <Field label="To (separate addresses with commas)"><input value={mail.to} onChange={set("to")} style={input} autoComplete="off" /></Field>
          {showCc ? (
            <>
              <Field label="Cc"><input value={mail.cc} onChange={set("cc")} style={input} autoComplete="off" /></Field>
              <Field label="Bcc"><input value={mail.bcc} onChange={set("bcc")} style={input} autoComplete="off" /></Field>
            </>
          ) : (
            <button type="button" onClick={() => setShowCc(true)} style={{ background: "none", border: 0, padding: 0, marginBottom: 12, color: BLUE, fontWeight: 900, fontSize: 13, cursor: "pointer" }}>Add Cc / Bcc</button>
          )}
          <Field label="Subject"><input value={mail.subject} onChange={set("subject")} maxLength={250} style={input} /></Field>
          <Field label="Message"><textarea value={mail.text} onChange={set("text")} rows={12} style={{ ...input, resize: "vertical", lineHeight: 1.5 }} /></Field>
        </fieldset>
        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <button type="submit" disabled={!canSend} style={{ padding: "11px 26px", fontWeight: 900, fontSize: 14, border: 0, borderRadius: 8, background: BLUE, color: "#fff", cursor: canSend ? "pointer" : "default", opacity: canSend ? 1 : 0.45 }}>{busy ? "Sending…" : "Send"}</button>
          {note && <span role={note.ok ? "status" : "alert"} style={{ fontFamily: BODY, fontSize: 14, color: note.ok ? "#1a7f37" : "#b42318", flex: "1 1 240px" }}>{note.text}</span>}
        </div>
      </form>
      <div style={card}>
        <h2 style={heading}>Recent emails</h2>
        {!info.recent.length && <div style={{ fontFamily: BODY, fontSize: 14, color: SUB }}>Nothing sent from here yet.</div>}
        {info.recent.map((m) => {
          const [label, color] = STATUS[m.status] || STATUS.sending;
          return (
            <div key={m.id} style={{ padding: "10px 0", borderTop: `1px solid ${LINE}`, fontFamily: BODY, fontSize: 14, color: INK, overflowWrap: "anywhere" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <b>{m.subject}</b>
                <span style={{ color, fontWeight: 700, fontSize: 13, flexShrink: 0 }}>{label}</span>
              </div>
              <div style={{ color: SUB, fontSize: 13, marginTop: 2 }}>
                To {[...(m.to || []), ...(m.cc || []), ...(m.bcc || [])].join(", ")} · from {m.from}{m.at ? ` · ${new Date(m.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : ""}
              </div>
              {m.error && <div style={{ color, fontSize: 13, marginTop: 2 }}>{m.error}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
