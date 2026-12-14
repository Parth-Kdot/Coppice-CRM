# Pilot notes

This is the runbook for the first week a real club uses Coppice, and the shape of the log kept during it.

Privacy: this file is public, so it holds no real pilot entries. The real log is kept privately, away from the repository. Wherever pilot findings are written, people are named by role (Chair, Officer 1, Officer 2), companies are Company A, Company B unless the chair agrees to their names, and nothing holds an email address, a phone number or text copied from someone's notes.

## Runbook

Pilot dates: start ____________, end ____________.

Before the first day:

1. Pick the chair. Add the chair and every officer taking part as test users on the Google sign-in consent screen. It is in Testing mode, so anyone not on that list cannot sign in.
2. Sign in, create the club's workspace, and invite the chair as an Owner in Settings. Coppice sends no email, so tell the chair yourself. The chair can also create it themselves.
3. The chair signs in with Google, opens Your workspaces and presses Join. A workspace can have several Owners, so whoever created it can stay one.
4. The chair invites the officers the same way, and each one signs in and presses Join.
5. Leave AI and assistants off for the week. The core loop is what is being tested.
6. Open the production site the day before the pilot starts. The free database pauses after about a week without visits.

Day one, the import:

- Bring in last year's sheet from Import. It needs a header row, at most 2,000 rows and 3 MB.
- Rows Coppice cannot use are skipped with a reason. Fix those in the sheet and import them again rather than typing them in by hand.
- Look-alike groups (same name or same website) wait for a person to press Confirm. Nothing is merged on its own.

The daily loop for every officer:

1. Open the queue and pick a company that is due, or one up for grabs.
2. Claim it before reaching out.
3. Send the email from your own inbox. Coppice never sends it.
4. Log the outreach with a follow-up date, so the company comes back on that day.
5. When they answer, move the stage and mark which entry got the reply.

## What to watch

- Officers going back to the old spreadsheet, and what they went back for.
- Claims that lapse without the holder noticing.
- Confusion about logging on your own lapsed claim. It is allowed while nobody else has claimed the company, and it renews the claim.
- Whether the queue order matches what officers would have done first.
- Import rejects: how many, and whether the reasons made sense.
- Whether the stats page reads as true to the chair.
- How much of the work happens on a phone.

## Rules for the week

- Fix only bugs. No new features during the pilot.
- Every bug is either fixed or written down with the reason it waits.
- Every feature request is logged, not built.

## Log

One row per event. The real rows go in the private log; this table shows the columns and one made-up example.

| Date | Who (role) | Kind | Where | What happened | Blocked work | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Example, not real | Officer 1 | Bug | Queue | A company due today was listed under up for grabs | No | Fixed |

Kind is one of Bug, Confusion, Request or Praise. Blocked work is Yes when the person could not finish what they were doing without help.

## After the pilot

- Check the week against the done-when list: every officer signed in, last year's sheet imported, outreach logged by more than one officer, and follow-ups coming back on their dates.
- Rank the open issues by how often they blocked work, then by how many people hit them.
- The workspace creation question was answered by the owner on Dec 4, 2026. Option B, where only the addresses in `WORKSPACE_CREATOR_EMAILS` could create a workspace, is retired. Option A is live: any signed-in person can own up to 2 workspaces, and one of them can have AI on. Listed addresses skip both limits.
