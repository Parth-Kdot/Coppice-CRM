import { describe, expect, it } from "vitest";
import { gluedPieces } from "@/components/ledger/weekly-brief-glue";
import type { NarrativeParagraph } from "@/lib/scorecard/explain";

// The Monday brief keeps a chip on one line with the characters that touch it, so a line can
// never end in a lone "(" with the number on the next line.

const w = (text: string) => ({ kind: "words" as const, text });
const f = (key: string, text: string) => ({ kind: "fact" as const, key, text, what: key });

describe("gluing a chip to the characters that touch it", () => {
  it("takes the opening parenthesis before and the closing one after into the chip's piece", () => {
    const paragraph: NarrativeParagraph = [w("Last week the team logged "), f("a", "21"), w(" entries to "), f("b", "21"), w(" companies ("), f("t", "6 more than the week before"), w(").")];
    const pieces = gluedPieces(paragraph);
    expect(pieces).toEqual([
      { kind: "words", text: "Last week the team logged " },
      { kind: "chip", before: "", chip: paragraph[1], after: "", index: 1 },
      { kind: "words", text: " entries to " },
      { kind: "chip", before: "", chip: paragraph[3], after: "", index: 3 },
      { kind: "words", text: " companies " },
      { kind: "chip", before: "(", chip: paragraph[5], after: ").", index: 5 },
    ]);
    // Nothing is lost or doubled: the text reads the same.
    const text = pieces.map((p) => (p.kind === "words" ? p.text : `${p.before}${p.chip.text}${p.after}`)).join("");
    expect(text).toBe("Last week the team logged 21 entries to 21 companies (6 more than the week before).");
  });

  it("keeps a comma or full stop right after a chip with it, and leaves the next words' space alone", () => {
    const paragraph: NarrativeParagraph = [w("Answered: "), f("a", "2"), w(", and "), f("c", "1"), w(" moved.")];
    const pieces = gluedPieces(paragraph);
    expect(pieces[1]).toMatchObject({ kind: "chip", before: "", after: "," });
    expect(pieces[2]).toEqual({ kind: "words", text: " and " });
    expect(pieces[3]).toMatchObject({ kind: "chip", before: "", after: "" });
  });

  it("handles two chips side by side and a chip at either end", () => {
    const paragraph: NarrativeParagraph = [f("a", "1"), f("b", "2"), w("x")];
    const pieces = gluedPieces(paragraph);
    expect(pieces).toEqual([
      { kind: "chip", before: "", chip: paragraph[0], after: "", index: 0 },
      { kind: "chip", before: "", chip: paragraph[1], after: "x", index: 1 },
    ]);
  });
});
