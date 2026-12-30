// src/components/WeeklyBox.jsx — the weekly email checkbox (utils/emailPrefs.js
// useWeeklyBox): sign-up, the new-account screen and the account notice.
export default function WeeklyBox({ box, style }) {
  return (
    <label style={{ display: "flex", alignItems: "flex-start", gap: "10px", fontSize: "13px", fontWeight: 700, fontFamily: "Arial, sans-serif", color: "#444", lineHeight: 1.4, cursor: "pointer", ...style }}>
      <input type="checkbox" checked={box.weekly} onChange={box.onChange} style={{ width: "18px", height: "18px", margin: 0, flexShrink: 0, accentColor: "#0055a5", cursor: "pointer" }} />
      <span>Email me weekly updates from We-Draft.com. Unsubscribe anytime.</span>
    </label>
  );
}
