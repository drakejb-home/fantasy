import { NextResponse, type NextRequest } from "next/server";
import { connectYahooAuthorizationCode } from "@/lib/yahoo";

const STATE_COOKIE = "drake_bowl_yahoo_oauth_state";

function adminPageUrl(status: string): URL {
  const redirectUri = process.env.YAHOO_REDIRECT_URI;
  if (!redirectUri) {
    throw new Error("YAHOO_REDIRECT_URI is not configured.");
  }

  const destination = new URL("/admin/yahoo", redirectUri);
  destination.searchParams.set("status", status);
  return destination;
}

function redirectToAdmin(status: string) {
  const response = NextResponse.redirect(adminPageUrl(status));
  response.cookies.set(STATE_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 0,
    path: "/api/yahoo/callback",
  });
  return response;
}

export async function GET(request: NextRequest) {
  const state = request.nextUrl.searchParams.get("state");
  const code = request.nextUrl.searchParams.get("code");
  const expectedState = request.cookies.get(STATE_COOKIE)?.value;

  if (!state || !expectedState || state !== expectedState) {
    return redirectToAdmin("oauth-error");
  }

  if (!code || request.nextUrl.searchParams.has("error")) {
    return redirectToAdmin("oauth-error");
  }

  try {
    await connectYahooAuthorizationCode(code);
    return redirectToAdmin("connected");
  } catch (error) {
    console.error("Yahoo authorization callback failed:", error);
    return redirectToAdmin("oauth-error");
  }
}
