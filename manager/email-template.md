# Email templates

Sent from the Gmail connector to the connected account's own address. Plain text, short, action first. Lists show at most 5 items, then `+N more`, except the **Your picks** list, which shows every due item (numbers must match `items` in `threads.json`).

Two routines send these:
- **Weekly** (`manager/ROUTINE.md`, Sundays): `pr`, `held`, `picks`, `failed`.
- **Replies** (`manager/REPLIES.md`, daily): `ack`, `ready`, `updated`, `live`, `failed`.

Time estimate: `~2 min` for picks only; `~5 min` for site copy; `~10 min` if there are 3+ picks or anything is `[needs attention]`.

---

## Shared block: Your picks

Used in `pr`, `held` and `picks`. Lists every **due** pending repo: new this week and older ones not snoozed. Number them 1..N in this order: new first, then older by `offeredAt` (oldest first). Omit the block when there are none.

```
Your picks ({N_PICKS}). Reply with one line per repo, e.g. "1 add, 2 reject, 3 hold":
  add    = I write the tile and send you a preview to ship
  reject = never shown again
  hold   = hidden for 4 weeks
  no reply = it stays here next week

1. {repo}: {one-line summary} ({AGE})
2. {repo}: {one-line summary} ({AGE})
```

`{AGE}` is `new` for this week's repos, otherwise `waiting N weeks` from `offeredAt`.

---

## Template: pr (update ready)

**Subject:** `Portfolio update ready: {N_CHANGES} changes, {N_PICKS} picks (~{MINUTES} min)`

```
Do this now (~{MINUTES} min):
1. Open Claude Code in the portfolio folder.
2. Run /portfolio-review
3. In the review, describe changes, or say "approve".

{IF_ATTENTION}
Needs attention: {ATTENTION_LINE}
{END_IF}
{IF_RESUME}
Heads up: this changes your experience. Résumé variants may need updating.
{END_IF}

Changes in this update ({N_CHANGES}):
- {CHANGE_1}
- {CHANGE_2}
- +{N_MORE} more

PR: {PR_URL}
Preview: {PREVIEW_URL}

{PICKS_BLOCK}
```

---

## Template: held (last week's PR is still open)

**Subject:** `Portfolio update waiting: last week's PR is still open`

```
Do this now (~5 min):
1. Open Claude Code in the portfolio folder.
2. Run /portfolio-review, then approve, or give feedback on the open PR.

This week's site changes were held, so nothing new is pending on the site. They will be drafted again next week.

Open PR: {OPEN_PR_URL}

{PICKS_BLOCK}
```

---

## Template: picks (no site change, repos waiting for a decision)

**Subject:** `Portfolio: {N_PICKS} repos waiting for your pick (~2 min)`

```
Reply to this email with your picks. No site changes this week.

{PICKS_BLOCK}
```

---

## Template: ack (reply routine, in the same thread as the reply)

Sent as a reply in the thread the user answered.

```
Got it.
{IF_ADD}- Adding: {repo}, {repo}. Preview coming in a separate email.{END_IF}
{IF_REJECT}- Rejected (won't show again): {repo}{END_IF}
{IF_HOLD}- Held until {holdUntil}: {repo}{END_IF}
{IF_SKIPPED}- Already decided, left as is: {repo} ({reason}){END_IF}
{IF_UNKNOWN}
I couldn't read: "{clause}". Reply again with e.g. "2 add".
{END_IF}
```

---

## Template: ready (tile built, waiting for "ship")

**Subject:** `Ready to ship: {repo}[, {repo}] (~2 min)`

```
Check the preview, then reply:
  ship            = publish to the live site
  drop <repo>     = take that repo out (won't show again)
  anything else   = I change the tile and send a new preview

Preview: {PREVIEW_URL}
PR: {PR_URL}

New tiles:
- {title}: {desc}
  links to {href} · tag {tag}

{IF_ATTENTION}
Needs attention: {ATTENTION_LINE}. "ship" will not work until this is fixed; reply with what to change.
{END_IF}
```

---

## Template: updated (after feedback, same thread)

```
Updated. New preview: {PREVIEW_URL}

- {title}: {desc}

Reply "ship" to publish, or tell me what else to change.
```

---

## Template: live (after merge, same thread)

```
Live. {repo}[, {repo}] is on the site now (Vercel deploys in 1 to 2 minutes).
Site: https://www.hanksha.com
```

If the merge could not happen, reply instead with one line naming why (for example `The PR has a merge conflict; I rebuilt it, new preview: {PREVIEW_URL}. Reply "ship" again.`).

---

## Template: failed (routine could not finish)

**Subject:** `Portfolio routine failed at {FAILED_STEP}`

```
Nothing was merged or published.

Do this now (~2 min):
1. Open Claude Code in the portfolio folder and say "check the portfolio routine".
2. If it is still failing, check the routine run log in claude.ai (scheduled agents).

Failed step: {FAILED_STEP}
Run record: runs/{DATE}.json in portfolio-manager-state
```

---

## Filled example (template: pr)

Example only. Dates, repo names and URLs are illustrative.

**Subject:** `Portfolio update ready: 1 change, 3 picks (~10 min)`

```
Do this now (~10 min):
1. Open Claude Code in the portfolio folder.
2. Run /portfolio-review
3. In the review, describe changes, or say "approve".

Changes in this update (1):
- Zettel AI: shorter description from the current README

PR: https://github.com/cubeerea/hank_website/pull/42
Preview: https://example-preview.vercel.app

Your picks (3). Reply with one line per repo, e.g. "1 add, 2 reject, 3 hold":
  add    = I write the tile and send you a preview to ship
  reject = never shown again
  hold   = hidden for 4 weeks
  no reply = it stays here next week

1. sample-graph-tool: Command-line tool that builds a graph from a folder of notes. (new)
2. lab-notes: Personal notes on reading ML papers, with one page per paper. (waiting 2 weeks)
3. tiny-raytracer: A small ray tracer written in Rust. (waiting 5 weeks)
```
