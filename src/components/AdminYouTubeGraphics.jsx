// src/components/AdminYouTubeGraphics.jsx
//
// Admin → Videos → Graphics → Thumbnail / Outline: the YouTube videos'
// thumbnails and outlines (the frame round a cut-up), by template — Ice Cold
// (utils/youtube/icecold.js) and, for thumbnails, Game Review
// (utils/youtube/gamereview.js: every element moved, sized and spaced —
// GameReviewControls.jsx) and Transfer Portal (utils/youtube/portalthumb.js —
// PortalThumbControls.jsx) and Film Breakdown Live (the thumbnail is Game
// Review on jersey mesh; the outline is utils/youtube/filmlive.js). Thumbnails can be saved with their metadata and
// put on the video they went up on (ThumbLibrary.jsx), for Thumb Analytics. Pick a player and his info fills in:
// his name, position and size, his school's logo, his career table from ESPN
// (the season in progress starred, with its games from his ESPN game log)
// and his photos (playerPhotos) for the thumbnail's cutout.
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, where } from "firebase/firestore";
import { db } from "../firebase";
import { field, label, btn, linkBtn, fileName, loadDataImage, loadFeatureImage, svgToBlob, downloadSvg, useSvgUrls, useDragAdjust, PhotoAdjust, NO_ADJUST, loadFont, measure as bebasMeasure } from "./SocialMakerKit";
import { liveSeason, outlineTable, loadCutupPlayer } from "../utils/youtube/cutupPlayer";
import { cutupText, filmLiveText, statLineOf, TITLE_MAX } from "../utils/youtube/videoText";
import { ICE_W, ICE_H, SCRIPT, BOLD_WEIGHT, iceOutline, iceOutlineImageUrls, iceThumb, iceThumbImageUrls } from "../utils/youtube/icecold";
import { GR_W, GR_NAME_FONT, GR_HEAD_FONT, GR_DEFAULTS, FL_DEFAULTS, SITE_COLORS, gameReview, gameReviewImageUrls, gameReviewBoxes } from "../utils/youtube/gamereview";
import { localFontCss } from "../utils/youtube/localFonts";
import { thumbMeta } from "../utils/youtube/thumbStore";
import GameReviewControls, { defaultLayout, LocalFontsNotice, PaletteToggle } from "./GameReviewControls";
import { flOutline, flOutlineImageUrls } from "../utils/youtube/filmlive";
import PortalThumbControls from "./PortalThumbControls";
import { portalThumb, portalThumbImageUrls, portalThumbBoxes, portalDefaults } from "../utils/youtube/portalthumb";
import ThumbLibrary from "./ThumbLibrary";
import IceStudio from "./studio/IceStudio";
import GameReviewStudio from "./gameReview/GameReviewStudio";
import GameReviewEdit from "./gameReview/GameReviewEdit";
import { drawFrame, ensureFrameFonts, frameImages } from "../utils/youtube/gameReviewFrame";
import { espnGamelog, statOptions } from "./AdminSideGraphics";
import SavedVideos from "./studio/SavedVideos";
import { CMP_ATT, GR_STAT_DEFAULTS, cmpAttOf, gameLine, grPosGroup } from "../utils/youtube/gameReviewStats";
import { filmLeaders } from "../utils/film/filmLeaders";
import WdLogo from "../assets/Logo2.png";
import { savedReviewThumb } from "../utils/youtube/thumbOpen";
import KcsLogo from "../assets/KingColdSports.png";

// The Ice Cold thumbnail name's place + spacing (iceThumb nameLay): px moved, line ×, letter px, gap ×.
const NAME_LAY = { x: 0, y: 0, line: 1, letter: 0, gap: 1 };

const TEMPLATES = { thumbnail: [{ id: "icecold", name: "Ice Cold" }, { id: "gamereview", name: "Game Review" }, { id: "portal", name: "Transfer Portal" }, { id: "filmlive", name: "Film Breakdown Live" }], outline: [{ id: "icecold", name: "Ice Cold" }, { id: "filmlive", name: "Film Breakdown Live" }] };
const hex6 = (v) => (/^#?[0-9a-f]{6}$/i.test(String(v || "").trim()) ? `#${String(v).trim().replace("#", "").toLowerCase()}` : "");
// Game Review measures in its own fonts (localFonts.js), not cached: they load after the first draw.
// which: "name" (Black Lives) | "headline" (Milker) | "plain" (Arial bold — Film Breakdown Live's table).
function grMeasure(text, size, which) {
  measureCtx.font = which === "plain" ? `800 ${size}px Arial, sans-serif` : `${size}px "${which === "name" ? GR_NAME_FONT : GR_HEAD_FONT}", "Arial Black", sans-serif`;
  return measureCtx.measureText(String(text)).width;
}
const CTA = "More cut-ups every week"; // no We-Draft plug on screen (user, 2026-12-29); drawn in capitals
// Ice Cold Cut-Ups recommends players with lots of this season's film (user, 2026-11-29).
const FILM_SEASON = liveSeason() || String(new Date().getFullYear());
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const filmLine = (f) => `${f.plays} play${f.plays === 1 ? "" : "s"} · ${mmss(f.secs)} · ${f.opps} opponent${f.opps === 1 ? "" : "s"}`;


// Measuring in this computer's fonts (Magneto is its bold face; Franklin
// Gothic Demi, to a browser, is "Franklin Gothic" at 600).
const measureCtx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
const widths = new Map();
function measure(text, size, family) {
  const key = `${family}|${size}|${text}`;
  if (!widths.has(key)) {
    measureCtx.font = family === SCRIPT ? `bold ${size}px "Magneto"` : `${BOLD_WEIGHT} ${size}px "Franklin Gothic"`;
    widths.set(key, measureCtx.measureText(String(text)).width);
  }
  return widths.get(key);
}
// Is a font on this computer? (A missing one measures like its fallback.)
function hasFont(css) {
  const t = "Ice-Cold Cut-Ups 0123 WMB";
  return ["monospace", "serif"].some((fb) => {
    measureCtx.font = `${css}, ${fb}`;
    const a = measureCtx.measureText(t).width;
    measureCtx.font = `${css.replace(/"[^"]+"/, "zzNoSuchFont")}, ${fb}`;
    return a !== measureCtx.measureText(t).width;
  });
}




// The Game Review frame on a canvas (a sample play in the panel, sections 1–4 on the tracker).
const GrFramePreview = forwardRef(function GrFramePreview({ input }, ref) {
  const cv = useRef(null);
  useEffect(() => {
    let c = false;
    Promise.all([ensureFrameFonts(), frameImages([input.logo, input.wdLogo, ...(input.games || []).map((g) => g.logo)])]).then(([, im]) => {
      if (c || !cv.current) return;
      drawFrame(cv.current, input, { play: { n: 1, total: 12, opp: (input.games || [])[0]?.opp || "Opponent", year: "2026", logo: (input.games || [])[0]?.logo } }, im);
    });
    return () => { c = true; };
  }, [input]);
  useImperativeHandle(ref, () => ({
    // A small JPEG of the frame for the saved card.
    thumb: () => {
      const c = cv.current;
      if (!c) return "";
      const t = document.createElement("canvas");
      t.width = 384;
      t.height = 216;
      t.getContext("2d").drawImage(c, 0, 0, 384, 216);
      try { return t.toDataURL("image/jpeg", 0.75); } catch { return ""; }
    },
    download: (base) => cv.current?.toBlob((b) => {
      if (!b) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      a.download = `${base}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }, "image/png"),
  }));
  return <canvas ref={cv} width={1920} height={1080} style={{ width: "100%", display: "block", borderRadius: "10px", background: "repeating-conic-gradient(#d9dee6 0% 25%, #fff 0% 50%) 50% / 24px 24px" }} />;
});

// pkg "icecold" (Videos → Packages → Ice Cold Cut-Ups, user 2026-11-29): the
// Ice Cold outline + thumbnail together (the player kept between them), and
// EDIT — the cut-up itself, straight film in the outline (studio/IceStudio.jsx).
// pkg "gamereview" (Videos → Packages → Game Review, user 2026-11-30): the
// same package — Outline (the Game Review frame, utils/youtube/gameReviewFrame.js:
// the Draft Breakdown look, his school's colors by default)
// + Thumbnail (the Game Review template) — with RECORD (gameReview/
// GameReviewStudio.jsx: the film live + face cam + mic, takes into Live Drop)
// and EDIT (gameReview/GameReviewEdit.jsx: the Live Drop takes in the frame → MP4).
export default function AdminYouTubeGraphics({ kind: kindProp, pkg = "" }) {
  const isReview = pkg === "gamereview";
  const [pkgKind, setPkgKind] = useState(kindProp || "outline");
  const kind = pkg ? pkgKind : kindProp;
  const [editing, setEditing] = useState(false); // EDIT (pkg): the studio open — Game Review: "record" | "edit"
  const [chapters, setChapters] = useState(""); // EDIT's trait groups as YouTube chapters (pkg), into the description
  const templates = TEMPLATES[kind] || [];
  const [templatePicked, setTemplate] = useState(pkg || templates[0]?.id || "");
  // Game Review's package: its outline is the Film Breakdown Live frame, its thumbnail Game Review.
  const template = isReview ? (kind === "outline" ? "grframe" : "gamereview") : templatePicked;
  // The Game Review frame's colors: his school's (default) or the site's.
  const [grPalette, setGrPalette] = useState(() => { try { return localStorage.getItem("wd.grFrame.palette") || "school"; } catch { return "school"; } });
  useEffect(() => { try { localStorage.setItem("wd.grFrame.palette", grPalette); } catch { /* private window */ } }, [grPalette]);
  const [players, setPlayers] = useState(null);
  // (Ice Cold Cut-Ups) each player's film this season: { [playerId]: { plays, secs, opps } }.
  const [film, setFilm] = useState(null);
  useEffect(() => {
    if (!pkg) return undefined;
    let c = false;
    filmLeaders(FILM_SEASON).then((f) => { if (!c) setFilm(f); }).catch(() => { if (!c) setFilm({}); });
    return () => { c = true; };
  }, [pkg]);
  const [search, setSearch] = useState("");
  const [p, setP] = useState(null); // { player, school, photos: { action, headshot }, espn, games }
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [env, setEnv] = useState(null);
  const [fonts, setFonts] = useState({ script: true, bold: true });
  // Both
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  // Outline
  const [sub, setSub] = useState("");
  const [cat, setCat] = useState("");
  const [avg, setAvg] = useState(false);
  const [live, setLive] = useState(liveSeason());
  const [games, setGames] = useState(0);
  const [logo, setLogo] = useState("");
  const [number, setNumber] = useState("");
  // The YouTube text: what's been typed over the generated title / description / comment.
  const [textEdits, setTextEdits] = useState({});
  const [copied, setCopied] = useState("");
  const [cta, setCta] = useState(CTA);
  const [fillWindow, setFillWindow] = useState(false);
  // Thumbnail
  const [tag, setTag] = useState(`${liveSeason() || new Date().getFullYear()} Film`);
  const [nameSize, setNameSize] = useState(1);
  const [tagSize, setTagSize] = useState(1);
  const [nameLay, setNameLay] = useState(NAME_LAY); // the name's place + spacing (Ice Cold thumbnail)
  const [tagStyle, setTagStyle] = useState("film"); // film = the frozen film-strip tag; pill = the old one
  const [photo, setPhoto] = useState("");
  const [cutout, setCutout] = useState(true);
  const [iceEdge, setIceEdge] = useState(true);
  const [showLogo, setShowLogo] = useState(false);
  const [adjust, setAdjust] = useState(NO_ADJUST);
  const [photoUrl, setPhotoUrl] = useState("");
  const [seed, setSeed] = useState(11);
  const drag = useDragAdjust(setAdjust, ICE_W);
  // Game Review, and Film Breakdown Live's thumbnail (Game Review on jersey mesh, its own settings).
  const isFl = template === "filmlive";
  const isGr = kind === "thumbnail" && (template === "gamereview" || isFl);
  // Film Breakdown Live's outline (filmlive.js).
  const isFlo = kind === "outline" && isFl;
  const [gr, setGr] = useState(() => ({ ...GR_DEFAULTS, color: "#0055a5", accent: "#f6a21d", headColor: "#ffffff", dotColor: "", layout: defaultLayout() }));
  // Film Breakdown Live: the site's colors unless palette is "school".
  const [fl, setFl] = useState(() => ({ ...FL_DEFAULTS, ...SITE_COLORS, headColor: "#ffffff", dotColor: "", layout: defaultLayout("flLayoutDefault"), title: isReview ? "Game Review" : "Film Breakdown", live: !isReview }));
  // The one being edited.
  const g = isFl ? fl : gr;
  const setG = isFl ? setFl : setGr;
  const [grSel, setGrSel] = useState("headline");
  const [grFonts, setGrFonts] = useState({ css: "", missing: [] });
  useEffect(() => { if (isGr || isFlo) localFontCss().then(setGrFonts).catch(() => {}); }, [isGr, isFlo]);
  // Transfer Portal: the look, the schools, the words (portalthumb.js), Bebas (bundled).
  const isPt = kind === "thumbnail" && template === "portal";
  const [pt, setPt] = useState(() => ({ kind: "portal", fromName: "", toName: "", ...portalDefaults("portal"), wordsTouched: false, layout: defaultLayout("ptLayoutDefault") }));
  const [schools, setSchools] = useState(null);
  const [bebasCss, setBebasCss] = useState("");
  useEffect(() => {
    if (isReview && !schools) getDocs(collection(db, "schools")).then((snap) => setSchools(snap.docs.map((d) => d.data()).filter((x) => x.School).sort((a, b) => a.School.localeCompare(b.School)))).catch(() => setSchools([]));
    if (!isPt) return;
    if (!bebasCss) loadFont().then(setBebasCss).catch(() => {});
    if (!schools) getDocs(collection(db, "schools")).then((snap) => setSchools(snap.docs.map((d) => d.data()).filter((x) => x.School).sort((a, b) => a.School.localeCompare(b.School)))).catch(() => setSchools([]));
  }, [isPt]); // eslint-disable-line react-hooks/exhaustive-deps
  // The template with its own layout (Game Review, Transfer Portal): what's dragged on the preview.
  const tpl = isGr ? "gr" : isPt ? "pt" : isFlo ? "flo" : "ice";
  // The saved thumbnail that's open (ThumbLibrary.jsx), or null.
  const [savedId, setSavedId] = useState(null);

  useEffect(() => {
    const check = () => setFonts({ script: hasFont('bold 40px "Magneto"'), bold: hasFont(`${BOLD_WEIGHT} 40px "Franklin Gothic"`) });
    check();
    document.fonts?.ready.then(check).catch(() => {});
  }, []);
  useEffect(() => {
    getDocs(collection(db, "players")).then((snap) => setPlayers(snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .filter((x) => x.First && x.Last).sort((a, b) => a.Last.localeCompare(b.Last) || a.First.localeCompare(b.First))))
      .catch((e) => setMsg(`Couldn't load players: ${e.message}`));
  }, []);

  // restore: opening a saved thumbnail (its own settings go on after).
  const pick = async (pl, restore = false) => {
    setSearch("");
    setBusy(true);
    setMsg("Loading…");
    try {
      const c = await loadCutupPlayer(pl);
      setP(c);
      setTextEdits({});
      setFirst(pl.First);
      setLast(pl.Last);
      setSub(c.sub);
      setCat(c.groups[0] || "");
      setLive(c.season);
      setGames(c.games);
      setLogo(c.logo);
      setNumber(c.jersey);
      setPhoto(c.photos.action[0]?.url || c.photos.headshot || "");
      setCutout(true);
      setAdjust(NO_ADJUST);
      setGr((x) => ({ ...x, color: hex6(c.school.Color1) || x.color, accent: hex6(c.school.Color2) || x.accent, dotColor: "" }));
      setFl((x) => (x.palette === "school" ? { ...x, color: hex6(c.school.Color1) || x.color, accent: hex6(c.school.Color2) || x.accent, dotColor: "" } : x));
      {
        // A player already resolved to a new school has it as School, the old one as PriorSchool.
        const resolved = !pl.InPortal && !!pl.PriorSchool;
        const ptKind = resolved ? "transfer" : "portal";
        const toName = resolved ? pl.School || "" : "";
        setPt((x) => ({ ...x, kind: ptKind, fromName: pl.PortalOriginalSchool || (resolved ? pl.PriorSchool : pl.School) || "", toName, ...portalDefaults(ptKind, toName), wordsTouched: false }));
      }
      if (!restore) setSavedId(null);
      if (isReview && !restore) await applyReviewThumb(pl.id).catch(() => null);
      setGrGames(null);
      setGrStats(null);
      setMsg(c.problem || (!c.photos.action.length && kind === "thumbnail" ? "He has no action shots in Photos, so this is his headshot. Add one in Content → Photos, or paste or upload a cutout below." : ""));
    } catch (e) {
      setMsg(`Couldn't load him: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const table = useMemo(() => (p?.espn && cat ? outlineTable(p.espn, cat, p.player.Position, { avg, live }) : null), [p, cat, avg, live]);
  // The video's season: the one in progress, else his latest.
  const videoSeason = live || table?.rows?.[table.rows.length - 1]?.year || "";
  const generated = useMemo(() => (kind === "outline" && p ? (isFl || isReview ? filmLiveText : cutupText)({
    first, last, position: p.player.Position, school: p.player.School, mascot: p.school.Mascot, eligible: p.player.Eligible, slug: p.player.Slug,
    season: videoSeason, statLine: statLineOf(table, videoSeason), games: live && live === videoSeason ? Number(games) || 0 : 0,
  }) : null), [kind, isFl, isReview, p, first, last, videoSeason, table, live, games]);
  // The cut-up's chapters (its trait groups, from EDIT) go in the description, up top.
  const withChapters = (k, v) => {
    if (k !== "description" || !pkg || !chapters) return v;
    const parts = String(v).split("\n\n");
    return [parts[0], `Chapters:\n${chapters}`, ...parts.slice(1)].join("\n\n");
  };
  const ytText = generated ? Object.fromEntries(Object.keys(generated).map((k) => [k, textEdits[k] ?? withChapters(k, generated[k])])) : null;
  const copy = (k) => navigator.clipboard.writeText(ytText[k]).then(() => { setCopied(k); setTimeout(() => setCopied(""), 1500); }).catch(() => setMsg("Couldn't copy — select the text and copy it."));
  const schoolBy = useMemo(() => Object.fromEntries((schools || []).map((x) => [x.School.toLowerCase(), x])), [schools]);
  const schoolOf = (name) => {
    const x = schoolBy[String(name || "").trim().toLowerCase()] || {};
    return { name: x.School || name || "", color: x.Color1 || "", color2: x.Color2 || "", logo: x.LogoDark || x.Logo1 || "" };
  };
  const input = useMemo(() => (kind === "outline"
    ? { first, last, sub, table, games: Number(games) || 0, number, logo, cta, fillWindow, seed, ...(isFl ? { color: fl.color, accent: fl.accent, title: fl.title, live: fl.live, topLogo: KcsLogo, brandLogo: WdLogo, logoWhite: fl.logoWhite } : {}) }
    : isPt
      ? { kind: pt.kind, first, last, kicker: pt.kicker, headline: pt.headline, from: schoolOf(pt.fromName), to: schoolOf(pt.toName), photo, adjust, brandLogo: WdLogo, layout: pt.layout, flip: pt.flip === true }
      : isGr
      ? { name: `${first} ${last}`.trim(), headline: g.headline, color: g.color, accent: g.accent, headColor: g.headColor, dotColor: g.dotColor, dots: g.dots, texture: g.texture, mesh: g.mesh, featureName: !!g.featureName, nameColor: g.nameColor, photo, adjust, brandLogo: WdLogo, logoWhite: g.logoWhite, photoBehind: g.photoBehind, layout: g.layout, badge: g.badge }
      : { name: `${first} ${last}`.trim(), tag, nameSize, tagSize, nameLay, tagStyle, photo, adjust, logo, showLogo, iceEdge, seed }), [kind, isGr, isPt, isFl, gr, fl, pt, schoolBy, first, last, sub, table, games, number, logo, cta, fillWindow, tag, nameSize, tagSize, nameLay, tagStyle, photo, adjust, showLogo, iceEdge, seed]); // eslint-disable-line react-hooks/exhaustive-deps

  // The images: the photo cut out (or as it is), the rest as they are.
  const urls = useMemo(() => (kind === "outline" ? (isFl ? flOutlineImageUrls(input) : iceOutlineImageUrls(input)) : isGr ? gameReviewImageUrls(input) : isPt ? portalThumbImageUrls(input) : iceThumbImageUrls(input)), [kind, isGr, isPt, isFl, input]);
  const urlKey = urls.join("|");
  useEffect(() => {
    let live2 = true;
    Promise.all(urls.map((u) => (kind === "thumbnail" && u === photo ? loadFeatureImage(u, cutout) : loadDataImage(u)))).then((loaded) => {
      if (!live2) return;
      const images = {};
      urls.forEach((u, i) => { if (loaded[i]) images[u] = loaded[i]; });
      setEnv({ measure: isGr || isFlo ? grMeasure : isPt ? bebasMeasure : measure, fontCss: isGr || isFlo ? grFonts.css : isPt ? bebasCss : "", images, missing: urls.filter((u, i) => !loaded[i]), tpl });
    });
    return () => { live2 = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlKey, cutout, kind, tpl, grFonts.css, bebasCss]);
  // Game Review: the export, and the preview with the picked element outlined.
  const svgs = useMemo(() => {
    if (!env || env.tpl !== tpl) return [];
    if (isGr) return [gameReview(input, env), gameReview({ ...input, selected: grSel }, env)];
    if (isPt) return [portalThumb(input, env), portalThumb({ ...input, selected: grSel }, env)];
    if (isFlo) return [flOutline(input, env)];
    return template === "icecold" ? [kind === "outline" ? iceOutline(input, env) : iceThumb(input, env)] : [];
  }, [env, input, kind, template, tpl, isGr, isPt, isFlo, grSel]);
  // EDIT: the outline with its window open, from the outline's own settings (whichever view is up).
  const studioInput = useMemo(() => ({ first, last, sub, table, games: Number(games) || 0, number, logo, cta, fillWindow: false, seed }), [first, last, sub, table, games, number, logo, cta, seed]);
  const [studioSvg, setStudioSvg] = useState("");
  // The outline with a panel card in the stats table's place (null: the table) — the studio's rotating panel.
  const imgCache = useRef({});
  const makeOutline = async (panel = null) => {
    const inp = { ...studioInput, panel };
    const urls2 = iceOutlineImageUrls(inp);
    await Promise.all(urls2.filter((u) => !(u in imgCache.current)).map(async (u) => { imgCache.current[u] = await loadDataImage(u).catch(() => null); }));
    const images = Object.fromEntries(urls2.filter((u) => imgCache.current[u]).map((u) => [u, imgCache.current[u]]));
    return iceOutline(inp, { measure, images });
  };
  const openEdit = async () => {
    if (isReview) { if (p) grSaveDraft(true); setEditing("edit"); return; }
    setStudioSvg(await makeOutline(null));
    setEditing(true);
  };
  // ── Game Review: his games (ESPN game log) — the panel shows his line in
  // each one picked (default: his last 2 — user, 2026-11-30). ──
  const [grLog, setGrLog] = useState(null); // [game] | null (loading) — this season's, oldest first
  const [grGames, setGrGames] = useState(null); // picked ESPN event ids, or null = his last 2
  const [grStats, setGrStats] = useState(null); // picked stat keys (in order), or null = his position's six
  const grSeason = p ? (p.season || p.espn?.years?.[p.espn.years.length - 1] || FILM_SEASON) : "";
  useEffect(() => {
    if (!isReview || !p?.ath?.id) { setGrLog(p ? [] : null); return undefined; }
    let c = false;
    setGrLog(null);
    espnGamelog("college-football", p.ath.id, grSeason).then((g) => { if (!c) setGrLog(g || []); }).catch(() => { if (!c) setGrLog([]); });
    return () => { c = true; };
  }, [isReview, p, grSeason]);
  const pickedGames = useMemo(() => {
    const log = grLog || [];
    const ids = grGames || log.slice(-2).map((g) => g.id);
    return log.filter((g) => ids.includes(g.id));
  }, [grLog, grGames]);
  // An ESPN opponent ("West Virginia Mountaineers") → our school (its name and dark logo).
  const schoolFor = (name) => {
    const n = String(name || "").toLowerCase();
    return (schools || []).filter((x) => n === x.School.toLowerCase() || n.startsWith(`${x.School.toLowerCase()} `)).sort((a, b) => b.School.length - a.School.length)[0] || null;
  };
  // The Game Review frame's input (his name, line, school colors, logos, his games).
  const grFrame = useMemo(() => (p ? {
    first, last, pos: p.player.Position || "", school: p.player.School || "", cls: String(p.player.Eligible || ""),
    colors: { Color1: p.school?.Color1, Color2: p.school?.Color2 }, palette: grPalette, logo: p.school?.LogoDark || logo || p.school?.Logo1 || "", wdLogo: WdLogo,
    season: grSeason,
    games: pickedGames.map((g) => {
      const sc = schoolFor(g.oppName);
      return {
        opp: sc?.School || g.oppName || g.opp, at: g.at, result: g.result, score: g.score,
        date: g.date ? new Date(g.date).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "",
        // On the card's white disc: the light-ground logo.
        logo: sc?.Logo1 || g.oppLogo || sc?.LogoDark || "", logoLight: sc?.Logo1 || g.oppLogo || "",
        stats: gameLine(g, statOptions(p.espn, grSeason, null, g), p.player.Position, grStats),
      };
    }),
    // The 30 s open (gameReviewFrame drawIntro): the thumbnail's photo, his
    // number, size, recruiting, his high school.
    card: {
      photo: photo && !photo.startsWith("data:") ? photo : p.photos?.action?.[0]?.url || "",
      number, ht: p.player.Height || "", wt: p.player.Weight || "",
      stars: Number(p.player.RecruitStars) || 0, rank: p.player.RecruitRank || "", recruitYear: p.player.RecruitYear || "",
      hs: p.player.HighSchool || "", state: p.player.State || "",
    },
  } : null), [p, first, last, grPalette, logo, pickedGames, schools, grSeason, grStats, photo, number]); // eslint-disable-line react-hooks/exhaustive-deps
  // Every stat he has in the games picked (the chips), Comp/Att first for a passer.
  const grStatOptions = useMemo(() => {
    if (!p) return [];
    const m = new Map();
    pickedGames.forEach((g) => {
      if (cmpAttOf(g)) m.set(CMP_ATT, { key: CMP_ATT, label: "Comp/Att" });
      statOptions(p.espn, grSeason, null, g).forEach((o) => { if (!m.has(o.key)) m.set(o.key, { key: o.key, label: o.label }); });
    });
    return [...m.values()];
  }, [p, pickedGames, grSeason]);
  const grStatKeys = grStats || (pickedGames[0] && p ? gameLine(pickedGames[0], statOptions(p.espn, grSeason, null, pickedGames[0]), p.player.Position).map((x) => x.key) : GR_STAT_DEFAULTS[grPosGroup(p?.player.Position)] || []);

  // ── Game Review drafts (user, 2026-11-30: save video drafts like the other
  // packages): videoSaves/gamereview_{playerId} — { kind, playerId, first,
  // last, status, design: { palette, games }, thumb (the frame, small), updatedAt }. ──
  const [grSaved, setGrSaved] = useState({});
  const [grSavedVer, setGrSavedVer] = useState(0);
  useEffect(() => {
    if (!isReview) return;
    getDocs(query(collection(db, "videoSaves"), where("kind", "==", "gamereview")))
      .then((x) => setGrSaved(Object.fromEntries(x.docs.map((d) => [d.data().playerId, d.data()])))).catch(() => setGrSaved({}));
  }, [isReview, grSavedVer]);
  const grSaveDraft = async (quiet = false) => {
    if (!p) return;
    const id = p.player.id;
    const prev = grSaved[id] || {};
    // The main thumb: his Game Review thumbnail (the one open, else the draft's, else his newest) — its
    // saved image; the frame's picture only when he has none.
    const rt = await savedReviewThumb(id, savedId || prev.design?.thumbId || null).catch(() => null);
    const thumb = rt?.thumb || (await grPreviewRef.current?.thumb?.()) || prev.thumb || "";
    const data = { kind: "gamereview", playerId: id, first, last, status: prev.status || "draft", design: { palette: grPalette, games: grGames, stats: grStats, thumbId: rt?.id || prev.design?.thumbId || null }, thumb, updatedAt: Date.now() };
    try {
      // merge: the studio's plan (design.run / sections) stays.
      await setDoc(doc(db, "videoSaves", `gamereview_${id}`), JSON.parse(JSON.stringify(data)), { merge: true });
      setGrSaved((m) => ({ ...m, [id]: data }));
      setGrSavedVer((v) => v + 1);
      if (!quiet) setMsg("Draft saved.");
    } catch (e) { setMsg(`Couldn't save the draft: ${e.message}`); }
  };
  // His Game Review thumbnail into the package's Thumbnail (user, 2026-12-01: "make sure the right
  // thumb is loading as the main thumb for this video"): the one his draft is tied to, else his newest.
  async function applyReviewThumb(pid, preferId = null) {
    const t = await savedReviewThumb(pid, preferId);
    if (!t?.design) return null;
    const d = t.design;
    if (d.first) setFirst(d.first);
    if (d.last) setLast(d.last);
    if (d.photo) setPhoto(d.photo);
    setCutout(d.cutout !== false);
    setAdjust(d.adjust || NO_ADJUST);
    if (d.gr) setGr({ ...GR_DEFAULTS, ...d.gr });
    setSavedId(t.id);
    return t;
  }
  const grOpenSaved = async (pl, to) => {
    const d = grSaved[pl.id]?.design || {};
    await pick(pl, true);
    setSavedId(null);
    await applyReviewThumb(pl.id, d.thumbId || null).catch(() => null);
    setGrGames(Array.isArray(d.games) ? d.games : null);
    setGrStats(Array.isArray(d.stats) ? d.stats : null);
    if (d.palette) setGrPalette(d.palette);
    if (to === "record") setEditing("record");
    else if (to === "edit") setEditing("edit");
  };
  const grPreviewRef = useRef(null);
  const svgUrls = useSvgUrls(svgs);
  const url = svgUrls[isGr || isPt ? 1 : 0];

  // Game Review on the preview: click a word, the logo or him, and drag.
  const previewRef = useRef(null);
  const grDrag = useRef(null);
  const grPoint = (e) => {
    const r = previewRef.current.getBoundingClientRect();
    const k = GR_W / r.width;
    return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
  };
  const grHandlers = {
    ref: previewRef,
    onPointerDown: (e) => {
      if (!env || env.tpl !== tpl || tpl === "ice") return;
      const [x, y] = grPoint(e);
      const boxes = isPt ? portalThumbBoxes(input, env) : gameReviewBoxes(input, env);
      const order = isPt ? ["kicker", "headline", "name", "schools", "logo", "oldLogo", "photo"] : ["name", "headline", "badge", "logo", "photo"];
      const inBox = (b) => b && b[2] > 0 && x >= b[0] - 12 && x <= b[0] + b[2] + 12 && y >= b[1] - 12 && y <= b[1] + b[3] + 12;
      const hit = order.find((k) => inBox(boxes[k]));
      if (!hit) return;
      setGrSel(hit);
      const lay = (isPt ? pt.layout : g.layout) || {};
      grDrag.current = { k: hit, x, y, start: hit === "photo" ? { ...adjust } : { ...(lay[hit] || {}) } };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove: (e) => {
      const d = grDrag.current;
      if (!d) return;
      const [x, y] = grPoint(e);
      const dx = Math.round(x - d.x);
      const dy = Math.round(y - d.y);
      if (d.k === "photo") setAdjust({ ...d.start, x: (Number(d.start.x) || 0) + dx, y: (Number(d.start.y) || 0) + dy });
      else {
        const moved = { ...d.start, dx: (Number(d.start.dx) || 0) + dx, dy: (Number(d.start.dy) || 0) + dy };
        if (isPt) setPt((x2) => ({ ...x2, layout: { ...x2.layout, [d.k]: moved } }));
        else setG((x2) => ({ ...x2, layout: { ...x2.layout, [d.k]: moved } }));
      }
    },
    onPointerUp: () => { grDrag.current = null; },
    onPointerCancel: () => { grDrag.current = null; },
    style: { cursor: "move", touchAction: "none" },
  };

  // What's saved with a thumbnail (ThumbLibrary.jsx): its settings, and the metadata the analytics group by.
  const templateName = (TEMPLATES[kind] || []).find((t) => t.id === template)?.name || template;
  const photoKind = !photo ? "none" : p?.photos.action.some((a) => a.url === photo) ? "action" : photo === p?.photos.headshot ? "headshot" : photo.startsWith("data:") ? "upload" : "link";
  const thumbCurrent = kind !== "thumbnail" ? null : {
    template, templateName, label: `${`${first} ${last}`.trim() || "Thumbnail"} · ${templateName}`,
    playerId: p?.player.id || "", playerName: `${first} ${last}`.trim(), school: p?.player.School || "", position: p?.player.Position || "", eligible: String(p?.player.Eligible || ""),
    headline: isGr ? g.headline : isPt ? `${pt.kicker}\n${pt.headline}` : tag,
    // An uploaded photo isn't kept (too big for the record): upload it again to edit.
    design: isGr
      ? { first, last, photo: photo.startsWith("data:") ? "" : photo, cutout, adjust, [isFl ? "fl" : "gr"]: g }
      : isPt
        ? { first, last, photo: photo.startsWith("data:") ? "" : photo, cutout, adjust, pt }
        : { first, last, photo: photo.startsWith("data:") ? "" : photo, cutout, adjust, tag, nameSize, tagSize, nameLay, tagStyle, iceEdge, showLogo, seed },
    meta: {
      ...thumbMeta({ template, headline: isGr ? g.headline : isPt ? `${pt.kicker}\n${pt.headline}` : tag, name: `${first} ${last}`, photoKind, colors: isGr ? { color: g.color, accent: g.accent } : {}, photoBehind: isGr && g.photoBehind }),
      ...(isPt ? { portalKind: pt.kind, fromSchool: pt.fromName || "", toSchool: pt.toName || "" } : {}),
    },
  };
  const openSaved = async (t) => {
    const d = t.design || {};
    setMsg("Opening…");
    try {
      setTemplate(t.template);
      if (t.playerId) {
        const snap = await getDoc(doc(db, "players", t.playerId));
        if (snap.exists()) await pick({ id: snap.id, ...snap.data() }, true);
      }
      setFirst(d.first || "");
      setLast(d.last || "");
      if (d.photo) setPhoto(d.photo);
      setCutout(d.cutout !== false);
      setAdjust(d.adjust || NO_ADJUST);
      if (t.template === "gamereview" && d.gr) setGr({ ...GR_DEFAULTS, ...d.gr });
      if (t.template === "filmlive" && d.fl) setFl((x) => ({ ...x, ...FL_DEFAULTS, ...d.fl }));
      if (t.template === "portal" && d.pt) setPt((x) => ({ ...x, ...d.pt }));
      if (t.template === "icecold") {
        if (d.tag != null) setTag(d.tag);
        setNameSize(d.nameSize || 1);
        setTagSize(d.tagSize || 1);
        setNameLay({ ...NAME_LAY, ...(d.nameLay || {}) });
        setTagStyle(d.tagStyle || "film");
        setIceEdge(d.iceEdge !== false);
        setShowLogo(!!d.showLogo);
        if (d.seed) setSeed(d.seed);
      }
      setSavedId(t.id);
      setMsg(d.photo || !t.design ? "" : "Its photo was an upload, which isn't kept: upload it again.");
    } catch (e) {
      setMsg(`Couldn't open it: ${e.message}`);
    }
  };

  const base = fileName(`${template}-${kind}-${first}-${last}`) || `${template}-${kind}`;
  const exportPng = () => downloadSvg(svgs[0], base, ICE_W, ICE_H).catch((e) => setMsg(`Couldn't export: ${e.message}`));
  // YouTube's thumbnail: 1280×720 JPEG, under its 2 MB cap.
  const exportJpg = async () => {
    try {
      let blob = await svgToBlob(svgs[0], "image/jpeg", 0.92, 1280, 720);
      if (blob && blob.size > 2e6) blob = await svgToBlob(svgs[0], "image/jpeg", 0.8, 1280, 720);
      if (!blob) throw new Error("no image");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${base}.jpg`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) { setMsg(`Couldn't export: ${e.message}`); }
  };
  const upload = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const fr = new FileReader();
    fr.onload = () => { setPhoto(String(fr.result)); setAdjust(NO_ADJUST); };
    fr.readAsDataURL(f);
    e.target.value = "";
  };

  const q = search.trim().toLowerCase();
  // (Ice Cold Cut-Ups: the ones with the most film first.)
  const hits = q && players ? players.filter((x) => `${x.First} ${x.Last}`.toLowerCase().includes(q))
    .sort((a, b) => (pkg && film ? (film[b.id]?.plays || 0) - (film[a.id]?.plays || 0) : 0)).slice(0, 10) : [];
  // With no player picked: the most film this season.
  const leaders = pkg && film && players ? players.filter((x) => film[x.id]?.plays).sort((a, b) => film[b.id].plays - film[a.id].plays || film[b.id].secs - film[a.id].secs).slice(0, 25) : [];
  const shots = p ? [...p.photos.action.map((a) => a.url), p.photos.headshot].filter(Boolean) : [];
  const box = { background: "#fff", border: "1px solid #e3e8ef", borderRadius: "10px", padding: "12px", display: "flex", flexDirection: "column", gap: "10px" };
  const check = (v, set, text) => (
    <label style={{ display: "flex", gap: "6px", alignItems: "center", fontSize: "12px", fontWeight: 800, color: "#33415a" }}>
      <input type="checkbox" checked={v} onChange={(e) => set(e.target.checked)} /> {text}
    </label>
  );

  if (isReview && editing === "record") {
    return <GameReviewStudio key={p?.player.id || "none"} player={p?.player || null} onClose={() => setEditing(false)} />;
  }
  if (isReview && editing === "edit" && p && grFrame) {
    return <GameReviewEdit player={p.player} frame={grFrame} thumbId={savedId || grSaved[p.player.id]?.design?.thumbId || null} fileBase={fileName(`${first}-${last}-game-review`) || "game-review"} onClose={() => setEditing(false)} onChapters={setChapters} fonts={grFonts} setFonts={setGrFonts} />;
  }
  if (pkg && editing && p && studioSvg) {
    return <IceStudio player={p.player} outlineSvg={studioSvg} makeOutline={makeOutline} hasStats={!!table?.rows?.length} fileBase={fileName(`${first}-${last}-ice-cold-cut-up`) || "ice-cold-cut-up"} onClose={() => setEditing(false)} onChapters={setChapters} />;
  }

  return (
    <div style={{ display: "flex", gap: "20px", alignItems: "flex-start", flexWrap: "wrap" }}>
      <div style={{ flex: "0 0 360px", minWidth: "300px", display: "flex", flexDirection: "column", gap: "12px" }}>
        <div style={box}>
          {pkg && (
            <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
              {[["outline", "Outline"], ["thumbnail", "Thumbnail"]].map(([k, t]) => (
                <button key={k} type="button" onClick={() => setPkgKind(k)} style={{ ...btn(kind === k), flex: 1 }}>{t}</button>
              ))}
              {isReview && (
                <button type="button" onClick={() => { if (p) grSaveDraft(true); setEditing("record"); }} disabled={busy} title="Record the review: his film live, your face cam + mic — the takes land in Live Drop"
                  style={{ ...btn(true), background: "#c0262d", borderColor: "#c0262d", color: "#fff", flex: 1 }}>● RECORD</button>
              )}
              <button type="button" onClick={openEdit} disabled={!p || busy}
                title={!p ? "Pick a player first" : isReview ? "His Live Drop takes in the frame — trim in the Live Editor, export an MP4" : "Put the cut-up together: his Film Manager plays back to back in the outline, export an MP4"}
                style={{ ...btn(true), background: "#f6a21d", borderColor: "#f6a21d", color: "#00264d", flex: 1 }}>EDIT</button>
            </div>
          )}
          {!pkg && <div>
            <div style={label}>Template</div>
            <select style={field} value={template} onChange={(e) => setTemplate(e.target.value)}>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>}
          <div style={{ position: "relative" }}>
            <div style={label}>Player</div>
            <input style={field} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={players ? "Search prospects…" : "Loading players…"} />
            {hits.length > 0 && (
              <div style={{ position: "absolute", zIndex: 5, left: 0, right: 0, background: "#fff", border: "1px solid #d5dce6", borderRadius: "6px", boxShadow: "0 6px 18px rgba(0,0,0,.12)" }}>
                {hits.map((x) => (
                  <button key={x.id} onClick={() => pick(x)} style={{ display: "block", width: "100%", textAlign: "left", border: "none", background: "none", padding: "6px 10px", fontSize: "13px", fontWeight: 700, cursor: "pointer" }}>
                    {x.First} {x.Last} <span style={{ color: "#7a8597" }}>· {x.Position} · {x.School} · {x.Eligible}</span>
                    {pkg && film && (
                      <div style={{ fontSize: "11px", fontWeight: 800, color: film[x.id]?.plays ? "#0055a5" : "#9aa5b5" }}>
                        {film[x.id]?.plays ? `${FILM_SEASON}: ${filmLine(film[x.id])}` : `No ${FILM_SEASON} film`}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            <div style={{ flex: 1 }}><div style={label}>First</div><input style={field} value={first} onChange={(e) => setFirst(e.target.value)} /></div>
            <div style={{ flex: 1 }}><div style={label}>Last</div><input style={field} value={last} onChange={(e) => setLast(e.target.value)} /></div>
          </div>

          {isReview && p && (
            <button type="button" onClick={() => grSaveDraft(false)} style={{ ...btn(true), alignSelf: "stretch" }}>💾 Save draft</button>
          )}
          {isReview && kind === "outline" && (
            <>
              <div>
                <div style={label}>Colors</div>
                <div style={{ display: "flex", gap: "6px" }}>
                  {[["school", "His school's"], ["site", "We-Draft blue & gold"]].map(([k, t]) => (
                    <button key={k} type="button" onClick={() => setGrPalette(k)} style={{ ...btn(grPalette === k), flex: 1 }}>{t}</button>
                  ))}
                </div>
              </div>
              {p && (
                <div>
                  <div style={{ ...label, display: "flex", alignItems: "center" }}>
                    His games · {grSeason}
                    <span style={{ marginLeft: "auto", color: "#7a8597" }}>{pickedGames.length}/3 on the graphic</span>
                  </div>
                  {grLog === null && <div style={{ fontSize: "12px", fontWeight: 700, color: "#7a8597" }}>Loading his game log…</div>}
                  {grLog && !grLog.length && <div style={{ fontSize: "12px", fontWeight: 700, color: "#b9770e" }}>No {grSeason} games in his ESPN game log.</div>}
                  <div style={{ display: "grid", gap: "4px" }}>
                    {(grLog || []).slice().reverse().map((g) => {
                      const on = pickedGames.some((x) => x.id === g.id);
                      const sc = schoolFor(g.oppName);
                      const full = !on && pickedGames.length >= 3;
                      return (
                        <label key={g.id} style={{ display: "flex", gap: "8px", alignItems: "center", padding: "5px 8px", borderRadius: "8px", border: `1px solid ${on ? "#0055a5" : "#e3e8ef"}`, background: on ? "#eef5ff" : "#fff", cursor: full ? "default" : "pointer", opacity: full ? 0.5 : 1 }}>
                          <input type="checkbox" checked={on} disabled={full} onChange={() => {
                            const cur = pickedGames.map((x) => x.id);
                            setGrGames(on ? cur.filter((x) => x !== g.id) : (grLog || []).map((x) => x.id).filter((x) => x === g.id || cur.includes(x)));
                          }} />
                          {(sc?.Logo1 || g.oppLogo) && <img src={sc?.Logo1 || g.oppLogo} alt="" style={{ width: "22px", height: "22px", objectFit: "contain" }} />}
                          <span style={{ fontSize: "13px", fontWeight: 800, color: "#1d2433", flex: 1 }}>{g.at === "@" ? "@" : "vs"} {sc?.School || g.oppName || g.opp}</span>
                          <span style={{ fontSize: "12px", fontWeight: 900, color: g.result === "W" ? "#15803d" : g.result === "L" ? "#a52a1e" : "#7a8597" }}>{[g.result, g.score].filter(Boolean).join(" ")}</span>
                          <span style={{ fontSize: "11px", fontWeight: 700, color: "#9aa5b5" }}>{g.date ? new Date(g.date).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}</span>
                        </label>
                      );
                    })}
                  </div>
                  {grGames && <button type="button" style={{ ...linkBtn, marginTop: "4px" }} onClick={() => setGrGames(null)}>Back to his last 2</button>}
                </div>
              )}
              {p && grStatOptions.length > 0 && (
                <div>
                  <div style={{ ...label, display: "flex", alignItems: "center" }}>
                    His line · each game
                    <span style={{ marginLeft: "auto", color: "#7a8597" }}>{grStatKeys.length}/6</span>
                  </div>
                  <div style={{ display: "flex", gap: "5px", flexWrap: "wrap" }}>
                    {grStatOptions.map((o) => {
                      const k = grStatKeys.indexOf(o.key);
                      const on = k >= 0;
                      const full = !on && grStatKeys.length >= 6;
                      return (
                        <button key={o.key} type="button" disabled={full}
                          onClick={() => setGrStats(on ? grStatKeys.filter((x) => x !== o.key) : [...grStatKeys, o.key])}
                          style={{ border: `1px solid ${on ? "#0055a5" : "#d5dce6"}`, background: on ? "#0055a5" : "#fff", color: on ? "#fff" : "#33415a", borderRadius: "999px", padding: "3px 10px", fontSize: "12px", fontWeight: 800, cursor: full ? "default" : "pointer", opacity: full ? 0.45 : 1 }}>
                          {on ? `${k + 1} · ` : ""}{o.label}
                        </button>
                      );
                    })}
                  </div>
                  {grStats && <button type="button" style={{ ...linkBtn, marginTop: "4px" }} onClick={() => setGrStats(null)}>Back to his position&apos;s six</button>}
                </div>
              )}
            </>
          )}
          {kind === "outline" && !isReview && (
            <>
              <div><div style={label}>Under his name</div><input style={field} value={sub} onChange={(e) => setSub(e.target.value)} placeholder={'WR | 6\'1" 195'} /></div>
              {p?.groups?.length > 1 && (
                <div>
                  <div style={label}>Stats table</div>
                  <select style={field} value={cat} onChange={(e) => setCat(e.target.value)}>
                    {p.groups.map((g) => <option key={g} value={g}>{g[0].toUpperCase() + g.slice(1)}</option>)}
                  </select>
                </div>
              )}
              {table && check(avg, setAvg, "Show the AVG column")}
              {table && (
                <div style={{ display: "flex", gap: "8px", alignItems: "flex-end" }}>
                  <div style={{ flex: 1 }}>
                    <div style={label}>Season in progress (starred)</div>
                    <select style={field} value={live} onChange={(e) => setLive(e.target.value)}>
                      <option value="">None</option>
                      {table.rows.map((r) => <option key={r.year} value={r.year}>{r.year}</option>)}
                    </select>
                  </div>
                  {live && <div style={{ width: "90px" }}><div style={label}>Games</div><input type="number" min={0} style={field} value={games} onChange={(e) => setGames(e.target.value)} /></div>}
                </div>
              )}
              <div><div style={label}>Jersey number (blank = his school&apos;s logo)</div><input style={{ ...field, width: "100px" }} value={number} onChange={(e) => setNumber(e.target.value)} placeholder="18" /></div>
              {!isFlo && <div><div style={label}>Bottom line</div><input style={field} value={cta} onChange={(e) => setCta(e.target.value)} /></div>}
              {check(fillWindow, setFillWindow, "Fill the video window (off: transparent, for Premiere)")}
              {isFlo && (
                <>
                  <LocalFontsNotice fonts={grFonts} setFonts={setGrFonts} setMsg={setMsg} />
                  <div><div style={label}>Card title</div><input style={field} value={fl.title} onChange={(e) => setFl((x) => ({ ...x, title: e.target.value }))} placeholder="Film Breakdown" /></div>
                  <div>
                    <div style={label}>Colors</div>
                    <PaletteToggle g={fl} setG={setFl} school={{ color: hex6(p?.school?.Color1), accent: hex6(p?.school?.Color2) }} />
                    <div style={{ display: "flex", gap: "8px" }}>
                      {[["color", "Ground"], ["accent", "Border"]].map(([k, t]) => (
                        <label key={k} style={{ fontSize: "11px", fontWeight: 800, color: "#5b6b84", display: "flex", flexDirection: "column", gap: "3px", flex: 1 }}>
                          {t}
                          <input type="color" value={fl[k] || "#000000"} onChange={(e) => setFl((x) => ({ ...x, [k]: e.target.value }))} style={{ width: "100%", height: "30px", border: "1px solid #d5dce6", borderRadius: "6px", padding: 0 }} />
                        </label>
                      ))}
                    </div>
                  </div>
                  {check(fl.live !== false, (v) => setFl((x) => ({ ...x, live: v })), "Red LIVE tag")}
                  {check(fl.logoWhite !== false, (v) => setFl((x) => ({ ...x, logoWhite: v })), "White We-Draft logo")}
                </>
              )}
            </>
          )}

          {kind === "thumbnail" && (
            <>
              {!isGr && !isPt && <div><div style={label}>Tag under his name</div><input style={field} value={tag} onChange={(e) => setTag(e.target.value)} placeholder="2026 Film" /></div>}
              {!isGr && !isPt && (
                <div>
                  <div style={label}>Tag look</div>
                  <div style={{ display: "flex", gap: "6px" }}>
                    {[["film", "🎞 Frozen film strip"], ["pill", "Plain pill"]].map(([k, t]) => (
                      <button key={k} style={{ ...btn(tagStyle === k), flex: 1 }} onClick={() => setTagStyle(k)}>{t}</button>
                    ))}
                  </div>
                </div>
              )}
              {!isGr && !isPt && [["Name size", nameSize, setNameSize], ["Tag size", tagSize, setTagSize]].map(([t, v, set]) => (
                <div key={t}>
                  <div style={{ ...label, display: "flex" }}>{t}<span style={{ marginLeft: "auto" }}>{Math.round(v * 100)}%</span>{v !== 1 && <button style={{ ...linkBtn, fontSize: "10px" }} onClick={() => set(1)}>RESET</button>}</div>
                  <input type="range" min={0.4} max={2} step={0.05} value={v} onChange={(e) => set(Number(e.target.value))} style={{ width: "100%" }} />
                </div>
              ))}
              {/* The name's place and spacing (user, 2026-12-01); the tag moves with it. */}
              {!isGr && !isPt && (
                <div>
                  <div style={{ ...label, display: "flex" }}>Name position + spacing{JSON.stringify(nameLay) !== JSON.stringify(NAME_LAY) && <button style={{ ...linkBtn, fontSize: "10px", marginLeft: "auto" }} onClick={() => setNameLay(NAME_LAY)}>RESET</button>}</div>
                  {[["x", "Left / right", -60, 600, 2, (v) => `${v > 0 ? "+" : ""}${v}px`],
                    ["y", "Up / down", -60, 500, 2, (v) => `${v > 0 ? "+" : ""}${v}px`],
                    ["line", "Line spacing", 0.6, 1.6, 0.02, (v) => `${Math.round(v * 100)}%`],
                    ["letter", "Letter spacing", -10, 40, 1, (v) => `${v}px`],
                    ["gap", "Space above the tag", 0, 4, 0.05, (v) => `${Math.round(v * 100)}%`]].map(([k, t, min, max, step, show]) => (
                    <div key={k} style={{ marginTop: "4px" }}>
                      <div style={{ display: "flex", fontSize: "11px", fontWeight: 800, color: "#5b6b84" }}>{t}<span style={{ marginLeft: "auto" }}>{show(nameLay[k])}</span></div>
                      <input type="range" min={min} max={max} step={step} value={nameLay[k]} onChange={(e) => { const v = Number(e.target.value); setNameLay((x) => ({ ...x, [k]: v })); }} style={{ width: "100%" }} />
                    </div>
                  ))}
                </div>
              )}
              <div>
                <div style={label}>Photo</div>
                {shots.length > 0 && (
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "6px" }}>
                    {shots.map((s) => (
                      <button key={s} onClick={() => { setPhoto(s); setAdjust(NO_ADJUST); setCutout(s !== p.photos.headshot || cutout); }} style={{ border: `2px solid ${photo === s ? "#0055a5" : "#e3e8ef"}`, borderRadius: "8px", background: "#fff", padding: "2px", cursor: "pointer", width: "54px", height: "68px" }}>
                        <img src={s} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "5px" }} />
                      </button>
                    ))}
                  </div>
                )}
                <div style={{ display: "flex", gap: "6px" }}>
                  <input style={field} value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} placeholder="Paste an image URL" />
                  <button style={btn(false)} onClick={() => { if (photoUrl.trim()) { setPhoto(photoUrl.trim()); setAdjust(NO_ADJUST); setPhotoUrl(""); } }}>Use</button>
                </div>
                <label style={{ ...linkBtn, display: "inline-block", marginTop: "6px", cursor: "pointer" }}>
                  Upload a file…<input type="file" accept="image/*" onChange={upload} style={{ display: "none" }} />
                </label>
              </div>
              {check(cutout, setCutout, "Remove the photo's backdrop")}
              {!isGr && !isPt && check(iceEdge, setIceEdge, "Ice edge round him")}
              {!isGr && !isPt && check(showLogo, setShowLogo, "His school's logo, faint behind him")}
              {!isGr && !isPt && <PhotoAdjust value={adjust} onChange={setAdjust} />}
              {isPt && <PortalThumbControls pt={pt} setPt={setPt} schools={schools} selected={grSel} setSelected={setGrSel} adjust={adjust} setAdjust={setAdjust} setMsg={setMsg} />}
              {isGr && (
                <GameReviewControls key={template} gr={g} setGr={setG} selected={grSel} setSelected={setGrSel} adjust={adjust} setAdjust={setAdjust}
                  school={{ color: hex6(p?.school?.Color1) || g.color, accent: hex6(p?.school?.Color2) || g.accent }} fonts={grFonts} setFonts={setGrFonts} setMsg={setMsg}
                  storageKey={isFl ? "flLayoutDefault" : "grLayoutDefault"} templateName={isFl ? "Film Breakdown Live" : "Game Review"} />
              )}
            </>
          )}
          {tpl === "ice" && !isReview && <button style={{ ...linkBtn, alignSelf: "flex-start" }} onClick={() => setSeed((s) => s + 1)}>❄ Shake the snow</button>}
        </div>
      </div>

      <div style={{ flex: "1 1 560px", minWidth: "320px", display: "flex", flexDirection: "column", gap: "10px" }}>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {isReview && kind === "outline"
            ? <button style={btn(true)} disabled={!grFrame} onClick={() => grPreviewRef.current?.download(fileName(`${first}-${last}-game-review-frame`) || "game-review-frame")}>Download PNG (1920×1080)</button>
            : <button style={btn(true)} disabled={!url || busy} onClick={exportPng}>Download PNG (1920×1080)</button>}
          {kind === "thumbnail" && <button style={btn(false)} disabled={!url || busy} onClick={exportJpg}>Download YouTube JPG (1280×720)</button>}
        </div>
        {isReview && (
          <SavedVideos kind="gamereview" saved={grSaved} players={players || []} version={grSavedVer}
            actions={[["graphics", "Open"], ["record", "Record"], ["edit", "Edit"]]}
            onOpen={(pl, to) => grOpenSaved(pl, to)}
            onStatus={async (id, status) => { await setDoc(doc(db, "videoSaves", `gamereview_${id}`), { status, updatedAt: Date.now() }, { merge: true }).catch(() => {}); setGrSavedVer((v) => v + 1); }}
            onDelete={async (id, name) => { if (!window.confirm(`Delete the ${name} Game Review draft? (Its Live Drop takes stay.)`)) return; await deleteDoc(doc(db, "videoSaves", `gamereview_${id}`)).catch(() => {}); setGrSavedVer((v) => v + 1); }} />
        )}
        {pkg && !p && (
          <div style={{ background: "#fff", border: "1px solid #e3e8ef", borderRadius: "10px", padding: "12px", display: "grid", gap: "6px" }}>
            <div style={{ ...label, marginBottom: 0 }}>Most {FILM_SEASON} film — pick one to start his {isReview ? "game review" : "cut-up"}</div>
            {!film && <div style={{ fontSize: "12px", fontWeight: 700, color: "#7a8597" }}>Counting everyone&apos;s {FILM_SEASON} plays in the Film Manager…</div>}
            {film && !leaders.length && <div style={{ fontSize: "12px", fontWeight: 700, color: "#7a8597" }}>No {FILM_SEASON} plays tagged to We-Draft players yet.</div>}
            {leaders.map((x, i) => {
              const f = film[x.id];
              return (
                <button key={x.id} type="button" onClick={() => pick(x)} disabled={busy}
                  style={{ display: "grid", gridTemplateColumns: "28px minmax(0, 1fr) auto auto auto", gap: "10px", alignItems: "center", textAlign: "left", border: "1px solid #e3e8ef", background: "#f8fafc", borderRadius: "8px", padding: "7px 10px", cursor: "pointer" }}>
                  <span style={{ fontSize: "13px", fontWeight: 900, color: "#9aa5b5" }}>{i + 1}</span>
                  <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: "14px", fontWeight: 800, color: "#1d2433" }}>
                    {x.First} {x.Last} <span style={{ color: "#7a8597", fontWeight: 700, fontSize: "12px" }}>· {x.Position} · {x.School} · {x.Eligible}</span>
                  </span>
                  {[[f.plays, "plays"], [mmss(f.secs), "length"], [f.opps, f.opps === 1 ? "opponent" : "opponents"]].map(([v, l]) => (
                    <span key={l} style={{ display: "grid", justifyItems: "center", minWidth: "62px" }}>
                      <span style={{ fontSize: "16px", fontWeight: 900, color: "#0055a5", fontVariantNumeric: "tabular-nums" }}>{v}</span>
                      <span style={{ fontSize: "10px", fontWeight: 800, color: "#7a8597", textTransform: "uppercase" }}>{l}</span>
                    </span>
                  ))}
                </button>
              );
            })}
          </div>
        )}
        {isReview && kind === "outline" && grFrame && <GrFramePreview ref={grPreviewRef} input={grFrame} />}
        <div
          {...(isGr || isPt ? grHandlers : kind === "thumbnail" ? drag.handlers : {})}
          data-gr-preview={isGr || isPt ? "" : undefined}
          style={{ ...(isGr || isPt ? grHandlers.style : kind === "thumbnail" ? drag.handlers.style : {}), background: "repeating-conic-gradient(#d9dee6 0% 25%, #fff 0% 50%) 50% / 24px 24px", borderRadius: "10px", border: "1px solid #e3e8ef", overflow: "hidden", ...((pkg && !p) || (isReview && kind === "outline") ? { display: "none" } : {}) }}
        >
          {url ? <img src={url} alt="Preview" draggable={false} style={{ width: "100%", display: "block", pointerEvents: "none" }} /> : <div style={{ aspectRatio: "16 / 9" }} />}
        </div>
        {tpl === "ice" && !isReview && (!fonts.script || !fonts.bold) && (
          <div style={{ fontSize: "12px", fontWeight: 800, color: "#c0392b" }}>
            {[!fonts.script && "Magneto", !fonts.bold && "Franklin Gothic Demi"].filter(Boolean).join(" and ")} isn&apos;t on this computer, so a stand-in font is used. Both ship with Microsoft Office.
          </div>
        )}
        {env?.missing?.length > 0 && <div style={{ fontSize: "12px", fontWeight: 800, color: "#b9770e" }}>{env.missing.length} image{env.missing.length === 1 ? "" : "s"} wouldn&apos;t load (the host blocks it).</div>}
        {msg && <div data-gfx-msg style={{ fontSize: "12px", fontWeight: 800, color: "#33415a" }}>{msg}</div>}
        {kind === "thumbnail" && <ThumbLibrary current={thumbCurrent} svg={svgs[0] || ""} savedId={savedId} setSavedId={setSavedId} onOpen={openSaved} setMsg={setMsg} />}
        {ytText && (
          <div style={{ background: "#fff", border: "1px solid #e3e8ef", borderRadius: "10px", padding: "12px", display: "flex", flexDirection: "column", gap: "10px" }}>
            <div style={{ ...label, display: "flex", alignItems: "center", marginBottom: 0 }}>
              YouTube text
              {Object.keys(textEdits).length > 0 && <button style={{ ...linkBtn, marginLeft: "auto" }} onClick={() => setTextEdits({})}>Regenerate</button>}
            </div>
            {[["title", "Title", 1], ["description", "Description", 12], ["comment", "Pinned comment", 2]].map(([k, t, rows]) => (
              <div key={k}>
                <div style={{ ...label, display: "flex", alignItems: "center" }}>
                  {t}
                  {k === "title" && <span style={{ marginLeft: "8px", color: ytText.title.length > TITLE_MAX ? "#c0392b" : "#7a8597" }}>{ytText.title.length}/{TITLE_MAX}</span>}
                  <button style={{ ...linkBtn, marginLeft: "auto" }} onClick={() => copy(k)}>{copied === k ? "Copied ✓" : "Copy"}</button>
                </div>
                {rows === 1
                  ? <input style={field} value={ytText[k]} onChange={(e) => setTextEdits((m) => ({ ...m, [k]: e.target.value }))} />
                  : <textarea rows={rows} style={{ ...field, fontFamily: "inherit", fontWeight: 600, lineHeight: 1.4, resize: "vertical" }} value={ytText[k]} onChange={(e) => setTextEdits((m) => ({ ...m, [k]: e.target.value }))} />}
              </div>
            ))}
          </div>
        )}
        <div style={{ fontSize: "12px", color: "#7a8597", fontWeight: 700 }}>
          {kind === "outline"
            ? isFlo ? "The video window exports transparent (16:9): put the PNG over the film in the stream. Colors: the site's, or his school's (the ground and the border). The starred season counts the games in his ESPN game log; change the number if it's off." : "The video window exports transparent: lay the PNG over the cut-up in Premiere. The starred season counts the games in his ESPN game log; change the number if it's off."
            : isGr || isPt
              ? "Click a word, the logo or him on the preview and drag to move it; size and spacing are on the left. The JPG is the size YouTube wants (under 2 MB)."
              : "Drag him on the preview to move him. The JPG is the size YouTube wants (under 2 MB)."}
        </div>
      </div>
    </div>
  );
}
