// NextAuth: passcode login. There is no username: the clerk types a digit-only
// passcode (minimum four digits, no maximum) and the server matches it against
// the active accounts (admins first, then clerks, then viewers). Passcodes are
// bcrypt hashes, cost 12. Failed attempts are throttled per IP and the UI
// blocks itself after 5 wrong tries.
//
// Two verification sources, in order:
//   1. AUTH_PASSCODE_HASH_B64 — a base64-encoded bcrypt hash in the
//      environment. Unlocking is one bcrypt comparison (~250 ms) with no
//      database round trip, so the hosted login stays fast even when MongoDB
//      Atlas is unreachable or blocked.
//   2. the database accounts (previous behaviour) when the hash is not set —
//      used for local development and multi-account deployments.
// Generate a hash with: npm run passcode:hash -- 1234

// Must be imported before anything that reads NextAuth's origin: see the note
// in that file about instances agreeing on the cookie name.
import "./auth-env";

import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import User from "@/models/User";
import { connectDB } from "./db";
import { writeAudit } from "./audit";
import { SESSION_MAX_AGE } from "./constants";
import { isValidPasscode } from "./passcode";
const MAX_ATTEMPTS = 5;
const THROTTLE_MS = 15 * 60 * 1000;

type Role = "admin" | "clerk" | "viewer";

interface EnvAccount {
  id: string;
  username: string;
  fullName: string;
  role: Role;
}

/**
 * The bcrypt hash configured in the environment, or null when unset.
 * Two accepted forms:
 *   AUTH_PASSCODE_HASH_B64 — base64 of the hash (recommended: `$` characters
 *     are expanded away by .env file parsers, which silently empties them)
 *   AUTH_PASSCODE_HASH    — the raw hash (only safe in dashboards that store
 *     the value literally, such as the Vercel project settings)
 */
function envPasscodeHash(): string | null {
  const base64 = process.env.AUTH_PASSCODE_HASH_B64?.trim();
  if (base64) {
    try {
      const decoded = Buffer.from(base64, "base64").toString("utf8").trim();
      if (decoded.startsWith("$2")) return decoded;
    } catch {
      // fall through to the plain variable
    }
  }
  const plain = process.env.AUTH_PASSCODE_HASH?.trim();
  return plain || null;
}

/** Identity behind the environment passcode hash, or null when unset. */
function envPasscodeAccount(): { account: EnvAccount; hash: string } | null {
  const hash = envPasscodeHash();
  if (!hash) return null;
  return {
    hash,
    account: {
      // A valid ObjectId shape keeps `User.findById` on other pages returning
      // null (handled) instead of throwing a CastError.
      id: process.env.AUTH_PASSCODE_USER_ID || "000000000000000000000001",
      username: process.env.AUTH_PASSCODE_USER || "admin",
      fullName: process.env.AUTH_PASSCODE_NAME || process.env.AUTH_PASSCODE_USER || "admin",
      role: (process.env.AUTH_PASSCODE_ROLE as Role) || "admin",
    },
  };
}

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

        // Fast path: compare against the hash configured in the environment.
        // No database connection is opened, so the unlock is not affected by
        // an unreachable or slow MongoDB cluster.
        const envCredentials = envPasscodeAccount();
        if (envCredentials) {
          const matched = await bcrypt.compare(passcode, envCredentials.hash);
          if (!matched) {
            recordFailure(ip);
            return null;
          }
          clearFailures(ip);
          const account = envCredentials.account;
          // Audit trail is best effort: the database may be down.
          writeAudit({
            userId: account.id,
            username: account.username,
            action: "login",
          }).catch(() => {});
          return {
            id: account.id,
            name: account.fullName,
            email: null,
            username: account.username,
            role: account.role,
          } as any;
        }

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