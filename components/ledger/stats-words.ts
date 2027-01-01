// The stats page in plain words. Every rate and chance on the page keeps its exact figure (the
// math is lib/stats-math.ts), but each leads with one sentence an officer can read at a glance:
// "about 2 in 3 sends got a reply", "clearly ahead of your other templates". The figure follows,
// smaller, for whoever wants it. Pure, so the words are tested on their own.

// The friendly fractions a rate is rounded to, lowest first.
const SHARES: [number, string][] = [
  [1 / 20, "1 in 20"],
  [1 / 10, "1 in 10"],
  [1 / 8, "1 in 8"],
  [1 / 6, "1 in 6"],
  [1 / 5, "1 in 5"],
  [1 / 4, "1 in 4"],
  [1 / 3, "1 in 3"],
  [2 / 5, "2 in 5"],
  [1 / 2, "1 in 2"],
  [3 / 5, "3 in 5"],
  [2 / 3, "2 in 3"],
  [3 / 4, "3 in 4"],
  [4 / 5, "4 in 5"],
  [9 / 10, "9 in 10"],
];

// "about 2 in 3" for 0.67. Under 1 in 20 is "hardly any"; from 19 in 20 up it is "nearly every".
export function shareWords(rate: number): string {
  if (rate <= 0) return "none";
  if (rate < 0.035) return "hardly any";
  if (rate >= 0.95) return "nearly every one";
  let best = SHARES[0];
  for (const share of SHARES) if (Math.abs(share[0] - rate) < Math.abs(best[0] - rate)) best = share;
  return `about ${best[1]}`;
}

// How sure the page is that a template gets more replies than the others, in words. The bands are
// wide on purpose: past 95% either way it is "clearly", past 80% "likely", and in between the data
// can't tell them apart yet.
export type Lean = "clearly-ahead" | "likely-ahead" | "too-close" | "likely-behind" | "clearly-behind";
export function leanOf(p: number): Lean {
  if (p >= 0.95) return "clearly-ahead";
  if (p >= 0.8) return "likely-ahead";
  if (p > 0.2) return "too-close";
  if (p > 0.05) return "likely-behind";
  return "clearly-behind";
}

const VS_OTHERS: Record<Lean, string> = {
  "clearly-ahead": "Clearly gets more replies than your other templates combined",
  "likely-ahead": "Likely gets more replies than your other templates combined",
  "too-close": "Too close to call against your other templates",
  "likely-behind": "Likely gets fewer replies than your other templates combined",
  "clearly-behind": "Clearly gets fewer replies than your other templates combined",
};
export const vsOthersWords = (p: number) => VS_OTHERS[leanOf(p)];

// "Career fair likely gets more replies than Alumni angle", or "too close to call" between them.
export function pairWords(first: string, second: string, p: number): string {
  const lean = leanOf(p);
  if (lean === "too-close") return `${first} and ${second} are too close to call yet`;
  const how = lean.startsWith("clearly") ? "clearly" : "likely";
  return lean.endsWith("ahead") ? `${first} ${how} gets more replies than ${second}` : `${second} ${how} gets more replies than ${first}`;
}

// AI-drafted against hand-written emails, the same way.
export function authorshipWords(p: number): string {
  const lean = leanOf(p);
  if (lean === "too-close") return "AI-drafted and hand-written emails do about as well as each other so far";
  const how = lean.startsWith("clearly") ? "clearly" : "likely";
  return lean.endsWith("ahead") ? `AI-drafted emails ${how} get more replies than hand-written ones` : `Hand-written emails ${how} get more replies than AI-drafted ones`;
}

// "About 2 in 3 sends got a reply" with the rate it rounds.
export function replyWords(rate: number): string {
  const share = shareWords(rate);
  if (share === "none") return "No sends got a reply";
  if (share === "hardly any") return "Hardly any sends got a reply";
  if (share === "nearly every one") return "Nearly every send got a reply";
  return `${share.charAt(0).toUpperCase()}${share.slice(1)} sends got a reply`;
}
