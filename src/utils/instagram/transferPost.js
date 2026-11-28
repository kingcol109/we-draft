// src/utils/instagram/transferPost.js
//
// A Transfer Portal post (kind "portal" | "transfer") from its player and
// saved state, the same on the desktop maker (AdminInstagram TransferMaker)
// and on Admin → Go → Posts on a phone (user, 2026-11-28: a generic post is
// saved ahead; when he commits, pick the school and it's branded).
//   loadTransferPlayer(p)        what the post reads about him
//   transferInputFor({...})      → transfer.js's input
//   drawTransfer(input)          → { slides: [{ name, svg }], frame }
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "../../firebase";
import { getSiteSnapshot } from "../siteSnapshots";
import { NFL_TEAMS } from "../coachHistory";
import { STATS_SEASON, DEFAULT_STATS, statLabel, statValue, seasonKeys } from "../risers";
import { scoutingReport } from "./spotlight";
import { transferInput, transferSlides, transferFrame, transferImageUrls, TRANSFER_STATS, TRANSFER_FRAME_WINDOWS } from "./transfer";
import { envFor, loadFeatureImage } from "../../components/SocialMakerKit";
import WdLogo from "../../assets/Logo2.png";
import WdBadge from "../../assets/wd-badge.png";

export { STATS_SEASON };
// The window a post's video shows in.
export const transferWindow = (kind) => TRANSFER_FRAME_WINDOWS[kind === "transfer" ? "transfer" : "portal"];

// → { action, stats, report }: his action shots (placed ones first), his
// season line (CFBD), his scouting report.
export async function loadTransferPlayer(p) {
  const [photoSnap, evalSnap, classSnap, cfbdSnap] = await Promise.all([
    getDoc(doc(db, "playerPhotos", p.id)),
    getDocs(collection(db, "players", p.id, "evaluations")),
    getSiteSnapshot(`class_${p.Eligible}_${p.Position}`),
    getDocs(query(collection(db, "cfbdPlayers"), where("wedraftPlayerId", "==", p.id))).catch(() => null),
  ]);
  const ph = photoSnap.exists() ? photoSnap.data() : {};
  const action = [...(ph.action || [])].sort((a, b) => (b?.firstPick ? 1 : 0) - (a?.firstPick ? 1 : 0));
  const lines = (cfbdSnap?.docs || []).map((d) => d.data()).filter((d) => d.mappingStatus !== "rejected");
  const season = (lines.find((d) => d.seasons?.[STATS_SEASON] && d.mappingStatus === "verified") || lines.find((d) => d.seasons?.[STATS_SEASON]))?.seasons?.[STATS_SEASON] || null;
  const has = (k) => statValue(season, k) !== "";
  const extra = seasonKeys(season).flatMap(([c, ks]) => ks.map((k) => `${c}.${k}`));
  const keys = [...new Set([...(DEFAULT_STATS[p.Position] || []).filter(has), ...extra.filter(has)])].slice(0, TRANSFER_STATS);
  const stats = keys.map((key) => ({ key, label: statLabel(key), value: statValue(season, key) }));
  return { action, stats, report: scoutingReport({ player: p, evaluations: evalSnap.docs.map((d) => d.data()), classSnap, teamNames: NFL_TEAMS }) };
}

let schoolsP = null;
export function loadSchools() {
  if (!schoolsP) schoolsP = getDocs(collection(db, "schools")).then((snap) => snap.docs.map((d) => d.data()).filter((s) => s.School).sort((a, b) => a.School.localeCompare(b.School)));
  return schoolsP;
}

// The input, from the maker's state ({ fromName, toName, carousel, photoUrl,
// focus, adjust, kicker, headline, note, design, showStats }).
export function transferInputFor({ kind, state: s = {}, player, data, schools }) {
  const school = (name) => (schools || []).find((x) => x.School === name) || {};
  return {
    ...transferInput({
      kind, design: s.design || "welcome", player, from: school(s.fromName), fromName: s.fromName || "", to: school(s.toName), toName: s.toName || "",
      photo: s.photoUrl ? { url: s.photoUrl } : null, report: data.report, carousel: !!s.carousel, kicker: s.kicker || "", headline: s.headline || "", note: s.note || "",
      brandLogo: WdLogo, badgeLogo: WdBadge,
      stats: s.showStats !== false ? data.stats : [], statsTitle: `${STATS_SEASON} season${s.fromName ? ` at ${s.fromName}` : ""}`,
    }),
    focus: s.focus || "center", adjust: s.adjust || { x: 0, y: 0, scale: 1 },
  };
}

// → { slides, frame, missingPhoto }
export async function drawTransfer(input) {
  const env = await envFor(input, input.photo ? { [input.photo]: loadFeatureImage(input.photo, true) } : {}, transferImageUrls(input));
  return { slides: transferSlides(input, env), frame: transferFrame(input, env), missingPhoto: !!input.photo && !env.images[input.photo] };
}
