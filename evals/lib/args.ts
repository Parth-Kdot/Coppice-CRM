import { SUITE_IDS } from "./plan";

// The command line: `npm run eval -- [suite ids] [flags]`.
//   no ids        list every suite and its calls (no database, no network)
//   f1            every f1 suite; f1:claim-check one suite; several ids are allowed
//   --live        actually call the models (without it, a suite id only prints the plan)
//   --case <id>   run one case of the chosen suites
//   --verbose     print the checked outputs (never the prompts)
//   --json <path> also write the results as JSON (evals/results/ is gitignored)
//   --gap <s>     seconds to wait between Groq calls (default 15; Groq's free tier allows about
//                 8,000 tokens a minute)

export type EvalArgs = {
  suites: string[];
  live: boolean;
  caseId: string | null;
  verbose: boolean;
  json: string | null;
  gapSeconds: number;
};

export type Parsed = { ok: true; args: EvalArgs } | { ok: false; error: string };

export const DEFAULT_GAP_SECONDS = 15;

// A suite id, or a feature ("f1") that stands for all of its suites.
function expand(id: string, known: string[]): string[] | null {
  if (known.includes(id)) return [id];
  const matches = known.filter((s) => s.startsWith(`${id}:`));
  return matches.length ? matches : null;
}

export function parseArgs(argv: string[], known: string[] = SUITE_IDS): Parsed {
  const args: EvalArgs = { suites: [], live: false, caseId: null, verbose: false, json: null, gapSeconds: DEFAULT_GAP_SECONDS };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) return null;
      i++;
      return next;
    };
    if (arg === "--live") args.live = true;
    else if (arg === "--verbose") args.verbose = true;
    else if (arg === "--case") {
      const v = value();
      if (!v) return { ok: false, error: "--case needs a case id." };
      args.caseId = v;
    } else if (arg === "--json") {
      const v = value();
      if (!v) return { ok: false, error: "--json needs a file path." };
      args.json = v;
    } else if (arg === "--gap") {
      const v = value();
      const seconds = v === null ? NaN : Number(v);
      if (!Number.isFinite(seconds) || seconds < 0 || seconds > 600) return { ok: false, error: "--gap needs a number of seconds from 0 to 600." };
      args.gapSeconds = seconds;
    } else if (arg.startsWith("-")) {
      return { ok: false, error: `Unknown flag ${arg}.` };
    } else {
      const ids = expand(arg, known);
      if (!ids) return { ok: false, error: `Unknown suite ${arg}. Run npm run eval to list them.` };
      for (const id of ids) if (!args.suites.includes(id)) args.suites.push(id);
    }
  }
  if (args.suites.length === 0 && (args.live || args.caseId)) {
    return { ok: false, error: "Name the suites to run, for example npm run eval -- f6 --live." };
  }
  return { ok: true, args };
}
