// src/components/ScrollToTop.jsx
//
// Site-wide: a link to a new page starts at the top. React Router (a
// BrowserRouter, not a data router) leaves the window where it was, so a
// click from halfway down one page used to land halfway down the next.
//   - new path (a link click / navigate())  → top, or the #hash target
//   - back / forward (POP)                  → left alone: the browser puts
//                                             you back where you were
//   - a replace (REPLACE)                   → left alone: pages rewrite their
//                                             own URL to match a filter (the
//                                             board's position chips)
//   - same path, new ?query                 → left alone (in-page filters)
//   - <Link state={{ keepScroll: true }}>   → left alone (opt out)
// Rendered once in App.js's MainLayout.
import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

export default function ScrollToTop() {
  const { pathname, hash, state } = useLocation();
  const navType = useNavigationType();
  const last = useRef(pathname);

  useLayoutEffect(() => {
    const changed = last.current !== pathname;
    last.current = pathname;
    if (!changed || navType !== "PUSH" || state?.keepScroll) return;
    if (hash) {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (el) { el.scrollIntoView(); return; }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash, navType, state]);

  return null;
}
