import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import AvatarPicker from "./AvatarPicker";
import { resolveAvatar } from "./UserAvatar";

const mockSetDoc = jest.fn(() => Promise.resolve());
jest.mock("firebase/firestore", () => ({ doc: (...a) => a.slice(1).join("/"), setDoc: (...a) => mockSetDoc(...a), deleteField: () => "DELETE" }));
jest.mock("../firebase", () => ({ db: {} }));
const mockPatchProfile = jest.fn();
jest.mock("../context/AuthContext", () => ({ useAuth: () => ({ user: { uid: "u1" }, profile: { role: "public" }, patchProfile: mockPatchProfile }) }));
jest.mock("../utils/siteSnapshots", () => ({
  getSiteSnapshot: (id) => Promise.resolve(id === "_nflBranding"
    ? { teams: {
      DAL: { City: "Dallas", Team: "Cowboys", Color1: "#041E42", Logo1: "dal.png", LogoDark: "", Logo2: "dal2.png" },
      PIT: { City: "Pittsburgh", Team: "Steelers", Color1: "#FFB612", Logo1: "pit.png", LogoDark: "", Logo2: "" },
    } }
    : { teams: { texas: { School: "Texas", Mascot: "Longhorns", Color1: "#BF5700", Logo1: "tx.png", LogoDark: "txd.png", Logo2: "tx2.png" } } }),
}));

test("resolveAvatar: main/alt, light/dark, fallback", () => {
  const cat = { nfl: { DAL: { Color1: "#041E42", Logo1: "dal.png", LogoDark: "", Logo2: "dal2.png" }, PIT: { Color1: "#FFB612", Logo1: "pit.png", Logo2: "" } }, cfb: { Texas: { Color1: "#BF5700", Logo1: "tx.png", LogoDark: "txd.png", Logo2: "tx2.png" } } };
  expect(resolveAvatar({ kind: "nfl", id: "DAL", dark: false }, cat)).toEqual({ src: "dal.png", bg: "#fff" });
  expect(resolveAvatar({ kind: "nfl", id: "DAL", dark: true }, cat)).toEqual({ src: "dal.png", bg: "#041E42" });
  expect(resolveAvatar({ kind: "nfl", id: "DAL", dark: true, alt: true }, cat)).toEqual({ src: "dal2.png", bg: "#041E42" });
  expect(resolveAvatar({ kind: "cfb", id: "Texas", dark: true }, cat)).toEqual({ src: "txd.png", bg: "#BF5700" });
  expect(resolveAvatar({ kind: "nfl", id: "PIT", alt: true }, cat)).toEqual({ src: "pit.png", bg: "#fff" }); // no alt → main
  expect(resolveAvatar({ kind: "kc" }, cat).full).toBe(true);
  expect(resolveAvatar({ kind: "draft" }, cat).src).toBe("/logos/nfl-draft-2027.png");
});

test("picker: Alt hides teams without one, saves alt pick; no King Cold for non-admins", async () => {
  render(<AvatarPicker open onClose={() => {}} current={null} name="Tester" />);
  await screen.findByTitle("Cowboys");
  expect(screen.getByTitle("Steelers")).toBeTruthy();
  fireEvent.click(screen.getByText("Alt"));
  expect(screen.queryByTitle("Steelers")).toBeNull();
  fireEvent.click(screen.getByTitle("Cowboys"));
  expect(screen.getByText("Dallas Cowboys (Alt)")).toBeTruthy();
  fireEvent.click(screen.getByText("Save"));
  await waitFor(() => expect(mockSetDoc).toHaveBeenCalled());
  expect(mockSetDoc.mock.calls[0][1]).toEqual({ avatar: { kind: "nfl", id: "DAL", dark: false, alt: true } });
  expect(mockPatchProfile).toHaveBeenCalledWith({ avatar: { kind: "nfl", id: "DAL", dark: false, alt: true } });
  fireEvent.click(screen.getByText("Other", { selector: "button" }));
  expect(screen.getByTitle("NFL Draft")).toBeTruthy();
  expect(screen.getByTitle("We-Draft.com")).toBeTruthy();
  expect(screen.queryByTitle("King Cold")).toBeNull();
});
