import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// The design system's type scale (tailwind.config.ts fontSize) uses names that
// tailwind-merge would otherwise read as text colors, so `text-caption text-negative`
// would lose one of them. Register them as font sizes.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["hero", "large-title", "title-1", "title-2", "headline", "body", "subhead", "footnote", "caption"] }],
      shadow: [{ shadow: ["e1", "e2", "e3", "card", "soft", "glow"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const scrollToId = (id: string) => {
  const element = document.getElementById(id);
  if (element) {
    element.scrollIntoView({ behavior: "smooth", block: "start" });
  }
};
