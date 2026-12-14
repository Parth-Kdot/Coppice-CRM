import type { NarrativeParagraph } from "@/lib/scorecard/explain";

// A number chip in the Monday brief never ends up on a line away from the characters that touch
// it with no space between: "(" before it, ")." or "," after it. Those characters go into one
// unbreakable piece with the chip, so a line can't end in a lone "(" with the number on the next
// one. Spaces still break as usual, so a long sentence wraps normally around the chip.

type Segment = NarrativeParagraph[number];
export type FactSegment = Extract<Segment, { kind: "fact" }>;
export type BriefPiece = { kind: "words"; text: string } | { kind: "chip"; before: string; chip: FactSegment; after: string; index: number };

export function gluedPieces(paragraph: NarrativeParagraph): BriefPiece[] {
  const pieces: BriefPiece[] = [];
  // Characters the chip before took from the start of these words.
  let taken = 0;
  paragraph.forEach((segment, index) => {
    if (segment.kind === "words") {
      pieces.push({ kind: "words", text: segment.text.slice(taken) });
      taken = 0;
      return;
    }
    let before = "";
    const last = pieces[pieces.length - 1];
    if (last?.kind === "words") {
      before = /\S*$/.exec(last.text)?.[0] ?? "";
      last.text = last.text.slice(0, last.text.length - before.length);
    }
    const next = paragraph[index + 1];
    const after = next?.kind === "words" ? (/^\S*/.exec(next.text)?.[0] ?? "") : "";
    taken = after.length;
    pieces.push({ kind: "chip", before, chip: segment, after, index });
  });
  return pieces.filter((piece) => piece.kind === "chip" || piece.text !== "");
}
