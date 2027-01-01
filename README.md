# Coppice

Coppice is a shared sponsorship outreach pipeline for teams that turn over every year. Each company has one officer holding it, a queue brings it back on its follow-up date, and the history stays with the workspace when the board turns over. The name comes from coppicing, the old forestry practice of cutting a tree back to its stump so new stems grow from the same roots.

## Screenshots

These come from the made-up demo workspace (`npm run db:seed`). Every person, company and email address in them is invented. `npm run screenshots` retakes them.

![The queue: the company you hold that is due today, then overdue companies anyone can claim](docs/screenshots/queue.png)

The queue, as an officer sees it: what you hold and is due, then what is up for grabs, most overdue first.

![The board: every company in a column for its stage, with late follow-ups marked](docs/screenshots/board.png)

The board shows every company by stage, with who holds it and when it comes back.

![A company page for the officer who holds it, with the claim ticket and the log outreach form](docs/screenshots/company-claimed.png)

A company you hold: the claim and its end date, the stage track, contacts and the form for logging outreach.

![The same company page for another officer, showing who holds it and until when](docs/screenshots/company-held.png)

The same company as another officer sees it: who holds it, until when, and no log form.

![Template stats: reply rate per template with a likely range, and a best and worst named](docs/screenshots/stats.png)

Template stats show each template's reply rate with a likely range, and hold back a best or worst until there are enough sends.

![Ask Coppice after the Who's overdue starter, listing overdue companies](docs/screenshots/ask.png)

Ask Coppice answering a starter question. Starters run in code and use no AI credit.

![The Monday brief at the top of the queue: last week's outreach and the coming week, every number in a chip](docs/screenshots/weekly-brief.png)

The Monday brief on the queue home. Code counts every number; the model only writes the words around them.

![Find prospects: the latest Scout run and the companies it found, each with the line that names it](docs/screenshots/prospects.png)

Prospect Scout's suggestions, each quoting the approved page that names it. Nothing becomes a company until a member adds it.

![A research brief: a giving portal, campus ties, a red flag, an outreach hook and a suggested ask, each quoting its page](docs/screenshots/company-brief.png)

A research brief on a company page. Every line quotes the approved page it came from, and the suggested ask quotes a verified tier fact.

![The Time Capsule: the year in numbers and the first step of the handoff to next year's board](docs/screenshots/capsule.png)

The Time Capsule: the board year in numbers and the six-step handoff to the next board.

![The queue on a phone, with the tab bar at the bottom](docs/screenshots/queue-phone.png)

The queue at phone width (375 px).

## What it does

### The core pipeline

- **Workspaces and roles.** Each club gets its own workspace with Owners and Officers. Sign-in is Google. Coppice never sends email, so an Owner invites an officer by Google address in Settings, and the officer accepts under Your workspaces. Any signed-in person can create a workspace and own up to two. An Owner can switch AI on at once, unless one of the workspace's owners already owns another workspace with AI on; addresses listed in `WORKSPACE_CREATOR_EMAILS` skip both limits. The person who has been Owner longest can't be demoted or removed by the other Owners; to hand the club on, they make someone else Owner and then step down or leave. A deleted workspace closes to everyone at once and any of its Owners can restore it from Your workspaces for seven days.
- **Time zone.** Each workspace has one (Settings, Time zone), guessed from the creator's browser. It decides which day is today, when a follow-up is due and every date and time shown, to agents too. Changing it keeps each follow-up on the day it was set for.
- **Companies.** Add one by hand (Coppice shows look-alikes, archived ones included, before saving), keep contacts and notes, move a company through its stages (Not contacted, Contacted, Replied, In conversation, Committed, Declined), archive it. Search opens with `/` or Ctrl K from any screen. When someone changes a company's name, industry, website or notes, or a contact's name, email or title, the company page keeps the value it replaced for one hour, with a Restore button for anyone who can edit it. Only the latest previous value of each field is kept. After the hour it is never shown again, and it is deleted, usually within minutes and otherwise by a daily cleanup.
- **CSV import.** Bring in last year's spreadsheet. Coppice guesses the columns, lets you fix the mapping, rejects rows it cannot use with a reason, and shows look-alike companies (same name or same website, in the file or already in Coppice) so a person decides what counts as a duplicate.
- **Claims.** Before you reach out to a company, you claim it. Everyone can see who holds it and until when. The claim lapses if nothing is logged within the workspace's claim window (14 days unless an Owner changes it). Two officers pressing Claim at the same moment cannot both win. If your claim lapses and nobody has claimed it since, you can still log outreach on it, and logging claims it for you again. Once someone else claims it, your log is refused and nothing is saved.
- **Queue and board.** The queue shows what is overdue, what is due, what is up for grabs and the companies never contacted, most overdue first. The board shows every company by stage.
- **Logging outreach.** Record the channel, a note, the template used and the next follow-up date. Logging renews your claim and sends the company back to the queue on its date. Mark which entry got the reply, a no included, and take a mark off with "Not the reply" if it went on the wrong entry.
- **Templates and stats.** The stats page ranks email templates by reply rate with a likely range, and only names a best or worst when the ranges allow it. Beside each rated template in use it shows the chance its true reply rate is higher than the other rated ones, worked out exactly in code, which never decides best or worst. It can split by industry or by touch.
- **Time Capsule.** A recap of the board year, counted by code from the outreach log. Owners build a handoff for the next board in six steps (who is leaving, relationship cards, review, playbook, re-contact calendar, publish). Officers read it once it is published, and a year switcher keeps older handoffs readable.
- **Getting started.** The first time someone opens a workspace, a short tour points at the real controls. It can be replayed from the account menu.
- **Settings.** Members and invitations, templates, the claim window, the AI switch, approved research pages, the assistants switch with the list of what assistants changed, an Owner's CSV export of companies, contacts and outreach, renaming or deleting the workspace, and deleting your own account (history you logged stays with the club under the name Former member).

### The optional AI features

All of these are off until an Owner switches AI on for the workspace in Settings, and each needs its provider key on the server. Every one proposes and a person decides: nothing changes a company until someone presses a button.

- **Fact sheet.** An Owner uploads the club's sponsorship packet as a PDF. Gemini lists facts, each with its page and exact quote, and code checks every quote against the PDF. Only facts an Owner verifies are used anywhere else.
- **Pitch drafter.** Pick a contact, leave an optional note, and get two email drafts (Gemini) written only from verified facts. Drafts open in your own Gmail, Outlook or mail app.
- **Claim checker.** Every draft is checked by code for numbers no verified fact supports, claims of past history with the company and outside links. An optional Gemini pass reads the draft against the facts too. Both also accept the research brief items someone added to the company's notes and the company's logged history: a move to Committed that lasted a week backs "sponsored us before", and a reply in an earlier board year backs "worked with you before" unless the company later declined.
- **Smart import.** Reads free-text notes in a sheet ("emailed 3/2 by Sam, said reach out in Aug") and proposes a stage, dates and a contact, each with the text it came from. Groq reads the cells, since they can hold names. Gemini only suggests columns and look-alike company names.
- **Research briefs.** On a company page, "Who to contact" reads only web pages an Owner approved in Settings and lists official ways in (university relations, campus recruiting, giving programs). Every line quotes and links its page. Nothing reaches the company until someone adds a line to its notes. A brief can also list campus ties, red flags such as eligibility rules, an outreach hook, and a suggested ask that quotes one of the club's verified tier facts word for word.
- **Prospect Scout.** "Find prospects" reads pages an Owner marked for Scout in Settings, such as other clubs' sponsor pages, and lists the companies they name (Gemini), each with the line that names it. Code keeps a suggestion only if that line is really on the page, leaves out companies the workspace already has, and drops any name that could be a person's. Nothing becomes a company until a member adds it through the normal Add form.
- **Ask Coppice.** A question in plain English at `/<workspace>/ask`. Groq turns it into a small structured intent and code reads the answer from the workspace. Anything it proposes (claim, release, log, move a stage, set a follow-up date) is a confirm card that calls the same actions as the rest of the app. Four starter chips work without a Groq key.
- **Monday brief.** A card at the top of the queue home with last week's numbers and the coming week's (overdue, due by Sunday, claims ending), counted by code. The first time anyone opens the queue in a week, one Groq call writes a few sentences around those numbers, and every number in them is a chip code wrote; a reply with a digit, a ranking word or contact details is refused. Under it, each person sees their own claims that end this week. Hidden when AI is off; about 4 AI credits a month, skipped when fewer than 20 of the workspace's AI credits are left.
- **Explain these numbers and the Template Lab.** On the stats page, Gemini puts words around numbers the page already holds, and an Owner can ask for two or three variants of a template that each change one thing and run them as an experiment. Code checks every reply.
- **Time Capsule cards and Ask the Archive.** Groq writes relationship-card bullets and answers questions from the workspace's notes. Each bullet or sentence is kept only if code finds the note's quote behind it.

Each person has a daily limit on drafts (40), briefs (10), Ask Coppice questions (50), archive questions (30) and, for Owners, Prospect Scout runs (5), and each workspace has a monthly call limit that an Owner can change.

### Assistants

Officers and Owners can connect their own AI assistant (any assistant that supports remote MCP servers with OAuth) at `https://<your site>/api/mcp`. An assistant reads what the person can see: companies, contacts and history, the queue and claims, members' names (Owners also get emails and who is leaving), facts, templates, stats, research briefs and the year-end handoff. If the person allows changes, it can add and edit companies and contacts (and put back a value changed in the last hour), claim and release, log outreach, mark or unmark which entry got the reply, set follow-ups and stages, resolve duplicates and import a CSV pasted as text, and, for Owners, manage facts, templates, research pages, template experiments and the handoff steps that need no AI. It follows the same claim rules as the app and acts as that person. Anything that is hard to take back needs the person's yes first: verifying a fact, starting or ending an experiment, moving a company to Committed or Declined, releasing someone else's claim, importing a CSV and the handoff steps that change many companies or publish the handoff. It cannot delete contacts, facts or uploaded packets: a person does that in the app. It cannot invite or remove members, change roles, change the claim window or the AI settings, turn assistants off or disconnect anyone, and Coppice never asks a model on its behalf. Claims, outreach, stage moves and follow-up date changes are marked via assistant in a company's history, and every change an assistant makes is listed for the whole workspace under Settings, in the AI assistants section, with the assistant's name (lines about who is leaving show to Owners only). An Owner turns this on per workspace in Settings (off by default), every new assistant gets a consent page, and each person can disconnect their assistants under Settings, which cuts them off at once. Whatever an assistant reads, including contact names, emails, notes and the values a change replaced in the last hour, goes to the company behind that assistant, whether or not Coppice's own AI is on. Removing the connector inside the assistant may not end its access; Disconnect under Settings does.

Connecting from a coding assistant in a terminal: some ask you to approve a project's MCP servers in the terminal (for a server added at project scope, in a `.mcp.json` file) before their sign-in can start. Approve it there, then start the sign-in from the assistant's MCP menu to open Coppice's consent page. A workspace whose owner hasn't turned assistants on doesn't show in `list_workspaces`; it is named there with a note saying where to turn it on.

### Code Mode

An assistant with a small context does not have to load every tool definition. `search_tools` lists the tools, or finds the ones that match a few words, with their JSON input schemas, and `call_tool` runs one by name. `call_tool` validates the arguments with that tool's own schema and calls the same handler, so membership, the assistants switch, the claim rules, rate limits, the write scope and the person's yes before anything permanent all still apply. It will not call itself or `search_tools`. This follows the search-then-call shape of Cloudflare's Code Mode without running any code the model writes. The other tools stay as they are.

### Agent mode

The "Enable agent mode" button on the landing page, or `/agent`, shows the site the way an agent needs it: where the MCP server is, how sign-in works, and every tool with what it does and what it takes, grouped the way the server groups them. The same catalog is at `/agent.json` with each tool's JSON input schema and at `/llms.txt` as plain text. It is public because it describes capabilities only and holds no workspace data. It is built from the server's own tool list (`lib/agent/catalog.ts`), so it cannot drift from what the server offers.

## Agent skills

`public/skills/` holds four SKILL.md packages that teach an AI agent to use Coppice through its MCP server and follow its rules (claim before contact, the agent proposes and a person commits, nothing sends email). They are served at `/skills/<name>/SKILL.md`, listed at `/skills/index.txt`, in `/llms.txt` and linked from `/agent`.

- `connect-to-coppice`: connecting, first calls, and the rules.
- `weekly-outreach-run`: work the follow-up queue, claim, draft from the best template, log what the person sent.
- `import-a-tracker`: import an old sponsor sheet with a preview and a person deciding every duplicate.
- `board-handover`: the owner's year-end handoff and Time Capsule.

`tests/agent-skills.test.ts` fails if a skill names a tool the server does not have.

## Requirements

- Node 24 (the version in `.nvmrc`) and npm 11.
- Docker, for a local Postgres 17.
- A Gemini key and a Groq key are optional. Without them the AI features say they are not set up and stay off, and everything else works.
- A Google OAuth client is optional for local work. See "Signing in locally" below.

## Setup

From a fresh clone to a running app with demo data takes about ten minutes. Run every command from the repository root.

1. Start Postgres. The first line runs the same database that `docker compose up -d db` starts from `docker-compose.yml`. If port 5432 is already taken on your machine, change the first number in `-p 5432:5432` and use the same number in step 2.

   ```bash
   docker run -d --name coppice-db -p 5432:5432 \
     -e POSTGRES_USER=boilerpitch -e POSTGRES_PASSWORD=boilerpitch -e POSTGRES_DB=boilerpitch \
     postgres:17
   ```

   Wait a few seconds until `docker exec coppice-db pg_isready -U boilerpitch` says it is accepting connections.

2. Create your `.env`. The values in `.env.example` already match the database above. Set `BETTER_AUTH_SECRET` to a random value (the command prints one) and leave the Google lines as they are for now.

   ```bash
   cp .env.example .env
   openssl rand -base64 32
   ```

3. Install the exact packages from the lockfile. This also generates the Prisma client.

   ```bash
   npm ci
   ```

   It takes about a minute. Warnings about install scripts are expected and harmless.

4. Apply the migrations and give the app's database role its password.

   ```bash
   npm run db:setup
   ```

5. Load the demo workspace.

   ```bash
   npm run db:seed
   ```

6. Start the app, then open http://localhost:3000.

   ```bash
   npm run dev
   ```

7. Sign in. Follow "Signing in locally", then open http://localhost:3000/demo-riverbend.

### Signing in locally

Coppice signs in with Google and nothing else. The people in the demo workspace are made up (`@example.com`) and cannot sign in with Google. There are two honest ways in.

**Without Google keys.** The server starts with the placeholder Google values in `.env.example`, and the landing page and sign-in page load, but the Google button will not work. You can still open the demo as any made-up person by minting a session for them with the same helper the tests use. The demo people are `demo-user-dana` (the Owner) and `demo-user-marcus`, `demo-user-priya`, `demo-user-jonah` and `demo-user-sofia` (Officers).

```bash
cat > /tmp/coppice-session.mts <<EOF
import { signedInHeaders } from "$PWD/tests/helpers/session";
const headers = await signedInHeaders(process.argv[2]);
console.log(headers.get("set-cookie") ?? headers.get("cookie"));
process.exit(0);
EOF
npx tsx --tsconfig tsconfig.json --env-file=.env /tmp/coppice-session.mts demo-user-dana
```

The command prints a line that starts with `better-auth.session_token=`. In your browser, open http://localhost:3000, then the developer tools, then Application (or Storage) and Cookies. Add a cookie named `better-auth.session_token` whose value is everything after the first `=`, up to the first `;`, and reload. Use a different name from the list to sign in as an Officer in a second browser profile, which is how you see the claim rules between two people. The helper only exists in `tests/`, and it needs the same `BETTER_AUTH_SECRET` as the running app.

**With Google keys.** Create an OAuth client in Google Cloud Console (type Web application) with the redirect URI `http://localhost:3000/api/auth/callback/google`, and put its ID and secret in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. While the client is in Testing mode, add your Google account as a test user. Sign in once, then add yourself to the demo workspace as an Owner:

```bash
SEED_OWNER_EMAIL=you@gmail.com npm run db:seed
```

Any signed-in person can create a workspace. Add an address to `WORKSPACE_CREATOR_EMAILS` to let it go past the limits on workspaces and AI described below.

### The demo data

`npm run db:seed` builds "Riverbend Robotics Club (demo)" at `/demo-riverbend`: 40 companies across all six stages with contacts on most, 3 templates (one archived), an Owner and four Officers, about 80 logged touches with notes, replies and stage history, overdue and upcoming follow-ups, 7 live claims and 3 expired ones. Dates are counted back from the database clock, so follow-ups are overdue whenever you run it.

Running it again is safe. It rebuilds only the demo workspace, with the same ids each time, and never touches other workspaces. It refuses to run unless `DATABASE_URL` and `DIRECT_URL` both point at localhost.

### Trying the AI features without keys

Both providers' SDKs read a base URL from the environment, so you can point the app at a local stand-in server while you work: start the dev server with `GOOGLE_GEMINI_BASE_URL` and `GROQ_BASE_URL` set to your stand-in and dummy values for `GEMINI_API_KEY` and `GROQ_API_KEY`, then switch AI on for the workspace in Settings. Tests never call a live provider; they use recorded replies. `npm test` clears these variables and refuses any request that leaves the machine, so a test that forgets its recorded reply fails instead of reaching a provider.

## Commands

```bash
npm run dev          # the app on port 3000
npm test             # all tests, against a real Postgres (needs the database from step 1)
npm run lint         # ESLint
npm run typecheck    # generates route types, then runs tsc
npm run build        # a production build (stop npm run dev first; both write .next)
npm run db:setup     # apply migrations and set app_user's password, on a local database only
npm run db:seed      # rebuild the demo workspace, on a local database only
npm run screenshots  # retake the README screenshots from the demo workspace (see below)
npm run eval         # list the AI eval suites; add a suite id and --live to run one (evals/README.md)
```

`npm test` creates and migrates its own database (`boilerpitch_test`) next to the dev one, so it never wipes the data you are clicking around in. CI (`.github/workflows/ci.yml`) runs `npm ci`, `db:setup`, typecheck, lint and tests against Postgres 17.

`npm run screenshots` rebuilds the demo workspace (like `npm run db:seed`), signs in as the made-up people with the test session helper, and saves the PNGs in `docs/screenshots/` with headless Chrome. It needs the same `.env`, Chrome (set `CHROME_PATH` if it is not `google-chrome` on your path, and `CHROME_NO_SANDBOX=1` when running as root in a container) and a production server of this checkout on port 3000. Start that server with dummy Gemini and Groq keys aimed at a closed port, and the two feature switches on (the prospects and research brief shots need them), so the AI screens render, no AI call can leave the machine, and the "needs a Groq key" hint stays off the pictures:

```bash
npm run build
COPPICE_SHOW_SCOUT=1 COPPICE_SHOW_RESEARCH_BRIEF=1 GEMINI_API_KEY=capture-dummy GOOGLE_GEMINI_BASE_URL=http://127.0.0.1:9 GROQ_API_KEY=capture-dummy GROQ_BASE_URL=http://127.0.0.1:9 npm start
npm run screenshots  # in a second terminal
```

It refuses to run unless both database URLs and the server address (`SCREENSHOT_BASE_URL`, default `http://localhost:3000`) are local. The Scout run, the Monday brief and the research brief in the pictures are stored rows that `scripts/screenshot-fixtures.ts` writes into the demo workspace, so no model is asked; this week's Monday brief for the demo workspace is replaced. Before it finishes it deletes those rows, the sessions it made and the owner's Ask Coppice threads in the demo workspace, and puts the workspace's AI switch back where it was.

`npm run eval` is run by hand only: it makes live model calls on the free-tier keys, so it refuses to run in CI or under Vitest, and uses its own local database (`coppice_eval`). [evals/README.md](evals/README.md) has the suites, the flags and how many calls each one makes.

## Architecture

Next.js 16 (App Router) and React 19 with TypeScript, Tailwind CSS 4, Prisma 7 with the `pg` driver adapter, Postgres, Better Auth (Google sign-in and the organization plugin), Papa Parse for CSV and unpdf for PDF text. Tests use Vitest. This version of Next.js has breaking changes from older ones, for example `proxy.ts` instead of middleware and async `params`; read the guides in `node_modules/next/dist/docs/` before changing Next code.

### Folders

- `app/`: routes. `app/(app)/[workspaceId]/` holds the signed-in screens (queue, board, companies, import, facts, stats, ask, capsule, settings), most with their server actions in an `actions.ts` next to them (the queue's are in `queue-actions.ts`). `app/(auth)/` is sign-in and the assistant consent pages. `app/api/` is Better Auth and the MCP endpoint.
- `components/ledger/`: the UI primitives and screens (the paper-ledger look). Shared pieces include `Disclosure`, `OverflowMenu`, `ShowMore`, `Segmented`, `ActionForm`, the loading skeleton and the motion kit. `components/importer/` is CSV import. `components/landing/` is the home page.
- `lib/`: everything that is not a screen. `authz.ts` and `db.ts` (tenancy), `claims.ts` (claims, outreach logging, stage moves), `ai/` (the one door to the providers), and one folder per feature (`smart-import/`, `research/`, `copilot/`, `scorecard/`, `template-lab/`, `capsule/`, `mcp/`). `validation.ts` holds the Zod schemas for all input.
- `prisma/`: the schema, the migrations and the demo seed. `scripts/`: local database setup and the build wrapper. `tests/`: Vitest files, with helpers in `tests/helpers/`.
- `proxy.ts`: sends the Content-Security-Policy with a fresh nonce on every page request. Styles come from classes and files, never inline attributes, because the policy forbids them.

### Tenancy

Every workspace is walled off twice. Every server action starts with `requireMembership` or `requireOwner` (`lib/authz.ts`), which checks the signed-in user's membership in the database on every request and gives the same error whether a workspace is missing or just not yours. The action then runs its reads and writes inside `withTenant` (`lib/db.ts`), which opens a transaction and sets the user id and workspace id with `set_config(..., true)`, so they last only until the transaction ends. The app connects as `app_user`, a role that cannot bypass row-level security, and every tenant table has `ENABLE` and `FORCE ROW LEVEL SECURITY` with policies that only show rows of that workspace to a member. Outside `withTenant` those tables look empty. The sign-in and membership tables have row-level security too, with one policy that lets `app_user` in and nobody else, since Better Auth reads them before it knows who is asking. Slow work such as AI calls and network requests stays outside the transaction.

### How a claim works

Claiming is one conditional `UPDATE` in `lib/claims.ts`. It sets the holder and the new end time only where the company is not archived, is not Committed or Declined, and is either unclaimed, expired, or already yours. The caller then checks whether one row came back. Two people pressing Claim at the same moment both send that statement, Postgres locks the row for the first, and the second re-checks its condition after the first commits and matches nothing, so exactly one wins. It is never a read followed by a write in code, which could let both through. Every comparison uses the database clock (`now()` in SQL, `dbNow` and `dbToday` in code) and never `new Date()` in the app, so a server with a drifting clock cannot extend or shorten anyone's claim. Logging outreach, moving a stage and releasing a claim go through the same file, and a loser gets a message naming who holds the company and until when. Logging outreach matches on the holder alone, not on the end time, so you can still log on your own lapsed claim when nobody has claimed it since, and the log renews it; once someone else claims the company, your log matches nothing and nothing is saved (the owner chose this on Nov 23, 2026, and the test "your own expired claim that nobody took since: logging renews it" in `tests/claims.test.ts` pins it).

### How AI calls work

Every model call goes through `runAi` (`lib/ai/run.ts`), which refuses when the workspace's switch is off, the server has no key or a limit is used up, logs the call in `AiRun`, and then calls `generate` in `lib/ai/client.ts`, the only file that talks to a provider (a test enforces this). Model output is never trusted: it is checked against the same Zod schema the model was asked to follow and then by code, and text people typed (notes, names, sheets, pages) is wrapped and labeled as data, never instructions. No AI call runs inside a database transaction.

Which provider gets what:

- **Gemini** gets text that is not about your contacts, with emails and phone numbers masked: the fact sheet's PDF text, the drafter and claim checker (verified facts and template text, never contact names; the claim checker also gets the research brief items someone accepted for the company and a code-written history summary per board year with outreach and reply counts and the month of any move to Committed or Declined, never the notes field, note text or who did what; and an owner's Check with AI on one saved template, refused if the template holds an email address or phone number), Smart import's column and look-alike suggestions, the stats numbers and template text for Explain these numbers and the Template Lab (which also gets up to 40 verified facts), and the text of research pages an Owner approved, plus the verified facts that name a sponsorship tier or price, so a brief can suggest which tier to ask for, and for Prospect Scout the pages an Owner marked for Scout with their image descriptions. A name written in a packet, a template or on an approved page can still reach it. For research, code drops every passage that names a person before the brief is written, and Prospect Scout drops every suggestion that could be a person's name. Each feature has a main model and a fallback.
- **Groq** gets anything that can hold a person's name or contact details, with emails and phone numbers masked: Smart import's free-text cells, Ask Coppice's question (with your last few questions, the company names it just showed you and your industry names), and the Time Capsule's cards and archive answers. The Monday brief on the queue home also goes to Groq, once per workspace a week: it sends the week's counts and the names of the templates the stats page rates best and worst, never a company, a person or a note.
- **Overflow.** Gemini's free daily quota is shared by every workspace. When it runs out on a feature's models, the shorter Gemini features get one try on Groq with the same prompt: the drafter, the claim checker, Smart import's column and look-alike suggestions, the writing step of a research brief, Explain these numbers and the Template Lab (`OVERFLOW_FEATURES` in `lib/ai/client.ts`). Reading a packet, research pages and Scout pages is too long for Groq's free tier and never overflows. Nothing overflows from Groq to Gemini.

Every refusal at a limit (the workspace's 30-day limit, a person's daily limit, the shared quota running out) writes a row in `AiLimitEvent`: which limit, which feature, who and when, at most one an hour for the same person, limit and feature, never the prompt. An owner whose workspace hit a limit sees "Need more?" in Settings and can say whether the club would pay for more; the answer is a row in the same table, and nothing is charged.

If a change alters what reaches a provider, the privacy wording on the home page (`components/landing/copy.ts`) and in Settings changes in the same commit.

## Migrations

Migrations are additive only: new tables, new columns, new indexes, new enum values. They never drop, rename, change the type of or rewrite existing data. Make one with `npx prisma migrate dev --create-only --name <name>`, edit the SQL by hand, apply it locally with `npx prisma migrate dev`, then run `npx prisma generate`. A new enum value goes in its own migration and is not used in that same migration. A new tenant table needs, in the same migration, grants to `app_user`, `ENABLE` and `FORCE ROW LEVEL SECURITY`, and policies shaped like the existing ones, plus cross-workspace tests in `tests/` (see `tests/rls.test.ts`).

Production migrations are run by the owner from his own machine, with `npx prisma migrate deploy` through Supabase's session pooler (port 5432, as `postgres.<project-ref>`), before the change is merged. They are not run by Vercel, and `DIRECT_URL` is never set there.

## Deployment

Coppice runs on Vercel with Supabase as a plain Postgres database (no Supabase Auth, no Data API). Pages are rendered per request, so a build needs the database and auth variables below to be present.

Set these in Vercel (names only):

- `DATABASE_URL`: Supabase's transaction pooler (port 6543) as `app_user.<project-ref>`, with no `sslmode`.
- `DATABASE_CA_CERT`: Supabase's public root certificate as PEM text, so the app verifies the connection.
- `DATABASE_POOL_MAX` (optional): connections one server instance may hold, 1 to 50, default 5.
- `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`: the secret, and the public site address. Assistant tokens are bound to `<BETTER_AUTH_URL>/api/mcp`.
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- `WORKSPACE_CREATOR_EMAILS`: comma-separated addresses that skip the limits of two owned workspaces and one workspace with AI on.
- `GEMINI_API_KEY` and `GROQ_API_KEY` (both optional).
- `AI_DAILY_CALLS_GEMINI` and `AI_DAILY_CALLS_GROQ` (optional, 500 and 1,000): how many calls a day all workspaces together may make on each key. Past half of it, a workspace that already made a tenth of it that day waits until tomorrow (`lib/ai/shared-quota.ts`). Set them to what each key really allows.
- `CRON_SECRET`: any long random text. Vercel Cron sends it, and in production the daily cleanup described below refuses to run until it is set.

Vercel runs one cron a day (`vercel.json`): `/api/cron/purge-previous-versions` deletes what has already expired (`lib/cleanup.ts`): previous versions older than an hour, demo copies past their time, sign-ins that ran out more than a day ago, workspaces an Owner deleted more than seven days ago, and assistants that registered more than seven days ago and that nobody allowed. If a run fails, ordinary use or the next run catches up. Database backups can keep a deleted value for their retention period.

When a club's longest-standing Owner is gone for good and another Owner asks to take over, check who is asking, then run `UPDATE membership SET role = 'member' WHERE "workspaceId" = '<id>' AND "userId" = '<their id>';` as the owner role. The next Owner is then first.

`DIRECT_URL` and `SEED_OWNER_EMAIL` are local only. The `app_user` role is created by the migrations without a password, and its password is set by hand in Supabase. The seed and `db:setup` refuse to run against anything that is not localhost. Preview builds that lack secrets get placeholders from `scripts/build-with-preview-fallbacks.sh`, which let the build finish but cannot sign anyone in.

## Status

The core workflow works end to end: import (with Smart import for messy notes), claims, the queue and board, the fact sheet, drafts, the claim checker, logging outreach, reply rates for each template with the Template Lab, research briefs from approved pages, Ask Coppice, and the Time Capsule with its handoff. Members can connect their own AI assistant, which can do most of what they can in the app. Coppice never sends email, takes payments or shows public sponsor pages. The runbook for the first pilot week with a real club is in `docs/PILOT_NOTES.md`.

## License

Copyright (c) 2026 Parth Kaushik. All rights reserved. The source is public for reference only. See `LICENSE`.
