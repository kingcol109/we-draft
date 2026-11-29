import { tallyFilm } from "./filmLeaders";

test("tallies plays, length (his trim) and opponents per We-Draft player", () => {
  const games = {
    g1: { offense: "Florida State", defense: "New Mexico State" },
    g2: { offense: "Florida State", defense: "Miami" },
    g3: { offense: "Miami", defense: "Florida State" },
  };
  const plays = [
    { gameId: "g1", in: 10, out: 18, players: { wd_k: { team: "Florida State" } } },
    { gameId: "g1", in: 30, out: 40, players: { wd_k: { team: "Florida State", trim: { in: 31, out: 37 } }, cfbd_9: {} } },
    { gameId: "g2", in: 5, out: 10, players: { wd_k: { team: "Florida State" }, wd_m: { team: "Miami" } } },
    { gameId: "g3", in: 0, out: 4, players: { wd_k: { team: "Florida State" } } },
  ];
  const t = tallyFilm(plays, games);
  // Kromah: 4 plays, 8 + 6 + 5 + 4 = 23 s, vs NMSU and Miami.
  expect(t.k).toMatchObject({ plays: 4, secs: 23, opps: 2, games: 3 });
  // Miami's player: his opponent is Florida State.
  expect(t.m).toMatchObject({ plays: 1, secs: 5, opps: 1 });
  // CFBD-only people aren't We-Draft players.
  expect(t["9"]).toBeUndefined();
});
