import type { Metadata } from "next";
import Link from "next/link";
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
import { authorshipWords, pairWords, replyWords } from "@/components/ledger/stats-words";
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
// allow it, among the templates people can still use (the rules are in lib/stats-math.ts and behind
// "How to read this"). Everything past the verdict and the table sits one click away. A workspace
// with no outreach yet gets the empty state: what the page does, an example and how to start.

const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// The exact figures behind a named template's plain sentence: "67% of 27 sends got a reply; the real
// rate is likely 48% to 81%".
const figures = (stat: Rated) =>
  `${formatPct(stat.rate ?? 0)} of ${formatCount(stat.counted)} sends got a reply; the real rate is likely ${formatRange(stat.interval ?? { low: 0, high: 0 })}`;

// When in a company's outreach a template was mostly sent, in plain words.
const TOUCH_WORDS: Record<Touch, string> = { "1": "mostly sent as a first email", "2": "mostly sent as a first follow-up", "3+": "mostly sent as a later follow-up" };

function Verdict({
  templates,
  verdict,
  pair,
  mainTouch,
  touchHref,
}: {
  templates: TemplateLine[];
  verdict: ActiveVerdict;
  pair: LeadingPair | null;
  mainTouch: Record<string, Touch>;
  touchHref: string;
}) {
  const find = (key: string | null) => templates.find((t) => t.key === key);
  const b = find(verdict.best);
  const w = find(verdict.worst);
  // With no best named, the chance between the two leading rated templates in use. Once a best is
  // named that chance is nearly always over 99%, so it adds nothing there.
  const first = pair && !b ? find(pair.first) : undefined;
  const second = pair && !b ? find(pair.second) : undefined;
  const { rated } = verdict;
  const inUse = templates.filter((t) => !t.archived).length;
  // Each named template says when it was mostly sent, so a follow-up and a first email aren't read
  // as like for like: follow-ups usually get fewer replies whatever the wording.
  // Each leads with one plain sentence; the figures follow, smaller.
  const named = (label: "Best" | "Worst", line: TemplateLine) => (
    <div className="lg-verdict-line" data-standing={label === "Best" ? "best" : "worst"}>
      <span className={`lg-badge ${label === "Best" ? "lg-best" : "lg-worst"}`}>{label}</span>
      <div>
        <p>
          <strong className="lg-verdict-name">{line.name}</strong> {label === "Best" ? "gets the most replies" : "gets the fewest replies"}:{" "}
          {replyWords(line.stat.rate ?? 0).replace(/^./, (c) => c.toLowerCase())}.
        </p>
        <p className="lg-hint lg-verdict-math">
          {mainTouch[line.key] && <>{sentenceCase(TOUCH_WORDS[mainTouch[line.key]])}. </>}
          {figures(line.stat)}.
        </p>
      </div>
    </div>
  );
  const mixed = b && w && mainTouch[b.key] && mainTouch[w.key] && mainTouch[b.key] !== mainTouch[w.key];
  let why: string | null = null;
  if (rated < 2) {
    why =
      rated === 0
        ? `Not enough emails yet. Each template needs ${MIN_SENDS} that are at least ${MATURITY_DAYS} days old.`
        : `Only one template has enough emails so far. Each template needs ${MIN_SENDS} that are at least ${MATURITY_DAYS} days old.`;
  } else if (!b && !w) {
    why = "No clear best or worst yet: the likely ranges overlap, so the data can't tell the templates apart.";
  }
  return (
    <section className="lg-panel lg-verdict" aria-labelledby="stats-verdict" data-tour="stats-verdict">
      <div className="lg-panel-head">
        <h2 id="stats-verdict" className="lg-panel-title">
          Best and worst
          {/* The Time Capsule recap rates one board year; this page counts every send. */}
          <span className="lg-panel-scope">All time</span>
        </h2>
        {inUse > 0 && (
          <span className="lg-panel-count">
            {rated} of {inUse} {inUse === 1 ? "template" : "templates"} rated so far
          </span>
        )}
      </div>
      <div className="lg-panel-body">
        {b && named("Best", b)}
        {w && named("Worst", w)}
        {mixed && (
          <p className="lg-hint">
            These two were sent at different points, and follow-ups usually get fewer replies than first emails.{" "}
            <Link href={touchHref} className="lg-link">
              Split the table by attempt
            </Link>{" "}
            to compare like with like.
          </p>
        )}
        {rated >= 2 && b && !w && <p className="lg-muted">No clear worst: the others&apos; ranges overlap each other, so none stands out as the lowest.</p>}
        {rated >= 2 && w && !b && <p className="lg-muted">No clear best: the others&apos; ranges overlap each other, so none stands out as the highest.</p>}
        {why && <p>{why}</p>}
        {pair && first && second && (
          <p>
            {pairWords(first.name, second.name, pair.chance)}. <span className="lg-hint" title={pairText(first.name, second.name, pair.chance)}>
              ({formatChance(pair.chance)})
            </span>
          </p>
        )}
        {verdict.retiredBetter && (
          <p className="lg-hint">
            A retired template did better: {verdict.retiredBetter.name} ({formatPct(verdict.retiredBetter.rate)}).
          </p>
        )}
      </div>
    </section>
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
  const aiOn = isConfigured() && usage.enabled;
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
        <PageHead title="Stats" sub="Where the pipeline stands, and which templates get replies.">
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
        : ai.status === "rated" && hand.status === "rated"
          ? "AI-drafted and hand-written emails: no clear difference yet."
          : "AI-drafted and hand-written emails: too few sends yet to compare.";
  const { gaps } = stats;
  const gapParts = [
    gaps.repliedUnmarked > 0 && `${formatCount(gaps.repliedUnmarked)} replied ${gaps.repliedUnmarked === 1 ? "company has" : "companies have"} no reply marked`,
    gaps.noTemplate > 0 && `${formatCount(gaps.noTemplate)} ${gaps.noTemplate === 1 ? "send has" : "sends have"} no template`,
    gaps.maturing > 0 && `${formatCount(gaps.maturing)} too new to count yet`,
  ].filter((part): part is string => typeof part === "string");

  return (
    <div className="lg-page-stats">
      <Freshness at={renderedAt()} />
      <PageHead title="Stats" sub="Where the pipeline stands, and which templates get replies.">
        {more}
      </PageHead>
      {pipelinePanel}
      <Disclosure variant="inline" summary="How to read this" className="lg-stats-how">
        <ul className="lg-rules">
          {RULES_NOTE.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </Disclosure>

      <Verdict templates={stats.templates} verdict={stats.activeVerdict} pair={stats.chances.pair} mainTouch={stats.mainTouch} touchHref={`${base}?by=touch`} />

      {(aiOn || explained.narrative) && (
        <ExplainPanel
          workspaceId={workspaceId}
          paragraphs={explained.narrative?.paragraphs ?? null}
          written={explained.narrative ? `${(await isDemoWorkspace(workspaceId)) ? "Sample text from" : "Written by AI on"} ${day(explained.narrative.createdAt)}, asked for by ${explained.narrative.createdByName}` : null}
          changed={explained.changed}
          dropped={explained.narrative?.dropped ?? 0}
          canAsk={aiOn}
          limitLine={aiOn && usage.used >= usage.limit ? creditsUsedUp(usage.used, usage.limit) : null}
        />
      )}

      <section className="lg-panel" aria-labelledby="stats-templates">
        <div className="lg-panel-head">
          <h2 id="stats-templates" className="lg-panel-title">
            Templates
            <span className="lg-panel-scope">All time</span>
          </h2>
          <Segmented
            label="Split each template"
            value={split}
            options={[
              { value: "none", label: "All", href: base },
              { value: "industry", label: "By industry", href: `${base}?by=industry` },
              { value: "touch", label: "By attempt", href: `${base}?by=touch` },
            ]}
          />
        </div>
        <div className="lg-panel-body">
          <TemplatesTable
            lines={stats.templates}
            noTemplate={stats.noTemplate}
            best={stats.activeVerdict.best}
            worst={stats.activeVerdict.worst}
            split={split}
            chances={stats.chances.vsOthers}
            rowMenu={
              role === "owner" && aiOn
                ? (line) =>
                    line.archived ? null : (
                      <span className="lg-rowmenu">
                        <TryVariantMenu workspaceId={workspaceId} templateId={line.key} templateName={line.name} running={experiment?.status === "RUNNING"} />
                      </span>
                    )
                : undefined
            }
          />
          {split === "touch" && <p className="lg-hint mt-2">Split by attempt: the 1st, 2nd, or 3rd-or-later outreach to that company.</p>}
        </div>
      </section>

      <TemplateLab timeZone={timeZone} view={experiment} isOwner={role === "owner"} canStart={aiOn} workspaceId={workspaceId} />

      {ai.sent + hand.sent > 0 && (
        <Disclosure summary="AI vs hand-written" className="lg-stats-more">
          <p>{authorship}</p>
          <p className="lg-hint">Emails only, since an AI draft is always an email.</p>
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

      {gapParts.length > 0 && (
        <Disclosure summary="Missing data" count={gaps.repliedUnmarked > 0 ? `${formatCount(gaps.repliedUnmarked)} to fix` : undefined} className="lg-stats-more">
          <p className="lg-hint">{sentenceCase(gapParts.join(", "))}.</p>
          <dl className="lg-tally lg-gaps">
            <div>
              <dt>Outreach with no template</dt>
              <dd>{formatCount(gaps.noTemplate)}</dd>
            </div>
            <div>
              <dt>Replied companies with no reply marked</dt>
              <dd data-tone={gaps.repliedUnmarked > 0 ? "bad" : undefined}>{formatCount(gaps.repliedUnmarked)}</dd>
            </div>
            <div>
              <dt>Sends too new to count yet</dt>
              <dd>{formatCount(gaps.maturing)}</dd>
            </div>
          </dl>
          <p className="lg-hint mt-2">
            A replied company with no reply marked counts as a miss for every template it got. Open it, press &ldquo;Mark which one got the reply&rdquo; and pick
            the right entry.
          </p>
        </Disclosure>
      )}
    </div>
  );
}
