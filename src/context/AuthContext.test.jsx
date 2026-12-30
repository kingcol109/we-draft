// Confirming an email address before a new password account counts.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AuthProvider, useAuth } from "./AuthContext";
import AuthModal from "../components/AuthModal";
import AccountNotice from "../components/AccountNotice";

const mockDocs = {};
const mockAuth = { currentUser: null };
let mockListener;
const mockSend = jest.fn(async () => {});
let mockGoogle;
const mockCountry = { value: "US" };
const mockEmit = async (u) => { mockAuth.currentUser = u; await mockListener(u); };
jest.mock("../components/AvatarPicker", () => () => null);
jest.mock("../components/UserAvatar", () => () => null);
jest.mock("../firebase", () => ({ get auth() { return mockAuth; }, db: {}, provider: {} }));
jest.mock("../utils/accountVisits", () => ({ countAccountVisit: () => {} }));
jest.mock("react-router-dom", () => ({ useLocation: () => ({ pathname: "/" }) }), { virtual: true });
jest.mock("firebase/auth", () => ({
  onAuthStateChanged: (a, cb) => { mockListener = cb; cb(null); return () => {}; },
  createUserWithEmailAndPassword: async (a, email) => { const u = global.mkUser("new", email); mockEmit(u); return { user: u }; },
  signInWithEmailAndPassword: async (a, email) => { const u = global.mkUser(email.split("@")[0], email); mockEmit(u); return { user: u }; },
  signInWithPopup: async () => { await mockEmit(mockGoogle); return { user: mockGoogle }; },
  sendEmailVerification: (...a) => mockSend(...a),
  sendPasswordResetEmail: async () => {}, signOut: async () => mockEmit(null), browserPopupRedirectResolver: {},
}));
jest.mock("firebase/firestore", () => ({
  doc: (db, ...p) => p.join("/"),
  getDoc: async (p) => ({ exists: () => p in mockDocs, data: () => mockDocs[p] }),
  setDoc: async (p, d) => { mockDocs[p] = { ...mockDocs[p], ...d }; },
  updateDoc: async (p, d) => { if (!(p in mockDocs)) throw new Error("not-found"); Object.assign(mockDocs[p], d); },
  collection: (db, p) => p, where: (...a) => a, query: (c, w) => ({ c, w }), getDocs: async ({ c, w }) => ({ docs: Object.keys(mockDocs).filter((k) => k.startsWith(`${c}/`) && mockDocs[k][w[0]] === w[2]).map((k) => ({ id: k.split("/")[1] })) }), serverTimestamp: () => "now",
}));
global.mkUser = (uid, email, over = {}) => ({ uid, email, emailVerified: false, providerData: [{ providerId: "password" }], getIdToken: async () => "t", async getIdTokenResult() { return { claims: { email, email_verified: this.emailVerified } }; }, reload: jest.fn(async () => {}), ...over });

let ctx;
const Probe = () => { ctx = useAuth(); return null; };
const start = async (country = "US") => {
  mockCountry.value = country;
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ country: mockCountry.value }) }));
  render(<AuthProvider><Probe /><AuthModal /><AccountNotice /></AuthProvider>);
  await act(async () => {});
};
const fillSignup = async () => {
  await act(async () => { ctx.openAuthModal("signup"); });
  fireEvent.change(screen.getByPlaceholderText("Email address"), { target: { value: "a@b.com" } });
  fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "secret1" } });
  fireEvent.change(screen.getByPlaceholderText("Confirm password"), { target: { value: "secret1" } });
};
beforeEach(() => { Object.keys(mockDocs).forEach((k) => delete mockDocs[k]); mockAuth.currentUser = null; mockSend.mockReset(); mockSend.mockResolvedValue(); localStorage.clear(); });
afterEach(cleanup);

test("a new password account waits for its link, then becomes a user", async () => {
  await start();
  await fillSignup();
  expect(screen.getByRole("checkbox").checked).toBe(true); // US
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Create Account" })); });
  await waitFor(() => screen.getByText("Confirm Your Email"));
  expect(ctx.user).toBe(null);
  expect(ctx.pendingUser.uid).toBe("new");
  expect(mockSend).toHaveBeenCalledTimes(1);
  expect(mockDocs["users/new"]).toBeUndefined();
  expect(mockDocs["emailPrefs/new"]).toMatchObject({ weekly: true, preChecked: true, country: "US", source: "signup" });
  await act(async () => { fireEvent.click(screen.getByText("I clicked the link")); });
  screen.getByText(/Not confirmed yet/);
  mockAuth.currentUser.emailVerified = true;
  await act(async () => { fireEvent.click(screen.getByText("I clicked the link")); });
  await waitFor(() => expect(ctx.user?.uid).toBe("new"));
  expect("email" in mockDocs["users/new"]).toBe(false);
  expect(mockDocs["accountEmails/new"]).toEqual({ email: "a@b.com" });
  // Then the set-up screen, which keeps the choice from the form.
  await waitFor(() => expect(screen.getByRole("checkbox").checked).toBe(true));
  mockDocs["users/other"] = { usernameLower: "taken name" };
  const name = screen.getByLabelText("Display name");
  for (const [v, error] of [["abc", /at least 6/], ["Taken Name", /taken/]]) {
    fireEvent.change(name, { target: { value: v } });
    await act(async () => { fireEvent.click(screen.getByText("Save and continue")); });
    screen.getByText(error);
  }
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.change(name, { target: { value: "Film Watcher" } });
  await act(async () => { fireEvent.click(screen.getByText("Save and continue")); });
  expect(ctx.profile.username).toBe("Film Watcher");
  expect("email" in mockDocs["users/new"]).toBe(false);
  expect(mockDocs["emailPrefs/new"]).toMatchObject({ weekly: false, confirmed: true, email: "a@b.com", source: "welcome" });
  expect(ctx.justCreated).toBe(false);
  expect(ctx.authModalOpen).toBe(false);
});
test("a failed confirmation email says so", async () => {
  mockSend.mockRejectedValue(new Error("x"));
  await start(); await fillSignup();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Create Account" })); });
  await waitFor(() => screen.getByText(/didn't send/));
});
test("an existing unconfirmed account carries on, with a notice", async () => {
  mockDocs["users/old"] = { username: "Old" };
  await start();
  await act(async () => { ctx.openAuthModal("signin"); });
  fireEvent.change(screen.getByPlaceholderText("Email address"), { target: { value: "old@b.com" } });
  fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "secret1" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign In" })); });
  await waitFor(() => expect(ctx.authModalOpen).toBe(false));
  expect(ctx.user.uid).toBe("old");
  expect(ctx.profile.username).toBe("Old");
  await waitFor(() => expect(screen.getByRole("checkbox").checked).toBe(true));
  await act(async () => { fireEvent.click(screen.getByText("Send link")); });
  expect(mockDocs["emailPrefs/old"]).toMatchObject({ weekly: true, preChecked: true, confirmed: false, source: "prompt" });
  expect(mockSend).toHaveBeenCalledTimes(1);
  mockAuth.currentUser.emailVerified = true;
  await act(async () => { fireEvent.focus(window); });
  await waitFor(() => expect(ctx.emailUnconfirmed).toBe(false));
  await waitFor(() => expect(mockDocs["emailPrefs/old"].confirmed).toBe(true));
});
test("an unconfirmed account signing back in gets the confirm screen", async () => {
  await start();
  await act(async () => { ctx.openAuthModal("signin"); });
  fireEvent.change(screen.getByPlaceholderText("Email address"), { target: { value: "late@b.com" } });
  fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "secret1" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign In" })); });
  await waitFor(() => screen.getByText("Confirm Your Email"));
  expect(ctx.user).toBe(null);
});
test("Google skips it; an earlier choice about the weekly email stands", async () => {
  mockGoogle = global.mkUser("goog", "g@b.com", { emailVerified: true, providerData: [{ providerId: "google.com" }] });
  mockDocs["emailPrefs/goog"] = { weekly: false };
  await start();
  await act(async () => { ctx.openAuthModal("signup"); });
  await act(async () => { fireEvent.click(screen.getByText("Continue with Google")); });
  await waitFor(() => expect(ctx.user?.uid).toBe("goog"));
  expect(mockDocs["users/goog"]).toBeTruthy();
  expect(mockDocs["emailPrefs/goog"].weekly).toBe(false);
});
const google = (uid) => global.mkUser(uid, "g@b.com", { emailVerified: true, providerData: [{ providerId: "google.com" }] });
test("a Google account is asked about the weekly email only, once", async () => {
  mockDocs["users/g2"] = { username: "Gee" };
  await start();
  await act(async () => { await mockEmit(google("g2")); });
  await waitFor(() => screen.getByText("Get weekly updates?"));
  expect(screen.queryByText("Send link")).toBe(null);
  await act(async () => { fireEvent.click(screen.getByText("Yes, email me")); });
  screen.getByText("You're signed up");
  expect(mockDocs["emailPrefs/g2"]).toMatchObject({ weekly: true, preChecked: false, confirmed: true });
  await act(async () => { await mockEmit(null); });
  mockDocs["users/g3"] = { username: "No" };
  await act(async () => { await mockEmit(google("g3")); });
  await waitFor(() => screen.getByText("No thanks"));
  await act(async () => { fireEvent.click(screen.getByText("No thanks")); });
  expect(mockDocs["emailPrefs/g3"].weekly).toBe(false);
  await act(async () => { await mockEmit(null); });
  await act(async () => { await mockEmit(google("g3")); });
  expect(screen.queryByText("Get weekly updates?")).toBe(null);
});
test("a new Google account from Sign In sets up and can skip", async () => {
  mockGoogle = google("g4");
  await start();
  await act(async () => { ctx.openAuthModal("signin"); });
  await act(async () => { fireEvent.click(screen.getByText("Continue with Google")); });
  await waitFor(() => screen.getByText("Welcome to We-Draft.com"));
  await act(async () => { fireEvent.click(screen.getByText("Skip for now")); });
  expect(ctx.justCreated).toBe(false);
  expect(screen.queryByText("Get weekly updates?")).toBe(null);
  expect(mockDocs["emailPrefs/g4"]).toBeUndefined();
});
