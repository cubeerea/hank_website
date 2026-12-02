# Portfolio manager

A weekly routine checks GitHub (and optionally a LinkedIn PDF) for changes, drafts site updates as a PR, and emails you. Every weekly email also lists the repos waiting for your pick; you answer by replying to the email. A second routine reads replies, builds tiles for the repos you add, and publishes them when you reply "ship". Nothing goes live until you approve.

## Weekly flow

```
 SUNDAY (cloud routine, unattended)                 YOU (during the week)
 ──────────────────────────────────                 ─────────────────────
 scan GitHub repos  ──────┐
 read LinkedIn PDF (opt.) ├─► draft edits ─► PR "Portfolio update – week of …"
 validate: render, build, │                    + Vercel preview link
           check:facts    │
                          └─► email  ──────► run /portfolio-review in Claude Code
                                              feedback   → pushed to same PR
                                              include/ignore → private state repo
                                              approve    → merge → live site
 quiet week (no changes, no picks waiting): state snapshot only, no email
```

## Picks by email

Each repo that is not on the site and not decided stays in the queue and shows up in every weekly email, numbered:

| You reply | What happens |
|---|---|
| `1 add` | Reply routine writes the tile, opens a PR, and emails "Ready to ship" with a preview |
| `2 reject` | Recorded as ignored; never shown again |
| `3 hold` | Hidden for 4 weeks, then back in the email |
| nothing | Stays in the queue; shown again next week |

Replies can be combined on one line (`1 add, 2 reject`), name the repo (`add lab-notes`), or use `all` (`hold all`). Then on the "Ready to ship" email:

| You reply | What happens |
|---|---|
| `ship` | PR merged; live in 1 to 2 minutes |
| `drop <repo>` | Tile removed from the PR; repo ignored |
| anything else | Treated as edits to the tile copy; you get a new preview |

The reply routine (`manager/REPLIES.md`) runs every few hours, so expect an answer within that window. It only acts on replies from your own address in threads it sent.

## Files

| Path | What it is |
|---|---|
| `manager/ROUTINE.md` | The prompt the cloud routine runs, plus scenario checks |
| `manager/REPLIES.md` | The prompt the reply routine runs (picks, build, ship) |
| `manager/email-template.md` | Email subjects and bodies for each outcome |
| `manager/email/decide.mjs` | Parses replies and applies picks to `curation.json` |
| `manager/github/scan.mjs` | Scans `cubeerea` repos against curation (dry run without `--write-curation`) |
| `manager/linkedin/parse.mjs` | Diffs a LinkedIn PDF against the last profile |
| `.claude/skills/portfolio-review/SKILL.md` | The `/portfolio-review` skill |
| `content/site.json` | Source for the projects, writing, stack and experience sections |
| `scripts/render-content.mjs` | Writes `index.html` from `content/site.json` (`--check` verifies sync) |
| `content/SCHEMA.md` | Shape of `site.json` and of the private curation files |

Private state lives in the repo `cubeerea/portfolio-manager-state`, not here:

```
curation.json          decisions (pending / approved / included / ignored) and repo snapshots
threads.json           email threads the reply routine watches
linkedin/inbox/        drop a PDF here (optional)
linkedin/processed/    PDFs after the routine reads them
linkedin/last.json     last parsed LinkedIn profile
runs/<date>.json       one report per week
runs/replies-<date>.json  what the reply routine did
```

## Drop a LinkedIn PDF (optional)

Only do this when your LinkedIn profile changed (new role, new title or dates).

1. Export your profile to PDF from LinkedIn in your browser (your own account, your own download).
2. On GitHub, open `cubeerea/portfolio-manager-state`.
3. Go to `linkedin/inbox`, click **Add file**, then **Upload files**.
4. Drop the PDF, then commit to `main`.

The next Sunday run reads it, drafts any new roles, and moves the file to `linkedin/processed/`. The routine never visits linkedin.com.

## Run the scan locally (dry run)

Needs GitHub auth (`gh auth status` should succeed) and the state repo cloned next to this folder.

From the portfolio folder (the repo root):

```
node manager/github/scan.mjs --owner cubeerea \
  --curation ../portfolio-manager-state/curation.json \
  --site content/site.json \
  --out "$TMPDIR/scan.json"
```

Leave out `--write-curation` so the state repo is not changed. Read that file to see what the routine would offer.


## Review and approve

Open Claude Code in this folder and run `/portfolio-review` (about 5 to 10 min). It shows the change list and the preview link, and takes plain-English feedback such as "shorten the Zettel desc", "include repo xyz", or "ignore repo abc forever". Say "approve" to merge.

## Pause the routine

Open the scheduled agents list with `/schedule` in Claude Code, select the portfolio routine (and the reply routine), and disable it. Enable it the same way to resume. Pausing does not change the site; anything already merged stays live.
