// src/components/AdminPlayerHubs.jsx
//
// Admin → Content → WX → Player News: each prospect's news hub
// (/player/{slug}/news, pages/PlayerNews.jsx; data in utils/playerHubs.js).
// Pick a player, write the lede, dated updates and the scouting report, add
// timeline entries or hide automatic ones. Save writes playerHubs/{id} and
// publishes today's edition (playerHubEditions/{id}_{date}, numbers frozen;
// a second Save the same day replaces it). Release makes the page public —
// sitemap, News feed, the pin on his player page — and marks his editions
// so far public too. Everything else on the page (ranks, Weekly Mock, Draft
// Sim, events) updates on its own.
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where, writeBatch } from "firebase/firestore";
import { db, auth } from "../firebase";
import { LOCAL } from "./RiserGraphic";
import { fetchEventYear } from "../utils/events";
import {
  HUBS, HUB_EDITIONS, HUB_YEARS, hubPath, hubEditionId, hubDate, hubDateLabel, tsMs, agoLabel, newId,
  loadCurrentRank, loadWeeklyMockHistory, mockHistoryFor, loadSimSummary, hubStats, hubMilestones, traitTally,
} from "../utils/playerHubs";

const BLUE = "#0055a5";
const RED = "#c0392b";
const GREEN = "#15803d";
const INK = "#0b1a2e";
const MUTED = "#5b6b84";
const card = { background: "#fff", border: "1px solid #e3e8ef", borderRadius: 12, padding: 16 };
const input = { border: "1px solid #d5dbe4", borderRadius: 6, padding: "8px 10px", fontSize: 14, fontFamily: "Arial, sans-serif", boxSizing: "border-box", width: "100%" };
const area = (rows) => ({ ...input, minHeight: rows * 22, resize: "vertical", lineHeight: 1.5 });
const btn = (color, filled = false) => ({
  border: `2px solid ${color}`, background: filled ? color : "#fff", color: filled ? "#fff" : color,
  borderRadius: 6, padding: "6px 12px", fontSize: 11, fontWeight: 900, cursor: "pointer", textTransform: "uppercase", whiteSpace: "nowrap",
});
const h3 = { margin: "0 0 4px", fontSize: 15, fontWeight: 900, color: INK, textTransform: "uppercase" };
const hint = { margin: "0 0 10px", fontSize: 12.5, color: MUTED, lineHeight: 1.45 };
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const DEFAULT_REPORT = ["Overview", "NFL Projection"];
const fresh = (p) => ({
  playerId: p.id, slug: p.Slug, first: p.First || "", last: p.Last || "", pos: p.Position || "", school: p.School || "", year: String(p.Eligible),
  live: false, dek: "", updates: [], report: DEFAULT_REPORT.map((heading) => ({ id: newId(), heading, text: "" })), timeline: [], hideAuto: [], traits: [],
});
// ms ↔ the date input's YYYY-MM-DD (Eastern), keeping the time of day.
const msToDay = (ms) => (ms ? hubDate(new Date(ms)) : "");
const dayToMs = (day, keepMs) => {
  const keep = keepMs ? new Date(keepMs) : new Date();
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(keep);
  t.setFullYear(y, m - 1, d);
  return t.getTime();
};

function recachePage(pagePath) {
  if (LOCAL) return;
  auth.currentUser?.getIdToken()
    .then((token) => fetch("/api/recache-page", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ path: pagePath }) }))
    .then((r) => { if (!r.ok) console.warn("recache-page:", r.status); })
    .catch((e) => console.warn("recache-page failed:", e.message));
}

export default function AdminPlayerHubs() {
  const [players, setPlayers] = useState(null);
  const [hubs, setHubs] = useState(null);
  const [openId, setOpenId] = useState("");
  const [q, setQ] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let on = true;
    getDocs(query(collection(db, "players"), where("Eligible", "in", HUB_YEARS)))
      .then((s) => on && setPlayers(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.Slug && p.Live !== false)))
      .catch((e) => on && (setPlayers([]), setError(e.message)));
    return () => { on = false; };
  }, []);
  const loadHubs = () => getDocs(collection(db, HUBS))
    .then((s) => setHubs(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => tsMs(b.updatedAt) - tsMs(a.updatedAt))))
    .catch((e) => { setHubs([]); setError(`${e.code || e.message} — the playerHubs rules may not be deployed yet.`); });
  useEffect(() => { loadHubs(); }, []);

  const byId = useMemo(() => new Map((players || []).map((p) => [p.id, p])), [players]);
  const matches = useMemo(() => {
    const n = norm(q);
    if (n.length < 2 || !players) return [];
    return players.filter((p) => norm(`${p.First} ${p.Last} ${p.School} ${p.Position}`).includes(n)).slice(0, 12);
  }, [q, players]);
  const open = openId ? byId.get(openId) : null;

  if (open) {
    return <HubEditor key={open.id} player={open} onBack={() => { setOpenId(""); loadHubs(); }} />;
  }
  return (
    <div style={{ display: "grid", gap: 14, maxWidth: 900 }}>
      <div style={card}>
        <h3 style={h3}>Player News pages</h3>
        <p style={hint}>
          One always-fresh hub per prospect at <code>/player/&#123;slug&#125;/news</code> — "First Last News | NFL Draft Updates".
          You write the lede, updates and scouting report; the ranks, Weekly Mock, Draft Sim and timeline update on their own.
          Pages stay admin-only until you Release them.
        </p>
        {error && <div style={{ color: RED, fontSize: 13, fontWeight: 700, marginBottom: 8 }}>{error}</div>}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={players ? "Find a 2027 or 2028 prospect to start or open his page…" : "Loading players…"} style={input} disabled={!players} />
        {matches.length > 0 && (
          <div style={{ marginTop: 8, border: "1px solid #e3e8ef", borderRadius: 8, overflow: "hidden" }}>
            {matches.map((p) => {
              const has = hubs?.some((h) => h.id === p.id);
              return (
                <button key={p.id} type="button" onClick={() => setOpenId(p.id)} style={{ display: "flex", width: "100%", alignItems: "center", gap: 10, padding: "9px 12px", border: "none", borderTop: "1px solid #eef1f5", background: "#fff", cursor: "pointer", textAlign: "left", fontSize: 14 }}>
                  <strong>{p.First} {p.Last}</strong>
                  <span style={{ color: MUTED }}>{p.Position} · {p.School} · {p.Eligible}</span>
                  <span style={{ marginLeft: "auto", fontSize: 11, fontWeight: 900, color: has ? GREEN : BLUE }}>{has ? "OPEN" : "+ START"}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div style={card}>
        <h3 style={h3}>Pages</h3>
        {hubs === null ? <div style={{ color: MUTED }}>Loading…</div> : !hubs.length ? <div style={{ color: MUTED, fontSize: 14 }}>None yet — find a prospect above.</div> : (
          <div style={{ display: "grid", gap: 0 }}>
            {hubs.map((h, i) => (
              <div key={h.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderTop: i ? "1px solid #eef1f5" : "none", flexWrap: "wrap" }}>
                <strong style={{ fontSize: 15 }}>{h.first} {h.last}</strong>
                <span style={{ color: MUTED, fontSize: 13 }}>{h.pos} · {h.school} · {h.year}</span>
                <span style={{ padding: "2px 8px", borderRadius: 999, fontSize: 10.5, fontWeight: 900, background: h.live ? "#e8f6ee" : "#fff4e0", color: h.live ? GREEN : "#8a5a00" }}>{h.live ? "RELEASED" : "PREVIEW"}</span>
                <span style={{ color: MUTED, fontSize: 12 }}>saved {agoLabel(tsMs(h.updatedAt))}</span>
                <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                  <Link to={hubPath(h.slug)} target="_blank" style={{ ...btn(BLUE), textDecoration: "none" }}>View</Link>
                  <button type="button" style={btn(INK, true)} onClick={() => setOpenId(h.id)} disabled={!byId.get(h.id)}>Edit</button>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function HubEditor({ player, onBack }) {
  const [hub, setHub] = useState(null);
  const [exists, setExists] = useState(false);
  const [events, setEvents] = useState({});
  const [tally, setTally] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let on = true;
    getDoc(doc(db, HUBS, player.id)).then((s) => {
      if (!on) return;
      setExists(s.exists());
      setHub(s.exists() ? { ...fresh(player), ...s.data() } : fresh(player));
    }).catch((e) => { if (on) { setHub(fresh(player)); setMsg(`Couldn't read his page (${e.code || e.message}) — rules not deployed?`); } });
    fetchEventYear(player.Eligible).then((d) => on && setEvents(d || {}));
    getDocs(collection(db, "players", player.id, "evaluations"))
      .then((x) => on && setTally(traitTally(x.docs.map((d) => d.data()))))
      .catch(() => on && setTally({ strengths: [], weaknesses: [] }));
    return () => { on = false; };
  }, [player]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const change = (fn) => { setHub((h) => fn(h)); setDirty(true); setMsg(""); };
  const set = (k, v) => change((h) => ({ ...h, [k]: v }));
  const listOp = (k) => ({
    add: (item, atStart = false) => change((h) => ({ ...h, [k]: atStart ? [item, ...(h[k] || [])] : [...(h[k] || []), item] })),
    patch: (id, f) => change((h) => ({ ...h, [k]: (h[k] || []).map((x) => (x.id === id ? { ...x, ...f } : x)) })),
    remove: (id) => change((h) => ({ ...h, [k]: (h[k] || []).filter((x) => x.id !== id) })),
    move: (id, d) => change((h) => {
      const l = [...(h[k] || [])];
      const i = l.findIndex((x) => x.id === id);
      const j = i + d;
      if (i < 0 || j < 0 || j >= l.length) return h;
      [l[i], l[j]] = [l[j], l[i]];
      return { ...h, [k]: l };
    }),
  });
  const updates = listOp("updates");
  const report = listOp("report");
  const timeline = listOp("timeline");
  const milestones = useMemo(() => hubMilestones({ player, events }), [player, events]);

  async function save({ live = hub.live } = {}) {
    setBusy(live !== hub.live ? (live ? "release" : "unrelease") : "save");
    setMsg("");
    try {
      const [rank, mockHistory, sim] = await Promise.all([
        loadCurrentRank(player).catch(() => null), loadWeeklyMockHistory(player.Eligible).catch(() => null), loadSimSummary(player).catch(() => null),
      ]);
      const stats = hubStats({ rank, mock: mockHistoryFor(mockHistory, player.id), sim });
      const date = hubDate();
      const content = {
        playerId: player.id, slug: player.Slug, first: player.First || "", last: player.Last || "", pos: player.Position || "", school: player.School || "", year: String(player.Eligible),
        dek: hub.dek || "", updates: (hub.updates || []).filter((u) => u.title || u.text), report: (hub.report || []).filter((s) => s.heading || s.text),
        timeline: (hub.timeline || []).filter((e) => e.title), hideAuto: hub.hideAuto || [],
        traits: (hub.traits || []).filter((x) => x.t),
      };
      const now = serverTimestamp();
      await setDoc(doc(db, HUBS, player.id), {
        ...content, live, updatedAt: now,
        ...(hub.firstPublishedAt ? {} : { firstPublishedAt: now }),
        ...(live && !hub.releasedAt ? { releasedAt: now } : {}),
      }, { merge: true });
      await setDoc(doc(db, HUB_EDITIONS, hubEditionId(player.id, date)), { ...content, date, live, stats, publishedAt: now });
      // Release / unrelease: every edition so far follows.
      if (live !== hub.live) {
        const eds = await getDocs(query(collection(db, HUB_EDITIONS), where("playerId", "==", player.id)));
        const batch = writeBatch(db);
        eds.docs.forEach((d) => batch.update(d.ref, { live }));
        await batch.commit();
      }
      const saved = await getDoc(doc(db, HUBS, player.id));
      setHub({ ...fresh(player), ...saved.data() });
      setExists(true);
      setDirty(false);
      if (live) recachePage(hubPath(player.Slug));
      setMsg(live !== hub.live ? (live ? "Released — the page is public." : "Unreleased — admins only again.") : `Saved — ${hubDateLabel(date)} edition published.`);
    } catch (e) {
      setMsg(`Save failed: ${e.code || e.message}`);
    }
    setBusy("");
  }

  if (!hub) return <div style={{ color: MUTED }}>Loading…</div>;
  const name = `${player.First} ${player.Last}`;
  return (
    <div style={{ display: "grid", gap: 14, maxWidth: 900 }}>
      {/* Header bar */}
      <div style={{ ...card, position: "sticky", top: 66, zIndex: 5, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", boxShadow: "0 6px 18px rgba(0,30,70,0.08)" }}>
        <button type="button" style={btn(MUTED)} onClick={() => { if (!dirty || window.confirm("Leave without saving?")) onBack(); }}>← Pages</button>
        <strong style={{ fontSize: 17 }}>{name}</strong>
        <span style={{ color: MUTED, fontSize: 13 }}>{player.Position} · {player.School} · {player.Eligible}</span>
        <span style={{ padding: "2px 8px", borderRadius: 999, fontSize: 10.5, fontWeight: 900, background: hub.live ? "#e8f6ee" : "#fff4e0", color: hub.live ? GREEN : "#8a5a00" }}>{hub.live ? "RELEASED" : "PREVIEW"}</span>
        {dirty && <span style={{ fontSize: 12, fontWeight: 800, color: "#8a5a00" }}>Unsaved changes</span>}
        <span style={{ marginLeft: "auto", display: "flex", gap: 6, flexWrap: "wrap" }}>
          {exists && <Link to={hubPath(player.Slug)} target="_blank" style={{ ...btn(BLUE), textDecoration: "none" }}>View page</Link>}
          <button type="button" style={btn(INK, true)} disabled={!!busy} onClick={() => save()}>{busy === "save" ? "Saving…" : "Save + publish edition"}</button>
          {exists && (hub.live
            ? <button type="button" style={btn(RED)} disabled={!!busy} onClick={() => window.confirm(`Unrelease ${name}'s page? It goes admin-only again.`) && save({ live: false })}>{busy === "unrelease" ? "…" : "Unrelease"}</button>
            : <button type="button" style={btn(GREEN, true)} disabled={!!busy} onClick={() => window.confirm(`Release ${name}'s page? It goes public: sitemap, News feed and the pin on his player page.`) && save({ live: true })}>{busy === "release" ? "…" : "Release"}</button>)}
        </span>
        {msg && <div style={{ width: "100%", fontSize: 13, fontWeight: 800, color: /fail|Couldn't/.test(msg) ? RED : GREEN }}>{msg}</div>}
      </div>

      {/* Lede */}
      <div style={card}>
        <h3 style={h3}>Lede</h3>
        <p style={hint}>One or two sentences under the headline — the first thing readers (and Google) see. Leave empty for an automatic description.</p>
        <textarea value={hub.dek || ""} onChange={(e) => set("dek", e.target.value)} style={area(3)} placeholder={`${player.Last} has been one of the biggest risers in the ${player.Eligible} class…`} />
      </div>

      {/* Updates */}
      <div style={card}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <h3 style={{ ...h3, margin: 0 }}>Updates</h3>
          <button type="button" style={{ ...btn(BLUE, true), marginLeft: "auto" }} onClick={() => updates.add({ id: newId(), at: Date.now(), title: "", text: "" }, true)}>+ New update</button>
        </div>
        <p style={{ ...hint, marginTop: 6 }}>Dated news notes, newest first on the page. Each one keeps the page fresh — a game, a visit, an injury, a big week in the mock.</p>
        {!(hub.updates || []).length && <div style={{ color: MUTED, fontSize: 13 }}>No updates yet.</div>}
        <div style={{ display: "grid", gap: 12 }}>
          {[...(hub.updates || [])].sort((a, b) => (b.at || 0) - (a.at || 0)).map((u) => (
            <div key={u.id} style={{ border: "1px solid #e3e8ef", borderRadius: 10, padding: 12, display: "grid", gap: 8 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <input type="date" value={msToDay(u.at)} onChange={(e) => e.target.value && updates.patch(u.id, { at: dayToMs(e.target.value, u.at) })} style={{ ...input, width: 160 }} />
                <input value={u.title || ""} onChange={(e) => updates.patch(u.id, { title: e.target.value })} placeholder="Headline (an H3 on the page)" style={{ ...input, flex: 1, minWidth: 200, fontWeight: 800 }} />
                <button type="button" style={btn(RED)} onClick={() => window.confirm("Delete this update?") && updates.remove(u.id)}>Delete</button>
              </div>
              <textarea value={u.text || ""} onChange={(e) => updates.patch(u.id, { text: e.target.value })} style={area(4)} placeholder="The update. A blank line starts a new paragraph." />
            </div>
          ))}
        </div>
      </div>

      {/* Community traits — the heart of the scouting report */}
      <div style={card}>
        <h3 style={h3}>Scouting report — community strengths &amp; weaknesses</h3>
        <p style={hint}>
          Every trait We-Draft.com scouts tag him with, most-tagged first. The full list shows on the page; tick the ones to write about —
          each becomes its own H3 section (strengths, then weaknesses, in this order). A ticked trait with nothing written stays off.
        </p>
        {!tally ? <div style={{ ...hint, margin: 0 }}>Loading his evaluations…</div> : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
            {[["s", "Strengths", tally.strengths, GREEN], ["w", "Weaknesses", tally.weaknesses, RED]].map(([side, label, list, color]) => (
              <div key={side}>
                <div style={{ fontSize: 12, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color, marginBottom: 8 }}>{label} ({list.length})</div>
                {!list.length && <div style={{ ...hint, margin: 0 }}>None tagged yet.</div>}
                <div style={{ display: "grid", gap: 8 }}>
                  {list.map(({ t, n }) => {
                    const picked = (hub.traits || []).find((x) => x.t === t);
                    const toggle = (on) => change((h) => {
                      const cur = (h.traits || []).filter((x) => x.t !== t);
                      return { ...h, traits: on ? [...cur, { t, side, text: picked?.text || "" }] : cur };
                    });
                    return (
                      <div key={t} style={{ border: `1px solid ${picked ? color : "#e3e8ef"}`, borderRadius: 10, padding: "8px 10px", background: picked ? "#fbfcfe" : "#fff" }}>
                        <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", fontSize: 14 }}>
                          <input type="checkbox" checked={!!picked} onChange={(e) => toggle(e.target.checked)} />
                          <strong style={{ flex: 1 }}>{t}</strong>
                          <span style={{ fontSize: 12, fontWeight: 800, color: MUTED }}>{n} scout{n === 1 ? "" : "s"}</span>
                        </label>
                        {picked && (
                          <textarea value={picked.text || ""} placeholder={`Write about his ${t.toLowerCase()} — a blank line starts a new paragraph.`} style={{ ...area(5), marginTop: 8 }}
                            onChange={(e) => change((h) => ({ ...h, traits: (h.traits || []).map((x) => (x.t === t ? { ...x, text: e.target.value } : x)) }))} />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Scouting report */}
      <div style={card}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <h3 style={{ ...h3, margin: 0 }}>Scouting report — other sections</h3>
          <button type="button" style={{ ...btn(BLUE), marginLeft: "auto" }} onClick={() => report.add({ id: newId(), heading: "", text: "" })}>+ Section</button>
        </div>
        <p style={{ ...hint, marginTop: 6 }}>Original analysis around the traits — "Overview" leads the report, every other section follows the traits. Each heading is an H3. Empty sections are left off the page.</p>
        <div style={{ display: "grid", gap: 12 }}>
          {(hub.report || []).map((s, i, l) => (
            <div key={s.id} style={{ border: "1px solid #e3e8ef", borderRadius: 10, padding: 12, display: "grid", gap: 8 }}>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input value={s.heading || ""} onChange={(e) => report.patch(s.id, { heading: e.target.value })} placeholder="Section heading" style={{ ...input, flex: 1, fontWeight: 800 }} />
                <button type="button" style={btn(MUTED)} disabled={!i} onClick={() => report.move(s.id, -1)}>↑</button>
                <button type="button" style={btn(MUTED)} disabled={i === l.length - 1} onClick={() => report.move(s.id, 1)}>↓</button>
                <button type="button" style={btn(RED)} onClick={() => report.remove(s.id)}>✕</button>
              </div>
              <textarea value={s.text || ""} onChange={(e) => report.patch(s.id, { text: e.target.value })} style={area(6)} placeholder="A blank line starts a new paragraph." />
            </div>
          ))}
        </div>
      </div>

      {/* Timeline */}
      <div style={card}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <h3 style={{ ...h3, margin: 0 }}>Draft timeline</h3>
          <button type="button" style={{ ...btn(BLUE), marginLeft: "auto" }} onClick={() => timeline.add({ id: newId(), date: hubDate(), title: "", note: "" })}>+ Entry</button>
        </div>
        <p style={{ ...hint, marginTop: 6 }}>
          The event rows come straight from the lists in Admin → Events (Senior Bowl, East-West, Combine, pro days) — add him there and his row flips to Confirmed on its own.
          Pro days always read “March 2027”. Add your own entries (a visit, a workout, an injury) below.
        </p>
        <div style={{ display: "grid", gap: 6, marginBottom: 12 }}>
          {milestones.map((m) => (
            <div key={m.key} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 10px", borderRadius: 8, background: "#f6f8fb", fontSize: 13.5 }}>
              <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, background: m.source ? "#15803d" : "#c3cad6" }} />
              <strong>{m.title}</strong>
              <span style={{ color: MUTED }}>{m.dateLabel || (m.date ? m.date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "")} · {m.detail || m.status}</span>
            </div>
          ))}
        </div>
        <div style={{ display: "grid", gap: 10 }}>
          {(hub.timeline || []).map((e) => (
            <div key={e.id} style={{ display: "grid", gridTemplateColumns: "150px 1fr auto", gap: 8, alignItems: "start" }}>
              <input type="date" value={e.date || ""} onChange={(ev) => timeline.patch(e.id, { date: ev.target.value })} style={input} />
              <div style={{ display: "grid", gap: 6 }}>
                <input value={e.title || ""} onChange={(ev) => timeline.patch(e.id, { title: ev.target.value })} placeholder="What happened (e.g. Top 30 visit with the Jets)" style={{ ...input, fontWeight: 800 }} />
                <input value={e.note || ""} onChange={(ev) => timeline.patch(e.id, { note: ev.target.value })} placeholder="Detail (optional)" style={input} />
              </div>
              <button type="button" style={btn(RED)} onClick={() => timeline.remove(e.id)}>✕</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
