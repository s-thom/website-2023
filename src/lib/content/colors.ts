import { converter } from "culori";
import seedrandom from "seedrandom";

export function getPageColorAngle(
  notionId: string,
  themeColor: string | null,
): number {
  const hexMatch = themeColor?.match(/^(#[0-9a-fA-F]{6})$/);
  if (hexMatch) {
    return converter("oklch")(hexMatch[1])?.h ?? 0;
  }
  return Math.round(seedrandom(notionId)() * 360);
}
