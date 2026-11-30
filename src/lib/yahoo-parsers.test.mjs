import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const {
  parseGameSeasons,
  parseYahooLeagues,
  parseYahooStandings,
} = require("../../.test-build/yahoo-parsers.js");
const { decryptToken, encryptToken } = require("../../.test-build/token-crypto.js");

const gamesResponse = {
  fantasy_content: {
    games: {
      "0": {
        game: [
          { game_key: "461", code: "nfl", season: "2025" },
          { game_key: "414", code: "nfl", season: "2022" },
        ],
      },
    },
  },
};

test("collects Yahoo NFL game keys for each requested season", () => {
  assert.deepEqual(
    [...parseGameSeasons(gamesResponse)],
    [
      ["461", 2025],
      ["414", 2022],
    ],
  );
});

test("finds league IDs and seasons in the nested user leagues response", () => {
  const leaguesResponse = {
    fantasy_content: {
      users: {
        "0": {
          user: [
            { guid: "authorized-user" },
            {
              games: {
                "0": {
                  game: [
                    { game_key: "461", season: "2025" },
                    {
                      leagues: {
                        "0": {
                          league: [
                            {
                              league_key: "461.l.763612",
                              league_id: "763612",
                              name: "Drake Bowl",
                            },
                          ],
                        },
                      },
                    },
                  ],
                },
                "1": {
                  game: [
                    { game_key: "414", season: "2022" },
                    {
                      leagues: {
                        "0": {
                          league: [
                            {
                              league_key: "414.l.982311",
                              league_id: "982311",
                              name: "Drake Bowl",
                            },
                          ],
                        },
                      },
                    },
                  ],
                },
              },
            },
          ],
        },
      },
    },
  };

  assert.deepEqual(
    parseYahooLeagues(leaguesResponse, parseGameSeasons(gamesResponse)),
    [
      {
        key: "461.l.763612",
        id: "763612",
        name: "Drake Bowl",
        season: 2025,
      },
      {
        key: "414.l.982311",
        id: "982311",
        name: "Drake Bowl",
        season: 2022,
      },
    ],
  );
});

test("parses Yahoo's split league metadata and standings records", () => {
  const standingsResponse = {
    fantasy_content: {
      league: [
        { league_key: "461.l.763612", name: "Drake Bowl" },
        {
          standings: {
            teams: {
              "0": {
                team: [
                  {
                    team_key: "461.l.763612.t.2",
                    team_id: "2",
                    name: "Second Place",
                    managers: {
                      "0": { manager: { nickname: "Manager Two" } },
                    },
                  },
                  {
                    team_standings: {
                      rank: "2",
                      outcome_totals: {
                        wins: "8",
                        losses: "6",
                        ties: "0",
                      },
                      points_for: "1420.50",
                      points_against: "1300.25",
                    },
                  },
                ],
              },
              "1": {
                team: [
                  {
                    team_key: "461.l.763612.t.1",
                    team_id: "1",
                    name: "First Place",
                    managers: {
                      "0": { manager: { nickname: "Manager One" } },
                    },
                  },
                  {
                    team_standings: {
                      rank: "1",
                      outcome_totals: {
                        wins: "11",
                        losses: "3",
                        ties: "0",
                      },
                      points_for: "1500.75",
                      points_against: "1200.50",
                    },
                  },
                ],
              },
            },
          },
        },
      ],
    },
  };

  assert.deepEqual(parseYahooStandings(standingsResponse, 2025), [
    {
      season: 2025,
      teamId: "1",
      teamName: "First Place",
      managerName: "Manager One",
      rank: 1,
      wins: 11,
      losses: 3,
      ties: 0,
      pointsFor: 1500.75,
      pointsAgainst: 1200.5,
    },
    {
      season: 2025,
      teamId: "2",
      teamName: "Second Place",
      managerName: "Manager Two",
      rank: 2,
      wins: 8,
      losses: 6,
      ties: 0,
      pointsFor: 1420.5,
      pointsAgainst: 1300.25,
    },
  ]);
});

test("rejects malformed or partial standings instead of publishing them", () => {
  assert.throws(
    () => parseYahooStandings({ fantasy_content: { league: [] } }, 2025),
    /unrecognized format/,
  );

  assert.throws(
    () =>
      parseYahooStandings(
        {
          fantasy_content: {
            league: [
              {
                standings: {
                  teams: {
                    "0": { team: [{ team_key: "461.l.763612.t.1" }] },
                  },
                },
              },
            ],
          },
        },
        2025,
      ),
    /incomplete team standings/,
  );
});

test("encrypts refresh tokens and rejects tampered ciphertext", () => {
  process.env.YAHOO_TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString(
    "base64",
  );
  const token = "yahoo-refresh-token";
  const ciphertext = encryptToken(token);

  assert.notEqual(ciphertext, token);
  assert.equal(decryptToken(ciphertext), token);
  assert.throws(() =>
    decryptToken(`${ciphertext.slice(0, -4)}AAAA`),
  );
});
