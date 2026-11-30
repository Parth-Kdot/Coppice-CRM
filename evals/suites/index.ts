import type { Suite } from "../lib/types";
import { suite as f1ClaimCheck } from "./f1-claim-check";
import { suite as f1Drafts } from "./f1-drafts";
import { suite as f1Facts } from "./f1-facts";
import { suite as f1TemplateCheck } from "./f1-template-check";
import { suite as f2Research } from "./f2-research";
import { suite as f2Scout } from "./f2-scout";
import { suite as f3SmartImport } from "./f3-smart-import";
import { suite as f6Copilot } from "./f6-copilot";
import { suite as f6WeeklyBrief } from "./f6-weekly-brief";
import { suite as f7Explain } from "./f7-explain";
import { suite as f7Lab } from "./f7-lab";
import { suite as f8Archive } from "./f8-archive";
import { suite as f8Cards } from "./f8-cards";

// Every suite by id. Imported by evals/run.ts only after the eval database is set up.
export const SUITES: Record<string, Suite> = Object.fromEntries(
  [f1Facts, f1Drafts, f1ClaimCheck, f1TemplateCheck, f2Research, f2Scout, f3SmartImport, f6Copilot, f6WeeklyBrief, f7Explain, f7Lab, f8Cards, f8Archive].map((s) => [s.id, s]),
);
