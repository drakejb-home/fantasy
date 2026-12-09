import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { syncAllSeasons, YahooApiError } from "@/lib/yahoo";

function isAuthorized(secret: unknown): boolean {
  const expected = process.env.YAHOO_ADMIN_SECRET;
  if (!expected || typeof secret !== "string") {
    return false;
  }

  const receivedBytes = Buffer.from(secret);
  const expectedBytes = Buffer.from(expected);
  return (
    receivedBytes.length === expectedBytes.length &&
    timingSafeEqual(receivedBytes, expectedBytes)
  );
}

export async function POST(request: NextRequest) {
  let body: { adminSecret?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Send the admin secret as JSON." },
      { status: 400 },
    );
  }

  if (!isAuthorized(body.adminSecret)) {
    return NextResponse.json(
      { error: "The admin secret is incorrect." },
      { status: 401 },
    );
  }

  try {
    const results = await syncAllSeasons();
    const failed = results.filter((result) => result.status === "failed");
    return NextResponse.json(
      {
        results,
        synced: results.filter((result) => result.status === "synced").length,
        unavailable: results.filter((result) => result.status === "unavailable").length,
        failed: failed.length,
      },
      { status: failed.length > 0 ? 502 : 200 },
    );
  } catch (error) {
    console.error("Yahoo standings sync could not start:", error);
    if (error instanceof YahooApiError) {
      return NextResponse.json({ error: error.message }, { status: 502 });
    }

    return NextResponse.json(
      { error: "The Yahoo standings sync could not be completed." },
      { status: 500 },
    );
  }
}
