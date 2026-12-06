// Cached Mongoose connection. The global cache keeps hot reload and serverless
// invocations from opening a new connection pool on every request.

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
    cached.promise = mongoose.connect(uri, {
      dbName: MONGODB_DB,
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
      autoIndex: process.env.NODE_ENV !== "production",
    });
  }
  cached.conn = await cached.promise;
  return cached.conn;
}

export function getDbName(): string {
  return MONGODB_DB;
}