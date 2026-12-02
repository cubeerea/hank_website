import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  stripQuoted, parseDigestReply, parseBuildReply, applyDecisions, markShipped, markDropped, slugify, addDays,
} from './decide.mjs';

const ITEMS = [
  { n: 1, repo: 'sample-graph-tool' },
  { n: 2, repo: 'lab-notes' },
  { n: 3, repo: 'web3-and-more' },
];
const acts = (r) => r.decisions.map((d) => `${d.n}:${d.action}`);

test('stripQuoted drops the quoted original and signature', () => {
  const t = '1 add\n2 reject\n\nOn Sun, Dec 6, 2026 at 9:00 AM Portfolio <x@y.com> wrote:\n> 1. sample-graph-tool\n> 2. lab-notes';
  assert.equal(stripQuoted(t), '1 add\n2 reject');
  assert.equal(stripQuoted('ship\n-- \nHank'), 'ship');
  assert.equal(stripQuoted('> quoted only\nadd 1'), 'add 1');
});

test('number-then-action, one per line or comma separated', () => {
  assert.deepEqual(acts(parseDigestReply('1 add, 2 reject, 3 hold', ITEMS)), ['1:add', '2:reject', '3:hold']);
  assert.deepEqual(acts(parseDigestReply('1: yes\n2 - no\n3 later', ITEMS)), ['1:add', '2:reject', '3:hold']);
});

test('action-then-numbers, with carry-over to bare numbers', () => {
  assert.deepEqual(acts(parseDigestReply('add 1, 3', ITEMS)), ['1:add', '3:add']);
  assert.deepEqual(acts(parseDigestReply('add 1 and 2; hold 3', ITEMS)), ['1:add', '2:add', '3:hold']);
});

test('repo names work, including names with digits or "and"', () => {
  assert.deepEqual(acts(parseDigestReply('reject lab-notes\nadd web3-and-more', ITEMS)), ['2:reject', '3:add']);
});

test('"all" applies to every listed item', () => {
  assert.deepEqual(acts(parseDigestReply('hold all', ITEMS)), ['1:hold', '2:hold', '3:hold']);
});

test('unknown numbers and unreadable clauses are reported, not guessed', () => {
  const r = parseDigestReply('add 7\n2 maybe\nthanks!', ITEMS);
  assert.deepEqual(r.decisions, []);
  assert.deepEqual(r.unknown, ['add 7', '2 maybe']);
});

test('the same item with two different actions is a conflict and is not applied', () => {
  const r = parseDigestReply('1 add\n1 reject\n2 add', ITEMS);
  assert.deepEqual(acts(r), ['2:add']);
  assert.deepEqual(r.conflicts, ['sample-graph-tool']);
});

test('an empty or greeting-only reply changes nothing', () => {
  const r = parseDigestReply('Thanks!\n\nOn Sun wrote:\n> 1 add', ITEMS);
  assert.deepEqual(r, { decisions: [], unknown: [], conflicts: [] });
});

test('build reply: ship, drop, feedback', () => {
  assert.deepEqual(parseBuildReply('Ship it!', ['a']), { ship: true, shipRequested: true, drops: [], feedback: null });
  assert.deepEqual(parseBuildReply('drop a', ['a', 'b']), { ship: false, shipRequested: false, drops: ['a'], feedback: null });
  const fb = parseBuildReply('shorten the desc\nship', ['a']);
  assert.equal(fb.ship, false, 'feedback blocks shipping in the same reply');
  assert.equal(fb.shipRequested, true);
  assert.equal(fb.feedback, 'shorten the desc');
});

const cur = () => ({
  owner: 'cubeerea',
  repos: {
    'sample-graph-tool': { status: 'pending', offeredAt: '2026-11-01', summary: 'Builds a graph.' },
    'lab-notes': { status: 'pending', offeredAt: '2026-11-01' },
    'web3-and-more': { status: 'pending', offeredAt: '2026-11-08', holdUntil: '2026-11-01' },
    done: { status: 'included', projectId: 'done', decidedAt: '2026-10-01' },
  },
  snapshot: {},
  lastScanAt: null,
});

test('applyDecisions: add -> approved, reject -> ignored, hold -> +28 days', () => {
  const input = cur();
  const { curation, applied, skipped } = applyDecisions(input, [
    { repo: 'sample-graph-tool', action: 'add' },
    { repo: 'lab-notes', action: 'reject' },
    { repo: 'web3-and-more', action: 'hold' },
  ], '2026-12-06');
  assert.deepEqual(curation.repos['sample-graph-tool'], {
    status: 'approved', projectId: 'sample-graph-tool', offeredAt: '2026-11-01', approvedAt: '2026-12-06', pr: null, summary: 'Builds a graph.',
  });
  assert.deepEqual(curation.repos['lab-notes'], { status: 'ignored', reason: 'rejected by email', decidedAt: '2026-12-06', offeredAt: '2026-11-01' });
  assert.equal(curation.repos['web3-and-more'].holdUntil, '2027-01-03');
  assert.equal(curation.repos['web3-and-more'].status, 'pending');
  assert.equal(applied.length, 3);
  assert.deepEqual(skipped, []);
  assert.deepEqual(input, cur(), 'input not mutated');
});

test('applyDecisions never touches repos that are no longer pending', () => {
  const { curation, skipped } = applyDecisions(cur(), [{ repo: 'done', action: 'reject' }, { repo: 'ghost', action: 'add' }], '2026-12-06');
  assert.deepEqual(curation.repos.done, cur().repos.done);
  assert.deepEqual(skipped.map((s) => s.reason), ['already included', 'not in curation']);
});

test('ship and drop only move approved repos', () => {
  const { curation } = applyDecisions(cur(), [{ repo: 'sample-graph-tool', action: 'add' }, { repo: 'lab-notes', action: 'add' }], '2026-12-06');
  const shipped = markShipped(curation, ['sample-graph-tool'], '2026-12-08');
  assert.deepEqual(shipped.repos['sample-graph-tool'], {
    status: 'included', projectId: 'sample-graph-tool', offeredAt: '2026-11-01', summary: 'Builds a graph.', decidedAt: '2026-12-08',
  });
  const dropped = markDropped(curation, ['lab-notes'], '2026-12-08');
  assert.equal(dropped.repos['lab-notes'].status, 'ignored');
  assert.throws(() => markShipped(cur(), ['lab-notes'], '2026-12-08'));
  assert.throws(() => markDropped(cur(), ['done'], '2026-12-08'));
});

test('helpers', () => {
  assert.equal(slugify('My_Repo.v2'), 'my-repo-v');
  assert.equal(addDays('2026-12-30', 28), '2027-01-27');
});

test('"everything else" / "the rest" means the items not named elsewhere in the reply', () => {
  const r = parseDigestReply('reject lab-notes\nhold everything else', ITEMS);
  assert.deepEqual(acts(r), ['1:hold', '2:reject', '3:hold']);
  assert.deepEqual(r.conflicts, []);
  // order does not matter
  assert.deepEqual(acts(parseDigestReply('the rest hold, 1 add', ITEMS)), ['1:add', '2:hold', '3:hold']);
  assert.deepEqual(acts(parseDigestReply('reject others\nadd 2', ITEMS)), ['1:reject', '2:add', '3:reject']);
});

test('two different actions for "the rest" are reported, not guessed', () => {
  const r = parseDigestReply('1 add\nhold the rest\nreject everything else', ITEMS);
  assert.deepEqual(acts(r), ['1:add']);
  assert.equal(r.unknown.length, 1);
});
