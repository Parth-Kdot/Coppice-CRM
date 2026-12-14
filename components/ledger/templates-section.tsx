import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { archiveTemplate, createTemplate, unarchiveTemplate, updateTemplate } from "@/app/(app)/[workspaceId]/settings/template-actions";
import { Disclosure, LazyDisclosure } from "@/components/ledger/disclosure";
import { TryVariantMenu } from "@/components/ledger/lab/variant-menu";
import { ShowMore } from "@/components/ledger/show-more";
import { checkTemplateRules } from "@/lib/claim-rules";
import { templateProblem } from "@/lib/template-lab/check";
import { EXPERIMENT_LOCKED, type TemplateRow } from "@/lib/templates";
import { FindingList } from "./finding-list";
import { StampOnNew } from "./stamp-on-new";
import { TemplateCheck } from "./template-check";
import { TemplateInputs } from "./template-inputs";
import "./templates.css";
import "./settings.css";

// The Templates section of Settings: collapsed to one line ("Templates 4"), and inside it one row
// per template (name · used N times) that opens to the text. Owners get Edit (the form mounts only
// when opened, so sixty templates don't render sixty hidden forms) and Archive in the opened row,
// "Add a template" at the end, and the archived ones in their own "Archived" disclosure with
// Unarchive. Officers read the rows. There is no delete: a template that was used keeps its
// history in the stats, so archiving is how one is retired. The page loads the rows
// (listTemplates) alongside its other queries and passes them in. A template just added or brought
// back lands with a stamp, and archiving one stamps the "Archived" line (StampOnNew).

// Which box a refusal from the server is about, by its words (ActionForm errorFields). The text's
// come first: "Templates can only use {{firstName}}..." also contains "name".
const TEMPLATE_ERROR_FIELDS: Record<string, string[]> = {
  body: ["placeholder", "{{", "Write the template", "A template can be at most"],
  name: ["Name the template", "already called", "A name can be"],
};

// Rows shown before "Show all N templates".
const TEMPLATES_SHOWN = 10;

const usedLine = (uses: number) => (uses === 0 ? "Not used yet" : uses === 1 ? "Used once" : `Used ${uses} times`);

// `lab`: whether AI is on (the "Try a variant" menu is drawn only then) and which templates are arms of
// the running experiment (template id to arm label). An arm's text is fixed and it can't be archived
// until the experiment ends: the row says so before anything is clicked, in the server's own words.
export type TemplatesLab = { aiOn: boolean; running: boolean; arms: Record<string, string> };

// `factNumbers`: the numbers in the workspace's verified facts, for the Claim Checker's rules. Each
// active row lists what they find ("Used 3 times · 1 to check"), for officers too, since they copy
// the text into their own mail; the edit and add forms recheck as the owner types.
type Props = { isOwner: boolean; workspaceId: string; templates: TemplateRow[]; factNumbers: readonly string[]; lab?: TemplatesLab };

export function TemplatesSection({ isOwner, workspaceId, templates, factNumbers, lab }: Props) {
  const active = templates.filter((t) => t.archivedAt === null);
  const archived = templates.filter((t) => t.archivedAt !== null);
  // Officers have nothing to do here until an owner adds one.
  if (!isOwner && templates.length === 0) return null;
  const ids = <input type="hidden" name="workspaceId" value={workspaceId} />;

  const armOf = (id: string) => lab?.arms[id];

  // Only active rows are checked: an archived template has left the pickers and reaches no email.
  const checks = new Map(active.map((t) => [t.id, checkTemplateRules(t.body, factNumbers)]));
  const findingsOf = (t: TemplateRow) => checks.get(t.id) ?? [];

  const row = (t: TemplateRow) => (
    <li key={t.id} className="lg-tplrow" data-archived={t.archivedAt !== null || undefined} data-stamp-id={t.id}>
      <Disclosure
        variant="inline"
        className="lg-tplrow-disc"
        summary={<span className="lg-tplname">{t.name}</span>}
        count={findingsOf(t).length > 0 ? `${usedLine(t.uses)} · ${findingsOf(t).length} to check` : usedLine(t.uses)}
      >
        {/* The whole text, unclipped (settings.css), so nothing needs scrolling inside a box. */}
        <p className="lg-tpltext">{t.body}</p>
        {findingsOf(t).length > 0 && (
          <div className="lg-tplcheck">
            <p className="lg-tplcheck-title">Things to check</p>
            <FindingList findings={findingsOf(t)} />
          </div>
        )}
        {armOf(t.id) && t.archivedAt === null && (
          <p className="lg-hint lg-armnote" id={`tpl-${t.id}-lock`}>
            Arm {armOf(t.id)} of the running experiment. Its text is fixed and it can&apos;t be retired. You can still rename it. {EXPERIMENT_LOCKED}{" "}
            <Link href={`/${workspaceId}/stats#template-lab`} className="lg-link">
              Open the Template Lab
            </Link>
          </p>
        )}
        {/* Owners only, while AI is on. The result isn't stored, so it is gone after a reload. */}
        {isOwner && lab?.aiOn && t.archivedAt === null && (
          <TemplateCheck workspaceId={workspaceId} templateId={t.id} templateName={t.name} body={t.body} contactProblem={templateProblem(t.body)} />
        )}
        {isOwner && (
          <div className="lg-tplrow-acts">
            {t.archivedAt === null ? (
              <>
                <LazyDisclosure
                  variant="inline"
                  summary={
                    <>
                      Edit<span className="lg-sr"> {t.name}</span>
                    </>
                  }
                >
                  <ActionForm
                    action={updateTemplate}
                    submitLabel="Save template"
                    submitAriaLabel={`Save ${t.name}`}
                    successMessage={`${t.name} saved.`}
                    className={`lg-editform lg-tpledit-${t.id}`}
                    closeOnSuccess
                    errorFields={TEMPLATE_ERROR_FIELDS}
                    small
                  >
                    {ids}
                    <input type="hidden" name="templateId" value={t.id} />
                    <TemplateInputs
                      key={`${t.name}\n${t.body}`}
                      idPrefix={`tpl-${t.id}`}
                      name={t.name}
                      body={t.body}
                      bodyLocked={armOf(t.id) !== undefined}
                      factNumbers={factNumbers}
                    />
                    {t.uses > 0 && !armOf(t.id) && <p className="lg-hint">Outreach already logged keeps counting for this template. For a real rewrite, retire it and add a new one.</p>}
                  </ActionForm>
                </LazyDisclosure>
                {armOf(t.id) ? (
                  <button type="button" className="lg-btn lg-btn-sm lg-btn-quiet" disabled aria-describedby={`tpl-${t.id}-lock`}>
                    Retire<span className="lg-sr"> {t.name}</span>
                  </button>
                ) : (
                  <ActionForm
                    action={archiveTemplate}
                    submitLabel="Retire"
                    submitAriaLabel={`Retire ${t.name}`}
                    successMessage={`${t.name} retired.`}
                    confirmMessage={`Retire ${t.name}? Officers can no longer pick it. Its stats are kept and you can bring it back.`}
                    focusAfter="#templates > summary"
                    submitClassName="lg-btn-quiet"
                    className="lg-tplarchive"
                    small
                  >
                    {ids}
                    <input type="hidden" name="templateId" value={t.id} />
                  </ActionForm>
                )}
                {lab?.aiOn && <TryVariantMenu workspaceId={workspaceId} templateId={t.id} templateName={t.name} running={lab.running} />}
              </>
            ) : (
              <ActionForm
                action={unarchiveTemplate}
                submitLabel="Bring back"
                submitAriaLabel={`Bring back ${t.name}`}
                successMessage={`${t.name} can be picked again.`}
                focusAfter="#templates > summary"
                small
              >
                {ids}
                <input type="hidden" name="templateId" value={t.id} />
              </ActionForm>
            )}
          </div>
        )}
      </Disclosure>
    </li>
  );

  return (
    <Disclosure id="templates" summary="Templates" count={active.length === 0 ? "None yet" : active.length}>
      {active.length === 0 ? (
        <p className="lg-muted">No templates yet. Add one for the emails officers send again and again.</p>
      ) : (
        <StampOnNew ids={active.map((t) => t.id)}>
          <ShowMore initial={TEMPLATES_SHOWN} label="templates" as="ul" listClassName="lg-tplrows">
            {active.map(row)}
          </ShowMore>
        </StampOnNew>
      )}
      {active.length > 0 && (
        <p className="lg-set-note">
          <Link href={`/${workspaceId}/stats`} className="lg-link">
            See which templates get replies
          </Link>
        </p>
      )}
      {isOwner && (
        <LazyDisclosure variant="inline" summary="Add a template" className="lg-tpladd-disc">
          <ActionForm
            action={createTemplate}
            submitLabel="Add template"
            primary
            successMessage="Template added. Officers can pick it now."
            className="lg-editform"
            closeOnSuccess
            errorFields={TEMPLATE_ERROR_FIELDS}
          >
            {ids}
            {/* Keyed by the count, so the boxes empty once a template is added. */}
            <TemplateInputs key={templates.length} idPrefix="tpl-new" factNumbers={factNumbers} />
          </ActionForm>
        </LazyDisclosure>
      )}
      {/* Archiving one stamps the "Archived" line it folded into. */}
      <StampOnNew ids={archived.map((t) => t.id)} target=".lg-tplarch > summary">
        {archived.length > 0 && (
          <Disclosure variant="inline" summary="Retired" count={archived.length} className="lg-tplarch">
            <ShowMore initial={TEMPLATES_SHOWN} label="retired templates" as="ul" listClassName="lg-tplrows">
              {archived.map(row)}
            </ShowMore>
          </Disclosure>
        )}
      </StampOnNew>
    </Disclosure>
  );
}
