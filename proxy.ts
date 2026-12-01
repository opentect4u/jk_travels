import { NextResponse, type NextRequest } from "next/server";
import { authRoutes, sessionCookieNames } from "@/config/auth";

/**
 * First gate for the admin portal: no session cookie -> straight to the login page (no flash of protected UI).
 * This only checks that a cookie EXISTS; the backend validates it for real (AuthGuard / every API call).
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === authRoutes.login) return NextResponse.next();

  if (!sessionCookieNames.some((name) => request.cookies.has(name))) {
    const url = request.nextUrl.clone();
    url.pathname = authRoutes.login;
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/admin/:path*"] };
