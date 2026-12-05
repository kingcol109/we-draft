import { nextVote, hotRank, boardFromSlug, postBoardLink, talkReplyMessage } from "./talk";

test("nextVote: up, switch to down, undo", () => {
  let p = { up: ["a"], down: [] };
  p = nextVote(p, "me", 1);
  expect(p).toEqual({ up: ["a", "me"], down: [], score: 2 });
  p = nextVote(p, "me", -1);
  expect(p).toEqual({ up: ["a"], down: ["me"], score: 0 });
  p = nextVote(p, "me", -1);
  expect(p).toEqual({ up: ["a"], down: [], score: 1 });
});

test("hotRank: newer beats older at equal score; votes lift a post", () => {
  const now = Date.now();
  const fresh = { score: 1, createdAt: now };
  const dayOld = { score: 1, createdAt: now - 86400000 };
  expect(hotRank(fresh)).toBeGreaterThan(hotRank(dayOld));
  expect(hotRank({ score: 100, createdAt: now - 86400000 })).toBeGreaterThan(hotRank(fresh));
  expect(hotRank({ score: -5, createdAt: now })).toBeLessThan(hotRank(fresh));
});

test("boardFromSlug", () => {
  expect(boardFromSlug("").kind).toBe("all");
  expect(boardFromSlug("players").kind).toBe("players");
  expect(boardFromSlug("hot-takes")).toMatchObject({ kind: "topic", id: "hot-takes", name: "Hot Takes" });
  expect(boardFromSlug("players").name).toBe("Player Threads");
  expect(boardFromSlug("NYJ", (a) => `Team ${a}`)).toMatchObject({ kind: "nfl", id: "nyj", abbr: "NYJ", name: "Team NYJ" });
  expect(boardFromSlug("nope")).toBeNull();
});

test("postBoardLink", () => {
  expect(postBoardLink({ type: "player", slug: "jeremiah-smith-2027-wr" })).toBe("/player/jeremiah-smith-2027-wr");
  expect(postBoardLink({ type: "nfl", board: "nyj" })).toBe("/talk/nyj");
  expect(postBoardLink({ type: "topic", board: "hot-takes" })).toBe("/talk/hot-takes");
});

test("talkReplyMessage: notice for the post's author", () => {
  const post = { path: "players/abc/talk/p1", uid: "author", type: "player", slug: "jeremiah-smith-2027-wr", boardName: "Jeremiah Smith", text: "Top 3 pick." };
  const reply = { authorName: "FilmRoomFred", text: "Agreed.", createdAt: "TS" };
  expect(talkReplyMessage(post, "players/abc/talk/p1/replies/r1", reply, "me")).toEqual({
    toUid: "author", kind: "talkReply", fromUid: "me", fromName: "FilmRoomFred",
    subject: "FilmRoomFred replied to your post in Jeremiah Smith", original: "Top 3 pick.", message: "Agreed.",
    link: "/player/jeremiah-smith-2027-wr?tab=talk", linkLabel: "View thread",
    postPath: "players/abc/talk/p1", replyPath: "players/abc/talk/p1/replies/r1", createdAt: "TS", read: false,
  });
  expect(talkReplyMessage({ ...post, type: "nfl", board: "nyj", title: "OL at 6" }, "x", reply, "me")).toMatchObject({ link: "/talk/nyj", original: "OL at 6" });
});
