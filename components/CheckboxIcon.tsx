"use client";

interface CheckboxIconProps {
  checked: boolean;
  disabled?: boolean;
  className?: string;
}

export function CheckboxIcon({ checked, disabled = false, className = "" }: CheckboxIconProps) {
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
      <rect x="3" y="3" width="18" height="18" rx="2" />
      {checked && <polyline points="20 6 9 17 4 12" />}
    </svg>
  );
}