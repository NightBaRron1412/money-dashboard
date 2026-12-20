import { brandAsset, type MarkKind } from "@/lib/money/brands";
import type { ReactNode } from "react";

export function CompanyMark({
  name,
  kind = "merchant",
  size = 24,
  initial = false,
  children,
}: {
  name?: string | null;
  kind?: MarkKind;
  size?: number;
  initial?: boolean;
  children?: ReactNode;
}) {
  const asset = name && brandAsset(name, kind);
  if (!asset && !initial) return children ?? null;
  const letter = !asset && name?.match(/[\p{L}\p{N}]/u)?.[0];
  if (!asset && !letter) return children ?? null;
  return (
    <span
      aria-hidden="true"
      className={asset ? "brand-mark" : "brand-mark brand-initial"}
      style={{
        width: size,
        height: size,
        fontSize: size / 2,
        backgroundImage: asset ? `url("${asset}")` : undefined,
        backgroundSize:
          asset === "/brands/qnb.com.png"
            ? "auto 82%"
            : asset && (asset.endsWith(".jpg") || fullTile.has(asset))
              ? "cover"
              : undefined,
        backgroundPosition: asset === "/brands/qnb.com.png" ? "1% center" : undefined,
      }}
    >
      {letter && letter.toUpperCase()}
    </span>
  );
}

const fullTile = new Set(
  [
    "amazon.ca",
    "bmo.com",
    "claude.ai",
    "aws.amazon.com",
    "cineplex.com",
    "homedepot.ca",
    "ibkr.com",
    "koho.ca",
    "lcbo.com",
    "perplexity.ai",
    "supabase.com",
    "vercel.com",
    "pizzapizza.ca",
    "skipthedishes.com",
    "sportchek.ca",
    "indigo.ca",
    "kfc.ca",
    "schwab.com",
    "popeyes.com",
    "soundcloud.com",
    "decathlon.ca",
    "booking.com",
  ].map((domain) => "/brands/" + domain + ".png")
);
