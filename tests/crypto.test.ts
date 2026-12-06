import { beforeAll, describe, expect, it } from "vitest";

// 32-byte base64 key used only by the tests.
const TEST_KEY = "iWLpdrX03TsdtjEXLQfPL1qwVvCapvGPpHx9bIm9g8s=";

beforeAll(() => {
  process.env.FIELD_ENCRYPTION_KEY = TEST_KEY;
});

describe("field-level encryption", () => {
  it("round-trips a value", async () => {
    const { encryptField, decryptField } = await import("@/lib/crypto");
    const payload = encryptField("UWASE Aline");
    expect(payload).not.toBe("UWISE Aline");
    expect(payload).not.toBe("UWASE Aline");
    expect(payload.split(":")).toHaveLength(3);
    expect(decryptField(payload)).toBe("UWASE Aline");
  });

  it("produces different ciphertext for the same input (random IV)", async () => {
    const { encryptField } = await import("@/lib/crypto");
    const first = encryptField("0788123456");
    const second = encryptField("0788123456");
    expect(first).not.toBe(second);
  });

  it("detects encrypted values", async () => {
    const { encryptField, isEncrypted } = await import("@/lib/crypto");
    expect(isEncrypted(encryptField("hello"))).toBe(true);
    expect(isEncrypted("plain text")).toBe(false);
  });

  it("fails on tampered ciphertext", async () => {
    const { encryptField, decryptField } = await import("@/lib/crypto");
    const payload = encryptField("MUGABO Eric");
    const [iv, tag, data] = payload.split(":");
    const tampered = [iv, tag, Buffer.from(`${data.slice(0, -4)}AAAA`, "base64").toString("base64")].join(":");
    expect(() => decryptField(tampered)).toThrow();
  });

  it("round-trips empty strings without encrypting", async () => {
    const { encryptField } = await import("@/lib/crypto");
    expect(encryptField("")).toBe("");
  });
});