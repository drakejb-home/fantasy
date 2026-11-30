import Link from "next/link";
import { AdminYahooPanel } from "./AdminYahooPanel";

export const metadata = {
  title: "Yahoo setup | Drake Bowl",
  robots: { index: false, follow: false },
};

export default async function YahooAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;

  return (
    <main className="min-h-screen bg-slate-950 px-5 py-12 text-white sm:px-8">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/"
          className="text-sm font-medium text-amber-300 transition hover:text-amber-200"
        >
          ← Back to standings
        </Link>

        <header className="mt-8">
          <p className="text-xs font-bold uppercase tracking-[0.24em] text-amber-300">
            Private setup
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
            Connect Drake Bowl to Yahoo
          </h1>
          <p className="mt-4 max-w-2xl leading-7 text-slate-300">
            Visitors can view published standings without signing in. Use the
            admin secret to authorize the Yahoo account that can access the
            league, then sync the historical seasons.
          </p>
        </header>

        <section className="mt-8 rounded-3xl border border-white/10 bg-white/[0.04] p-6 sm:p-8">
          <AdminYahooPanel status={status} />
        </section>

        <p className="mt-6 text-sm leading-6 text-slate-500">
          The admin secret is sent only to this app over HTTPS and is not saved
          in the browser. Yahoo refresh tokens are encrypted before they are
          stored.
        </p>
      </div>
    </main>
  );
}
