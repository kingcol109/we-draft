// src/components/portal/FanFavorites.jsx
//
// Portal News: who fans sign most in the Portal Sim, by position, each with
// his top three schools in the mock portal (user, 2027-01-02). A position's
// own page gets ten; the main page the top three at every position.
// mock: utils/portalMock.js fetchPortalMock + teams.
import { Link } from "react-router-dom";
import TransferStars from "../TransferStars";
import { NEWS_POSITIONS, NEWS_POSITION_PLURAL } from "../../utils/portalNews";
import { MOCK_PATH } from "../../utils/portalMock";
import { BLUE, BODY, CARD, FanHead, GREY, HEAD, Headshot, INK, OddsRow, PlayerName, schoolName } from "./FanBits";

export default function FanFavorites({ mock, pos = "", isMobile }) {
  if (!mock) return null;
  const at = (p) => (mock.popular?.[p] || []).map((id) => mock.byId.get(String(id))).filter(Boolean).slice(0, pos ? 10 : 3);
  const groups = (pos ? [pos] : NEWS_POSITIONS).map((p) => [p, at(p)]).filter(([, l]) => l.length);
  if (!groups.length) return null;
  return (
    <section aria-label="Who fans sign most" style={{ marginTop: isMobile ? 28 : 36 }}>
      <FanHead isMobile={isMobile} sub="Counted over every finished run of the Portal Sim, with the schools that land each player most in the mock portal.">{pos ? `The ${NEWS_POSITION_PLURAL[pos]} Fans Sign Most` : "Who Fans Sign Most"}</FanHead>
      <div style={{ display: "grid", gap: 12 }}>
        {groups.map(([p, list]) => (
          <div key={p} style={{ ...CARD, overflow: "hidden" }}>
            {!pos && (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: isMobile ? "10px 12px" : "10px 18px", background: "#f4f7fb" }}>
                <h3 style={{ margin: 0, fontFamily: HEAD, fontSize: 17, fontWeight: 900, color: INK }}>{NEWS_POSITION_PLURAL[p]}</h3>
                <Link to={`${MOCK_PATH}/${p.toLowerCase()}`} style={{ padding: "8px 0", fontFamily: BODY, fontSize: 13, fontWeight: 900, color: BLUE, textDecoration: "none", whiteSpace: "nowrap" }}>{p} mock →</Link>
              </div>
            )}
            <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {list.map((x, i) => (
                <li key={x.id} style={{ display: "flex", flexWrap: isMobile ? "wrap" : "nowrap", alignItems: "center", gap: isMobile ? "6px 10px" : 14, padding: isMobile ? "11px 12px" : "11px 18px", borderTop: i ? "1px solid #eef1f5" : "none" }}>
                  <span style={{ width: 22, textAlign: "center", fontFamily: HEAD, fontSize: 17, fontWeight: 900, color: INK }}>{i + 1}</span>
                  <Headshot p={x} brand={mock.teams?.[x.from]} size={44} />
                  <span style={{ flex: 1, minWidth: 0, fontFamily: BODY }}>
                    <PlayerName p={x} style={{ fontSize: 16, fontWeight: 900, color: BLUE }} />
                    <span style={{ display: "block", fontSize: 13, fontWeight: 700, color: GREY }}>{schoolName(mock.teams, x.from, x.fn)}{x.sims >= 10 ? `, signed ${x.sims.toLocaleString("en-US")} times` : ""}</span>
                  </span>
                  {x.s ? <TransferStars stars={x.s} size="sm" /> : null}
                  <span style={{ width: isMobile ? "100%" : 250, paddingLeft: isMobile ? 32 : 0, boxSizing: "border-box" }}><OddsRow odds={x.odds || []} teams={mock.teams} /></span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
      <Link to={pos ? `${MOCK_PATH}/${pos.toLowerCase()}` : MOCK_PATH} style={{ display: "block", padding: "14px 4px 0", fontFamily: BODY, fontSize: 15, fontWeight: 900, color: BLUE, textDecoration: "none" }}>{pos ? `See every ${pos} in the mock portal` : "See the full mock portal"} →</Link>
    </section>
  );
}
