import { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from "react";
import UserAvatar from "../components/UserAvatar";
import AvatarPicker from "../components/AvatarPicker";
import { useAuth } from "../context/AuthContext";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { wePickHref } from "../utils/wePickRoutes";
import {
  doc,
  getDoc,
  setDoc,
  collection,
  query,
  where,
  getDocs,
  addDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import verifiedBadge from "../assets/verified.png";
import LoadingSpinner from "../components/LoadingSpinner";
import { fetchNflBranding } from "../utils/draftProfileData";
import { countNewFeed } from "../utils/profileFeed";
import FeedTab from "../components/profileHub/FeedTab";
import FollowingTab from "../components/profileHub/FollowingTab";
import BoardsTab from "../components/profileHub/BoardsTab";
import WePickTab from "../components/profileHub/WePickTab";
import MessagesTab from "../components/profileHub/MessagesTab";
// Profile → Store: /shop + /support links (signed-in only) and order history.
import StoreTab from "../components/profileHub/StoreTab";
// Profile → My Binder: print their own evaluations (components/print/).
import MyBinderTab from "../components/profileHub/MyBinderTab";
import PlusTab from "../components/profileHub/PlusTab";
import { membershipsOpen } from "../utils/membership";
import { canUseBinder } from "../utils/printLayouts";
import { countUnreadMessages } from "../utils/userMessages";
import SiteUpdatesToggle from "../components/SiteUpdatesToggle";
import CreatorSetupForm from "../components/CreatorSetupForm";
import { isCreator } from "../utils/creators";

// The article editor (Tiptap, ~400 KB) loads only for writers who have the
// My Articles section, not on every profile visit.
const ArticlesManager = lazy(() => import("../components/ArticlesManager"));
// The Draft Sim tab's pieces and My Draft Class load when their tab opens.
const SimProfile = lazy(() => import("../components/draftSim/SimProfile"));
const SavedSims = lazy(() => import("../components/draftSim/SavedSims"));
const MyDraftClass = lazy(() => import("./MyDraftClass"));

// The profile hub's tabs (?tab=…, Feed by default): [key, label, phone label].
const HUB_TABS = [
  ["messages", "Messages"], ["boards", "Boards"], ["binder", "My Binder"], ["games", "Games"],
  ["store", "Store"], ["settings", "Settings"],
];
// Messages (user, 2026-12-11): Messages, Friends, Feed and Following as its
// subheadings (?tab=messages&sub=…). Old ?tab=friends / feed / following
// links land on the matching one.
const SOCIAL = [["messages", "Messages"], ["friends", "Friends"], ["feed", "Feed"], ["following", "Following"]];
// Games (user, 2026-12-11): My Draft Class, Draft Sim and We-Pick as its
// subheadings (?tab=games&game=…). Old ?tab=draftclass / sim / wepick links
// land on the matching one.
const GAMES = [["draftclass", "My Draft Class"], ["sim", "Draft Sim"], ["wepick", "We-Pick"]];
// The Beta tab's entries — shown to Sim Beta users and admins.
const BETA_ITEMS = [
  { to: "/sim", icon: "🎮", title: "Football Sim", blurb: "Call plays against live defenses and run full drives in the Football Simulation Lab." },
  { to: "/portalsim", icon: "🔁", title: "Transfer Portal Sim", blurb: "Run a transfer portal cycle — entries, offers, and commitments across every window." },
  { to: "/recruitsim", icon: "📋", title: "Recruit Sim", blurb: "Run a recruiting season — scout 3,000 prospects, manage a board and NIL, and sign a class." },
];
const SIM_VIEWS = [["profile", "Profile"], ["drafts", "My Drafts"]];

const BLUE = "#0055a5";
const GOLD = "#f6a21d";

const bannedWords = [
  "fuck", "shit", "bitch", "tits", "cunt",
  "nigger", "nigga", "faggot", "fucc", "niga",
  "vagina", "penis", "asshole", "retard",
];

// ── Friend codes — same scheme as We-Pick's own Friends tab
// (WePickHub.js), duplicated here rather than imported cross-page (this
// codebase's usual approach for small shared pieces). Excludes 0/O and
// 1/I/L, the pairs people most often misread when a code's read aloud or
// handwritten. ──
const FRIEND_CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function generateFriendCode() {
  let code = "";
  for (let i = 0; i < 6; i++) code += FRIEND_CODE_CHARS[Math.floor(Math.random() * FRIEND_CODE_CHARS.length)];
  return code;
}

// Batch-fetches users/{uid}.username for a list of uids — live current
// name, never trusted from anything denormalized (see GamePage.js's own
// namesByUid for why: a name baked in anywhere else goes stale the moment
// someone changes their display name).
async function fetchNamesByUid(uids) {
  const unique = [...new Set(uids)].filter(Boolean);
  if (unique.length === 0) return {};
  const snaps = await Promise.all(unique.map((uid) => getDoc(doc(db, "users", uid))));
  const map = {};
  snaps.forEach((s, i) => {
    if (s.exists()) {
      const uname = s.data().username?.trim();
      if (uname) map[unique[i]] = uname;
    }
  });
  return map;
}

export default function UserProfile() {
  // saveProfile aliased to syncAuthProfile — AuthContext's own version (not
  // this page's local one below, which does the actual write plus the
  // uniqueness check that one lacks) is what keeps the shared `profile`
  // object other pages read (e.g. WePickHub.js's own display name on a
  // submitted pick) in sync. Without calling it too, a rename here would
  // write correctly to Firestore but the rest of the app would keep
  // showing the old name until a full reload — the app has no other way
  // to know its own cached profile just changed.
  const { user, profile: authProfile, authReady, login, logout, saveProfile: syncAuthProfile } = useAuth();
  const [username, setUsername] = useState("");
  const [displayedUsername, setDisplayedUsername] = useState("");
  const [verified, setVerified] = useState(false);
  // Profile picture (components/UserAvatar.jsx) and its picker.
  const [avatar, setAvatar] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [role, setRole] = useState(null);
  // Football Sim beta access — granted per user from AdminPanel.js's Users
  // section; adds a Sim quick link (/sim, gated by SimRoute.js).
  const [simBeta, setSimBeta] = useState(false);
  // Social handles — verified users only (gated in the render below; see
  // VerifiedNameBadge.js, the shared hover card everywhere a verified name
  // shows, for the read side of these same three fields). Admin can also
  // set these for a user via AdminPanel.js's Users section.
  const [youtube, setYoutube] = useState("");
  const [xHandle, setXHandle] = useState("");
  const [instagram, setInstagram] = useState("");
  const [socialsSaving, setSocialsSaving] = useState(false);
  const [socialsMessage, setSocialsMessage] = useState("");
  const [isMobile, setIsMobile] = useState(() => typeof window !== "undefined" && window.innerWidth < 768);

  const [playerName, setPlayerName] = useState("");
  const [school, setSchool] = useState("");
  const [position, setPosition] = useState("");
  const [requestMsg, setRequestMsg] = useState("");

  const [issueText, setIssueText] = useState("");
  const [issueMsg, setIssueMsg] = useState("");

  const [showRequest, setShowRequest] = useState(false);
  const [showIssue, setShowIssue] = useState(false);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  // Beta testers (and admins) get a Beta tab, just ahead of Settings.
  const hasBeta = simBeta || role === "admin";
  // My Binder: We-Draft Plus members only (utils/printLayouts.js canUseBinder).
  // Plus: right after Feed — the one place We-Draft+ is pitched (preview
  // accounts only until memberships are released, utils/membership.js).
  const showPlus = membershipsOpen(user?.uid);
  // Creators (and admins): a Creator Studio button (by the name) that opens
  // We-Draft+ → Creator (user, 2026-12-11).
  const showCreator = isCreator(authProfile) || role === "admin";
  const tabs = HUB_TABS.slice(0, 1).concat(showPlus ? [["plus", "Plus"]] : [], HUB_TABS.slice(1, -1))
    .filter(([k]) => k !== "binder" || canUseBinder(user?.uid, authProfile))
    .concat(hasBeta ? [["beta", "Beta"]] : [], [HUB_TABS[HUB_TABS.length - 1]])
    .concat(role === "writer" ? [["articles", "My Articles"]] : []);
  const rawTab = params.get("tab");
  const oldGame = GAMES.some(([k]) => k === rawTab) ? rawTab : "";
  const oldSocial = rawTab !== "messages" && SOCIAL.some(([k]) => k === rawTab) ? rawTab : "";
  const tab = oldGame ? "games" : oldSocial ? "messages" : tabs.some(([k]) => k === rawTab) ? rawTab : "messages";
  const game = oldGame || (GAMES.some(([k]) => k === params.get("game")) ? params.get("game") : "draftclass");
  const openGame = (k) => setParams({ tab: "games", game: k }, { replace: true });
  const sub = oldSocial || (SOCIAL.some(([k]) => k === params.get("sub")) ? params.get("sub") : "messages");
  const openSub = (k) => setParams(k === "messages" ? {} : { tab: "messages", sub: k }, { replace: true });
  // Phones: the tab strip scrolls sideways — keep the open tab in view (a
  // link to ?tab=messages lands with Messages showing, not off to the right).
  const tabsEl = useRef(null);
  const showTab = useCallback((el, k) => {
    const b = el?.querySelector(`[data-tab="${k}"]`);
    if (!b) return;
    const left = b.offsetLeft; // the strip is position: relative
    if (left < el.scrollLeft || left + b.offsetWidth > el.scrollLeft + el.clientWidth) el.scrollLeft = Math.max(0, left - 16);
  }, []);
  const tabsRef = useCallback((el) => { tabsEl.current = el; if (el) showTab(el, tab); }, [tab, showTab]);
  useEffect(() => { showTab(tabsEl.current, tab); }, [tab, showTab]);
  const openTab = (k) => {
    setParams(k === "messages" ? {} : { tab: k }, { replace: true });
  };
  const [simView, setSimView] = useState("profile");
  const [branding, setBranding] = useState({});
  useEffect(() => { if (tab === "games" && game === "sim") fetchNflBranding().then(setBranding).catch(() => {}); }, [tab, game]);
  // New feed items since the last visit (utils/profileFeed.js) — the Feed tab's badge.
  const [feedNew, setFeedNew] = useState(0);
  useEffect(() => {
    if (!user) return undefined;
    let live = true;
    countNewFeed(user.uid).then((n) => { if (live) setFeedNew(n); }).catch(() => {});
    return () => { live = false; };
  }, [user]);

  // Unread replies to the user's requests/reports (utils/userMessages.js) —
  // the Messages tab's badge.
  const [unreadMessages, setUnreadMessages] = useState(0);
  useEffect(() => {
    if (!user) return undefined;
    let live = true;
    countUnreadMessages(user.uid).then((n) => { if (live) setUnreadMessages(n); }).catch(() => {});
    return () => { live = false; };
  }, [user]);

  // Pending incoming friend requests — fetched independently of FriendsPanel
  // (which only mounts once the section is expanded) so the "👥 Friends"
  // section header itself can show a badge before it's ever opened, same
  // idea as Navbar.js's own Profile-link badge and We-Pick's Friends-tab
  // badge. Re-fetches whenever the section is toggled closed, catching a
  // count drop from accepting/declining a request while it was open.
  const [pendingFriendRequests, setPendingFriendRequests] = useState(0);
  useEffect(() => {
    if (!user) { setPendingFriendRequests(0); return; }
    let cancelled = false;
    getDocs(query(collection(db, "friendRequests"), where("toUid", "==", user.uid), where("status", "==", "pending")))
      .then((snap) => { if (!cancelled) setPendingFriendRequests(snap.size); })
      .catch((e) => { console.error("Profile pending-requests count error:", e); if (!cancelled) setPendingFriendRequests(0); });
    return () => { cancelled = true; };
  }, [user, tab]);

  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);

  useEffect(() => {
    const fetchProfile = async () => {
      if (!user) return;
      // A failed read still drops the spinner (the hub works off user.uid).
      const snap = await getDoc(doc(db, "users", user.uid)).catch(() => null);
      if (snap?.exists()) {
        const data = snap.data();
        setUsername(data.username || "");
        setDisplayedUsername(data.username || "");
        setVerified(data.verified || false);
        setAvatar(data.avatar || null);
        setRole(data.role || "public");
        setSimBeta(data.simBeta === true);
        setYoutube(data.youtube || "");
        setXHandle(data.x || "");
        setInstagram(data.instagram || "");
      }
      setLoading(false);
    };
    fetchProfile();
  }, [user]);

  const saveProfile = async () => {
    if (!user) return;
    const rawUsername = username.trim();
    const lowerUsername = rawUsername.toLowerCase();
    if (!lowerUsername) { setError("Display name cannot be empty."); return; }
    if (lowerUsername.length < 6) { setError("Display name must be at least 6 characters."); return; }
    if (bannedWords.some((w) => lowerUsername.includes(w.toLowerCase()))) {
      setError("Display name contains inappropriate language."); return;
    }
    const q = query(collection(db, "users"), where("usernameLower", "==", lowerUsername));
    const snap = await getDocs(q);
    if (!snap.empty && snap.docs.some((d) => d.id !== user.uid)) {
      setError("Display name already taken. Please choose another."); return;
    }
    await setDoc(doc(db, "users", user.uid), {
      uid: user.uid, email: user.email,
      username: rawUsername, usernameLower: lowerUsername,
    }, { merge: true });
    setDisplayedUsername(rawUsername);
    // Keeps the shared AuthContext profile (and everywhere else in the app
    // that reads it) in sync with the rename — see this file's own comment
    // on syncAuthProfile above for why this can't just be skipped. A
    // second small write to the same doc/fields, effectively a no-op on
    // top of the one just above.
    await syncAuthProfile(rawUsername);
    setError("");
    alert("Profile updated!");
  };

  // Verified-only — the input fields themselves only render when `verified`
  // is true (see the render below), so this never runs for anyone else in
  // the normal UI flow. Stores whatever was typed as-is (a bare handle, a
  // "@handle", or a pasted full profile URL) — VerifiedNameBadge.js's own
  // toHandle() strips it down to just the handle when building the actual
  // link, so there's no format the user has to get exactly right here.
  const saveSocials = async () => {
    if (!user) return;
    setSocialsSaving(true);
    setSocialsMessage("");
    try {
      await setDoc(doc(db, "users", user.uid), {
        youtube: youtube.trim(), x: xHandle.trim(), instagram: instagram.trim(),
      }, { merge: true });
      setSocialsMessage("Social links saved.");
    } catch (e) {
      console.error("Save socials error:", e);
      setSocialsMessage("Failed to save — try again.");
    } finally {
      setSocialsSaving(false);
    }
  };

  const submitRequest = async () => {
    if (!playerName.trim() || !school.trim() || !position.trim()) {
      setRequestMsg("Please fill out all fields."); return;
    }
    try {
      await addDoc(collection(db, "playerRequests"), {
        playerName: playerName.trim(), school: school.trim(), position: position.trim(),
        requestedBy: user.uid, email: user.email, createdAt: serverTimestamp(),
      });
      setRequestMsg("Player request submitted! We'll reply in your Messages tab.");
      setPlayerName(""); setSchool(""); setPosition("");
    } catch { setRequestMsg("Error submitting request. Try again."); }
  };

  const submitIssue = async () => {
    if (!issueText.trim()) { setIssueMsg("Please enter a message."); return; }
    if (bannedWords.some((w) => issueText.toLowerCase().includes(w.toLowerCase()))) {
      setIssueMsg("Message contains inappropriate language."); return;
    }
    try {
      await addDoc(collection(db, "userReports"), {
        message: issueText.trim(), submittedBy: user.uid,
        email: user.email, createdAt: serverTimestamp(),
      });
      setIssueMsg("Report submitted! Thank you — we'll reply in your Messages tab.");
      setIssueText("");
    } catch { setIssueMsg("Error submitting report. Try again."); }
  };

  // Wait for Firebase to restore the session (a refresh, or a direct visit to
  // /profile) before deciding they're signed out.
  if (!authReady) return <LoadingSpinner label="Loading" size={48} minHeight="calc(60vh / var(--pz, 1))" />;
  if (!user) return (
    <div style={{ maxWidth: 420, margin: isMobile ? "32px 16px" : "60px auto", padding: isMobile ? "28px 20px" : "36px 32px", textAlign: "center", background: "#fff",
      borderRadius: 16, border: "1px solid #e2e8f0", boxShadow: "0 10px 30px rgba(0,40,90,.10)", fontFamily: "'Arial Black', Arial, sans-serif" }}>
      <div style={{ fontSize: 22, fontWeight: 900, color: "#0055a5", textTransform: "uppercase", letterSpacing: "0.04em" }}>Your Profile</div>
      <p style={{ margin: "10px 0 22px", fontSize: 14, fontWeight: 700, color: "#64748b", lineHeight: 1.5, fontFamily: "Arial, sans-serif" }}>
        Sign in to see your feed, boards, followed players and messages.
      </p>
      <button type="button" onClick={login} style={{ width: "100%", padding: "14px", border: "none", borderRadius: 999, background: "#0055a5", color: "#fff",
        fontWeight: 900, fontSize: 15, letterSpacing: "0.08em", textTransform: "uppercase", cursor: "pointer", fontFamily: "inherit" }}>
        Sign In
      </button>
    </div>
  );
  if (loading) return <LoadingSpinner label="Loading" size={48} minHeight="calc(60vh / var(--pz, 1))" />;

  // Settings' collapsible sections (Request a Player, Report an Issue).
  const SectionHeader = ({ label, open, onToggle }) => (
    <button onClick={onToggle} style={{ width: "100%", background: "none", border: "none", cursor: "pointer", padding: "10px 0", display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "4px", fontFamily: "inherit" }}>
      <span style={{ fontSize: "14px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.08em", color: BLUE }}>{label}</span>
      <span style={{ color: BLUE, fontWeight: 900, fontSize: "14px" }}>{open ? "▲" : "▼"}</span>
    </button>
  );

  const inputStyle = {
    width: "100%", border: "2px solid " + BLUE, borderRadius: "6px",
    padding: isMobile ? "12px 12px" : "10px 12px",
    fontSize: isMobile ? "16px" : "14px",
    fontWeight: 600, boxSizing: "border-box", outline: "none",
    marginBottom: "10px", fontFamily: "inherit",
  };

  const btnStyle = (variant) => ({
    width: "100%", borderRadius: "6px",
    padding: isMobile ? "14px" : "11px",
    fontWeight: 900, fontSize: isMobile ? "15px" : "14px",
    textTransform: "uppercase", letterSpacing: "0.08em", cursor: "pointer",
    border: variant === "primary" ? "2px solid " + GOLD : "2px solid " + BLUE,
    backgroundColor: variant === "primary" ? BLUE : variant === "gold" ? GOLD : "#fff",
    color: variant === "secondary" ? BLUE : "#fff",
    marginBottom: "10px",
  });

  const names = (abbr) => (branding[abbr]?.Team ? `${branding[abbr].City || ""} ${branding[abbr].Team}`.trim() : abbr);
  const badge = (n, color = "#c0392b") => !!n && (
    <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 16, height: 16, borderRadius: 8, padding: "0 4px", marginLeft: 6, background: color, color: "#fff", fontSize: 10, fontWeight: 900, letterSpacing: 0, verticalAlign: 2 }}>
      {n > 99 ? "99+" : n}
    </span>
  );
  const card = { background: "#fff", borderRadius: 14, border: "1px solid #e6ebf2", boxShadow: "0 4px 16px rgba(15,27,45,.08)" };
  const initial = (displayedUsername || user.email || "?").trim()[0]?.toUpperCase() || "?";
  const lazyTab = (el) => <Suspense fallback={<LoadingSpinner size={32} minHeight="30vh" />}>{el}</Suspense>;

  let body = null;
  // Subheadings under a tab (Messages, Games): a row of pills.
  const subNav = (label, items, value, onPick, badges = {}) => (
    <div role="tablist" aria-label={label} style={{ display: "flex", gap: 8, marginBottom: 16, overflowX: "auto", scrollbarWidth: "none" }}>
      {items.map(([k, l]) => {
        const on = value === k;
        return (
          <button key={k} role="tab" aria-selected={on} onClick={() => onPick(k)}
            style={{ flexShrink: 0, border: `2px solid ${on ? "#0b2545" : "#d5deea"}`, background: on ? "#0b2545" : "#fff", color: on ? "#fff" : "#0b2545", borderRadius: 999, padding: "7px 16px", fontSize: 12, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", cursor: "pointer", whiteSpace: "nowrap", fontFamily: "inherit" }}>
            {l}{badges[k] ? badge(badges[k]) : null}
          </button>
        );
      })}
    </div>
  );
  if (tab === "messages") {
    const inner = sub === "feed" ? <FeedTab uid={user.uid} isMobile={isMobile} onSeen={() => setFeedNew(0)} />
      : sub === "following" ? <FollowingTab uid={user.uid} isMobile={isMobile} />
      : sub === "friends" ? <div style={{ ...card, padding: isMobile ? 14 : 22 }}><FriendsPanel isMobile={isMobile} /></div>
      : <MessagesTab uid={user.uid} isMobile={isMobile} onSeen={() => setUnreadMessages(0)} />;
    body = <>{subNav("Messages", SOCIAL, sub, openSub, { messages: unreadMessages, friends: pendingFriendRequests, feed: feedNew })}{inner}</>;
  }
  else if (tab === "plus") body = <PlusTab uid={user.uid} profile={authProfile} isMobile={isMobile} />;
  else if (tab === "boards") body = <BoardsTab uid={user.uid} isMobile={isMobile} />;
  else if (tab === "binder") body = <MyBinderTab uid={user.uid} isMobile={isMobile} />;
  else if (tab === "store") body = <StoreTab isMobile={isMobile} />;
  else if (tab === "articles") body = lazyTab(<ArticlesManager />);
  else if (tab === "games") {
    let inner;
    if (game === "draftclass") inner = lazyTab(<MyDraftClass embedded />);
    else if (game === "wepick") inner = <WePickTab uid={user.uid} />;
    else inner = (
      // The Draft Sim page's own Sim Profile and saved drafts, on its dark panel.
      <div style={{ background: "#070d18", borderRadius: 16, padding: isMobile ? 12 : 18 }}>
        <div role="tablist" style={{ display: "flex", gap: 6, marginBottom: 14 }}>
          {SIM_VIEWS.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={simView === k} onClick={() => setSimView(k)} style={{ border: `1px solid ${simView === k ? GOLD : "#2a3a58"}`, background: simView === k ? GOLD : "#121c2f", color: simView === k ? "#0b2545" : "#fff", borderRadius: 999, padding: "6px 14px", fontSize: 11, fontWeight: 900, letterSpacing: "0.06em", cursor: "pointer", fontFamily: "inherit" }}>{label.toUpperCase()}</button>
          ))}
          <Link to="/draftsim" style={{ marginLeft: "auto", alignSelf: "center", color: GOLD, fontSize: 12, fontWeight: 900, textDecoration: "none" }}>Run a sim →</Link>
        </div>
        {lazyTab(simView === "drafts" ? <SavedSims branding={branding} isMobile={isMobile} /> : <SimProfile branding={branding} names={names} isMobile={isMobile} />)}
      </div>
    );
    body = <>{subNav("Games", GAMES, game, openGame)}{inner}</>;
  } else if (tab === "beta") {
    // Everything behind Sim Beta access (users/{uid}.simBeta, granted from
    // AdminPanel.js's Users table) — see SimRoute.js's canUseSim.
    body = (
      <div>
        <div style={{ color: GOLD, fontSize: 12, fontWeight: 900, letterSpacing: "0.16em", marginBottom: 4 }}>BETA ACCESS</div>
        <div style={{ color: "#555", fontSize: 13, fontWeight: 700, fontFamily: "Arial, sans-serif", marginBottom: 14 }}>
          Early looks at what we&apos;re building. Expect rough edges — tell us what you think in Settings → Report an Issue.
        </div>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fill, minmax(300px, 1fr))", gap: 14 }}>
          {BETA_ITEMS.map((b) => (
            <Link key={b.to} to={b.to} style={{ ...card, display: "flex", flexDirection: "column", gap: 8, padding: isMobile ? 16 : 20, textDecoration: "none", color: "#0f1b2d" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 26 }} aria-hidden="true">{b.icon}</span>
                <span style={{ fontSize: 17, fontWeight: 900 }}>{b.title}</span>
              </div>
              <div style={{ fontSize: 13, color: "#555", fontFamily: "Arial, sans-serif", lineHeight: 1.45, flex: 1 }}>{b.blurb}</div>
              <div style={{ color: BLUE, fontSize: 13, fontWeight: 900 }}>Open {b.title} →</div>
            </Link>
          ))}
        </div>
      </div>
    );
  } else if (tab === "settings") {
    body = (
      <div style={{ ...card, padding: isMobile ? 16 : 24, maxWidth: 560 }}>
          {/* Email */}
          <div style={{ marginBottom: "18px" }}>
            <div style={{ fontSize: "11px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: "#999", marginBottom: "4px" }}>Account Email</div>
            <div style={{ fontSize: "14px", fontWeight: 700, color: "#555", padding: "10px 12px", border: "2px solid #eee", borderRadius: "6px", backgroundColor: "#fafafa", wordBreak: "break-all" }}>
              {user.email}
            </div>
          </div>

          {/* Profile Picture */}
          <div style={{ marginBottom: "18px" }}>
            <div style={{ fontSize: "11px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: BLUE, marginBottom: "6px" }}>Profile Picture</div>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <UserAvatar avatar={avatar} name={initial} size={48} ring="#e2e8f0" ringWidth={2} />
              <button onClick={() => setPickerOpen(true)} style={{ ...btnStyle("secondary"), width: "auto", marginBottom: 0, padding: isMobile ? "10px 16px" : "8px 16px" }}>
                {avatar ? "Change" : "Choose a Picture"}
              </button>
            </div>
            <div style={{ fontSize: "11px", fontWeight: 700, color: "#999", marginTop: "6px" }}>Any NFL or college logo (light or dark), or the We-Draft.com badge.</div>
          </div>

          {/* Display Name */}
          <div style={{ marginBottom: "18px" }}>
            <div style={{ fontSize: "11px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: BLUE, marginBottom: "4px" }}>Display Name</div>
            <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} style={inputStyle} placeholder="Enter display name" />
            {error && <p style={{ color: "red", fontSize: "12px", fontWeight: 700, marginBottom: "8px", marginTop: "-6px" }}>{error}</p>}
            <button onClick={saveProfile} style={btnStyle("primary")}>Save Display Name</button>
          </div>

          {/* My Feed — site updates on or off (utils/siteUpdates.js). */}
          <SiteUpdatesToggle />

          {/* Social Links — verified users only. Shown anywhere this
              person's name appears (We-Pick, evaluations, comments/picks)
              via the hover card in VerifiedNameBadge.js, which reads these
              same three fields. */}
          {/* Creators: socials, color scheme and shirt (CreatorSetupForm).
              Name and picture are their normal username and profile
              picture, set above like everyone's (user, 2026-12-11). */}
          {isCreator(authProfile) && (
            <div style={{ marginBottom: "18px" }}>
              <div style={{ fontSize: "11px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: BLUE, marginBottom: "8px" }}>
                Creator: socials &amp; colors
              </div>
              <CreatorSetupForm />
            </div>
          )}
          {verified && !isCreator(authProfile) && (
            <div style={{ marginBottom: "18px" }}>
              <div style={{ fontSize: "11px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: BLUE, marginBottom: "4px" }}>
                Social Links
              </div>
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#999", marginBottom: "8px" }}>
                Shown on a hover card wherever your verified name appears — leave any blank to hide it.
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <input type="text" value={youtube} onChange={(e) => setYoutube(e.target.value)} style={inputStyle} placeholder="▶ YouTube handle" />
                <input type="text" value={xHandle} onChange={(e) => setXHandle(e.target.value)} style={inputStyle} placeholder="𝕏 X handle" />
                <input type="text" value={instagram} onChange={(e) => setInstagram(e.target.value)} style={inputStyle} placeholder="📷 Instagram handle" />
              </div>
              {socialsMessage && (
                <p style={{ color: socialsMessage.startsWith("Failed") ? "red" : "#2e7d32", fontSize: "12px", fontWeight: 700, marginBottom: "8px" }}>
                  {socialsMessage}
                </p>
              )}
              <button onClick={saveSocials} disabled={socialsSaving} style={btnStyle("primary")}>
                {socialsSaving ? "Saving..." : "Save Social Links"}
              </button>
            </div>
          )}

          <div style={{ height: "1px", backgroundColor: "#eee", margin: "4px 0 16px" }} />


          <div style={{ height: "1px", backgroundColor: "#eee", margin: "4px 0 16px" }} />
          {/* Request a Player */}
          <div style={{ marginBottom: "18px" }}>
            <SectionHeader label="Request a Player" open={showRequest} onToggle={() => setShowRequest((p) => !p)} />
            {showRequest && (
              <div style={{ marginTop: "12px" }}>
                <input type="text" value={playerName} onChange={(e) => setPlayerName(e.target.value)} style={inputStyle} placeholder="Player Name" />
                <input type="text" value={school} onChange={(e) => setSchool(e.target.value)} style={inputStyle} placeholder="School" />
                <input type="text" value={position} onChange={(e) => setPosition(e.target.value)} style={inputStyle} placeholder="Position" />
                {requestMsg && <p style={{ fontSize: "12px", fontWeight: 700, marginBottom: "8px", color: requestMsg.startsWith("Player request") ? "green" : "red" }}>{requestMsg}</p>}
                <button onClick={submitRequest} style={btnStyle("primary")}>Submit Request</button>
              </div>
            )}
          </div>

          {/* Report an Issue */}
          <div>
            <SectionHeader label="Report an Issue / Suggestion" open={showIssue} onToggle={() => setShowIssue((p) => !p)} />
            {showIssue && (
              <div style={{ marginTop: "12px" }}>
                <textarea value={issueText} onChange={(e) => setIssueText(e.target.value)} style={{ ...inputStyle, height: "110px", resize: "vertical", marginBottom: "10px" }} placeholder="Describe the issue or suggestion..." />
                {issueMsg && <p style={{ fontSize: "12px", fontWeight: 700, marginBottom: "8px", color: issueMsg.startsWith("Report submitted") ? "green" : "red" }}>{issueMsg}</p>}
                <button onClick={submitIssue} style={btnStyle("primary")}>Submit Report</button>
              </div>
            )}
          </div>


          <div style={{ height: "1px", backgroundColor: "#eee", margin: "18px 0 16px" }} />
          <button onClick={logout} style={btnStyle("secondary")}>Log Out</button>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1120, margin: "0 auto", padding: isMobile ? "12px 12px 60px" : "24px 20px 60px", fontFamily: "'Arial Black', Arial, sans-serif" }}>
      {/* Header: who you are, then the hub's tabs. */}
      <div style={{ position: "relative", overflow: "hidden", borderRadius: 18, background: "linear-gradient(120deg, #062a55 0%, #0055a5 70%, #1f74c8 100%)", color: "#fff", padding: isMobile ? "18px 16px 0" : "22px 26px 0", boxShadow: "0 10px 30px rgba(0,40,90,.18)" }}>
        <span aria-hidden="true" style={{ position: "absolute", right: -10, top: 6, font: "italic 900 92px/1 Arial, sans-serif", color: "rgba(255,255,255,.06)", pointerEvents: "none", whiteSpace: "nowrap" }}>We-Draft.com</span>
        <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 16 }}>
          {/* Tap the picture to change it. */}
          <button type="button" onClick={() => setPickerOpen(true)} title="Change profile picture" aria-label="Change profile picture"
            style={{ position: "relative", padding: 0, border: "none", background: "none", cursor: "pointer", flexShrink: 0 }}>
            <UserAvatar avatar={avatar} name={initial} size={isMobile ? 54 : 64} ringWidth={3} />
            <span aria-hidden="true" style={{ position: "absolute", right: -2, bottom: -2, width: 22, height: 22, borderRadius: "50%", background: GOLD, border: "2px solid #fff",
              display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#0b2545" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
            </span>
          </button>
          <AvatarPicker open={pickerOpen} onClose={() => setPickerOpen(false)} current={avatar} name={displayedUsername || user.email} onSaved={setAvatar} isMobile={isMobile} />
          <div style={{ minWidth: 0, flex: 1 }}>
            {/* One line: a long name gets a smaller size on phones, then an ellipsis — never broken mid-word. */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: isMobile ? ((displayedUsername || user.email || "").length > 14 ? 18 : 22) : 26, fontWeight: 900, lineHeight: 1.15 }}>
              <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{displayedUsername || user.email}</span>
              {verified && <img src={verifiedBadge} alt="Verified" style={{ width: 20, height: 20, flexShrink: 0 }} />}
            </div>
            <div style={{ marginTop: 4, fontSize: 13, fontWeight: 700, color: "rgba(255,255,255,.75)", fontFamily: "Arial, sans-serif", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user.email}</div>
          </div>
          {showCreator && (
            <button onClick={() => navigate("/plus?mode=creator")} style={{ flexShrink: 0, background: "rgba(246,162,29,.14)", color: GOLD, border: `2px solid ${GOLD}`, borderRadius: 999, padding: "6px 14px", fontWeight: 900, fontSize: 11, letterSpacing: "0.08em", cursor: "pointer", whiteSpace: "nowrap" }}>CREATOR STUDIO</button>
          )}
          {role === "admin" && (
            <button onClick={() => { window.location.href = "/admin"; }} style={{ flexShrink: 0, background: GOLD, color: "#0b2545", border: "none", borderRadius: 999, padding: "8px 14px", fontWeight: 900, fontSize: 11, letterSpacing: "0.08em", cursor: "pointer" }}>ADMIN</button>
          )}
        </div>
        <div role="tablist" ref={tabsRef} className="wd-hub-tabs" style={{ position: "relative", display: "flex", gap: isMobile ? 20 : 26, marginTop: 18, overflowX: "auto", scrollbarWidth: "none" }}>
          {tabs.map(([k, label]) => {
            const on = tab === k;
            // Plus stands out: a gold pill, filled when open.
            if (k === "plus") return (
              <button key={k} role="tab" data-tab={k} aria-selected={on} onClick={() => openTab(k)} style={{ flexShrink: 0, alignSelf: "center", background: on ? GOLD : "rgba(246,162,29,.14)", border: `2px solid ${GOLD}`, borderRadius: 999, padding: "5px 14px 4px", color: on ? "#0b2545" : GOLD, fontSize: 13, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", cursor: "pointer", whiteSpace: "nowrap", fontFamily: "inherit" }}>
                + Plus
              </button>
            );
            return (
              <button key={k} role="tab" data-tab={k} aria-selected={on} onClick={() => openTab(k)} style={{ flexShrink: 0, background: "none", border: "none", borderBottom: `3px solid ${on ? GOLD : "transparent"}`, padding: "10px 0 9px", color: on ? "#fff" : "rgba(255,255,255,.65)", fontSize: 13, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", cursor: "pointer", whiteSpace: "nowrap", fontFamily: "inherit" }}>
                {label}
                {k === "messages" && badge((unreadMessages || 0) + (pendingFriendRequests || 0) + (feedNew || 0))}
              </button>
            );
          })}
        </div>
        <style>{".wd-hub-tabs::-webkit-scrollbar { display: none; }"}</style>
      </div>
      <div style={{ marginTop: 22 }}>{body}</div>
    </div>
  );
}

// ── Friends — friend code (own + add-by-code), pending requests, and the
// resulting friend list. Same functionality/data (friendRequests,
// friendships, users/{uid}.friendCode — see firestore.rules) as We-Pick's
// own Friends tab (WePickHub.js), duplicated here rather than imported
// cross-page and reskinned for this page's light card look instead of
// We-Pick's dark theme. Always rendered signed-in — UserProfile itself
// already gates the whole page on that before this ever mounts — so
// there's no separate "sign in first" state to handle here. ──
function FriendsPanel({ isMobile }) {
  const { user } = useAuth();
  const [friendCode, setFriendCode] = useState("");
  const [codeLoading, setCodeLoading] = useState(true);
  const [codeCopied, setCodeCopied] = useState(false);

  const [inputCode, setInputCode] = useState("");
  const [addSaving, setAddSaving] = useState(false);
  const [addMessage, setAddMessage] = useState("");

  const [incoming, setIncoming] = useState([]);
  const [outgoing, setOutgoing] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [respondingId, setRespondingId] = useState(null);

  const [friends, setFriends] = useState([]);
  const [friendsLoading, setFriendsLoading] = useState(true);
  const [removingUid, setRemovingUid] = useState(null);

  // Recommendations — same logic as We-Pick's own Friends tab
  // (WePickHub.js's FriendsSection): people who share at least one mutual
  // friend but aren't a friend or pending request yet, ranked by mutual
  // count. rawRecommendations only re-fetches when your own friend list
  // changes; the outgoing/incoming exclusion is cheap reactive filtering on
  // top of it.
  const [rawRecommendations, setRawRecommendations] = useState([]);
  const [recsLoading, setRecsLoading] = useState(false);
  const [visibleRecsCount, setVisibleRecsCount] = useState(3);
  const [sendingRecUid, setSendingRecUid] = useState(null);

  // Own friend code — generated once and saved the first time this panel
  // is opened without one on file yet. Retries (up to 8x, vanishingly
  // unlikely to ever need more than one) on the rare chance a freshly
  // generated code collides with one that's already taken.
  useEffect(() => {
    if (!user) { setCodeLoading(false); return; }
    let cancelled = false;
    const ensureCode = async () => {
      setCodeLoading(true);
      try {
        const ownSnap = await getDoc(doc(db, "users", user.uid));
        const existing = ownSnap.exists() ? ownSnap.data().friendCode : null;
        if (existing) {
          if (!cancelled) setFriendCode(existing);
          return;
        }
        let candidate = "";
        for (let attempt = 0; attempt < 8; attempt++) {
          candidate = generateFriendCode();
          const dupeSnap = await getDocs(query(collection(db, "users"), where("friendCode", "==", candidate)));
          if (dupeSnap.empty) break;
        }
        await setDoc(doc(db, "users", user.uid), { friendCode: candidate }, { merge: true });
        if (!cancelled) setFriendCode(candidate);
      } catch (e) {
        console.error("Friend code fetch/generate error:", e);
      } finally {
        if (!cancelled) setCodeLoading(false);
      }
    };
    ensureCode();
    return () => { cancelled = true; };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    const loadRequests = async () => {
      setRequestsLoading(true);
      try {
        const [inSnap, outSnap] = await Promise.all([
          getDocs(query(collection(db, "friendRequests"), where("toUid", "==", user.uid), where("status", "==", "pending"))),
          getDocs(query(collection(db, "friendRequests"), where("fromUid", "==", user.uid), where("status", "==", "pending"))),
        ]);
        const inRows = inSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const outRows = outSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const nameMap = await fetchNamesByUid([...inRows.map((r) => r.fromUid), ...outRows.map((r) => r.toUid)]);
        if (cancelled) return;
        setIncoming(inRows.map((r) => ({ ...r, name: nameMap[r.fromUid] || "Anonymous Fan" })));
        setOutgoing(outRows.map((r) => ({ ...r, name: nameMap[r.toUid] || "Anonymous Fan" })));
      } catch (e) {
        console.error("Friend requests fetch error:", e);
        if (!cancelled) { setIncoming([]); setOutgoing([]); }
      } finally {
        if (!cancelled) setRequestsLoading(false);
      }
    };

    const loadFriends = async () => {
      setFriendsLoading(true);
      try {
        const snap = await getDocs(query(collection(db, "friendships"), where("uids", "array-contains", user.uid)));
        const rows = snap.docs
          .map((d) => ({ id: d.id, uid: (d.data().uids || []).find((u) => u !== user.uid) }))
          .filter((r) => r.uid);
        const nameMap = await fetchNamesByUid(rows.map((r) => r.uid));
        if (cancelled) return;
        setFriends(rows.map((r) => ({ ...r, name: nameMap[r.uid] || "Anonymous Fan" })).sort((a, b) => a.name.localeCompare(b.name)));
      } catch (e) {
        console.error("Friends fetch error:", e);
        if (!cancelled) setFriends([]);
      } finally {
        if (!cancelled) setFriendsLoading(false);
      }
    };

    loadRequests();
    loadFriends();
    return () => { cancelled = true; };
  }, [user]);

  // Friend-of-friend recommendations — for each of your friends, read
  // *their* friendships (any signed-in user can now read any friendship
  // doc — see firestore.rules' own comment) and tally how many of your
  // friends also have each third person as a friend.
  useEffect(() => {
    if (!user || friends.length === 0) { setRawRecommendations([]); return; }
    let cancelled = false;
    const computeRecommendations = async () => {
      setRecsLoading(true);
      try {
        const friendUids = friends.map((f) => f.uid);
        const friendUidSet = new Set(friendUids);
        const snaps = await Promise.all(
          friendUids.map((fid) => getDocs(query(collection(db, "friendships"), where("uids", "array-contains", fid))))
        );
        const mutualCounts = new Map(); // candidateUid -> count
        snaps.forEach((snap, i) => {
          const fid = friendUids[i];
          snap.docs.forEach((d) => {
            const pair = d.data().uids || [];
            const other = pair.find((u) => u !== fid);
            if (!other || other === user.uid || friendUidSet.has(other)) return;
            mutualCounts.set(other, (mutualCounts.get(other) || 0) + 1);
          });
        });
        const candidateUids = [...mutualCounts.keys()];
        if (candidateUids.length === 0) { if (!cancelled) setRawRecommendations([]); return; }
        const nameMap = await fetchNamesByUid(candidateUids);
        const list = candidateUids
          .map((uid) => ({ uid, mutualCount: mutualCounts.get(uid), name: nameMap[uid] || "Anonymous Fan" }))
          .sort((a, b) => b.mutualCount - a.mutualCount || a.name.localeCompare(b.name));
        if (!cancelled) setRawRecommendations(list);
      } catch (e) {
        console.error("Friend recommendations fetch error:", e);
        if (!cancelled) setRawRecommendations([]);
      } finally {
        if (!cancelled) setRecsLoading(false);
      }
    };
    computeRecommendations();
    return () => { cancelled = true; };
  }, [user, friends]);

  const recommendations = useMemo(
    () => rawRecommendations.filter((r) => !outgoing.some((o) => o.toUid === r.uid) && !incoming.some((i) => i.fromUid === r.uid)),
    [rawRecommendations, outgoing, incoming]
  );

  const handleSendRequestToRecommendation = async (targetUid, targetName) => {
    setSendingRecUid(targetUid);
    try {
      const payload = { fromUid: user.uid, toUid: targetUid, status: "pending", createdAt: serverTimestamp() };
      const ref = await addDoc(collection(db, "friendRequests"), payload);
      setOutgoing((prev) => [...prev, { id: ref.id, ...payload, name: targetName }]);
    } catch (e) {
      console.error("Send request (from recommendation) error:", e);
      alert("Failed to send request — try again.");
    } finally {
      setSendingRecUid(null);
    }
  };

  const handleSendRequest = async () => {
    const code = inputCode.trim().toUpperCase();
    if (!code) { setAddMessage("Enter a friend code first."); return; }
    setAddSaving(true);
    setAddMessage("");
    try {
      const targetSnap = await getDocs(query(collection(db, "users"), where("friendCode", "==", code)));
      if (targetSnap.empty) { setAddMessage("No one has that code — double check it."); return; }
      const targetDoc = targetSnap.docs[0];
      const targetUid = targetDoc.id;
      if (targetUid === user.uid) { setAddMessage("That's your own code."); return; }
      if (friends.some((f) => f.uid === targetUid)) { setAddMessage("You're already friends."); return; }
      if (outgoing.some((r) => r.toUid === targetUid)) { setAddMessage("Request already sent — waiting on them."); return; }
      if (incoming.some((r) => r.fromUid === targetUid)) { setAddMessage("They already sent you a request — accept it below instead."); return; }
      const payload = { fromUid: user.uid, toUid: targetUid, status: "pending", createdAt: serverTimestamp() };
      const ref = await addDoc(collection(db, "friendRequests"), payload);
      const targetName = targetDoc.data().username?.trim() || "Anonymous Fan";
      setOutgoing((prev) => [...prev, { id: ref.id, ...payload, name: targetName }]);
      setInputCode("");
      setAddMessage(`Request sent to ${targetName}.`);
    } catch (e) {
      console.error("Send friend request error:", e);
      setAddMessage("Failed to send — try again.");
    } finally {
      setAddSaving(false);
    }
  };

  // Shared by both "Decline" (on an incoming request) and "Cancel" (on an
  // outgoing one) — deleting is allowed for either side of a request.
  const handleRemoveRequest = async (requestId, setList) => {
    try {
      await deleteDoc(doc(db, "friendRequests", requestId));
      setList((prev) => prev.filter((r) => r.id !== requestId));
    } catch (e) {
      console.error("Cancel/decline request error:", e);
      alert("Failed to update — check console.");
    }
  };

  const handleAcceptRequest = async (request) => {
    setRespondingId(request.id);
    try {
      const friendshipRef = doc(collection(db, "friendships"));
      const batch = writeBatch(db);
      batch.set(friendshipRef, { uids: [request.fromUid, user.uid], requestId: request.id, createdAt: serverTimestamp() });
      batch.delete(doc(db, "friendRequests", request.id));
      await batch.commit();
      setIncoming((prev) => prev.filter((r) => r.id !== request.id));
      setFriends((prev) => [...prev, { id: friendshipRef.id, uid: request.fromUid, name: request.name }].sort((a, b) => a.name.localeCompare(b.name)));
    } catch (e) {
      console.error("Accept friend request error:", e);
      alert("Failed to accept — check console.");
    } finally {
      setRespondingId(null);
    }
  };

  const handleRemoveFriend = async (friend) => {
    if (!window.confirm(`Remove ${friend.name} from your friends?`)) return;
    setRemovingUid(friend.uid);
    try {
      await deleteDoc(doc(db, "friendships", friend.id));
      setFriends((prev) => prev.filter((f) => f.uid !== friend.uid));
    } catch (e) {
      console.error("Remove friend error:", e);
      alert("Failed to remove — check console.");
    } finally {
      setRemovingUid(null);
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(friendCode);
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 1500);
    } catch (e) {
      console.error("Copy friend code error:", e);
    }
  };

  const codeInputStyle = {
    flex: "1 1 140px", border: "2px solid " + BLUE, borderRadius: "6px",
    padding: isMobile ? "12px 12px" : "10px 12px", fontSize: isMobile ? "16px" : "14px",
    fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", fontFamily: "'Courier New', monospace",
    boxSizing: "border-box", outline: "none",
  };

  return (
    <div style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "16px" }}>
      {/* Your Friend Code */}
      <div style={{ border: "2px solid " + GOLD, borderRadius: "8px", padding: "14px 16px", textAlign: "center" }}>
        <div style={{ fontSize: "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: "6px" }}>
          Your Friend Code
        </div>
        {codeLoading ? (
          <LoadingSpinner label="Loading" size={20} minHeight="34px" />
        ) : (
          <>
            <div style={{ fontSize: "26px", fontWeight: 900, color: BLUE, letterSpacing: "0.12em", fontFamily: "'Courier New', monospace" }}>
              {friendCode}
            </div>
            <button
              onClick={handleCopyCode}
              style={{ marginTop: "8px", background: "none", border: "2px solid " + BLUE, borderRadius: "6px", color: BLUE, fontWeight: 900, fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.05em", padding: "6px 14px", cursor: "pointer" }}
            >
              {codeCopied ? "Copied!" : "Copy Code"}
            </button>
          </>
        )}
      </div>

      {/* Add a Friend */}
      <div>
        <div style={{ fontSize: "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: "6px" }}>
          Add A Friend
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <input
            value={inputCode}
            onChange={(e) => { setInputCode(e.target.value.toUpperCase()); setAddMessage(""); }}
            onKeyDown={(e) => { if (e.key === "Enter") handleSendRequest(); }}
            placeholder="Enter code..."
            maxLength={6}
            style={codeInputStyle}
          />
          <button
            onClick={handleSendRequest}
            disabled={addSaving || !inputCode.trim()}
            style={{
              background: BLUE, color: "#fff", border: "2px solid " + GOLD, borderRadius: "6px",
              padding: isMobile ? "12px 18px" : "10px 18px", fontWeight: 900, fontSize: "13px",
              textTransform: "uppercase", letterSpacing: "0.04em",
              cursor: addSaving || !inputCode.trim() ? "default" : "pointer", opacity: addSaving || !inputCode.trim() ? 0.6 : 1,
            }}
          >
            {addSaving ? "Sending..." : "Send"}
          </button>
        </div>
        {addMessage && (
          <p style={{ fontSize: "12px", fontWeight: 700, marginTop: "6px", color: addMessage.startsWith("Request sent") ? "green" : "red" }}>
            {addMessage}
          </p>
        )}
      </div>

      {/* Requests — incoming needs a response, outgoing is just "sent". */}
      {!requestsLoading && (incoming.length > 0 || outgoing.length > 0) && (
        <div>
          <div style={{ fontSize: "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: "6px" }}>
            Friend Requests
          </div>
          <div style={{ border: "2px solid #eee", borderRadius: "8px", overflow: "hidden" }}>
            {incoming.map((r) => (
              <div key={r.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", padding: "10px 14px", borderBottom: "1px solid #f0f0f0", background: "#fff8e6" }}>
                <div style={{ fontSize: "13px", fontWeight: 800, color: "#333" }}>{r.name}</div>
                <div style={{ display: "flex", gap: "6px" }}>
                  <button
                    onClick={() => handleAcceptRequest(r)}
                    disabled={respondingId === r.id}
                    style={{ background: "#2e7d32", color: "#fff", border: "none", borderRadius: "5px", padding: "5px 12px", fontWeight: 900, fontSize: "10px", textTransform: "uppercase", cursor: respondingId === r.id ? "default" : "pointer" }}
                  >
                    {respondingId === r.id ? "…" : "Accept"}
                  </button>
                  <button
                    onClick={() => handleRemoveRequest(r.id, setIncoming)}
                    style={{ background: "#fff", color: "#999", border: "2px solid #ddd", borderRadius: "5px", padding: "5px 12px", fontWeight: 900, fontSize: "10px", textTransform: "uppercase", cursor: "pointer" }}
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
            {outgoing.map((r) => (
              <div key={r.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", padding: "10px 14px", borderBottom: "1px solid #f0f0f0" }}>
                <div style={{ fontSize: "13px", fontWeight: 800, color: "#888" }}>
                  {r.name} <span style={{ fontSize: "10px", fontWeight: 700, color: "#bbb", textTransform: "uppercase" }}>· Pending</span>
                </div>
                <button
                  onClick={() => handleRemoveRequest(r.id, setOutgoing)}
                  style={{ background: "#fff", color: "#999", border: "2px solid #ddd", borderRadius: "5px", padding: "5px 12px", fontWeight: 900, fontSize: "10px", textTransform: "uppercase", cursor: "pointer" }}
                >
                  Cancel
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* People You May Know — same feature as We-Pick's own Friends tab,
          reskinned light. 3 at a time, "View More" reveals the rest. */}
      {!recsLoading && recommendations.length > 0 && (
        <div>
          <div style={{ fontSize: "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: "6px" }}>
            🤝 People You May Know
          </div>
          <div style={{ border: "2px solid #eee", borderRadius: "8px", overflow: "hidden" }}>
            {recommendations.slice(0, visibleRecsCount).map((r) => (
              <div key={r.uid} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", padding: "10px 14px", borderBottom: "1px solid #f0f0f0" }}>
                <div>
                  <div style={{ fontSize: "13px", fontWeight: 800, color: "#333" }}>{r.name}</div>
                  <div style={{ fontSize: "11px", fontWeight: 700, color: "#999" }}>
                    {r.mutualCount} mutual friend{r.mutualCount !== 1 ? "s" : ""}
                  </div>
                </div>
                <button
                  onClick={() => handleSendRequestToRecommendation(r.uid, r.name)}
                  disabled={sendingRecUid === r.uid}
                  style={{
                    background: BLUE, color: "#fff", border: "2px solid " + GOLD, borderRadius: "5px",
                    padding: "5px 12px", fontWeight: 900, fontSize: "10px", textTransform: "uppercase", letterSpacing: "0.04em",
                    cursor: sendingRecUid === r.uid ? "default" : "pointer", opacity: sendingRecUid === r.uid ? 0.6 : 1,
                  }}
                >
                  {sendingRecUid === r.uid ? "…" : "Add"}
                </button>
              </div>
            ))}
            {visibleRecsCount < recommendations.length && (
              <button
                onClick={() => setVisibleRecsCount((c) => c + 3)}
                style={{
                  display: "block", width: "100%", padding: "9px 14px",
                  background: "#fafafa", border: "none", borderTop: "1px solid #f0f0f0",
                  color: BLUE, fontWeight: 900, fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer",
                }}
              >
                View More ▾
              </button>
            )}
          </div>
        </div>
      )}

      {/* Friend list */}
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "6px" }}>
          <div style={{ fontSize: "10px", fontWeight: 900, color: "#999", textTransform: "uppercase", letterSpacing: "0.1em" }}>
            Your Friends
          </div>
          <div style={{ fontSize: "11px", fontWeight: 900, color: BLUE }}>{friends.length}</div>
        </div>
        <div style={{ border: "2px solid #eee", borderRadius: "8px", overflow: "hidden" }}>
          {friendsLoading ? (
            <LoadingSpinner label="Loading" size={20} minHeight="50px" />
          ) : friends.length === 0 ? (
            <div style={{ padding: "18px 14px", textAlign: "center", fontSize: "12px", fontWeight: 700, color: "#999" }}>
              No friends added yet — share your code or enter theirs above.
            </div>
          ) : (
            friends.map((f, i) => (
              <div key={f.uid} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", padding: "10px 14px", borderBottom: i < friends.length - 1 ? "1px solid #f0f0f0" : "none" }}>
                <div style={{ fontSize: "13px", fontWeight: 800, color: "#333" }}>{f.name}</div>
                <button
                  onClick={() => handleRemoveFriend(f)}
                  disabled={removingUid === f.uid}
                  style={{ background: "none", border: "none", color: "#c0392b", cursor: removingUid === f.uid ? "default" : "pointer", fontSize: "10px", fontWeight: 800, textDecoration: "underline", padding: 0 }}
                >
                  {removingUid === f.uid ? "…" : "Remove"}
                </button>
              </div>
            ))
          )}
        </div>
        {friends.length > 0 && (
          <div style={{ textAlign: "center", marginTop: "10px" }}>
            <Link to={wePickHref("standings")} style={{ fontSize: "11px", fontWeight: 900, color: GOLD, textTransform: "uppercase", letterSpacing: "0.04em", textDecoration: "none" }}>
              🏆 See Friend Standings →
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}