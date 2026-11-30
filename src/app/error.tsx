"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Drake Bowl page failed to load:", error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 text-white">
      <div className="max-w-lg rounded-3xl border border-white/10 bg-slate-900 p-8 text-center">
        <p className="text-sm font-bold uppercase tracking-[0.2em] text-amber-300">
          Standings unavailable
        </p>
        <h1 className="mt-3 text-2xl font-bold">
          We couldn&apos;t load the league results.
        </h1>
        <p className="mt-3 leading-7 text-slate-400">
          Check the app&apos;s server configuration and database connection,
          then try again.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="rounded-xl bg-amber-300 px-5 py-3 font-semibold text-slate-950"
          >
            Try again
          </button>
          <Link
            href="/admin/yahoo"
            className="rounded-xl border border-white/15 px-5 py-3 font-semibold text-slate-200"
          >
            Admin setup
          </Link>
        </div>
      </div>
    </main>
  );
}
