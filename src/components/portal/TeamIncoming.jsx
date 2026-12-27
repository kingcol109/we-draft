// src/components/portal/TeamIncoming.jsx
//
// A team portal page's incoming transfers (/portal/{school} —
// pages/TransferPortal.jsx), in the WX layout the mocks and Portal News have
// (user, 2026-12-27): players with an action shot first — his graphic as a
// flip card — then the ones with only a headshot, each by stars
// (utils/portalCommits.js incomingOrder). An ad after every 5th. On phones
// the page's video sits under the first player, as it does under a team
// mock's first pick.
//
// rows: the portal board's rows committed here. His Portal News entry, when
// he has one, brings his photo pick, design and stats, so the graphic is the
// very same image there and here. A commitment shows at once with his
// graphic and stats; the write-up follows (Admin → Transfer Portal →
// Commit Write-ups).
import { Fragment, useEffect, useMemo, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../../firebase";
import AdSlot from "../../ads/AdSlot";
import { placedShots } from "../PortalNewsGraphic";
import { FLIP_CSS } from "../ScoutCard";
import { formatHeight, parseHeight } from "../boardKit";
import { fetchPortalTeamPage } from "../../utils/portalData";
import { portalTeamSlug } from "../../utils/portalTeams";
import { portalImageUrl } from "../../utils/portalNews";
import { adAfter, commitNote, entryOfRow, graphicStamp, incomingOrder, liveEntry } from "../../utils/portalCommits";
import { PlayerRow, HeadshotRow, graphicAlt } from "./PortalRows";

const wdOf = (r) => r.wd || (String(r.id || "").includes(":") ? "" : r.id);
const read = (col, id) => getDoc(doc(db, col, id)).then((s) => [id, s.exists() ? s.data() : null]).catch(() => [id, null]);

// The incoming class, ready to draw — undefined until the photos are in (the
// order depends on them). teamRows: this team's roster rows (his 2026 line,
// once the team page has been rebuilt with him on it).
export function useIncoming({ rows, news, commits, teamRows }) {
  const [docs, setDocs] = useState({ photos: {}, players: {} });
  const key = (rows || []).map((r) => `${wdOf(r)}${r.Eligible ? "" : "?"}`).join(",");
  const ids = (rows || []).map(wdOf).filter(Boolean);
  useEffect(() => {
    if (!ids.length) return undefined;
    let live = true;
    // (A row that isn't his own record — a manual entry — reads it too.)
    const bare = rows.filter((r) => wdOf(r) && !r.Eligible).map(wdOf);
    Promise.all([Promise.all(ids.map((id) => read("playerPhotos", id))), Promise.all(bare.map((id) => read("players", id)))])
      .then(([ph, pl]) => { if (live) setDocs((d) => ({ photos: { ...d.photos, ...Object.fromEntries(ph) }, players: { ...d.players, ...Object.fromEntries(pl) } })); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // Season lines for players with no stats on an entry: from the team page
  // they're on — this one, else their old school's (one read a school).
  const [oldRows, setOldRows] = useState({});
  const needLine = (rows || []).filter((r) => r.poolId && r.from && !(teamRows || []).some((x) => String(x.id) === String(r.poolId) && x.sl));
  const lineKey = [...new Set(needLine.map((r) => r.from))].sort().join("|");
  useEffect(() => {
    if (!lineKey || teamRows === undefined) return undefined;
    let live = true;
    Promise.all(lineKey.split("|").map((s) => fetchPortalTeamPage(portalTeamSlug(s)).catch(() => null)))
      .then((pages) => { if (live) setOldRows(Object.fromEntries(pages.flatMap((d) => (d?.roster || []).filter((x) => x.sl).map((x) => [String(x.id), x.sl])))); });
    return () => { live = false; };
  }, [lineKey, teamRows === undefined]); // eslint-disable-line react-hooks/exhaustive-deps

  return useMemo(() => {
    if (!rows || news === undefined || commits === undefined || ids.some((id) => !(id in docs.photos))) return undefined;
    const entries = news?.entries || [];
    const list = rows.map((r) => {
      const wd = wdOf(r);
      const player = r.Eligible ? r : docs.players[wd] || null;
      const base = entryOfRow(r);
      const saved = entries.find((e) => (wd && e.id === wd) || (e.cfbdId && e.cfbdId === base.cfbdId)) || null;
      const on = saved ? liveEntry(saved, player) || saved : base;
      const line = teamRows?.find((x) => String(x.id) === String(r.poolId))?.sl || oldRows[String(r.poolId)] || "";
      // The board's row is where he is now; the entry adds what the admin set.
      const entry = {
        ...on, status: "committed", projected: false, from: base.from, to: base.to, date: base.date || on.date, slug: on.slug || player?.Slug || "",
        stars: r.stars || null, statLine: line, statSeason: "", note: commitNote(commits, { wd, pid: r.poolId }) || (on.status === "committed" ? on.note : ""),
        bio: [r.HeightInches || parseHeight(r.Height) ? formatHeight(r.HeightInches || parseHeight(r.Height)) : "", r.Weight ? `${r.Weight} lbs` : "",
          r.elig != null ? `${r.eligEst ? "~" : ""}${r.elig} year${r.elig === 1 ? "" : "s"} of eligibility` : ""].filter(Boolean),
      };
      const photos = wd ? docs.photos[wd] : null;
      return { ...r, entry, player, photos, shot: placedShots(photos).length > 0 };
    });
    return incomingOrder(list, (x) => x.shot);
  }, [rows, news, commits, docs, teamRows, oldRows, key]); // eslint-disable-line react-hooks/exhaustive-deps
}

// The first graphic in the class: the page's share image. → { url, alt } | null
export function leadGraphic(list) {
  const x = (list || []).find((r) => r.shot && r.entry.slug);
  if (!x) return null;
  const shots = placedShots(x.photos);
  const shot = shots.find((s) => s.url === x.entry.shot) || shots[0];
  return { url: portalImageUrl(x.entry.slug, false, graphicStamp(x.entry, shot), "png"), alt: graphicAlt(x.entry) };
}

export default function TeamIncoming({ list, schools, isMobile, afterFirst = null }) {
  // /portal/{school}#{player} (Portal News, his profile): to him, once the
  // list is drawn — the browser looked for him before he was there.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id || !list.some((x) => x.entry.slug === id)) return undefined;
    const go = () => document.getElementById(id)?.scrollIntoView();
    go();
    const t = setTimeout(go, 700); // (again once what's above him has settled)
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <style>{FLIP_CSS}</style>
      <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: isMobile ? 0 : 14 }}>
        {list.map((x, i) => {
          const Row = x.shot ? PlayerRow : HeadshotRow;
          return (
            <Fragment key={x.entry.id}>
              <li id={x.entry.slug || undefined} style={{ scrollMarginTop: 90, minWidth: 0 }}>
                <Row entry={x.entry} i={i} photos={x.photos} player={x.player} schools={schools} isMobile={isMobile} served teamPage />
              </li>
              {i === 0 && afterFirst && <li style={{ minWidth: 0 }}>{afterFirst}</li>}
              {adAfter(i, list.length) && <li style={{ minWidth: 0 }}><AdSlot name="portal-list" index={Math.floor(i / 5)} quiet style={{ margin: "10px 0" }} /></li>}
            </Fragment>
          );
        })}
      </ol>
    </>
  );
}
