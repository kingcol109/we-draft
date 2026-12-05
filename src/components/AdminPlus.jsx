// Admin → Money → Plus: how many people started a We-Draft+ trial and how
// many signed up for the paid version (put a card in), with the funnel
// between them and everyone on a membership. Read server-side
// (server/shop/memberships.js membershipStats, via api/shop-admin.js),
// since membership docs are only readable by their owner.
import { useCallback, useEffect, useState } from "react";
import { BLUE, GOLD, NAVY, shopAdmin } from "../utils/shop";

const BODY = "Arial, sans-serif";
const card = { background: "#fff", borderRadius: 14, border: "1px solid #e6ebf2", boxShadow: "0 4px 16px rgba(15,27,45,.08)" };
const th = { textAlign: "left", padding: "8px 10px", fontSize: 11, letterSpacing: "0.08em", color: "#667", borderBottom: "2px solid #e6ebf2", whiteSpace: "nowrap" };
const td = { padding: "9px 10px", borderBottom: "1px solid #eef1f5", fontFamily: BODY, fontSize: 13, verticalAlign: "top" };
const day = (ms) => (ms ? new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");
const dollars = (c) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0 })}`;
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "—");

const STAGES = {
  trial: ["On free trial", "#8a6d00"],
  trialEnded: ["Trial ended, didn't sign up", "#777"],
  cardTrial: ["Signed up — in free month", "#0055a5"],
  paying: ["Paying", "#1e7d32"],
  pastDue: ["Payment failed", "#b3261e"],
  canceled: ["Canceled", "#777"],
};
function Pill({ stage, canceling }) {
  const [t, c] = STAGES[stage] || [stage, "#777"];
  return (
    <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
      <span style={{ padding: "2px 8px", borderRadius: 999, background: `${c}18`, color: c, fontSize: 11, fontWeight: 900, whiteSpace: "nowrap" }}>{t}</span>
      {canceling && <span style={{ padding: "2px 8px", borderRadius: 999, background: "#b3261e18", color: "#b3261e", fontSize: 11, fontWeight: 900 }}>Canceling</span>}
    </span>
  );
}

function Big({ label, value, sub, accent }) {
  return (
    <div style={{ ...card, padding: "16px 18px", flex: "1 1 200px", minWidth: 180 }}>
      <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.08em", color: "#667", textTransform: "uppercase" }}>{label}</div>
      <div style={{ fontSize: 40, fontWeight: 900, color: accent || NAVY, lineHeight: 1.1, marginTop: 6 }}>{value}</div>
      {sub && <div style={{ fontSize: 12.5, color: "#667", marginTop: 4, fontFamily: BODY }}>{sub}</div>}
    </div>
  );
}

// Started trial → signed up → paying, as bars.
function Funnel({ p }) {
  const rows = [
    ["Started a free trial", p.trialsStarted],
    ["Signed up (card in)", p.signedUp],
    ["Active now", p.active],
    ["Paying now", p.paying],
  ];
  const top = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <div style={{ ...card, padding: 18 }}>
      <div style={{ fontWeight: 900, color: NAVY, marginBottom: 12 }}>From trial to paid</div>
      {rows.map(([label, n], i) => (
        <div key={label} style={{ display: "grid", gridTemplateColumns: "170px 1fr 90px", gap: 10, alignItems: "center", marginBottom: 8, fontFamily: BODY, fontSize: 13 }}>
          <div style={{ color: "#445" }}>{label}</div>
          <div style={{ background: "#f2f5f9", borderRadius: 4, height: 18 }}>
            <div style={{ width: `${(n / top) * 100}%`, minWidth: n ? 4 : 0, height: "100%", borderRadius: 4, background: i === 3 ? "#1e7d32" : BLUE }} />
          </div>
          <div style={{ fontWeight: 900, color: NAVY }}>{n}{i > 0 && <span style={{ color: "#889", fontWeight: 700 }}> · {pct(n, p.trialsStarted)}</span>}</div>
        </div>
      ))}
    </div>
  );
}

export default function AdminPlus() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [plan, setPlan] = useState("plus");
  const [filter, setFilter] = useState("all");
  const load = useCallback(() => { setErr(null); return shopAdmin("membershipStats").then(setData).catch((e) => setErr(e.message)); }, []);
  useEffect(() => { load(); }, [load]);

  if (err) return <div style={{ ...card, padding: 18, color: "#b3261e", fontFamily: BODY }}>Couldn't load memberships: {err} <button type="button" onClick={load} style={{ marginLeft: 8 }}>Retry</button></div>;
  if (!data) return <div style={{ fontFamily: BODY, color: "#667" }}>Loading memberships…</div>;
  const p = data.plans[plan];
  const list = data.members.filter((m) => (m.plan === plan || m.trialUsed[plan]))
    .filter((m) => filter === "all" || (filter === "signedUp" ? m.signedUp : filter === "trial" ? !m.signedUp : m.stage === filter));

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {Object.entries(data.plans).map(([k, v]) => (
          <button key={k} type="button" onClick={() => setPlan(k)} style={{
            padding: "6px 14px", borderRadius: 999, fontWeight: 900, fontSize: 12, cursor: "pointer", fontFamily: "inherit",
            border: `2px solid ${k === "plus" ? GOLD : NAVY}`, background: plan === k ? (k === "plus" ? GOLD : NAVY) : "#fff", color: plan === k ? (k === "plus" ? NAVY : "#fff") : NAVY,
          }}>{v.name} · {dollars(v.cents)}/mo</button>
        ))}
        <div style={{ flex: 1 }} />
        {!data.released && <span style={{ fontSize: 12, fontWeight: 800, color: "#8a6d00", background: "#fff6dd", padding: "4px 10px", borderRadius: 999 }}>Not released yet — preview accounts only</span>}
        <button type="button" onClick={load} style={{ padding: "6px 12px", borderRadius: 6, border: `2px solid ${BLUE}`, background: "#fff", color: BLUE, fontWeight: 900, fontSize: 11, cursor: "pointer" }}>REFRESH</button>
      </div>

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <Big label="Started a free trial" value={p.trialsStarted} sub={`${p.trial} on a trial right now · ${p.trialEnded} ran out without signing up`} />
        <Big label="Signed up for paid" value={p.signedUp} accent="#1e7d32"
          sub={`${pct(p.signedUp, p.trialsStarted)} of trials · ${p.cardTrial} still in their free month · ${p.paying} paying`} />
        <Big label="Monthly revenue" value={dollars(p.mrrCents)} accent={NAVY}
          sub={`${p.paying} × ${dollars(p.cents)} before tax${p.canceling ? ` · ${p.canceling} canceling` : ""}${p.pastDue ? ` · ${p.pastDue} payment failed` : ""}${p.canceled ? ` · ${p.canceled} canceled` : ""}`} />
      </div>

      <Funnel p={p} />

      <div style={{ ...card, padding: 18 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
          <div style={{ fontWeight: 900, color: NAVY }}>Members ({list.length})</div>
          <div style={{ flex: 1 }} />
          <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ padding: "6px 8px", borderRadius: 6, border: "1px solid #d8e0ea", fontFamily: BODY }}>
            <option value="all">Everyone</option>
            <option value="signedUp">Signed up for paid</option>
            <option value="trial">Trial only (no card)</option>
            {Object.entries(STAGES).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </div>
        {!list.length ? (
          <div style={{ fontFamily: BODY, fontSize: 13, color: "#667", padding: "10px 0" }}>No one yet.</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><th style={th}>MEMBER</th><th style={th}>STATUS</th><th style={th}>TRIAL STARTED</th><th style={th}>TRIAL ENDS</th><th style={th}>NEXT CHARGE</th></tr></thead>
              <tbody>
                {list.map((m) => (
                  <tr key={m.uid}>
                    <td style={td}><div style={{ fontWeight: 800, color: NAVY }}>{m.name || "—"}</div><div style={{ color: "#667", fontSize: 12 }}>{m.email || m.uid}</div></td>
                    <td style={td}><Pill stage={m.stage} canceling={m.cancelAtPeriodEnd} /></td>
                    <td style={td}>{day(m.trialStart)}</td>
                    <td style={td}>{day(m.trialEnd)}</td>
                    <td style={td}>{m.signedUp && m.stage !== "canceled" && !m.cancelAtPeriodEnd ? day(m.stage === "cardTrial" ? m.trialEnd : m.currentPeriodEnd) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
