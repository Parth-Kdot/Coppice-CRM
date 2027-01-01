# Review preview

The real app with everything that changed outlined in red, for a quick look over before launch. It is deployed only as a Vercel preview from its own branch. **Never merge this branch into main.**

## Environment

Set these for the Preview environment of this branch only.

| Variable | Value |
| --- | --- |
| `REVIEW_MODE` | `1` |
| `DATABASE_URL` | A database made for reviewing, with every migration applied, signing in as `app_user`. Never production: each "Start the review" writes four made-up clubs. |
| `BETTER_AUTH_SECRET` | A secret of its own. |
| `GEMINI_API_KEY`, `GROQ_API_KEY` | Optional. Without them the demo club still shows its sample AI answers, and the busy club has AI switched off. |

Nothing else is needed. `preview/env.ts` sets the site's address from `VERCEL_BRANCH_URL` (so "Automatically expose System Environment Variables" must be on, which is the default) and fills in the Google settings. Google sign-in can't work on a preview.

Open the branch's own address (`...-git-<branch>-....vercel.app`) at `/preview-start`. Clubs open only on a `.vercel.app` address. Anyone who can open the preview can open clubs, so leave Vercel's deployment protection on.

It is off unless `REVIEW_MODE=1` and either `VERCEL_ENV=preview` or the server is not on Vercel (`preview/mode.ts`). In production every review address answers 404. Off Vercel, clubs open only on localhost.

To run it here: `REVIEW_MODE=1 npm run build && REVIEW_MODE=1 npm start`.

The clubs' slugs start with `review-` (or `try-demo-`, which the demo's own clean-up deletes) and their people's addresses end with `@review.example`. Delete the review database when you are done.

## Pages

- `/preview-start`: "Start the review" opens four clubs (busy, empty, with samples, demo) and begins the walk.
- `/changes`: a short summary, then every entry with a link to where it shows.
- Every other page: red outlines, numbered tags (hover or tap one), and a panel with this page's list, the next page and a switch for the red. Links and the walk move between the clubs by themselves.

## Adding entries

1. Add a line to `CHANGES` in `preview/changes.ts`, inside the `area(...)` it belongs to:

   ```ts
   { id: "queue-sort", kind: "new", selector: ".lg-qsort", title: "Sort the queue", detail: "One plain sentence." },
   ```

   For something nobody can see (most of security and speed), this is all it needs, in "Speed" or "Security and data":

   ```ts
   { id: "sec-headers", kind: "behind the scenes", title: "Stricter headers", detail: "One plain sentence." },
   ```

2. If it is big enough for the summary, change `IN_SHORT` in `app/changes/page.tsx`.
3. Run the checks below. `/changes`, the numbers and the walk update by themselves.

The other fields:

- `id` is unique: lower-case letters, digits and hyphens.
- `route` and `club` come from the area; set them on the entry when it differs. A new pair gets its own stop on the walk.
- `selector` must exist in the final page. The first three visible matches are outlined, whenever they appear. Folded sections are opened by the link.
- `click` lists what to press, in order, to show it. Only things that open something. `"sheet"` loads the practice sheet on Import.
- `walk: true` gives it a stop of its own, with `click` already pressed.
- `reach` says in words what else to do. An entry with `route: null` and a `reach` is listed on `/changes` without a link.
- `company` picks which company page to open: `yours`, `closed`, `duplicate` or `undated`.

## Checks

- `npx vitest run tests/review-mode.test.ts`: the list's shape, and that review mode can't run in production.
- `NODE_PATH=<folder with playwright> BASE=http://localhost:3109 npx tsx --tsconfig tsconfig.json preview/check.mjs`: does the whole walk at 1280 and 375 and prints every entry that nothing outlines. The ones it still prints should all need an action the script doesn't take, such as finishing an import. `SHOTS=<folder>` saves a picture of each stop.
