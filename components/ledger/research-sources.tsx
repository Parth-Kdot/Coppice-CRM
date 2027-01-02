import { ActionForm } from "@/components/action-form";
import type { SourceView } from "@/lib/research/sources";
import { LANE_LABELS, PROSPECT_LANES, SOURCE_LABEL_MAX } from "@/lib/limits";
import type { ActionResult } from "@/lib/validation";
import { SOURCE_URL_MAX } from "@/lib/research/urls";
import { datesIn } from "@/lib/dates";
import { Disclosure } from "./disclosure";
import "./pages.css";
import "./settings.css";
import "./research.css";

type Action = (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;

// Settings: the pages research briefs may read. Owners add, label and archive them, and mark one for
// Prospect Scout with a lane ("Use for"); officers see the list and each page's lane. Kept in its
// own file so the settings page only gains one section. With the Scout switch off (lib/features.ts)
// the lanes are not shown or offered; a lane already saved stays saved.
const laneOptions = (
  <>
    <option value="">Research briefs only</option>
    {PROSPECT_LANES.map((lane) => (
      <option key={lane} value={lane}>
        Prospect Scout: {LANE_LABELS[lane]}
      </option>
    ))}
  </>
);
export function ResearchSourcesSection({
  timeZone,
  workspaceId,
  sources,
  isOwner,
  aiOn,
  scoutOn = false,
  actions,
}: {
  timeZone: string;
  workspaceId: string;
  sources: SourceView[];
  isOwner: boolean;
  aiOn: boolean;
  scoutOn?: boolean;
  actions: { add: Action; rename: Action; archive: Action; lane: Action };
}) {
  const { day } = datesIn(timeZone);
  const ids = <input type="hidden" name="workspaceId" value={workspaceId} />;
  return (
    <section id="research-sources" className="lg-sec" aria-labelledby="set-research">
      <div className="lg-sec-label">
        <h2 id="set-research" className="lg-sec-title">
          Research pages
        </h2>
        <p className="lg-sec-sub">
          {scoutOn ? <>The only pages a &ldquo;Who to contact&rdquo; brief or Prospect Scout may read.</> : <>The only pages a &ldquo;Who to contact&rdquo; brief may read.</>}
        </p>
      </div>
      <div className="lg-sec-body">
        <p className="max-w-[66ch]">
          Coppice fetches only these pages (and redirects that stay on their sites), never links on them, never LinkedIn or people-search
          sites, and never a company&apos;s own website unless it is listed here. It honors each site&apos;s robots.txt.
          {scoutOn && (
            <>
              {" "}A page marked for Prospect Scout, such as another club&apos;s sponsor page, is where Find prospects looks for new companies; briefs
              can still read it.
            </>
          )}
        </p>
        {!aiOn && <p className="lg-hint mt-2">Briefs are hidden while AI is off for this workspace.</p>}
        {sources.length === 0 ? (
          <p className="lg-muted mt-3">No pages yet.</p>
        ) : (
          <ul className="lg-sourcelist mt-3">
            {sources.map((source) => (
              <li key={source.id} className="lg-source">
                <p>
                  <strong>{source.label}</strong>
                </p>
                <p className="lg-hint">{source.url}</p>
                {scoutOn && (
                  <p className="lg-membermeta">Use for: {source.scoutLane ? `Prospect Scout, ${LANE_LABELS[source.scoutLane]}` : "Research briefs only"}</p>
                )}
                <p className="lg-membermeta">
                  Added by {source.addedBy.name} on {day(source.createdAt)}
                </p>
                {isOwner && (
                  <div className="lg-source-acts">
                    <ActionForm
                      action={actions.archive}
                      submitLabel="Archive"
                      danger
                      confirmMessage={`Archive ${source.label}? Briefs stop reading it; old briefs keep what they read.`}
                      successMessage={`${source.label} archived.`}
                      small
                    >
                      {ids}
                      <input type="hidden" name="sourceId" value={source.id} />
                    </ActionForm>
                    {scoutOn && (
                    <Disclosure summary="Use for" variant="inline" className="lg-factedit">
                      <ActionForm action={actions.lane} submitLabel="Save" successMessage="Saved." className="lg-editform lg-source-lane" small>
                        {ids}
                        <input type="hidden" name="sourceId" value={source.id} />
                        <div>
                          <label className="lg-label" htmlFor={`lane-${source.id}`}>
                            Use for
                          </label>
                          <select id={`lane-${source.id}`} name="lane" defaultValue={source.scoutLane ?? ""} className="lg-select">
                            {laneOptions}
                          </select>
                        </div>
                      </ActionForm>
                    </Disclosure>
                    )}
                    <Disclosure summary="Rename" variant="inline" className="lg-factedit">
                      <ActionForm action={actions.rename} submitLabel="Save label" successMessage="Label saved." className="lg-editform" small>
                        {ids}
                        <input type="hidden" name="sourceId" value={source.id} />
                        <label className="lg-label" htmlFor={`label-${source.id}`}>
                          Label
                        </label>
                        <input id={`label-${source.id}`} name="label" required maxLength={SOURCE_LABEL_MAX} defaultValue={source.label} className="lg-input" />
                      </ActionForm>
                    </Disclosure>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {isOwner && (
          <ActionForm action={actions.add} submitLabel="Add page" successMessage="Page added." className={scoutOn ? "lg-sourceform lg-sourceform-lane" : "lg-sourceform"} primary>
            {ids}
            <div>
              <label className="lg-label" htmlFor="source-url">
                Page address
              </label>
              <input
                id="source-url"
                name="url"
                required
                maxLength={SOURCE_URL_MAX}
                inputMode="url"
                autoComplete="off"
                placeholder="e.g. careers.acme.com/students"
                className="lg-input"
              />
            </div>
            <div>
              <label className="lg-label" htmlFor="source-label">
                Label (optional)
              </label>
              <input id="source-label" name="label" maxLength={SOURCE_LABEL_MAX} placeholder="e.g. Acme students" className="lg-input" />
            </div>
            {scoutOn && (
              <div>
                <label className="lg-label" htmlFor="source-lane">
                  Use for
                </label>
                <select id="source-lane" name="lane" defaultValue="" className="lg-select">
                  {laneOptions}
                </select>
              </div>
            )}
          </ActionForm>
        )}
      </div>
    </section>
  );
}
