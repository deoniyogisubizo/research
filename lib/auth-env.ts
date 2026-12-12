// NextAuth's origin is read from NEXTAUTH_URL first, before the request host
// (utils/detect-origin.js), and it decides two things that must agree everywhere:
//   1. the origin of every redirect NextAuth generates server-side, and
//   2. the session cookie name — "__Secure-next-auth.session-token" when the
//      origin is https, "next-auth.session-token" when it is not
//      (core/init.js, jwt/index.js).
//
// A leftover http://localhost:3000 value (easy to copy from .env.example into
// the host settings) would make redirects absolute on localhost. Dropping it
// makes NextAuth fall back to the forwarded request host, which is the origin
// the user is actually browsing.
//
// IMPORTANT: on hosts like Vercel the middleware, the pages and the API routes
// each run in their own instance, so this module has to be imported by every
// server entry point (middleware.ts, lib/auth.ts). If only the API routes drop
// the value, the middleware keeps looking for the non-secure cookie name while
// login sets the secure one — and every protected page redirects to /login
// forever (the login page sees a valid session and replaces straight back).

if (
  process.env.NODE_ENV === "production" &&
  process.env.NEXTAUTH_URL &&
  /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(process.env.NEXTAUTH_URL)
) {
  console.error(
    "[next-auth][error][NEXTAUTH_URL_LOCALHOST] NEXTAUTH_URL is set to " +
      `${process.env.NEXTAUTH_URL}, which cannot be a public deployment URL. ` +
      "Using the request host instead. Fix it in the host settings: set " +
      "NEXTAUTH_URL to the deployment origin (e.g. https://<domain>).",
  );
  delete process.env.NEXTAUTH_URL;
}