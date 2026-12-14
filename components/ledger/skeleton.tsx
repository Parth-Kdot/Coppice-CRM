// RowsSkeleton: the ruled-row placeholder every loading.tsx shows, so a slow navigation draws
// something at once. Bars of a few set widths (ledger.css .lg-skel*), a soft light sweeping
// across them that is off under reduced motion (skeleton.css), and one "Loading..." line for screen readers (role="status").
//
//   <RowsSkeleton />                     8 rows
//   <RowsSkeleton rows={6} title />      a title bar above the rows (a page with an h1)
//   <RowsSkeleton columns={5} />         the board: five columns side by side, one column on phones
//   <RowsSkeleton title sub />           a line under the title too (a page whose heading has a sub line)
//   <RowsSkeleton title panels={2} />    paper panels instead of ruled rows (a page made of boxed sections)
//   <RowsSkeleton title panels={2} narrow />  the same, as wide as the narrow pages (the fact sheet)
//   <RowsSkeleton back card />           one tall box with the title inside it (a company page)
//   <RowsSkeleton back title />          a "back to the list" bar above the title (company pages, add company)
//
// The title bar is the height of a real h1 and the sub line the height of a sub line, so a page does
// not jump when its content arrives. Server-renderable, no script.
//
// Below RowsSkeleton, each page has its own skeleton drawn from the same bars (skeleton.css): the
// queue, stats, Ask Coppice, the Time Capsule, the fact sheet, Settings, Find prospects, import,
// Add a company, a company page, and the shell itself while a workspace loads.

import type { ReactNode } from "react";
import { LogoMark } from "@/components/brand/logo";
// board.css too, so the board's skeleton (BoardSkeleton) is ready the first time someone opens the
// board: a stylesheet still on its way holds a loading state back, and the queue's shape would show.
import "./board.css";
import "./skeleton.css";

export function RowsSkeleton({
  rows = 8,
  title = false,
  columns = 1,
  sub = false,
  panels = 0,
  back = false,
  narrow = false,
  card = false,
}: {
  rows?: number;
  title?: boolean;
  columns?: number;
  sub?: boolean;
  panels?: number;
  back?: boolean;
  narrow?: boolean;
  card?: boolean;
}) {
  const count = Math.max(1, Math.floor(rows));
  const cols = Math.max(1, Math.floor(columns));
  const boxes = Math.max(0, Math.floor(panels));
  const column = (key: number) => (
    <div key={key} className="lg-skel-col">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="lg-skel-row" data-w={(i + key) % 4}>
          <span className="lg-skel-bar" />
        </div>
      ))}
    </div>
  );
  return (
    <div className="lg-skel" role="status" data-cols={cols > 1 ? cols : undefined}>
      <span className="lg-sr">Loading...</span>
      {back && <div className="lg-skel-back" aria-hidden="true" />}
      {card && (
        <div className="lg-skel-panel lg-skel-card" aria-hidden="true">
          <div className="lg-skel-cardpage">
            <div className="lg-skel-title" />
            <span className="lg-skel-bar" />
            <span className="lg-skel-bar" data-short />
            <span className="lg-skel-bar" />
          </div>
          {/* The right-hand page on a wide screen (the claim and the log form), below on a phone. */}
          <div className="lg-skel-cardpage" data-side>
            <span className="lg-skel-box" />
            <span className="lg-skel-bar" data-short />
            <span className="lg-skel-bar" />
          </div>
        </div>
      )}
      {title && <div className="lg-skel-title" data-sub={sub || undefined} aria-hidden="true" />}
      {title && sub && <div className="lg-skel-sub" aria-hidden="true" />}
      {card ? null : boxes > 0 ? (
        <div className="lg-skel-panels" data-narrow={narrow || undefined} aria-hidden="true">
          {Array.from({ length: boxes }, (_, k) => (
            <div key={k} className="lg-skel-panel">
              <span className="lg-skel-bar" />
              <span className="lg-skel-bar" data-short />
            </div>
          ))}
        </div>
      ) : (
        <div className="lg-skel-grid" aria-hidden="true">
          {Array.from({ length: cols }, (_, k) => column(k))}
        </div>
      )}
    </div>
  );
}

// BoardSkeleton: the board's own loading shape, drawn with the board's classes (board.css, which
// the board's loading.tsx imports) so the real columns land exactly on it: the title and toolbar,
// the phone's stage strip, then five ruled columns of slips (Committed over Declined in the last),
// one column at a time with the next peeking in on a phone.
const SLIPS = [7, 6, 5, 4];

export function BoardSkeleton() {
  const stage = (n: number, key: number) => (
    <div className="lg-bstage" key={key}>
      <div className="lg-st-h">
        <div className="lg-st">
          <span className="lg-skel-bar lg-skel-sthead" />
        </div>
      </div>
      <div className="lg-bbody">
        <ul className="lg-slips">
          {Array.from({ length: n }, (_, i) => (
            <li key={i} className="lg-slipcard lg-skel-slip" data-w={(i + key) % 3}>
              <span className="lg-skel-bar" />
              <span className="lg-skel-bar" data-short />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
  return (
    <div className="lg-board lg-skel-board" role="status">
      <span className="lg-sr">Loading the board...</span>
      <div className="lg-btop" aria-hidden="true">
        <div className="lg-skel-title lg-btop-title" />
        <span className="lg-skel-tool" data-kind="search" />
        <span className="lg-skel-tool" data-kind="filter" />
        <span className="lg-skel-tool" data-kind="more" />
        <span className="lg-skel-tool" data-kind="add" />
      </div>
      <div className="lg-bstrip" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="lg-skel-tool" data-kind="chip" />
        ))}
      </div>
      <div className="lg-bd" aria-hidden="true">
        {SLIPS.map((n, i) => (
          <div key={i} className="lg-bcol">
            {stage(n, i)}
          </div>
        ))}
        <div className="lg-bcol" data-split>
          {stage(3, 4)}
          {stage(3, 5)}
        </div>
      </div>
    </div>
  );
}

// ----- Page skeletons -----

type Width = 10 | 20 | 30 | 40 | 50 | 60 | 70 | 80 | 90 | 100;
type Size = "text" | "hint" | "h3" | "h2" | "num" | "control" | "circle";

// One bar. `w` is a share of the row; `px` a fixed width for things that have one (a button).
const WIDTH_CLASS: Record<Width, string> = {
  10: "w-[10%]",
  20: "w-[20%]",
  30: "w-[30%]",
  40: "w-[40%]",
  50: "w-[50%]",
  60: "w-[60%]",
  70: "w-[70%]",
  80: "w-[80%]",
  90: "w-[90%]",
  100: "w-full",
};
function Bar({ w, size = "text", className = "" }: { w?: Width; size?: Size; className?: string }) {
  return <span className={`lg-sk ${w ? WIDTH_CLASS[w] : ""} ${className}`} data-size={size === "text" ? undefined : size} />;
}
const Outline = ({ className = "" }: { className?: string }) => <span className={`lg-sk-outline ${className}`} />;
const Kebab = () => <Outline className="lg-sk-kebab" />;

// The frame of every page skeleton: one status line for screen readers, the shape hidden from them.
// An empty label leaves the status to an outer skeleton (the shell's).
function Skel({ label, className = "lg-sk-page", width, children }: { label: string; className?: string; width?: "form"; children: ReactNode }) {
  return (
    <div className={`lg-skel ${className}`} data-width={width} role={label ? "status" : undefined}>
      {label && <span className="lg-sr">{label}</span>}
      <div aria-hidden="true" className="contents">
        {children}
      </div>
    </div>
  );
}

// A page title, an optional sub line under it, and an optional control at the right.
function Title({ w = 30, sub, right, ruled = false }: { w?: Width; sub?: Width[]; right?: ReactNode; ruled?: boolean }) {
  return (
    <>
      <div className="lg-sk-titlerow" data-ruled={ruled || undefined}>
        <div className={`lg-skel-title ${WIDTH_CLASS[w]}`} />
        {right}
      </div>
      {sub && (
        <div className="lg-sk-lines">
          {sub.map((sw, i) => (
            <Bar key={i} w={sw} />
          ))}
        </div>
      )}
    </>
  );
}

const Back = () => <Bar className="lg-sk-backline w-[64px]" />;

function Card({ head, children }: { head?: ReactNode; children: ReactNode }) {
  return (
    <div className="lg-sk-card">
      {head && <div className="lg-sk-cardhead">{head}</div>}
      <div className="lg-sk-cardbody">{children}</div>
    </div>
  );
}

// The queue (the workspace's home): title and Add, the folded Monday brief, then Yours (due rows
// and the quieter not-due-yet rows) and Up for grabs, each a ruled list.
export function QueueSkeleton({ label = "Loading the queue..." }: { label?: string }) {
  const due = (n: number, from = 0) =>
    Array.from({ length: n }, (_, i) => (
      <div key={i} className="lg-sk-qrow">
        <Bar w={[80, 70, 60, 50][(i + from) % 4] as Width} />
        <Bar w={[70, 60, 80, 50][(i + from) % 4] as Width} />
        <Bar w={[60, 80, 50, 70][(i + from) % 4] as Width} />
        <Outline className="h-[32px]" />
      </div>
    ));
  return (
    <Skel label={label}>
      <Title w={20} ruled right={<Outline className="w-[90px] h-[38px]" />} />
      <div className="lg-sk-row mt-[14px]">
        <span className="lg-sk-chev" />
        <Bar size="h2" className="w-[150px]" />
        <Bar className="w-[90px]" />
      </div>
      <div className="lg-sk-section">
        <div className="lg-sk-sectionhead">
          <Bar size="h2" className="w-[80px]" />
        </div>
        <div className="lg-sk-list">
          {due(4)}
          <div className="lg-sk-sublabel">
            <Bar className="w-[150px]" size="hint" />
          </div>
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="lg-sk-qrow" data-quiet>
              <Bar w={([50, 40, 60] as Width[])[i]} />
              <Bar w={70} />
              <Bar w={80} />
            </div>
          ))}
        </div>
      </div>
      <div className="lg-sk-section">
        <div className="lg-sk-sectionhead">
          <Bar size="h2" className="w-[140px]" />
        </div>
        <div className="lg-sk-list">{due(3, 2)}</div>
      </div>
    </Skel>
  );
}

// Stats: the pipeline's six stage tiles, Best and worst, then the templates table.
export function StatsSkeleton() {
  return (
    <Skel label="Loading stats...">
      <Title w={20} sub={[40]} right={<Kebab />} />
      <Card head={<Bar size="h2" className="w-[110px]" />}>
        <Bar w={30} size="hint" />
        <div className="lg-sk-tiles">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="lg-sk-tile">
              <Bar size="num" className="w-[30px]" />
              <Bar w={([70, 60, 50, 90, 70, 60] as Width[])[i]} size="hint" />
            </div>
          ))}
        </div>
      </Card>
      <div className="lg-sk-row mt-[22px]">
        <span className="lg-sk-chev" />
        <Bar className="w-[110px]" />
      </div>
      <Card head={<><Bar size="h2" className="w-[150px]" /><Bar size="hint" className="w-[160px]" /></>}>
        <Bar w={80} size="h3" />
        <Bar w={40} />
      </Card>
      <Card head={<><Bar size="h2" className="w-[120px]" /><Outline className="w-[258px]" /></>}>
        <div className="lg-sk-table">
          <div className="lg-sk-trow" data-head>
            <Bar w={30} size="hint" />
            <Bar w={60} size="hint" />
            <Bar w={60} size="hint" />
            <Bar w={40} size="hint" />
          </div>
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="lg-sk-trow">
              <Bar w={([50, 30, 40, 60] as Width[])[i]} />
              <Bar w={30} />
              <Bar w={50} />
              <Bar w={60} />
            </div>
          ))}
        </div>
      </Card>
    </Skel>
  );
}

// Ask Coppice: the heading, the starter chips, and the question box at the foot of the screen.
export function AskSkeleton() {
  return (
    <Skel label="Loading Ask Coppice..." className="lg-sk-ask">
      <Title w={40} sub={[70, 20]} />
      <div className="lg-sk-ask-rule" />
      <Bar w={50} className="mt-[22px]" />
      <div className="lg-sk-chips">
        <Outline className="w-[142px]" />
        <Outline className="w-[172px]" />
        <Outline className="w-[104px]" />
        <Outline className="w-[182px]" />
      </div>
      <div className="lg-sk-askfoot">
        <Outline />
        <Bar size="control" className="w-[72px] !h-[46px]" />
      </div>
    </Skel>
  );
}

// Time Capsule: the year card with its seal, then the handoff with its six steps and member rows.
export function CapsuleSkeleton() {
  return (
    <Skel label="Loading the Time Capsule...">
      <Title w={40} sub={[50]} />
      <div className="lg-sk-card lg-sk-year">
        <div className="lg-sk-yearside">
          <span className="lg-sk-seal" />
        </div>
        <div className="lg-sk-yearbody">
          <Bar size="hint" className="w-[120px]" />
          <Bar size="h2" className="w-[280px]" />
          <Bar w={90} />
          <Bar w={40} />
          <div className="lg-sk-row gap-[24px] mt-[4px]">
            {[0, 1, 2].map((i) => (
              <div key={i} className="lg-sk-stack">
                <Bar size="num" className="w-[56px]" />
                <Bar size="hint" className="w-[60px]" />
              </div>
            ))}
          </div>
          <Outline className="w-[138px] h-[38px] mt-[4px]" />
        </div>
      </div>
      <Card head={<><Bar size="h2" className="w-[260px]" /><Outline className="w-[184px] h-[50px]" /></>}>
        <Bar w={20} size="hint" />
        <div className="lg-sk-steps">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i}>
              <Bar size="circle" />
              <Bar className="w-[80px]" />
            </span>
          ))}
        </div>
        <Bar size="h2" className="w-[170px] mt-[8px]" />
        <Bar w={50} />
        <div className="lg-sk-list border-t border-[var(--edge)]">
          {[0, 1, 2].map((i) => (
            <div key={i} className="lg-sk-row" data-between>
              <div className="lg-sk-row py-[12px] min-w-0 flex-1">
                <span className="lg-sk-check" />
                <div className="lg-sk-stack flex-1">
                  <Bar className="w-[120px]" />
                  <Bar size="hint" className="w-[260px]" />
                </div>
              </div>
              <Bar size="hint" className="w-[120px]" />
            </div>
          ))}
        </div>
      </Card>
    </Skel>
  );
}

// The fact sheet: the packet reader's box, then the verified facts, each with its mark and actions.
export function FactsSkeleton() {
  return (
    <Skel label="Loading the fact sheet...">
      <Title w={20} sub={[40]} />
      <Card head={<Bar size="h2" className="w-[380px]" />}>
        <Bar w={50} />
      </Card>
      <Card head={<><Bar size="h2" className="w-[110px]" /><Bar size="hint" className="w-[150px]" /></>}>
        <Bar size="hint" className="w-[100px]" />
        <div className="lg-sk-list border-t border-[var(--ink-2)]">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="lg-sk-fact">
              <Bar size="circle" />
              <div className="lg-sk-stack">
                <Bar w={([70, 80, 60, 70, 50] as Width[])[i]} className="!h-[16px]" />
                <Bar w={30} size="hint" />
              </div>
              <div className="lg-sk-row">
                <Bar className="w-[30px]" />
                <Bar className="w-[52px]" />
                <Outline className="w-[32px] h-[32px]" />
              </div>
            </div>
          ))}
        </div>
      </Card>
    </Skel>
  );
}

// Settings: the members with their menus, the invite form, then the folded sections.
export function SettingsSkeleton() {
  return (
    <Skel label="Loading settings...">
      <Title w={20} />
      <Bar size="h2" className="w-[120px] mt-[20px]" />
      <div className="lg-sk-list mt-[10px]">
        {[0, 1, 2].map((i) => (
          <div key={i} className="lg-sk-member">
            <div className="lg-sk-stack">
              <Bar className={(["w-[150px]", "w-[130px]", "w-[110px]"] as const)[i]} />
              <div className="lg-sk-row">
                <Outline className="w-[56px] h-[20px]" />
                <Bar size="hint" className="w-[260px]" />
              </div>
            </div>
            <Kebab />
          </div>
        ))}
      </div>
      <div className="lg-sk-invite">
        <div className="lg-sk-field">
          <Bar size="hint" className="w-[130px]" />
          <Outline />
        </div>
        <div className="lg-sk-field">
          <Bar size="hint" className="w-[40px]" />
          <Outline />
        </div>
        <Bar size="control" />
      </div>
      <div>
        {(
          [
            ["w-[110px]", "w-[30px]"],
            ["w-[150px]", "w-[120px]"],
            ["w-[40px]", "w-[90px]"],
            ["w-[150px]", "w-[30px]"],
            ["w-[130px]", "w-[120px]"],
          ] as const
        ).map(([head, meta], i) => (
          <div key={i} className="lg-sk-fold">
            <span className="lg-sk-chev" />
            <Bar size="h2" className={head} />
            <Bar size="hint" className={meta} />
          </div>
        ))}
      </div>
    </Skel>
  );
}

// Find prospects: the heading, the Scout box with its note beside it, then the suggestions.
export function ProspectsSkeleton() {
  return (
    <Skel label="Loading Find prospects...">
      <Title w={40} sub={[50, 10]} />
      <div className="lg-sk-split">
        <div className="lg-sk-stack gap-[14px] px-[30px]">
          <Bar size="h2" className="w-[216px]" />
          <Bar w={90} className="mt-[30px]" />
          <Bar w={40} />
        </div>
        <div className="lg-sk-stack">
          <Bar w={90} size="hint" />
          <Bar w={90} size="hint" />
          <Bar w={50} size="hint" />
        </div>
      </div>
      <div className="lg-sk-stack gap-[12px] mt-[40px]">
        <Bar size="h2" className="w-[150px]" />
        <Bar w={50} size="hint" />
        <Bar w={20} size="hint" />
        <Bar w={30} className="mt-[10px]" />
      </div>
    </Skel>
  );
}

// Import: the way back, the heading, the drop box, then the two folded helps.
export function ImportSkeleton() {
  return (
    <Skel label="Loading import...">
      <Back />
      <Title w={40} sub={[30]} />
      <div className="lg-sk-drop">
        <Bar className="w-[22px] !h-[22px]" />
        <div className="lg-sk-row">
          <Bar className="w-[120px]" />
          <Bar size="control" className="w-[154px] !h-[38px]" />
        </div>
        <Bar size="hint" className="w-[480px]" />
      </div>
      {([260, 240] as const).map((px) => (
        <div key={px} className="lg-sk-row mt-[26px]">
          <span className="lg-sk-chev" />
          <Bar className={px === 260 ? "w-[260px]" : "w-[240px]"} />
        </div>
      ))}
    </Skel>
  );
}

// Add a company: the way back, the heading, then the form box with its boxes in pairs.
export function NewCompanySkeleton() {
  const field = (key: number, label: string) => (
    <div key={key} className="lg-sk-field">
      <Bar size="hint" className={label} />
      <Outline />
    </div>
  );
  return (
    <Skel label="Loading the form..." width="form">
      <Back />
      <Title w={50} sub={[50]} />
      <div className="lg-sk-form">
        {field(0, "w-[100px]")}
        <div className="lg-sk-pair">
          {field(1, "w-[60px]")}
          {field(2, "w-[60px]")}
        </div>
        <div className="lg-sk-pair">
          {field(3, "w-[100px]")}
          {field(4, "w-[100px]")}
        </div>
        <div className="lg-sk-row">
          <span className="lg-sk-chev" />
          <Bar className="w-[80px]" />
        </div>
        <Bar size="control" className="w-[126px] !h-[38px]" />
      </div>
    </Skel>
  );
}

// A company page: the way back, then the sheet's two pages (the company, its stage track and
// contacts on the left; the claim and the AI tools on the right), and the outreach under both.
export function CompanySkeleton() {
  return (
    <Skel label="Loading the company..." className="lg-sk-page">
      <Back />
      <div className="lg-sk-sheet">
        <div className="lg-sk-sheetpages">
          <div className="lg-sk-sheetpage">
            <div className="lg-sk-row items-start" data-between>
              <div className="lg-sk-stack gap-[10px] flex-1">
                <div className="lg-skel-title w-[70%] !mb-0" />
                <div className="lg-skel-title w-[45%] !mb-0" />
              </div>
              <Kebab />
            </div>
            <Bar w={50} />
            <Bar w={40} />
            <Bar w={90} className="mt-[6px]" />
            <div className="lg-sk-track">
              <span />
              <i />
              <span />
              <i />
              <span />
              <i />
              <span />
              <i />
              <span />
            </div>
            <Outline className="w-[168px] h-[32px]" />
            <div className="border-t border-[var(--rule)] pt-[16px] grid gap-[14px]">
              <Bar size="h2" className="w-[110px]" />
              <div className="lg-sk-row" data-between>
                <div className="lg-sk-stack">
                  <Bar className="w-[90px]" />
                  <Bar size="hint" className="w-[50px]" />
                </div>
                <Bar className="w-[220px]" />
                <Kebab />
              </div>
            </div>
          </div>
          <div className="lg-sk-sheetpage" data-side>
            <div className="lg-sk-claim" />
            {/* The log form (or its greyed stand-in): a heading, two fields side by side, a note. */}
            <div className="grid gap-[10px] mt-[14px]">
              <Bar size="h2" className="w-[130px]" />
              <div className="grid grid-cols-2 gap-[8px]">
                <Outline />
                <Outline />
              </div>
              <Outline className="h-[64px]" />
            </div>
            <div className="lg-sk-row mt-[12px]">
              <span className="lg-sk-chev" />
              <Bar size="h2" className="w-[90px]" />
            </div>
          </div>
        </div>
        <div className="lg-sk-sheetfoot">
          <Bar size="h2" className="w-[120px]" />
          <Bar w={40} className="mt-[12px]" />
          <Bar w={30} size="hint" />
        </div>
      </div>
    </Skel>
  );
}

// The shell itself, while a workspace's frame loads ((app)/loading.tsx): the spine with its tabs, the
// header's title line and search, and the queue's shape inside, so arriving in a workspace (from
// the workspace list, a switch or a fresh tab) never shows a bare page. Uses the shell's own
// classes (shell.css), so it lines up with the real frame at every width.
export function ShellSkeleton() {
  return (
    <div className="lg-shell lg-shellskel" role="status">
      <span className="lg-sr">Loading the workspace...</span>
      <div className="lg-spine" aria-hidden="true">
        <div className="lg-spine-mark">
          <span className="block p-[4px]">
            <LogoMark size={44} />
          </span>
        </div>
        <div className="lg-tabs">
          {Array.from({ length: 8 }, (_, i) => (
            <span key={i} className="lg-sk-tab" />
          ))}
        </div>
        <span className="lg-sk lg-sk-avatar" />
      </div>
      <div className="lg-pagecol" aria-hidden="true">
        <div className="lg-head">
          <div className="lg-bar">
            <span className="lg-bar-mark">
              <LogoMark size={34} />
            </span>
            <Bar className="w-[160px]" size="h3" />
          </div>
          <div className="lg-head-line">
            <div className="lg-book items-center">
              <Bar size="h3" className="w-[190px]" />
              <Bar className="w-[130px]" />
            </div>
            <Outline className="w-[380px] h-[38px]" />
          </div>
        </div>
        <div className="lg-main">
          <QueueSkeleton label="" />
        </div>
      </div>
      <div className="lg-tabbar-skel" aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className="lg-sk" />
        ))}
      </div>
    </div>
  );
}
