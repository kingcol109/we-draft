// src/hoops/admin/HoopsAdmin.jsx — /hoops/admin/{tab}. Contributors get the
// board jobs (to do, players, add, order, mock drafts,
// upkeep, suggestions); the rest is admin-only here and in
// firestore.rules.
import { NavLink, Navigate, useParams } from "react-router-dom";
import { useHoops } from "../lib/data";
import { Page } from "../kit";
import AdminTodo from "./AdminTodo";
import AdminPlayers from "./AdminPlayers";
import AdminAdd from "./AdminAdd";
import AdminBoard from "./AdminBoard";
import AdminMocks from "./AdminMocks";
import AdminUpkeep from "./AdminUpkeep";
import AdminSuggestions from "./AdminSuggestions";
import { AdminContributors, AdminOrder } from "./AdminSettings";

const TABS = [
  ["todo", "To Do", AdminTodo],
  ["players", "Players", AdminPlayers], ["add", "Add Players", AdminAdd], ["board", "Board Order", AdminBoard],
  ["mocks", "Weekly Mock", AdminMocks], ["upkeep", "Upkeep", AdminUpkeep], ["suggestions", "Suggestions", AdminSuggestions], ["order", "Draft Order", AdminOrder, true], ["contributors", "Contributors", AdminContributors, true],
];
export default function HoopsAdmin() {
  const { tab = "todo" } = useParams();
  const { isAdmin } = useHoops();
  const tabs = TABS.filter(([, , , adminOnly]) => isAdmin || !adminOnly);
  const Tab = tabs.find(([k]) => k === tab)?.[2];
  if (!Tab) return <Navigate to="/hoops/admin/todo" replace />;
  return (
    <Page>
      <h1 style={{ fontSize: 24, color: "#0b2545", margin: "4px 0 12px" }}>Hoops Admin</h1>
      <div className="hp-scroll" style={{ display: "flex", gap: 8, marginBottom: 16, padding: 2 }}>{tabs.map(([k, label]) => <NavLink key={k} to={`/hoops/admin/${k}`} className={`hp-pill${k === tab ? " on" : ""}`} style={{ flexShrink: 0 }}>{label}</NavLink>)}</div>
      <Tab />
    </Page>
  );
}
