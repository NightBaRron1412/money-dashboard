import { brandAsset, type MarkKind } from "@/lib/money/brands";
import type { ReactNode } from "react";

export function CompanyMark({
  name,
  kind = "merchant",
  size = 24,
  children,
}: {
  name?: string | null;
  kind?: MarkKind;
  size?: number;
  children?: ReactNode;
}) {
  const asset = name && brandAsset(name, kind);
  if (!asset) return children ?? null;
  return (
    <span
      aria-hidden="true"
      className="brand-mark"
      style={{
        width: size,
        height: size,
        backgroundImage: `url("${asset}")`,
      }}
    />
  );
}
