"use client";

interface RadioIconProps {
  checked: boolean;
  disabled?: boolean;
  className?: string;
}

export function RadioIcon({ checked, disabled = false, className = "" }: RadioIconProps) {
  return (
    <svg
      className={`w-5 h-5 shrink-0 ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ opacity: disabled ? 0.5 : checked ? 1 : 0.8 }}
    >
      <circle cx="12" cy="12" r="10" />
      {checked && <circle cx="12" cy="12" r="4" fill="currentColor" />}
    </svg>
  );
}