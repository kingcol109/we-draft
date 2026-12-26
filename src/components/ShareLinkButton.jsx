// src/components/ShareLinkButton.jsx
//
// The Weekly Mock's Share (ViewMock.js's class page, WeeklyTeamMock.jsx's
// team pages): sends the page's link, not the picks — the link's own
// preview (og:image, api/mock-og.js) carries the picture, so a text shows
// the mock's card under it. Phones get the system share sheet (Messages,
// WhatsApp…) with just the title and link; elsewhere the share sheet
// (ShareSheet.jsx) with the link, Copy, Messages, Email, X and Facebook —
// no image of its own. The
// user mocks' Share (ShareMockButton.jsx) still builds its own image.
import { useState } from "react";
import ShareSheet, { shareActions } from "./ShareSheet";

// Copies text; true for 1.5 s after.
function useCopy() {
  const [done, setDone] = useState(false);
  return [done, (text) => navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })];
}

const BLUE = "#0055a5";

// A phone or tablet: its share sheet is the way to text a link.
const touchShare = () => typeof navigator !== "undefined" && !!navigator.share
  && typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;

// url: the page's canonical address; title: what the dialog and the email
// subject call it; ink / bg: the header's text and background colors (an
// outline in ink). week: { url, label } — a second link to copy, this
// week's version, which never changes (for writers citing its picks); the
// phones' system sheet sends only url.
export default function ShareLinkButton({ url, title, ink = "#fff", bg = BLUE, isMobile, week = null }) {
  const [open, setOpen] = useState(false);
  const [weekCopied, copyWeek] = useCopy();

  const onClick = async () => {
    if (touchShare()) {
      try { await navigator.share({ title, url }); return; } catch (e) { if (e?.name === "AbortError") return; }
    }
    setOpen(true);
  };

  return (
    <>
      <button onClick={onClick} style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, background: "transparent", color: ink,
        border: `2px solid ${ink}`, borderRadius: 999, padding: isMobile ? "6px 14px" : "7px 18px", fontSize: isMobile ? 11 : 12,
        fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", whiteSpace: "nowrap", fontFamily: "inherit",
      }} onMouseEnter={(e) => { e.currentTarget.style.background = ink; e.currentTarget.style.color = bg; }}
        onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = ink; }}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" /><path d="M16 6l-4-4-4 4" /><path d="M12 2v13" />
        </svg>
        Share
      </button>

      <ShareSheet open={open} onClose={() => setOpen(false)} title="Share mock draft" link={url}
        subtitle={week ? "Always the latest mock" : undefined}
        note={week ? (
          <div>
            <div style={{ fontWeight: 900, marginBottom: 4 }}>{week.label}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{week.url.replace(/^https?:\/\//, "")}</span>
              <button onClick={() => copyWeek(week.url)} style={{ border: "none", borderRadius: 8, padding: "6px 12px", background: BLUE, color: "#fff", fontWeight: 900, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>
                {weekCopied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        ) : undefined}
        actions={[
          shareActions.text(url), shareActions.email(title, `${title}

${url}`),
          shareActions.x(`https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`),
          shareActions.facebook(url),
        ]} />
    </>
  );
}
