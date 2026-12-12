// NextAuth: passcode login. There is no username: the clerk types a digit-only
// passcode (minimum four digits, no maximum) and the server matches it against
// the active accounts (admins first, then clerks, then viewers). Passcodes are
// bcrypt hashes, cost 12. Failed attempts are throttled per IP and the UI
// blocks itself after 5 wrong tries.

import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import User from "@/models/User";
import { connectDB } from "./db";
import { writeAudit } from "./audit";
import { SESSION_MAX_AGE } from "./constants";
import { isValidPasscode } from "./passcode";
const MAX_ATTEMPTS = 5;
const THROTTLE_MS = 15 * 60 * 1000;

interface ThrottleEntry {
  failures: number;
  blockedUntil: number;
}

const throttles = new Map<string, ThrottleEntry>();

export function passcodeThrottleKey(ip: string): string {
  return ip || "local";
}

export function checkPasscodeThrottle(ip: string): { blocked: boolean; retryAfterMs: number } {
  const entry = throttles.get(passcodeThrottleKey(ip));
  if (!entry) return { blocked: false, retryAfterMs: 0 };
  if (entry.blockedUntil > Date.now()) {
    return { blocked: true, retryAfterMs: entry.blockedUntil - Date.now() };
  }
  if (entry.blockedUntil && entry.blockedUntil <= Date.now()) {
    throttles.delete(passcodeThrottleKey(ip));
  }
  return { blocked: false, retryAfterMs: 0 };
}

function recordFailure(ip: string) {
  const key = passcodeThrottleKey(ip);
  const entry = throttles.get(key) ?? { failures: 0, blockedUntil: 0 };
  entry.failures += 1;
  if (entry.failures >= MAX_ATTEMPTS) {
    entry.blockedUntil = Date.now() + THROTTLE_MS;
  }
  throttles.set(key, entry);
}

function clearFailures(ip: string) {
  throttles.delete(passcodeThrottleKey(ip));
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Passcode",
      credentials: {
        passcode: { label: "Passcode", type: "password" },
      },
      async authorize(credentials, request) {
        const passcode = credentials?.passcode ?? "";
        if (!isValidPasscode(passcode)) return null;

        const ip =
          (request?.headers?.["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() ??
          (request?.headers?.["x-real-ip"] as string | undefined) ??
          "local";
        if (checkPasscodeThrottle(ip).blocked) return null;

        let users;
        try {
          await connectDB();
          // Active accounts, admins first so the shared passcode unlocks the
          // administrator session when the passcode belongs to one.
          users = await User.find({ active: true }).sort({ role: 1, createdAt: 1 });
        } catch (error) {
          // A database outage is not a wrong passcode: throw a distinct error so
          // the UI can say "try again later" instead of "incorrect passcode",
          // and so a transient failure never counts as a failed attempt (which
          // would lock the device for 15 minutes).
          console.error("[auth] database unavailable during login:", error instanceof Error ? error.message : error);
          throw new Error("DatabaseUnavailable");
        }
        for (const user of users) {
          if (user.isLocked()) continue;
          if (await user.verifyPassword(passcode)) {
            user.failedLogins = 0;
            user.lockedUntil = undefined;
            user.lastLoginAt = new Date();
            await user.save();
            clearFailures(ip);
            await writeAudit({
              userId: String(user._id),
              username: user.username,
              action: "login",
            });
            return {
              id: String(user._id),
              name: user.fullName,
              email: null,
              username: user.username,
              role: user.role,
            } as any;
          }
        }
        recordFailure(ip);
        return null;
      },
    }),
  ],
  session: { strategy: "jwt", maxAge: SESSION_MAX_AGE },
  pages: { signIn: "/login", error: "/login" },
  // NEXTAUTH_URL must be set to the public URL in every environment.
  secret: process.env.NEXTAUTH_SECRET,
  callbacks: {
    // Every redirect NextAuth hands to the browser (post-login, sign-out,
    // error, and the callbackUrl cookie) is resolved here. The default
    // implementation rewrites relative URLs against `baseUrl` and returns
    // `baseUrl` itself for anything that does not match its origin — so a
    // misconfigured NEXTAUTH_URL (e.g. a leftover http://localhost:3000 on a
    // public deployment) turns `/login` into http://localhost:3000/login and
    // kicks the user off the host. This callback keeps redirects on the host
    // the request came from instead of trusting baseUrl:
    //   • relative targets stay relative (the browser resolves them against
    //     the current origin, which is always the right host);
    //   • absolute targets are only passed through when they share the base
    //     origin, and are reduced to their path when that base is a localhost
    //     URL on a deployment (stale callback-url cookie);
    //   • anything else falls back to "/" — never to baseUrl.
    async redirect({ url, baseUrl }) {
      if (url.startsWith("/") && !url.startsWith("//")) return url;
      try {
        const target = new URL(url);
        const base = new URL(baseUrl);
        const isLocalBase = /^(localhost|127\.0\.0\.1)(:|$)/.test(base.hostname);
        if (target.origin === base.origin) {
          if (isLocalBase && process.env.NODE_ENV === "production") {
            // Base is a loopback address on a deployment: drop the origin and
            // keep the path so the browser stays where it already is.
            return `${target.pathname}${target.search}${target.hash}`;
          }
          return url;
        }
      } catch {
        // Malformed URL: fall through to the safe default.
      }
      return "/";
    },
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.uid = user.id;
        token.username = (user as any).username;
        token.role = (user as any).role;
      }
      // Profile edits call useSession().update({ name }); keep the JWT name in
      // sync so session-profile and future rendered sessions use the new name.
      if (trigger === "update" && session && typeof (session as any).name === "string") {
        token.name = (session as any).name;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.uid as string;
        session.user.username = token.username as string;
        session.user.role = token.role as "admin" | "clerk" | "viewer";
      }
      return session;
    },
  },
};