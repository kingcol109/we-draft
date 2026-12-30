import { createContext, useCallback, useContext, useRef, useState, useEffect } from "react";
import { auth, provider, db } from "../firebase";
import { countAccountVisit } from "../utils/accountVisits";
import {
  signInWithPopup,
  browserPopupRedirectResolver,
  signOut,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
} from "firebase/auth";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { saveWeeklyIfNew } from "../utils/emailPrefs";

// ── Confirming an email address (user, 2026-12-30) ──
// An account made with a password has to click the link Firebase emails it
// before it counts. Until then it has no users/{uid} doc (firestore.rules
// won't let it make one, and signedIn() there needs the doc or a confirmed
// address) and the site treats it as signed out: `user` stays null, the
// account sits in `pendingUser`, and every sign-in prompt opens AuthModal on
// its "Confirm your email" screen. Accounts from before this have their doc,
// so they carry on as they were; `emailUnconfirmed` only drives a notice
// (components/AccountNotice.jsx). Google has already confirmed its own.
const passwordOnly = (u) => (u.providerData || []).every((p) => p.providerId === "password");
const unconfirmed = (u) => !!u && !u.emailVerified && passwordOnly(u);
const isPending = async (u) => unconfirmed(u) && !(await getDoc(doc(db, "users", u.uid))).exists();
// The account's address, where only its owner and admins can read it
// (accountEmails/{uid}) — users/{uid} is public-read and never holds it.
// Once per browser, so an account that's missing its copy gets one.
const keepEmail = (u) => {
  const key = `wd.emailKept.${u.uid}`;
  try { if (!u.email || localStorage.getItem(key) === u.email) return; } catch { /* storage blocked: just save it */ }
  setDoc(doc(db, "accountEmails", u.uid), { email: u.email })
    .then(() => { try { localStorage.setItem(key, u.email); } catch { /* ignore */ } })
    .catch((e) => console.warn("Account email:", e?.code || e));
};
const sendLink = (u) => sendEmailVerification(u, { url: `${window.location.origin}/` });

const AuthContext = createContext();

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [pendingUser, setPendingUser] = useState(null);
  const [emailUnconfirmed, setEmailUnconfirmed] = useState(false);
  // An account made just now: AuthModal shows components/WelcomeSetup.jsx.
  const [justCreated, setJustCreated] = useState(false);
  // What they just chose on the sign-up form, for WelcomeSetup: it can open
  // before that choice is saved.
  const signupWeekly = useRef(null);
  const finishWelcome = () => { setJustCreated(false); setAuthModalOpen(false); };
  const [authModalOpen, setAuthModalOpen] = useState(false);
  // The screen it opens on: "signin" (the default), "signup" or "reset".
  const [authModalMode, setAuthModalMode] = useState("signin");

  // ── Modal controls ── openAuthModal("signup") for a Create Account button;
  // anything else (an onClick's event, nothing) opens on Sign In.
  const openAuthModal = (mode) => {
    setAuthModalMode(["signin", "signup", "reset"].includes(mode) ? mode : "signin");
    setAuthModalOpen(true);
  };
  const signup = () => openAuthModal("signup");
  const closeAuthModal = () => setAuthModalOpen(false);

  // ── `login` now opens the modal — all existing login() calls work unchanged ──
  const login = openAuthModal;

  // ── Google sign-in (called from inside the modal) ──
  // weekly: what they chose on the sign-up form's weekly email box
  // (utils/emailPrefs.js useWeeklyBox), or null when it wasn't shown.
  const joinWeekly = (u, weekly) => weekly && saveWeeklyIfNew(u, weekly, "signup").catch((e) => console.error("Weekly email sign-up:", e));
  const loginWithGoogle = async (weekly = null) => {
    signupWeekly.current = weekly;
    // Resolver passed here rather than at init — see firebase.js.
    const { user: u } = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
    joinWeekly(u, weekly);
  };

  // ── Email/password sign-up — the account waits in pendingUser until its
  // address is confirmed; its users doc is made then (loadAccount). Returns
  // whether the link went out: the account exists either way, and the
  // confirm screen can send it again.
  const signUpWithEmail = async (email, password, weekly = null) => {
    const { user: u } = await createUserWithEmailAndPassword(auth, email, password);
    joinWeekly(u, weekly);
    return sendLink(u).then(() => true, (e) => { console.error("Confirmation email:", e); return false; });
  };

  // ── Email/password sign-in ── true: still has to confirm the address.
  const signInWithEmail = async (email, password) => {
    const { user: u } = await signInWithEmailAndPassword(auth, email, password);
    return isPending(u).catch(() => false);
  };

  // ── The confirmation email, again ──
  const resendConfirmation = async () => {
    if (auth.currentUser) await sendLink(auth.currentUser);
  };

  // ── Password reset ──
  const resetPassword = async (email) => {
    return sendPasswordResetEmail(auth, email);
  };

  const logout = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error("Logout error:", err);
    }
  };

  // A signed-in account: its token, then its users doc (made here on the
  // first visit of a confirmed account), or pendingUser when it still has to
  // confirm its address.
  const loadAccount = useCallback(async (u) => {
    // Force-refresh the ID token before touching Firestore. On a fresh
    // page load / new tab, onAuthStateChanged can fire slightly ahead of
    // Firestore's internal credential provider picking up the restored
    // session, which produces spurious "Missing or insufficient
    // permissions" errors on the very first protected read. Awaiting a
    // fresh token here closes most of that race before authReady flips.
    // (It also carries a just-confirmed address to firestore.rules.)
    try {
      await u.getIdToken(true);
    } catch (err) {
      console.error("Token refresh error:", err);
    }
    const ref = doc(db, "users", u.uid);
    let snap = null;
    try {
      snap = await getDoc(ref);
    } catch (err) {
      console.error("Failed to load user profile:", err);
    }
    // Signed out, or into another account, while that loaded.
    if (auth.currentUser?.uid !== u.uid) return;
    if (snap && !snap.exists() && unconfirmed(u)) {
      setUser(null);
      setProfile(null);
      setEmailUnconfirmed(false);
      setPendingUser(u);
      return;
    }
    setPendingUser(null);
    setEmailUnconfirmed(unconfirmed(u));
    setUser(u);
    // Today's signed-in visitors (Admin → Analytics → Daily Visitors).
    countAccountVisit(u.uid);
    keepEmail(u);
    if (!snap) { setProfile(null); return; }
    if (snap.exists()) {
      setProfile(snap.data());
      // Admin Panel's Users section shows this as "Last Active" —
      // fire-and-forget so a write failure never blocks sign-in.
      updateDoc(ref, { lastActiveAt: new Date().toISOString() }).catch((err) => {
        console.error("Failed to update lastActiveAt:", err);
      });
      return;
    }
    // First sign-in with no Firestore doc yet — a new Google account, or a
    // password account that just confirmed its address.
    const now = new Date().toISOString();
    const newProfile = { uid: u.uid, username: "", usernameLower: "", createdAt: now, lastActiveAt: now };
    try {
      await setDoc(ref, newProfile, { merge: true });
      setProfile(newProfile);
      setJustCreated(true);
    } catch (err) {
      console.error("Failed to create user profile:", err);
      setProfile(null);
    }
  }, []);

  // Has the link been clicked (maybe on another device)? Asks Firebase.
  const checkConfirmed = useCallback(async () => {
    const u = auth.currentUser;
    if (!u) return false;
    await u.reload();
    if (!u.emailVerified) return false;
    await loadAccount(u);
    return true;
  }, [loadAccount]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      if (u) {
        await loadAccount(u);
      } else {
        setUser(null);
        setProfile(null);
        setPendingUser(null);
        setEmailUnconfirmed(false);
        setJustCreated(false);
      }
      setAuthReady(true); // fires after first resolution, signed in or not
    });
    return unsubscribe;
  }, [loadAccount]);

  // Fields just written to users/{uid} elsewhere (a Settings toggle —
  // utils/siteUpdates.js), folded into the loaded profile so the rest of
  // the site sees them without a reload.
  const patchProfile = (fields) => setProfile((prev) => (prev ? { ...prev, ...fields } : prev));

  return (
    <AuthContext.Provider value={{
      user, profile, authReady, login, logout, patchProfile,
      authModalOpen, authModalMode, openAuthModal, closeAuthModal, signup,
      loginWithGoogle, signInWithEmail, signUpWithEmail, resetPassword,
      pendingUser, emailUnconfirmed, justCreated, finishWelcome, signupWeekly, resendConfirmation, checkConfirmed,
    }}>
      {children}
    </AuthContext.Provider>
  );
}