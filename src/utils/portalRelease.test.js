// Who gets the new portal work before it opens (portalRelease.json).
import { renderToString } from "react-dom/server";
import { PORTAL_PUBLIC, usePortalBeta } from "./portalRelease";

let mockAuth = {};
jest.mock("../context/AuthContext", () => ({ useAuth: () => mockAuth }));
jest.mock("react-router-dom", () => ({ Navigate: () => null }), { virtual: true });

const see = (auth) => {
  mockAuth = auth;
  let out;
  const Probe = () => { out = usePortalBeta(); return null; };
  renderToString(<Probe />);
  return out;
};
const user = { uid: "u" };

test("admins and Sim Beta users see it; everyone else once it's public", () => {
  expect(see({ user, profile: { role: "admin" }, authReady: true }).on).toBe(true);
  expect(see({ user, profile: { simBeta: true }, authReady: true }).on).toBe(true);
  expect(see({ user, profile: {}, authReady: true }).on).toBe(PORTAL_PUBLIC);
  expect(see({ user: null, profile: null, authReady: true }).on).toBe(PORTAL_PUBLIC);
  expect(see({ user: null, profile: null, authReady: false }).ready).toBe(PORTAL_PUBLIC);
});
