// Route protection: everything except the login page, the auth endpoints,
// static assets and the service worker requires a valid session. Role checks
// happen in each API route and page.

import withAuth from "next-auth/middleware";

export default withAuth({
  pages: { signIn: "/login" },
});

export const config = {
  matcher: [
    "/",
    "/patients/:path*",
    "/reports",
    "/settings",
    "/admin/:path*",
    "/api/patients/:path*",
    "/api/reports/:path*",
    "/api/sync",
    "/api/users/:path*",
    "/api/session-profile",
  ],
  // Node runtime (default) — mongoose cannot run on Edge.
  // Runtime: "nodejs",
};