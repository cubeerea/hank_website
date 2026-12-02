// Email decisions for the portfolio manager.
// Parses replies to the weekly email ("1 add, 2 reject, 3 hold") and to the
// "ready to ship" email ("ship", "drop <repo>", or free-text feedback), and applies
// them to curation.json. Everything except main() is pure: no I/O, no clock.
import { readFile, writeFile, rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const HOLD_DAYS = 28;

const ACTIONS = {
  add: ['add', 'yes', 'include', 'accept', 'approve', 'approved', 'y'],
  reject: ['reject', 'rejected', 'no', 'ignore', 'skip', 'n'],
  hold: ['hold', 'later', 'wait', 'snooze', 'not yet'],
};
const SHIP_WORDS = ['ship', 'ship it', 'merge', 'publish', 'go', 'lgtm'];
const DROP_WORDS = ['drop', 'remove', 'cancel'];

// Keeps only the new text of a reply: cuts the quoted original and the signature.
export function stripQuoted(text) {
  const out = [];
  for (const line of String(text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const t = line.trim();
    if (/^on .+wrote:?$/i.test(t) || /^-{2,}\s*original message/i.test(t) || /^from:\s/i.test(t)) break;
    if (t === '--' || t === '-- ') break;
    if (t.startsWith('>')) continue;
    out.push(line);
  }
  return out.join('\n').trim();
}

export function slugify(repo) {
  return String(repo).toLowerCase().replace(/[^a-z-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'project';
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findAction(clause) {
  const hits = new Set();
  for (const [action, words] of Object.entries(ACTIONS)) {
    for (const w of words) {
      if (new RegExp(`(^|[^a-z0-9-])${escapeRe(w)}([^a-z0-9-]|$)`, 'i').test(clause)) hits.add(action);
    }
  }
  return [...hits];
}

// items: [{ n: 1, repo: "x" }, ...] exactly as listed in the email.
// Returns { decisions: [{ n, repo, action }], unknown: [text], conflicts: [repo] }.
export function parseDigestReply(text, items) {
  const body = stripQuoted(text);
  const byN = new Map(items.map((it) => [it.n, it]));
  const byRepo = new Map(items.map((it) => [it.repo.toLowerCase(), it]));
  const chosen = new Map(); // repo -> { item, actions:Set }
  const unknown = [];
  const restActions = []; // "hold everything else": resolved after every named item is known
  let carry = null;

  const clauses = body.split(/\n|,|;|(?<![\w-])and(?![\w-])|&/i).map((c) => c.trim()).filter(Boolean);
  for (const clause of clauses) {
    const lc = clause.toLowerCase();
    const refs = [];
    let bad = false;

    // Repo names first, then remove them so digits inside names are not read as numbers.
    let rest = lc;
    for (const [name, it] of [...byRepo.entries()].sort((a, b) => b[0].length - a[0].length)) {
      const re = new RegExp(`(^|[^a-z0-9-])${escapeRe(name)}([^a-z0-9-]|$)`);
      if (re.test(rest)) { refs.push(it); rest = rest.replace(re, ' '); }
    }
    const restRe = /\b(everything else|everything other|all (?:the )?others?|all (?:the )?rest|the rest|rest of (?:them|it)|others|other ones|remaining|all remaining)\b/;
    const isRest = restRe.test(rest);
    if (isRest) rest = rest.replace(restRe, ' ');
    const all = !isRest && /\b(all|everything|every one)\b/.test(rest);
    for (const m of rest.matchAll(/(?:^|[^a-z0-9])#?(\d{1,3})(?=$|[^a-z0-9])/g)) {
      const it = byN.get(Number(m[1]));
      if (it) refs.push(it); else bad = true;
    }
    if (all) refs.push(...items);

    const acts = findAction(rest);
    let action = null;
    if (acts.length === 1) action = acts[0];
    else if (acts.length === 0 && refs.length && carry) action = carry;

    if (isRest) {
      if (acts.length === 1 && refs.length === 0 && !bad) restActions.push(acts[0]);
      else unknown.push(clause);
      continue;
    }
    if (refs.length === 0 && acts.length === 0) continue; // greetings, "thanks", etc.
    if (bad || !action || refs.length === 0 || acts.length > 1) { unknown.push(clause); continue; }
    carry = action;
    for (const it of refs) {
      const e = chosen.get(it.repo) ?? { item: it, actions: new Set() };
      e.actions.add(action);
      chosen.set(it.repo, e);
    }
  }

  if (restActions.length > 1) unknown.push(`two answers for "the rest": ${restActions.join(', ')}`);
  else if (restActions.length === 1) {
    for (const it of items) {
      if (!chosen.has(it.repo)) chosen.set(it.repo, { item: it, actions: new Set([restActions[0]]) });
    }
  }

  const decisions = [];
  const conflicts = [];
  for (const { item, actions } of chosen.values()) {
    if (actions.size > 1) conflicts.push(item.repo);
    else decisions.push({ n: item.n, repo: item.repo, action: [...actions][0] });
  }
  decisions.sort((a, b) => a.n - b.n);
  return { decisions, unknown, conflicts };
}

// Reply to a "ready to ship" email. repos: the repos in that PR.
// Returns { ship, drops: [repo], feedback: string|null }. Any feedback blocks shipping in the same reply.
export function parseBuildReply(text, repos) {
  const body = stripQuoted(text);
  const drops = [];
  const feedbackLines = [];
  let ship = false;
  for (const raw of body.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const lc = line.toLowerCase().replace(/[.!]+$/, '').trim();
    if (SHIP_WORDS.includes(lc)) { ship = true; continue; }
    const drop = lc.match(new RegExp(`^(?:${DROP_WORDS.join('|')})\\s+(.+)$`));
    if (drop) {
      const hit = repos.find((r) => r.toLowerCase() === drop[1].trim());
      if (hit) { drops.push(hit); continue; }
    }
    if (/^(thanks|thank you|thx|cheers)\b/i.test(lc) && lc.length < 20) continue;
    feedbackLines.push(line);
  }
  const feedback = feedbackLines.length ? feedbackLines.join('\n') : null;
  return { ship: ship && !feedback && drops.length === 0, shipRequested: ship, drops, feedback };
}

export function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Applies digest decisions. Only entries that are still `pending` change; anything
// decided elsewhere in the meantime (e.g. via /portfolio-review) is skipped.
export function applyDecisions(curation, decisions, today) {
  if (!today) throw new TypeError('applyDecisions needs `today`');
  const next = structuredClone(curation);
  const applied = [];
  const skipped = [];
  for (const { repo, action } of decisions) {
    const cur = next.repos?.[repo];
    if (!cur || cur.status !== 'pending') {
      skipped.push({ repo, action, reason: cur ? `already ${cur.status}` : 'not in curation' });
      continue;
    }
    if (action === 'add') {
      next.repos[repo] = { status: 'approved', projectId: slugify(repo), offeredAt: cur.offeredAt, approvedAt: today, pr: null, ...(cur.summary ? { summary: cur.summary } : {}) };
    } else if (action === 'reject') {
      next.repos[repo] = { status: 'ignored', reason: 'rejected by email', decidedAt: today, offeredAt: cur.offeredAt };
    } else if (action === 'hold') {
      next.repos[repo] = { ...cur, holdUntil: addDays(today, HOLD_DAYS) };
    } else {
      skipped.push({ repo, action, reason: 'unknown action' });
      continue;
    }
    applied.push({ repo, action, ...(action === 'hold' ? { holdUntil: next.repos[repo].holdUntil } : {}) });
  }
  return { curation: next, applied, skipped };
}

// After the "ship" merge: approved -> included.
export function markShipped(curation, repos, today) {
  const next = structuredClone(curation);
  for (const repo of repos) {
    const cur = next.repos?.[repo];
    if (!cur || cur.status !== 'approved') throw new Error(`cannot ship "${repo}": status is ${cur?.status ?? 'missing'}`);
    const { pr, approvedAt, ...rest } = cur;
    next.repos[repo] = { ...rest, status: 'included', decidedAt: today };
  }
  return next;
}

// "drop <repo>" on a build: approved -> ignored.
export function markDropped(curation, repos, today) {
  const next = structuredClone(curation);
  for (const repo of repos) {
    const cur = next.repos?.[repo];
    if (!cur || cur.status !== 'approved') throw new Error(`cannot drop "${repo}": status is ${cur?.status ?? 'missing'}`);
    next.repos[repo] = { status: 'ignored', reason: 'dropped at ship review', decidedAt: today, offeredAt: cur.offeredAt };
  }
  return next;
}

// ---- CLI -------------------------------------------------------------------

function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const args = { cmd, write: false };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--write') args.write = true;
    else if (a.startsWith('--') && i + 1 < rest.length) args[a.slice(2)] = rest[++i];
    else throw new Error(`unknown argument ${a}`);
  }
  return args;
}

const readJson = async (p) => JSON.parse(await readFile(resolve(p), 'utf8'));
async function writeJson(p, v) {
  const tmp = `${resolve(p)}.tmp-${process.pid}`;
  await writeFile(tmp, JSON.stringify(v, null, 2) + '\n');
  await rename(tmp, resolve(p));
}
const need = (args, ...keys) => { for (const k of keys) if (!args[k]) throw new Error(`missing --${k}`); };
const list = (s) => String(s).split(',').map((x) => x.trim()).filter(Boolean);

const USAGE = `usage:
  decide.mjs digest --reply <file> --items <items.json> --curation <curation.json> --today YYYY-MM-DD [--write]
  decide.mjs build  --reply <file> --repos a,b
  decide.mjs ship   --repos a,b --curation <curation.json> --today YYYY-MM-DD [--write]
  decide.mjs drop   --repos a,b --curation <curation.json> --today YYYY-MM-DD [--write]`;

async function main(argv) {
  const args = parseArgs(argv);
  let out;
  if (args.cmd === 'digest') {
    need(args, 'reply', 'items', 'curation', 'today');
    const items = await readJson(args.items);
    const parsed = parseDigestReply(await readFile(resolve(args.reply), 'utf8'), items);
    const res = applyDecisions(await readJson(args.curation), parsed.decisions, args.today);
    if (args.write) await writeJson(args.curation, res.curation);
    out = { applied: res.applied, skipped: res.skipped, unknown: parsed.unknown, conflicts: parsed.conflicts };
  } else if (args.cmd === 'build') {
    need(args, 'reply', 'repos');
    out = parseBuildReply(await readFile(resolve(args.reply), 'utf8'), list(args.repos));
  } else if (args.cmd === 'ship' || args.cmd === 'drop') {
    need(args, 'repos', 'curation', 'today');
    const fn = args.cmd === 'ship' ? markShipped : markDropped;
    const next = fn(await readJson(args.curation), list(args.repos), args.today);
    if (args.write) await writeJson(args.curation, next);
    out = { [args.cmd === 'ship' ? 'shipped' : 'dropped']: list(args.repos) };
  } else {
    throw new Error(USAGE);
  }
  console.log(JSON.stringify(out, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(`decide failed: ${err.message}`);
    process.exitCode = 1;
  });
}
