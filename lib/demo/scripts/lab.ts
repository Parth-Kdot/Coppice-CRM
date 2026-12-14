import { checkVariants, type CheckContext, type LabVariant } from "@/lib/template-lab/check";
import type { LabReply } from "@/lib/validation";

// The try-it workspace's Template Lab (lib/template-lab/propose.ts). Pure: up to three variants of
// the template in the request, each changing one place in it (a warmer opening, a gentler
// closing, or one sentence fewer), kept only if they pass the Lab's own checks.

const SENTENCE_END = /[.!?]["')\]]*$/;
const isContentLine = (line: string) => SENTENCE_END.test(line.trim());

// The template's lines, and the indexes of the lines holding a whole sentence.
function contentLines(body: string): { lines: string[]; at: number[] } {
  const lines = body.split("\n");
  return { lines, at: lines.flatMap((line, i) => (isContentLine(line) ? [i] : [])) };
}

function opening(body: string): LabVariant | null {
  const { lines, at } = contentLines(body);
  if (at.length === 0) return null;
  const i = at[0];
  lines[i] = `I hope your week is going well. ${lines[i].trim()}`;
  return { kind: "opening", summary: "Opens with a friendly line before the pitch, so a cold email reads less like a form letter.", body: lines.join("\n") };
}

function closing(body: string): LabVariant | null {
  const { lines, at } = contentLines(body);
  if (at.length === 0) return null;
  const i = at[at.length - 1];
  lines[i] = `${lines[i].trim()} Thanks for taking a look either way.`;
  return { kind: "closing", summary: "Ends on a thank-you that makes a reply feel easy, even if the answer is no.", body: lines.join("\n") };
}

// Drops the last sentence of the first line that holds more than one.
function shorter(body: string): LabVariant | null {
  const lines = body.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const sentences = lines[i].trim().split(/(?<=[.!?])\s+/);
    if (sentences.length < 2) continue;
    lines[i] = sentences.slice(0, -1).join(" ");
    return { kind: "shorter", summary: "Cuts a sentence from the pitch, so the ask comes sooner.", body: lines.join("\n") };
  }
  return null;
}

export function scriptedLab(body: string, context: CheckContext): LabReply {
  const proposed = [opening(body), shorter(body), closing(body)].filter((v): v is LabVariant => v !== null);
  const { kept } = checkVariants(body, proposed, context);
  return { variants: kept.length > 0 ? kept : proposed };
}
