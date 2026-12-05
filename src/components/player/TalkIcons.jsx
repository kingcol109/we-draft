// src/components/player/TalkIcons.jsx
//
// The Talk tab's reaction icons (PlayerTalk.jsx): Like, Hype, Bust, Gem.
// Drawn as SVG (no emoji, so they look the same on every phone/OS) and
// colored with currentColor — the button sets the color: the reaction's
// own color when off, white on the colored fill when picked. Inner faces
// use lower opacity of the same color for depth.
// inner: color of the detail lines/faces — white on a colored icon, the
// button's own color once the icon itself turns white (picked).
export function TalkIcon({ name, size = 22, filled = true, inner = "#fff" }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": true, style: { display: "block" } };
  switch (name) {
    case "like":
      return (
        <svg {...common}>
          <path d="M12 20.6s-7.6-4.5-9.5-9.3C1 7.6 3.3 4 6.8 4c2.1 0 3.7 1.2 5.2 3.1C13.5 5.2 15.1 4 17.2 4c3.5 0 5.8 3.6 4.3 7.3-1.9 4.8-9.5 9.3-9.5 9.3z"
            fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={filled ? 0 : 2.2} strokeLinejoin="round" />
          {filled && <path d="M6.6 6.6c-1.6.2-2.6 1.7-2.4 3.3" fill="none" stroke={inner} strokeOpacity="0.45" strokeWidth="1.6" strokeLinecap="round" />}
        </svg>
      );
    case "hype":
      return (
        <svg {...common}>
          <path d="M12.6 1.8c.5 3 2.4 4.7 4.1 6.6 1.7 1.9 2.8 3.9 2.8 6.4a7.5 7.5 0 0 1-15 0c0-2.6 1.2-4.6 2.8-6 .2 1.8 1 3 2.4 3.6-.5-3.9.8-7.6 2.9-10.6z" fill="currentColor" />
          <path d="M12.2 12.2c1.9 1.5 3.1 2.9 3.1 4.8a3.3 3.3 0 0 1-6.6 0c0-1.4.8-2.5 1.8-3.3.1.9.6 1.5 1.2 1.7-.2-1.2 0-2.2.5-3.2z" fill={inner} fillOpacity="0.55" />
        </svg>
      );
    case "bust":
      // A falling stock line — "he won't live up to it".
      return (
        <svg {...common}>
          <path d="M2.5 5.5l6.2 6.2 3.8-3.8 7.6 7.6" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M21.6 10.2v7.4h-7.4z" fill="currentColor" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M2.5 21h19" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "gem":
      return (
        <svg {...common}>
          <path d="M6.4 3h11.2l4.6 6.3L12 21.4 1.8 9.3z" fill="currentColor" />
          <path d="M1.8 9.3h20.4M9 3L7.4 9.3 12 21.4l4.6-12.1L15 3" fill="none" stroke={inner} strokeOpacity="0.55" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M7.4 9.3L9 3h6l1.6 6.3z" fill={inner} fillOpacity="0.25" />
        </svg>
      );
    default:
      return null;
  }
}
