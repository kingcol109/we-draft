// src/components/prospectSim/MockViewer.jsx — a We-Draft.com mock draft
// (draft.js runMock), round by round, his pick highlighted. Desktop: a
// centered window; phone: a bottom sheet.
import { useState } from "react";
import { createPortal } from "react-dom";
import { useFullscreenHost } from "./EventRoom";
import { GOLD, LINE, MUTED, SOFT, BEBAS, BODY, H, label, Logo, Sheet, useMobile } from "./ui";

const teamName = (data, t) => { const b = data?.branding?.[t]; return b?.Team ? `${b.City || ""} ${b.Team}`.trim() : t; };
const teamLogo = (data, t) => data?.branding?.[t]?.LogoDark || data?.branding?.[t]?.Logo1 || "";

export function MockViewer({ mock, data, onClose }) {
  const host = useFullscreenHost();
  const m = useMobile();
  const [round, setRound] = useState(mock.you?.round && mock.you.round <= 7 ? mock.you.round : 1);
  const rounds = [...new Set(mock.picks.map((p) => p[1]))];
  const rows = mock.picks.filter((p) => p[1] === round);
  const body = (
    <>
      <div style={{ padding: m ? "4px 16px 10px" : "18px 20px 10px", borderBottom: `1px solid ${LINE}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <img src="/wd-icon.png" alt="" width={26} height={26} style={{ borderRadius: 5 }} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ ...label, color: GOLD, fontSize: 10 }}>{mock.note?.toUpperCase()}</div>
            <div style={{ ...H, fontSize: m ? 22 : 26, lineHeight: 1.05 }}>{mock.title.toUpperCase()}</div>
          </div>
          {!m && <button onClick={onClose} aria-label="Close" style={{ minWidth: 40, minHeight: 40, borderRadius: 999, border: `1px solid ${LINE}`, background: "transparent", color: "#fff", fontSize: 18, cursor: "pointer" }}>✕</button>}
        </div>
        <div style={{ color: SOFT, fontSize: 13, fontWeight: 700, marginTop: 8 }}>
          {mock.you ? <>You go <b style={{ color: GOLD }}>No. {mock.you.pick}</b> to the {teamName(data, mock.you.team)} (Round {mock.you.round}).</> : "You go undrafted in this one."}
        </div>
        <div style={{ display: "flex", gap: 6, marginTop: 10, overflowX: "auto" }} className="ps-noscroll">
          {rounds.map((r) => (
            <button key={r} onClick={() => setRound(r)} style={{ flexShrink: 0, minHeight: 36, minWidth: 48, padding: "0 10px", borderRadius: 999, border: `1px solid ${round === r ? GOLD : LINE}`, background: round === r ? "rgba(246,162,29,.14)" : "#0b1426", color: round === r ? GOLD : "#fff", fontFamily: BEBAS, fontSize: 16, cursor: "pointer" }}>
              RD {r}{mock.you?.round === r ? " ★" : ""}
            </button>
          ))}
        </div>
      </div>
      <div className="ps-scroll" style={{ overflowY: "auto", flex: 1, minHeight: 0 }}>
        {rows.map(([n, , team, name, pos, school, you]) => (
          <div key={n} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 16px", borderBottom: `1px solid ${LINE}`, background: you ? "rgba(246,162,29,.16)" : "transparent" }}>
            <span style={{ width: 32, flexShrink: 0, fontFamily: BEBAS, fontSize: 18, color: you ? GOLD : MUTED }}>{n}</span>
            <Logo src={teamLogo(data, team)} size={26} />
            <div style={{ flex: 1, minWidth: 0, fontFamily: BODY }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: you ? GOLD : "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</div>
              <div style={{ fontSize: 11, fontWeight: 700, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{pos} · {school} · {teamName(data, team)}</div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
  if (m) return <Sheet onClose={onClose}>{body}</Sheet>;
  return createPortal(
    <div className="ps-fade" onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 10002, background: "rgba(3,7,14,.7)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-label={mock.title} style={{ width: "min(620px, 100%)", height: "min(760px, 90vh)", display: "flex", flexDirection: "column", background: "linear-gradient(180deg,#111c33,#0b1426)", border: `1px solid ${LINE}`, borderRadius: 20, overflow: "hidden", boxShadow: "0 30px 80px rgba(0,0,0,.6)", color: "#fff" }}>
        {body}
      </div>
    </div>,
    host,
  );
}
