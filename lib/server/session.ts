// Session and role helpers for API routes.

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import type { Actor } from "./patients";
import type { Role } from "@/models/User";

export async function getActor(): Promise<Actor | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user) return null;
  return {
    userId: session.user.id,
    username: session.user.username,
    role: session.user.role,
  };
}

export async function requireActor(): Promise<Actor | null> {
  return getActor();
}

export function hasRole(actor: Actor | null, allowed: Role[]): boolean {
  return Boolean(actor && allowed.includes(actor.role));
}

export function requestMeta(req: Request) {
  const headers = req.headers;
  const forwarded = headers.get("x-forwarded-for");
  return {
    ip: forwarded ? forwarded.split(",")[0].trim() : headers.get("x-real-ip") ?? null,
    userAgent: headers.get("user-agent") ?? null,
  };
}