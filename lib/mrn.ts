// MRN handling: configurable format, exact-match duplicate detection.

const DEFAULT_PATTERN = /^[A-Z0-9-]{4,12}$/;

function pattern(): RegExp {
  const raw = process.env.MRN_PATTERN;
  if (!raw) return DEFAULT_PATTERN;
  try {
    return new RegExp(raw);
  } catch {
    return DEFAULT_PATTERN;
  }
}

export function normalizeMrn(value: string): string {
  return value.trim().toUpperCase();
}

export function isValidMrn(value: string): boolean {
  return pattern().test(normalizeMrn(value));
}

export function mrnFormatHint(): string {
  return "4-12 characters, letters/digits/hyphen, e.g. KF100234";
}

// Rwandan mobile formats: 07XXXXXXXX (MTN/Airtel), optional +250 prefix.
const PHONE_PATTERN = /^(?:\+?250|0)7[2-9]\d{7}$/;

export function normalizePhone(value: string): string {
  return value.replace(/[\s-]/g, "");
}

export function isValidRwandanPhone(value: string): boolean {
  const normalized = normalizePhone(value);
  return PHONE_PATTERN.test(normalized);
}