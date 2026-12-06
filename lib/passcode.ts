// Passcodes are digits only and must be at least four digits long. There is no
// upper length limit. These helpers are shared by the login page, the
// self-service passcode form, and the admin user tools so the rules cannot
// drift apart.

import { MIN_PASSCODE_LENGTH } from "./constants";

export const PASSCODE_HINT = `at least ${MIN_PASSCODE_LENGTH} digits`;

export function isValidPasscode(value: string): boolean {
  return new RegExp(`^[0-9]{${MIN_PASSCODE_LENGTH},}$`).test(value);
}

/** Keeps only digits. There is deliberately no maximum length. */
export function toPasscodeDigits(value: string): string {
  return value.replace(/\D/g, "");
}

export interface PasscodeChangeInput {
  current: string;
  next: string;
  confirm: string;
}

/** Client-safe rules; the server additionally verifies the current hash. */
export function passcodeChangeError(input: PasscodeChangeInput): string | null {
  if (!isValidPasscode(input.current)) {
    return `Enter your current passcode (${PASSCODE_HINT}).`;
  }
  if (!isValidPasscode(input.next)) {
    return `The new passcode must be ${PASSCODE_HINT}.`;
  }
  if (input.next !== input.confirm) {
    return "The new passcode and the confirmation do not match.";
  }
  if (input.next === input.current) {
    return "The new passcode must be different from the current passcode.";
  }
  return null;
}
