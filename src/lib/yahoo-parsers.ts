type YahooRecord = Record<string, unknown>;

export type YahooLeague = {
  key: string;
  id: string;
  name: string;
  season: number;
};

export type ParsedStanding = {
  season: number;
  teamId: string;
  teamName: string;
  managerName: string | null;
  rank: number;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  pointsAgainst: number;
};

function isRecord(value: unknown): value is YahooRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function records(value: unknown): YahooRecord[] {
  if (Array.isArray(value)) {
    return value.filter(isRecord);
  }
  return isRecord(value) ? Object.values(value).filter(isRecord) : [];
}

function recordsOrSelf(
  value: unknown,
  identifyingKeys: string[],
): YahooRecord[] {
  const direct = isRecord(value) ? value : null;
  if (direct && identifyingKeys.some((key) => key in direct)) {
    return [direct];
  }
  return records(value);
}

function stringValue(value: unknown): string | null {
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }
  return null;
}

function numberValue(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error("Yahoo returned an invalid standings value.");
  }
  return parsed;
}

function collectGameSeasons(
  value: unknown,
  gameSeasons: Map<string, number>,
): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectGameSeasons(item, gameSeasons);
    }
    return;
  }
  if (!isRecord(value)) {
    return;
  }

  const code = stringValue(value.code) ?? stringValue(value.game_code);
  const entrySeason = stringValue(value.season);
  const gameKey = stringValue(value.game_key);
  if (code === "nfl" && entrySeason && gameKey) {
    const season = Number(entrySeason);
    if (Number.isInteger(season)) {
      gameSeasons.set(gameKey, season);
    }
  }

  for (const item of Object.values(value)) {
    collectGameSeasons(item, gameSeasons);
  }
}

export function parseGameSeasons(value: unknown): Map<string, number> {
  const gameSeasons = new Map<string, number>();
  collectGameSeasons(value, gameSeasons);
  return gameSeasons;
}

function collectLeagues(
  value: unknown,
  gameSeasons: Map<string, number>,
  leagues: YahooLeague[],
): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectLeagues(item, gameSeasons, leagues);
    }
    return;
  }
  if (!isRecord(value)) {
    return;
  }

  const key = stringValue(value.league_key);
  if (key) {
    const [gameKey, leagueResource, idFromKey] = key.split(".");
    const id =
      stringValue(value.league_id) ??
      (leagueResource === "l" ? idFromKey : null);
    const name = stringValue(value.name);
    const season = gameSeasons.get(gameKey);
    if (id && name && season !== undefined) {
      leagues.push({ key, id, name, season });
    }
  }

  for (const item of Object.values(value)) {
    collectLeagues(item, gameSeasons, leagues);
  }
}

export function parseYahooLeagues(
  value: unknown,
  gameSeasons: Map<string, number>,
): YahooLeague[] {
  const leagues: YahooLeague[] = [];
  collectLeagues(value, gameSeasons, leagues);
  return leagues;
}

function parseManagerName(team: YahooRecord): string | null {
  const managers = recordsOrSelf(team.managers, [
    "nickname",
    "guid",
    "manager_id",
  ]);
  for (const entry of managers) {
    const manager = isRecord(entry.manager) ? entry.manager : entry;
    const name = stringValue(manager.nickname) ?? stringValue(manager.guid);
    if (name) return name;
  }
  return null;
}

export function parseYahooStandings(
  value: unknown,
  season: number,
): ParsedStanding[] {
  const root = isRecord(value) ? value : null;
  const fantasyContent = root && isRecord(root.fantasy_content)
    ? root.fantasy_content
    : null;
  const leagueParts = fantasyContent
    ? recordsOrSelf(fantasyContent.league, ["standings"])
    : [];
  const standingsPart = leagueParts.find((part) =>
    isRecord(part.standings),
  );
  const standings = standingsPart?.standings;
  const teamEntries = isRecord(standings)
    ? recordsOrSelf(standings.teams, ["team"])
    : [];

  if (teamEntries.length === 0) {
    throw new Error("Yahoo returned standings in an unrecognized format.");
  }

  const result = teamEntries.map((entry): ParsedStanding => {
    const teamParts = recordsOrSelf(entry.team, ["team_key"]);
    const team = teamParts.find((part) => stringValue(part.team_key)) ?? null;
    const teamStandings = teamParts
      .map((part) =>
        isRecord(part.team_standings) ? part.team_standings : null,
      )
      .find((part) => part !== null);

    if (!team || !teamStandings) {
      throw new Error("Yahoo returned an incomplete team standings record.");
    }

    const teamId = stringValue(team.team_id);
    const teamName = stringValue(team.name);
    const record = isRecord(teamStandings.outcome_totals)
      ? teamStandings.outcome_totals
      : null;
    if (!teamId || !teamName || !record) {
      throw new Error("Yahoo returned an incomplete team standings record.");
    }

    return {
      season,
      teamId,
      teamName,
      managerName: parseManagerName(team),
      rank: numberValue(teamStandings.rank),
      wins: numberValue(record.wins),
      losses: numberValue(record.losses),
      ties: numberValue(record.ties),
      pointsFor: numberValue(teamStandings.points_for),
      pointsAgainst: numberValue(teamStandings.points_against),
    };
  });

  if (new Set(result.map((standing) => standing.teamId)).size !== result.length) {
    throw new Error("Yahoo returned duplicate teams in its standings.");
  }

  return result.sort((left, right) => left.rank - right.rank);
}
