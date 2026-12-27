// src/components/ContentCalendarManager.js
//
// Admin → Content → Calendar: the admin's own calendar for anything to do
// with the site, plus what the site already has dated (user, 2026-12-27:
// "a generic calendar for me", with a full-screen option). Three things on it:
//   - Your items (`contentCalendar` docs, filled chips): a title, a type
//     (to-do, event, deadline, video…), a date, and optionally a time (ET), a
//     last day, notes, and a linked player/recruit/team. To-dos and deadlines
//     check off. Click to edit, drag to another day.
//   - Videos, articles and dated video concepts (white chips): read from
//     their own collections on every load, edited in their own tabs. Concepts
//     drag; the rest don't.
//   - Instagram and X posts, at their own Eastern time (drafts have none, so
//     they aren't on it). A chip opens CalendarPostPanel, which manages the
//     post; one still waiting can be dragged.
//
// Month or week, in the page or full screen (Esc leaves). Adding and editing
// is a popup, so the grid never gives up width to a side panel.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../context/AuthContext";
import LoadingSpinner from "./LoadingSpinner";
import CalendarPostPanel from "./CalendarPostPanel";
import { igApi } from "../utils/instagram/api";
import { scheduleXPost } from "../utils/x/store";
import {
  PLATFORMS, platformOfType, matchesFilter, instagramEntry, xEntry, sortDay, linksOf, msOf, dateKeyET, timeET, moveToDay, fmtET, etAt,
} from "../utils/contentCalendar/platforms";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";

// What an item is → its label and color. The general ones first; video, short
// and article are also what the site's own entries use.
const CONTENT_TYPES = [
  { key: "todo", label: "To-do", color: "#0055a5" },
  { key: "event", label: "Event", color: "#15803d" },
  { key: "deadline", label: "Deadline", color: "#c0392b" },
  { key: "video", label: "Video", color: "#b45309" },
  { key: "short", label: "Short", color: "#be2f78" },
  { key: "article", label: "Article", color: "#0e7490" },
  { key: "post", label: "Post", color: "#7c3aed" },
  { key: "other", label: "Other", color: "#566379" },
];
const CHECKABLE = new Set(["todo", "deadline"]);
const CONTENT_TYPE_BY_KEY = Object.fromEntries(CONTENT_TYPES.map((t) => [t.key, t]));

const FILTERS = [
  { key: "all", label: "Everything" },
  { key: "mine", label: "My items" },
  { key: "youtube", label: "YouTube" },
  { key: "instagram", label: "Instagram" },
  { key: "x", label: "X" },
  { key: "article", label: "Articles" },
];
const inFilter = (e, f) => (f === "mine" ? e.source === "manual" : f === "article" ? e.type === "article" : matchesFilter(e, f));

// Same three Flag values AdminPanel.js's Player Data section colors a
// player with (see that file's own FLAG_COLORS) — the Player Bank below
// reads that same field to group players by which of these three needs
// they're flagged for. defaultType is just a starting point for the "new
// entry" form a bank player pre-fills (see startEntryForBankPlayer) —
// Watch maps to Short since that's the site's own Shorts/Watch feature,
// Video to the plain Video type, and Follow (no clean content-type
// equivalent) falls back to Post; all three stay fully editable on the
// form same as any other entry.
const FLAG_GROUPS = [
  { key: "green", label: "Watch", hex: "#2e7d32", defaultType: "short" },
  { key: "blue", label: "Follow", hex: "#1565c0", defaultType: "post" },
  { key: "red", label: "Video", hex: "#c0392b", defaultType: "video" },
];

const SUBJECT_TYPES = [
  { key: "player", label: "Player" },
  { key: "recruit", label: "Recruit" },
  { key: "team", label: "Team" },
];

const inputStyle = {
  width: "100%", border: "2px solid #ddd", borderRadius: "6px",
  padding: "8px 10px", fontWeight: 700, fontSize: "13px",
  outline: "none", boxSizing: "border-box", fontFamily: "inherit",
};

const fieldLabel = { display: "block", fontSize: "12px", fontWeight: 800, color: "#5b6b84", marginBottom: "4px" };

const pad2 = (n) => String(n).padStart(2, "0");
// Plain "YYYY-MM-DD" formatter — this component's own contentCalendar.date
// and videos.Date are stored as UTC midnight (the standard `new
// Date("YYYY-MM-DD")` string-parse trick every date-only field elsewhere in
// this app relies on — see TeamPage.js's own formatGameDate), so those are
// read back with UTC getters. articles.publishedAt is the one exception —
// ArticlesManager.js's parsePublishedAt builds it with `new Date(y, m-1, d)`
// (the *numeric* Date constructor, always local, not the ISO-string one),
// so that one has to be read back — and rewritten, on drag/drop — with
// local getters instead, or it'd land a calendar day off for anyone not on
// UTC-equivalent local time. See videoEntries/articleEntries and
// handleDropOnDate below for where each of those two conventions applies.
const dateKeyUTC = (y, m, d) => `${y}-${pad2(m + 1)}-${pad2(d)}`;
const dateKeyFromTimestamp = (ts) => {
  const d = ts?.toDate ? ts.toDate() : ts instanceof Date ? ts : null;
  if (!d) return "";
  return dateKeyUTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};
const dateKeyFromArticleTimestamp = (ts) => {
  const d = ts?.toDate ? ts.toDate() : ts instanceof Date ? ts : null;
  if (!d) return "";
  return dateKeyUTC(d.getFullYear(), d.getMonth(), d.getDate());
};
const MONTH_LABEL_FMT = { month: "long", year: "numeric", timeZone: "UTC" };
const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// A day's height in the page's month grid; a busy one scrolls inside.
const CELL_HEIGHT = "124px";
const DAY_MS = 86400000;
const dayMs = (key) => Date.parse(`${key}T00:00:00Z`);
const shiftDay = (key, n) => new Date(dayMs(key) + n * DAY_MS).toISOString().slice(0, 10);

// A chip's time, in as little room as it'll take: "9:30p".
const chipTime = (ms) => timeET(ms).replace(":00", "").replace(/\s?([AP])M$/, (_, x) => x.toLowerCase());

// An item's name: its title, else who it's about, else the first line of its
// notes, else what kind of thing it is.
const planLabel = (e) => e.title || e.subjectLabel || (e.note || "").trim().split("\n")[0] || CONTENT_TYPE_BY_KEY[e.type]?.label || "Untitled";

const BLANK_FORM = { title: "", date: "", time: "", endDate: "", done: false, type: "todo", subjectType: "player", subjectId: "", subjectLabel: "", note: "" };

// Search-input + dropdown-of-matches combobox for picking this entry's
// subject — same pattern as ArticlesManager.js's own VideoLookupCombobox,
// just swapping its option source (players/recruits/teams) based on
// subjectType rather than always searching one fixed collection.
function SubjectCombobox({ subjectType, subjectId, subjectLabel, players, recruits, teams, onChange }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const pool = subjectType === "team" ? teams : subjectType === "recruit" ? recruits : players;
  const labelFor = (o) => subjectType === "team" ? (o.School || "") : `${o.First || ""} ${o.Last || ""}`.trim();
  const subFor = (o) => subjectType === "team" ? (o.Conference || "—") : [o.Position, o.School].filter(Boolean).join(" · ") || "—";

  const displayValue = open ? query : (subjectLabel || "");
  const q = query.trim().toLowerCase();
  const filtered = (q ? pool.filter((o) => labelFor(o).toLowerCase().includes(q)) : pool).slice(0, 8);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <input
          value={displayValue}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => { setQuery(""); setOpen(true); }}
          placeholder={`Search ${subjectType === "team" ? "teams" : subjectType + "s"}...`}
          autoComplete="off"
          style={{ ...inputStyle, flex: 1 }}
        />
        {subjectId && !open && (
          <button
            type="button"
            onClick={() => onChange("", "")}
            title="Clear"
            style={{
              flexShrink: 0, width: "26px", height: "26px", borderRadius: "6px",
              border: "2px solid #ddd", background: "#fff", color: "#999",
              fontWeight: 900, fontSize: "13px", cursor: "pointer",
            }}
          >
            ×
          </button>
        )}
      </div>
      {open && filtered.length > 0 && (
        <div style={{
          position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 50,
          background: "#fff", border: "2px solid #ddd", borderRadius: "6px",
          maxHeight: "220px", overflowY: "auto", boxShadow: "0 4px 14px rgba(0,0,0,0.14)",
        }}>
          {filtered.map((o) => (
            <div
              key={o.id || o.School}
              onClick={() => { onChange(o.id || o.School, labelFor(o)); setQuery(""); setOpen(false); }}
              style={{ padding: "8px 10px", cursor: "pointer" }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "#f0f5ff"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "#fff"; }}
            >
              <div style={{ fontWeight: 900, fontSize: "13px", color: BLUE }}>{labelFor(o)}</div>
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#888" }}>{subFor(o)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ContentCalendarManager({ onOpenPost = null }) {
  const { user } = useAuth();

  const [players, setPlayers] = useState([]);
  const [recruits, setRecruits] = useState([]);
  const [teams, setTeams] = useState([]);
  const [entries, setEntries] = useState([]);
  // Real, already-created content pulled onto the calendar alongside the
  // manual `entries` above — see videoEntries/articleEntries below for how
  // each becomes a display entry.
  const [videos, setVideos] = useState([]);
  const [articles, setArticles] = useState([]);
  const [concepts, setConcepts] = useState([]);
  // The Instagram and X posts, as they are in their own collections.
  const [igPosts, setIgPosts] = useState([]);
  const [xPosts, setXPosts] = useState([]);
  const [platformFilter, setPlatformFilter] = useState("all");
  // The chip open in the side panel (its entry id) — anything but a manual
  // plan, which still opens the form below.
  const [openEntryId, setOpenEntryId] = useState("");
  const [loading, setLoading] = useState(true);
  const [dragMessage, setDragMessage] = useState("");

  // The month or week on show is the one with this day in it ("YYYY-MM-DD").
  const todayKey = dateKeyET(Date.now());
  const [anchor, setAnchor] = useState(todayKey);
  const [view, setView] = useState("month"); // or "week"
  const [full, setFull] = useState(false);
  const roomy = full || view === "week"; // space for whole titles on the chips
  const [bankOpen, setBankOpen] = useState(false);

  const [selectedEntry, setSelectedEntry] = useState(null); // { id, isNew } | null
  const [formState, setFormState] = useState(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [linkOpen, setLinkOpen] = useState(false);
  const formStart = useRef(""); // the form as it opened, to tell if it's been changed
  const keysRef = useRef({});

  // Player Bank (below the grid) — which Flag group is currently shown.
  // Defaults to the first group rather than nothing selected, since an
  // empty bank on first render would just look broken.
  const [selectedBankGroup, setSelectedBankGroup] = useState(FLAG_GROUPS[0].key);
  // Player currently mid-update (their own Flag re-assignment write in
  // flight) — just disables that one chip's dots so a slow connection
  // can't double-fire the same write, not a page-wide loading state.
  const [flagSavingId, setFlagSavingId] = useState("");
  // The Bank's own "add a player to this group" search — a fresh
  // {id, label} pair per pick rather than living in formState, since
  // picking here writes straight to that player's own doc immediately
  // instead of building up an entry to save later.
  const [bankAddPick, setBankAddPick] = useState({ id: "", label: "" });

  // Either one failing leaves the rest of the calendar up.
  const fetchPosts = () => Promise.all([
    getDocs(collection(db, "instagramPosts")).catch((e) => { console.error("Calendar Instagram fetch error:", e); return { docs: [] }; }),
    getDocs(collection(db, "xPosts")).catch((e) => { console.error("Calendar X fetch error:", e); return { docs: [] }; }),
  ]).then(([ig, x]) => {
    setIgPosts(ig.docs.map((d) => ({ id: d.id, ...d.data() })));
    setXPosts(x.docs.map((d) => ({ id: d.id, ...d.data() })));
  });

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [playerSnap, recruitSnap, teamSnap, calSnap, videoSnap, articleSnap, conceptSnap] = await Promise.all([
          getDocs(collection(db, "players")),
          getDocs(collection(db, "recruits")),
          getDocs(collection(db, "schools")),
          getDocs(query(collection(db, "contentCalendar"))),
          getDocs(collection(db, "videos")),
          getDocs(collection(db, "articles")),
          // Concepts are a nice-to-have here — a failed read shouldn't
          // blank the whole calendar.
          getDocs(collection(db, "videoConcepts")).catch((e) => { console.error("Calendar concepts fetch error:", e); return { docs: [] }; }),
          fetchPosts(),
        ]);
        setPlayers(playerSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setRecruits(recruitSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setTeams(teamSnap.docs.map((d) => d.data()).filter((t) => t.School).sort((a, b) => a.School.localeCompare(b.School)));
        setEntries(calSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setVideos(videoSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setArticles(articleSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setConcepts(conceptSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
      } catch (e) {
        console.error("Content calendar fetch error:", e);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const playersById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const recruitsById = useMemo(() => new Map(recruits.map((r) => [r.id, r])), [recruits]);

  // Player Bank — every player flagged (AdminPanel.js's Player Data →
  // Flag) into whichever of the three groups is currently selected.
  const bankPlayers = useMemo(
    () => players
      .filter((p) => p.Flag === selectedBankGroup)
      .sort((a, b) => `${a.First || ""} ${a.Last || ""}`.localeCompare(`${b.First || ""} ${b.Last || ""}`)),
    [players, selectedBankGroup]
  );

  // One video doc -> one display entry, standing in for whichever player/
  // recruit it's tagged to. "items" holds up to 3 tag slots (see
  // AdminPanel.js's VideosSection); an empty slot has no playerId/recruitId
  // at all. Exactly one real tag shows that person's name; zero or more
  // than one falls back to the video's own generic title, per the "more
  // than one player -> generic name" rule.
  const videoEntries = useMemo(() => {
    return videos.map((v) => {
      const tagged = (Array.isArray(v.items) ? v.items : [])
        .filter((it) => (it.type === "recruit" ? it.recruitId : it.playerId));
      let subjectLabel = "";
      if (tagged.length === 1) {
        const it = tagged[0];
        const person = it.type === "recruit" ? recruitsById.get(it.recruitId) : playersById.get(it.playerId);
        if (person) subjectLabel = `${person.First || ""} ${person.Last || ""}`.trim();
      }
      if (!subjectLabel) subjectLabel = v.GenTitle || (v.Short ? "Short" : "Video");
      // A scheduled video goes up at its PublishAt; otherwise its Date is all there is.
      const whenMs = msOf(v.PublishAt);
      const dateKey = whenMs != null ? dateKeyET(whenMs) : dateKeyFromTimestamp(v.Date);
      if (!dateKey) return null;
      return {
        id: `video:${v.id}`, refId: v.id, source: "video", platform: "youtube", type: v.Short === true ? "short" : "video", subjectLabel, dateKey, whenMs,
        fullLabel: v.GenTitle || subjectLabel, kindLabel: v.Short === true ? "Short" : "Video", thumb: v.GenThumb || "",
        statusLabel: whenMs != null && whenMs > Date.now() ? "Scheduled" : "Published", link: /^https?:\/\//.test(v.Video || "") ? v.Video : "", manageHint: "Edit it in Videos.", raw: v,
      };
    }).filter(Boolean);
  }, [videos, playersById, recruitsById]);

  // Same idea for articles — tagged via ArticlesManager.js's own playerIds
  // array (its Tagged Players list, not whatever's linked in the body).
  // Falls back to the article's own titleShort/title, same "more than one
  // -> generic" rule as videos above. publishedAt reads with LOCAL getters
  // — see dateKeyFromArticleTimestamp's own comment for why that one field
  // differs from every other date-only field in this app.
  const articleEntries = useMemo(() => {
    return articles.map((a) => {
      const ids = Array.isArray(a.playerIds) ? a.playerIds : [];
      let subjectLabel = "";
      if (ids.length === 1) {
        const person = playersById.get(ids[0]);
        if (person) subjectLabel = `${person.First || ""} ${person.Last || ""}`.trim();
      }
      if (!subjectLabel) subjectLabel = a.titleShort || a.title || "Article";
      const dateKey = dateKeyFromArticleTimestamp(a.publishedAt);
      if (!dateKey) return null;
      return { id: `article:${a.id}`, refId: a.id, source: "article", platform: "other", type: "article", subjectLabel, dateKey, fullLabel: a.title || subjectLabel, kindLabel: "Article", statusLabel: "Published", manageHint: "Edit it in Articles.", raw: a };
    }).filter(Boolean);
  }, [articles, playersById]);

  // Dated video concepts (VideoConcepts.js) — the concept's own title, or
  // its one player's name when it has no title yet.
  const conceptEntries = useMemo(() => {
    return concepts.map((c) => {
      if (c.kind !== "video") return null;
      const dateKey = dateKeyFromTimestamp(c.date);
      if (!dateKey) return null;
      let subjectLabel = c.title || "";
      if (!subjectLabel && (c.playerIds || []).length === 1) {
        const person = playersById.get(c.playerIds[0]);
        if (person) subjectLabel = `${person.First || ""} ${person.Last || ""}`.trim();
      }
      return { id: `concept:${c.id}`, refId: c.id, source: "concept", platform: "youtube", type: "video", subjectLabel: subjectLabel || "Concept", dateKey, kindLabel: "Video concept", statusLabel: "Planned", body: c.notes || "", manageHint: "Edit it in Videos → Concepts.", raw: c };
    }).filter(Boolean);
  }, [concepts, playersById]);

  // Every chip the grid actually renders — manual plans plus the pulled-in
  // real content above, merged into one shape so the grid/drag-drop code
  // below doesn't need to special-case where an entry came from. `raw`
  // (manual only) is the original contentCalendar doc, for the edit form.
  const displayEntries = useMemo(() => {
    const manual = entries.map((e) => {
      const dateKey = dateKeyFromTimestamp(e.date);
      return {
        id: `manual:${e.id}`, refId: e.id, source: "manual", platform: platformOfType(e.type), type: e.type, done: !!e.done,
        subjectLabel: planLabel(e), dateKey, endKey: dateKeyFromTimestamp(e.endDate), whenMs: e.time && dateKey ? etAt(dateKey, e.time) : null, raw: e,
      };
    });
    const posts = [...igPosts.map((p) => instagramEntry(p)), ...xPosts.map((p) => xEntry(p))].filter(Boolean);
    return [...manual, ...posts, ...conceptEntries, ...videoEntries, ...articleEntries];
  }, [entries, igPosts, xPosts, conceptEntries, videoEntries, articleEntries]);

  // Grouped by "YYYY-MM-DD" for O(1) lookup per grid cell, rather than
  // filtering the whole displayEntries array once per day rendered.
  const entriesByDate = useMemo(() => {
    const map = {};
    displayEntries.forEach((e) => {
      if (!e.dateKey || !inFilter(e, platformFilter)) return;
      // An item with a last day is on every day through it (a year at most).
      const days = e.endKey > e.dateKey ? Math.min(366, Math.round((dayMs(e.endKey) - dayMs(e.dateKey)) / DAY_MS)) : 0;
      for (let i = 0; i <= days; i++) {
        const k = i ? shiftDay(e.dateKey, i) : e.dateKey;
        (map[k] = map[k] || []).push(e);
      }
    });
    Object.keys(map).forEach((k) => { map[k] = sortDay(map[k]); });
    return map;
  }, [displayEntries, platformFilter]);
  // The days on show: the month's whole weeks, or the one week.
  const gridCells = useMemo(() => {
    const [y, m] = anchor.split("-").map(Number);
    const from = view === "week" ? anchor : `${y}-${pad2(m)}-01`;
    const start = shiftDay(from, -new Date(dayMs(from)).getUTCDay());
    const lead = Math.round((dayMs(from) - dayMs(start)) / DAY_MS);
    const n = view === "week" ? 7 : Math.ceil((lead + new Date(Date.UTC(y, m, 0)).getUTCDate()) / 7) * 7;
    return Array.from({ length: n }, (_, i) => {
      const key = shiftDay(start, i);
      return { key, dayOfMonth: Number(key.slice(8)), inMonth: view === "week" || key.startsWith(anchor.slice(0, 7)), cellDate: new Date(dayMs(key)) };
    });
  }, [anchor, view]);
  // The filter bar's counts: what's in the month or week on show.
  const viewCounts = useMemo(() => {
    const days = gridCells.filter((c) => c.inMonth);
    const from = days[0].key, to = days[days.length - 1].key;
    const shown = displayEntries.filter((e) => e.dateKey && e.dateKey <= to && (e.endKey > e.dateKey ? e.endKey : e.dateKey) >= from);
    return Object.fromEntries(FILTERS.map((f) => [f.key, shown.filter((e) => inFilter(e, f.key)).length]));
  }, [displayEntries, gridCells]);
  const openEntry = useMemo(() => displayEntries.find((e) => e.id === openEntryId) || null, [displayEntries, openEntryId]);
  const openLinks = useMemo(() => linksOf(openEntry, displayEntries), [openEntry, displayEntries]);
  const showEntry = (entry) => {
    setSelectedEntry(null);
    setFormState(null);
    setOpenEntryId(entry.id);
    // A linked post may be in another month.
    if (entry.dateKey && !gridCells.some((c) => c.key === entry.dateKey)) setAnchor(entry.dateKey);
  };

  // Drag-and-drop reschedule — manual plans only (see the header comment's
  // "read-only/not draggable" note on pulled-in videos/articles; only a
  // manual chip's source ever gets `draggable` below, so this never fires
  // for the other two). Each draggable chip stashes its own doc id via the
  // native HTML5 drag payload (dataTransfer); a day cell's onDrop reads it
  // back and rewrites that contentCalendar doc's own `date` field.
  // Concept chips drag too — same payload plus source, writing
  // videoConcepts/{id}.date instead.
  // A scheduled Instagram or X post drags too, keeping its Eastern clock time:
  // Instagram's goes through its API (the server owns a scheduled post), after
  // a confirm; X's is a plain save.
  const handleDropOnDate = async (refId, cellDate, currentKey, source, whenMs) => {
    const y = cellDate.getUTCFullYear(), m = cellDate.getUTCMonth(), d = cellDate.getUTCDate();
    const targetKey = dateKeyUTC(y, m, d);
    if (targetKey === currentKey) return; // dropped back on its own day — nothing to do
    try {
      const newDate = new Date(Date.UTC(y, m, d));
      if (source === "instagram" || source === "x") {
        const at = moveToDay(whenMs, targetKey);
        if (at < Date.now() + 5 * 60e3) { setDragMessage("Failed: that time has passed."); return; }
        if (source === "instagram") {
          if (!window.confirm(`Move this Instagram post to ${fmtET(at)}?`)) return;
          await igApi("schedule-change", { postId: refId, scheduledAt: at });
        } else {
          await scheduleXPost(refId, at);
        }
        await fetchPosts();
      } else if (source === "concept") {
        await updateDoc(doc(db, "videoConcepts", refId), { date: newDate, updatedAt: serverTimestamp() });
        setConcepts((prev) => prev.map((c) => (c.id === refId ? { ...c, date: newDate } : c)));
      } else {
        // Moved by as many days as it was dragged, its last day with it.
        const item = entries.find((e) => e.id === refId);
        const by = Math.round((dayMs(targetKey) - dayMs(currentKey)) / DAY_MS);
        const end = dateKeyFromTimestamp(item?.endDate);
        const patch = { date: new Date(dayMs(shiftDay(dateKeyFromTimestamp(item.date), by))), ...(end ? { endDate: new Date(dayMs(shiftDay(end, by))) } : {}) };
        await updateDoc(doc(db, "contentCalendar", refId), patch);
        setEntries((prev) => prev.map((e) => (e.id === refId ? { ...e, ...patch } : e)));
      }
      setDragMessage("Moved.");
    } catch (e) {
      console.error("Content calendar reschedule error:", e);
      setDragMessage(`Failed to move${e?.message ? `: ${e.message}` : " — check console."}`);
    } finally {
      setTimeout(() => setDragMessage(""), 2500);
    }
  };

  const viewLabel = view === "month"
    ? new Date(dayMs(anchor)).toLocaleDateString("en-US", MONTH_LABEL_FMT)
    : `${new Date(dayMs(gridCells[0].key)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })} – ${new Date(dayMs(gridCells[6].key)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}`;

  const go = (delta) => setAnchor((a) => {
    if (view === "week") return shiftDay(a, delta * 7);
    const [y, m] = a.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 10);
  });
  const goToday = () => setAnchor(dateKeyET(Date.now()));

  // Full screen: the page behind doesn't scroll, and the keyboard works — N
  // new, T today, ← → to move. Esc closes the popup first, then full screen.
  useEffect(() => {
    if (!full) return undefined;
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = was; };
  }, [full]);
  useEffect(() => {
    const onKey = (e) => {
      const k = keysRef.current;
      if (e.key === "Escape") {
        if (k.popupOpen) k.dismissPopup(); else if (full) setFull(false);
        return;
      }
      if (!full || k.popupOpen || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || "")) return;
      if (e.key === "ArrowLeft") k.go(-1);
      else if (e.key === "ArrowRight") k.go(1);
      else if (e.key === "t" || e.key === "T") k.goToday();
      else if (e.key === "n" || e.key === "N") { e.preventDefault(); k.startNewEntry(null); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full]);

  const openForm = useCallback((entry, form) => {
    setOpenEntryId("");
    setSelectedEntry(entry);
    setFormState(form);
    formStart.current = JSON.stringify(form);
    setLinkOpen(!!form.subjectId || !!form.subjectLabel);
    setSaveMessage("");
  }, []);

  const startNewEntry = (cellDate) => {
    openForm({ id: null, isNew: true }, { ...BLANK_FORM, date: cellDate ? cellDate.toISOString().slice(0, 10) : dateKeyET(Date.now()) });
  };

  // Player Bank chip clicked — opens the same "new entry" form startNewEntry
  // does, just pre-filled with that player as the subject and the group's
  // own defaultType (see FLAG_GROUPS) instead of blank. The date starts
  // as today.
  const startEntryForBankPlayer = (player, defaultType) => {
    openForm({ id: null, isNew: true }, {
      ...BLANK_FORM,
      date: dateKeyET(Date.now()),
      type: defaultType,
      subjectType: "player",
      subjectId: player.id,
      subjectLabel: `${player.First || ""} ${player.Last || ""}`.trim(),
    });
  };

  // Reassign (or clear, newFlag === "") a player's own Flag straight from
  // the Bank — same field AdminPanel.js's Player Data → Flag writes,
  // just editable here too instead of needing a trip to that tab.
  const handleSetPlayerFlag = async (playerId, newFlag) => {
    setFlagSavingId(playerId);
    try {
      await updateDoc(doc(db, "players", playerId), { Flag: newFlag });
      setPlayers((prev) => prev.map((p) => (p.id === playerId ? { ...p, Flag: newFlag } : p)));
    } catch (e) {
      console.error("Player Bank flag update error:", e);
    } finally {
      setFlagSavingId("");
    }
  };

  const selectEntry = (entry) => {
    // Older ones kept a typed title as a "custom" subject, with no id.
    const typed = !entry.title && !entry.subjectId;
    openForm(entry, {
      title: entry.title || (typed ? entry.subjectLabel || "" : ""),
      date: dateKeyFromTimestamp(entry.date),
      time: entry.time || "",
      endDate: dateKeyFromTimestamp(entry.endDate),
      done: !!entry.done,
      type: entry.type || "other",
      subjectType: SUBJECT_TYPES.some((s) => s.key === entry.subjectType) ? entry.subjectType : "player",
      subjectId: entry.subjectId || "",
      subjectLabel: typed ? "" : entry.subjectLabel || "",
      note: entry.note || "",
    });
  };

  // The checkbox on a to-do or deadline.
  const toggleDone = async (item) => {
    const done = !item.done;
    const put = (v) => setEntries((prev) => prev.map((e) => (e.id === item.id ? { ...e, done: v } : e)));
    put(done);
    try {
      await updateDoc(doc(db, "contentCalendar", item.id), { done });
    } catch (e) {
      console.error("Calendar done error:", e);
      put(!done);
      setDragMessage("Failed to save that.");
      setTimeout(() => setDragMessage(""), 2500);
    }
  };

  const isNew = selectedEntry?.isNew === true;

  const handleSave = async () => {
    if (!formState) return;
    if (!formState.date) { setSaveMessage("Failed: pick a date."); return; }
    if (formState.endDate && formState.endDate < formState.date) { setSaveMessage("Failed: the last day is before the date."); return; }
    setSaving(true);
    setSaveMessage("");
    try {
      const [y, m, d] = formState.date.split("-").map(Number);
      const payload = {
        date: new Date(Date.UTC(y, m - 1, d)),
        endDate: formState.endDate && formState.endDate > formState.date ? new Date(dayMs(formState.endDate)) : null,
        time: formState.time || "",
        title: formState.title.trim(),
        done: CHECKABLE.has(formState.type) && !!formState.done,
        type: formState.type,
        subjectType: formState.subjectType,
        subjectId: formState.subjectId,
        subjectLabel: formState.subjectLabel.trim(),
        note: formState.note?.trim() || "",
      };
      if (isNew) {
        payload.createdAt = serverTimestamp();
        payload.createdBy = user?.uid || "";
        const ref = await addDoc(collection(db, "contentCalendar"), payload);
        const newEntry = { id: ref.id, ...payload };
        setEntries((prev) => [...prev, newEntry]);
        setDragMessage("Added.");
      } else {
        await updateDoc(doc(db, "contentCalendar", selectedEntry.id), payload);
        setEntries((prev) => prev.map((e) => (e.id === selectedEntry.id ? { ...e, ...payload } : e)));
        setDragMessage("Saved.");
      }
      closePopup();
      setTimeout(() => setDragMessage(""), 2500);
    } catch (e) {
      console.error("Content calendar save error:", e);
      setSaveMessage(`Failed to save${e?.message ? `: ${e.message}` : "."}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedEntry || isNew) return;
    if (!window.confirm("Delete this from the calendar?")) return;
    setRemoving(true);
    try {
      await deleteDoc(doc(db, "contentCalendar", selectedEntry.id));
      setEntries((prev) => prev.filter((e) => e.id !== selectedEntry.id));
      closePopup();
    } catch (e) {
      console.error("Content calendar delete error:", e);
      setSaveMessage(`Failed to delete${e?.message ? `: ${e.message}` : "."}`);
    } finally {
      setRemoving(false);
    }
  };

  const closePopup = () => { setSelectedEntry(null); setFormState(null); setSaveMessage(""); setOpenEntryId(""); };
  // Clicking away or Esc: ask first if something's been typed.
  const dismissPopup = () => {
    if (formState && JSON.stringify(formState) !== formStart.current && !window.confirm("Close without saving?")) return;
    closePopup();
  };
  const popupOpen = !!openEntry || !!(selectedEntry && formState);
  keysRef.current = { popupOpen, dismissPopup, go, goToday, startNewEntry };

  if (loading) return <LoadingSpinner label="Loading" size={28} minHeight="200px" />;

  const setField = (patch) => setFormState((p) => ({ ...p, ...patch }));
  const navBtn = { background: "rgba(255,255,255,0.14)", border: "none", color: "#fff", borderRadius: "6px", fontWeight: 900, fontSize: "13px", cursor: "pointer", padding: "7px 12px", fontFamily: "inherit" };
  const linkBtn = { background: "none", border: "none", padding: 0, color: BLUE, fontWeight: 900, fontSize: "12px", cursor: "pointer", fontFamily: "inherit" };

  const chip = (entry, cell) => {
    const style = CONTENT_TYPE_BY_KEY[entry.type] || CONTENT_TYPE_BY_KEY.other;
    const isManual = entry.source === "manual";
    const isConcept = entry.source === "concept";
    const isSocial = entry.source === "instagram" || entry.source === "x";
    const platform = PLATFORMS[entry.platform] || PLATFORMS.other;
    const draggable = isManual || isConcept || !!entry.movable;
    const color = isSocial ? platform.color : style.color;
    const note = isManual ? entry.raw?.note : isConcept ? entry.raw?.notes : "";
    const tooltip = [`${isSocial ? platform.label : style.label}: ${entry.fullLabel || entry.subjectLabel}`];
    if (isManual && entry.raw?.title && entry.raw?.subjectLabel) tooltip.push(entry.raw.subjectLabel);
    if (entry.statusLabel) tooltip.push(entry.statusLabel);
    if (entry.whenMs != null) tooltip.push(fmtET(entry.whenMs));
    if (note) tooltip.push(note);
    const first = cell.key === entry.dateKey;
    return (
      <div
        key={entry.id}
        draggable={draggable}
        onDragStart={draggable ? (e) => {
          e.stopPropagation();
          e.dataTransfer.effectAllowed = "move";
          // The day it was picked up from: an item over several days can be
          // grabbed by any of them.
          e.dataTransfer.setData("text/plain", JSON.stringify({ refId: entry.refId, dateKey: cell.key, source: entry.source, whenMs: entry.whenMs }));
        } : undefined}
        data-chip={entry.id}
        data-platform={entry.platform}
        onClick={(e) => { e.stopPropagation(); if (isManual) selectEntry(entry.raw); else showEntry(entry); }}
        title={tooltip.join("\n")}
        style={{
          display: "flex", alignItems: "flex-start", gap: "5px", flexShrink: 0, width: "100%", minWidth: 0, boxSizing: "border-box",
          borderRadius: "5px", padding: roomy ? "4px 7px" : "2px 5px", fontSize: roomy ? "13px" : "11px", lineHeight: 1.3, fontWeight: 700,
          cursor: draggable ? "grab" : "pointer",
          // Yours: filled. The site's own (videos, articles, posts): white with a colored edge.
          background: isManual ? color : "#fff", color: isManual ? "#fff" : "#33415a",
          border: isManual ? `1px solid ${color}` : `1px ${isConcept ? "dashed" : "solid"} #d8dfe9`, borderLeft: `4px solid ${color}`,
          outline: openEntryId === entry.id ? `2px solid ${GOLD}` : entry.due || entry.problem ? "2px solid #f59e0b" : "none", outlineOffset: "-1px",
          opacity: entry.done ? 0.5 : 1,
        }}
      >
        {isManual && CHECKABLE.has(entry.type) && (
          <input type="checkbox" checked={!!entry.done} aria-label={`Done: ${entry.subjectLabel}`}
            onClick={(e) => e.stopPropagation()} onChange={() => toggleDone(entry.raw)}
            style={{ margin: roomy ? "2px 0 0" : "1px 0 0", width: roomy ? 14 : 11, height: roomy ? 14 : 11, flexShrink: 0, cursor: "pointer", accentColor: "#fff" }} />
        )}
        {isSocial && <span style={{ flexShrink: 0, fontWeight: 900, color }}>{platform.tag}</span>}
        {entry.whenMs != null && first && <span style={{ flexShrink: 0, fontWeight: 900 }}>{chipTime(entry.whenMs)}</span>}
        <span style={{
          flex: 1, minWidth: 0, overflow: "hidden", textDecoration: entry.done ? "line-through" : "none", overflowWrap: "anywhere",
          ...(roomy ? { display: "-webkit-box", WebkitLineClamp: view === "week" ? 6 : 2, WebkitBoxOrient: "vertical" } : { textOverflow: "ellipsis", whiteSpace: "nowrap" }),
        }}>{first ? "" : "… "}{entry.subjectLabel}</span>
        {(entry.due || entry.problem) && <span style={{ flexShrink: 0 }} title={entry.problem || "Due: post by hand"}>⚠</span>}
      </div>
    );
  };

  const calendar = (
    <div data-calendar-frame style={full
      ? { display: "flex", flexDirection: "column", height: "100%", background: "#fff" }
      : { border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden", background: "#fff" }}>
      <div style={{ background: BLUE, padding: full ? "12px 20px" : "10px 14px", display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", flexShrink: 0 }}>
        <button type="button" onClick={goToday} style={navBtn}>Today</button>
        <button type="button" onClick={() => go(-1)} aria-label={`Previous ${view}`} style={navBtn}>‹</button>
        <button type="button" onClick={() => go(1)} aria-label={`Next ${view}`} style={navBtn}>›</button>
        <div data-calendar-title style={{ color: "#fff", fontWeight: 900, fontSize: full ? "24px" : "18px", margin: "0 8px" }}>{viewLabel}</div>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <div role="group" aria-label="View" style={{ display: "inline-flex", background: "rgba(0,0,0,0.2)", borderRadius: "6px" }}>
            {["month", "week"].map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} style={{ ...navBtn, textTransform: "capitalize", background: view === v ? "#fff" : "transparent", color: view === v ? BLUE : "#fff" }}>{v}</button>
            ))}
          </div>
          <button type="button" onClick={() => setFull(!full)} style={navBtn}>{full ? "✕ Exit full screen" : "⛶ Full screen"}</button>
          <button type="button" onClick={() => startNewEntry(null)} style={{ ...navBtn, background: GOLD }}>+ New</button>
        </div>
      </div>

      <div data-calendar-filter style={{ display: "flex", alignItems: "center", gap: "6px", padding: full ? "8px 20px" : "8px 14px", borderBottom: "1px solid #e6ebf2", flexWrap: "wrap", flexShrink: 0 }}>
        {FILTERS.map((f) => {
          const on = platformFilter === f.key;
          return (
            <button key={f.key} type="button" data-filter={f.key} aria-pressed={on} onClick={() => setPlatformFilter(f.key)} style={{
              padding: "5px 12px", borderRadius: "999px", cursor: "pointer", fontFamily: "inherit", fontWeight: 800, fontSize: "12px",
              border: `1px solid ${on ? BLUE : "#d8dfe9"}`, background: on ? BLUE : "#fff", color: on ? "#fff" : "#5b6b84",
            }}>{f.label} <span style={{ opacity: 0.7 }}>{viewCounts[f.key]}</span></button>
          );
        })}
        <span style={{ marginLeft: "auto", fontSize: "12px", fontWeight: 700, color: dragMessage ? (dragMessage.startsWith("Failed") ? "#c0392b" : "#2e7d32") : "#8a97ab" }}>
          {dragMessage || "Click a day to add. Drag to move. Filled items are yours, white ones come from the site."}
        </span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", flexShrink: 0 }}>
        {WEEKDAY_LABELS.map((w) => (
          <div key={w} style={{ padding: "6px 4px", textAlign: "center", fontSize: "11px", fontWeight: 900, color: "#8a97ab", borderBottom: "1px solid #e6ebf2" }}>{w}</div>
        ))}
      </div>
      <div style={{
        display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
        ...(full ? { flex: 1, minHeight: 0, gridTemplateRows: `repeat(${gridCells.length / 7}, minmax(0, 1fr))` } : { gridAutoRows: view === "week" ? "420px" : CELL_HEIGHT }),
      }}>
        {gridCells.map((cell) => {
          const dayEntries = entriesByDate[cell.key] || [];
          const isToday = cell.key === todayKey;
          return (
            <div
              key={cell.key}
              data-day={cell.key}
              onClick={() => startNewEntry(cell.cellDate)}
              onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const raw = e.dataTransfer.getData("text/plain");
                if (!raw) return;
                try {
                  const { refId, dateKey, source, whenMs } = JSON.parse(raw);
                  handleDropOnDate(refId, cell.cellDate, dateKey, source, whenMs);
                } catch { /* malformed payload — ignore */ }
              }}
              style={{
                // A busy day scrolls inside its cell; overflow hidden keeps
                // the grid's rows equal.
                minHeight: 0, minWidth: 0, overflow: "hidden", padding: roomy ? "6px 8px" : "5px", boxSizing: "border-box",
                borderRight: "1px solid #e6ebf2", borderBottom: "1px solid #e6ebf2",
                background: isToday ? "#fff8ec" : cell.inMonth ? "#fff" : "#f6f8fb", cursor: "pointer", display: "flex", flexDirection: "column", gap: "4px",
              }}
            >
              <div style={{
                alignSelf: "flex-start", minWidth: "24px", height: "24px", padding: "0 4px", boxSizing: "border-box", borderRadius: "999px", flexShrink: 0,
                display: "flex", alignItems: "center", justifyContent: "center", fontSize: roomy ? "14px" : "12px", fontWeight: 900,
                color: isToday ? "#fff" : cell.inMonth ? "#33415a" : "#b3bdcb", background: isToday ? GOLD : "transparent",
              }}>{cell.dayOfMonth}</div>
              <div style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: "3px" }}>
                {dayEntries.map((entry) => chip(entry, cell))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const popup = popupOpen && (
    <div role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) dismissPopup(); }}
      style={{ position: "fixed", inset: 0, zIndex: 10030, background: "rgba(10,20,40,0.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" }}>
      <div role="dialog" aria-modal="true" aria-label={openEntry ? "Details" : isNew ? "New item" : "Edit item"} data-calendar-popup
        style={{ width: "100%", maxWidth: openEntry ? "380px" : "480px", maxHeight: "100%", overflowY: "auto", background: "#fff", borderRadius: "12px", boxShadow: "0 18px 50px rgba(0,0,0,0.35)" }}>
        {openEntry ? (
          <CalendarPostPanel
            key={openEntry.id}
            entry={openEntry}
            links={openLinks}
            onSelect={showEntry}
            onOpen={(e) => onOpenPost?.(e.platform, { id: e.refId })}
            onChanged={fetchPosts}
            onClose={() => setOpenEntryId("")}
          />
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); handleSave(); }} style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "14px" }}>
            <input
              autoFocus
              value={formState.title}
              onChange={(e) => setField({ title: e.target.value })}
              placeholder={formState.subjectLabel || "What is it?"}
              aria-label="Title"
              style={{ ...inputStyle, fontSize: "18px", padding: "11px 12px" }}
            />

            <div role="group" aria-label="Type" style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
              {CONTENT_TYPES.map((t) => {
                const on = formState.type === t.key;
                return (
                  <button key={t.key} type="button" aria-pressed={on} onClick={() => setField({ type: t.key })} style={{
                    padding: "6px 12px", borderRadius: "999px", cursor: "pointer", fontFamily: "inherit", fontWeight: 800, fontSize: "12px",
                    border: `2px solid ${t.color}`, background: on ? t.color : "#fff", color: on ? "#fff" : t.color,
                  }}>{t.label}</button>
                );
              })}
            </div>

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <label style={{ flex: "1 1 140px" }}>
                <span style={fieldLabel}>Date</span>
                <input type="date" value={formState.date} onChange={(e) => setField({ date: e.target.value })} style={inputStyle} />
              </label>
              <label style={{ flex: "1 1 110px" }}>
                <span style={fieldLabel}>Time (ET)</span>
                <input type="time" value={formState.time} onChange={(e) => setField({ time: e.target.value })} style={inputStyle} />
              </label>
              <label style={{ flex: "1 1 140px" }}>
                <span style={fieldLabel}>Last day</span>
                <input type="date" value={formState.endDate} min={formState.date || undefined} onChange={(e) => setField({ endDate: e.target.value })} style={inputStyle} />
              </label>
            </div>

            <label>
              <span style={fieldLabel}>Notes (optional)</span>
              <textarea value={formState.note} onChange={(e) => setField({ note: e.target.value })} rows={3} style={{ ...inputStyle, resize: "vertical", fontWeight: 500 }} />
            </label>

            {linkOpen ? (
              <div>
                <span style={fieldLabel}>Player, recruit or team (optional)</span>
                <div style={{ display: "flex", gap: "6px", marginBottom: "6px" }}>
                  {SUBJECT_TYPES.map((s) => {
                    const on = formState.subjectType === s.key;
                    return (
                      <button key={s.key} type="button" aria-pressed={on} onClick={() => setField({ subjectType: s.key, subjectId: "", subjectLabel: "" })} style={{
                        padding: "5px 12px", borderRadius: "999px", cursor: "pointer", fontFamily: "inherit", fontWeight: 800, fontSize: "12px",
                        border: `1px solid ${BLUE}`, background: on ? BLUE : "#fff", color: on ? "#fff" : BLUE,
                      }}>{s.label}</button>
                    );
                  })}
                </div>
                <SubjectCombobox
                  subjectType={formState.subjectType}
                  subjectId={formState.subjectId}
                  subjectLabel={formState.subjectLabel}
                  players={players}
                  recruits={recruits}
                  teams={teams}
                  onChange={(id, label) => setField({ subjectId: id, subjectLabel: label })}
                />
              </div>
            ) : (
              <button type="button" onClick={() => setLinkOpen(true)} style={{ ...linkBtn, alignSelf: "flex-start" }}>+ Link a player, recruit or team</button>
            )}

            {!isNew && CHECKABLE.has(formState.type) && (
              <label style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 800, fontSize: "14px", color: "#33415a", cursor: "pointer" }}>
                <input type="checkbox" checked={formState.done} onChange={(e) => setField({ done: e.target.checked })} style={{ width: 17, height: 17 }} /> Done
              </label>
            )}

            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <button type="submit" disabled={saving} style={{ flex: 1, background: BLUE, color: "#fff", border: "none", borderRadius: "8px", padding: "12px", fontWeight: 900, fontSize: "14px", cursor: saving ? "default" : "pointer", opacity: saving ? 0.6 : 1, fontFamily: "inherit" }}>
                {saving ? "Saving..." : isNew ? "Add" : "Save"}
              </button>
              {!isNew && <button type="button" onClick={handleDelete} disabled={removing} style={{ background: "#fff", color: "#c0392b", border: "1px solid #c0392b", borderRadius: "8px", padding: "11px 16px", fontWeight: 900, fontSize: "14px", cursor: "pointer", fontFamily: "inherit" }}>{removing ? "Removing..." : "Delete"}</button>}
              <button type="button" onClick={closePopup} style={{ background: "none", color: "#5b6b84", border: "none", padding: "11px 8px", fontWeight: 800, fontSize: "14px", cursor: "pointer", fontFamily: "inherit" }}>Cancel</button>
            </div>
            {saveMessage && <div role="alert" style={{ fontSize: "13px", fontWeight: 800, color: "#c0392b" }}>{saveMessage}</div>}

            {isNew && onOpenPost && (
              <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", borderTop: "1px solid #e6ebf2", paddingTop: "12px" }}>
                <button type="button" data-new-x onClick={() => onOpenPost("x", { date: formState.date })} style={linkBtn}>Write an X post instead</button>
                <button type="button" onClick={() => onOpenPost("instagram", {})} style={linkBtn}>Make an Instagram post instead</button>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );

  return (
    <>
    {full
      ? createPortal(<div data-calendar-full style={{ position: "fixed", inset: 0, zIndex: 10020, background: "#fff", fontFamily: "Arial, sans-serif" }}>{calendar}</div>, document.body)
      : calendar}
    {popup && createPortal(<div style={{ fontFamily: "Arial, sans-serif" }}>{popup}</div>, document.body)}

    {/* ===== Player Bank ===== */}
    {/* Every player currently Flagged (AdminPanel.js's Player Data → Flag)
        into whichever of the three groups is selected below — a quick pool
        to plan content from instead of hunting each one down individually.
        Clicking a chip's name opens the same "new entry" form a calendar-
        day click does (see startEntryForBankPlayer); the small dots under
        it reassign (or the × clears) that player's own Flag right here
        (see handleSetPlayerFlag) instead of needing a trip to Player Data.
        The search box lets an unflagged player be added to the current
        group the same way. */}
    <div style={{ marginTop: "14px", border: "2px solid " + BLUE, borderRadius: "10px", overflow: "hidden" }}>
      <div style={{ background: BLUE, padding: "10px 16px", display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
        <button type="button" aria-expanded={bankOpen} onClick={() => setBankOpen(!bankOpen)} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit", color: "#fff", fontWeight: 900, fontSize: "14px" }}>
          Player Bank <span aria-hidden="true" style={{ fontSize: "10px" }}>{bankOpen ? "▲" : "▼"}</span>
        </button>
        {bankOpen && <div style={{ display: "flex", gap: "6px", marginLeft: "auto" }}>
          {FLAG_GROUPS.map((g) => {
            const active = selectedBankGroup === g.key;
            const count = players.filter((p) => p.Flag === g.key).length;
            return (
              <button
                key={g.key}
                type="button"
                onClick={() => setSelectedBankGroup(g.key)}
                style={{
                  display: "flex", alignItems: "center", gap: "6px",
                  padding: "6px 12px", borderRadius: "20px", cursor: "pointer",
                  border: "2px solid " + g.hex,
                  background: active ? g.hex : "rgba(255,255,255,0.9)",
                  color: active ? "#fff" : g.hex,
                  fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.04em",
                }}
              >
                <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: active ? "#fff" : g.hex, flexShrink: 0 }} />
                {g.label} ({count})
              </button>
            );
          })}
        </div>}
      </div>
      {bankOpen && <>
      <div style={{ height: "3px", background: GOLD }} />

      {/* Add a player straight into the currently-selected group. */}
      <div style={{ padding: "12px 16px 0", maxWidth: "320px" }}>
        <SubjectCombobox
          subjectType="player"
          subjectId={bankAddPick.id}
          subjectLabel={bankAddPick.label}
          players={players}
          recruits={[]}
          teams={[]}
          onChange={(id, label) => {
            if (id) handleSetPlayerFlag(id, selectedBankGroup);
            setBankAddPick({ id: "", label: "" }); // reset so the box is ready for the next add either way
          }}
        />
      </div>

      <div style={{ padding: "12px 16px", display: "flex", flexWrap: "wrap", gap: "8px", minHeight: "56px" }}>
        {bankPlayers.length === 0 ? (
          <div style={{ color: "#999", fontWeight: 700, fontSize: "13px", fontStyle: "italic", padding: "8px 0" }}>
            No players flagged {FLAG_GROUPS.find((g) => g.key === selectedBankGroup)?.label} yet.
          </div>
        ) : (
          bankPlayers.map((p) => {
            const group = FLAG_GROUPS.find((g) => g.key === selectedBankGroup);
            const isSaving = flagSavingId === p.id;
            return (
              <div
                key={p.id}
                style={{
                  display: "flex", flexDirection: "column", gap: "6px",
                  padding: "6px 10px 8px", borderRadius: "8px",
                  border: "2px solid " + group.hex, background: "#fff",
                  opacity: isSaving ? 0.6 : 1,
                }}
              >
                <button
                  type="button"
                  onClick={() => startEntryForBankPlayer(p, group.defaultType)}
                  title={`Plan content for ${p.First || ""} ${p.Last || ""}`.trim()}
                  style={{
                    display: "flex", flexDirection: "column", alignItems: "flex-start",
                    background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left",
                  }}
                >
                  <span style={{ fontWeight: 900, fontSize: "13px", color: BLUE }}>
                    {`${p.First || ""} ${p.Last || ""}`.trim()}
                  </span>
                  <span style={{ fontWeight: 700, fontSize: "11px", color: "#888" }}>
                    {[p.Position, p.School].filter(Boolean).join(" · ") || "—"}
                  </span>
                </button>
                {/* Reassign/clear this player's own Flag — separate click
                    target from the button above, so picking a group above
                    doesn't also open the new-entry form. */}
                <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                  {FLAG_GROUPS.map((g) => (
                    <button
                      key={g.key}
                      type="button"
                      disabled={isSaving}
                      title={`Move to ${g.label}`}
                      onClick={() => handleSetPlayerFlag(p.id, g.key)}
                      style={{
                        width: "16px", height: "16px", borderRadius: "50%", padding: 0,
                        border: "2px solid " + (g.key === p.Flag ? g.hex : "#ddd"),
                        background: g.key === p.Flag ? g.hex : "#fff",
                        cursor: isSaving ? "default" : "pointer",
                      }}
                    />
                  ))}
                  <button
                    type="button"
                    disabled={isSaving}
                    title="Remove flag"
                    onClick={() => handleSetPlayerFlag(p.id, "")}
                    style={{
                      marginLeft: "2px", background: "none", border: "none", color: "#bbb",
                      fontWeight: 900, fontSize: "12px", cursor: isSaving ? "default" : "pointer", padding: 0, lineHeight: 1,
                    }}
                  >
                    ×
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
      </>}
    </div>
    </>
  );
}
