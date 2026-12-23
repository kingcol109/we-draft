// Admin → Money → Revenue: Mediavine ad earnings (user, 2026-12-23).
//
// Top down: every day in the range with what it earned (newest first) —
// click a day for its breakdown (pages, devices, ad units, traffic sources,
// countries, partners); click a page for what it earned each day. "By page"
// lists the range's top pages the same way.
//
// Data: api/mediavine.js (Mediavine Publisher API, read-only; settled days are
// kept in Firestore adRevenue/*). Mediavine's notes: yesterday's revenue
// settles ~1 PM ET (rows marked Pending until then); pageviews and sessions
// come from Google Analytics ~2 days late, so recent days read 0 there.
import { useCallback, useEffect, useMemo, useState } from "react";
import { auth } from "../firebase";

const BLUE = "#0055a5";
const NAVY = "#0b2545";
const INK = "#1b2533";
const SUB = "#667085";
const LINE = "#e6ebf2";
const BODY = "Arial, sans-serif";
const LAUNCH = "2026-12-22"; // Mediavine went live 2026-12-23; the day before shows the switch-on

const card = { background: "#fff", borderRadius: 14, border: `1px solid ${LINE}`, boxShadow: "0 4px 16px rgba(15,27,45,.06)" };
const th = { textAlign: "left", padding: "8px 10px", fontSize: 11, letterSpacing: "0.08em", color: SUB, borderBottom: `2px solid ${LINE}`, whiteSpace: "nowrap", fontWeight: 900, textTransform: "uppercase" };
const td = { padding: "9px 10px", borderBottom: "1px solid #eef1f5", fontFamily: BODY, fontSize: 13, color: INK, verticalAlign: "middle" };
const num = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };

const money = (v, dp = 2) => (v == null ? "—" : `$${Number(v).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`);
const whole = (v) => (v == null ? "—" : Number(v).toLocaleString("en-US"));
const pct = (v) => (v == null ? "—" : `${Number(v).toFixed(0)}%`);
const todayEt = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
const addDays = (d, n) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const dayLabel = (d, long = false) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: long ? "long" : "short", month: "short", day: "numeric", ...(long ? { year: "numeric" } : null) });

async function mvFetch(params) {
  const t = await auth.currentUser?.getIdToken().catch(() => null);
  const r = await fetch(`/api/mediavine?${new URLSearchParams(params)}`, { headers: t ? { Authorization: `Bearer ${t}` } : {} });
  let data = {};
  try { data = await r.json(); } catch { /* not JSON */ }
  if (!r.ok) throw new Error(data.error || (r.status === 404 ? "The revenue API isn't reachable here — /api runs on Vercel, not `npm start`." : `Request failed (${r.status}).`));
  return data;
}

function useLoad(params) {
  const key = params ? JSON.stringify(params) : "";
  const [state, setState] = useState({ loading: !!params, data: null, error: "" });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: "" }));
    mvFetch(JSON.parse(key)).then(
      (data) => alive && setState({ loading: false, data, error: "" }),
      (e) => alive && setState({ loading: false, data: null, error: e.message }),
    );
    return () => { alive = false; };
  }, [key, nonce]);
  return { ...state, reload: useCallback(() => setNonce((n) => n + 1), []) };
}

// ── Pieces ──
function Tile({ label, value, sub }) {
  return (
    <div style={{ ...card, padding: "14px 16px", flex: "1 1 140px", minWidth: 140 }}>
      <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.08em", color: SUB, textTransform: "uppercase" }}>{label}</div>
      <div style={{ fontSize: 30, fontWeight: 900, color: NAVY, lineHeight: 1.15, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: SUB, marginTop: 3, fontFamily: BODY }}>{sub}</div>}
    </div>
  );
}

// One thin horizontal bar: value against the list's max. Hover shows the value.
function Bar({ value, max, title }) {
  const w = max > 0 && value > 0 ? Math.max(2, (value / max) * 100) : 0;
  return (
    <div title={title} style={{ height: 14, background: "transparent", minWidth: 80, display: "flex", alignItems: "center" }}>
      {w > 0 && <div style={{ width: `${w}%`, height: 10, background: BLUE, borderRadius: "0 4px 4px 0" }} />}
    </div>
  );
}

function Pending() {
  return <span title="Mediavine settles a day's revenue around 1 PM ET the next day" style={{ marginLeft: 8, padding: "1px 7px", borderRadius: 999, background: "#8a6d0018", color: "#8a6d00", fontSize: 10.5, fontWeight: 900, letterSpacing: ".04em", textTransform: "uppercase" }}>Pending</span>;
}

function Chip({ on, children, onClick }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} style={{
      padding: "7px 14px", fontWeight: 900, fontSize: 12, letterSpacing: "0.04em", textTransform: "uppercase",
      border: `2px solid ${BLUE}`, borderRadius: 8, cursor: "pointer", background: on ? BLUE : "#fff", color: on ? "#fff" : BLUE,
    }}>{children}</button>
  );
}

function Status({ loading, error, onRetry, empty }) {
  if (loading) return <div style={{ ...card, padding: 24, color: SUB, fontFamily: BODY }}>Loading from Mediavine…</div>;
  if (error) return <div style={{ ...card, padding: 20, color: "#b3261e", fontFamily: BODY }}>{error} {onRetry && <button type="button" onClick={onRetry} style={{ marginLeft: 8 }}>Retry</button>}</div>;
  if (empty) return <div style={{ ...card, padding: 24, color: SUB, fontFamily: BODY }}>{empty}</div>;
  return null;
}

const back = { border: "none", background: "none", color: BLUE, fontWeight: 900, fontSize: 13, cursor: "pointer", padding: 0, marginBottom: 10 };
const rowBtn = { cursor: "pointer" };

// ── Pages table (a day, or the whole range) ──
function PagesTable({ rows, onPick, limit = 200 }) {
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const shown = useMemo(() => {
    const f = q.trim().toLowerCase();
    const list = f ? rows.filter((r) => r.path.toLowerCase().includes(f)) : rows;
    return all ? list : list.slice(0, limit);
  }, [rows, q, all, limit]);
  const max = Math.max(0, ...rows.map((r) => r.net_revenue || 0));
  return (
    <div style={{ ...card, overflow: "hidden" }}>
      <div style={{ padding: "10px 12px", display: "flex", gap: 10, alignItems: "center", borderBottom: `1px solid ${LINE}`, flexWrap: "wrap" }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter pages (e.g. /player/ or /mocks)" style={{ flex: "1 1 260px", padding: "8px 10px", border: `1px solid ${LINE}`, borderRadius: 8, fontFamily: BODY, fontSize: 13 }} />
        <span style={{ fontSize: 12, color: SUB, fontFamily: BODY }}>{whole(rows.length)} pages · click one for its daily earnings</span>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><th style={th}>Page</th><th style={{ ...th, textAlign: "right" }}>Revenue</th><th style={{ ...th, width: "22%" }} /><th style={{ ...th, textAlign: "right" }}>Pageviews</th><th style={{ ...th, textAlign: "right" }}>RPM</th><th style={{ ...th, textAlign: "right" }}>CPM</th><th style={{ ...th, textAlign: "right" }}>Viewability</th></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.path} onClick={() => onPick(r.path)} style={rowBtn} className="wd-rev-row">
                <td style={{ ...td, maxWidth: 420, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 700, color: BLUE }} title={r.path}>{r.path}</td>
                <td style={{ ...num, fontWeight: 900 }}>{money(r.net_revenue)}</td>
                <td style={td}><Bar value={r.net_revenue} max={max} title={`${r.path}: ${money(r.net_revenue)}`} /></td>
                <td style={num}>{whole(r.pageviews)}</td>
                <td style={num}>{money(r.pageviews_rpm)}</td>
                <td style={num}>{money(r.cpm)}</td>
                <td style={num}>{pct(r.viewability)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!all && rows.length > limit && !q && (
        <button type="button" onClick={() => setAll(true)} style={{ ...back, margin: 12 }}>Show all {whole(rows.length)} pages ↓</button>
      )}
    </div>
  );
}

// A breakdown table (devices, ad units, sources, countries, partners).
function BreakdownTable({ rows, labelKey, labelName }) {
  if (!rows?.length) return <Status empty="No rows for this day." />;
  const sorted = [...rows].sort((a, b) => (b.net_revenue || 0) - (a.net_revenue || 0));
  const max = Math.max(0, ...sorted.map((r) => r.net_revenue || 0));
  const has = (k) => sorted.some((r) => r[k] != null);
  return (
    <div style={{ ...card, overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr>
          <th style={th}>{labelName}</th><th style={{ ...th, textAlign: "right" }}>Revenue</th><th style={{ ...th, width: "26%" }} />
          {has("pageviews") && <th style={{ ...th, textAlign: "right" }}>Pageviews</th>}
          {has("sessions_rpm") && <th style={{ ...th, textAlign: "right" }}>Session RPM</th>}
          {has("cpm") && <th style={{ ...th, textAlign: "right" }}>CPM</th>}
          {has("fillrate") && <th style={{ ...th, textAlign: "right" }}>Fill</th>}
          {has("viewability") && <th style={{ ...th, textAlign: "right" }}>Viewability</th>}
        </tr></thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr key={(r[labelKey] ?? "—") + i}>
              <td style={{ ...td, fontWeight: 700 }}>{r[labelKey] || "(unknown)"}</td>
              <td style={{ ...num, fontWeight: 900 }}>{money(r.net_revenue)}</td>
              <td style={td}><Bar value={r.net_revenue} max={max} title={`${r[labelKey]}: ${money(r.net_revenue)}`} /></td>
              {has("pageviews") && <td style={num}>{whole(r.pageviews)}</td>}
              {has("sessions_rpm") && <td style={num}>{money(r.sessions_rpm)}</td>}
              {has("cpm") && <td style={num}>{money(r.cpm)}</td>}
              {has("fillrate") && <td style={num}>{pct(r.fillrate)}</td>}
              {has("viewability") && <td style={num}>{pct(r.viewability)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── One page, day by day ──
function PageHistory({ path, start, end, onBack, onPickDay }) {
  const s = start < addDays(end, -91) ? addDays(end, -91) : start;
  const { loading, data, error, reload } = useLoad({ report: "page-history", path, start: s, end });
  const rows = useMemo(() => [...(data?.data || [])].reverse(), [data]);
  const total = rows.reduce((a, r) => a + (r.net_revenue || 0), 0);
  const views = rows.reduce((a, r) => a + (r.pageviews || 0), 0);
  const max = Math.max(0, ...rows.map((r) => r.net_revenue || 0));
  return (
    <div>
      <button type="button" onClick={onBack} style={back}>← Back</button>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        <h3 style={{ margin: 0, color: NAVY, fontSize: 20, wordBreak: "break-all" }}>{path}</h3>
        <a href={path} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: BLUE, fontFamily: BODY }}>Open page ↗</a>
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <Tile label="Revenue" value={money(total)} sub={`${dayLabel(s)} – ${dayLabel(end)}`} />
        <Tile label="Pageviews" value={whole(views)} sub="Google Analytics, ~2 days behind" />
        <Tile label="RPM" value={views ? money((total / views) * 1000) : "—"} sub="Revenue per 1,000 pageviews" />
      </div>
      <Status loading={loading} error={error} onRetry={reload} />
      {!loading && !error && (
        <div style={{ ...card, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><th style={th}>Day</th><th style={{ ...th, textAlign: "right" }}>Revenue</th><th style={{ ...th, width: "34%" }} /><th style={{ ...th, textAlign: "right" }}>Pageviews</th><th style={{ ...th, textAlign: "right" }}>RPM</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.date_et} onClick={() => onPickDay(r.date_et)} style={rowBtn} className="wd-rev-row">
                  <td style={{ ...td, fontWeight: 700 }}>{dayLabel(r.date_et)}{r.missing && <span style={{ color: "#b3261e", fontSize: 11, marginLeft: 6 }}>couldn't load</span>}</td>
                  <td style={{ ...num, fontWeight: 900 }}>{money(r.net_revenue)}</td>
                  <td style={td}><Bar value={r.net_revenue} max={max} title={`${dayLabel(r.date_et)}: ${money(r.net_revenue)}`} /></td>
                  <td style={num}>{whole(r.pageviews)}</td>
                  <td style={num}>{money(r.pageviews_rpm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── One day ──
const DAY_TABS = [
  { key: "pages", label: "Pages" },
  { key: "devices", label: "Devices", labelKey: "label", name: "Device" },
  { key: "adunits", label: "Ad units", labelKey: "adunit", name: "Ad unit" },
  { key: "sources", label: "Traffic sources", labelKey: "source", name: "Source" },
  { key: "countries", label: "Countries", labelKey: "country", name: "Country" },
  { key: "partners", label: "Partners", labelKey: "partner", name: "Partner" },
];
function DayDetail({ date, onBack, onPickPage }) {
  const { loading, data, error, reload } = useLoad({ report: "day", date });
  const [tab, setTab] = useState("pages");
  const e = data?.earnings || {};
  const t = DAY_TABS.find((x) => x.key === tab);
  return (
    <div>
      <button type="button" onClick={onBack} style={back}>← All days</button>
      <h3 style={{ margin: "0 0 12px", color: NAVY, fontSize: 22 }}>{dayLabel(date, true)}{e.finalized === false && <Pending />}</h3>
      <Status loading={loading} error={error} onRetry={reload} />
      {data && !loading && (
        <>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
            <Tile label="Revenue" value={money(e.net_revenue)} sub={e.adjustments ? `incl. ${money(e.adjustments)} adjustments` : null} />
            <Tile label="Session RPM" value={money(e.sessions_rpm)} sub="Revenue per 1,000 sessions" />
            <Tile label="Pageviews" value={whole(e.pageviews)} sub={`${whole(e.sessions)} sessions`} />
            <Tile label="CPM" value={money(e.cpm)} sub={`${pct(e.viewability)} viewable`} />
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            {DAY_TABS.map((x) => <Chip key={x.key} on={tab === x.key} onClick={() => setTab(x.key)}>{x.label}</Chip>)}
          </div>
          {tab === "pages"
            ? (data.pages?.length ? <PagesTable rows={data.pages} onPick={onPickPage} /> : <Status empty="No page revenue for this day yet." />)
            : <BreakdownTable rows={data[tab]} labelKey={t.labelKey} labelName={t.name} />}
        </>
      )}
    </div>
  );
}

// ── The range: every day, top down ──
const RANGES = [
  { key: "7", label: "Last 7 days" },
  { key: "30", label: "Last 30 days" },
  { key: "month", label: "This month" },
  { key: "launch", label: "Since launch" },
];
function rangeDates(key) {
  const end = todayEt();
  if (key === "7") return { start: addDays(end, -6), end };
  if (key === "month") return { start: end.slice(0, 8) + "01", end };
  if (key === "launch") return { start: LAUNCH, end };
  return { start: addDays(end, -29), end };
}

export default function AdminRevenue() {
  const [range, setRange] = useState("30");
  const [view, setView] = useState("days");
  // Drill-down stack: { day } or { page } (page from a day, or from the range).
  const [stack, setStack] = useState([]);
  const { start, end } = rangeDates(range);
  const earnings = useLoad({ report: "earnings", start, end });
  const pages = useLoad(view === "pages" ? { report: "pages", start, end, sort: "net_revenue", direction: "desc", limit: 1000, all: "1" } : null);

  const days = useMemo(() => [...(earnings.data?.data || [])].sort((a, b) => (a.date_et < b.date_et ? 1 : -1)), [earnings.data]);
  const tot = earnings.data?.totals || {};
  const max = Math.max(0, ...days.map((d) => d.net_revenue || 0));
  const top = stack[stack.length - 1];
  const push = (x) => { setStack((s) => [...s, x]); window.scrollTo({ top: 0 }); };
  const pop = () => setStack((s) => s.slice(0, -1));

  return (
    <div style={{ fontFamily: "'Arial Black', Arial, sans-serif", color: INK }}>
      <style>{".wd-rev-row:hover td { background: #f4f8fd; }"}</style>
      {top?.day && <DayDetail key={top.day} date={top.day} onBack={pop} onPickPage={(p) => push({ page: p, start, end })} />}
      {top?.page && <PageHistory key={top.page} path={top.page} start={top.start} end={top.end} onBack={pop} onPickDay={(d) => push({ day: d })} />}
      {!top && (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
            {RANGES.map((r) => <Chip key={r.key} on={range === r.key} onClick={() => setRange(r.key)}>{r.label}</Chip>)}
            <span style={{ flex: 1 }} />
            <Chip on={view === "days"} onClick={() => setView("days")}>By day</Chip>
            <Chip on={view === "pages"} onClick={() => setView("pages")}>By page</Chip>
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
            <Tile label="Revenue" value={money(tot.net_revenue)} sub={`${dayLabel(start)} – ${dayLabel(end)}`} />
            <Tile label="Session RPM" value={money(tot.sessions_rpm)} sub="Revenue per 1,000 sessions" />
            <Tile label="Pageviews" value={whole(tot.pageviews)} sub="Google Analytics, ~2 days behind" />
            <Tile label="CPM" value={money(tot.cpm)} sub={tot.viewability != null ? `${pct(tot.viewability)} viewable` : null} />
          </div>
          <p style={{ fontFamily: BODY, fontSize: 12, color: SUB, margin: "0 0 12px" }}>
            From Mediavine. A day's revenue settles around 1 PM ET the next day (Pending until then); pageviews arrive about 2 days late.
          </p>

          {view === "days" && (
            <>
              <Status loading={earnings.loading} error={earnings.error} onRetry={earnings.reload} empty={!earnings.loading && !days.length ? "No days in this range yet." : null} />
              {!earnings.loading && !earnings.error && days.length > 0 && (
                <div style={{ ...card, overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead><tr><th style={th}>Day</th><th style={{ ...th, textAlign: "right" }}>Revenue</th><th style={{ ...th, width: "30%" }} /><th style={{ ...th, textAlign: "right" }}>Pageviews</th><th style={{ ...th, textAlign: "right" }}>Session RPM</th><th style={{ ...th, textAlign: "right" }}>CPM</th><th style={{ ...th, textAlign: "right" }}>Viewability</th></tr></thead>
                    <tbody>
                      {days.map((d) => (
                        <tr key={d.date_et} onClick={() => push({ day: d.date_et })} style={rowBtn} className="wd-rev-row">
                          <td style={{ ...td, fontWeight: 900, whiteSpace: "nowrap" }}>{dayLabel(d.date_et)}{d.finalized === false && <Pending />}</td>
                          <td style={{ ...num, fontWeight: 900, fontSize: 14 }}>{money(d.net_revenue)}</td>
                          <td style={td}><Bar value={d.net_revenue} max={max} title={`${dayLabel(d.date_et)}: ${money(d.net_revenue)}`} /></td>
                          <td style={num}>{whole(d.pageviews)}</td>
                          <td style={num}>{money(d.sessions_rpm)}</td>
                          <td style={num}>{money(d.cpm)}</td>
                          <td style={num}>{pct(d.viewability)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
          {view === "pages" && (
            <>
              <Status loading={pages.loading} error={pages.error} onRetry={pages.reload} empty={!pages.loading && !(pages.data?.data || []).length ? "No page revenue in this range yet." : null} />
              {!pages.loading && !pages.error && (pages.data?.data || []).length > 0 && (
                <PagesTable rows={pages.data.data} onPick={(p) => push({ page: p, start, end })} />
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
