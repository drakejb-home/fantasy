import Image from "next/image";
import Link from "next/link";
import { getSupabaseConfig } from "@/lib/supabase";
import {
  getAvailableSeasons,
  getSeasonStandings,
  refreshCurrentSeasonIfStale,
  type Standing,
} from "@/lib/yahoo";

export const dynamic = "force-dynamic";

const currentSeason = new Date().getFullYear();

function isSeason(value: string | undefined): number | null {
  if (!value || !/^\d{4}$/.test(value)) {
    return null;
  }

  const season = Number(value);
  return season >= 2000 && season <= currentSeason ? season : null;
}

function formatPoints(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatSyncTime(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value));
}

function SeasonSelect({
  seasons,
  selectedSeason,
}: {
  seasons: number[];
  selectedSeason: number;
}) {
  return (
    <form action="/" className="flex items-center gap-3">
      <label htmlFor="season" className="text-sm font-medium text-slate-400">
        Season
      </label>
      <select
        id="season"
        name="season"
        defaultValue={selectedSeason}
        className="rounded-xl border border-white/10 bg-slate-900 px-4 py-2.5 font-semibold text-white outline-none transition focus:border-amber-400"
      >
        {seasons.map((season) => (
          <option key={season} value={season}>
            {season}
          </option>
        ))}
      </select>
      <button
        type="submit"
        className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/10"
      >
        View
      </button>
    </form>
  );
}

function EmptyStandings({
  season,
  notConfigured,
}: {
  season: number;
  notConfigured: boolean;
}) {
  return (
    <div className="rounded-3xl border border-dashed border-white/15 bg-slate-900/50 px-6 py-14 text-center sm:px-12">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/10 text-3xl">
        🏈
      </div>
      <h3 className="mt-5 text-xl font-bold text-white">
        {notConfigured
          ? "Standings are not connected yet"
          : `No Yahoo standings are published for ${season}`}
      </h3>
      <p className="mx-auto mt-3 max-w-lg leading-7 text-slate-400">
        {notConfigured
          ? "Connect the league's Yahoo account and sync its seasons to publish verified results here."
          : "This season has no saved results. An administrator can connect Yahoo and sync the league history."}
      </p>
      <Link
        href="/admin/yahoo"
        className="mt-6 inline-flex rounded-xl bg-amber-300 px-5 py-3 font-semibold text-slate-950 transition hover:bg-amber-200"
      >
        Yahoo setup
      </Link>
    </div>
  );
}

function StandingsTable({ rows }: { rows: Standing[] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-white/10 bg-slate-900/70">
      <table className="w-full min-w-[760px] border-collapse text-left">
        <thead className="bg-white/[0.035] text-xs uppercase tracking-[0.16em] text-slate-500">
          <tr>
            <th scope="col" className="px-5 py-4 font-semibold">
              Rank
            </th>
            <th scope="col" className="px-5 py-4 font-semibold">
              Team
            </th>
            <th scope="col" className="px-5 py-4 font-semibold">
              Manager
            </th>
            <th scope="col" className="px-5 py-4 text-right font-semibold">
              W-L-T
            </th>
            <th scope="col" className="px-5 py-4 text-right font-semibold">
              PF
            </th>
            <th scope="col" className="px-5 py-4 text-right font-semibold">
              PA
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.06]">
          {rows.map((row) => (
            <tr key={`${row.season}-${row.teamId}`} className="transition hover:bg-white/[0.025]">
              <td className="px-5 py-4">
                <span
                  className={
                    row.rank === 1
                      ? "inline-flex h-9 min-w-9 items-center justify-center rounded-lg bg-amber-300/15 px-2 font-bold text-amber-200"
                      : "inline-flex h-9 min-w-9 items-center justify-center rounded-lg bg-white/[0.06] px-2 font-semibold text-slate-300"
                  }
                >
                  {row.rank}
                </span>
              </td>
              <th scope="row" className="px-5 py-4 font-semibold text-white">
                {row.teamName}
              </th>
              <td className="px-5 py-4 text-slate-400">
                {row.managerName ?? "—"}
              </td>
              <td className="px-5 py-4 text-right tabular-nums text-slate-200">
                {row.wins}-{row.losses}-{row.ties}
              </td>
              <td className="px-5 py-4 text-right tabular-nums text-slate-300">
                {formatPoints(row.pointsFor)}
              </td>
              <td className="px-5 py-4 text-right tabular-nums text-slate-400">
                {formatPoints(row.pointsAgainst)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string }>;
}) {
  const requestedSeason = isSeason((await searchParams).season);
  const selectedSeason = requestedSeason ?? currentSeason;
  const configured = getSupabaseConfig() !== null;

  let availableSeasons: number[] = [];
  let standings: Standing[] = [];
  let refreshMessage: string | null = null;

  if (configured) {
    availableSeasons = await getAvailableSeasons();
    standings = await getSeasonStandings(selectedSeason);

    if (selectedSeason === currentSeason) {
      try {
        const syncResult = await refreshCurrentSeasonIfStale(
          selectedSeason,
          standings,
        );
        if (syncResult?.status === "synced") {
          [standings, availableSeasons] = await Promise.all([
            getSeasonStandings(selectedSeason),
            getAvailableSeasons(),
          ]);
        } else if (syncResult?.status === "failed") {
          console.error("Current Yahoo standings refresh failed:", syncResult.message);
          refreshMessage =
            "Live Yahoo standings could not be refreshed. Showing the last saved results.";
        }
      } catch (error) {
        console.error("Could not refresh current Yahoo standings:", error);
        refreshMessage =
          "Live standings could not be refreshed. Showing the last saved results.";
      }
    }
  }

  const seasonOptions = [...new Set([currentSeason, ...availableSeasons])]
    .filter((season) => season <= currentSeason)
    .sort((left, right) => right - left);
  const latestSync = standings[0]?.syncedAt;

  return (
    <main className="min-h-screen text-white">
      <div className="mx-auto flex min-h-screen max-w-7xl flex-col px-5 sm:px-8">
        <header className="flex items-center justify-between border-b border-white/[0.08] py-5">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-300 text-2xl text-slate-950 shadow-lg shadow-amber-950/30">
              🏈
            </span>
            <span>
              <span className="block font-bold tracking-wide">Drake Bowl</span>
              <span className="block text-xs text-slate-500">
                Fantasy Football
              </span>
            </span>
          </Link>
          <Link
            href="/admin/yahoo"
            className="rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-slate-300 transition hover:border-white/20 hover:text-white"
          >
            Admin
          </Link>
        </header>

        <section className="grid flex-1 items-center gap-10 py-14 lg:grid-cols-[1fr_auto] lg:py-20">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-amber-300/20 bg-amber-300/[0.08] px-4 py-2 text-sm font-medium text-amber-200">
              <span className="h-2 w-2 rounded-full bg-amber-300" />
              The league, season by season
            </p>
            <h1 className="mt-6 text-5xl font-bold tracking-tight sm:text-6xl">
              Drake Bowl
              <span className="mt-2 block bg-gradient-to-r from-amber-200 via-orange-300 to-amber-400 bg-clip-text text-transparent">
                Standings
              </span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-8 text-slate-400">
              Current standings and the league&apos;s history, all in one
              place.
            </p>
          </div>

          <div className="hidden rounded-3xl border border-white/10 bg-slate-900/70 p-6 shadow-2xl shadow-black/20 sm:block">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
              League archive
            </p>
            <p className="mt-3 text-5xl font-bold tabular-nums text-white">
              {availableSeasons.length}
            </p>
            <p className="mt-1 text-sm text-slate-400">
              {availableSeasons.length === 1 ? "season" : "seasons"} with results
            </p>
          </div>
        </section>

        <section className="pb-16">
          <div className="mb-6 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-300">
                {selectedSeason === currentSeason
                  ? "Current season"
                  : "League archive"}
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight">
                {selectedSeason} standings
              </h2>
              {latestSync && (
                <p className="mt-2 text-sm text-slate-500">
                  Last updated {formatSyncTime(latestSync)} UTC
                </p>
              )}
            </div>
            <SeasonSelect
              seasons={seasonOptions}
              selectedSeason={selectedSeason}
            />
          </div>

          {refreshMessage && (
            <p
              role="status"
              className="mb-5 rounded-xl border border-amber-300/20 bg-amber-300/[0.07] px-4 py-3 text-sm text-amber-100"
            >
              {refreshMessage}
            </p>
          )}

          {!configured || standings.length === 0 ? (
            <EmptyStandings
              season={selectedSeason}
              notConfigured={!configured}
            />
          ) : (
            <StandingsTable rows={standings} />
          )}

          {standings.length > 0 && (
            <p className="mt-4 text-sm text-slate-500">
              W-L-T: wins, losses, ties. PF: points for. PA: points against.
            </p>
          )}
        </section>

        <footer className="flex flex-col gap-4 border-t border-white/[0.08] py-7 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>Drake Bowl • Yahoo Fantasy Football standings</p>
          <a
            href="https://sports.yahoo.com/fantasy/"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-3 transition hover:text-white"
          >
            <Image
              src="https://763445962456-brand-assets.s3.us-west-2.amazonaws.com/brandwebsite/s3fs-public/Yahoo_Fantasy.svg"
              alt="Yahoo Fantasy"
              width={120}
              height={26}
              unoptimized
            />
            <span>Fantasy data provided by Yahoo Fantasy</span>
          </a>
        </footer>
      </div>
    </main>
  );
}
