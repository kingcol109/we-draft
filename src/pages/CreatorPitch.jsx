// src/pages/CreatorPitch.jsx — /creators/join/:code
//
// The Creator program's pitch (user, 2026-12-06): a personal, animated
// "we're recruiting you" page for one draft content creator. It sells the
// offer — We-Draft+ free through July 31, 2027, a spot on /creators with
// their socials, their own profile picture, Creator Mode and Graphic
// Central (early access), and (for some) a free T-shirt — then asks them
// to commit. Committing needs an account: signed-out visitors make one
// first (AuthModal), then the commit goes through on its own and preloads
// everything (server/creators.js acceptInvite). Shirt size + address are
// asked for right after, if the offer has a shirt.
//
// ?preview=1 from an admin: the page as the creator sees it, without
// counting an open; the buttons are off.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import confetti from "canvas-confetti";
import { useAuth } from "../context/AuthContext";
import Logo2 from "../assets/Logo2.png";
import {
  viewInvite, acceptInvite, declineInvite, saveShirt, SHIRT_SIZES, SOCIAL_LINKS,
  CREATOR_PLUS_THROUGH, CREATOR_PLUS_LABEL, primeCreatorProfile,
} from "../utils/creators";

const NAVY = "#06182f";
const NAVY2 = "#0b2545";
const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const BEBAS = "'Bebas Neue', 'Arial Black', Arial, sans-serif";
const BODY = "Arial, Helvetica, sans-serif";
const PENDING_KEY = "wd.creatorCommit";

const CSS = `
.cp { background: ${NAVY}; color: #fff; min-height: 100vh; overflow-x: hidden; font-family: ${BODY}; }
.cp * { box-sizing: border-box; }
.cp-bebas { font-family: ${BEBAS}; letter-spacing: .02em; font-weight: 400; }
@keyframes cp-rise { from { opacity: 0; transform: translateY(28px); } to { opacity: 1; transform: none; } }
@keyframes cp-slam { 0% { opacity: 0; transform: scale(2.6) rotate(-4deg); filter: blur(8px); } 60% { opacity: 1; transform: scale(.94) rotate(0); filter: blur(0); } 100% { transform: scale(1); } }
@keyframes cp-letter { from { opacity: 0; transform: translateY(.5em) rotateX(80deg); } to { opacity: 1; transform: none; } }
@keyframes cp-star { 0% { opacity: 0; transform: scale(0) rotate(-140deg); } 70% { opacity: 1; transform: scale(1.35) rotate(10deg); } 100% { transform: scale(1); } }
@keyframes cp-spin { to { transform: rotate(360deg); } }
@keyframes cp-pulse { 0%,100% { box-shadow: 0 0 0 0 rgba(246,162,29,.55); } 50% { box-shadow: 0 0 0 22px rgba(246,162,29,0); } }
@keyframes cp-beam { 0% { transform: translateX(-30%) rotate(18deg); opacity: 0; } 30% { opacity: .55; } 100% { transform: translateX(130%) rotate(18deg); opacity: 0; } }
@keyframes cp-marquee { from { transform: translateX(0); } to { transform: translateX(-50%); } }
@keyframes cp-bob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(8px); } }
@keyframes cp-stamp { 0% { opacity: 0; transform: scale(3) rotate(-18deg); } 70% { opacity: 1; transform: scale(.9) rotate(-10deg); } 100% { opacity: 1; transform: scale(1) rotate(-10deg); } }
@keyframes cp-shine { from { background-position: -200% 0; } to { background-position: 200% 0; } }
@keyframes cp-float { 0%,100% { transform: translateY(0) rotate(var(--r,0deg)); } 50% { transform: translateY(-14px) rotate(var(--r,0deg)); } }
.cp-reveal { opacity: 0; transform: translateY(36px); transition: opacity .8s cubic-bezier(.2,.7,.2,1), transform .8s cubic-bezier(.2,.7,.2,1); }
.cp-reveal.in { opacity: 1; transform: none; }
.cp-card { position: relative; border-radius: 20px; padding: 26px 26px 24px; background: linear-gradient(160deg, rgba(255,255,255,.07), rgba(255,255,255,.02)); border: 1px solid rgba(255,255,255,.12); overflow: hidden; transition: transform .35s ease, border-color .35s ease, box-shadow .35s ease; }
.cp-card:hover { transform: translateY(-6px); border-color: rgba(246,162,29,.7); box-shadow: 0 24px 50px rgba(0,0,0,.35); }
.cp-card::after { content: ""; position: absolute; inset: 0; background: linear-gradient(110deg, transparent 30%, rgba(255,255,255,.08) 50%, transparent 70%); background-size: 200% 100%; opacity: 0; transition: opacity .3s; pointer-events: none; }
.cp-card:hover::after { opacity: 1; animation: cp-shine 1.2s linear; }
.cp-btn { font-family: ${BEBAS}; letter-spacing: .06em; font-size: 26px; border: none; border-radius: 999px; padding: 16px 42px 13px; cursor: pointer; background: linear-gradient(90deg, ${GOLD}, #ffc65a, ${GOLD}); background-size: 200% 100%; color: ${NAVY2}; box-shadow: 0 10px 30px rgba(246,162,29,.35); transition: transform .2s ease, box-shadow .2s ease; animation: cp-shine 3s linear infinite; }
.cp-btn:hover { transform: translateY(-2px) scale(1.03); box-shadow: 0 16px 40px rgba(246,162,29,.5); }
.cp-btn:disabled { opacity: .55; cursor: default; transform: none; animation: none; }
.cp-ghost { font-family: ${BEBAS}; letter-spacing: .06em; font-size: 20px; border: 2px solid rgba(255,255,255,.35); background: transparent; color: #fff; border-radius: 999px; padding: 10px 26px 8px; cursor: pointer; text-decoration: none; display: inline-block; transition: border-color .2s, background .2s; }
.cp-ghost:hover { border-color: ${GOLD}; background: rgba(246,162,29,.1); }
.cp-input { width: 100%; background: rgba(255,255,255,.06); border: 1.5px solid rgba(255,255,255,.18); color: #fff; border-radius: 12px; padding: 12px 14px; font-size: 16px; font-family: ${BODY}; outline: none; transition: border-color .2s, background .2s; }
.cp-input:focus { border-color: ${GOLD}; background: rgba(255,255,255,.1); }
.cp-input::placeholder { color: rgba(255,255,255,.4); }
.cp-tag { display: inline-block; font-family: ${BEBAS}; letter-spacing: .1em; font-size: 14px; padding: 3px 10px 1px; border-radius: 999px; }
@media (prefers-reduced-motion: reduce) { .cp *, .cp *::before, .cp *::after { animation: none !important; transition: none !important; } .cp-reveal { opacity: 1; transform: none; } }
`;

// Fade sections in as they scroll into view.
function useReveal() {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll(".cp-reveal"));
    if (!("IntersectionObserver" in window)) { els.forEach((e) => e.classList.add("in")); return undefined; }
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
    }), { threshold: 0.15, rootMargin: "0px 0px -40px 0px" });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  });
}
// Full-bleed: the site's body padding (for its fixed navbar) and white
// background off while this page is up.
function useFullBleed() {
  useEffect(() => {
    const b = document.body.style;
    const prev = { paddingTop: b.paddingTop, background: b.background };
    b.paddingTop = "0px"; b.background = NAVY;
    return () => { b.paddingTop = prev.paddingTop; b.background = prev.background; };
  }, []);
}
function useIsMobile() {
  const [m, setM] = useState(() => typeof window !== "undefined" && window.innerWidth < 760);
  useEffect(() => { const f = () => setM(window.innerWidth < 760); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  return m;
}

const burst = () => {
  const colors = [GOLD, "#ffffff", BLUE, "#ffc65a"];
  confetti({ particleCount: 160, spread: 90, origin: { y: 0.6 }, colors });
  setTimeout(() => confetti({ particleCount: 90, angle: 60, spread: 70, origin: { x: 0, y: 0.7 }, colors }), 250);
  setTimeout(() => confetti({ particleCount: 90, angle: 120, spread: 70, origin: { x: 1, y: 0.7 }, colors }), 400);
};

function Stars({ n = 5, delay = 1.5, size = 30 }) {
  return (
    <div style={{ display: "flex", gap: 6, justifyContent: "center" }} aria-label={`${n} stars`}>
      {Array.from({ length: n }).map((_, i) => (
        <span key={i} style={{ fontSize: size, color: GOLD, display: "inline-block", animation: `cp-star .55s ${delay + i * 0.14}s both cubic-bezier(.3,1.6,.5,1)`, textShadow: "0 0 18px rgba(246,162,29,.6)" }}>★</span>
      ))}
    </div>
  );
}

function Portrait({ photo, name, size }) {
  return (
    <div style={{ position: "relative", width: size, height: size, margin: "0 auto", animation: "cp-rise .9s .2s both" }}>
      <div style={{ position: "absolute", inset: -14, borderRadius: "50%", border: `3px dashed ${GOLD}`, opacity: 0.7, animation: "cp-spin 18s linear infinite" }} />
      <div style={{ position: "absolute", inset: -26, borderRadius: "50%", border: "1px solid rgba(255,255,255,.15)", animation: "cp-spin 30s linear infinite reverse" }} />
      <div style={{ width: "100%", height: "100%", borderRadius: "50%", overflow: "hidden", background: photo ? "#fff" : `linear-gradient(135deg, ${BLUE}, ${NAVY2})`, border: `4px solid ${GOLD}`, animation: "cp-pulse 2.6s 1.2s infinite", display: "flex", alignItems: "center", justifyContent: "center" }}>
        {photo ? <img src={photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          : <span className="cp-bebas" style={{ fontSize: size * 0.45, color: GOLD }}>{(name || "?").trim()[0]?.toUpperCase()}</span>}
      </div>
    </div>
  );
}

// The name, a letter at a time.
function BigName({ name, isMobile }) {
  const letters = Array.from(name || "");
  const fit = Math.max(44, Math.min(isMobile ? 92 : 190, (isMobile ? 900 : 2300) / Math.max(6, letters.length)));
  return (
    <h1 className="cp-bebas" style={{ fontSize: fit, lineHeight: 0.92, margin: "18px 0 0", perspective: 600, textShadow: "0 6px 40px rgba(0,0,0,.5)" }}>
      {letters.map((ch, i) => (
        <span key={i} style={{ display: "inline-block", whiteSpace: "pre", animation: `cp-letter .6s ${0.7 + i * 0.045}s both cubic-bezier(.2,.8,.2,1)` }}>{ch}</span>
      ))}
    </h1>
  );
}

function SectionHead({ kicker, title, isMobile }) {
  return (
    <div className="cp-reveal" style={{ textAlign: "center", marginBottom: isMobile ? 26 : 40 }}>
      <div className="cp-bebas" style={{ color: GOLD, fontSize: isMobile ? 18 : 22, letterSpacing: ".22em" }}>{kicker}</div>
      <h2 className="cp-bebas" style={{ fontSize: isMobile ? 44 : 72, lineHeight: 0.95, margin: "6px 0 0" }}>{title}</h2>
    </div>
  );
}

function Socials({ socials, center }) {
  const list = SOCIAL_LINKS.filter((s) => socials?.[s.key]);
  if (!list.length) return null;
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: center ? "center" : "flex-start" }}>
      {list.map((s) => (
        <a key={s.key} href={s.href(socials[s.key])} target="_blank" rel="noreferrer"
          style={{ fontSize: 13, fontWeight: 700, color: "#fff", textDecoration: "none", padding: "6px 12px", borderRadius: 999, background: "rgba(255,255,255,.08)", border: "1px solid rgba(255,255,255,.16)" }}>
          <span style={{ color: GOLD, marginRight: 6 }}>{s.label}</span>@{socials[s.key]}
        </a>
      ))}
    </div>
  );
}

// ── The offer cards ──
function offerCards(inv) {
  return [
    { icon: "+", tag: "Free through " + CREATOR_PLUS_LABEL, title: "We-Draft+ on us",
      body: "The full Scouting Terminal — every college player, game notes, your own board, the Film Assistant and lists. No ads anywhere on the site. No card, nothing to cancel." },
    { icon: "★", tag: "On the site", title: "Featured creator",
      body: "Your picture, your channel and your socials on We-Draft.com/creators — plus a verified badge that links to your channels everywhere your name shows up." },
    { icon: "◉", tag: "Early access", title: "Creator Mode",
      body: "One switch turns the site into a clean, record-ready screen — no clutter, made for streaming and recording what's on screen. The Draft Sim gets its own creator version built for live shows." },
    { icon: "▣", tag: "Early access", title: "Graphic Central",
      body: "Mock drafts, big boards, player cards and reactions — ready to post in a couple of clicks, with more design options than anyone else on the site gets." },
    { icon: "◐", tag: "Yours only", title: "Your own picture",
      body: "Upload your channel logo as your profile picture. Everyone else picks from team logos — you show up as you." },
    ...(inv?.shirtOffered ? [{ icon: "♦", tag: "Shipped to you", title: "A We-Draft.com tee",
      body: "A free We-Draft.com shirt, on us. Tell us your size and where to send it right after you commit." }] : []),
  ];
}

const REPORT = [
  ["Film study", "Puts in the hours before the takes. Knows the board cold."],
  ["Voice", "Says what everyone was thinking — first, and better."],
  ["Audience", "People come back every week. That's the whole job."],
  ["Draft night", "The person the group chat waits on before reacting."],
];

const FEATURES = ["Draft Sim", "Mock Drafts", "Big Boards", "Player Pages", "Transfer Portal", "Scouting Terminal", "Draft Risers", "Combine Hub", "Weekly Mocks", "Recruiting", "NFL Team Needs", "Talk Boards"];

export default function CreatorPitch() {
  const { code } = useParams();
  const [params] = useSearchParams();
  const preview = params.get("preview") === "1";
  const { user, authReady, openAuthModal, patchProfile, profile } = useAuth() || {};
  const isMobile = useIsMobile();
  const [inv, setInv] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [justCommitted, setJustCommitted] = useState(false);
  const [declineOpen, setDeclineOpen] = useState(false);
  const commitRef = useRef(null);
  useReveal();
  useFullBleed();

  const load = useCallback(async () => {
    try { setInv(await viewInvite(code, preview)); setErr(""); }
    catch (e) { setErr(e.message); }
  }, [code, preview]);
  // Load once auth is known (so "yours" is right), and again on sign-in.
  useEffect(() => { if (authReady !== false) load(); }, [authReady, user?.uid, load]);

  const commit = useCallback(async () => {
    if (preview) return;
    if (!user) {
      try { sessionStorage.setItem(PENDING_KEY, code); } catch { /* private mode */ }
      openAuthModal?.("signup");
      setNote("Make your free account (or sign in) — your offer goes through the second you're in.");
      return;
    }
    setBusy(true); setNote("");
    try {
      const r = await acceptInvite(code);
      try { sessionStorage.removeItem(PENDING_KEY); } catch { /* ignore */ }
      if (inv?.photo) primeCreatorProfile(r.profileId, { photo: inv.photo });
      patchProfile?.({
        creator: true, creatorId: r.profileId, verified: true, plusUntil: CREATOR_PLUS_THROUGH,
        ...(inv?.photo && !profile?.avatar ? { avatar: { kind: "creator", id: r.profileId } } : {}),
      });
      setJustCommitted(true);
      burst();
      await load();
      setTimeout(() => commitRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
    } catch (e) { setNote(e.message); }
    finally { setBusy(false); }
  }, [code, user, preview, inv, profile, openAuthModal, patchProfile, load]);

  // Back from making the account: finish the commit on its own.
  useEffect(() => {
    if (!user || !inv || inv.status === "accepted" || inv.takenBySomeoneElse) return;
    let pending = null;
    try { pending = sessionStorage.getItem(PENDING_KEY); } catch { /* ignore */ }
    if (pending === code) commit();
  }, [user, inv, code, commit]);

  const cards = useMemo(() => offerCards(inv), [inv]);

  if (err) {
    return (
      <div className="cp" style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <style>{CSS}</style>
        <div style={{ textAlign: "center", maxWidth: 460 }}>
          <img src={Logo2} alt="We-Draft.com" style={{ height: 34, marginBottom: 26 }} />
          <div className="cp-bebas" style={{ fontSize: 44 }}>Hmm, that link didn't work.</div>
          <p style={{ color: "rgba(255,255,255,.75)", lineHeight: 1.6 }}>{err}</p>
          <Link to="/" className="cp-ghost" style={{ marginTop: 14 }}>Go to We-Draft.com</Link>
        </div>
      </div>
    );
  }
  if (!inv) {
    return (
      <div className="cp" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
        <style>{CSS}</style>
        <img src={Logo2} alt="We-Draft.com" style={{ height: 34, opacity: 0.85, animation: "cp-bob 1.4s infinite" }} />
      </div>
    );
  }

  const first = inv.name; // channel names ("Draft Dan Media") — never split
  const accepted = inv.status === "accepted" && inv.yours;
  const pad = isMobile ? "0 18px" : "0 32px";
  const wrap = { maxWidth: 1120, margin: "0 auto", padding: pad };

  return (
    <div className="cp">
      <Helmet>
        <title>{`${inv.name}, We-Draft.com wants you`}</title>
        <meta name="robots" content="noindex, nofollow" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bebas+Neue&display=swap" />
      </Helmet>
      <style>{CSS}</style>

      {/* Top bar */}
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 5, display: "flex", alignItems: "center", justifyContent: "space-between", padding: isMobile ? "16px 18px" : "22px 32px" }}>
        <Link to="/"><img src={Logo2} alt="We-Draft.com" style={{ height: isMobile ? 22 : 28 }} /></Link>
        <span className="cp-tag" style={{ background: "rgba(246,162,29,.15)", color: GOLD, border: `1px solid rgba(246,162,29,.5)` }}>
          {preview ? "Admin preview" : "Private offer"}
        </span>
      </div>

      {/* ── Hero ── */}
      <section style={{ position: "relative", minHeight: isMobile ? "92vh" : "100vh", display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", padding: isMobile ? "90px 18px 60px" : "110px 32px 80px", overflow: "hidden",
        background: `radial-gradient(ellipse at 50% 30%, rgba(0,85,165,.55), transparent 60%), radial-gradient(ellipse at 50% 120%, rgba(246,162,29,.18), transparent 55%), ${NAVY}` }}>
        {/* stadium beams */}
        {[0, 1, 2].map((i) => (
          <div key={i} aria-hidden="true" style={{ position: "absolute", top: "-40%", left: `${-30 + i * 25}%`, width: "22%", height: "180%", background: "linear-gradient(90deg, transparent, rgba(255,255,255,.07), transparent)", animation: `cp-beam ${7 + i * 2}s ${i * 1.7}s linear infinite` }} />
        ))}
        {/* floating yard numbers */}
        {!isMobile && ["10", "20", "30", "40", "50"].map((n, i) => (
          <span key={n} aria-hidden="true" className="cp-bebas" style={{ position: "absolute", fontSize: 120, color: "rgba(255,255,255,.035)", top: `${12 + (i % 3) * 28}%`, left: i < 3 ? `${4 + i * 3}%` : undefined, right: i >= 3 ? `${4 + (i - 3) * 4}%` : undefined, "--r": `${i % 2 ? 8 : -8}deg`, animation: `cp-float ${6 + i}s ${i * 0.4}s ease-in-out infinite` }}>{n}</span>
        ))}
        <div style={{ position: "relative", zIndex: 1, maxWidth: 980 }}>
          <Portrait photo={inv.photo} name={inv.name} size={isMobile ? 128 : 172} />
          <div className="cp-bebas" style={{ marginTop: isMobile ? 34 : 44, color: GOLD, fontSize: isMobile ? 18 : 24, letterSpacing: ".3em", animation: "cp-rise .7s .45s both" }}>We-Draft.com is recruiting</div>
          <BigName name={inv.name} isMobile={isMobile} />
          <div style={{ marginTop: 14 }}><Stars delay={1.3 + Math.min(1, (inv.name || "").length * 0.045)} size={isMobile ? 24 : 34} /></div>
          <p style={{ fontSize: isMobile ? 17 : 22, lineHeight: 1.5, color: "rgba(255,255,255,.85)", maxWidth: 660, margin: "18px auto 0", animation: "cp-rise .8s 2.1s both" }}>
            You're at the top of our board. We're building the best place on the internet to talk the draft — and we want you on the roster.
          </p>
          <div style={{ marginTop: 30, display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap", animation: "cp-rise .8s 2.4s both" }}>
            {accepted
              ? <button type="button" className="cp-btn" onClick={() => commitRef.current?.scrollIntoView({ behavior: "smooth" })}>You're in — see your perks</button>
              : <button type="button" className="cp-btn" onClick={() => document.getElementById("cp-offer")?.scrollIntoView({ behavior: "smooth" })}>See the offer</button>}
          </div>
        </div>
        <div aria-hidden="true" style={{ position: "absolute", bottom: 22, left: "50%", marginLeft: -10, color: "rgba(255,255,255,.5)", fontSize: 22, animation: "cp-bob 1.6s infinite" }}>⌄</div>
      </section>

      {/* ── A note from us ── */}
      {inv.message && (
        <section style={{ ...wrap, padding: isMobile ? "50px 18px 10px" : "80px 32px 20px" }}>
          <div className="cp-reveal" style={{ maxWidth: 760, margin: "0 auto", background: "#fbf6ea", color: NAVY2, borderRadius: 6, padding: isMobile ? "28px 24px" : "44px 52px", boxShadow: "0 30px 60px rgba(0,0,0,.45)", transform: "rotate(-.6deg)", position: "relative" }}>
            <div aria-hidden="true" style={{ position: "absolute", top: -14, left: "50%", marginLeft: -60, width: 120, height: 28, background: "rgba(246,162,29,.75)", transform: "rotate(2deg)" }} />
            <div className="cp-bebas" style={{ color: BLUE, fontSize: 18, letterSpacing: ".2em" }}>A note from We-Draft.com</div>
            <div style={{ fontFamily: "Georgia, 'Times New Roman', serif", fontSize: isMobile ? 18 : 21, lineHeight: 1.65, marginTop: 14, whiteSpace: "pre-wrap" }}>{inv.message}</div>
            <div style={{ fontFamily: "Georgia, serif", fontStyle: "italic", marginTop: 18, color: "#526077" }}>— The We-Draft.com team</div>
          </div>
        </section>
      )}

      {/* ── Scouting report ── */}
      <section style={{ ...wrap, padding: isMobile ? "60px 18px" : "100px 32px" }}>
        <SectionHead kicker="We did our homework" title="Your scouting report" isMobile={isMobile} />
        <div className="cp-reveal" style={{ maxWidth: 900, margin: "0 auto", borderRadius: 22, overflow: "hidden", border: "1px solid rgba(255,255,255,.14)", background: "linear-gradient(180deg, rgba(255,255,255,.06), rgba(255,255,255,.02))" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18, padding: isMobile ? 18 : 24, background: `linear-gradient(100deg, ${BLUE}, ${NAVY2})`, flexWrap: "wrap" }}>
            <div style={{ width: 70, height: 70, borderRadius: "50%", overflow: "hidden", border: `3px solid ${GOLD}`, background: "#fff", flexShrink: 0 }}>
              {inv.photo ? <img src={inv.photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : null}
            </div>
            <div style={{ flex: 1, minWidth: 180 }}>
              <div className="cp-bebas" style={{ fontSize: isMobile ? 32 : 42, lineHeight: 1 }}>{inv.name}</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "rgba(255,255,255,.8)", marginTop: 4, letterSpacing: ".08em" }}>POSITION: DRAFT CREATOR · CLASS OF 2027</div>
            </div>
            <div style={{ textAlign: "center" }}>
              <div className="cp-bebas" style={{ fontSize: 14, color: GOLD, letterSpacing: ".2em" }}>Projection</div>
              <div className="cp-bebas" style={{ fontSize: isMobile ? 26 : 32, lineHeight: 1 }}>Day 1 starter</div>
            </div>
          </div>
          <div style={{ padding: isMobile ? 18 : 28, display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: isMobile ? 14 : 18 }}>
            {REPORT.map(([k, v], i) => (
              <div key={k} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                <span className="cp-bebas" style={{ color: GOLD, fontSize: 24, lineHeight: 1, width: 28 }}>{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <div className="cp-bebas" style={{ fontSize: 22, letterSpacing: ".05em" }}>{k}</div>
                  <div style={{ color: "rgba(255,255,255,.75)", lineHeight: 1.5, fontSize: 15 }}>{v}</div>
                </div>
              </div>
            ))}
          </div>
          {Object.keys(inv.socials || {}).length > 0 && (
            <div style={{ padding: isMobile ? "0 18px 20px" : "0 28px 26px" }}>
              <div className="cp-bebas" style={{ fontSize: 15, color: GOLD, letterSpacing: ".2em", marginBottom: 8 }}>Measurables</div>
              <Socials socials={inv.socials} />
            </div>
          )}
        </div>
      </section>

      {/* ── The offer ── */}
      <section id="cp-offer" style={{ position: "relative", padding: isMobile ? "60px 0" : "100px 0", background: `linear-gradient(180deg, ${NAVY}, #081f3d 40%, ${NAVY})` }}>
        <div style={wrap}>
          <SectionHead kicker="Here's what's on the table" title="The offer" isMobile={isMobile} />
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fit, minmax(300px, 1fr))", gap: isMobile ? 14 : 20 }}>
            {cards.map((c, i) => (
              <div key={c.title} className="cp-card cp-reveal" style={{ transitionDelay: `${(i % 3) * 0.1}s` }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <span style={{ width: 48, height: 48, borderRadius: 14, display: "inline-flex", alignItems: "center", justifyContent: "center", background: "rgba(246,162,29,.14)", border: "1px solid rgba(246,162,29,.45)", color: GOLD, fontSize: 24, fontWeight: 900 }}>{c.icon}</span>
                  <span className="cp-tag" style={{ background: c.tag === "Early access" ? "rgba(0,85,165,.45)" : "rgba(246,162,29,.16)", color: c.tag === "Early access" ? "#cfe3ff" : GOLD }}>{c.tag}</span>
                </div>
                <div className="cp-bebas" style={{ fontSize: 34, marginTop: 16, lineHeight: 1 }}>{c.title}</div>
                <div style={{ color: "rgba(255,255,255,.78)", lineHeight: 1.6, fontSize: 15, marginTop: 8 }}>{c.body}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── The program (marquee) ── */}
      <section style={{ padding: isMobile ? "40px 0" : "60px 0", borderTop: "1px solid rgba(255,255,255,.08)", borderBottom: "1px solid rgba(255,255,255,.08)", overflow: "hidden" }}>
        <div className="cp-bebas cp-reveal" style={{ textAlign: "center", color: GOLD, letterSpacing: ".22em", fontSize: isMobile ? 16 : 20, marginBottom: 18 }}>Everything you'll have to work with</div>
        {[0, 1].map((row) => (
          <div key={row} style={{ display: "flex", width: "max-content", animation: `cp-marquee ${row ? 46 : 38}s linear infinite${row ? " reverse" : ""}`, marginTop: row ? 8 : 0 }}>
            {[...FEATURES, ...FEATURES].map((f, i) => (
              <span key={i} className="cp-bebas" style={{ fontSize: isMobile ? 40 : 64, padding: "0 22px", whiteSpace: "nowrap", color: (i + row) % 3 === 0 ? "#fff" : "transparent", WebkitTextStroke: (i + row) % 3 === 0 ? "0" : "1.5px rgba(255,255,255,.4)" }}>
                {f}<span style={{ color: GOLD, WebkitTextStroke: 0, marginLeft: 22 }}>•</span>
              </span>
            ))}
          </div>
        ))}
      </section>

      {/* ── How it works ── */}
      {!accepted && (
        <section style={{ ...wrap, padding: isMobile ? "60px 18px" : "100px 32px" }}>
          <SectionHead kicker="Takes about a minute" title="How it works" isMobile={isMobile} />
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap: isMobile ? 14 : 20 }}>
            {[
              ["Commit", "Hit the button below and make your free We-Draft.com account (or sign in to the one you have)."],
              ["We load you up", `We-Draft+ through ${CREATOR_PLUS_LABEL}, your picture, your socials and your verified badge go on the account automatically.`],
              inv.shirtOffered ? ["Get your tee", "Tell us your size and where to ship it. We'll handle the rest."] : ["Go to work", "Open the Scouting Terminal, run the Draft Sim, build your board. We'll put you on the creators page."],
            ].map(([t, b], i) => (
              <div key={t} className="cp-reveal" style={{ transitionDelay: `${i * 0.12}s`, padding: 24, borderRadius: 18, border: "1px solid rgba(255,255,255,.12)", position: "relative" }}>
                <div className="cp-bebas" style={{ fontSize: 80, lineHeight: 0.8, color: "transparent", WebkitTextStroke: `2px ${GOLD}` }}>{i + 1}</div>
                <div className="cp-bebas" style={{ fontSize: 30, marginTop: 10 }}>{t}</div>
                <div style={{ color: "rgba(255,255,255,.75)", lineHeight: 1.6, fontSize: 15, marginTop: 4 }}>{b}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── Commit ── */}
      <section ref={commitRef} style={{ position: "relative", padding: isMobile ? "70px 18px 90px" : "110px 32px 130px", textAlign: "center", overflow: "hidden",
        background: `radial-gradient(ellipse at 50% 100%, rgba(246,162,29,.22), transparent 60%), radial-gradient(ellipse at 50% 0%, rgba(0,85,165,.35), transparent 60%), ${NAVY}` }}>
        {accepted ? (
          <Committed inv={inv} code={code} first={first} isMobile={isMobile} fresh={justCommitted} onShirt={load} preview={preview} />
        ) : inv.takenBySomeoneElse ? (
          <div className="cp-reveal" style={{ maxWidth: 560, margin: "0 auto" }}>
            <div className="cp-bebas" style={{ fontSize: isMobile ? 44 : 64 }}>This offer's been accepted.</div>
            <p style={{ color: "rgba(255,255,255,.75)", lineHeight: 1.6 }}>It was accepted on a different We-Draft.com account{user ? " than the one you're signed in with" : ""}. Sign in with that account to see your perks — or reach out and we'll sort it out.</p>
            {!user && <button type="button" className="cp-ghost" onClick={() => openAuthModal?.("signin")}>Sign in</button>}
          </div>
        ) : (
          <div className="cp-reveal" style={{ maxWidth: 760, margin: "0 auto" }}>
            <div className="cp-bebas" style={{ color: GOLD, letterSpacing: ".3em", fontSize: isMobile ? 16 : 20 }}>Signing day</div>
            <h2 className="cp-bebas" style={{ fontSize: isMobile ? 58 : 104, lineHeight: 0.9, margin: "8px 0 0" }}>Make it official.</h2>
            <p style={{ fontSize: isMobile ? 16 : 19, color: "rgba(255,255,255,.8)", lineHeight: 1.6, maxWidth: 560, margin: "16px auto 0" }}>
              {inv.status === "declined" ? "You passed before — no hard feelings. The offer's still here if you've changed your mind." : `${first}, the hat's on the table. Pick it up.`}
            </p>
            <div style={{ marginTop: 32 }}>
              <button type="button" className="cp-btn" disabled={busy || preview} onClick={commit} style={{ fontSize: isMobile ? 26 : 34, padding: isMobile ? "16px 34px 13px" : "20px 56px 16px" }}>
                {busy ? "Locking it in…" : "Commit to We-Draft.com"}
              </button>
            </div>
            {preview && <div style={{ marginTop: 14, color: "rgba(255,255,255,.6)", fontSize: 13 }}>Preview — the buttons are off.</div>}
            {note && <div role="status" style={{ marginTop: 16, color: "#ffd48a", fontWeight: 700, fontSize: 15 }}>{note}</div>}
            {!user && !preview && <div style={{ marginTop: 14, color: "rgba(255,255,255,.6)", fontSize: 14 }}>Free account — we'll load everything onto it the moment you're in.</div>}
            {inv.status !== "declined" && !preview && (
              <button type="button" onClick={() => setDeclineOpen(true)} style={{ marginTop: 26, background: "none", border: "none", color: "rgba(255,255,255,.45)", textDecoration: "underline", cursor: "pointer", fontSize: 13 }}>Not for me</button>
            )}
          </div>
        )}
      </section>

      <footer style={{ textAlign: "center", padding: "26px 18px 40px", color: "rgba(255,255,255,.4)", fontSize: 12, borderTop: "1px solid rgba(255,255,255,.08)" }}>
        <img src={Logo2} alt="We-Draft.com" style={{ height: 18, opacity: 0.7, marginBottom: 8 }} /><br />
        We-Draft+ for creators ends {CREATOR_PLUS_LABEL}; nothing is ever charged. · <Link to="/terms" style={{ color: "rgba(255,255,255,.55)" }}>Terms</Link>
      </footer>

      {declineOpen && <Decline code={code} onClose={() => setDeclineOpen(false)} onDone={() => { setDeclineOpen(false); load(); }} />}
    </div>
  );
}

function Decline({ code, onClose, onDone }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const go = async () => {
    setBusy(true);
    try { await declineInvite(code, reason); onDone(); } catch (e) { setMsg(e.message); setBusy(false); }
  };
  return (
    <div role="dialog" aria-modal="true" onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 50, background: "rgba(0,0,0,.6)", display: "flex", alignItems: "center", justifyContent: "center", padding: 18 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 440, background: NAVY2, borderRadius: 18, padding: 24, border: "1px solid rgba(255,255,255,.15)", animation: "cp-rise .3s both" }}>
        <div className="cp-bebas" style={{ fontSize: 34 }}>No worries.</div>
        <p style={{ color: "rgba(255,255,255,.75)", lineHeight: 1.5, fontSize: 14, margin: "6px 0 14px" }}>Mind telling us why? It helps us build something you'd want. (Optional.)</p>
        <textarea className="cp-input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Not doing draft content this year, too busy, etc." />
        {msg && <div style={{ color: "#ffb3b0", fontSize: 13, marginTop: 8 }}>{msg}</div>}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 16 }}>
          <button type="button" className="cp-ghost" onClick={onClose}>Back</button>
          <button type="button" className="cp-ghost" disabled={busy} onClick={go} style={{ borderColor: "rgba(255,255,255,.6)" }}>{busy ? "…" : "Pass on the offer"}</button>
        </div>
      </div>
    </div>
  );
}

// After committing: the stamp, what got loaded, the shirt form.
function Committed({ inv, code, first, isMobile, fresh, onShirt, preview }) {
  const loaded = [
    `We-Draft+ — free through ${CREATOR_PLUS_LABEL}`,
    "Verified badge with your socials",
    inv.photo ? "Your channel picture as your profile picture" : "Upload your own profile picture (Profile → picture)",
    "Featured on We-Draft.com/creators",
  ];
  return (
    <div style={{ maxWidth: 820, margin: "0 auto" }}>
      <div style={{ display: "inline-block", border: `5px solid ${GOLD}`, color: GOLD, borderRadius: 12, padding: "6px 22px 2px", animation: fresh ? "cp-stamp .7s both cubic-bezier(.3,1.4,.5,1)" : "none", transform: "rotate(-10deg)" }}>
        <span className="cp-bebas" style={{ fontSize: isMobile ? 48 : 72, letterSpacing: ".08em" }}>Committed</span>
      </div>
      <h2 className="cp-bebas" style={{ fontSize: isMobile ? 46 : 80, lineHeight: 0.92, margin: "26px 0 0" }}>Welcome to the team, {first}.</h2>
      <div style={{ maxWidth: 520, margin: "26px auto 0", textAlign: "left", display: "flex", flexDirection: "column", gap: 10 }}>
        {loaded.map((t, i) => (
          <div key={t} style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 16px", borderRadius: 12, background: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.1)", animation: `cp-rise .5s ${(fresh ? 0.5 : 0) + i * 0.12}s both` }}>
            <span style={{ width: 26, height: 26, borderRadius: "50%", background: "rgba(52,194,122,.2)", color: "#7ee2ad", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 900, flexShrink: 0 }}>✓</span>
            <span style={{ fontSize: 15, fontWeight: 700 }}>{t}</span>
          </div>
        ))}
      </div>
      {inv.shirtOffered && <ShirtForm inv={inv} code={code} isMobile={isMobile} onSaved={onShirt} preview={preview} />}
      <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap", marginTop: 34 }}>
        <a href="/plus" className="cp-btn" style={{ textDecoration: "none", display: "inline-block" }}>Open We-Draft+</a>
        <Link to="/profile" className="cp-ghost">Your profile</Link>
        <Link to="/creators" className="cp-ghost">Creators page</Link>
      </div>
    </div>
  );
}

const EMPTY = { size: "", name: "", line1: "", line2: "", city: "", state: "", zip: "" };
function ShirtForm({ inv, code, isMobile, onSaved, preview }) {
  const saved = inv.shirt && inv.shirt.size && inv.shirt.line1 ? inv.shirt : null;
  const [editing, setEditing] = useState(!saved);
  const [f, setF] = useState(() => ({ ...EMPTY, ...(inv.shirt || {}) }));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const locked = ["shipped", "delivered"].includes(inv.shirt?.status);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    try { await saveShirt(code, f); setEditing(false); await onSaved?.(); } catch (er) { setMsg(er.message); } finally { setBusy(false); }
  };
  const status = { ordered: "Your shirt's been ordered.", shipped: "Your shirt is on its way!", delivered: "Delivered — wear it on stream." }[inv.shirt?.status];
  return (
    <div style={{ maxWidth: 620, margin: "40px auto 0", textAlign: "left", borderRadius: 20, padding: isMobile ? 20 : 28, background: "linear-gradient(160deg, rgba(246,162,29,.14), rgba(255,255,255,.03))", border: `1px solid rgba(246,162,29,.45)` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <span style={{ fontSize: 38 }} aria-hidden="true">👕</span>
        <div>
          <div className="cp-bebas" style={{ fontSize: 32, lineHeight: 1 }}>Your free tee</div>
          <div style={{ color: "rgba(255,255,255,.75)", fontSize: 14 }}>{status || (saved ? "Got it — we'll ship it soon." : "Pick a size and tell us where to send it. US addresses only.")}</div>
        </div>
      </div>
      {inv.shirt?.tracking && <div style={{ marginTop: 12, fontSize: 14 }}>Tracking: <b>{inv.shirt.tracking}</b></div>}
      {!editing && saved ? (
        <div style={{ marginTop: 16, display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
          <div style={{ fontSize: 15, lineHeight: 1.5 }}>
            <b>Size {saved.size}</b><br />{saved.name}<br />{saved.line1}{saved.line2 ? <>, {saved.line2}</> : null}<br />{saved.city}, {saved.state} {saved.zip}
          </div>
          {!locked && <button type="button" className="cp-ghost" onClick={() => setEditing(true)}>Edit</button>}
        </div>
      ) : (
        <form onSubmit={save} style={{ marginTop: 18 }}>
          <div className="cp-bebas" style={{ fontSize: 16, letterSpacing: ".15em", color: GOLD, marginBottom: 8 }}>Size</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {SHIRT_SIZES.map((s) => (
              <button key={s} type="button" onClick={() => setF((p) => ({ ...p, size: s }))} className="cp-bebas"
                style={{ fontSize: 22, minWidth: 58, padding: "8px 12px 5px", borderRadius: 12, cursor: "pointer", border: `2px solid ${f.size === s ? GOLD : "rgba(255,255,255,.25)"}`, background: f.size === s ? GOLD : "transparent", color: f.size === s ? NAVY2 : "#fff", transition: "all .15s" }}>{s}</button>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 10, marginTop: 18 }}>
            <input className="cp-input" style={{ gridColumn: "1 / -1" }} value={f.name} onChange={set("name")} placeholder="Name on the package" autoComplete="name" required />
            <input className="cp-input" style={{ gridColumn: "1 / -1" }} value={f.line1} onChange={set("line1")} placeholder="Street address" autoComplete="address-line1" required />
            <input className="cp-input" style={{ gridColumn: "1 / -1" }} value={f.line2} onChange={set("line2")} placeholder="Apt, suite (optional)" autoComplete="address-line2" />
            <input className="cp-input" value={f.city} onChange={set("city")} placeholder="City" autoComplete="address-level2" required />
            <div style={{ display: "flex", gap: 10 }}>
              <input className="cp-input" value={f.state} onChange={set("state")} placeholder="State" maxLength={2} autoComplete="address-level1" required style={{ textTransform: "uppercase" }} />
              <input className="cp-input" value={f.zip} onChange={set("zip")} placeholder="ZIP" inputMode="numeric" autoComplete="postal-code" required />
            </div>
          </div>
          {msg && <div style={{ color: "#ffb3b0", fontSize: 14, marginTop: 10, fontWeight: 700 }}>{msg}</div>}
          <div style={{ display: "flex", gap: 10, marginTop: 18, alignItems: "center", flexWrap: "wrap" }}>
            <button type="submit" className="cp-btn" disabled={busy || preview || !f.size} style={{ fontSize: 22, padding: "12px 30px 9px" }}>{busy ? "Saving…" : "Send me the shirt"}</button>
            {saved && <button type="button" className="cp-ghost" onClick={() => { setEditing(false); setF({ ...EMPTY, ...saved }); }}>Cancel</button>}
          </div>
          <div style={{ marginTop: 10, color: "rgba(255,255,255,.5)", fontSize: 12 }}>We only use your address to ship the shirt.</div>
        </form>
      )}
    </div>
  );
}
