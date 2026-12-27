// src/pages/PressPortal.jsx
//
// The writers' kits for the Transfer Portal (user, 2026-12-27): /press/portal
// (the country: who's losing and gaining the most, each position's top
// rooms, every FBS team) and /press/portal/{school}, a college beat writer's
// kit. Depth charts lead, since nobody else ranks every room: each position
// room's conference and national rank with its own quotes, the room by
// class, and graphics to download. Then portal quotes and the conference's
// moves. Same look and rules as the NFL kits (PressKit.jsx): noindex, no
// ads, desktop first, copies carry their link.
//
// Links go to the team's portal page and its depth chart (/portal/{school},
// /roster?pos=): those change as players move, so every line says the day it
// was true ("as of"). The numbers and words: utils/portalPress.js; the
// graphics: utils/instagram/portalRooms.js, drawn here in the browser.
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import WdLogo from "../assets/Logo2.png";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { fetchPortalBoard, fetchPortalManual, fetchPortalTeamPage } from "../utils/portalData";

import { toMs } from "../utils/portalCommits";
import { textOn } from "../utils/teamColors";
import { BLUE, GOLD, INK, MUTED, CARD_SHADOW, FONT, BODY_FONT, useIsMobile } from "../components/MockDraftKit";
import PortalDirectory from "../components/portal/PortalDirectory";
import {
  PRESS_DOC, PRESS_POS, CLASSES, ROOM_NAME, asOfText, buildPortalPress, classOf, confName, depthUrl, isGone, nationalQuotes, portalUrl, pressRanks, roomQuotes, roomUrl, teamPortalQuotes, unpackPress,
} from "../utils/portalPress";
import { SITE, Ask, Block, CopyButton, QuoteList, track } from "./PressKit";

const LOCAL = typeof window !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);
const POS_TITLE = { QB: "Quarterbacks", RB: "Running backs", WR: "Wide receivers", TE: "Tight ends", OL: "Offensive line", EDGE: "Edge rushers", DL: "Defensive line", LB: "Linebackers", DB: "Defensive backs" };
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

let loading_ = null;
// { press, ms, teams, conf } — the ranks doc and the schools. Localhost,
// before a rebuild has written the doc: worked out here from the team pages.
function loadPress() {
  if (!loading_) {
    loading_ = (async () => {
      const [snap, s] = await Promise.all([getSiteSnapshot("_cfbTeams"), getDoc(doc(db, "compSnapshots", PRESS_DOC))]);
      const teams = snap?.teams || {};
      const conf = Object.fromEntries(Object.entries(teams).map(([slug, t]) => [slug, t.Conference]));
      let press = s.exists() ? unpackPress(s.data()) : null;
      let ms = toMs(press?.builtAt);
      if (!press && LOCAL) {
        const [docs, board, manual] = await Promise.all([Promise.all(Object.keys(teams).map((slug) => fetchPortalTeamPage(slug))), fetchPortalBoard(), fetchPortalManual()]);
        const have = docs.filter(Boolean);
        press = buildPortalPress(have, board.entries, manual);
        ms = Math.max(0, ...have.map((d) => toMs(d.builtAt)));
      }
      return press ? { press, ms, teams, conf, ranks: pressRanks(press, conf) } : { press: null, teams };
    })().catch((e) => { loading_ = null; throw e; });
  }
  return loading_;
}
function usePress() {
  const [x, setX] = useState(null);
  useEffect(() => { let live = true; loadPress().then((d) => { if (live) setX(d); }, () => { if (live) setX({ press: null, teams: {} }); }); return () => { live = false; }; }, []);
  return x;
}

// A table both ways: tab-separated and HTML with its first linked column.
function tableOf(head, rows, links, credit, url) {
  const td = 'style="border:1px solid #d8dee8;padding:4px 8px;text-align:left"';
  return {
    plain: `${[head, ...rows].map((r) => r.join("\t")).join("\n")}\n\nSource: ${credit} (${url})`,
    html: `<table style="border-collapse:collapse"><thead><tr>${head.map((h) => `<th ${td}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r, i) => `<tr>${r.map((c, k) => `<td ${td}>${k === 0 ? `<a href="${esc(links[i])}">${esc(c)}</a>` : esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table><p>Source: <a href="${esc(url)}">${esc(credit)}</a></p>`,
  };
}

// A graphic, drawn here, with its PNG, caption and alt text.
function Graphic({ kind, input, name, alt, url, team, isMobile }) {
  const [src, setSrc] = useState("");
  const [busy, setBusy] = useState(false);
  const key = JSON.stringify(input);
  const make = async () => {
    const [kit, g] = await Promise.all([import("../components/SocialMakerKit"), import("../utils/instagram/portalRooms")]);
    const x = { ...input, brandLogo: WdLogo };
    const env = await kit.envFor(x, {}, g.roomsImageUrls(x));
    return { svg: g[kind](x, env), kit, g };
  };
  useEffect(() => {
    let live = true, made = "";
    make().then(({ svg }) => { made = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })); if (live) setSrc(made); else URL.revokeObjectURL(made); }).catch(() => {});
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    setBusy(true);
    try { const { svg, kit, g } = await make(); await kit.downloadSvg(svg, name, g.ROOMS_W, g.ROOMS_H); track(`graphic-${kind}`, team); } catch (e) { console.warn(e); }
    setBusy(false);
  };
  return (
    <figure style={{ margin: 0 }}>
      <div style={{ aspectRatio: "1200 / 900", borderRadius: 12, overflow: "hidden", boxShadow: CARD_SHADOW, background: "#eef2f8" }}>{src && <img src={src} alt={alt} style={{ width: "100%", display: "block" }} />}</div>
      <figcaption style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
        <button type="button" onClick={save} disabled={busy} style={{ border: `2px solid ${BLUE}`, background: BLUE, color: "#fff", borderRadius: 999, padding: "5px 14px", fontWeight: 900, fontSize: 12, fontFamily: BODY_FONT, cursor: "pointer" }}>{busy ? "Saving…" : "Download PNG"}</button>
        <CopyButton text={`Graphic: We-Draft.com (${url})`} html={`Graphic: <a href="${esc(url)}">We-Draft.com</a>`} label={isMobile ? "Caption" : "Copy caption"} kind="graphic-caption" team={team} />
        <CopyButton text={alt} label={isMobile ? "Alt text" : "Copy alt text"} kind="graphic-alt" team={team} />
      </figcaption>
    </figure>
  );
}

function Page({ title, canonical, back, ms, isMobile, children }) {
  return (
    <div style={{ maxWidth: 980, margin: "0 auto", padding: isMobile ? "14px 12px 60px" : "24px 24px 60px", fontFamily: BODY_FONT, color: INK }}>
      <Helmet><title>{title}</title><meta name="robots" content="noindex, follow" /><link rel="canonical" href={canonical} /></Helmet>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 10, fontSize: 12, fontWeight: 800 }}>
        <span>{back}</span>
        {ms > 0 && <span style={{ fontWeight: 900, borderRadius: 999, padding: "4px 10px", background: "#e7f6ec", color: "#1a7f37" }}>Numbers as of {asOfText(ms)}</span>}
      </div>
      {children}
      <p style={{ marginTop: 28, fontSize: 13, color: MUTED, lineHeight: 1.6 }}>
        <b>How the rooms are ranked:</b> each FBS team&apos;s projected 2027 room (returning players, transfers in and high school signees, without anyone in the portal, headed to the NFL or out of eligibility) is rated on its likely starters and backups,
        using our transfer grades, each player&apos;s role and last season&apos;s stats. Kickers and punters aren&apos;t ranked. More: <Link to="/about" style={{ color: BLUE, fontWeight: 800 }}>About We-Draft.com</Link>.
      </p>
    </div>
  );
}
const Credit = ({ url, name, isMobile, team }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", background: "#fff8ea", border: `2px solid ${GOLD}`, borderRadius: 14, padding: isMobile ? "12px 14px" : "14px 18px", marginBottom: 22 }}>
    <div style={{ flex: "1 1 280px", fontSize: 14, lineHeight: 1.55 }}><b>Free to quote and use.</b> Please credit <b>We-Draft.com</b> and link to the page each quote comes with. Rosters change daily while the portal is open, so quotes give the date they were true.</div>
    <CopyButton text={`Source: We-Draft.com ${name} (${url})`} html={`Source: <a href="${esc(url)}">We-Draft.com ${esc(name)}</a>`} label="Copy credit line" kind="credit" team={team} />
  </div>
);
const Loading = () => <div style={{ padding: 40, textAlign: "center", color: MUTED }}>Loading…</div>;
const NotYet = () => <div style={{ padding: 40, textAlign: "center", color: MUTED }}>The portal numbers aren&apos;t up yet.</div>;
const chip = (on, c = BLUE) => ({ border: "none", background: on ? c : "#eef2f8", color: on ? textOn(c) : BLUE, borderRadius: 999, padding: "7px 13px", fontWeight: 900, fontSize: 13, fontFamily: BODY_FONT, cursor: "pointer", whiteSpace: "nowrap" });
const PosPicker = ({ value, onChange, color }) => <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>{PRESS_POS.map((p) => <button key={p} type="button" aria-pressed={value === p} onClick={() => onChange(p)} style={chip(value === p, color)}>{p}</button>)}</div>;
const logoFor = (t) => t?.LogoDark || t?.Logo1 || "";

// A ladder's rows for the graphic: slugs in order, from a rank map.
function ladderRows(rank, slugs, teams, press, mark, value = null) {
  const vs = slugs.map((s) => rank[s].v);
  const lo = Math.min(...vs), hi = Math.max(...vs);
  return slugs.map((s) => ({ rank: vs.filter((v) => (value ? v > rank[s].v : v > rank[s].v)).length + 1, name: press.teams[s].s, logo: teams[s]?.Logo1 || "", color: teams[s]?.Color1 || "", mark: s === mark, value: value ? value(s) : null, share: hi > lo ? 0.12 + 0.88 * ((rank[s].v - lo) / (hi - lo)) : 1 }));
}
const inOrder = (rank, keep = () => true) => Object.keys(rank).filter(keep).sort((a, b) => rank[b].v - rank[a].v || a.localeCompare(b));

// ── /press/portal ──
export function PressPortalIndex() {
  const isMobile = useIsMobile();
  const { search } = useLocation();
  const x = usePress();
  const [pos, setPos] = useState("QB");
  const quotes = useMemo(() => (x?.press ? nationalQuotes(x.press, x.ranks, x.ms) : []), [x]);
  const cell = { padding: "8px 10px", textAlign: "left", borderTop: "1px solid #eef1f5", fontSize: 14 };
  return (
    <Page title="Transfer Portal and Depth Chart Data for Writers | We-Draft" canonical={`${SITE}/press/portal`} ms={x?.ms} isMobile={isMobile} back={<Link to={`/press${search}`} style={{ color: BLUE, textDecoration: "none" }}>‹ Press home</Link>}>
      <header style={{ background: `linear-gradient(120deg, #00305c 0%, ${BLUE} 60%, #1d6fc0 100%)`, color: "#fff", borderRadius: 16, padding: isMobile ? "18px 16px" : "26px 28px", marginBottom: 18 }}>
        <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.16em", textTransform: "uppercase", color: GOLD }}>For college football writers</div>
        <h1 style={{ fontFamily: FONT, margin: "6px 0 8px", fontSize: isMobile ? 25 : 36, textTransform: "uppercase", lineHeight: 1.05 }}>Depth chart and portal data</h1>
        <div style={{ fontSize: 15, lineHeight: 1.6, maxWidth: 700 }}>Every FBS team&apos;s 2027 position rooms, ranked in their conference and the country, with who&apos;s in, who&apos;s out, quotes ready to paste and graphics free to use. Pick a team for its kit.</div>
      </header>
      <Credit url={`${SITE}/portal`} name="Transfer Portal" isMobile={isMobile} team="portal" />
      {!x ? <Loading /> : (
        <>
          <PortalDirectory teams={x.teams} base="/press/portal" search={search} isMobile={isMobile} title="Pick a team" />
          <div style={{ height: 28 }} />
          {!x.press ? <NotYet /> : (
            <>
              <Block title="The best rooms in the country" isMobile={isMobile}>
                <PosPicker value={pos} onChange={setPos} />
                <Graphic kind="ladderCard" team="portal" isMobile={isMobile} name={`top-${pos.toLowerCase()}-rooms-2027`} url={`${SITE}/portal`} alt={`The top 20 ${ROOM_NAME[pos]} rooms in college football for 2027, ranked by We-Draft.com`}
                  input={{ color: BLUE, color2: GOLD, kicker: "2027 depth chart rankings", title: `Top 20 ${ROOM_NAME[pos]} rooms`, source: `As of ${asOfText(x.ms)}`, rows: ladderRows(x.ranks.room[pos], inOrder(x.ranks.room[pos]).slice(0, 20), x.teams, x.press, "") }} />
              </Block>
              <Block title="Most portal losses" isMobile={isMobile}>
                <div style={{ background: "#fff", borderRadius: 12, boxShadow: CARD_SHADOW, overflow: "hidden" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead><tr>{["Team", "Out", "In", "Net"].map((h) => <th key={h} style={{ ...cell, borderTop: "none", fontSize: 11, color: BLUE, textTransform: "uppercase" }}>{h}</th>)}</tr></thead>
                    <tbody>{inOrder(x.ranks.out).slice(0, 15).map((s) => { const t = x.press.teams[s]; return <tr key={s}><td style={cell}><Link to={`/press/portal/${s}${search}`} style={{ color: INK, fontWeight: 900 }}>{t.s}</Link></td><td style={cell}>{t.out}</td><td style={cell}>{t.in}</td><td style={cell}>{t.in - t.out > 0 ? "+" : ""}{t.in - t.out}</td></tr>; })}</tbody>
                  </table>
                </div>
              </Block>
              <Block title="Quotes" isMobile={isMobile}><QuoteList quotes={quotes} team="portal" /></Block>
            </>
          )}
        </>
      )}
      <div style={{ marginTop: 26 }}><Ask isMobile={isMobile} team="Transfer portal" /></div>
    </Page>
  );
}

// ── /press/portal/{school} ──
export function PressPortalTeam() {
  const { slug } = useParams();
  const isMobile = useIsMobile();
  const { search } = useLocation();
  const x = usePress();
  const [page, setPage] = useState(undefined);
  const [open, setOpen] = useState({});
  const [ladder, setLadder] = useState("QB");
  const [klass, setKlass] = useState("QB");
  useEffect(() => { let live = true; setPage(undefined); setOpen({}); fetchPortalTeamPage(slug).then((d) => { if (live) setPage(d); }, () => { if (live) setPage(null); }); return () => { live = false; }; }, [slug]);
  const team = x?.teams?.[slug];
  const t = x?.press?.teams?.[slug];
  const back = <Link to={`/press/portal${search}`} style={{ color: BLUE, textDecoration: "none" }}>‹ All college teams</Link>;
  const url = portalUrl(slug);
  const quotes = useMemo(() => (t ? teamPortalQuotes(x.press, x.ranks, slug, x.ms) : []), [x, t, slug]);
  const rooms = useMemo(() => (t ? Object.fromEntries(PRESS_POS.map((pos) => [pos, roomQuotes(x.press, x.ranks, slug, pos, x.ms, page?.roster || [], page?.signees || [])])) : {}), [x, t, slug, page]);
  if (x && !team) return <Page title="Not found | We-Draft" canonical={`${SITE}/press/portal`} isMobile={isMobile} back={back}><p>No team here.</p><PortalDirectory teams={x.teams} base="/press/portal" search={search} isMobile={isMobile} title="Pick a team" /></Page>;
  const c1 = team?.Color1 || BLUE;
  const ink = textOn(c1);
  const conf = confName(team?.Conference);
  const mine = (s) => confName(x.conf[s]) === conf;
  const head = { color: team?.Color1, color2: team?.Color2, logo: logoFor(team), source: `As of ${asOfText(x?.ms)}` };
  const body = () => {
    const { ranks, press, ms } = x;
    const allOpen = PRESS_POS.every((p) => open[p]);
    const date = asOfText(ms);
    const table = tableOf(["Position", ...(conf ? [conf] : []), "National", "Players", "Seniors or older", "Juniors", "Sophomores", "Freshmen (signees)", "Class not on file"],
      PRESS_POS.map((p) => { const r = t.rooms[p], k = ranks.room[p][slug]; return [POS_TITLE[p], ...(conf ? [k.conf] : []), k.nat, r.n, r.c[0] + r.c[1], r.c[2], r.c[3], r.hs, r.u]; }), PRESS_POS.map((p) => roomUrl(slug, p)), `We-Draft.com 2027 ${t.s} depth chart, ${date}`, depthUrl(slug));
    // One room by class: empty classes keep their column.
    const inRoom = (page?.roster || []).filter((r) => r.pos === klass && !isGone(r)).sort((a, b) => (b.s || 0) - (a.s || 0));
    const tag = (r) => (r.f === "a" && r.o ? `from ${r.o}` : r.sub && r.sub !== klass ? r.sub : "");
    const cols = [
      ...CLASSES.map(([y, label]) => ({ label, sub: `${y} ${y === 1 ? "season" : "seasons"} left`, players: inRoom.filter((r) => classOf(r) === y).map((r) => ({ name: r.n, tag: tag(r) })) })),
      { label: "Freshman", sub: "2027 signees", players: (page?.signees || []).filter((r) => r.pos === klass).map((r) => ({ name: r.n, tag: r.rs ? `${r.rs}-star recruit` : "" })) },
    ];
    const unknown = inRoom.filter((r) => classOf(r) == null).length;
    const peers = conf ? inOrder(ranks.room[ladder], mine) : inOrder(ranks.room[ladder]).slice(0, 20);
    const movers = conf ? inOrder(ranks.out, mine) : [];
    const jumps = [["rooms", "Depth chart ranks"], ["graphics", "Graphics"], ["classes", "By class"], ["quotes", "Quotes"], conf && ["moves", `${conf} moves`], ["ask", "Ask for a number"]].filter(Boolean);
    return (
      <>
        <nav aria-label="Jump to" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 20 }}>
          {jumps.map(([id, l]) => <button key={id} type="button" onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })} style={chip(false)}>{l}</button>)}
        </nav>
        <Block id="rooms" title={`How ${t.s}'s rooms stack up`} isMobile={isMobile} right={(
          <span style={{ display: "inline-flex", gap: 10, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
            <button type="button" onClick={() => setOpen(allOpen ? {} : Object.fromEntries(PRESS_POS.map((p) => [p, true])))} style={{ border: "none", background: "none", padding: 0, fontSize: 12, fontWeight: 900, fontFamily: BODY_FONT, color: BLUE, cursor: "pointer" }}>{allOpen ? "Hide quotes" : "Show all quotes"}</button>
            <CopyButton text={table.plain} html={table.html} label="Copy as a table" kind="rooms-table" team={slug} />
          </span>)}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {PRESS_POS.map((p) => {
              const k = ranks.room[p][slug], r = t.rooms[p], qs = rooms[p] || [];
              return (
                <div key={p} style={{ background: "#fff", borderRadius: 12, boxShadow: CARD_SHADOW, borderLeft: `6px solid ${c1}`, padding: isMobile ? "10px 12px" : "10px 16px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 10 : 18, flexWrap: "wrap" }}>
                    <div style={{ flex: isMobile ? "1 1 100%" : "1 1 170px", minWidth: 0 }}>
                      <a href={roomUrl(slug, p)} style={{ color: INK, fontWeight: 900, fontSize: 17, textDecoration: "none" }}>{POS_TITLE[p]}</a>
                      <div style={{ fontSize: 12, fontWeight: 700, color: MUTED }}>{r.n} players{r.new ? ` · ${r.new} from the portal` : ""}{r.gone ? ` · ${r.gone} gone` : ""}</div>
                    </div>
                    {conf && <div style={{ width: 76, textAlign: "center" }}><div style={{ fontFamily: FONT, fontSize: 22, color: BLUE }}>{k.confTie ? "T-" : "#"}{k.conf}</div><div style={{ fontSize: 11, fontWeight: 800, color: MUTED }}>{conf}</div></div>}
                    <div style={{ width: 76, textAlign: "center" }}><div style={{ fontFamily: FONT, fontSize: 22 }}>{k.natTie ? "T-" : "#"}{k.nat}</div><div style={{ fontSize: 11, fontWeight: 800, color: MUTED }}>national</div></div>
                    <button type="button" aria-expanded={!!open[p]} onClick={() => setOpen((o) => ({ ...o, [p]: !o[p] }))} style={chip(!!open[p])}>{qs.length} {qs.length === 1 ? "quote" : "quotes"} {open[p] ? "▴" : "▾"}</button>
                  </div>
                  {open[p] && <div style={{ marginTop: 10 }}><QuoteList quotes={qs} team={slug} kindPrefix={`room-${p}`} note={false} flat /></div>}
                </div>
              );
            })}
          </div>
        </Block>
        <Block id="graphics" title="Graphics" isMobile={isMobile}>
          <Graphic kind="roomsCard" team={slug} isMobile={isMobile} name={`${slug}-position-rooms-2027`} url={depthUrl(slug)} alt={`Where each of ${t.s}'s 2027 position rooms ranks${conf ? ` in the ${conf} and` : ""} nationally, from We-Draft.com`}
            input={{ ...head, kicker: "2027 depth chart rankings", title: `${t.s} position rooms`, conf, rows: PRESS_POS.map((p) => ({ label: POS_TITLE[p], conf: ranks.room[p][slug].conf, nat: ranks.room[p][slug].nat, natOf: ranks.room[p][slug].natOf })) }} />
          <h3 style={{ margin: "26px 2px 10px", fontSize: 16 }}>{conf ? `${conf} rooms, ranked` : "Top 20 rooms"}</h3>
          <PosPicker value={ladder} onChange={setLadder} color={c1} />
          <Graphic kind="ladderCard" team={slug} isMobile={isMobile} name={`${slug}-${ladder.toLowerCase()}-rooms-ranked-2027`} url={roomUrl(slug, ladder)} alt={`${conf || "National"} ${ROOM_NAME[ladder]} rooms ranked for 2027 by We-Draft.com${ranks.room[ladder][slug].conf ? `; ${t.s} is No. ${ranks.room[ladder][slug].conf}` : ""}`}
            input={{ ...head, kicker: "2027 depth chart rankings", title: `${conf || "Top 20"} ${ROOM_NAME[ladder]} rooms`, rows: ladderRows(ranks.room[ladder], peers, x.teams, press, slug) }} />
        </Block>
        <Block id="classes" title="The room by class" isMobile={isMobile}>
          <PosPicker value={klass} onChange={setKlass} color={c1} />
          {page === undefined ? <Loading /> : (
            <>
              <Graphic kind="classCard" team={slug} isMobile={isMobile} name={`${slug}-${klass.toLowerCase()}-room-by-class-2027`} url={roomUrl(slug, klass)} alt={`${t.s}'s projected 2027 ${ROOM_NAME[klass]} room by class: ${cols.map((c) => `${c.label}: ${c.players.map((p) => p.name).join(", ") || "none"}`).join("; ")}. From We-Draft.com`}
                input={{ ...head, kicker: "2027 depth chart by class", title: `${t.s} ${ROOM_NAME[klass]} room`, cols }} />
              {unknown > 0 && <p style={{ margin: "8px 2px 0", fontSize: 13, color: MUTED }}>{unknown} more {unknown === 1 ? "player" : "players"} in this room {unknown === 1 ? "isn't" : "aren't"} shown: {unknown === 1 ? "his" : "their"} class isn&apos;t on file.</p>}
            </>
          )}
        </Block>
        <Block id="quotes" title="Portal and roster quotes" isMobile={isMobile}><QuoteList quotes={quotes} team={slug} /></Block>
        {conf && (
          <Block id="moves" title={`${conf} portal losses`} isMobile={isMobile}>
            <Graphic kind="ladderCard" team={slug} isMobile={isMobile} name={`${conf.toLowerCase().replace(/\W+/g, "-")}-portal-losses-2027`} url={url} alt={`Players lost to the 2027 transfer portal by ${conf} team as of ${date}: ${movers.map((s) => `${press.teams[s].s} ${press.teams[s].out}`).join(", ")}. From We-Draft.com`}
              input={{ ...head, kicker: "2027 transfer portal", title: `${conf}: players lost`, rows: ladderRows(ranks.out, movers, x.teams, press, slug, (s) => String(press.teams[s].out)) }} />
          </Block>
        )}
      </>
    );
  };
  return (
    <Page title={`${team?.School || "College"} Depth Chart and Portal Data for Writers | We-Draft`} canonical={`${SITE}/press/portal/${slug}`} ms={x?.ms} isMobile={isMobile} back={back}>
      <header style={{ background: c1, color: ink, borderRadius: 16, padding: isMobile ? "18px 16px" : "26px 28px", display: "flex", alignItems: "center", gap: 16, minHeight: isMobile ? 70 : 92 }}>
        {logoFor(team) && <img src={logoFor(team)} alt="" style={{ width: isMobile ? 56 : 84, height: isMobile ? 56 : 84, objectFit: "contain", flexShrink: 0 }} />}
        <div>
          <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.16em", textTransform: "uppercase", opacity: 0.85 }}>Writer&apos;s kit</div>
          <h1 style={{ fontFamily: FONT, margin: "4px 0 0", fontSize: isMobile ? 23 : 34, textTransform: "uppercase", lineHeight: 1.05 }}>{team?.School || ""} depth chart and portal</h1>
        </div>
      </header>
      <div style={{ height: 4, background: GOLD, borderRadius: 2, margin: "0 12px 18px" }} />
      <Credit url={depthUrl(slug)} name={`${team?.School || ""} depth chart`} isMobile={isMobile} team={slug} />
      {!x ? <Loading /> : !t ? <NotYet /> : body()}
      <div id="ask"><Ask isMobile={isMobile} team={team?.School || slug} /></div>
      {x && <PortalDirectory teams={x.teams} current={slug} mine={team?.Conference} base="/press/portal" search={search} color={BLUE} isMobile={isMobile} title="Every team's kit" />}
    </Page>
  );
}
