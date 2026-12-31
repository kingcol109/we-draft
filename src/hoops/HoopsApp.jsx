// src/hoops/HoopsApp.jsx — We-Draft Hoops, the basketball side of the site
// (/hoops/*). Its own nav, data (lib/data.js) and admin.
//
// Closed to the public for now: admins and Hoops contributors only, enforced
// by firestore.rules (isHoops) and api/hoops.js too. Anyone else gets the
// site's own 404. To open it: those two checks, the gate here, and the
// noindex below.
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import HoopsLogo from "../assets/HoopsLogo.png";
import LoadingSpinner from "../components/LoadingSpinner";
import { HoopsProvider, useHoops } from "./lib/data";
import { useHoopsAccess } from "./lib/access";
import Suggest from "./Suggest";
import { MAIN_CLASS } from "./lib/constants";
import { Empty, HEAD, HoopsCss, ORANGE, Page, useIsMobile } from "./kit";

const HoopsHome = lazy(() => import("./HoopsHome"));
const HoopsBoard = lazy(() => import("./HoopsBoard"));
const HoopsPlayer = lazy(() => import("./HoopsPlayer"));
const HoopsSim = lazy(() => import("./HoopsSim"));
const HoopsMocks = lazy(() => import("./HoopsMocks"));
const HoopsAdmin = lazy(() => import("./admin/HoopsAdmin"));

const Spinner = () => <LoadingSpinner label="Loading" size={48} minHeight="calc(60vh / var(--pz, 1))" />;

export default function HoopsApp({ notFound }) {
  const access = useHoopsAccess();
  const mobile = useIsMobile();
  // The sim's dark stage runs right up to the nav (SimFrame pulls itself up by the site's own padding).
  const top = useLocation().pathname.startsWith("/hoops/draftsim") ? (mobile ? 8 : 0) : 14;
  const head = <Helmet><title>We-Draft Hoops</title><meta name="robots" content="noindex, nofollow" /></Helmet>;
  if (!access.ready) return <>{head}<Spinner /></>;
  if (!access.allowed) return <>{head}{notFound}</>;
  return <HoopsProvider access={access}>{head}<HoopsCss /><HoopsNav /><div className="hp" style={{ paddingTop: top }}><HoopsRoutes /></div><Suggest /></HoopsProvider>;
}

function HoopsRoutes() {
  const { status, reload } = useHoops();
  if (status === "loading") return <Spinner />;
  if (status === "error") return <Page><div className="hp-card"><Empty title="We-Draft Hoops didn't load"><button type="button" className="hp-btn" style={{ marginTop: 10 }} onClick={reload}>Try again</button></Empty></div></Page>;
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route index element={<HoopsHome />} />
        <Route path="board" element={<Navigate to={`/hoops/board/${MAIN_CLASS}`} replace />} />
        <Route path="board/:year/:pos?" element={<HoopsBoard />} />
        <Route path="my-board/:year?" element={<HoopsBoard mine />} />
        <Route path="player/:slug" element={<HoopsPlayer />} />
        <Route path="draftsim" element={<HoopsSim />} />
        <Route path="mocks/:id?" element={<HoopsMocks />} />
        <Route path="admin/:tab?" element={<HoopsAdmin />} />
        <Route path="*" element={<Page><div className="hp-card"><Empty title="Page not found"><Link to="/hoops">Back to We-Draft Hoops</Link></Empty></div></Page>} />
      </Routes>
    </Suspense>
  );
}

const LINKS = [["/hoops/board", "Board"], ["/hoops/my-board", "My Board"], ["/hoops/draftsim", "Draft Sim"], ["/hoops/mocks", "Weekly Mock"], ["/hoops/admin", "Admin"]];
// A running draft tucks the nav away, as it does football's (utils/navTuck.js);
// the arrow brings it back.
function useTucked(mobile) {
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    const on = (e) => setTucked(!!e.detail);
    window.addEventListener("wd-nav-tuck", on);
    return () => window.removeEventListener("wd-nav-tuck", on);
  }, []);
  const hide = tucked && !mobile;
  useEffect(() => {
    document.documentElement.classList.toggle("wd-nav-tucked", hide);
    window.dispatchEvent(new Event("wd-nav-change"));
    return () => document.documentElement.classList.remove("wd-nav-tucked");
  }, [hide]);
  return [hide, () => setTucked(false)];
}
function HoopsNav() {
  const mobile = useIsMobile(900);
  const [tucked, untuck] = useTucked(useIsMobile());
  const links = LINKS.map(([to, label]) => (
    <NavLink key={to} to={to} style={({ isActive }) => ({ flexShrink: 0, color: "#fff", textDecoration: "none", font: `900 13px ${HEAD}`, letterSpacing: ".06em", textTransform: "uppercase", padding: "8px 2px 6px", borderBottom: `3px solid ${isActive ? ORANGE : "transparent"}`, whiteSpace: "nowrap" })}>{label}</NavLink>
  ));
  const football = <Link to="/profile" style={{ flexShrink: 0, alignSelf: "center", color: "rgba(255,255,255,.85)", fontSize: 13, fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap" }}>Football site</Link>;
  return (
    <>
      {tucked && <button type="button" onClick={untuck} aria-label="Show the menu" title="Show the menu" style={{ position: "fixed", top: 0, left: "50%", transform: "translateX(-50%)", zIndex: 10002, border: 0, borderRadius: "0 0 10px 10px", background: "#0055a5", color: "#fff", padding: "2px 18px 4px", fontSize: 11, lineHeight: 1.2, cursor: "pointer" }}>▼</button>}
      <nav aria-label="We-Draft Hoops" className="wd-navbar-wrap" style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 100, height: 66, boxSizing: "border-box", background: "linear-gradient(100deg, #003f7d, #0055a5 60%, #0a66bd)", borderBottom: `3px solid ${ORANGE}`, boxShadow: "0 3px 14px rgba(0,30,70,.25)", display: "flex", alignItems: "center", gap: 24, padding: "0 18px" }}>
        <Link to="/hoops" aria-label="We-Draft Hoops home" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none" }}>
          <img src={HoopsLogo} alt="We-Draft.com" style={{ height: mobile ? 26 : 36, width: "auto" }} />
          <span style={{ background: ORANGE, color: "#fff", font: `italic 900 ${mobile ? 15 : 19}px ${HEAD}`, padding: "4px 10px 5px", borderRadius: 7 }}>HOOPS</span>
        </Link>
        <span style={{ flex: 1 }} />
        {!mobile && links}
        {!mobile && football}
      </nav>
      {mobile && <div className="hp-scroll" style={{ display: "flex", gap: 20, padding: "4px 16px 0", background: "#003f7d" }}>{links}{football}</div>}
    </>
  );
}
