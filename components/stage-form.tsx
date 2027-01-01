"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import type { MoveResult } from "@/app/(app)/[workspaceId]/companies/actions";
import { focusSoon } from "@/components/ledger/focus";
import { ChevronDownIcon } from "@/components/ledger/icons";
import { MoveMenu } from "@/components/ledger/move-menu";
import { useConfirm, useNotify } from "@/components/ledger/providers";
import { ReplyPrompt, singleReply, useQuickReply } from "@/components/ledger/reply-prompt";
import type { Stage } from "@/generated/prisma/enums";
import type { ReplyChoice } from "@/lib/companies";
import { closeQuestion, STAGE_LABELS, TERMINAL_STAGES } from "@/lib/stages";
import type { ActionResult } from "@/lib/validation";
import "@/components/ledger/company.css";
// The stage menu is the board's own (MoveMenu); its look lives with the board.
import "@/components/ledger/board.css";

type MoveAction = (prev: ActionResult<MoveResult> | null, form: FormData) => Promise<ActionResult<MoveResult>>;

// The stage control on the company page. The route map shows the stage; under it a split button:
// "Move to Replied" makes the suggested move, and its chevron opens the stage menu (MoveMenu, the
// board's own) with every stage. A move forward runs at once. A move backwards (In conversation to Replied) and a move into Committed or
// Declined ask first: the first undoes progress, the second closes the pitch and releases any claim.
// A move that opens a reply (lib/stages.ts opensReply) then asks which outreach got the reply
// (ReplyPrompt), in the Declined wording when the move was into Declined. A refusal (someone else
// took the company meanwhile) is a toast.
//
// <StageMover> wraps the page and holds the menu, the move and the reply question. The split button
// (<MoveToButton>) and the header's ⋯ items ("Move to…", "Reopen…") both reach them through
// useStageMove(); the ⋯ items open the menu anchored to the ⋯ button.

// The line of a pitch, for "next" and "backwards". Declined sits after everything: leaving it is a reopen.
const RANK: Record<Stage, number> = { NOT_CONTACTED: 0, CONTACTED: 1, REPLIED: 2, IN_CONVERSATION: 3, COMMITTED: 4, DECLINED: 5 };
const NEXT: Partial<Record<Stage, Stage>> = { NOT_CONTACTED: "CONTACTED", CONTACTED: "REPLIED", REPLIED: "IN_CONVERSATION", IN_CONVERSATION: "COMMITTED" };

const nextStage = (stage: Stage): Stage | null => NEXT[stage] ?? null;

// What to ask before a move, or null to move at once.
function moveQuestion(companyName: string, from: Stage, to: Stage): { message: string; confirmLabel: string } | null {
  if (TERMINAL_STAGES.includes(to)) {
    return closeQuestion(companyName, to);
  }
  if (RANK[to] < RANK[from]) {
    return TERMINAL_STAGES.includes(from)
      ? { message: `Reopen ${companyName} as ${STAGE_LABELS[to]}?`, confirmLabel: `Reopen as ${STAGE_LABELS[to]}` }
      : { message: `Move ${companyName} back from ${STAGE_LABELS[from]} to ${STAGE_LABELS[to]}?`, confirmLabel: `Move back to ${STAGE_LABELS[to]}` };
  }
  return null;
}

// open(trigger, options): the menu opens from `trigger` (focus goes back there on Escape), placed
// against `options.anchor` (default the trigger) with its left or right edges lined up.
type OpenOptions = { anchor?: HTMLElement; align?: "left" | "right" };
type Ctx = {
  open: (trigger: HTMLElement, options?: OpenOptions) => void;
  close: () => void;
  isOpen: boolean;
  // Moves to `to` right away (the confirm for a move back or into an outcome still asks).
  moveTo: (to: Stage, from: HTMLElement | null) => void;
  pending: boolean;
  stage: Stage;
  companyName: string;
};
const StageMoveContext = createContext<Ctx | null>(null);
export const useStageMove = () => useContext(StageMoveContext);

type Props = {
  workspaceId: string;
  companyId: string;
  companyName: string;
  stage: Stage;
  action: MoveAction;
  children: ReactNode;
};

export function StageMover({ workspaceId, companyId, companyName, stage, action, children }: Props) {
  const [menu, setMenu] = useState<{ trigger: HTMLElement; anchor: HTMLElement; align: "left" | "right" } | null>(null);
  const anchor = menu?.trigger ?? null;
  const [pending, startTransition] = useTransition();
  // The reply question's entries, and whether the move that opened it went into Declined.
  const [choices, setChoices] = useState<{ list: ReplyChoice[]; declined: boolean } | null>(null);
  const confirm = useConfirm();
  const notify = useNotify();
  const quickReply = useQuickReply();
  // Where focus goes once a move (and its reply question) is done.
  const after = useRef('[data-tour="stage-move"]');

  const open = useCallback((trigger: HTMLElement, options?: OpenOptions) => setMenu({ trigger, anchor: options?.anchor ?? trigger, align: options?.align ?? "right" }), []);
  const close = useCallback(
    (restore: boolean) => {
      const el = anchor;
      setMenu(null);
      if (restore) el?.focus();
    },
    [anchor],
  );
  const shut = useCallback(() => setMenu(null), []);

  const move = async (to: Stage, from: HTMLElement | null) => {
    const ask = moveQuestion(companyName, stage, to);
    if (ask && !(await confirm(ask))) {
      from?.focus();
      return;
    }
    startTransition(async () => {
      const form = new FormData();
      form.set("workspaceId", workspaceId);
      form.set("companyId", companyId);
      form.set("stage", to);
      const result = await action(null, form);
      if (!result.ok) {
        notify(result.error, "error");
        from?.focus();
        return;
      }
      const moved = `Moved to ${STAGE_LABELS[to]}.`;
      // Back to the control that opened the menu, if it stays: a closed company has no Move
      // button, so a move into Committed or Declined (or one made from the ⋯ menu) ends on the ⋯ button.
      after.current = !TERMINAL_STAGES.includes(to) && from?.closest("[data-stage-split]") ? '[data-tour="stage-move"]' : '[data-tour="company-more"]';
      const list = result.data?.replyChoices;
      const declined = to === "DECLINED";
      // One outreach entry: it got the reply, so it is marked without asking (with "Not the reply" in the note).
      const single = list ? singleReply(list, declined) : "none";
      if (list && single === null) {
        notify(moved);
        setChoices({ list, declined });
        return;
      }
      if (single !== "none" && single !== null) await quickReply({ workspaceId, companyId, choice: single, moved });
      else notify(moved);
      startTransition(() => focusSoon(after.current));
    });
  };

  const moveRef = useRef(move);
  useEffect(() => {
    moveRef.current = move;
  });
  const moveTo = useCallback((to: Stage, from: HTMLElement | null) => void moveRef.current(to, from), []);
  const isOpen = menu !== null;
  const ctx = useMemo(() => ({ open, close: shut, isOpen, moveTo, pending, stage, companyName }), [open, shut, isOpen, moveTo, pending, stage, companyName]);

  return (
    <StageMoveContext value={ctx}>
      {children}
      {menu && (
        <MoveMenu
          anchor={menu.anchor}
          align={menu.align}
          companyName={companyName}
          current={stage}
          onClose={close}
          onPick={(to) => {
            const from = menu.trigger;
            setMenu(null);
            void move(to, from);
          }}
        />
      )}
      {choices && (
        <ReplyPrompt
          workspaceId={workspaceId}
          companyId={companyId}
          companyName={companyName}
          choices={choices.list}
          declined={choices.declined}
          onDone={() => {
            setChoices(null);
            focusSoon(after.current);
          }}
        />
      )}
    </StageMoveContext>
  );
}

// On a closed company's page, where the log form would be: opens the stage menu to pick where it goes back to.
export function ReopenButton() {
  const ctx = useStageMove();
  if (!ctx) return null;
  return (
    <button
      type="button"
      className="lg-btn lg-btn-sm"
      aria-haspopup="menu"
      aria-expanded={ctx.isOpen}
      aria-label={`Reopen ${ctx.companyName}`}
      aria-disabled={ctx.pending || undefined}
      onClick={(event) => {
        if (ctx.pending) return;
        if (ctx.isOpen) ctx.close();
        else ctx.open(event.currentTarget, { align: "left" });
      }}
    >
      {ctx.pending ? "Moving..." : "Reopen"}
      <ChevronDownIcon size={15} />
    </button>
  );
}

// The split button beside the route map: "Move to Replied" makes that move (the next stage) at once,
// with the same questions as the menu, and the chevron beside it opens the menu with every stage,
// lined up with the group's left edge so it opens over the page. Only drawn where a move can work
// (the page leaves it out for an officer on someone else's claim, a closed company and an archived
// one). With no next stage, one button opens the menu.
export function MoveToButton() {
  const ctx = useStageMove();
  const group = useRef<HTMLSpanElement>(null);
  if (!ctx) return null;
  const next = nextStage(ctx.stage);
  const openMenu = (trigger: HTMLElement) => {
    if (ctx.pending) return;
    if (ctx.isOpen) ctx.close();
    else ctx.open(trigger, { anchor: group.current ?? trigger, align: "left" });
  };
  if (!next) {
    return (
      <span ref={group} className="lg-movesplit" data-stage-split="">
        <button
          type="button"
          className="lg-btn lg-btn-sm lg-moveto"
          aria-haspopup="menu"
          aria-expanded={ctx.isOpen}
          aria-label={`Move ${ctx.companyName} to another stage`}
          aria-disabled={ctx.pending || undefined}
          data-tour="stage-move"
          onClick={(event) => openMenu(event.currentTarget)}
        >
          <span>{ctx.pending ? "Moving..." : "Move to"}</span>
          <ChevronDownIcon size={15} />
        </button>
      </span>
    );
  }
  const text = `Move to ${STAGE_LABELS[next]}`;
  return (
    <span ref={group} className="lg-movesplit" role="group" aria-label={`Stage of ${ctx.companyName}`} data-stage-split="">
      <button
        type="button"
        className="lg-btn lg-btn-sm lg-moveto lg-movesplit-main"
        aria-disabled={ctx.pending || undefined}
        data-tour="stage-move"
        onClick={(event) => {
          if (ctx.pending) return;
          ctx.close();
          ctx.moveTo(next, event.currentTarget);
        }}
      >
        <span>{ctx.pending ? "Moving..." : text}</span>
      </button>
      <button
        type="button"
        className="lg-btn lg-btn-sm lg-movesplit-more"
        aria-haspopup="menu"
        aria-expanded={ctx.isOpen}
        aria-label={`Other stages for ${ctx.companyName}`}
        title="Other stages"
        aria-disabled={ctx.pending || undefined}
        data-stage-menu=""
        onClick={(event) => openMenu(event.currentTarget)}
      >
        <ChevronDownIcon size={16} />
      </button>
    </span>
  );
}
