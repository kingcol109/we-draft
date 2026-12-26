// src/components/tv/TvDirectory.jsx
//
// We-Draft TV's front page (/tv, user 2026-12-26): a directory of the videos.
//   • Top: the newest upload big, and beside it ONE recommended list, each
//     video tagged with why it's there (tvKit REASONS) — no ranks, no
//     separate shelves (user: "just a list at top that recommends videos and
//     can say why"):
//       Just uploaded             — the newest uploads
//       Trending on We-Draft.com  — the newest video of a player whose page
//                                   people are reading most this week
//                                   (analytics: player pages, last 7 days)
//       Trending in the Draft Sim — the newest video of a Draft Sim riser
//                                   this week (compSnapshots/simInsights
//                                   years[SIM_YEAR].risers)
//     Uploads lead; the three are dealt in turn, no video twice.
//   • Under it: All videos — every upload, newest first, by tag.
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { collection, getDocs, limit, orderBy, query, where } from "firebase/firestore";
import { db } from "../../firebase";
import { getSiteSnapshot } from "../../utils/siteSnapshots";
import { INSIGHTS_DOC } from "../../utils/draftSim/insights";
import { SIM_YEAR } from "../../utils/draftSim/years";
import { GOLD, INK, DIM, thumbOf, dateText, btn, VideoRow, VideoTile } from "./tvKit";
import TvLogo from "../../assets/WeDraftTV.png";

const PAGE = 12;
const TAGS = ["All", "Draft", "CFB", "Recruiting"];
const LIST = 8; // the recommended list's length

// The players most read this week → their slugs, most views first. The
// players-only query needs the analytics (type, pageViews.last7Days desc)
// index (firestore.indexes.json); until it's built, the busiest pages of any
// kind, players picked out.
async function trendingSlugs(n = 24) {
  const pick = (snap) => snap.docs.map((d) => d.data()).filter((a) => a.type === "player" && a.slug && a.pageViews?.last7Days > 0).map((a) => a.slug);
  try {
    return pick(await getDocs(query(collection(db, "analytics"), where("type", "==", "player"), orderBy("pageViews.last7Days", "desc"), limit(n))));
  } catch {
    return pick(await getDocs(query(collection(db, "analytics"), orderBy("pageViews.last7Days", "desc"), limit(250)))).slice(0, n);
  }
}

// slugs → player ids, 30 to a query.
async function idsBySlug(slugs) {
  const out = {};
  for (let i = 0; i < slugs.length; i += 30) {
    const snap = await getDocs(query(collection(db, "players"), where("Slug", "in", slugs.slice(i, i + 30)))).catch(() => null);
    snap?.docs.forEach((d) => { out[d.data().Slug] = d.id; });
  }
  return out;
}

// The site's trending player ids and the sim's risers (ids), hottest first.
function useTrendingIds() {
  const [ids, setIds] = useState({ site: [], sim: [] });
  useEffect(() => {
    let dead = false;
    (async () => {
      const slugs = await trendingSlugs();
      const bySlug = await idsBySlug(slugs);
      if (!dead) setIds((x) => ({ ...x, site: slugs.map((s) => bySlug[s]).filter(Boolean) }));
    })().catch(() => {});
    getSiteSnapshot(INSIGHTS_DOC).then((ins) => {
      if (!dead) setIds((x) => ({ ...x, sim: (ins?.years?.[SIM_YEAR]?.risers || []).map((r) => r.id) }));
    }).catch(() => {});
    return () => { dead = true; };
  }, []);
  return ids;
}

// The recommended list: [{ v, reason }]. Each source in turn — just
// uploaded, trending on the site, trending in the sim — no video twice.
function recommend(videos, lead, trend) {
  const newestOf = {};
  videos.forEach((v) => v.playerIds.forEach((id) => { if (!newestOf[id]) newestOf[id] = v; }));
  const queues = {
    new: videos.filter((v) => v.id !== lead.id).slice(0, LIST),
    site: trend.site.map((id) => newestOf[id]).filter(Boolean),
    sim: trend.sim.map((id) => newestOf[id]).filter(Boolean),
  };
  const used = new Set([lead.id]);
  const out = [];
  const order = ["new", "site", "sim"];
  for (let round = 0; out.length < LIST && order.some((k) => queues[k].length); round += 1) {
    order.forEach((k) => {
      while (queues[k].length && out.length < LIST) {
        const v = queues[k].shift();
        if (used.has(v.id)) continue;
        used.add(v.id);
        out.push({ v, reason: k });
        break;
      }
    });
  }
  return out;
}

function Featured({ lead, list, narrow }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: narrow ? "1fr" : "minmax(0, 1.7fr) minmax(300px, 1fr)", gap: 16 }}>
      <Link to={`/tv/${lead.slug}`} state={{ autoplay: true }} className="wd-tv-feature" style={{ position: "relative", display: "block", aspectRatio: "16 / 9", borderRadius: narrow ? 0 : 12, overflow: "hidden", background: "#000", textDecoration: "none", alignSelf: "start" }}>
        <img src={thumbOf(lead)} alt="" referrerPolicy="no-referrer" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(5,10,20,.92) 0%, rgba(5,10,20,.25) 45%, transparent 70%)" }} />
        <span className="wd-tv-play" style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)", width: 74, height: 74, borderRadius: "50%", background: "rgba(0,0,0,.6)", border: `3px solid ${GOLD}`,
          display: "flex", alignItems: "center", justifyContent: "center", transition: "transform .15s" }}>
          <svg width="26" height="30" viewBox="0 0 26 30" aria-hidden="true" style={{ marginLeft: 5 }}><path d="M0 0 L26 15 L0 30 Z" fill="#fff" /></svg>
        </span>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: narrow ? 14 : 22 }}>
          <span style={{ display: "inline-block", padding: "3px 9px", borderRadius: 6, background: GOLD, color: "#111", fontSize: 11, fontWeight: 900, letterSpacing: ".12em" }}>JUST UPLOADED</span>
          <div style={{ color: "#fff", fontWeight: 900, fontSize: narrow ? 20 : 30, lineHeight: 1.1, marginTop: 8, textShadow: "0 2px 10px rgba(0,0,0,.6)" }}>{lead.title}</div>
          <div style={{ color: INK, fontSize: 12, fontWeight: 800, marginTop: 6, opacity: 0.85 }}>{dateText(lead.date)}</div>
        </div>
      </Link>
      {/* The list runs as tall as the featured video on wide screens, and scrolls. */}
      <div style={{ position: "relative", minHeight: narrow ? 0 : 200 }}>
        <div className={narrow ? undefined : "wd-tv-scroll"} style={narrow ? { padding: "0 6px" } : { position: "absolute", inset: 0, overflowY: "auto", paddingRight: 6 }}>
          <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: ".14em", textTransform: "uppercase", color: GOLD, padding: "0 6px 6px" }}>Recommended</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {list.map(({ v, reason }) => <VideoRow key={v.id} v={v} reason={reason} compact={narrow} />)}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function TvDirectory({ videos, narrow }) {
  const trend = useTrendingIds();
  const [tag, setTag] = useState("All");
  const [shown, setShown] = useState(PAGE);
  const lead = videos[0];
  const list = useMemo(() => (lead ? recommend(videos, lead, trend) : []), [videos, lead, trend]);
  const all = tag === "All" ? videos : videos.filter((v) => v.tags.includes(tag));

  if (!lead) {
    return <div style={{ padding: 60, textAlign: "center", fontSize: 20, fontWeight: 900, color: "#fff" }}>No videos yet.</div>;
  }
  return (
    <div>
      <div style={{ padding: narrow ? "4px 12px 14px" : "4px 2px 18px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
        <img src={TvLogo} alt="We-Draft TV" style={{ height: narrow ? 30 : 44, width: "auto", display: "block" }} />
        <div style={{ maxWidth: 600 }}>
          <h1 style={{ margin: 0, fontSize: narrow ? 17 : 20, fontWeight: 900, color: "#fff", letterSpacing: "-.01em", lineHeight: 1.2 }}>All-22 NFL Draft Film Breakdowns</h1>
          <p style={{ margin: "5px 0 0", fontSize: 13, fontWeight: 700, color: DIM, lineHeight: 1.5 }}>
            Every rep, every snap: All-22 film breakdowns of the top NFL Draft prospects, from first-round locks to the sleepers rising up boards.
            Each video comes with the player's scouting card beside the film: his community grade, where the Draft Sim has him going, and what scouts are saying.
          </p>
        </div>
      </div>

      <Featured lead={lead} list={list} narrow={narrow} />

      <section style={{ marginTop: 34, padding: narrow ? "0 6px" : 0 }}>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: "#fff", letterSpacing: "-.01em" }}>All videos</h2>
            <div style={{ fontSize: 12, fontWeight: 700, color: DIM, marginTop: 3 }}>{videos.length} videos, newest first</div>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {TAGS.map((t) => (
              <button key={t} type="button" onClick={() => { setTag(t); setShown(PAGE); }}
                style={{ ...btn(tag === t ? GOLD : "transparent", tag === t ? "#111" : INK, tag === t ? GOLD : "rgba(255,255,255,.3)"), padding: "6px 12px", fontSize: 11 }}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${narrow ? 150 : 230}px, 1fr))`, gap: 8 }}>
          {all.slice(0, shown).map((v) => <VideoTile key={v.id} v={v} />)}
        </div>
        {all.length === 0 && <div style={{ color: DIM, fontWeight: 800, padding: 20 }}>No {tag} videos yet.</div>}
        {shown < all.length && (
          <button type="button" onClick={() => setShown((n) => n + PAGE)} style={{ ...btn("transparent", INK, "rgba(255,255,255,.3)"), width: "100%", justifyContent: "center", marginTop: 14 }}>
            Show more videos
          </button>
        )}
      </section>
    </div>
  );
}
