// src/components/talk/TalkFeed.jsx
//
// One Talk feed (see utils/talk.js for the data): Hot / New / Top, a
// composer when the feed is postable, Reddit-style posts with up/down votes
// and one level of replies, Report and Delete. Used by the boards (/talk,
// pages/TalkPage.jsx) and by a player page's Talk tab (player/PlayerTalk.jsx).
//   source: { kind: "player", player }       his thread
//           { kind: "topic" | "nfl", id, name } a board
//           { kind: "players" }               every player thread
//           { kind: "all" }                   everything
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  collection, collectionGroup, query, where, orderBy, limit, startAfter, getDocs, getDoc, addDoc, doc, setDoc,
  deleteDoc, updateDoc, runTransaction, serverTimestamp, increment, Timestamp, writeBatch,
} from "firebase/firestore";
import { db } from "../../firebase";
import { useAuth } from "../../context/AuthContext";
import { containsProfanity } from "../EngagementSection";
import UserAvatar, { useAvatarCatalog } from "../UserAvatar";
import verifiedBadge from "../../assets/verified.png";
import BoardIcon from "./BoardIcon";
import TalkPlayerSearch from "./TalkPlayerSearch";
import {
  TOPIC_BOARDS, NFL_ABBRS, TALK_TAGS, TAG_BY_KEY, TITLE_MAX, BODY_MAX, TAKE_MAX, REPLY_MAX, PAGE, HOT_DAYS, HOT_POOL,
  hotRank, ago, toMs, nextVote, postBoardLink, talkReplyMessage,
} from "../../utils/talk";

const COOLDOWN_MS = 20000;
const BLUE = "#0055a5";

// The collection a postable source writes to.
const postCol = (src) => (src.kind === "player" ? collection(db, "players", src.player.id, "talk")
  : src.kind === "topic" || src.kind === "nfl" ? collection(db, "boards", src.id, "talk") : null);

function feedQuery(src, sort, after) {
  const base = postCol(src) || collectionGroup(db, "talk");
  const filt = src.kind === "players" ? [where("type", "==", "player")] : [];
  if (sort === "hot") {
    const since = Timestamp.fromMillis(Date.now() - HOT_DAYS * 86400000);
    return query(base, ...filt, where("createdAt", ">=", since), orderBy("createdAt", "desc"), limit(HOT_POOL));
  }
  const order = sort === "top" ? orderBy("score", "desc") : orderBy("createdAt", "desc");
  return after ? query(base, ...filt, order, startAfter(after), limit(PAGE)) : query(base, ...filt, order, limit(PAGE));
}

const rowOf = (d) => ({ id: d.id, path: d.ref.path, ...d.data(), up: d.data().up || [], down: d.data().down || [] });

export function useTalkFeed(src, sort, active = true) {
  const { user, profile, login } = useAuth();
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cursor, setCursor] = useState(null);
  const [more, setMore] = useState(false);
  const [shown, setShown] = useState(PAGE); // hot: how much of the pool shows
  const [people, setPeople] = useState({});
  const [replies, setReplies] = useState({});
  const [reported, setReported] = useState(new Set());
  const srcKey = `${src.kind}:${src.id || src.player?.id || ""}`;

  const loadPeople = useCallback(async (uids) => {
    const need = [...new Set(uids.filter(Boolean))];
    if (!need.length) return;
    const snaps = await Promise.all(need.map((u) => getDoc(doc(db, "users", u)).catch(() => null)));
    setPeople((prev) => {
      const next = { ...prev };
      snaps.forEach((s, i) => { if (s?.exists()) next[need[i]] = { name: s.data().username?.trim() || "", verified: !!s.data().verified, avatar: s.data().avatar || null }; });
      return next;
    });
  }, []);

  useEffect(() => {
    if (!active) return undefined;
    let dead = false;
    setLoading(true); setError(""); setPosts([]); setReplies({}); setShown(PAGE); setCursor(null); setMore(false);
    // Development only: window.__TALK_DEMO__ (an array of posts) previews
    // the design without live data. Stripped from production builds.
    if (process.env.NODE_ENV === "development" && typeof window !== "undefined" && Array.isArray(window.__TALK_DEMO__)) {
      const rows = window.__TALK_DEMO__.filter((p) => src.kind === "all" || (src.kind === "players" ? p.type === "player" : src.kind === "player" ? p.board === src.player.id : p.board === src.id))
        .map((p) => ({ up: [], down: [], ...p }));
      setPosts(sort === "hot" ? rows.sort((a, b) => hotRank(b) - hotRank(a)) : sort === "top" ? rows.sort((a, b) => (b.score || 0) - (a.score || 0)) : rows);
      setPeople(window.__TALK_DEMO_PEOPLE__ || {});
      setLoading(false);
      return undefined;
    }
    getDocs(feedQuery(src, sort, null)).then((snap) => {
      if (dead) return;
      let rows = snap.docs.map(rowOf);
      if (sort === "hot") rows = rows.sort((a, b) => hotRank(b) - hotRank(a));
      else { setCursor(snap.docs[snap.docs.length - 1] || null); setMore(snap.docs.length === PAGE); }
      setPosts(rows);
      loadPeople(rows.map((r) => r.uid));
    }).catch((e) => { if (!dead) { console.error("Talk feed error:", e); setError("Couldn't load posts."); } })
      .finally(() => { if (!dead) setLoading(false); });
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcKey, sort, active, loadPeople]);

  const loadMore = async () => {
    if (sort === "hot") { setShown((n) => n + PAGE); return; }
    const snap = await getDocs(feedQuery(src, sort, cursor));
    const rows = snap.docs.map(rowOf);
    setCursor(snap.docs[snap.docs.length - 1] || cursor);
    setMore(snap.docs.length === PAGE);
    setPosts((p) => [...p, ...rows.filter((r) => !p.some((x) => x.path === r.path))]);
    loadPeople(rows.map((r) => r.uid));
  };

  const myName = () => (profile?.username?.trim() || "Anonymous Fan").slice(0, 60);
  const cooldownLeft = () => { try { return Math.max(0, Number(localStorage.getItem("wd_talk_last") || 0) + COOLDOWN_MS - Date.now()); } catch { return 0; } };
  const markPosted = () => { try { localStorage.setItem("wd_talk_last", String(Date.now())); } catch { /* private mode */ } };
  const check = (text, max) => {
    if (!user) { login(); return "Sign in to post."; }
    if (!text.trim()) return "Write something first.";
    if (text.length > max) return `Keep it under ${max} characters.`;
    if (containsProfanity(text)) return "Keep it clean — that word isn't allowed.";
    const wait = cooldownLeft();
    if (wait > 0) return `Slow down — you can post again in ${Math.ceil(wait / 1000)}s.`;
    return "";
  };

  // target: the source to post into (on "all", the board picked in the composer).
  const post = async (target, { title = "", text = "", tag = null }) => {
    const isPlayer = target.kind === "player";
    const err = isPlayer ? check(text, TAKE_MAX) : (check(title, TITLE_MAX) || (text.length > BODY_MAX ? `Keep it under ${BODY_MAX} characters.` : containsProfanity(text) ? "Keep it clean — that word isn't allowed." : ""));
    if (err) throw new Error(err);
    const p = target.player;
    const data = {
      uid: user.uid, authorName: myName(), type: isPlayer ? "player" : target.kind, board: isPlayer ? p.id : target.id,
      boardName: (isPlayer ? `${p.First || ""} ${p.Last || ""}`.trim() : target.name || target.id).slice(0, 80), slug: isPlayer ? (p.Slug || "").slice(0, 120) : "",
      title: isPlayer ? null : title.trim(), text: text.trim(), tag: tag || null, up: [], down: [], score: 0, replyCount: 0, createdAt: serverTimestamp(),
    };
    const ref = await addDoc(postCol(target), data);
    markPosted();
    setPosts((list) => [{ id: ref.id, path: ref.path, ...data, createdAt: new Date() }, ...list]);
    setPeople((pp) => ({ ...pp, [user.uid]: pp[user.uid] || { name: myName(), verified: !!profile?.verified, avatar: profile?.avatar || null } }));
  };

  const vote = async (row, dir, parentPath) => {
    if (!user) { login(); return; }
    const apply = (r) => ({ ...r, ...nextVote(r, user.uid, dir) });
    const set = (fn) => (parentPath
      ? setReplies((m) => ({ ...m, [parentPath]: (m[parentPath] || []).map((r) => (r.path === row.path ? fn(r) : r)) }))
      : setPosts((list) => list.map((r) => (r.path === row.path ? fn(r) : r))));
    const before = row;
    set(apply);
    try {
      await runTransaction(db, async (tx) => {
        const ref = doc(db, row.path);
        const s = await tx.get(ref);
        if (!s.exists()) return;
        const cur = { up: s.data().up || [], down: s.data().down || [] };
        tx.update(ref, nextVote(cur, user.uid, dir));
      });
    } catch (e) { console.error("Talk vote error:", e); set(() => before); }
  };

  const openReplies = async (postPath) => {
    if (replies[postPath]) return;
    const snap = await getDocs(query(collection(db, postPath, "replies"), orderBy("createdAt", "asc")));
    const rows = snap.docs.map(rowOf);
    setReplies((m) => ({ ...m, [postPath]: rows }));
    loadPeople(rows.map((r) => r.uid));
  };

  // A reply on someone else's post also drops a "talkReply" message in
  // their profile's Messages tab (utils/userMessages.js) — written in the
  // same batch, and firestore.rules checks the reply is really this user's
  // and the post really the recipient's.
  const reply = async (post, text) => {
    const postPath = post.path;
    const err = check(text, REPLY_MAX);
    if (err) throw new Error(err);
    await openReplies(postPath);
    const data = { uid: user.uid, authorName: myName(), text: text.trim(), up: [], down: [], score: 0, createdAt: serverTimestamp() };
    const ref = doc(collection(db, postPath, "replies"));
    const batch = writeBatch(db);
    batch.set(ref, data);
    if (post.uid && post.uid !== user.uid) batch.set(doc(collection(db, "userMessages")), talkReplyMessage(post, ref.path, data, user.uid));
    await batch.commit();
    markPosted();
    updateDoc(doc(db, postPath), { replyCount: increment(1) }).catch(() => {});
    setReplies((m) => ({ ...m, [postPath]: [...(m[postPath] || []), { id: ref.id, path: ref.path, ...data, createdAt: new Date() }] }));
    setPosts((list) => list.map((x) => (x.path === postPath ? { ...x, replyCount: (x.replyCount || 0) + 1 } : x)));
  };

  const remove = async (row, parentPath) => {
    if (!window.confirm(parentPath ? "Delete this reply?" : "Delete this post? Its replies go with it.")) return;
    try {
      if (parentPath) {
        await deleteDoc(doc(db, row.path));
        updateDoc(doc(db, parentPath), { replyCount: increment(-1) }).catch(() => {});
        setReplies((m) => ({ ...m, [parentPath]: (m[parentPath] || []).filter((r) => r.path !== row.path) }));
        setPosts((list) => list.map((x) => (x.path === parentPath ? { ...x, replyCount: Math.max(0, (x.replyCount || 0) - 1) } : x)));
      } else {
        const rs = await getDocs(collection(db, row.path, "replies")).catch(() => null);
        if (rs) await Promise.allSettled(rs.docs.map((d) => deleteDoc(d.ref)));
        await deleteDoc(doc(db, row.path));
        setPosts((list) => list.filter((x) => x.path !== row.path));
      }
    } catch (e) { console.error("Talk delete error:", e); alert("Couldn't delete — try again."); }
  };

  const report = async (row, post) => {
    if (!user) { login(); return; }
    if (reported.has(row.path)) return;
    const reason = window.prompt("Report this post? Add a reason (optional):", "");
    if (reason === null) return;
    const id = `${row.path.replace(/\//g, "~")}_${user.uid}`;
    try {
      await setDoc(doc(db, "talkReports", id), {
        reporterUid: user.uid, reporterName: myName(), reason: String(reason).slice(0, 200),
        path: row.path, postPath: post.path, isReply: row.path !== post.path,
        boardName: post.boardName || "", boardLink: postBoardLink(post),
        text: [row.title, row.text].filter(Boolean).join(" — ").slice(0, 2200), authorUid: row.uid || "", authorName: row.authorName || "",
        status: "open", createdAt: serverTimestamp(),
      });
    } catch (e) {
      // A second report from the same person hits the existing doc (no
      // updates allowed) — treat it as already reported.
      if (e?.code !== "permission-denied") { console.error("Talk report error:", e); alert("Couldn't send the report — try again."); return; }
    }
    setReported((s) => new Set(s).add(row.path));
  };

  const visible = sort === "hot" ? posts.slice(0, shown) : posts;
  const hasMore = sort === "hot" ? posts.length > shown : more;
  return { user, profile, login, posts: visible, loading, error, more: hasMore, loadMore, people, replies, openReplies, post, reply, vote, remove, report, reported };
}

// ─── UI ────────────────────────────────────────────────────────────────────
const INK = "#0f172a";
const MUTED = "#64748b";
const LINE = "#e6ebf2";
const card = { background: "#fff", border: `1px solid ${LINE}`, borderRadius: 16, boxShadow: "0 1px 2px rgba(15,23,42,0.04), 0 4px 14px rgba(15,23,42,0.05)" };
const actBtn = { display: "inline-flex", alignItems: "center", gap: 6, background: "none", border: "none", borderRadius: 999, padding: "6px 10px",
  fontWeight: 800, fontSize: 12.5, cursor: "pointer", color: MUTED, fontFamily: "inherit" };

const TALK_CSS = `
.wd-talk-post { transition: box-shadow .18s ease, border-color .18s ease, transform .18s ease; }
.wd-talk-post:hover { border-color: #cfd9e6 !important; box-shadow: 0 2px 4px rgba(15,23,42,0.05), 0 10px 26px rgba(15,23,42,0.09) !important; }
.wd-talk-act:hover { background: #f1f5f9 !important; color: #0f172a !important; }
.wd-talk-vote:hover { background: rgba(15,23,42,0.06) !important; }
@keyframes wdTalkPulse { 0%, 100% { opacity: .55 } 50% { opacity: 1 } }
.wd-talk-skel { animation: wdTalkPulse 1.3s ease-in-out infinite; background: #eef2f7; border-radius: 8px; }
`;

function VoteRail({ row, uid, onVote, small }) {
  const mine = uid && row.up.includes(uid) ? 1 : uid && row.down.includes(uid) ? -1 : 0;
  const UP = "#ea580c", DOWN = "#4f46e5";
  const arrow = (dir) => {
    const on = mine === dir;
    const c = on ? (dir === 1 ? UP : DOWN) : "#94a3b8";
    const sz = small ? 15 : 20;
    return (
      <button type="button" className="wd-talk-vote" onClick={() => onVote(dir)} aria-label={dir === 1 ? "Upvote" : "Downvote"} aria-pressed={on}
        style={{ background: "none", border: "none", padding: small ? 3 : 4, borderRadius: 8, cursor: "pointer", color: c, lineHeight: 0 }}>
        <svg width={sz} height={sz} viewBox="0 0 24 24" aria-hidden="true">
          <path d={dir === 1 ? "M12 3.5l8.5 9.5h-5.2v7.5H8.7V13H3.5z" : "M12 20.5L3.5 11h5.2V3.5h6.6V11h5.2z"} fill={on ? c : "none"} stroke={c} strokeWidth="2" strokeLinejoin="round" />
        </svg>
      </button>
    );
  };
  const score = row.score || 0;
  const color = mine === 1 ? UP : mine === -1 ? DOWN : INK;
  if (small) {
    return (
      <div style={{ display: "inline-flex", alignItems: "center", gap: 1, background: "#f8fafc", borderRadius: 999, padding: "0 4px" }}>
        {arrow(1)}<span style={{ fontWeight: 900, fontSize: 12, color, minWidth: 14, textAlign: "center" }}>{score}</span>{arrow(-1)}
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, flexShrink: 0, width: 46, padding: "12px 0",
      background: "linear-gradient(180deg, #f8fafc, #f1f5f9)", borderRight: `1px solid ${LINE}` }}>
      {arrow(1)}
      <span style={{ fontWeight: 900, fontSize: 15, color, lineHeight: 1.2 }}>{score}</span>
      {arrow(-1)}
    </div>
  );
}

function Author({ t, row, small }) {
  const who = t.people[row.uid] || {};
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
      <UserAvatar avatar={who.avatar} name={who.name || row.authorName} size={small ? 22 : 26} ring="#e2e8f0" ringWidth={1.5} />
      <span style={{ fontWeight: 900, fontSize: small ? 12.5 : 13, color: INK, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{who.name || row.authorName || "Anonymous Fan"}</span>
      {who.verified && <img src={verifiedBadge} alt="Verified" title="Verified" style={{ width: 14, height: 14 }} />}
      <span style={{ fontSize: 12, fontWeight: 700, color: "#94a3b8", whiteSpace: "nowrap" }}>· {ago(toMs(row.createdAt) || Date.now())}</span>
    </span>
  );
}

function BoardChip({ p, cat }) {
  const nfl = p.type === "nfl" ? cat?.nfl?.[String(p.board).toUpperCase()] : null;
  const topic = p.type === "topic" ? TOPIC_BOARDS.find((b) => b.id === p.board) : null;
  const accent = nfl?.Color1 || topic?.accent || "#b45309";
  return (
    <Link to={postBoardLink(p)} style={{ display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none", color: INK, fontWeight: 900, fontSize: 12.5,
      background: `${accent}12`, border: `1px solid ${accent}33`, borderRadius: 999, padding: "3px 10px 3px 4px", maxWidth: "100%" }}>
      <span style={{ width: 20, height: 20, borderRadius: "50%", background: nfl ? "#fff" : accent, color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        {nfl?.Logo1 ? <img src={nfl.Logo1} alt="" style={{ width: 15, height: 15, objectFit: "contain" }} /> : <BoardIcon name={p.type === "player" ? "players" : p.board} size={12} strokeWidth={2.4} />}
      </span>
      <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.boardName}</span>
    </Link>
  );
}

function ReplyBox({ t, onSubmit, placeholder, color }) {
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);
  if (!t.user) return <button type="button" onClick={t.login} style={{ ...actBtn, color, padding: 0 }}>Sign in to reply</button>;
  const go = async () => { setSaving(true); setMsg(""); try { await onSubmit(text); setText(""); } catch (e) { setMsg(e.message || "Couldn't post."); } finally { setSaving(false); } };
  return (
    <div data-noswipe style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
      <UserAvatar avatar={t.profile?.avatar} name={t.profile?.username || "?"} size={26} ring="#e2e8f0" ringWidth={1.5} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <textarea value={text} maxLength={REPLY_MAX} autoFocus rows={2} placeholder={placeholder} onChange={(e) => { setText(e.target.value); setMsg(""); }}
          style={{ width: "100%", boxSizing: "border-box", border: `1.5px solid ${LINE}`, background: "#f8fafc", borderRadius: 12, padding: "9px 11px", fontSize: 14, fontFamily: "Arial, sans-serif", resize: "vertical", outline: "none" }} />
        <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 10, marginTop: 5 }}>
          {msg && <span style={{ fontSize: 12, fontWeight: 700, color: "#c0392b", marginRight: "auto" }}>{msg}</span>}
          <button type="button" onClick={go} disabled={saving || !text.trim()}
            style={{ background: color, color: "#fff", border: "none", borderRadius: 999, padding: "7px 16px", fontWeight: 900, fontSize: 12, cursor: "pointer", opacity: saving || !text.trim() ? 0.5 : 1, fontFamily: "inherit" }}>
            {saving ? "Posting…" : "Reply"}
          </button>
        </div>
      </div>
    </div>
  );
}

function PostCard({ t, p, showBoard, cat, color }) {
  const [open, setOpen] = useState(false);
  const [replying, setReplying] = useState(false);
  const [full, setFull] = useState(false);
  const isAdmin = t.profile?.role === "admin";
  const mine = t.user && t.user.uid === p.uid;
  const count = p.replyCount || 0;
  const list = t.replies[p.path];
  const tag = p.tag && TAG_BY_KEY[p.tag];
  const long = (p.text || "").length > 420;
  const isTake = p.type === "player";
  const toggle = async () => { if (!open) await t.openReplies(p.path); setOpen((o) => !o); };
  return (
    <article className="wd-talk-post" style={{ ...card, display: "flex", overflow: "hidden" }}>
      <VoteRail row={p} uid={t.user?.uid} onVote={(d) => t.vote(p, d)} />
      <div style={{ minWidth: 0, flex: 1, padding: "12px 14px 8px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", rowGap: 6 }}>
          {showBoard && <BoardChip p={p} cat={cat} />}
          <Author t={t} row={p} />
        </div>
        {(p.title || tag) && (
          <div style={{ display: "flex", alignItems: "flex-start", gap: 8, marginTop: 8 }}>
            {p.title && <h3 style={{ margin: 0, fontWeight: 900, fontSize: 18, color: INK, lineHeight: 1.28, overflowWrap: "anywhere", flex: 1 }}>{p.title}</h3>}
            {tag && <span style={{ background: tag.bg, color: "#fff", borderRadius: 6, padding: "3px 8px", fontSize: 10.5, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", whiteSpace: "nowrap", marginTop: p.title ? 2 : 0 }}>{tag.label}</span>}
          </div>
        )}
        {p.text && (
          <div style={{ fontFamily: "Arial, sans-serif", fontSize: isTake ? 16 : 15, fontWeight: isTake ? 700 : 400, color: "#1e293b", lineHeight: 1.55, marginTop: 6, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {long && !full ? `${p.text.slice(0, 400).trimEnd()}…` : p.text}
            {long && <button type="button" onClick={() => setFull((f) => !f)} style={{ ...actBtn, padding: "0 0 0 6px", color }}>{full ? "Show less" : "Read more"}</button>}
          </div>
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 2, marginTop: 8, marginLeft: -10, flexWrap: "wrap" }}>
          <button type="button" className="wd-talk-act" onClick={toggle} style={{ ...actBtn, color: count ? color : MUTED }}>
            <BoardIcon name="comment" size={16} /> {count} {count === 1 ? "Reply" : "Replies"}
          </button>
          <button type="button" className="wd-talk-act" onClick={() => { setReplying((r) => !r); if (!open) toggle(); }} style={actBtn}>
            <BoardIcon name="pen" size={15} /> {replying ? "Cancel" : "Reply"}
          </button>
          {!mine && (
            <button type="button" className="wd-talk-act" onClick={() => t.report(p, p)} style={actBtn} disabled={t.reported.has(p.path)}>
              <BoardIcon name="flag" size={15} /> {t.reported.has(p.path) ? "Reported" : "Report"}
            </button>
          )}
          {(mine || isAdmin) && (
            <button type="button" className="wd-talk-act" onClick={() => t.remove(p)} style={{ ...actBtn, color: "#c0392b" }}>
              <BoardIcon name="trash" size={15} /> Delete
            </button>
          )}
        </div>
        {(open || replying) && (
          <div style={{ margin: "6px 0 8px", padding: "10px 0 2px 14px", borderLeft: `2px solid ${LINE}`, display: "flex", flexDirection: "column", gap: 12 }}>
            {open && list === undefined && <div className="wd-talk-skel" style={{ height: 34 }} />}
            {open && [...(list || [])].sort((a, b) => (b.score || 0) - (a.score || 0) || toMs(a.createdAt) - toMs(b.createdAt)).map((r) => {
              const rMine = t.user && t.user.uid === r.uid;
              return (
                <div key={r.path}>
                  <Author t={t} row={r} small />
                  <div style={{ fontFamily: "Arial, sans-serif", fontSize: 14.5, color: "#1e293b", lineHeight: 1.5, margin: "4px 0 0 28px", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{r.text}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 4, margin: "4px 0 0 24px" }}>
                    <VoteRail row={r} uid={t.user?.uid} onVote={(d) => t.vote(r, d, p.path)} small />
                    {!rMine && <button type="button" className="wd-talk-act" onClick={() => t.report(r, p)} style={{ ...actBtn, fontSize: 11.5 }} disabled={t.reported.has(r.path)}>{t.reported.has(r.path) ? "Reported" : "Report"}</button>}
                    {(rMine || isAdmin) && <button type="button" className="wd-talk-act" onClick={() => t.remove(r, p.path)} style={{ ...actBtn, fontSize: 11.5, color: "#c0392b" }}>Delete</button>}
                  </div>
                </div>
              );
            })}
            {replying && <ReplyBox t={t} color={color} placeholder="Add a reply…" onSubmit={async (text) => { await t.reply(p, text); setOpen(true); setReplying(false); }} />}
          </div>
        )}
      </div>
    </article>
  );
}

function Composer({ t, src, cat, color, playerFirst, isMobile, openSignal }) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [tag, setTag] = useState(null);
  const [boardId, setBoardId] = useState(TOPIC_BOARDS[0].id);
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const isPlayer = src.kind === "player";
  const [open, setOpen] = useState(isPlayer);
  useEffect(() => { if (openSignal) setOpen(true); }, [openSignal]);
  const box = { ...card, padding: isMobile ? 12 : "14px 16px" };
  if (!t.user) {
    return (
      <div style={{ ...box, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div style={{ width: 40, height: 40, borderRadius: 12, background: `${color}14`, color, display: "flex", alignItems: "center", justifyContent: "center" }}><BoardIcon name="general" size={20} /></div>
        <div style={{ flex: 1, minWidth: 160 }}>
          <div style={{ fontWeight: 900, fontSize: 15, color: INK }}>Join the conversation</div>
          <div style={{ fontFamily: "Arial, sans-serif", fontSize: 13, color: MUTED }}>Sign in to post, reply and vote.</div>
        </div>
        <button type="button" onClick={t.login} style={{ background: color, color: "#fff", border: "none", borderRadius: 999, padding: "10px 20px", fontWeight: 900, fontSize: 12.5,
          letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", fontFamily: "inherit" }}>Sign In</button>
      </div>
    );
  }
  if (!open) {
    return (
      <div style={{ ...box, display: "flex", alignItems: "center", gap: 10 }}>
        <UserAvatar avatar={t.profile?.avatar} name={t.profile?.username || "?"} size={38} ring="#e2e8f0" ringWidth={1.5} />
        <button type="button" onClick={() => setOpen(true)} style={{ flex: 1, textAlign: "left", background: "#f8fafc", color: "#94a3b8", border: `1.5px solid ${LINE}`,
          borderRadius: 999, padding: "11px 16px", fontWeight: 700, fontSize: 14, cursor: "text", fontFamily: "Arial, sans-serif" }}>
          Create a post{src.kind === "all" ? "" : ` in ${src.name}`}…
        </button>
        <button type="button" onClick={() => setOpen(true)} aria-label="Create a post" style={{ width: 40, height: 40, borderRadius: "50%", border: "none", background: color, color: "#fff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <BoardIcon name="pen" size={17} />
        </button>
      </div>
    );
  }
  const target = src.kind === "all" ? (() => {
    const topic = TOPIC_BOARDS.find((b) => b.id === boardId);
    if (topic) return { kind: "topic", id: topic.id, name: topic.name };
    const abbr = boardId.toUpperCase(); const n = cat?.nfl?.[abbr];
    return { kind: "nfl", id: boardId, name: n ? `${n.City || ""} ${n.Team || ""}`.trim() : abbr };
  })() : src;
  const max = isPlayer ? TAKE_MAX : BODY_MAX;
  const submit = async () => {
    setSaving(true); setMsg("");
    try {
      await t.post(target, { title, text, tag });
      setTitle(""); setText(""); setTag(null); if (!isPlayer) setOpen(false);
    } catch (e) { setMsg(e.message || "Couldn't post — try again."); } finally { setSaving(false); }
  };
  const ready = isPlayer ? !!text.trim() : !!title.trim();
  const input = { width: "100%", boxSizing: "border-box", border: `1.5px solid ${LINE}`, background: "#f8fafc", borderRadius: 12, padding: "11px 13px", fontSize: 15, fontFamily: "Arial, sans-serif", outline: "none" };
  return (
    <div data-noswipe style={box}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <UserAvatar avatar={t.profile?.avatar} name={t.profile?.username || "?"} size={32} ring="#e2e8f0" ringWidth={1.5} />
        <div style={{ fontWeight: 900, fontSize: 14, color: INK, flex: 1 }}>{isPlayer ? `Your take on ${playerFirst || "him"}` : "Create a post"}</div>
        {src.kind === "all" && (
          <select value={boardId} onChange={(e) => setBoardId(e.target.value)}
            style={{ border: `1.5px solid ${LINE}`, borderRadius: 999, padding: "6px 10px", fontWeight: 800, fontSize: 12.5, fontFamily: "inherit", background: "#fff", color: INK, maxWidth: isMobile ? 150 : 220 }}>
            <optgroup label="Topics">{TOPIC_BOARDS.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</optgroup>
            <optgroup label="NFL Teams">{NFL_ABBRS.map((a) => { const n = cat?.nfl?.[a]; return <option key={a} value={a.toLowerCase()}>{n ? `${n.City} ${n.Team}` : a}</option>; })}</optgroup>
          </select>
        )}
      </div>
      {!isPlayer && <input value={title} maxLength={TITLE_MAX} onChange={(e) => { setTitle(e.target.value); setMsg(""); }} placeholder="Title" style={{ ...input, fontWeight: 800, fontSize: 16, marginBottom: 8 }} />}
      <textarea value={text} maxLength={max} rows={isPlayer ? 3 : 5} onChange={(e) => { setText(e.target.value); setMsg(""); }}
        placeholder={isPlayer ? `What's your take on ${playerFirst || "him"}?` : "Say more (optional)"} style={{ ...input, resize: "vertical", lineHeight: 1.5 }} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {TALK_TAGS.map((g) => {
          const on = tag === g.key;
          return (
            <button key={g.key} type="button" onClick={() => setTag(on ? null : g.key)}
              style={{ border: `1.5px solid ${on ? g.bg : LINE}`, background: on ? g.bg : "#fff", color: on ? "#fff" : "#475569",
                borderRadius: 6, padding: "4px 9px", fontSize: 10.5, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", fontFamily: "inherit" }}>
              {g.label}
            </button>
          );
        })}
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
        {msg && <span style={{ fontSize: 12, fontWeight: 700, color: "#c0392b", marginRight: "auto" }}>{msg}</span>}
        <span style={{ fontSize: 11.5, fontWeight: 800, color: max - text.length < 20 ? "#c0392b" : "#94a3b8" }}>{max - text.length}</span>
        {!isPlayer && <button type="button" onClick={() => setOpen(false)} style={{ ...actBtn, padding: "8px 12px" }}>Cancel</button>}
        <button type="button" onClick={submit} disabled={saving || !ready}
          style={{ background: color, color: "#fff", border: "none", borderRadius: 999, padding: "10px 22px", fontWeight: 900, fontSize: 12.5,
            textTransform: "uppercase", letterSpacing: "0.06em", cursor: saving || !ready ? "default" : "pointer", opacity: saving || !ready ? 0.5 : 1, fontFamily: "inherit" }}>
          {saving ? "Posting…" : "Post"}
        </button>
      </div>
    </div>
  );
}

function Skeleton() {
  return (
    <div style={{ ...card, display: "flex", overflow: "hidden" }}>
      <div style={{ width: 46, background: "#f8fafc", borderRight: `1px solid ${LINE}` }} />
      <div style={{ flex: 1, padding: 14, display: "flex", flexDirection: "column", gap: 9 }}>
        <div className="wd-talk-skel" style={{ width: "40%", height: 14 }} />
        <div className="wd-talk-skel" style={{ width: "85%", height: 18 }} />
        <div className="wd-talk-skel" style={{ width: "65%", height: 14 }} />
      </div>
    </div>
  );
}

export const SORTS = [["hot", "Hot"], ["new", "New"], ["top", "Top"]];

export default function TalkFeed({ src, color = BLUE, isMobile, active = true, sort: sortProp, onSort, emptyText, playerFirst, composeSignal }) {
  const [ownSort, setOwnSort] = useState("hot");
  const sort = sortProp || ownSort;
  const setSort = onSort || setOwnSort;
  const t = useTalkFeed(src, sort, active);
  const cat = useAvatarCatalog(src.kind !== "player");
  const postable = src.kind !== "players";
  const showBoard = src.kind === "all" || src.kind === "players";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <style>{TALK_CSS}</style>
      {postable ? <Composer t={t} src={src} cat={cat} color={color} playerFirst={playerFirst} isMobile={isMobile} openSignal={composeSignal} /> : (
        // Player Threads: find any player → his page's Talk tab (where his
        // thread is posted to). zIndex keeps the results over the posts.
        <div style={{ ...card, padding: "12px 14px", position: "relative", zIndex: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <span style={{ color: "#b45309" }}><BoardIcon name="players" size={20} /></span>
            <span style={{ fontFamily: "Arial, sans-serif", fontSize: 13.5, fontWeight: 700, color: MUTED }}>Every prospect has a thread — find a player to read or post on his.</span>
          </div>
          <TalkPlayerSearch cat={cat} accent="#b45309" isMobile={isMobile} />
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div role="tablist" style={{ display: "inline-flex", background: "#fff", border: `1px solid ${LINE}`, borderRadius: 999, padding: 3, gap: 2 }}>
          {SORTS.map(([k, label]) => {
            const on = sort === k;
            return (
              <button key={k} type="button" role="tab" aria-selected={on} onClick={() => setSort(k)}
                style={{ display: "inline-flex", alignItems: "center", gap: 6, border: "none", background: on ? color : "transparent", color: on ? "#fff" : "#475569",
                  borderRadius: 999, padding: "7px 14px", fontWeight: 900, fontSize: 12, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", fontFamily: "inherit" }}>
                <BoardIcon name={k} size={14} strokeWidth={2.4} /> {label}
              </button>
            );
          })}
        </div>
        {sort === "hot" && <span style={{ fontSize: 11.5, fontWeight: 800, color: "#94a3b8" }}>Last {HOT_DAYS} days</span>}
      </div>
      {t.loading ? (
        <><Skeleton /><Skeleton /><Skeleton /></>
      ) : t.error ? (
        <div style={{ ...card, padding: 22, textAlign: "center", color: "#c0392b", fontWeight: 800, fontSize: 13.5 }}>{t.error}</div>
      ) : t.posts.length === 0 ? (
        <div style={{ ...card, padding: "32px 20px", textAlign: "center" }}>
          <div style={{ width: 56, height: 56, borderRadius: 16, margin: "0 auto 12px", background: `${color}12`, color, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <BoardIcon name={sort === "hot" ? "hot" : "general"} size={28} />
          </div>
          <div style={{ fontWeight: 900, fontSize: 17, color: INK }}>{sort === "hot" ? "Nothing hot right now" : "It's quiet in here"}</div>
          <div style={{ fontFamily: "Arial, sans-serif", fontSize: 13.5, color: MUTED, marginTop: 4 }}>
            {sort === "hot" ? `No posts in the last ${HOT_DAYS} days — try New or Top.` : emptyText || "Be the first to post."}
          </div>
        </div>
      ) : (
        <>
          {t.posts.map((p) => <PostCard key={p.path} t={t} p={p} showBoard={showBoard} cat={cat} color={color} />)}
          {t.more && (
            <button type="button" onClick={t.loadMore} style={{ ...card, padding: 12, fontWeight: 900, fontSize: 12.5, color, textTransform: "uppercase", letterSpacing: "0.08em", cursor: "pointer", fontFamily: "inherit" }}>
              Show more
            </button>
          )}
        </>
      )}
    </div>
  );
}
