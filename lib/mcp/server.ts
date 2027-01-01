import { McpServer, requireScopes } from "@modelcontextprotocol/server";
import { z } from "zod";
import { READ_SCOPE, WRITE_SCOPE } from "@/lib/mcp/config";
import { features } from "@/lib/features";
import * as tools from "@/lib/mcp/tools";
import type { McpPrincipal } from "@/lib/mcp/tools";
import {
  mcpAcceptBriefItemSchema,
  mcpDecideProspectSchema,
  mcpListProspectsSchema,
  mcpApplyHandoffCalendarSchema,
  mcpApproveRemainingCardsSchema,
  mcpBuildHandoffCardsSchema,
  mcpChangeStageSchema,
  mcpCompanySchema,
  mcpCreateCompanySchema,
  mcpEndExperimentSchema,
  mcpFillBlankDatesSchema,
  mcpGetHandoffSchema,
  mcpGetStatsSchema,
  mcpListCompaniesSchema,
  mcpListDuplicatePairsSchema,
  mcpListFactsSchema,
  mcpListMembersSchema,
  mcpListMyClaimsSchema,
  mcpListTemplatesSchema,
  mcpListResearchSourcesSchema,
  mcpLogOutreachSchema,
  mcpMarkReplySchema,
  mcpUnmarkReplySchema,
  mcpPrepareEmailSchema,
  mcpPreviewImportSchema,
  mcpQueueSchema,
  mcpReleaseClaimSchema,
  mcpReleaseDepartingClaimsSchema,
  mcpReopenForNextYearSchema,
  mcpResolveDuplicateSchema,
  mcpReviewHandoffCardSchema,
  mcpRunImportSchema,
  mcpSaveContactSchema,
  mcpSaveFactSchema,
  mcpSaveRecontactDatesSchema,
  mcpSaveResearchSourceSchema,
  mcpSaveTemplateSchema,
  mcpRestorePreviousVersionSchema,
  mcpSetCompanyArchivedSchema,
  mcpSetDepartingSchema,
  mcpSetFactVerifiedSchema,
  mcpSetFollowUpSchema,
  mcpSetHandoffPublishedSchema,
  mcpSetResearchSourceArchivedSchema,
  mcpSetTemplateArchivedSchema,
  mcpStartExperimentSchema,
  mcpStartHandoffSchema,
  mcpUpdateCompanySchema,
  mcpWorkspaceSchema,
  mcpSearchToolsSchema,
  mcpCallToolSchema,
} from "@/lib/validation";

// The MCP server one request talks to. A fresh one is built for every request (the transport is
// stateless), bound to the person the access token belongs to, so no tool can act as anyone else.

const INSTRUCTIONS = [
  "Coppice is a shared sponsor outreach workspace for a student club.",
  "Start with list_workspaces; every other tool takes a workspaceId from it.",
  "Claim a company before logging outreach on it; a live claim by someone else blocks you.",
  "Only change things the person asked for. Ask before moving a company to COMMITTED or DECLINED.",
  "Ask the person before anything marked destructive or that needs confirm: true, and send confirm: true only after they agree.",
  "No tool deletes a contact, a fact or an uploaded packet: when one should go, tell the person, and they delete it in the Coppice app.",
  "Coppice sends no email itself: logging outreach records what the person did.",
  "Follow-up dates are days in the club's time zone: read nextFollowUpOn (YYYY-MM-DD), not the UTC timestamp.",
  "When a refusal has a nextStep, that is Coppice's own advice for what to do next.",
  "Member invites, roles, the claim window and the AI and agent switches are owner settings in the Coppice app; agents can read them but not change them, and no tool calls an AI model.",
  "To save context, search_tools finds the tools for a task and call_tool runs one by name, with the same rules.",
  tools.UNTRUSTED_NOTICE,
].join(" ");

const READ = { readOnlyHint: true, openWorldHint: false } as const;
const ACTION = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
// Asking for an action without the write scope gets an OAuth step-up challenge (403
// insufficient_scope), so the assistant can ask the person for more access.
const needsWrite = requireScopes(READ_SCOPE, WRITE_SCOPE);

// What the register functions below need from a server: only registerTool. buildMcpServer passes
// a real McpServer; lib/agent/catalog.ts passes a recorder that keeps each tool's name, description,
// input schema and hints for the public agent mode page, without running anything.
export type ToolRegistry = Pick<McpServer, "registerTool">;

// The tool groups: W, C, P, K, R (its tools are in lib/mcp/tools/knowledge.ts), S, H, I.
export const TOOL_GROUPS = [
  { key: "workspace", title: "Workspace", register: registerWorkspaceTools },
  { key: "companies", title: "Companies, claims and outreach", register: registerCompanyTools },
  { key: "contacts", title: "Contacts", register: registerContactTools },
  { key: "knowledge", title: "Facts and templates", register: registerKnowledgeTools },
  { key: "research", title: "Research and prospects", register: registerResearchTools },
  { key: "stats", title: "Stats and experiments", register: registerStatsTools },
  { key: "handoff", title: "Year-end handoff", register: registerHandoffTools },
  { key: "import", title: "CSV import", register: registerImportTools },
] as const;

// Every group the server registers: the eight above, then Code Mode, which works over them.
export const ALL_TOOL_GROUPS = [
  ...TOOL_GROUPS,
  { key: "code-mode", title: "Code Mode: search and call", register: registerCodeModeTools },
] as const;

export const MCP_INSTRUCTIONS = INSTRUCTIONS;

export function buildMcpServer(principal: McpPrincipal): McpServer {
  // The tool list never changes while the server runs, so no change notices are offered. Saying so here
  // (the SDK's default is true) is also what ends a subscriptions/listen request at once: with nothing
  // to listen for, the SDK acknowledges and closes it instead of holding the function open.
  const server = new McpServer(
    { name: "coppice", title: "Coppice", version: "1.0.0" },
    { instructions: INSTRUCTIONS, capabilities: { tools: { listChanged: false } } },
  );
  for (const group of ALL_TOOL_GROUPS) group.register(server, principal);
  return server;
}

// ----- Code Mode -----
//
// An assistant with a small context can skip loading every tool: search_tools finds the ones it
// needs (with their input schemas) and call_tool runs one by name. call_tool hands the call to the
// same handler the named tool uses, so every check stays where it is: the rate limit, membership,
// the workspace's assistant switch, the read-only refusal for a token without coppice:write, the
// claim rules and confirm: true. Nothing here runs code the assistant wrote.

type RecordedTool = {
  name: string;
  title: string;
  description: string;
  group: string;
  readOnly: boolean;
  destructive: boolean;
  inputSchema?: z.ZodType;
  handler: (...args: unknown[]) => unknown;
};

type RecordedConfig = {
  title?: string;
  description?: string;
  inputSchema?: z.ZodType;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
};

const CODE_MODE_TOOLS = new Set(["search_tools", "call_tool"]);

// Runs the register functions against a recorder bound to this person, so each handler
// captured here acts as them and nobody else.
function recordTools(principal: McpPrincipal): Map<string, RecordedTool> {
  const found = new Map<string, RecordedTool>();
  for (const group of TOOL_GROUPS) {
    const recorder = {
      registerTool(name: string, config: RecordedConfig, handler: (...args: unknown[]) => unknown) {
        const hints = config.annotations ?? {};
        found.set(name, {
          name,
          title: config.title ?? name,
          description: config.description ?? "",
          group: group.title,
          readOnly: Boolean(hints.readOnlyHint),
          destructive: Boolean(hints.destructiveHint),
          inputSchema: config.inputSchema,
          handler,
        });
        return undefined;
      },
    } as unknown as ToolRegistry;
    group.register(recorder, principal);
  }
  return found;
}

function jsonSchemaOf(schema: z.ZodType | undefined): unknown {
  if (!schema) return { type: "object", properties: {} };
  try {
    return z.toJSONSchema(schema, { io: "input", unrepresentable: "any" });
  } catch {
    return { type: "object" };
  }
}

// A plain word match over name, title and description. The name counts most.
function scoreTool(tool: RecordedTool, words: string[]): number {
  const name = tool.name.replace(/_/g, " ");
  const title = tool.title.toLowerCase();
  const description = tool.description.toLowerCase();
  let score = 0;
  for (const word of words) {
    if (name.includes(word)) score += 3;
    if (title.includes(word)) score += 2;
    if (description.includes(word)) score += 1;
  }
  return score;
}

const codeModeResult = (payload: Record<string, unknown>) => ({
  content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
});
const codeModeError = (message: string) => ({ content: [{ type: "text" as const, text: message }], isError: true });

function registerCodeModeTools(server: ToolRegistry, principal: McpPrincipal) {
  server.registerTool(
    "search_tools",
    {
      title: "Search Coppice tools",
      description:
        "Code Mode. Find the Coppice tools for a task without loading all of them. With no query, lists every tool by name and title. With a query, returns the best matches with their input schemas, ready for call_tool.",
      inputSchema: mcpSearchToolsSchema,
      annotations: READ,
    },
    (args) =>
      tools.guarded(async () => {
        const all = [...recordTools(principal).values()];
        const query = args.query?.toLowerCase() ?? "";
        const words = query.split(/[^a-z0-9]+/).filter((w) => w.length > 1);
        if (words.length === 0) {
          return codeModeResult({
            count: all.length,
            tools: all.map((t) => ({ name: t.name, title: t.title, group: t.group, access: t.readOnly ? "read" : "write" })),
            next: "Call search_tools with a query to get input schemas, then call_tool with the name and arguments.",
          });
        }
        const limit = args.limit ?? 8;
        const matches = all
          .map((tool) => ({ tool, score: scoreTool(tool, words) }))
          .filter((m) => m.score > 0)
          .sort((a, b) => b.score - a.score || a.tool.name.localeCompare(b.tool.name))
          .slice(0, limit)
          .map(({ tool }) => ({
            name: tool.name,
            title: tool.title,
            description: tool.description,
            access: tool.readOnly ? "read" : "write",
            destructive: tool.destructive,
            inputSchema: jsonSchemaOf(tool.inputSchema),
          }));
        return codeModeResult({ count: matches.length, tools: matches });
      }),
  );
  server.registerTool(
    "call_tool",
    {
      title: "Call a Coppice tool by name",
      description:
        "Code Mode. Run any Coppice tool found with search_tools, with the same rules as calling it directly: the same checks, rate limits, claims and confirm: true. Ask the person first wherever the named tool says to.",
      inputSchema: mcpCallToolSchema,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    (args, ctx) =>
      tools.guarded(async () => {
        if (CODE_MODE_TOOLS.has(args.name)) return codeModeError("call_tool runs Coppice tools, not search_tools or call_tool.");
        const tool = recordTools(principal).get(args.name);
        if (!tool) return codeModeError(`No tool named ${args.name}. Use search_tools to find one.`);
        // The named tool's own gate refuses this too; checked here as well so no write tool can
        // ever run through call_tool on a token without coppice:write.
        if (!tool.readOnly && !principal.scopes.has(WRITE_SCOPE)) return codeModeError(tools.READ_ONLY);
        if (!tool.inputSchema) return (await tool.handler(ctx)) as tools.ToolResult;
        const parsed = tool.inputSchema.safeParse(args.arguments ?? {});
        if (!parsed.success) return codeModeError(`Arguments for ${tool.name} don't fit its schema:\n${z.prettifyError(parsed.error)}`);
        return (await tool.handler(parsed.data, ctx)) as tools.ToolResult;
      }),
  );
}

// Every tool body runs inside tools.guarded, so an unexpected error never reaches the assistant
// word for word.

// Group W, the workspace (read only).
function registerWorkspaceTools(server: ToolRegistry, principal: McpPrincipal) {
  server.registerTool(
    "list_workspaces",
    { title: "List workspaces", description: "Workspaces you belong to that allow agents, with your role in each.", annotations: READ },
    () => tools.guarded(() => tools.listWorkspaces(principal)),
  );
  server.registerTool(
    "get_workspace",
    {
      title: "Get a workspace",
      description: "Your role, the claim window, whether AI is on and its use, companies per stage, archived count, industries and active templates.",
      inputSchema: mcpWorkspaceSchema,
      annotations: READ,
    },
    (args) => tools.guarded(() => tools.getWorkspace(principal, args)),
  );
  server.registerTool(
    "list_members",
    {
      title: "List members",
      description: "Members with their role and join date, as in Settings. Owners also get emails, who is leaving, claims held and pending invitations.",
      inputSchema: mcpListMembersSchema,
      annotations: READ,
    },
    (args) => tools.guarded(() => tools.listMembers(principal, args)),
  );
}

// Group C, companies and claims.
function registerCompanyTools(server: ToolRegistry, principal: McpPrincipal) {
  server.registerTool(
    "list_companies",
    {
      title: "List or search companies",
      description:
        "Companies in a workspace, by name, with stage, follow-up date and who holds each. Active ones by default; filter by status, stage, claim, follow-up, industry or notes. Up to 50 a page; use cursor for more.",
      inputSchema: mcpListCompaniesSchema,
      annotations: READ,
    },
    (args) => tools.guarded(() => tools.listCompanies(principal, args)),
  );
  server.registerTool(
    "get_company",
    {
      title: "Get a company",
      description: `One company with its notes, contacts, outreach history, stage history, follow-up date history, look-alikes, the values replaced in the last hour (previousVersions) and, while AI is on, ${features().SHOW_RESEARCH_BRIEF ? "its latest stored research brief and " : ""}your recent drafts.`,
      inputSchema: mcpCompanySchema,
      annotations: READ,
    },
    (args) => tools.guarded(() => tools.getCompany(principal, args)),
  );
  server.registerTool(
    "get_follow_up_queue",
    {
      title: "Follow-up queue",
      description: "Open companies whose follow-up date has arrived (today included), most overdue first, optionally with never-contacted leads, plus needsAnOwner: companies nobody holds that replied, are in conversation, or were contacted by someone who has left. Use cursor for more.",
      inputSchema: mcpQueueSchema,
      annotations: READ,
    },
    (args) => tools.guarded(() => tools.getFollowUpQueue(principal, args)),
  );
  server.registerTool(
    "list_my_claims",
    { title: "My claims", description: "Companies you hold right now, and until when. Use cursor for more.", inputSchema: mcpListMyClaimsSchema, annotations: READ },
    (args) => tools.guarded(() => tools.listMyClaims(principal, args)),
  );
  server.registerTool(
    "list_duplicate_pairs",
    {
      title: "Possible duplicates",
      description: "Pairs of active companies with the same name or website that nobody has marked as different, with the one to keep by default. Use cursor for more.",
      inputSchema: mcpListDuplicatePairsSchema,
      annotations: READ,
    },
    (args) => tools.guarded(() => tools.listDuplicatePairs(principal, args)),
  );
  server.registerTool(
    "create_company",
    {
      title: "Add a company",
      description:
        "Add a company. If look-alikes exist nothing is saved and they are listed: show them to the person, and send separateFrom only after the person says they are different companies.",
      inputSchema: mcpCreateCompanySchema,
      annotations: ACTION,
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.createCompanyTool(principal, args)),
  );
  server.registerTool(
    "update_company",
    {
      title: "Edit a company",
      description:
        "Change a company's name, industry, website or notes. Change only what the person asked: notes are replaced in full, and the value replaced can be put back for one hour with restore_previous_version. Send original from get_company; if someone changed it since, nothing is saved.",
      inputSchema: mcpUpdateCompanySchema,
      annotations: ACTION,
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.updateCompanyTool(principal, args)),
  );
  server.registerTool(
    "restore_previous_version",
    {
      title: "Restore a previous version",
      description:
        "Put back the previous value of one company or contact field, from previousVersions in get_company. The value it replaces becomes the new previous version, so a restore can be undone. Each lasts one hour. Send field, contactId and current as get_company returned them; if the field changed since, nothing is restored.",
      inputSchema: mcpRestorePreviousVersionSchema,
      annotations: ACTION,
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.restorePreviousVersionTool(principal, args)),
  );
  server.registerTool(
    "set_company_archived",
    {
      title: "Archive or unarchive a company",
      description: "Archive a company (hidden from the board and queue, history kept, any claim cleared) or bring it back. Someone else's live claim blocks it unless you are an owner.",
      inputSchema: mcpSetCompanyArchivedSchema,
      annotations: { ...ACTION, idempotentHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.setCompanyArchivedTool(principal, args)),
  );
  server.registerTool(
    "resolve_duplicate",
    {
      title: "Resolve a duplicate",
      description:
        "For a pair from list_duplicate_pairs: same keeps one company (keepId) and archives the other, nothing is merged. separate remembers they are different and cannot be undone.",
      inputSchema: mcpResolveDuplicateSchema,
      annotations: ACTION,
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.resolveDuplicateTool(principal, args)),
  );
  server.registerTool(
    "claim_company",
    {
      title: "Claim a company",
      description: "Claim a company for the workspace's claim window, as you. Fails if someone else holds it.",
      inputSchema: mcpCompanySchema,
      annotations: { ...ACTION, idempotentHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.claimCompanyTool(principal, args)),
  );
  server.registerTool(
    "release_claim",
    {
      title: "Release a claim",
      description: "Give up your own claim on a company. With force, an owner releases someone else's claim: that needs confirm: true after the person agrees, and the holder is not told.",
      inputSchema: mcpReleaseClaimSchema,
      annotations: { ...ACTION, destructiveHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.releaseClaimTool(principal, args)),
  );
  server.registerTool(
    "log_outreach",
    {
      title: "Log outreach",
      description:
        "Record that you contacted a company you hold, and set the next follow-up date. Coppice sends nothing itself. Send a new random UUID as clientKey so a retry logs once.",
      inputSchema: mcpLogOutreachSchema,
      annotations: ACTION,
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.logOutreachTool(principal, args)),
  );
  server.registerTool(
    "mark_reply",
    {
      title: "Mark which outreach got the reply",
      description: "Mark one outreach entry of a company in Replied, In conversation, Committed or Declined as the one that got the answer, so template stats count it. A no the company wrote counts as a reply. A mark put on the wrong entry can be taken off with unmark_reply.",
      inputSchema: mcpMarkReplySchema,
      annotations: { ...ACTION, idempotentHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.markReplyTool(principal, args)),
  );
  server.registerTool(
    "unmark_reply",
    {
      title: "Take a reply mark off an outreach entry",
      description: "Take the reply mark off one outreach entry of a company, in any stage, when it was marked by mistake, so template stats stop counting it as a reply. Ask the person first which entry is wrong. Someone else's live claim blocks it unless the person is an Owner.",
      inputSchema: mcpUnmarkReplySchema,
      annotations: { ...ACTION, idempotentHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.unmarkReplyTool(principal, args)),
  );
  server.registerTool(
    "set_follow_up",
    {
      title: "Set the follow-up date",
      description: "Set a company's next follow-up date, from today to a year out, without logging outreach or touching the claim. Someone else's live claim blocks it.",
      inputSchema: mcpSetFollowUpSchema,
      annotations: { ...ACTION, idempotentHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.setFollowUpTool(principal, args)),
  );
  server.registerTool(
    "change_stage",
    {
      title: "Change stage",
      description:
        "Move a company to another stage. Moving to COMMITTED or DECLINED, or moving a company out of them (reopening a closed pitch), needs confirm: true after the person agrees.",
      inputSchema: mcpChangeStageSchema,
      // Marked destructive so the assistant's app asks the person first: Committed and Declined end
      // the pitch and release the claim, and confirm: true is filled in by the assistant itself.
      annotations: { ...ACTION, destructiveHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.changeStageTool(principal, args)),
  );
}

// Group P, contacts.
function registerContactTools(server: ToolRegistry, principal: McpPrincipal) {
  server.registerTool(
    "save_contact",
    {
      title: "Add or change a contact",
      description:
        "Add a contact to a company, or change one when you send contactId. Change only what the person asked: a replaced name, email or title can be put back for one hour with restore_previous_version. Archived companies are refused.",
      inputSchema: mcpSaveContactSchema,
      annotations: ACTION,
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.saveContactTool(principal, args)),
  );
}

// Group K, knowledge. Nothing here asks a model for anything.
function registerKnowledgeTools(server: ToolRegistry, principal: McpPrincipal) {
  server.registerTool(
    "list_facts",
    {
      title: "List facts",
      description: "The fact sheet. Officers get the verified facts. Owners get every fact with its status, quote, page and stale flag, and the uploaded files. Use cursor for more.",
      inputSchema: mcpListFactsSchema,
      annotations: READ,
    },
    (args) => tools.guarded(() => tools.listFactsTool(principal, args)),
  );
  server.registerTool(
    "list_templates",
    {
      title: "List templates",
      description: "Active email templates with their text and, while an experiment runs, the arm each one is in. Owners also get archived templates and use counts. Use cursor for more.",
      inputSchema: mcpListTemplatesSchema,
      annotations: READ,
    },
    (args) => tools.guarded(() => tools.listTemplatesTool(principal, args)),
  );
  server.registerTool(
    "prepare_email",
    {
      title: "Prepare an email",
      description:
        "Fill a template, or check your own text, with the contact's first name, your name and the workspace name, then check numbers, links and past-sponsor claims against the verified facts and the company's history. Coppice sends nothing: the person sends it, then you log it with log_outreach.",
      inputSchema: mcpPrepareEmailSchema,
      annotations: READ,
    },
    (args) => tools.guarded(() => tools.prepareEmailTool(principal, args)),
  );
  server.registerTool(
    "save_fact",
    {
      title: "Add or change a fact",
      description:
        "Owners only. Add a fact, or change one when you send factId. It is saved as waiting for an owner to verify it, and a changed fact loses its verified mark.",
      inputSchema: mcpSaveFactSchema,
      annotations: ACTION,
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.saveFactTool(principal, args)),
  );
  server.registerTool(
    "set_fact_verified",
    {
      title: "Verify a fact",
      description:
        "Owners only. Verify a fact, which lets drafts and claim checks use it and so can reach sponsors, or take the mark off. Verifying needs confirm: true after the person agrees.",
      inputSchema: mcpSetFactVerifiedSchema,
      annotations: { ...ACTION, idempotentHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.setFactVerifiedTool(principal, args)),
  );
  server.registerTool(
    "save_template",
    {
      title: "Add or change a template",
      description:
        "Owners only. Add an email template, or change one when you send templateId. The old text is not kept. Only the placeholders {{firstName}}, {{senderName}} and {{orgName}} are allowed. The reply lists any number, link or past sponsorship line the verified facts don't back. It saves either way.",
      inputSchema: mcpSaveTemplateSchema,
      annotations: ACTION,
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.saveTemplateTool(principal, args)),
  );
  server.registerTool(
    "set_template_archived",
    {
      title: "Archive or unarchive a template",
      description: "Owners only. Take a template out of the pickers, keeping its history in the stats, or bring it back. A template in a running experiment cannot be archived.",
      inputSchema: mcpSetTemplateArchivedSchema,
      annotations: { ...ACTION, idempotentHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.setTemplateArchivedTool(principal, args)),
  );
}

// Group R, research: approved pages, the briefs made from them and Prospect Scout's suggestions. Each
// is registered only while its feature is shown (lib/features.ts), so an agent never offers the person
// something the app doesn't have.
function registerResearchTools(server: ToolRegistry, principal: McpPrincipal) {
  const shown = features();
  if (shown.SHOW_RESEARCH_BRIEF || shown.SHOW_PROSPECT_SCOUT) {
    server.registerTool(
      "list_research_sources",
      {
        title: "List research sources",
        description: "The approved pages that research briefs may read, with the ones marked for Prospect Scout. Owners always see them; officers only while AI is on. Use cursor for more.",
        inputSchema: mcpListResearchSourcesSchema,
        annotations: READ,
      },
      (args) => tools.guarded(() => tools.listResearchSourcesTool(principal, args)),
    );
    server.registerTool(
      "save_research_source",
      {
        title: "Add or rename a research source",
        description:
          "Owners only. Add a web page that research briefs may read, or rename one when you send sourceId. scoutLane marks it for Prospect Scout too. Coppice will fetch the page whenever a brief or a Scout run uses it. LinkedIn and people-search sites are refused.",
        inputSchema: mcpSaveResearchSourceSchema,
        annotations: ACTION,
        scopeChallenge: needsWrite,
      },
      (args) => tools.guarded(() => tools.saveResearchSourceTool(principal, args)),
    );
    server.registerTool(
      "set_research_source_archived",
      {
        title: "Archive a research source",
        description: "Owners only. Remove a page from the approved list. Briefs that already read it keep their copy; adding the same address again brings it back.",
        inputSchema: mcpSetResearchSourceArchivedSchema,
        annotations: { ...ACTION, idempotentHint: true },
        scopeChallenge: needsWrite,
      },
      (args) => tools.guarded(() => tools.setResearchSourceArchivedTool(principal, args)),
    );
  }
  if (shown.SHOW_RESEARCH_BRIEF) {
    server.registerTool(
      "accept_brief_item",
      {
        title: "Add a brief item to the notes",
        description:
          "Add one item of a research brief that someone already requested in Coppice (a door, campus tie, red flag, the outreach hook or the suggested ask) to the company's notes. A suggested ask whose tier fact changed is refused. Needs AI on, an open company and, for officers, no one else's live claim. You cannot ask for a brief.",
        inputSchema: mcpAcceptBriefItemSchema,
        annotations: { ...ACTION, idempotentHint: true },
        scopeChallenge: needsWrite,
      },
      (args) => tools.guarded(() => tools.acceptBriefItemTool(principal, args)),
    );
  }
  if (shown.SHOW_PROSPECT_SCOUT) {
    server.registerTool(
      "list_prospects",
      {
        title: "List Prospect Scout suggestions",
        description:
          "Companies that pages an owner marked for Prospect Scout name, each with the quoted line and the page. Shown only while AI is on. They are suggestions, not companies. You cannot run Prospect Scout.",
        inputSchema: mcpListProspectsSchema,
        annotations: READ,
      },
      (args) => tools.guarded(() => tools.listProspectsTool(principal, args)),
    );
    server.registerTool(
      "decide_prospect",
      {
        title: "Add or set aside a Prospect Scout suggestion",
        description:
          "add saves a suggestion as a company, after the person agrees, with the same look-alike check as create_company; set_aside hides it and bring_back shows it again. Needs AI on.",
        inputSchema: mcpDecideProspectSchema,
        annotations: ACTION,
        scopeChallenge: needsWrite,
      },
      (args) => tools.guarded(() => tools.decideProspectTool(principal, args)),
    );
  }
}

// Group S, stats and the Template Lab. The variants are written by the assistant: Coppice asks no model.
function registerStatsTools(server: ToolRegistry, principal: McpPrincipal) {
  server.registerTool(
    "get_stats",
    {
      title: "Template stats",
      description:
        "The numbers the stats page shows: each template's sends, replies and likely range, best and worst when the data allows, and code-computed chances, by touch, AI-drafted against hand-written, gaps, and the Template Lab experiment.",
      inputSchema: mcpGetStatsSchema,
      annotations: READ,
    },
    (args) => tools.guarded(() => tools.getStatsTool(principal, args)),
  );
  server.registerTool(
    "start_experiment",
    {
      title: "Start a template experiment",
      description:
        "Owners only. Test one or two variants you wrote against an active template, each the template with one change. The variants become templates the whole team sees. Works with AI off. Needs confirm: true after the person agrees.",
      inputSchema: mcpStartExperimentSchema,
      annotations: ACTION,
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.startExperimentTool(principal, args)),
  );
  server.registerTool(
    "end_experiment",
    {
      title: "End a template experiment",
      description:
        "Owners only. End the running experiment and keep one of its templates. The others are archived and the stats keep their history. It cannot be restarted. Needs confirm: true after the person agrees.",
      inputSchema: mcpEndExperimentSchema,
      annotations: ACTION,
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.endExperimentTool(principal, args)),
  );
}

// Group H, the year-end handoff. Everything that changes it is an owner's.
function registerHandoffTools(server: ToolRegistry, principal: McpPrincipal) {
  server.registerTool(
    "get_handoff",
    {
      title: "Get the handoff",
      description:
        "A board year's recap numbers and its handoff. Everyone gets the published cards. Owners also get the draft with every card, where each step stands, the playbook and the re-contact calendar. Use cursor for more.",
      inputSchema: mcpGetHandoffSchema,
      annotations: READ,
    },
    (args) => tools.guarded(() => tools.getHandoffTool(principal, args)),
  );
  server.registerTool(
    "set_departing",
    {
      title: "Mark a member as leaving",
      description: "Owners only. Mark a member as leaving next year's board, or clear the mark. Nobody loses access: it only says whose claims release_departing_claims gives back, so ask the person before marking.",
      inputSchema: mcpSetDepartingSchema,
      // Destructive because the mark feeds a release, so assistants that ask before destructive tools ask here too.
      annotations: { ...ACTION, destructiveHint: true, idempotentHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.setDepartingTool(principal, args)),
  );
  server.registerTool(
    "release_departing_claims",
    {
      title: "Release leaving members' claims",
      description: "Owners only. Give back every company held by members marked as leaving, live claims included. They are not told and it cannot be undone. Needs confirm: true after the person agrees. Refused when every member is marked.",
      inputSchema: mcpReleaseDepartingClaimsSchema,
      annotations: { ...ACTION, destructiveHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.releaseDepartingClaimsTool(principal, args)),
  );
  server.registerTool(
    "start_handoff",
    {
      title: "Start the handoff",
      description: "Owners only. Start the handoff for a board year, or pick up the one that exists. It lists the companies with outreach that year. The current year and the last five are allowed.",
      inputSchema: mcpStartHandoffSchema,
      annotations: { ...ACTION, idempotentHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.startHandoffTool(principal, args)),
  );
  server.registerTool(
    "build_handoff_cards",
    {
      title: "Build plain handoff cards",
      description:
        "Owners only. This makes plain cards from the facts for every company that has no card yet. After this, Coppice's AI has nothing left to read for this handoff. While AI is on it needs confirm: true after the person agrees.",
      inputSchema: mcpBuildHandoffCardsSchema,
      annotations: { ...ACTION, idempotentHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.buildHandoffCardsTool(principal, args)),
  );
  server.registerTool(
    "review_handoff_card",
    {
      title: "Hide, show or approve a card",
      description:
        "Owners only. Hide or show a whole card or one bullet, and approve a card so officers see it once published. Hiding is applied first. Approving cannot be undone, but a card can be hidden. Only on a draft handoff.",
      inputSchema: mcpReviewHandoffCardSchema,
      annotations: { ...ACTION, idempotentHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.reviewHandoffCardTool(principal, args)),
  );
  server.registerTool(
    "approve_remaining_cards",
    {
      title: "Approve the remaining cards",
      description:
        "Owners only. Approve every card that is not hidden and not yet approved, without reading them one by one. Officers see them once published. Needs confirm: true after the person agrees.",
      inputSchema: mcpApproveRemainingCardsSchema,
      annotations: { ...ACTION, idempotentHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.approveRemainingCardsTool(principal, args)),
  );
  server.registerTool(
    "save_recontact_dates",
    {
      title: "Save re-contact dates",
      description: "Owners only. Save planned re-contact dates for companies with an approved card, or blank them. Dates run from today to a year out. They reach companies only when applied.",
      inputSchema: mcpSaveRecontactDatesSchema,
      annotations: { ...ACTION, idempotentHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.saveRecontactDatesTool(principal, args)),
  );
  server.registerTool(
    "fill_blank_dates",
    {
      title: "Fill blank re-contact dates",
      description: "Owners only. Give every approved card that has no re-contact date this one date, from today to a year out. Companies that declined are left alone.",
      inputSchema: mcpFillBlankDatesSchema,
      annotations: { ...ACTION, idempotentHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.fillBlankDatesTool(principal, args)),
  );
  server.registerTool(
    "apply_handoff_calendar",
    {
      title: "Apply the re-contact dates",
      description:
        "Owners only. Put each saved re-contact date on its company as the next follow-up, overwriting the old one. Many companies change at once and the old dates are not kept. Needs confirm: true after the person agrees.",
      inputSchema: mcpApplyHandoffCalendarSchema,
      annotations: { ...ACTION, destructiveHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.applyHandoffCalendarTool(principal, args)),
  );
  server.registerTool(
    "reopen_for_next_year",
    {
      title: "Reopen a company for next year",
      description: "Owners only. Move one Committed company with an approved card back to Contacted so it can be pitched again. Marked via agent in its history. Needs confirm: true after the person agrees.",
      inputSchema: mcpReopenForNextYearSchema,
      annotations: { ...ACTION, destructiveHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.reopenForNextYearTool(principal, args)),
  );
  server.registerTool(
    "set_handoff_published",
    {
      title: "Publish or unpublish the handoff",
      description:
        "Owners only. Publish the handoff so every member reads its approved cards, playbook and calendar, or take it back to a draft. Publishing needs at least one approved card and confirm: true after the person agrees.",
      inputSchema: mcpSetHandoffPublishedSchema,
      annotations: { ...ACTION, idempotentHint: true },
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.setHandoffPublishedTool(principal, args)),
  );
}

// Group I, CSV import from text: preview first, then run.
function registerImportTools(server: ToolRegistry, principal: McpPrincipal) {
  server.registerTool(
    "preview_import",
    {
      title: "Preview a CSV import",
      description:
        "Check CSV text with a header row and see what an import would do: the column mapping, rows with problems, and look-alikes of saved companies. Nothing is saved. At most about 35,000 characters, fewer with accents, quotes or many short lines. Split a bigger file and import each part.",
      inputSchema: mcpPreviewImportSchema,
      annotations: READ,
    },
    (args) => tools.guarded(() => tools.previewImportTool(principal, args)),
  );
  server.registerTool(
    "run_import",
    {
      title: "Run a CSV import",
      description:
        "Add the previewed rows as companies, all or none, skipping the rows you list. Send the preview's mapping and seen unchanged. At most about 35,000 characters. Split a bigger file. No bulk undo, so it needs confirm: true after the person agrees.",
      inputSchema: mcpRunImportSchema,
      annotations: ACTION,
      scopeChallenge: needsWrite,
    },
    (args) => tools.guarded(() => tools.runImportTool(principal, args)),
  );
}
