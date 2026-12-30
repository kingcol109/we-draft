// src/hoops/admin/AdminSettings.jsx — the admin-only settings tabs: who owns
// each NBA pick, the trait lists, and the contributors.
import { useEffect, useMemo, useState } from "react";
import { addContributor, fetchContributors, fetchOrderConfig, fetchStandings, removeContributor, saveOrderConfig, saveTraits, useHoops } from "../lib/data";
import { GROUPS, GROUP_NAMES, MAIN_CLASS, NBA_TEAMS, NEXT_CLASS, TEAM } from "../lib/constants";
import { buildPicks, lotteryField, pickKey, slotsOf } from "../lib/draftOrder";
import { settled2027 } from "../lib/pickRules";
import LoadingSpinner from "../../components/LoadingSpinner";
import { Empty, Notice, TeamLogo } from "../kit";

const GONE = "forfeited";
export function AdminOrder() {
  const [year, setYear] = useState(MAIN_CLASS);
  return <OrderFor key={year} year={year} onYear={setYear} />;
}
function OrderFor({ year, onYear }) {
  const main = year === MAIN_CLASS;
  const [c, setC] = useState(null);
  const [standings, setStandings] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [note, setNote] = useState(null);
  useEffect(() => {
    fetchOrderConfig(year).then(setC).catch(() => setNote({ kind: "error", text: "The saved draft order didn't load. Reload before editing." }));
    fetchStandings().then(setStandings).catch((e) => setNote({ kind: "error", text: e.message }));
  }, [year]);
  const picks = useMemo(() => {
    if (!c || !standings) return null;
    const f = lotteryField(standings);
    const build = (config) => buildPicks(f.lottery.map((t) => t.abbr), f.playoffs.map((t) => t.abbr), config);
    const settled = settled2027(slotsOf(build({})));
    return { all: build({ ...c, settled }), auto: Object.fromEntries(build({ year, settled }).map((p) => [pickKey(p.round, p.original), p.team])) };
  }, [c, standings, year]);
  if (!c) return note ? <Notice>{note.text}</Notice> : <LoadingSpinner size={36} minHeight="200px" />;
  const change = (next) => { setC({ ...c, ...next }); setDirty(true); setNote(null); };
  const setOwner = (key, v) => {
    const owners = { ...c.owners };
    delete owners[key];
    if (v && v !== GONE) owners[key] = v;
    change({ owners, forfeited: v === GONE ? [...new Set([...c.forfeited, key])] : c.forfeited.filter((k) => k !== key) });
  };
  const save = async () => { try { await saveOrderConfig(year, c); setDirty(false); setNote({ kind: "ok", text: "Draft order saved." }); } catch { setNote({ kind: "error", text: "The draft order didn't save. Try again." }); } };
  const limits = (field, title, help) => (
    <div><div style={{ fontWeight: 800 }}>{title}</div><p style={{ margin: "3px 0 8px", fontSize: 13, color: "#5b6b84" }}>{help}</p><div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      {c[field].map((t) => <button type="button" key={t} className="hp-pill on" aria-label={`Remove ${TEAM[t]?.full || t}`} onClick={() => change({ [field]: c[field].filter((x) => x !== t) })}>{TEAM[t]?.name || t} ×</button>)}
      <select className="hp-input" style={{ width: "auto" }} value="" aria-label={`Add a team: ${title}`} onChange={(e) => change({ [field]: [...c[field], e.target.value] })}><option value="">Add a team</option>{NBA_TEAMS.filter((t) => !c[field].includes(t.abbr)).map((t) => <option key={t.abbr} value={t.abbr}>{t.full}</option>)}</select></div></div>
  );
  const go = (y) => { if (y !== year && (!dirty || window.confirm(`Leave without saving your ${year} changes?`))) onYear(y); };
  return (
    <>
      <div role="group" aria-label="Draft year" style={{ display: "flex", gap: 8, marginBottom: 12 }}>{[MAIN_CLASS, NEXT_CLASS].map((y) => <button key={y} type="button" className={`hp-pill${y === year ? " on" : ""}`} aria-pressed={y === year} onClick={() => go(y)}>{y}</button>)}</div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 12 }}><p style={{ flex: 1, margin: 0, fontSize: 14, color: "#5b6b84" }}>{main ? `Automatic follows each trade's protections and swaps, so the owner can change with the lottery. What's shown is today's order. Pick a team to override it.` : `Automatic follows each trade's protections and swaps, off today's order. Pick a team to override it. The sim uses these as trade pieces.`}</p><button type="button" className="hp-btn orange" disabled={!dirty} onClick={save}>Save</button></div>
      <Notice kind={note?.kind}>{note?.text}</Notice>
      <section className="hp-card" style={{ marginBottom: 14 }}><div className="hp-cardhead"><h2 style={{ font: "inherit" }}>Pick owners</h2></div>
        {NBA_TEAMS.map((t) => <div key={t.abbr} className="hp-row" style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 14px", flexWrap: "wrap" }}><TeamLogo abbr={t.abbr} size={30} /><b style={{ flex: "1 1 170px" }}>{t.full}</b>
          {[1, 2].map((r) => { const key = pickKey(r, t.abbr); const v = c.forfeited.includes(key) ? GONE : c.owners[key] || ""; return <label key={r} style={{ flex: "1 1 180px", fontSize: 12, fontWeight: 800, color: "#5b6b84" }}>Round {r}<select className="hp-input" style={v ? { borderColor: "#ff7e00", background: "#fff8f3" } : undefined} value={v} onChange={(e) => setOwner(key, e.target.value)}><option value="">Automatic{picks ? `: ${picks.auto[key] === t.abbr ? "own pick" : `to ${TEAM[picks.auto[key]].name}`}` : ""}</option><option value={t.abbr}>Own pick</option>{NBA_TEAMS.filter((x) => x.abbr !== t.abbr).map((x) => <option key={x.abbr} value={x.abbr}>To {x.full}</option>)}<option value={GONE}>Forfeited</option></select></label>; })}</div>)}
      </section>
      {main && <section className="hp-card" style={{ marginBottom: 14, padding: 16, display: "grid", gap: 16 }}>
        {limits("noFirst", "Can't win No. 1", "A team's own pick can't be first two drafts in a row, even if it was traded.")}
        {limits("noTop5", "Can't land in the top five", "A team's own pick can't be top five three drafts in a row.")}
      </section>}
      {main && picks && <section className="hp-card"><div className="hp-cardhead"><h2 style={{ font: "inherit" }}>Order by record today</h2></div>{picks.all.map((p) => <div key={p.overall} className="hp-row" style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 14px" }}><b style={{ width: 26 }}>{p.overall}</b><TeamLogo abbr={p.team} size={26} /><span>{TEAM[p.team].full}{p.team !== p.original ? ` (from ${TEAM[p.original].name})` : ""}</span></div>)}</section>}
    </>
  );
}

const blankGroup = () => ({ key: Math.random().toString(36).slice(2), name: "", positions: [], text: "" });
export function AdminTraits() {
  const { traits, setTraits } = useHoops();
  const [list, setList] = useState(() => traits.map((g) => ({ ...blankGroup(), name: g.name, positions: g.positions || [], text: g.traits.join("\n") })));
  const [dirty, setDirty] = useState(false);
  const [note, setNote] = useState(null);
  const change = (key, fields) => { setList(list.map((g) => (g.key === key ? { ...g, ...fields } : g))); setDirty(true); setNote(null); };
  const save = async () => {
    const groups = list.map((g) => ({ name: g.name.trim(), positions: g.positions, traits: [...new Set(g.text.split("\n").map((t) => t.trim()).filter(Boolean))] })).filter((g) => g.name && g.traits.length);
    if (groups.length < list.filter((g) => g.name.trim() || g.text.trim()).length) { setNote({ kind: "error", text: "Every group needs a name and at least one trait." }); return; }
    try { await saveTraits(groups); setTraits(groups); setDirty(false); setNote({ kind: "ok", text: "Traits saved." }); } catch { setNote({ kind: "error", text: "The traits didn't save. Try again." }); }
  };
  return (
    <>
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 12, flexWrap: "wrap" }}><p style={{ flex: "1 1 260px", margin: 0, fontSize: 14, color: "#5b6b84" }}>What evaluators choose from as strengths and weaknesses. Pick positions to limit a group to them; none means everyone.</p><button type="button" className="hp-btn ghost" onClick={() => { setList([...list, blankGroup()]); }}>Add group</button><button type="button" className="hp-btn orange" disabled={!dirty} onClick={save}>Save</button></div>
      <Notice kind={note?.kind}>{note?.text}</Notice>
      {list.map((g) => <section key={g.key} className="hp-card" style={{ padding: 14, marginBottom: 12, display: "grid", gap: 10 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}><label style={{ flex: "1 1 180px" }}><span className="hp-label">Group name</span><input className="hp-input" value={g.name} onChange={(e) => change(g.key, { name: e.target.value })} placeholder="Shooting" /></label>
          {GROUPS.map((x) => <button type="button" key={x} className={`hp-pill${g.positions.includes(x) ? " on" : ""}`} aria-pressed={g.positions.includes(x)} onClick={() => change(g.key, { positions: g.positions.includes(x) ? g.positions.filter((y) => y !== x) : [...g.positions, x] })}>{GROUP_NAMES[x]}</button>)}
          <button type="button" className="hp-btn danger" onClick={() => { setList(list.filter((x) => x.key !== g.key)); setDirty(true); }}>Remove</button></div>
        <label><span className="hp-label">Traits, one per line</span><textarea className="hp-input" rows={5} value={g.text} onChange={(e) => change(g.key, { text: e.target.value })} /></label></section>)}
      {!list.length && <div className="hp-card"><Empty title="No traits yet">Add a group to start the list.</Empty></div>}
    </>
  );
}

export function AdminContributors() {
  const [list, setList] = useState(null);
  const [email, setEmail] = useState("");
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetchContributors().then(setList).catch(() => { setList([]); setNote({ kind: "error", text: "Contributors didn't load." }); }); }, []);
  const add = async (e) => {
    e.preventDefault(); setBusy(true); setNote(null);
    try { const c = await addContributor(email); setList([...list.filter((x) => x.id !== c.id), c]); setEmail(""); setNote({ kind: "ok", text: `${c.name || "They"} can now open We-Draft Hoops from their profile.` }); }
    catch (err) { setNote({ kind: "error", text: err.code ? "That didn't save. Try again." : err.message }); }
    setBusy(false);
  };
  const remove = async (c) => { if (!window.confirm(`Remove ${c.name || "this contributor"}? They'll lose access to We-Draft Hoops.`)) return; try { await removeContributor(c.id); setList(list.filter((x) => x.id !== c.id)); } catch { setNote({ kind: "error", text: "They didn't get removed. Try again." }); } };
  if (!list) return <LoadingSpinner size={36} minHeight="200px" />;
  return (
    <>
      <p style={{ marginTop: 0, fontSize: 14, color: "#5b6b84" }}>Contributors can open We-Draft Hoops, grade players, add and edit them, and order the boards. They can't delete players, write mocks or change these settings.</p>
      <form onSubmit={add} style={{ display: "flex", gap: 8, alignItems: "flex-end", marginBottom: 12 }}><label style={{ flex: 1 }}><span className="hp-label">Their account email</span><input className="hp-input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label><button className="hp-btn orange" disabled={busy}>Add contributor</button></form>
      <Notice kind={note?.kind}>{note?.text}</Notice>
      <section className="hp-card">{list.map((c) => <div key={c.id} className="hp-row" style={{ display: "flex", alignItems: "center", padding: "11px 14px" }}><b style={{ flex: 1 }}>{c.name || c.id}</b><button type="button" className="hp-btn danger" onClick={() => remove(c)}>Remove</button></div>)}{!list.length && <Empty title="No contributors yet">Add one by the email on their account.</Empty>}</section>
    </>
  );
}
