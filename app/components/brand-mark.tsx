import { useId } from "react";

/** The "m." mark: same geometry as the app icon, so the sidebar and home-screen icon match. */
export function BrandMark({ className }: { className?: string }) {
  // Unique gradient ids: the mark renders twice (hidden sidebar + phone toolbar) and
  // a duplicate id would make the visible copy reference the hidden one and go blank.
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 512 512" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-tile`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#232838" />
          <stop offset="1" stopColor="#0c0e13" />
        </linearGradient>
        <linearGradient id={`${id}-accent`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9db3ff" />
          <stop offset="1" stopColor="#3f63d8" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="116" fill={`url(#${id}-tile)`} />
      <path d="M104 352V216a56 56 0 0 1 112 0V352M216 216a56 56 0 0 1 112 0V352" fill="none" stroke="#fff" strokeWidth="60" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="410" cy="352" r="34" fill={`url(#${id}-accent)`} />
    </svg>
  );
}
