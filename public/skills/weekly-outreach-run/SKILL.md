---
name: weekly-outreach-run
description: Work through a club's Coppice follow-up queue with the person, one company at a time, claiming, drafting from the best template and logging what they sent. Use when the person says things like "do my outreach", "who do I follow up with" or "weekly sponsor run".
---

# Weekly outreach run

A session where you and the person clear their sponsor follow-ups. You prepare each email; the person sends it from their own mail; then you log it. Read `connect-to-coppice` first if you have not connected.

## 1. See what is due

1. `get_follow_up_queue` with `onlyMine: true`. Add `includeNeverContacted: true` if the person wants new leads too.
2. `list_my_claims` to see what the person already holds and when each claim runs out. Mention any that expire soon.
3. Show the list in a short table (company, stage, follow-up date, overdue days) and ask which to work on. Default to most overdue first. Do not start on all of them at once.

## 2. Pick the template

1. `get_stats`. Prefer the template with the best reply range when the stats say the data allows a best pick. If they do not, say so and use the one the person usually uses.
2. `list_templates` for the text. If an experiment is running, use the arm the template is in and do not swap arms.

## 3. For each company the person picks

1. `get_company` for notes, contacts and history. Read the last outreach and the notes so the email fits where things stand. If someone else holds it, stop and tell the person who.
2. `claim_company` if the person does not hold it yet. If it fails, skip the company and say why.
3. Pick the contact with the person if there is more than one.
4. `prepare_email` with the `templateId` and `contactId`. It fills `{{firstName}}`, `{{senderName}}` and `{{orgName}}` and checks numbers, links and past-sponsor claims against the verified facts. Show the draft and every warning it returned. If you edited the text, run `prepare_email` again with `text` so the checks cover your version.
5. The person sends it themselves. Wait until they say it went out. Never send it for them.
6. `log_outreach` with the channel, a one-line note, the `templateId` and the next `followUpOn` date the person picks (suggest one or two weeks). Send a fresh `clientKey` so a retry does not log twice.

## 4. Replies

When the person says a company wrote back:

1. `mark_reply` on the outreach entry that got the answer, so template stats count it.
2. Suggest the stage. `change_stage` to COMMITTED or DECLINED needs `confirm: true` after the person agrees in this conversation.

## 5. Wrap up

Summarise what was logged, the next follow-up dates, and any claims the person still holds without outreach. If they will not get to one, offer `release_claim` so a teammate can take it.

## Do not

- Log outreach the person has not done.
- Claim companies "just in case". A claim blocks teammates.
- Invent facts, numbers or past sponsorships. Use only what `prepare_email` checks against.
