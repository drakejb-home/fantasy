"use client";

import { useState } from "react";

type SyncResult = {
  results?: Array<{
    season: number;
    status: "synced" | "unavailable" | "failed";
    teamCount?: number;
    message?: string;
  }>;
  synced?: number;
  unavailable?: number;
  failed?: number;
  error?: string;
};

const callbackMessages: Record<string, string> = {
  connected: "Yahoo is connected. Sync standings to publish the seasons found.",
  "oauth-error":
    "Yahoo authorization did not complete. Check the Yahoo app settings and try again.",
};

export function AdminYahooPanel({ status }: { status?: string }) {
  const [adminSecret, setAdminSecret] = useState("");
  const [busy, setBusy] = useState<"connect" | "sync" | null>(null);
  const [message, setMessage] = useState(
    status ? callbackMessages[status] ?? "" : "",
  );
  const [syncResults, setSyncResults] = useState<SyncResult | null>(null);

  async function connectYahoo() {
    setBusy("connect");
    setMessage("");
    setSyncResults(null);

    try {
      const response = await fetch("/api/admin/yahoo/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adminSecret }),
      });
      const result: { authorizationUrl?: string; error?: string } =
        await response.json();

      if (!response.ok || !result.authorizationUrl) {
        setMessage(result.error ?? "Could not start Yahoo authorization.");
        return;
      }

      window.location.assign(result.authorizationUrl);
    } catch {
      setMessage("Could not reach the Yahoo connection service.");
    } finally {
      setBusy(null);
    }
  }

  async function syncStandings() {
    setBusy("sync");
    setMessage("");
    setSyncResults(null);

    try {
      const response = await fetch("/api/admin/yahoo/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adminSecret }),
      });
      const result: SyncResult = await response.json();
      setSyncResults(result);

      if (!response.ok) {
        setMessage(result.error ?? "Some seasons could not be synchronized.");
      } else {
        setMessage("Standings sync completed.");
      }
    } catch {
      setMessage("Could not reach the Yahoo standings service.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <label className="block">
        <span className="text-sm font-semibold text-slate-200">
          Admin secret
        </span>
        <input
          type="password"
          autoComplete="current-password"
          value={adminSecret}
          onChange={(event) => setAdminSecret(event.target.value)}
          className="mt-2 w-full rounded-xl border border-white/10 bg-slate-950 px-4 py-3 text-white outline-none transition placeholder:text-slate-600 focus:border-amber-400"
          placeholder="Enter the Elastic Beanstalk YAHOO_ADMIN_SECRET"
        />
      </label>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={!adminSecret || busy !== null}
          onClick={connectYahoo}
          className="rounded-xl bg-amber-300 px-5 py-3 font-semibold text-slate-950 transition hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy === "connect" ? "Connecting..." : "Connect Yahoo"}
        </button>
        <button
          type="button"
          disabled={!adminSecret || busy !== null}
          onClick={syncStandings}
          className="rounded-xl border border-white/15 px-5 py-3 font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy === "sync" ? "Syncing seasons..." : "Sync all seasons"}
        </button>
      </div>

      {message && (
        <p
          role="status"
          className="rounded-xl border border-white/10 bg-slate-950/70 px-4 py-3 text-sm text-slate-200"
        >
          {message}
        </p>
      )}

      {syncResults?.results && (
        <div className="overflow-hidden rounded-xl border border-white/10">
          <div className="grid grid-cols-[5rem_1fr_5rem] gap-3 bg-white/5 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-400 sm:grid-cols-[6rem_1fr_8rem]">
            <span>Season</span>
            <span>Result</span>
            <span className="text-right">Teams</span>
          </div>
          <ul className="divide-y divide-white/10">
            {syncResults.results.map((result) => (
              <li
                key={result.season}
                className="grid grid-cols-[5rem_1fr_5rem] gap-3 px-4 py-3 text-sm sm:grid-cols-[6rem_1fr_8rem]"
              >
                <span className="font-semibold text-white">{result.season}</span>
                <span className="text-slate-300">
                  {result.status === "synced"
                    ? "Synced"
                    : result.status === "unavailable"
                      ? "No league data"
                      : result.message ?? "Failed"}
                </span>
                <span className="text-right tabular-nums text-slate-400">
                  {result.teamCount ?? "—"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
