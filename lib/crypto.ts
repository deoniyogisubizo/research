// Field-level encryption for patient name and phone (AES-256-GCM).
// Stored format: base64(iv):base64(authTag):base64(ciphertext)

import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

function getKey(): Buffer {
  const raw = process.env.FIELD_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error("FIELD_ENCRYPTION_KEY is not set (generate with: openssl rand -base64 32)");
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error("FIELD_ENCRYPTION_KEY must be a 32-byte base64 value");
  }
  return key;
}

export function encryptField(plaintext: string): string {
  if (plaintext === "") return "";
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64"), tag.toString("base64"), encrypted.toString("base64")].join(":");
}

export function decryptField(payload: string): string {
  if (!payload) return "";
  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw new Error("Malformed encrypted field");
  }
  const [ivPart, tagPart, dataPart] = parts;
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    getKey(),
    Buffer.from(ivPart, "base64"),
  );
  decipher.setAuthTag(Buffer.from(tagPart, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataPart, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function isEncrypted(value: string): boolean {
  const parts = value.split(":");
  return parts.length === 3 && parts.every((p) => p.length > 0);
}

/**
 * Mongoose plugin: encrypts on set, decrypts on get. Only applied to the
 * identification fields flagged `encrypted` in the field registry.
 */
export function encryptedStringPlugin(schema: any, paths: string[]) {
  for (const path of paths) {
    schema.path(path).set(function (this: any, value: string) {
      if (value === null || value === undefined) return value;
      if (typeof value !== "string") return value;
      if (isEncrypted(value)) return value;
      return encryptField(value);
    });
    schema.path(path).get(function (value: string) {
      if (typeof value !== "string" || value === "") return value;
      try {
        return isEncrypted(value) ? decryptField(value) : value;
      } catch {
        return value;
      }
    });
  }
}