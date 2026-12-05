// src/components/terminal/PrintMenu.jsx — "Print" on a We-Draft+ player
// page, and the terminal's Print tab (user, 2026-12-05: "clicking print
// should not go directly to printer UI, we should let user edit the page
// before he does so"). Both are Profile → My Binder (MyBinderTab): the page
// opens in its preview with the layout editor beside it — version (my
// evaluation / community / fill-in), blocks, colors, where the ranks come
// from (Whiteboard first, by default) — and Print is the last step.
import React, { useEffect, useState } from "react";
import MyBinderTab from "../profileHub/MyBinderTab";
import { PrintThemeContext, PRINT_DARK } from "../print/printTheme";
import { T } from "./theme";

// In the terminal's own colors (print/printTheme.js PRINT_DARK); only the
// paper previews stay white.
const Dark = ({ children }) => <PrintThemeContext.Provider value={PRINT_DARK}>{children}</PrintThemeContext.Provider>;

// The terminal's Print tab: pick players, preview, edit, print.
export function PrintMode({ uid, isMobile }) {
  return (
    <div style={{ maxWidth: 1180, margin: "0 auto" }}>
      <Dark><MyBinderTab uid={uid} isMobile={isMobile} openEvals /></Dark>
    </div>
  );
}

// The player header's button → this player's page, ready to edit.
export default function PrintMenu({ uid, playerId, isMobile }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <>
      <button type="button" className="st-btn" onClick={() => setOpen(true)} title="Print this player — edit the page first">🖨 Print</button>
      {open && (
        <div onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 2500, background: "rgba(3,5,10,.7)", overflowY: "auto", padding: isMobile ? 8 : "30px 20px" }}>
          <div onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Print" style={{ maxWidth: 1180, margin: "0 auto", background: T.bg, borderRadius: 18, border: `1px solid ${T.line2}`, padding: isMobile ? 10 : 18 }}>
            <Dark><MyBinderTab uid={uid} isMobile={isMobile} startIds={[playerId]} onClose={() => setOpen(false)} /></Dark>
          </div>
        </div>
      )}
    </>
  );
}
