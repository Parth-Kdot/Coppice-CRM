import { describe, expect, it } from "vitest";
import { authorshipWords, leanOf, pairWords, replyWords, shareWords, vsOthersWords } from "@/components/ledger/stats-words";

// The stats page's plain sentences: each rate and chance leads with words an officer reads at a
// glance, and the exact figure follows on the page.

describe("plain words for the stats page", () => {
  it.each([
    [0, "none"],
    [0.02, "hardly any"],
    [0.1, "about 1 in 10"],
    [0.19, "about 1 in 5"],
    [0.23, "about 1 in 4"],
    [0.36, "about 1 in 3"],
    [0.5, "about 1 in 2"],
    [0.67, "about 2 in 3"],
    [0.82, "about 4 in 5"],
    [0.97, "nearly every one"],
  ])("a rate of %s reads %s", (rate, words) => {
    expect(shareWords(rate)).toBe(words);
  });

  it("writes the reply sentence with a capital and good grammar at the ends", () => {
    expect(replyWords(0.67)).toBe("About 2 in 3 sends got a reply");
    expect(replyWords(0)).toBe("No sends got a reply");
    expect(replyWords(0.99)).toBe("Nearly every send got a reply");
  });

  it("only says clearly past 95% either way, and calls the middle too close", () => {
    expect([0.999, 0.9, 0.5, 0.1, 0.001].map(leanOf)).toEqual(["clearly-ahead", "likely-ahead", "too-close", "likely-behind", "clearly-behind"]);
    expect(vsOthersWords(0.996)).toBe("Clearly gets more replies than your other templates combined");
    expect(vsOthersWords(0.5)).toBe("Too close to call against your other templates");
    expect(vsOthersWords(0.01)).toBe("Clearly gets fewer replies than your other templates combined");
  });

  it("names the leader of a pair, whichever way the chance points", () => {
    expect(pairWords("Alumni", "Career", 0.89)).toBe("Alumni likely gets more replies than Career");
    expect(pairWords("Alumni", "Career", 0.1)).toBe("Career likely gets more replies than Alumni");
    expect(pairWords("Alumni", "Career", 0.6)).toBe("Alumni and Career are too close to call yet");
    expect(authorshipWords(0.63)).toBe("AI-drafted and hand-written emails do about as well as each other so far");
    expect(authorshipWords(0.97)).toBe("AI-drafted emails clearly get more replies than hand-written ones");
  });
});
