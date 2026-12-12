import NextAuth from "next-auth";
import { authOptions } from "@/lib/auth";

// NextAuth resolves its public origin from NEXTAUTH_URL first
// (utils/detect-origin.js: `if (process.env.NEXTAUTH_URL) return ...`).
// A leftover http://localhost:3000 value — easy to copy from .env.example
// into the project settings — makes every server-generated redirect absolute
// on localhost, so sign-in/sign-out/error redirects send the browser to
// http://localhost:3000 instead of staying on the deployment host, and the
// session cookie loses its __Secure- prefix.
// On a deployment there is no legitimate localhost NEXTAUTH_URL: drop it so
// NextAuth falls back to the forwarded request host (x-forwarded-host /
// x-forwarded-proto), which is the origin the user is actually browsing.
if (
  process.env.NODE_ENV === "production" &&
  process.env.NEXTAUTH_URL &&
  /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(process.env.NEXTAUTH_URL)
) {
  console.error(
    "[next-auth][error][NEXTAUTH_URL_LOCALHOST] NEXTAUTH_URL is set to " +
      `${process.env.NEXTAUTH_URL}, which cannot be a public deployment URL. ` +
      "Ignoring it and using the request host instead. Set NEXTAUTH_URL to the " +
      "deployment URL (e.g. https://<your-domain>) in the host settings.",
  );
  delete process.env.NEXTAUTH_URL;
}

const handler = NextAuth(authOptions);
export { handler as GET, handler as POST };