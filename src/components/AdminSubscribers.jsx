// Admin → Email: who's signed up for the weekly email (utils/emailPrefs.js,
// collection emailPrefs — admins may read it all).
import { useCallback, useEffect, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../firebase";

const LINE = "#e6ebf2", SUB = "#667085", INK = "#1b2533", BLUE = "#0055a5";
const SOURCE = { signup: "Sign-up form", welcome: "New account screen", prompt: "Pop-up card", settings: "Settings", unsubscribe: "Unsubscribe link" };
const PAGE = 25;
const ms = (t) => t?.toMillis?.() || 0;

// Everyone's choice with its proof (when, where, whether the box came
// ticked), in the shape email services import. Keep it private.
function downloadCsv(rows) {
  const cell = (v) => { const s = String(v ?? ""); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
  const lines = [["email", "status", "confirmed", "chosen_at", "source", "pre_checked", "country"], ...rows.map((r) => [r.email, r.weekly ? "subscribed" : "unsubscribed", !!r.confirmed, ms(r.at) ? new Date(ms(r.at)).toISOString() : "", r.source, !!r.preChecked, r.country])];
  const url = URL.createObjectURL(new Blob([lines.map((l) => l.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `weekly-email-list-${new Date().toISOString().slice(0, 10)}.csv` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AdminSubscribers() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [shown, setShown] = useState(PAGE);
  const load = useCallback(() => {
    setError("");
    getDocs(collection(db, "emailPrefs")).then(
      (s) => setRows(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => ms(b.at) - ms(a.at))),
      (e) => { console.error("Subscribers:", e); setError(e.code === "permission-denied" ? "The new database rules aren't live yet, so this can't load." : "Couldn't load the list."); },
    );
  }, []);
  useEffect(() => { load(); }, [load]);

  const on = (rows || []).filter((r) => r.weekly);
  const ready = on.filter((r) => r.confirmed);
  const week = on.filter((r) => ms(r.at) > Date.now() - 7 * 864e5);
  const stats = [["Signed up", on.length], ["Ready to email", ready.length, "Signed up and confirmed"], ["Waiting to confirm", on.length - ready.length], ["Joined in the last 7 days", week.length], ["Said no", (rows || []).length - on.length]];
  return (
    <div style={{ background: "#fff", borderRadius: 14, border: `1px solid ${LINE}`, boxShadow: "0 4px 16px rgba(15,27,45,.06)", padding: 20, marginBottom: 18, fontFamily: "Arial, sans-serif", color: INK }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
        <h2 style={{ fontSize: 18, fontWeight: 900, margin: 0 }}>Weekly email sign-ups</h2>
        {on.length > 0 && <button type="button" onClick={() => downloadCsv(rows)} style={{ marginLeft: "auto", marginRight: 16, background: "none", border: 0, color: BLUE, fontWeight: 900, fontSize: 13, cursor: "pointer" }}>Download list</button>}
        <button type="button" onClick={load} style={{ background: "none", border: 0, color: BLUE, fontWeight: 900, fontSize: 13, cursor: "pointer" }}>Refresh</button>
      </div>
      {error && <div role="alert" style={{ color: "#b42318", fontSize: 14 }}>{error}</div>}
      {!rows && !error && <div style={{ color: SUB, fontSize: 14 }}>Loading…</div>}
      {rows && (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "14px 36px", paddingBottom: 16 }}>
            {stats.map(([label, n, tip]) => (
              <div key={label} title={tip}>
                <div style={{ fontSize: 28, fontWeight: 900, lineHeight: 1.1, fontVariantNumeric: "tabular-nums" }}>{n.toLocaleString("en-US")}</div>
                <div style={{ fontSize: 13, color: SUB }}>{label}</div>
              </div>
            ))}
          </div>
          {on.slice(0, shown).map((r) => (
            <div key={r.id} style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "2px 16px", padding: "9px 0", borderTop: `1px solid ${LINE}`, fontSize: 14 }}>
              <span style={{ fontWeight: 700, overflowWrap: "anywhere" }}>{r.email || r.id}{!r.confirmed && <span style={{ color: "#9a5b00", fontWeight: 400 }}> (not confirmed)</span>}</span>
              <span style={{ color: SUB, fontSize: 13 }}>{SOURCE[r.source] || r.source}{ms(r.at) ? `, ${new Date(ms(r.at)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : ""}</span>
            </div>
          ))}
          {!on.length && <div style={{ borderTop: `1px solid ${LINE}`, paddingTop: 12, color: SUB, fontSize: 14 }}>No one has signed up yet.</div>}
          {on.length > shown && <button type="button" onClick={() => setShown(shown + PAGE)} style={{ marginTop: 10, background: "none", border: 0, padding: 0, color: BLUE, fontWeight: 900, fontSize: 13, cursor: "pointer" }}>Show more ({on.length - shown})</button>}
        </>
      )}
    </div>
  );
}
