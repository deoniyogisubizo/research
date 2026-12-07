// Cached Mongoose connection with warm pool for serverless. Keeps hot reload
// and serverless invocations from opening a new connection pool on every request.

import mongoose from "mongoose";

const MONGODB_URI = process.env.MONGODB_URI;
const MONGODB_DB = process.env.MONGODB_DB || "rhd_study";

if (!MONGODB_URI) {
  throw new Error("MONGODB_URI is not set (add it to .env.local)");
}

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  var mongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = global.mongooseCache ?? { conn: null, promise: null };
global.mongooseCache = cached;

export async function connectDB(): Promise<typeof mongoose> {
  if (cached.conn) return cached.conn;
  const uri = MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set (add it to .env.local)");
  if (!cached.promise) {
    // Pre-warm a small pool; serverless functions reuse the global cache.
    cached.promise = mongoose.connect(uri, {
      dbName: MONGODB_DB,
      maxPoolSize: 5,               // small warm pool per instance
      minPoolSize: 1,               // keep at least 1 alive
      serverSelectionTimeoutMS: 20000,
      socketTimeoutMS: 30000,
      maxIdleTimeMS: 30000,
      bufferTimeoutMS: 20000,      // was default 10s -> exports were failing on serverless
      autoIndex: process.env.NODE_ENV !== "production",
      // Faster handshake for serverless
      bufferCommands: true,
    } as any);
  }
  cached.conn = await cached.promise;
  return cached.conn;
}

// Fire-and-forget warm call so the first real request hits a hot connection.
// Safe to call multiple times; returns immediately if already connecting.
export function warmDB(): void {
  if (!cached.conn && !cached.promise) {
    connectDB().catch(() => {}); // swallow; real request will retry
  }
}

export function getDbName(): string {
  return MONGODB_DB;
}