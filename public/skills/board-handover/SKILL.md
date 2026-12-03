---
name: board-handover
description: Help a Coppice workspace owner hand sponsor relationships to next year's board with the year-end handoff and Time Capsule. Use near the end of a club's board year, or when the owner says "handover", "handoff", "Time Capsule" or "next year's board".
---

# Board handover

At the end of a board year the history has to outlive the people. This skill walks an **owner** through Coppice's handoff. Officers can only read a published handoff. Read `connect-to-coppice` first and check the role with `get_workspace`.

Most steps here change many companies at once. Say what each step will do and wait for the owner's yes before every tool that takes `confirm`.

## 1. Look at the year

1. `get_handoff`. Leave out `boardYearStart` for the current board year, or send the year it started in, such as `2026` for 2026-27. It returns the year's recap numbers and any draft that exists. These are the same numbers the Time Capsule shows in the app.
2. Give the owner a short recap: companies contacted, replies, commitments, and the templates that worked best (from `get_stats`).

## 2. Who is leaving

1. `list_members`. Ask the owner who is graduating or leaving the board.
2. `set_departing` for each one they name. Nobody loses access; it only marks whose claims come back.
3. When the owner is ready, `release_departing_claims` with `confirm: true`. Holders are not told and it cannot be undone, so say that first.

## 3. Build the cards

1. `start_handoff` for the year. It lists every company with outreach that year.
2. `build_handoff_cards` makes a plain card for each company from the facts. Needs `confirm: true`.
3. Go through the cards with the owner. `review_handoff_card` hides a card or a single bullet that should not reach next year (personal notes, anything wrong), and approves a card. Approving cannot be undone.
4. Only if the owner says they trust the rest, `approve_remaining_cards` with `confirm: true`.

## 4. Plan next year's calendar

1. Suggest a re-contact date for each approved card, based on when the company answered this year. `save_recontact_dates` saves them; `fill_blank_dates` gives the rest one date.
2. `apply_handoff_calendar` puts the dates on the companies as their next follow-up and overwrites the old ones. Destructive. Confirm first.
3. For sponsors who committed this year and should be asked again, `reopen_for_next_year` moves one company back to Contacted. One at a time, each confirmed.

## 5. Publish

`set_handoff_published` with `published: true` and `confirm: true`. Every member can now read the approved cards, the playbook and the calendar, and the new board opens the Time Capsule in Coppice to see the year.

## Do not

- Approve cards the owner has not seen unless they asked for it.
- Copy private notes into cards. Hide them instead.
- Send anything to sponsors. A handover is internal.
