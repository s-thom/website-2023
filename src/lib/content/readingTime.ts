const WORDS_PER_MINUTE = 250;

export function estimateReadingTime(body: string): {
  words: number;
  minutes: number;
} {
  const text = body
    .replace(/^```[\s\S]*?^```/gm, "")
    .replace(/^import .*$/gm, "")
    .replace(/<[^>]*>/g, "");
  const words = text.split(/\W+/).filter(Boolean).length;
  return { words, minutes: Math.ceil(words / WORDS_PER_MINUTE) };
}
