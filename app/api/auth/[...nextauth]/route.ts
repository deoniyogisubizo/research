import NextAuth from "next-auth";
import { authOptions } from "@/lib/auth";

// NextAuth's origin is normalised in lib/auth-env (imported by lib/auth.ts and
// middleware.ts): a loopback NEXTAUTH_URL is dropped on deployments so the
// forwarded request host is used instead of http://localhost:3000.

const handler = NextAuth(authOptions);
export { handler as GET, handler as POST };