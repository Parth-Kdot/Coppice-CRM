import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { Bars } from "@/components/ledger/bars";
import { Disclosure } from "@/components/ledger/disclosure";
import { Freshness } from "@/components/ledger/freshness";
import { OverflowMenu } from "@/components/ledger/overflow-menu";
import { Segmented } from "@/components/ledger/segmented";
import { PipelinePanel } from "@/components/ledger/pipeline-panel";
import { PageHead } from "@/components/ledger/shared";
import { StatsEmptyState } from "@/components/ledger/empty-state";
import { ExplainPanel } from "@/components/ledger/lab/explain-panel";
import { TemplateLab } from "@/components/ledger/lab/lab-section";
import { TryVariantMenu } from "@/components/ledger/lab/variant-menu";
import { CompareTable, RULES_NOTE, TemplatesTable } from "@/components/ledger/stats-blocks";
import { isConfigured } from "@/lib/ai/client";
import { isDemoWorkspace } from "@/lib/demo/create";
import { creditsUsedUp } from "@/lib/ai/messages";
import { aiUsage } from "@/lib/ai/run";
import { requireMembershipOr404 } from "@/lib/authz";
import { renderedAt } from "@/lib/rendered-at";
import { datesOf } from "@/lib/workspace-row";
import { readNarrative } from "@/lib/scorecard/explain";
import { pipelineCounts, workspaceStats } from "@/lib/stats";
import {
  authorshipChanceText,
  formatChance,
  formatCount,
  formatPct,
  formatRange,
  MATURITY_DAYS,
  MIN_SENDS,
  pairText,
  type ActiveVerdict,
  type LeadingPair,
  type Rated,
  type TemplateLine,
  type Touch,
} from "@/lib/stats-math";
import { getExperimentView } from "@/lib/template-lab/lab";
import { statsFiltersSchema } from "@/lib/validation";
import { authorshipWords, pairWords, shareWords } from "@/components/ledger/stats-words";
import "@/components/ledger/pages.css";
import "@/components/ledger/stats.css";
import { pageTitle } from "../page-title";

export async function generateMetadata({ params }: PageProps<"/[workspaceId]/stats">): Promise<Metadata> {
  const { workspaceId } = await params;
  return pageTitle(workspaceId, "Stats");
}

// Template stats, for every member (owner decision). One screen answers "which template works best,
// and which worst?" without reading more into small numbers than they hold: every rate has its likely
// range, thin or young samples say "too few yet", and best or worst is named only when the ranges
// allow it, among the templates people can still use (the rules are in lib/stats-math.ts). It
// leads with the winner and a bar per template; the ranges, chances and splits sit behind "See the math". A workspace
// with no outreach yet gets the empty state: what the page does, an example and how to start.

// The exact figures behind a named template's plain sentence: "67% of 27 sends got a reply; the real
// rate is likely 48% to 81%".
const figures = (stat: Rated) =>
  `${formatPct(stat.rate ?? 0)} of ${formatCount(stat.counted)} sends got a reply; the real rate is likely ${formatRange(stat.interval ?? { low: 0, high: 0 })}`;

// When in a company's outreach a template was mostly sent, in plain words.
const TOUCH_WORDS: Record<Touch, string> = { "1": "mostly sent as a first email", "2": "mostly sent as a first follow-up", "3+": "mostly sent as a later follow-up" };

// The one answer the page is for: the template that gets the most replies, big, with every template in
// use as a bar under it. Best is named only by the rules in lib/stats-math.ts. The ranges, the chances
// and the splits wait behind "See the math" (TheMath below).
function Winner({ templates, verdict, menu }: { templates: TemplateLine[]; verdict: ActiveVerdict; menu: (line: TemplateLine) => ReactNode }) {
  const inUse = templates.filter((t) => !t.archived);
  const best = inUse.find((t) => t.key === verdict.best);
  const share = (rate: number) => {
    const words = shareWords(rate);
    return words.charAt(0).toUpperCase() + words.slice(1);
  };
  return (
    <section className="lg-winner" aria-labelledby="stats-verdict" data-tour="stats-verdict">
      <div className="lg-winner-head" data-best={best ? "" : undefined}>
        {best ? (
          <>
            <div>
              <h2 id="stats-verdict" className="lg-winner-title">
                <strong className="lg-wrap-any">{best.name}</strong> gets the most replies
              </h2>
              <p>{share(best.stat.rate ?? 0)} emails get a reply. Send more of this one.</p>
            </div>
            <p className="lg-winner-big" aria-hidden="true">
              {formatPct(best.stat.rate ?? 0)}
            </p>
          </>
        ) : (
          <div>
            <h2 id="stats-verdict" className="lg-winner-title">
              {verdict.rated < 2 ? "No winner yet" : "Too close to call"}
            </h2>
            <p>
              {verdict.rated < 2
                ? `Send at least two templates ${MIN_SENDS} times each. A reply gets ${MATURITY_DAYS} days to arrive before an email counts.`
                : "Keep sending. The winner shows up here."}
            </p>
          </div>
        )}
      </div>
      {inUse.length > 0 && (
        <ul className="lg-winner-rows" aria-label="Replies by template">
          {inUse.map((line) => {
            const rated = line.stat.status === "rated" && line.stat.rate !== null;
            return (
              <li key={line.key} data-best={line.key === verdict.best || undefined}>
                <span className="lg-winner-name lg-wrap-any">
                  <span>{line.name}</span>
                  {menu(line)}
                </span>
                {rated ? (
                  <>
                    <Bars
                      className="lg-winner-bar"
                      viewBox="0 0 100 10"
                      bars={[
                        { width: 100, height: 10, className: "lg-winner-track" },
                        { width: Math.max(1, (line.stat.rate ?? 0) * 100), height: 10, className: "lg-winner-fill" },
                      ]}
                    />
                    <span className="lg-winner-pct lg-num">{formatPct(line.stat.rate ?? 0)}</span>
                  </>
                ) : (
                  <span className="lg-winner-wait">
                    {formatCount(line.stat.counted)} of {MIN_SENDS} emails so far
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// The figures behind the winner, in words: best, worst, how the two leaders compare, and a retired
// template that did better.
function VerdictMath({ templates, verdict, pair, mainTouch, touchHref }: { templates: TemplateLine[]; verdict: ActiveVerdict; pair: LeadingPair | null; mainTouch: Record<string, Touch>; touchHref: string }) {
  const find = (key: string | null) => templates.find((t) => t.key === key);
  const b = find(verdict.best);
  const w = find(verdict.worst);
  // With no best named, the chance between the two leading rated templates in use. Once a best is
  // named that chance is nearly always over 99%, so it adds nothing there.
  const first = pair && !b ? find(pair.first) : undefined;
  const second = pair && !b ? find(pair.second) : undefined;
  // Each named template says when it was mostly sent, so a follow-up and a first email aren't read
  // as like for like: follow-ups usually get fewer replies whatever the wording.
  const named = (label: "Best" | "Worst", line: TemplateLine) => (
    <p>
      <span className={`lg-badge ${label === "Best" ? "lg-best" : "lg-worst"}`}>{label}</span> <strong>{line.name}</strong>
      {mainTouch[line.key] && <>, {TOUCH_WORDS[mainTouch[line.key]]}</>}. {figures(line.stat)}.
    </p>
  );
  const mixed = b && w && mainTouch[b.key] && mainTouch[w.key] && mainTouch[b.key] !== mainTouch[w.key];
  return (
    <div className="lg-stats-figures">
      {b && named("Best", b)}
      {w && named("Worst", w)}
      {mixed && (
        <p>
          Follow-ups usually get fewer replies than first emails.{" "}
          <Link href={touchHref} className="lg-link">
            Split by attempt
          </Link>{" "}
          to compare like with like.
        </p>
      )}
      {pair && first && second && (
        <p>
          {pairWords(first.name, second.name, pair.chance)}. <span className="lg-hint" title={pairText(first.name, second.name, pair.chance)}>
            ({formatChance(pair.chance)})
          </span>
        </p>
      )}
      {verdict.retiredBetter && (
        <p>
          A retired template did better: {verdict.retiredBetter.name} ({formatPct(verdict.retiredBetter.rate)}).
        </p>
      )}
    </div>
  );
}

export default async function StatsPage({ params, searchParams }: PageProps<"/[workspaceId]/stats">) {
  const { workspaceId } = await params;
  const { userId, role } = await requireMembershipOr404(workspaceId);

  // A repeated URL param (?by=a&by=b) arrives as an array; use the first.
  const raw = await searchParams;
  const { by } = statsFiltersSchema.parse({ by: [raw.by].flat()[0] ?? null });
  const split = by ?? "none";
  const tenant = { userId, workspaceId };
  const [stats, usage, experiment, pipeline] = await Promise.all([workspaceStats(tenant, split), aiUsage(tenant), getExperimentView(tenant), pipelineCounts(tenant)]);
  const pipelinePanel = <PipelinePanel counts={pipeline} boardHref={`/${workspaceId}/board`} />;
  // The stored explanation is read, never written, here: the AI is only ever asked by its button.
  const explained = await readNarrative(tenant, split === "none" ? stats : undefined);
  const demo = await isDemoWorkspace(workspaceId);
  // The demo's AI answers from a script, so it needs no key.
  const aiOn = (demo || isConfigured()) && usage.enabled;
  const { day, timeZone } = await datesOf(workspaceId);
  const base = `/${workspaceId}/stats`;
  const { ai, hand, lead } = stats.authorship;
  const sent = stats.templates.reduce((sum, t) => sum + t.stat.sent, stats.noTemplate.stat.sent);

  const more =
    role === "owner" ? (
      <OverflowMenu
        label="More actions for stats"
        items={[{ key: "manage", label: "Manage templates", href: `/${workspaceId}/settings#templates` }]}
      />
    ) : undefined;

  if (sent === 0) {
    const companies = Object.values(pipeline).reduce((sum, n) => sum + n, 0);
    return (
      <div className="lg-page-stats">
        <Freshness at={renderedAt()} />
        <PageHead title="Stats" sub="See which emails get replies.">
          {more}
        </PageHead>
        {companies > 0 && pipelinePanel}
        <StatsEmptyState workspaceId={workspaceId} isOwner={role === "owner"} companies={companies} />
      </div>
    );
  }

  const authorship =
    lead === "ai"
      ? "AI-drafted emails get replies more often than hand-written ones."
      : lead === "hand"
        ? "Hand-written emails get replies more often than AI-drafted ones."
        : "AI-drafted and hand-written emails: no clear difference yet.";
  const { gaps } = stats;
  return (
    <div className="lg-page-stats">
      <Freshness at={renderedAt()} />
      <PageHead title="Stats" sub="See which emails get replies.">
        {more}
      </PageHead>
      {pipelinePanel}

      <Winner
        templates={stats.templates}
        verdict={stats.activeVerdict}
        menu={(line) =>
          role === "owner" && aiOn ? (
            <span className="lg-rowmenu">
              <TryVariantMenu workspaceId={workspaceId} templateId={line.key} templateName={line.name} running={experiment?.status === "RUNNING"} />
            </span>
          ) : null
        }
      />

      {(aiOn || explained.narrative) && (
        <ExplainPanel
          workspaceId={workspaceId}
          paragraphs={explained.narrative?.paragraphs ?? null}
          written={explained.narrative ? `${demo ? "Sample text from" : "Written by AI on"} ${day(explained.narrative.createdAt)}, asked for by ${explained.narrative.createdByName}` : null}
          changed={explained.changed}
          dropped={explained.narrative?.dropped ?? 0}
          canAsk={aiOn}
          limitLine={aiOn && usage.used >= usage.limit ? creditsUsedUp(usage.used, usage.limit) : null}
        />
      )}

      <Disclosure summary="See the math" className="lg-stats-more" defaultOpen={split !== "none"} id="math">
        <ul className="lg-rules">
          {RULES_NOTE.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
        <VerdictMath templates={stats.templates} verdict={stats.activeVerdict} pair={stats.chances.pair} mainTouch={stats.mainTouch} touchHref={`${base}?by=touch`} />
        <Segmented
          label="Split each template"
          value={split}
          options={[
            { value: "none", label: "All", href: base },
            { value: "industry", label: "By industry", href: `${base}?by=industry` },
            { value: "touch", label: "By attempt", href: `${base}?by=touch` },
          ]}
        />
        <TemplatesTable lines={stats.templates} noTemplate={stats.noTemplate} best={stats.activeVerdict.best} worst={stats.activeVerdict.worst} split={split} chances={stats.chances.vsOthers} />
        {split === "touch" && <p className="lg-hint mt-2">By attempt: the 1st, 2nd, or 3rd-or-later outreach to that company.</p>}
      </Disclosure>

      <TemplateLab timeZone={timeZone} view={experiment} isOwner={role === "owner"} canStart={aiOn} templates={stats.templates.map((t) => ({ id: t.key, name: t.name }))} workspaceId={workspaceId} />

      {/* Only once both sides have enough emails to say something. */}
      {ai.status === "rated" && hand.status === "rated" && (
        <Disclosure summary="AI vs hand-written" className="lg-stats-more">
          <p>{authorship}</p>
          {stats.chances.authorship !== null && (
            <p>
              {authorshipWords(stats.chances.authorship)}. <span className="lg-hint" title={authorshipChanceText(stats.chances.authorship)}>
                ({formatChance(stats.chances.authorship)})
              </span>
            </p>
          )}
          <CompareTable
            first="Email"
            rows={[
              { label: "From an AI draft", stat: ai, standing: lead === "ai" ? "best" : null },
              { label: "Written by hand", stat: hand, standing: lead === "hand" ? "best" : null },
            ]}
          />
        </Disclosure>
      )}

      {gaps.repliedUnmarked > 0 && (
        <Disclosure summary="Mark who replied" count={`${formatCount(gaps.repliedUnmarked)} to fix`} className="lg-stats-more">
          <p>
            {formatCount(gaps.repliedUnmarked)} replied {gaps.repliedUnmarked === 1 ? "company needs" : "companies need"} a reply marked. Open one and press
            &ldquo;Mark which one got the reply&rdquo;.
          </p>
        </Disclosure>
      )}
    </div>
  );
}
