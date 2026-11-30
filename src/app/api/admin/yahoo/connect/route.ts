import { randomBytes, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createYahooAuthorizationUrl } from "@/lib/yahoo";

const STATE_COOKIE = "drake_bowl_yahoo_oauth_state";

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
    const state = randomBytes(32).toString("hex");
    const response = NextResponse.json({
      authorizationUrl: createYahooAuthorizationUrl(state),
    });

    response.cookies.set(STATE_COOKIE, state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 10 * 60,
      path: "/api/yahoo/callback",
    });

    return response;
  } catch (error) {
    console.error("Could not start Yahoo authorization:", error);
    return NextResponse.json(
      { error: "Yahoo OAuth is not configured correctly." },
      { status: 500 },
    );
  }
}
