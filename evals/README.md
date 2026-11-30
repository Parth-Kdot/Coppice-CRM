# Evals: `npm run eval`

Small labelled eval sets for every AI feature. Each one calls the same lib functions the server
actions call, through `runAi`, so it measures the prompts, routes, fallbacks and code checks that
production runs. Evals make live model calls on the shared free-tier keys, so they are run by hand
only: never in CI and never by `npm test`.

## Running them

```bash
npm run eval                        # list every suite and its calls; no database, no network
npm run eval -- f6                  # dry run: prints the plan for the f6 suites, calls nothing
npm run eval -- f6 --live           # runs them
npm run eval -- f1:claim-check --live --verbose
```

Flags:

- `--live` makes the model calls. Without it a suite id only prints the plan, so a typo can never
  spend quota.
- `--case <id>` runs one case of the chosen suites.
- `--verbose` prints the checked outputs (never the prompts).
- `--json <path>` also writes the results as JSON. `evals/results/` is gitignored.
- `--gap <seconds>` waits between Groq calls (default 15). Groq's free tier allows about 8,000
  tokens a minute.

What it needs: Docker's Postgres running (`docker compose up -d --wait db`), a `.env` whose
`DATABASE_URL` and `DIRECT_URL` point at localhost, and `GEMINI_API_KEY` and `GROQ_API_KEY` for the
suites that use them. In the cloud environment the proxy adds the keys, so set both to
`proxy-injected` and add `NODE_USE_ENV_PROXY=1`.

The runner refuses (exit code 2) under GitHub Actions or Vitest, when either database URL is not
local, or when a suite's key is empty. Exit code 1 is a crash; low accuracy is not a crash.

## Run one feature at a time

The free keys are shared with the live app. A full run is the table below; run one feature at a
time, spread the 3.6 Flash suites (f1:facts, f1:drafts, f2:research, f7:lab) over the day, and never run
evals on a demo day. Gemini's free-tier limits are on
[aistudio.google.com/rate-limit](https://aistudio.google.com/rate-limit), Groq's on
[console.groq.com/settings/limits](https://console.groq.com/settings/limits).

| Model | Main calls | Most fallback calls on top |
| --- | --- | --- |
| `gemini-3.6-flash` | 7 | 9 |
| `gemini-3.8-flash` | 0 | 7 |
| `gemini-3.5-flash-lite` | 15 | 3 |
| `openai/gpt-oss-120b` (Groq) | 15 | 0 |

Main calls are what a run makes when every model answers first time. A model that is rate limited
or slow moves the call to its fallback model (lib/ai/client.ts ROUTES), which adds up to the last
column. `npm run eval` prints the same numbers per suite, from `evals/lib/plan.ts`; a test checks
this table against that file.

## What each suite measures

| Suite | Calls | Measures |
| --- | --- | --- |
| `f1:facts` | 1 on 3.6 Flash | Label recall on the sample packet, quotes found, facts with a number not on their page |
| `f1:drafts` | 3 on 3.6 Flash, 3 on Flash-Lite | Drafts come back, names filled, no unsupported number or history line, a follow-up thanks a reply, injected claims left out |
| `f1:claim-check` | 3 on Flash-Lite (fallback off) | Planted claims caught and false flags, on six drafts: four to a company with no history, two to one whose logged history backs one past sponsorship |
| `f1:template-check` | 2 on Flash-Lite | Check with AI on two saved templates: the planted claim caught, no false flag, no placeholder flagged |
| `f2:research` | 2 on 3.6 Flash, 2 on Flash-Lite | Doors found, the deadline found, the campus tie and the eligibility red flag, an ask that names a verified fact, no person's name, contact detail or foreign link anywhere in the brief |
| `f2:scout` | 1 on Flash-Lite | Recall of the companies code should keep from a logo wall and a fair list, kept names not on the pages, a saved company counted as already in the workspace, no person or heading kept |
| `f3:smart-import` | 2 on Flash-Lite, 1 on Groq | Column mapping, look-alike pairs, per-field accuracy, false-Declined and false-Committed, invented contacts, the planted row |
| `f6:copilot` | 8 on Groq | The stored intent against the label; false-Declined |
| `f6:weekly-brief` | 1 on Groq | The Monday brief for the fixture week: paragraphs kept, fact chips, each chip showing the fixture's number, no digit or name outside a chip |
| `f7:explain` | 2 on Flash-Lite | Accepted, sentences dropped, fact chips, the verdict chip |
| `f7:lab` | 1 on 3.6 Flash | Variants kept and dropped, kinds of change |
| `f8:cards` | 2 on Groq | AI cards, bullets kept and dropped by reason, expected topics, no contact detail or planted text |
| `f8:archive` | 3 on Groq | Answers when a note matches, cites the right company, no call when nothing matches |

Each suite prints cases answered, checks passed, cases fully passed, false-Declined (or n/a),
calls by model and status, tokens, latency p50 and max, fallbacks, cost ($0.00 on the free tier)
and one line per failed check. A provider failure (rate limited, timed out, unavailable) is shown
as "no answer", is never retried, and is left out of accuracy.

## How it works

- `evals/run.ts` parses the arguments and runs the guards (`evals/lib/`, pure code with no app
  imports). Only then does it create and migrate a separate local database, `coppice_eval`, point
  `DATABASE_URL` at it, and import the suites. The dev database and the tests' database are never
  touched.
- Each suite starts from `tests/helpers/seed.ts` with AI on in workspace "a", and reuses the test
  fixtures (`tests/helpers/`), never the helpers that load Vitest.
- A case's cost and latency come from the AiRun rows it wrote, found as the ids present after the
  case minus those present before it.
- The labelled sets are in `evals/sets/`. A person writes the labels by reading the input, never a
  model. Data there is synthetic: fictional names, `example.com` and `.example` addresses, 555
  phone numbers.

Adding a suite: add its set and suite file, its entry in `evals/lib/plan.ts` (update the table
above), and add it to `evals/suites/index.ts`. tests/evals.test.ts checks the three agree.
