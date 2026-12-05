// src/components/talk/BoardIcon.jsx
//
// Talk's board and toolbar icons (utils/talk.js boards, TalkFeed sorts) —
// SVG, colored with currentColor.
const P = {
  all: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.8" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.8" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.8" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.8" /></>,
  players: <><path d="M8 3.5l-4.5 3 1.8 4 1.7-.8V20.5h10V9.7l1.7.8 1.8-4-4.5-3c-.6 1.6-2.1 2.6-4 2.6S8.6 5.1 8 3.5z" /></>,
  general: <><path d="M4 5h16v10.5H10L5.5 19.5v-4H4z" /><path d="M8 9h8M8 12h5" /></>,
  "hot-takes": <><path d="M12.6 2.5c.5 3 2.4 4.7 4.1 6.6 1.7 1.9 2.8 3.9 2.8 6.4a7.5 7.5 0 0 1-15 0c0-2.6 1.2-4.6 2.8-6 .2 1.8 1 3 2.4 3.6-.5-3.9.8-7.6 2.9-10.6z" /></>,
  "mock-drafts": <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V2.8h6V4M8.5 9.5h7M8.5 13h7M8.5 16.5h4.5" /></>,
  "class-2027": <><path d="M12 4L2.5 9 12 14l9.5-5z" /><path d="M6.5 11.2v4.3c1.4 1.6 3.3 2.4 5.5 2.4s4.1-.8 5.5-2.4v-4.3M21.5 9v5" /></>,
  "transfer-portal": <><path d="M4 8h13l-3.5-3.5" /><path d="M20 16H7l3.5 3.5" /></>,
  nfl: <><path d="M12 3l8 3v5.5c0 4.6-3.3 8.4-8 9.5-4.7-1.1-8-4.9-8-9.5V6z" /></>,
  hot: <><path d="M12.6 2.5c.5 3 2.4 4.7 4.1 6.6 1.7 1.9 2.8 3.9 2.8 6.4a7.5 7.5 0 0 1-15 0c0-2.6 1.2-4.6 2.8-6 .2 1.8 1 3 2.4 3.6-.5-3.9.8-7.6 2.9-10.6z" /></>,
  new: <><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8" /></>,
  top: <><path d="M4 20h16" /><rect x="5.5" y="12" width="3.5" height="6" rx="1" /><rect x="10.25" y="7" width="3.5" height="11" rx="1" /><rect x="15" y="3.5" width="3.5" height="14.5" rx="1" /></>,
  comment: <><path d="M4 5h16v10.5H10L5.5 19.5v-4H4z" /></>,
  flag: <><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></>,
  trash: <><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13" /></>,
  pen: <><path d="M15.5 4.5l4 4L9 19H5v-4z" /></>,
  shield: <><path d="M12 3l8 3v5.5c0 4.6-3.3 8.4-8 9.5-4.7-1.1-8-4.9-8-9.5V6z" /><path d="M8.5 12l2.5 2.5 4.5-5" /></>,
};

export default function BoardIcon({ name, size = 18, strokeWidth = 2, fill = false, style }) {
  const body = P[name] || P.general;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: "block", flexShrink: 0, ...style }}>
      {body}
    </svg>
  );
}
