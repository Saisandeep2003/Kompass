import { NextResponse, type NextRequest } from "next/server";

const APP = ["/dashboard", "/documents", "/profile", "/universities", "/matches", "/gaps", "/assistant", "/applications", "/settings", "/admin"];

/** Fast cookie-presence gate; the (app) layout performs the authoritative session check. */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasSession = req.cookies.has("kompass_session");
  if (APP.some((p) => pathname === p || pathname.startsWith(p + "/")) && !hasSession) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!api|_next|favicon|.*\\..*).*)"] };
