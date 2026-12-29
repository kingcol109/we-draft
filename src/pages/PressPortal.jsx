// src/pages/PressPortal.jsx
//
// The writers' college pages: /press/portal (every FBS team in one table) and
// /press/portal/{school}, a beat writer's kit. The point (user, 2026-12-29):
// a roster's health at a glance — who's in and who's out — in plain numbers
// beside the conference and the country. No graphics, and nothing that judges
// players: no room rankings, no strongest or thinnest group (portalPress.js).
//
// Same frame and rules as the NFL kits (components/press/PressShell.jsx):
// noindex, no ads, desktop first. Links go to the team's portal page and its
// depth chart (/portal/{school}, /roster?pos=): those change as players move,
// so every line says the day it was true ("as of").
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { fetchPortalTeamPage } from "../utils/portalData";
import { SITE } from "../utils/pressData";
import { usePress } from "../utils/pressCollege";
import {
  CLASSES, COUNTS, PRESS_POS, asOfText, classOf, confName, countText, countsOf, depthUrl, isGone, nationalQuotes, ordinal, portalUrl, roomQuotes, roomUrl, teamPortalQuotes,
} from "../utils/portalPress";
import { BLUE, INK, MUTED } from "../components/MockDraftKit";
import PressShell, { refQuery } from "../components/press/PressShell";
import { Block, CopyButton, Loading, Logo, QuoteList, Stat, Stats, Table, card, chip, selectStyle } from "../components/press/PressParts";

const POS_TITLE = { QB: "Quarterbacks", RB: "Running backs", WR: "Wide receivers", TE: "Tight ends", OL: "Offensive line", EDGE: "Edge rushers", DL: "Defensive line", LB: "Linebackers", DB: "Defensive backs" };
const LABEL = Object.fromEntries(COUNTS.map(([k, l]) => [k, l]));
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// A rank in words, most first: "most", "T-8th-most". None for a zero: tied
// with everyone else who has none isn't a rank.
const rank = (n, tie, v) => (n && v ? `${tie ? "T-" : ""}${n === 1 ? "most" : `${ordinal(n)}-most`}` : "");
const NotYet = () => <p style={{ color: MUTED }}>The roster counts aren&apos;t up yet. They&apos;ll be here after the next roster update.</p>;
const AsOf = ({ ms }) => (ms > 0 ? <span style={{ fontSize: 12, fontWeight: 900, borderRadius: 999, padding: "4px 10px", background: "#e7f6ec", color: "#14532d", whiteSpace: "nowrap" }}>Rosters as of {asOfText(ms)}</span> : null);
const citeOf = (url, name) => ({
  plain: `Source: We-Draft.com ${name} (${url})`, html: `Source: <a href="${esc(url)}">We-Draft.com ${esc(name)}</a>`,
  about: <>Please credit <b>We-Draft.com</b> and link to the page each quote comes with. Rosters change daily while the portal is open, so quotes give the date they were true.</>,
});
// What each count means, under a table.
const Meaning = () => (
  <details style={{ marginTop: 8, fontSize: 13, color: "#3a4352", lineHeight: 1.6 }}>
    <summary style={{ cursor: "pointer", fontWeight: 800, color: BLUE }}>What each number counts</summary>
    <ul style={{ margin: "6px 0 0", paddingLeft: 20 }}>{COUNTS.map(([k, l, what]) => <li key={k}><b>{l}:</b> {what}</li>)}<li>Averages and ranks are among FBS teams, most first. A roster includes walk-ons. Kickers, punters and snappers count toward a team&apos;s total but have no row of their own.</li></ul>
  </details>
);

// Copies a table two ways: tab-separated, and HTML.
function copyTable(head, rows, credit, url) {
  const td = 'style="border:1px solid #d8dee8;padding:4px 8px;text-align:left"';
  return {
    plain: `${[head, ...rows].map((r) => r.join("\t")).join("\n")}\n\nSource: ${credit} (${url})`,
    html: `<table style="border-collapse:collapse"><thead><tr>${head.map((h) => `<th ${td}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td ${td}>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table><p>Source: <a href="${esc(url)}">${esc(credit)}</a></p>`,
  };
}
const PosPicker = ({ value, onChange, all = "All positions" }) => <div role="group" aria-label="Position" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{["", ...PRESS_POS].map((p) => <button key={p} type="button" aria-pressed={value === p} onClick={() => onChange(p)} style={chip(value === p)}>{p || all}</button>)}</div>;

// Every team (or one conference), a row each: its counts at one position or
// all of them, the averages on top. mark: this team's row.
const TABLE_COUNTS = ["now", "kept", "out", "nfl", "elig", "in", "hs", "net"];
function TeamsTable({ x, conf = "", mark = "", search, first = "out" }) {
  const [pos, setPos] = useState("");
  const [sort, setSort] = useState({ by: first, desc: true });
  const r = x.ranks.of[pos || "all"];
  const slugs = Object.keys(x.press.teams).filter((s) => !conf || (confName(x.conf[s]) || "Independents") === conf);
  const counts = Object.fromEntries(slugs.map((s) => [s, countsOf(x.press.teams[s], pos)]));
  const v = (s) => (sort.by === "team" ? x.press.teams[s].s : counts[s]?.[sort.by] ?? -Infinity);
  slugs.sort((a, b) => { const A = v(a), B = v(b); const d = typeof A === "string" ? A.localeCompare(B) : A - B; return (sort.desc ? -d : d) || x.press.teams[a].s.localeCompare(x.press.teams[b].s); });
  const set = (k) => setSort((o) => ({ by: k, desc: o.by === k ? !o.desc : k !== "team" }));
  const some = (k) => Object.values(r[k])[0];
  const confRank = (k) => Object.values(r[k]).find((q) => q.confName === conf);
  const avgRow = (key, label, f) => ({ key, cells: { team: <span style={{ fontWeight: 800, color: "#3a4352" }}>{label}</span>, ...Object.fromEntries(TABLE_COUNTS.map((k) => [k, <span style={{ color: "#3a4352", fontWeight: 700 }}>{countText(k, f(k), true)}</span>])) } });
  const averages = [avgRow("fbs", "FBS average", (k) => some(k)?.natAvg), ...(conf && conf !== "Independents" ? [avgRow("conf", `${conf} average`, (k) => confRank(k)?.confAvg)] : [])];
  const url = `${SITE}/portal`;
  const copy = copyTable(["Team", ...TABLE_COUNTS.map((k) => LABEL[k])], slugs.map((s) => [x.press.teams[s].s, ...TABLE_COUNTS.map((k) => countText(k, counts[s]?.[k]))]), `We-Draft.com ${conf || "FBS"} ${x.press.season} rosters${pos ? `, ${POS_TITLE[pos].toLowerCase()}` : ""}, ${asOfText(x.ms)}`, url);
  return (
    <>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}><PosPicker value={pos} onChange={setPos} /><CopyButton text={copy.plain} html={copy.html} label="Copy as a table" kind="college-table" team={mark || "portal"} /></div>
      <Table sort={{ ...sort, set }}
        cols={[{ k: "team", label: "Team", nowrap: true }, ...TABLE_COUNTS.map((k) => ({ k, label: LABEL[k], num: true, title: COUNTS.find(([c]) => c === k)[2] }))]}
        rows={[...averages, ...slugs.map((s) => ({ key: s, on: s === mark, cells: {
          team: <Link to={`/press/portal/${s}${search}`} style={{ color: INK, fontWeight: 900, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 10 }}><Logo src={x.teams[s]?.Logo1} /><span>{x.press.teams[s].s}{!conf && <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: MUTED }}>{confName(x.conf[s]) || "Independent"}</span>}</span></Link>,
          ...Object.fromEntries(TABLE_COUNTS.map((k) => [k, k === sort.by ? <b>{countText(k, counts[s]?.[k])}</b> : countText(k, counts[s]?.[k])])),
        } }))]} />
      <Meaning />
    </>
  );
}

function useSwap(x, value) {
  const by = {};
  Object.entries(x?.teams || {}).forEach(([slug, t]) => { const c = confName(t.Conference) || "Independents"; (by[c] = by[c] || []).push([slug, t.School]); });
  const confs = Object.keys(by).sort();
  return {
    confs,
    swap: { label: "Switch college", value, to: (s) => `/press/portal/${s}`, options: <>{!value && <option value="" disabled>Pick a college…</option>}{confs.map((c) => <optgroup key={c} label={c}>{by[c].sort((a, b) => a[1].localeCompare(b[1])).map(([slug, s]) => <option key={slug} value={slug}>{s}</option>)}</optgroup>)}</> },
  };
}

// ── /press/portal ──
export function PressPortalIndex() {
  const search = refQuery(useLocation().search);
  const x = usePress();
  const [conf, setConf] = useState("");
  const { swap, confs } = useSwap(x, "");
  const has = !!(x?.press && countsOf(Object.values(x.press.teams)[0]));
  const quotes = useMemo(() => (x?.press ? nationalQuotes(x.press, x.ranks, x.ms) : []), [x]);
  return (
    <PressShell page="college" title="College Roster and Transfer Portal Data for Writers | We-Draft.com" canonical={`${SITE}/press/portal`} updated={<AsOf ms={x?.ms} />} cite={citeOf(`${SITE}/portal`, "Transfer Portal")} team="portal" askTeam="Transfer portal" swap={swap}
      sections={[["teams", "Every FBS team"], ["quotes", "National quotes"]]}
      head={{ title: "College rosters", sub: `Who's back, who left and who's coming at every FBS school${x?.press ? ` for ${x.press.season}` : ""}. Open a team for its positions, names and quotes.` }}>
      {(view) => (!x ? <Loading /> : !x.press || !has ? <NotYet /> : view === "quotes" ? <Block title="Around the country"><QuoteList quotes={quotes} team="portal" /></Block> : (
        <>
          <select aria-label="Conference" value={conf} onChange={(e) => setConf(e.target.value)} style={{ ...selectStyle, marginBottom: 10 }}><option value="">Every conference</option>{confs.map((c) => <option key={c}>{c}</option>)}</select>
          <TeamsTable x={x} conf={conf} search={search} />
        </>
      ))}
    </PressShell>
  );
}

// ── /press/portal/{school} ──
export function PressPortalTeam() {
  const { slug } = useParams();
  const { search } = useLocation();
  const ref = refQuery(search);
  const x = usePress();
  const [page, setPage] = useState(undefined);
  useEffect(() => { let live = true; setPage(undefined); fetchPortalTeamPage(slug).then((d) => { if (live) setPage(d); }, () => { if (live) setPage(null); }); return () => { live = false; }; }, [slug]);
  const team = x?.teams?.[slug];
  const t = x?.press?.teams?.[slug];
  const conf = confName(team?.Conference);
  const { swap } = useSwap(x, team ? slug : "");
  if (x && !team) return <PressShell page="college" title="Not found | We-Draft.com" canonical={`${SITE}/press/portal`} swap={swap} head={{ title: "No college at this address" }}>{() => <p><Link to={`/press/portal${ref}`} style={{ color: BLUE, fontWeight: 800 }}>See every FBS team</Link></p>}</PressShell>;
  const school = team?.School || "";
  const c = countsOf(t);
  const asked = (new URLSearchParams(search).get("pos") || "").toUpperCase();
  const pos = PRESS_POS.includes(asked) ? asked : "";
  return (
    <PressShell key={slug} page="college" team={slug} askTeam={school} name={school} title={`${school || "College"} Roster and Portal Data for Writers | We-Draft.com`} canonical={`${SITE}/press/portal/${slug}`} swap={swap} updated={<AsOf ms={x?.ms} />} cite={citeOf(depthUrl(slug), `${school} depth chart`)}
      sections={t ? [["overview", "Overview"], ["quotes", "Quotes"], ["positions", "By position"], ["out", `Who's out${c ? ` (${c.gone})` : ""}`], ["in", `Who's coming (${c ? c.in + c.hs : t.in})`], ["classes", "By class"], ["conference", conf ? `${conf} comparison` : "National comparison"]] : []}
      head={{ title: school, sub: x?.press ? `${x.press.season} roster: who's back, who's out, who's coming` : "", logo: team?.LogoDark || team?.Logo1, color: team?.Color1 }}>
      {(view, go, toView) => (!x ? <Loading /> : !t ? <NotYet /> : <TeamBody {...{ view, go, toView, x, t, c, slug, conf, page, pos, search: ref }} />)}
    </PressShell>
  );
}

const nameOf = (r, ref) => (r.slug ? <Link to={`/press/player/${r.slug}${ref}`} style={{ color: INK, fontWeight: 800 }}>{r.n}</Link> : <b>{r.n}</b>);
const CLASS_NAME = Object.fromEntries(CLASSES);
const PEOPLE = [{ k: "n", label: "Player", nowrap: true }, { k: "p", label: "Position" }, { k: "w", label: "Status" }, { k: "s", label: "Last season" }];
const order = (a, b) => PRESS_POS.concat("K", "P", "LS").indexOf(a.pos) - PRESS_POS.concat("K", "P", "LS").indexOf(b.pos) || a.n.localeCompare(b.n);

function TeamBody({ view, go, toView, x, t, c, slug, conf, page, pos, search }) {
  const { press, ranks, ms } = x;
  const T = t.s;
  const S = press.season;
  const roster = page?.roster || [];
  const signees = page?.signees || [];
  const quotes = useMemo(() => teamPortalQuotes(press, ranks, slug, ms), [press, ranks, slug, ms]);
  // "SEC average 9.2 · T-8th-most of 16", then the same for the FBS.
  const beside = (k, p = "") => {
    const r = ranks.of[p || "all"][k][slug];
    if (!r) return null;
    const line = (where, avg, n, tie, of) => { const w = rank(n, tie, r.v); return <span style={{ display: "block" }}>{where} average {countText(k, avg, true)}{w && ` · ${w} of ${of}`}</span>; };
    return <>{conf && line(conf, r.confAvg, r.conf, r.confTie, r.confOf)}{line("FBS", r.natAvg, r.nat, r.natTie, r.natOf)}</>;
  };
  if (!c && view !== "quotes") return <NotYet />;
  const waiting = page === undefined ? <Loading /> : null;
  const people = (list, status, empty) => <Table empty={empty} cols={PEOPLE} rows={list.map((r) => ({ key: r.id, cells: { n: nameOf(r, search), p: r.sub && r.sub !== r.pos ? `${r.pos} (${r.sub})` : r.pos, w: status(r), s: <span style={{ color: "#3a4352" }}>{r.sl || "—"}</span> } }))} />;
  const outStatus = (r) => (r.f === "t" ? `Transferred${r.o ? ` to ${r.o}` : ""}` : r.f === "p" ? "In the portal" : r.f === "n" ? "Declared for the NFL Draft" : "Out of eligibility");
  // Counted from the portal's own list, but not matched to a roster row: no name to show.
  const unnamed = (n) => (n > 0 ? <p style={{ margin: "8px 2px 0", fontSize: 13, color: "#3a4352" }}>{n} more {n === 1 ? "player is" : "players are"} in the count, but we don&apos;t have {n === 1 ? "his" : "their"} roster details yet. See <a href={portalUrl(slug)} style={{ color: BLUE, fontWeight: 800 }}>the portal page</a>.</p> : null);
  const signeeTable = (list) => <Table empty="None at this position." cols={[{ k: "n", label: "Player", nowrap: true }, { k: "p", label: "Position" }, { k: "r", label: "Recruiting" }, { k: "h", label: "High school" }]} rows={list.map((r) => ({ key: r.id, cells: { n: nameOf(r, search), p: r.sub && r.sub !== r.pos ? `${r.pos} (${r.sub})` : r.pos, r: r.rs ? `${r.rs}-star recruit` : "—", h: [r.hs, r.st].filter(Boolean).join(", ") || "—" } }))} />;
  const outs = roster.filter(isGone).sort(order);
  const ins = roster.filter((r) => r.f === "a").sort(order);
  const byClass = (p) => [...CLASSES.map(([, label], i) => [label, t.rooms[p].c[i]]), ["Freshman (signee)", t.rooms[p].hs], ["Class not on file", t.rooms[p].u]];

  if (view === "overview") {
    const copy = copyTable(["Position", "On the roster", ...(conf ? [`${conf} average`] : []), "FBS average", "Returning", "Of last season's", "Portal out", "To the NFL", "Out of eligibility", "Portal in", "Signees"],
      PRESS_POS.map((p) => { const k = countsOf(t, p), r = ranks.of[p].now[slug]; return [POS_TITLE[p], k.now, ...(conf ? [countText("now", r.confAvg, true)] : []), countText("now", r.natAvg, true), k.back, k.was, k.out, k.nfl, k.elig, k.in, k.hs]; }), `We-Draft.com ${S} ${T} depth chart, ${asOfText(ms)}`, depthUrl(slug));
    const small = (p, k) => { const r = ranks.of[p][k][slug]; return <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#3a4352" }}>{conf ? `${conf} ${countText(k, r?.confAvg, true)} · ` : ""}FBS {countText(k, r?.natAvg, true)}</span>; };
    return (
      <>
        <Stats min={260}>
          <Stat label={`Returning from ${S - 1}`} value={`${countText("kept", c.kept)} (${c.back} of ${c.was})`} sub={beside("kept")} />
          <Stat label="Lost to the portal" value={c.out} sub={beside("out")} />
          <Stat label="Added from the portal" value={c.in} sub={beside("in")} />
          <Stat label="High school signees" value={c.hs} sub={beside("hs")} />
          <Stat label="Out of eligibility" value={c.elig} sub={beside("elig")} />
          <Stat label="Declared for the NFL Draft" value={c.nfl} sub={beside("nfl")} />
        </Stats>
        <Block title="Position by position" note="The small numbers are averages. Pick a position for its names, classes and quotes." right={<CopyButton text={copy.plain} html={copy.html} label="Copy as a table" kind="positions-table" team={slug} />}>
          <Table cols={[{ k: "p", label: "Position", nowrap: true }, { k: "now", label: `On the ${S} roster`, num: true }, { k: "kept", label: "Returning", num: true }, { k: "out", label: "Portal out", num: true }, { k: "nfl", label: "To the NFL", num: true }, { k: "elig", label: "Out of eligibility", num: true }, { k: "in", label: "Portal in", num: true }, { k: "hs", label: "Signees", num: true }]}
            rows={PRESS_POS.map((p) => {
              const k = countsOf(t, p);
              return { key: p, cells: {
                p: <Link to={toView("positions", { pos: p.toLowerCase() })} style={{ color: BLUE, fontWeight: 900 }}>{POS_TITLE[p]}</Link>,
                now: <><b style={{ fontSize: 16 }}>{k.now}</b>{small(p, "now")}</>, kept: <><b style={{ fontSize: 16 }}>{k.back} of {k.was}</b>{small(p, "kept")}</>,
                ...Object.fromEntries(["out", "nfl", "elig", "in", "hs"].map((q) => [q, k[q] || <span style={{ color: MUTED }}>0</span>])),
              } };
            })} />
          <Meaning />
        </Block>
        <Block title="Quotes" right={<Link to={toView("quotes")} style={{ color: BLUE, fontWeight: 900, fontSize: 13, textDecoration: "none" }}>All quotes ›</Link>}><QuoteList quotes={quotes.slice(0, 3)} team={slug} note={false} /></Block>
      </>
    );
  }
  if (view === "positions") {
    const p = pos || "QB";
    const k = countsOf(t, p);
    const here = roster.filter((r) => r.pos === p);
    const back = here.filter((r) => r.f === "r").sort((a, b) => (classOf(a) || 9) - (classOf(b) || 9) || a.n.localeCompare(b.n));
    const gone = here.filter(isGone).sort(order), came = here.filter((r) => r.f === "a").sort(order);
    const keep = ranks.keep[p]?.[slug];
    const context = (r, key) => ({ mine: r ? countText(key, r.v) : "—", ca: countText(key, r?.confAvg, true), cr: rank(r?.conf, r?.confTie, r?.v) || "—", na: countText(key, r?.natAvg, true), nr: rank(r?.nat, r?.natTie, r?.v) || "—" });
    return (
      <>
        <div role="group" aria-label="Position" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>{PRESS_POS.map((q) => <button key={q} type="button" aria-pressed={p === q} onClick={() => go("positions", { pos: q.toLowerCase() })} style={chip(p === q)}>{q}</button>)}</div>
        <Block title={`${T} ${POS_TITLE[p].toLowerCase()}, ${S}`} right={<a href={roomUrl(slug, p)} style={{ color: BLUE, fontWeight: 900, fontSize: 13 }}>Depth chart ›</a>}>
          <Table cols={[{ k: "m", label: "", strong: true }, { k: "mine", label: T, num: true, strong: true }, ...(conf ? [{ k: "ca", label: `${conf} average`, num: true }, { k: "cr", label: `${conf} rank`, num: true }] : []), { k: "na", label: "FBS average", num: true }, { k: "nr", label: "FBS rank", num: true }]}
            rows={[...COUNTS.filter(([key]) => key !== "net").map(([key, label]) => ({ key, cells: { m: label, ...context(ranks.of[p][key][slug], key) } })), ...(keep ? [{ key: "keep", cells: { m: `Share of ${S - 1} ${p === "QB" ? "passing yards" : p === "RB" ? "rushing yards" : p === "WR" || p === "TE" ? "receiving yards" : p === "EDGE" || p === "DL" ? "tackles for loss" : "tackles"} returning`, ...context(keep, "kept") } }] : [])]} />
          <Meaning />
        </Block>
        <Block title="Quotes"><QuoteList quotes={roomQuotes(press, ranks, slug, p, ms, roster, signees)} team={slug} kindPrefix={`room-${p}`} note={false} /></Block>
        {waiting || (
          <>
            <Block title={`Back (${k.back})`}>{people(back, (r) => CLASS_NAME[classOf(r)] || "Class not on file", "Nobody returns here.")}</Block>
            <Block title={`Out (${k.gone})`}>{people(gone, outStatus, "Nobody has left.")}{unnamed(k.gone - gone.length)}</Block>
            <Block title={`Coming from the portal (${k.in})`}>{people(came, (r) => (r.o ? `From ${r.o}` : "Transfer"), "Nobody yet.")}{unnamed(k.in - came.length)}</Block>
            <Block title={`Signees (${k.hs})`}>{signeeTable(signees.filter((r) => r.pos === p))}</Block>
          </>
        )}
      </>
    );
  }
  if (view === "out") {
    return waiting || (
      <>
        <Stats><Stat label="Out in all" value={c.gone} sub={`of ${c.was} on the ${S - 1} roster`} /><Stat label="Portal" value={c.out} /><Stat label="Out of eligibility" value={c.elig} /><Stat label="NFL Draft" value={c.nfl} /></Stats>
        <Block title="In the portal or at a new school">{people(outs.filter((r) => r.f === "p" || r.f === "t"), outStatus, "Nobody has entered the portal.")}{unnamed(c.out - outs.filter((r) => r.f === "p" || r.f === "t").length)}</Block>
        <Block title="Declared for the NFL Draft">{people(outs.filter((r) => r.f === "n"), outStatus, "Nobody yet.")}</Block>
        <Block title="Out of eligibility">{people(outs.filter((r) => r.f === "x"), outStatus, "Nobody.")}</Block>
      </>
    );
  }
  if (view === "in") {
    return waiting || (
      <>
        <Block title={`From the transfer portal (${c.in})`}>{people(ins, (r) => (r.o ? `From ${r.o}` : "Transfer"), "Nobody yet.")}{unnamed(c.in - ins.length)}</Block>
        <Block title={`High school signees (${c.hs})`}>{signeeTable([...signees].sort(order))}</Block>
      </>
    );
  }
  if (view === "classes") {
    const labels = byClass("QB").map(([l]) => l);
    const rows = PRESS_POS.map((p) => [POS_TITLE[p], ...byClass(p).map(([, n]) => n), t.rooms[p].n]);
    const copy = copyTable(["Position", ...labels, "Total"], rows, `We-Draft.com ${S} ${T} depth chart, ${asOfText(ms)}`, depthUrl(slug));
    return (
      <Block title={`The ${S} roster by class`} note="Everyone projected to be there: returning, transfers in and signees." right={<CopyButton text={copy.plain} html={copy.html} label="Copy as a table" kind="classes-table" team={slug} />}>
        <Table cols={[{ k: "p", label: "Position", nowrap: true }, ...labels.map((l) => ({ k: l, label: l, num: true })), { k: "total", label: "Total", num: true, strong: true }]}
          rows={PRESS_POS.map((p, i) => ({ key: p, cells: { p: <Link to={toView("positions", { pos: p.toLowerCase() })} style={{ color: BLUE, fontWeight: 900 }}>{POS_TITLE[p]}</Link>, ...Object.fromEntries(byClass(p).map(([l, n]) => [l, n || <span style={{ color: MUTED }}>0</span>])), total: rows[i][rows[i].length - 1] } }))} />
      </Block>
    );
  }
  if (view === "conference") return <TeamsTable key={slug} x={x} conf={conf} mark={slug} search={search} />;
  return (
    <>
      <Block title={`${T}'s roster`}><QuoteList quotes={quotes} team={slug} /></Block>
      <Block title="By position"><div style={{ display: "flex", flexDirection: "column", gap: 6 }}>{PRESS_POS.map((p) => <PosQuotes key={p} label={POS_TITLE[p]} team={slug} kind={`room-${p}`} quotes={roomQuotes(press, ranks, slug, p, ms, roster, signees)} />)}</div></Block>
    </>
  );
}

function PosQuotes({ label, quotes, team, kind }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ ...card, padding: "8px 14px" }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} style={{ width: "100%", display: "flex", justifyContent: "space-between", border: "none", background: "none", padding: "4px 0", font: "inherit", fontWeight: 900, color: INK, cursor: "pointer", textAlign: "left" }}>{label}<span style={{ color: BLUE, fontSize: 13 }}>{quotes.length} quotes {open ? "▴" : "▾"}</span></button>
      {open && <div style={{ margin: "8px 0 4px" }}><QuoteList flat note={false} quotes={quotes} team={team} kindPrefix={kind} /></div>}
    </div>
  );
}
