# Review preview

The real app with everything that changed outlined in red, for a quick look over before launch. It is deployed only as a Vercel preview from its own branch. **Never merge this branch into main.**

## Environment

| Variable | Value |
| --- | --- |
| `REVIEW_MODE` | `1`. Set it for the Preview environment of this branch only. |
| `DATABASE_URL`, `BETTER_AUTH_SECRET` | A database made for reviewing, with every migration applied, and its own secret. Each press on `/preview-start` writes a made-up club and people, so don't point it at production. |
| `BETTER_AUTH_URL` | The preview's own address, so cookies and the agent page work. |
| `GEMINI_API_KEY`, `GROQ_API_KEY` | Optional. Without them the AI entries don't show in the busy club. |

Review mode needs `REVIEW_MODE=1` and either `VERCEL_ENV=preview` or a server that is not on Vercel (`preview/mode.ts`). Off Vercel, the routes that open clubs also answer only to localhost.

Anyone who can open the preview can open clubs in it, so leave Vercel's deployment protection on.

To run it here: `REVIEW_MODE=1 npm run build && REVIEW_MODE=1 npm start`.

The clubs it makes can be found by their slug (`review-`) and by their people's addresses (`@review.example`). Nothing deletes them; delete the review database when you are done.

## Pages

- `/preview-start`: three ways in (busy club, empty club, demo) and a practice sheet for Import.
- `/changes`: every entry, with a link to where it shows.
- Every other page: red outlines, numbered tags (hover or tap one), and a panel with this page's list, the next page and a switch for the red.

## Adding entries

Add to `CHANGES` in `preview/changes.ts`, inside the `area(...)` it belongs to, or start a new `area`:

```ts
{ id: "queue-sort", kind: "new", selector: ".lg-qsort", title: "Sort the queue", detail: "One plain sentence." },
```

- `id` is unique: lower-case letters, digits and hyphens.
- `route` and `club` come from the area; set them on the entry when it differs. A new route joins the walk by itself.
- `selector` must exist in the final page. The first three visible matches are outlined, whenever they appear. Sections that are folded are opened by the link.
- `click` lists what to press, in order, to show it. Only things that open something, never one that saves.
- `reach` says in words what else to do.
- `company` picks which company page to open: `yours`, `closed`, `duplicate` or `undated`.
- `kind: "behind the scenes"` needs only a title and a detail, and shows on `/changes` alone.
- Numbers follow the order of the list, so adding in the middle renumbers what comes after.

`tests/review-mode.test.ts` checks the list's shape and that review mode can't run in production.
