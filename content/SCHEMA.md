# Content schema (shared contract)

`content/site.json` is the single source for the data-driven sections of `index.html`.
`scripts/render-content.mjs` rewrites the regions between marker comments in `index.html`:

```
<!-- content:projects -->   ...generated...   <!-- /content:projects -->
<!-- content:writing -->    ...generated...   <!-- /content:writing -->
<!-- content:stack -->      ...generated...   <!-- /content:stack -->
<!-- content:experience --> ...generated...   <!-- /content:experience -->
```

`node scripts/render-content.mjs` writes them; `--check` exits 1 if `index.html` is out of sync.
The generated HTML is committed, so the site stays fully static and `check:facts` keeps reading `index.html`.

String fields marked **html** may contain trusted inline HTML (`<strong>`, `&amp;`, `<em>`). Everything else is plain text and is escaped by the renderer.
Display numbers (`01`, `02`, …) are derived from array order within each project group, never stored.

```jsonc
{
  "projects": [
    {
      "id": "zet",                 // stable id; also the CSS suffix -> class "bento-zet"
      "title": "Zettel AI",
      "href": "https://github.com/cubeerea/zettel-ai",   // optional; omit => tile is static (no link)
      "external": true,            // true => target=_blank rel=noopener noreferrer
      "desc": "html",
      "spec": [ { "term": "Model", "detail": "html" } ], // optional, only the anchor tile uses it today
      "tag": "Personal Project",
      "cue": "GitHub",             // optional footer cue text; renderer appends "&nbsp;↗" if external, "&nbsp;→" if not
      "group": "engineering",      // optional; "engineering" (default) or "research" — which Projects block the tile sits in
      "static": false,             // optional; true adds class "bento-static"
      "source": { "github": "zettel-ai" }  // optional; repo name under cubeerea — how the manager matches repos to tiles
    }
  ],
  "writing": [
    { "title": "text", "href": "https://…", "external": true, "desc": "html", "cue": "Read" }  // external => target=_blank + ↗
  ],
  "stack": [
    { "label": "Languages", "items": [ { "name": "TypeScript", "note": "JS" } ] }   // note optional
  ],
  "experience": {
    "items": [
      {
        "id": "work-1",            // aria-controls target
        "title": "Research Assistant",
        "org": "Yuzhou Chen's Lab",
        "dates": "Jun 2025 – Mar 2026",
        "focus": "LLMs, Graph Unlearning",     // desc line = "{dates} · {org} · {focus}"
        "ariaLabel": "Research Assistant, Yuzhou Chen's Lab",
        "meta": { "stack": "Research", "win": "4x inference speedup" },
        "gist": [ { "label": "The Gist", "html": "html" } ],
        "blocks": [ { "heading": "Context", "paragraphs": ["html"], "items": ["html"] } ]  // paragraphs/items optional
      }
    ],
    "footnote": "html"             // optional, the line under the ledger
  }
}
```

## Manager-side files (private repo `cubeerea/portfolio-manager-state`, never in this public repo)

`curation.json`:
```jsonc
{
  "owner": "cubeerea",
  "repos": { "<repo-name>": {
    "status": "pending|approved|included|ignored",
    "projectId": "zet", "reason": "…", "decidedAt": "YYYY-MM-DD", "offeredAt": "YYYY-MM-DD",
    "summary": "one line, written once by the weekly routine",
    "holdUntil": "YYYY-MM-DD",          // pending only: snoozed by a "hold" reply until this date
    "approvedAt": "YYYY-MM-DD", "pr": "URL|null"   // approved only: added by email, waiting for "ship"
  } },
  "snapshot": { "<repo-name>": { "description": "", "homepage": "", "stars": 0, "pushedAt": "ISO", "topics": [], "archived": false, "language": "" } },
  "lastScanAt": "ISO|null"
}
```
`threads.json`:
```jsonc
{ "threads": [
  { "kind": "picks|build", "threadId": "…", "sentMessageIds": ["…"], "handledMessageIds": [], "sentAt": "YYYY-MM-DD", "expiresAt": "YYYY-MM-DD", "open": true,
    "items": [{ "n": 1, "repo": "…" }],                       // picks
    "repos": ["…"], "pr": "URL", "branch": "manager/add-…" }  // build
] }
```
Status flow: `pending` → (reply `add`) `approved` → (reply `ship`, merged) `included`; `pending` → (reply `reject`, or `drop` at ship review) `ignored`; `hold` keeps `pending` with `holdUntil`.

`linkedin/inbox/*.pdf` (optional drop), `linkedin/last.json` (last parsed profile), `runs/<date>.json` (weekly report), `runs/replies-<date>.json` (reply routine log).
