// removeCompletely: out of the portal with no trail (user, 2027-01-01).
import { getDoc, updateDoc } from "firebase/firestore";
import { removeCompletely } from "./portalManualStore";

jest.mock("../firebase", () => ({ db: {} }));
jest.mock("../components/AdminEligibility", () => ({ classChange: jest.fn() }));
jest.mock("./portalData", () => ({ manualKey: (e) => e.pid, starsWithLocks: () => null }));
jest.mock("firebase/firestore", () => ({
  deleteField: jest.fn(), serverTimestamp: jest.fn(), setDoc: jest.fn(), getDoc: jest.fn(), updateDoc: jest.fn(), doc: jest.fn(),
  FieldPath: function FieldPath(...p) { this.p = p; },
}));

let docs;
beforeEach(() => {
  const fs = require("firebase/firestore");
  fs.deleteField.mockReturnValue("DEL");
  fs.serverTimestamp.mockReturnValue("NOW");
  fs.doc.mockImplementation((db, ...p) => p.join("/"));
  updateDoc.mockReset();
  getDoc.mockImplementation(async (ref) => {
    const k = Object.keys(docs).find((x) => ref.startsWith(x));
    return { exists: () => !!k, data: () => (k ? docs[k] : undefined) };
  });
  docs = {
    "players/row_1": { InPortal: false, PortalWithdrawnAt: 1, PortalEnteredAt: 1, PortalCycle: "2027" },
    "transferPortal/": { matches: [{ key: "a|usc|2027", playerIds: ["row_1"] }, { key: "b|usc|2027", playerIds: ["row_2"] }] },
    "config/portalManual": { entries: { 55: { pid: "55", wd: "row_1" }, 66: { pid: "66", wd: "row_2" } } },
  };
});

test("clears his record, his manual entry and CFBD's suggestion — nobody else's", async () => {
  expect(await removeCompletely({ wd: "row_1" })).toEqual(["55"]);
  const [dismiss, player, manual, ...rest] = updateDoc.mock.calls;
  expect(rest).toEqual([]);
  expect(dismiss.slice(1).map((x) => x.p || x)).toEqual([["dismissed", "a|usc|2027#row_1"], true]);
  expect(player[0]).toBe("players/row_1");
  expect(player[1]).toMatchObject({ InPortal: false, PortalEnteredAt: "DEL", PortalWithdrawnAt: "DEL", PortalCommittedAt: "DEL", PortalCycle: "DEL" });
  expect(player[1].School).toBeUndefined();
  expect(manual.slice(1).map((x) => x.p || x)).toEqual([["entries", "55"], "DEL"]);
});

test("a player not on We-Draft: just his manual entry", async () => {
  docs["config/portalManual"].entries["m:x|utah"] = { n: "X" };
  expect(await removeCompletely({ key: "m:x|utah" })).toEqual(["m:x|utah"]);
  expect(updateDoc).toHaveBeenCalledTimes(1);
});

test("refuses a committed player", async () => {
  docs["players/row_1"] = { InPortal: false, PortalCommittedAt: 1, School: "Iowa" };
  await expect(removeCompletely({ wd: "row_1" })).rejects.toThrow(/committed/);
  expect(updateDoc).not.toHaveBeenCalled();
});
