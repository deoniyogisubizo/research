import { describe, expect, it } from "vitest";
import { MIN_PASSCODE_LENGTH } from "@/lib/constants";
import {
  PASSCODE_HINT,
  isValidPasscode,
  passcodeChangeError,
  toPasscodeDigits,
} from "@/lib/passcode";

describe("passcode rules", () => {
  it("requires at least four digits and has no maximum", () => {
    expect(MIN_PASSCODE_LENGTH).toBe(4);
    expect(PASSCODE_HINT).toBe("at least 4 digits");
    expect(isValidPasscode("1234")).toBe(true);
    expect(isValidPasscode("123456789")).toBe(true);
    expect(isValidPasscode("1".repeat(50))).toBe(true);
  });

  it("rejects short and non-digit passcodes", () => {
    expect(isValidPasscode("123")).toBe(false);
    expect(isValidPasscode("123a")).toBe(false);
    expect(isValidPasscode("12 34")).toBe(false);
    expect(isValidPasscode("")).toBe(false);
  });

  it("keeps every digit and caps nothing", () => {
    expect(toPasscodeDigits(" 12a34-567890 ")).toBe("1234567890");
    expect(toPasscodeDigits("1".repeat(25))).toBe("1".repeat(25));
    expect(toPasscodeDigits("ab")).toBe("");
  });
});

describe("passcode change validation", () => {
  const current = "1234";

  it("requires a valid current, new and confirmation", () => {
    expect(passcodeChangeError({ current: "", next: "5678", confirm: "5678" })).toMatch(
      /current/i,
    );
    expect(passcodeChangeError({ current, next: "567", confirm: "567" })).toMatch(/new passcode/i);
    expect(passcodeChangeError({ current, next: "5678", confirm: "5679" })).toMatch(
      /do not match/i,
    );
    expect(passcodeChangeError({ current, next: current, confirm: current })).toMatch(
      /different from the current/i,
    );
  });

  it("accepts a valid change of any length", () => {
    expect(passcodeChangeError({ current, next: "5678", confirm: "5678" })).toBeNull();
    expect(
      passcodeChangeError({ current, next: "987654321012345", confirm: "987654321012345" }),
    ).toBeNull();
  });
});
