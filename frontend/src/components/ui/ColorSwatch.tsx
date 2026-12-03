import type { CSSProperties } from "react";
import { resolveColorOption, type ColorOption } from "../../services/colorsApi";

export interface ColorSwatchProps {
  color?: Partial<ColorOption> | null;
  colorName?: string;
  colorHex?: string;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
  title?: string;
}

const SIZE_CLASSES: Record<NonNullable<ColorSwatchProps["size"]>, string> = {
  xs: "w-3 h-3",
  sm: "w-3.5 h-3.5",
  md: "w-4 h-4",
  lg: "w-10 h-10",
};

const NEUTRAL_FALLBACK_HEX = "#9CA3AF";

function isSafeSwatchUrl(url: string): boolean {
  if (url.length > 512 || /[\s"'()\\]/.test(url)) return false;
  if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(url)) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function ColorSwatch({
  color,
  colorName,
  colorHex,
  size = "sm",
  className = "",
  title,
}: ColorSwatchProps) {
  const resolved = color ?? resolveColorOption(colorName);
  const visualType = resolved?.visualType ?? "SOLID";

  let style: CSSProperties;
  if (
    visualType === "PATTERN" &&
    resolved?.patternImageUrl &&
    isSafeSwatchUrl(resolved.patternImageUrl)
  ) {
    style = {
      backgroundImage: `url(${JSON.stringify(resolved.patternImageUrl)})`,
      backgroundSize: "cover",
      backgroundPosition: "center",
    };
  } else if (visualType === "BICOLOR" && resolved?.hexPrimary && resolved?.hexSecondary) {
    style = {
      background: `linear-gradient(135deg, ${resolved.hexPrimary} 50%, ${resolved.hexSecondary} 50%)`,
    };
  } else {
    style = {
      backgroundColor: resolved?.hexPrimary ?? colorHex ?? NEUTRAL_FALLBACK_HEX,
    };
  }

  return (
    <span
      data-testid="color-swatch"
      title={title ?? resolved?.name ?? colorName}
      className={`inline-block rounded-full border border-brand-border shrink-0 ${SIZE_CLASSES[size]} ${className}`}
      style={style}
    />
  );
}
