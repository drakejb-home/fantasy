import { decryptToken, encryptToken } from "@/lib/token-crypto";
import { getSupabaseConfig, supabaseRequest } from "@/lib/supabase";
import {
  parseGameSeasons,
  parseYahooLeagues,
  parseYahooStandings,
} from "@/lib/yahoo-parsers";

const YAHOO_API_URL = "https://fantasysports.yahooapis.com/fantasy/v2";
const YAHOO_TOKEN_URL = "https://api.login.yahoo.com/oauth2/get_token";

type YahooTokenRow = {
  id: "primary";
  refresh_token_ciphertext: string;
};

type YahooTokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
};

type YahooRecord = Record<string, unknown>;

export type Standing = {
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
  syncedAt: string;
};

export type SeasonSyncResult =
  | { season: number; status: "synced"; teamCount: number }
  | { season: number; status: "unavailable"; teamCount: 0 }
  | { season: number; status: "failed"; message: string };

export class YahooConnectionRequiredError extends Error {
  constructor() {
    super("Yahoo has not been connected yet.");
    this.name = "YahooConnectionRequiredError";
  }
}

export class YahooApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "YahooApiError";
  }
}

function isRecord(value: unknown): value is YahooRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): YahooRecord | null {
  return isRecord(value) ? value : null;
}

function stringValue(value: unknown): string | null {
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }
  return null;
}

function getYahooCredentials() {
  const clientId = process.env.YAHOO_CLIENT_ID;
  const clientSecret = process.env.YAHOO_CLIENT_SECRET;
  const redirectUri = process.env.YAHOO_REDIRECT_URI;

  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error("Yahoo OAuth is not configured.");
  }

  return { clientId, clientSecret, redirectUri };
}

function getLeagueId(season: number): string {
  const configuredLeagueId = process.env.YAHOO_LEAGUE_ID ?? "763612";
  if (!configuredLeagueId || !/^\d+$/.test(configuredLeagueId)) {
    throw new Error("YAHOO_LEAGUE_ID must be set to the Drake Bowl league ID.");
  }

  const seasonOverrides = process.env.YAHOO_LEAGUE_IDS_BY_SEASON;
  if (!seasonOverrides) {
    return configuredLeagueId;
  }

  let overrides: unknown;
  try {
    overrides = JSON.parse(seasonOverrides);
  } catch {
    throw new Error("YAHOO_LEAGUE_IDS_BY_SEASON must contain a JSON object.");
  }

  const override = isRecord(overrides)
    ? stringValue(overrides[String(season)])
    : null;
  if (override && !/^\d+$/.test(override)) {
    throw new Error(`The Yahoo league ID for ${season} must be numeric.`);
  }

  return override ?? configuredLeagueId;
}

function getLeagueName(): string {
  return process.env.YAHOO_LEAGUE_NAME ?? "Drake Bowl";
}

function hasLeagueIdOverride(season: number): boolean {
  const setting = process.env.YAHOO_LEAGUE_IDS_BY_SEASON;
  if (!setting) {
    return false;
  }

  let overrides: unknown;
  try {
    overrides = JSON.parse(setting);
  } catch {
    throw new Error("YAHOO_LEAGUE_IDS_BY_SEASON must contain a JSON object.");
  }

  return isRecord(overrides) && String(season) in overrides;
}

export function getFirstSeason(): number {
  const configured = process.env.YAHOO_FIRST_SEASON ?? "2000";
  const firstSeason = Number(configured);
  const currentSeason = new Date().getFullYear();

  if (
    !Number.isInteger(firstSeason) ||
    firstSeason < 2000 ||
    firstSeason > currentSeason
  ) {
    throw new Error(
      `YAHOO_FIRST_SEASON must be a year between 2000 and ${currentSeason}.`,
    );
  }

  return firstSeason;
}

export function createYahooAuthorizationUrl(state: string): string {
  const { clientId, redirectUri } = getYahooCredentials();
  const url = new URL("https://api.login.yahoo.com/oauth2/request_auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("language", "en-us");
  url.searchParams.set("state", state);
  return url.toString();
}

async function exchangeToken(
  body: URLSearchParams,
): Promise<YahooTokenResponse> {
  const { clientId, clientSecret } = getYahooCredentials();
  const response = await fetch(YAHOO_TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body,
    cache: "no-store",
  });

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(
      `Yahoo OAuth token exchange failed (${response.status})${detail ? `: ${detail}` : "."}`,
    );
  }

  const result: unknown = await response.json();
  if (
    !isRecord(result) ||
    typeof result.access_token !== "string" ||
    typeof result.expires_in !== "number"
  ) {
    throw new Error("Yahoo returned an invalid OAuth token response.");
  }

  return {
    access_token: result.access_token,
    refresh_token:
      typeof result.refresh_token === "string"
        ? result.refresh_token
        : undefined,
    expires_in: result.expires_in,
  };
}

export async function connectYahooAuthorizationCode(
  code: string,
): Promise<void> {
  const { redirectUri } = getYahooCredentials();
  const token = await exchangeToken(
    new URLSearchParams({
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
      code,
    }),
  );

  if (!token.refresh_token) {
    throw new Error("Yahoo did not return a refresh token.");
  }

  await saveRefreshToken(token.refresh_token);
}

async function getStoredToken(): Promise<YahooTokenRow | null> {
  if (!getSupabaseConfig()) {
    throw new Error("Supabase server configuration is missing.");
  }

  const rows = await supabaseRequest<YahooTokenRow[]>(
    "yahoo_credentials?select=id,refresh_token_ciphertext&id=eq.primary&limit=1",
  );
  return rows[0] ?? null;
}

async function saveRefreshToken(refreshToken: string): Promise<void> {
  await supabaseRequest<undefined>("yahoo_credentials?on_conflict=id", {
    method: "POST",
    headers: {
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify({
      id: "primary",
      refresh_token_ciphertext: encryptToken(refreshToken),
      updated_at: new Date().toISOString(),
    }),
  });
}

async function getAccessToken(): Promise<string> {
  const storedToken = await getStoredToken();
  if (!storedToken) {
    throw new YahooConnectionRequiredError();
  }

  const refreshToken = decryptToken(storedToken.refresh_token_ciphertext);
  const token = await exchangeToken(
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  );

  await saveRefreshToken(token.refresh_token ?? refreshToken);
  return token.access_token;
}

async function fetchYahooJson(
  path: string,
  accessToken: string,
): Promise<unknown | null> {
  const response = await fetch(`${YAHOO_API_URL}/${path}?format=json`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    const detail = (await response.text()).replace(/\s+/g, " ").slice(0, 500);
    throw new YahooApiError(
      `Yahoo Fantasy API request ${path} failed (${response.status})${detail ? `: ${detail}` : "."}`,
      response.status,
    );
  }

  const result: unknown = await response.json();
  const content = isRecord(result)
    ? asRecord(result.fantasy_content)
    : null;
  if (content && typeof content.error === "string") {
    throw new YahooApiError(content.error, 400);
  }

  return result;
}

async function findLeagueKeys(
  accessToken: string,
  seasons: number[],
): Promise<Map<number, string>> {
  if (seasons.length === 0) {
    return new Map();
  }

  const seasonFilter = seasons.join(",");
  const games = await fetchYahooJson(
    `games;game_codes=nfl;seasons=${seasonFilter}`,
    accessToken,
  );
  const gameSeasons = parseGameSeasons(games);
  if (gameSeasons.size === 0) {
    return new Map();
  }

  const userLeagues = await fetchYahooJson(
    `users;use_login=1/games;game_codes=nfl;seasons=${seasonFilter}/leagues`,
    accessToken,
  );
  if (!userLeagues) {
    return new Map();
  }

  const leagues = parseYahooLeagues(userLeagues, gameSeasons);
  const configuredName = getLeagueName().trim().toLocaleLowerCase("en-US");
  const result = new Map<number, string>();

  for (const season of seasons) {
    const candidates = leagues.filter((league) => league.season === season);
    const configuredId = getLeagueId(season);
    const idMatches = candidates.filter(
      (league) => league.id === configuredId,
    );

    if (hasLeagueIdOverride(season)) {
      if (idMatches.length === 1) {
        result.set(season, idMatches[0].key);
      }
      continue;
    }

    if (idMatches.length === 1) {
      result.set(season, idMatches[0].key);
      continue;
    }

    if (season === new Date().getFullYear()) {
      continue;
    }

    const nameMatches = candidates.filter(
      (league) => league.name.trim().toLocaleLowerCase("en-US") === configuredName,
    );

    if (nameMatches.length > 1) {
      throw new Error(
        `More than one Yahoo league named "${getLeagueName()}" was found for ${season}. Configure YAHOO_LEAGUE_IDS_BY_SEASON to select the Drake Bowl league.`,
      );
    }
    if (nameMatches.length === 1) {
      result.set(season, nameMatches[0].key);
      continue;
    }
  }

  return result;
}

async function fetchSeasonStandings(
  accessToken: string,
  season: number,
  leagueKey?: string,
): Promise<Standing[] | null> {
  const resolvedLeagueKey =
    leagueKey ??
    (await findLeagueKeys(accessToken, [season])).get(season);
  if (!resolvedLeagueKey) return null;

  const response = await fetchYahooJson(
    `league/${encodeURIComponent(resolvedLeagueKey)}/standings`,
    accessToken,
  );
  if (!response) {
    return null;
  }

  const syncedAt = new Date().toISOString();
  return parseYahooStandings(response, season).map((standing) => ({
    ...standing,
    syncedAt,
  }));
}

async function saveStandings(standings: Standing[]): Promise<void> {
  const rows = standings.map((standing) => ({
    season: standing.season,
    team_id: standing.teamId,
    team_name: standing.teamName,
    manager_name: standing.managerName,
    rank: standing.rank,
    wins: standing.wins,
    losses: standing.losses,
    ties: standing.ties,
    points_for: standing.pointsFor,
    points_against: standing.pointsAgainst,
    synced_at: standing.syncedAt,
  }));

  await supabaseRequest<undefined>(
    "yahoo_standings?on_conflict=season,team_id",
    {
      method: "POST",
      headers: {
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(rows),
    },
  );
}

async function syncSeasonWithToken(
  accessToken: string,
  season: number,
  leagueKey?: string,
): Promise<SeasonSyncResult> {
  try {
    const standings = await fetchSeasonStandings(
      accessToken,
      season,
      leagueKey,
    );
    if (!standings) {
      return { season, status: "unavailable", teamCount: 0 };
    }

    await saveStandings(standings);
    return { season, status: "synced", teamCount: standings.length };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unexpected Yahoo sync error.";
    console.error(`Yahoo standings sync failed for ${season}:`, error);
    return { season, status: "failed", message };
  }
}

export async function syncSeason(season: number): Promise<SeasonSyncResult> {
  const currentSeason = new Date().getFullYear();
  if (!Number.isInteger(season) || season < 2000 || season > currentSeason) {
    throw new Error(`Season must be between 2000 and ${currentSeason}.`);
  }

  const accessToken = await getAccessToken();
  return syncSeasonWithToken(accessToken, season);
}

export async function syncAllSeasons(): Promise<SeasonSyncResult[]> {
  const firstSeason = getFirstSeason();
  const currentSeason = new Date().getFullYear();
  const accessToken = await getAccessToken();
  const seasons = Array.from(
    { length: currentSeason - firstSeason + 1 },
    (_, index) => firstSeason + index,
  );
  const leagueKeys = await findLeagueKeys(accessToken, seasons);
  const results = new Array<SeasonSyncResult>(seasons.length);
  let nextIndex = 0;

  const workers = Array.from(
    { length: Math.min(3, seasons.length) },
    async () => {
      while (nextIndex < seasons.length) {
        const index = nextIndex++;
        const season = seasons[index];
        results[index] = leagueKeys.has(season)
          ? await syncSeasonWithToken(
              accessToken,
              season,
              leagueKeys.get(season),
            )
          : { season, status: "unavailable", teamCount: 0 };
      }
    },
  );

  await Promise.all(workers);
  return results;
}

export async function hasYahooConnection(): Promise<boolean> {
  return (await getStoredToken()) !== null;
}

export async function getAvailableSeasons(): Promise<number[]> {
  const rows = await supabaseRequest<Array<{ season: number }>>(
    "yahoo_standings?select=season&order=season.desc",
  );
  return [...new Set(rows.map((row) => row.season))].sort(
    (left, right) => right - left,
  );
}

export async function getSeasonStandings(
  season: number,
): Promise<Standing[]> {
  const rows = await supabaseRequest<
    Array<{
      season: number;
      team_id: string;
      team_name: string;
      manager_name: string | null;
      rank: number;
      wins: number;
      losses: number;
      ties: number;
      points_for: number;
      points_against: number;
      synced_at: string;
    }>
  >(
    `yahoo_standings?select=season,team_id,team_name,manager_name,rank,wins,losses,ties,points_for,points_against,synced_at&season=eq.${season}&order=rank.asc`,
  );

  return rows.map((row) => ({
    season: row.season,
    teamId: row.team_id,
    teamName: row.team_name,
    managerName: row.manager_name,
    rank: row.rank,
    wins: row.wins,
    losses: row.losses,
    ties: row.ties,
    pointsFor: Number(row.points_for),
    pointsAgainst: Number(row.points_against),
    syncedAt: row.synced_at,
  }));
}

export async function refreshCurrentSeasonIfStale(
  season: number,
  standings: Standing[],
): Promise<SeasonSyncResult | null> {
  const currentSeason = new Date().getFullYear();
  if (season !== currentSeason) {
    return null;
  }

  const lastSynced = standings
    .map((standing) => Date.parse(standing.syncedAt))
    .filter(Number.isFinite)
    .reduce((latest, value) => Math.max(latest, value), 0);
  const refreshInterval = 15 * 60 * 1000;

  if (lastSynced > 0 && Date.now() - lastSynced < refreshInterval) {
    return null;
  }
  if (!(await hasYahooConnection())) {
    return null;
  }

  return syncSeason(season);
}

export function getYahooConfigurationStatus(): {
  supabaseConfigured: boolean;
  oauthConfigured: boolean;
  adminConfigured: boolean;
} {
  return {
    supabaseConfigured: getSupabaseConfig() !== null,
    oauthConfigured: Boolean(
      process.env.YAHOO_CLIENT_ID &&
        process.env.YAHOO_CLIENT_SECRET &&
        process.env.YAHOO_REDIRECT_URI,
    ),
    adminConfigured: Boolean(process.env.YAHOO_ADMIN_SECRET),
  };
}
