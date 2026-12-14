import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express from 'express';
import { HIDEABLE_TAB_IDS, type HideableTabId } from '../../lib/uiSettings.ts';
import {
  createHiddenTabGuard,
  hiddenTabForRequest,
  practiceStartBlockedByHiddenTabs,
} from './hiddenTabGuard.ts';

test('each hidden tab maps to the API behind its page', () => {
  const cases: Array<[string, string, HideableTabId]> = [
    ['GET', '/vocab/overview', 'vocabulary'],
    ['GET', '/vocab/dashboard', 'vocabulary'],
    ['POST', '/vocab/learn/start', 'vocabulary'],
    ['POST', '/vocab/sessions/5/answer', 'vocabulary'],
    ['DELETE', '/vocab/saved/9', 'vocabulary'],
    ['GET', '/rush/overview', 'rush'],
    ['POST', '/rush/start', 'rush'],
    ['POST', '/rush/12/answer', 'rush'],
    ['GET', '/exams', 'tests'],
    ['GET', '/exams/', 'tests'],
    ['POST', '/exams/3/start', 'tests'],
    ['POST', '/exams/attempts/7/answer', 'tests'],
    ['GET', '/exams/attempts/7/results', 'tests'],
    ['GET', '/account/skill-report', 'progress'],
    ['GET', '/question-bank/bookmarks', 'saved'],
    ['GET', '/question-bank/mistakes', 'saved'],
    ['GET', '/account/study-plan', 'planner'],
    ['PUT', '/account/study-plan', 'planner'],
    ['GET', '/account/referrals', 'referral'],
    ['POST', '/account/referrals/generate', 'referral'],
    ['GET', '/account/referrals/validate/ABC123', 'referral'],
    ['POST', '/payments/create', 'subscribe'],
    ['POST', '/account/billing/checkout', 'subscribe'],
    ['POST', '/account/billing/validate-discount', 'subscribe'],
    ['HEAD', '/rush/overview', 'rush'],
  ];
  for (const [method, path, tab] of cases) {
    assert.equal(hiddenTabForRequest(method, path), tab, `${method} ${path}`);
  }
});

test('shared, admin and payment-safety endpoints are never tied to a hidden tab', () => {
  const open: Array<[string, string]> = [
    // Admin vocabulary management stays available to administrators.
    ['GET', '/vocab/admin/words'],
    ['PATCH', '/vocab/admin/srs-settings'],
    ['GET', '/vocab/admin'],
    // Shared with the dashboard and FLASH.
    ['GET', '/question-bank/overview'],
    ['GET', '/question-bank/subject/math'],
    ['GET', '/question-bank/difficulty-counts'],
    ['GET', '/question-bank/daily'],
    ['POST', '/question-bank/daily/start'],
    ['GET', '/account/analytics'],
    ['GET', '/exams/availability'],
    // Bookmark toggles happen inside any practice session.
    ['POST', '/question-bank/bookmarks/5'],
    ['DELETE', '/question-bank/bookmarks/5'],
    // Existing payments and subscriptions must keep working.
    ['GET', '/payments/9/status'],
    ['POST', '/payments/9/reconcile'],
    ['GET', '/payments/history'],
    ['GET', '/account/billing'],
    ['POST', '/account/billing/cancel'],
    ['POST', '/account/billing/paymob/callback'],
    ['POST', '/subscriptions/cancel'],
    ['POST', '/webhooks/paymob'],
    // Claiming a code is part of sign-up.
    ['POST', '/account/referrals/claim'],
    // Look-alike prefixes must not match.
    ['GET', '/vocabulary'],
    ['GET', '/rushes'],
    ['GET', '/examsx'],
    ['GET', '/account/me'],
    ['GET', '/health'],
  ];
  for (const [method, path] of open) {
    assert.equal(hiddenTabForRequest(method, path), null, `${method} ${path}`);
  }
});

test('every hideable tab is enforced on the server somewhere', () => {
  const here = (f: string) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
  const guard = here('./hiddenTabGuard.ts');
  const grades = here('../routes/studentGrades.ts');
  for (const tab of HIDEABLE_TAB_IDS) {
    if (tab === 'student-grades') {
      // Checked inside its own routes (admins may still preview drafts).
      assert.match(grades, /getHiddenTabs\(\)\)\.includes\('student-grades'\)/);
      continue;
    }
    if (tab === 'question-bank') {
      assert.match(guard, /hiddenTabs\.includes\('question-bank'\)/);
      continue;
    }
    assert.ok(guard.includes(`tab: '${tab}'`), `no server rule for hidden tab "${tab}"`);
  }
});

test('the guard is mounted on /api before the routers, and practice start checks hidden tabs', () => {
  const server = fs.readFileSync(new URL('../../../server.ts', import.meta.url), 'utf8');
  const guardAt = server.indexOf("app.use('/api', createHiddenTabGuard({ getHiddenTabs }))");
  assert.ok(guardAt > 0, 'guard not mounted');
  for (const mount of ["app.use('/api/rush'", "app.use('/api/exams'", "app.use('/api/vocab'", "app.use('/api/account'", "app.use('/api/payments'", "app.use('/api/question-bank'"]) {
    const at = server.indexOf(mount);
    assert.ok(at > guardAt, `${mount} must come after the hidden-tab guard`);
  }
  const qb = fs.readFileSync(new URL('../routes/questionBank.ts', import.meta.url), 'utf8');
  const start = qb.indexOf("router.post('/practice/start'");
  const end = qb.indexOf('\nrouter.', start + 10);
  const body = qb.slice(start, end);
  assert.match(body, /practiceStartBlockedByHiddenTabs\([\s\S]*getHiddenTabs\(\)[\s\S]*sendFeatureHidden\(res, blockedTab\)/);
});

test('practice start: Question Bank hidden allows only saved, mistakes and retries', () => {
  const attempted = new Set([1, 2, 3]);
  const ctx = { hiddenTabs: ['question-bank'] as HideableTabId[], isAdmin: false, attemptedQuestionIds: attempted };
  assert.equal(practiceStartBlockedByHiddenTabs({ mode: 'dynamic' }, ctx), 'question-bank');
  assert.equal(practiceStartBlockedByHiddenTabs({ mode: 'all_topics' }, ctx), 'question-bank');
  assert.equal(practiceStartBlockedByHiddenTabs({ mode: 'custom' }, ctx), 'question-bank');
  assert.equal(practiceStartBlockedByHiddenTabs({ mode: 'custom', questionIds: [] }, ctx), 'question-bank');
  // A new, never-attempted question is Question Bank practice.
  assert.equal(practiceStartBlockedByHiddenTabs({ mode: 'custom', questionIds: [1, 99] }, ctx), 'question-bank');
  // Retrying missed questions from a daily or saved session keeps working.
  assert.equal(practiceStartBlockedByHiddenTabs({ mode: 'custom', questionIds: [1, 3] }, ctx), null);
  assert.equal(practiceStartBlockedByHiddenTabs({ mode: 'saved', questionIds: [50] }, ctx), null);
  assert.equal(practiceStartBlockedByHiddenTabs({ mode: 'mistakes' }, ctx), null);
  // Students cannot slip past by sending the admin-only approval filter.
  assert.equal(
    practiceStartBlockedByHiddenTabs({ mode: 'dynamic', approvalStatus: 'waiting_for_approval' }, ctx),
    'question-bank'
  );
  // Verified administrators using the Review Bank are not affected.
  assert.equal(
    practiceStartBlockedByHiddenTabs(
      { mode: 'dynamic', approvalStatus: 'waiting_for_approval' },
      { ...ctx, isAdmin: true }
    ),
    null
  );
});

test('practice start: Saved Questions hidden refuses saved and mistakes sessions only', () => {
  const ctx = { hiddenTabs: ['saved'] as HideableTabId[], isAdmin: false, attemptedQuestionIds: new Set<number>() };
  assert.equal(practiceStartBlockedByHiddenTabs({ mode: 'saved' }, ctx), 'saved');
  assert.equal(practiceStartBlockedByHiddenTabs({ mode: 'mistakes' }, ctx), 'saved');
  assert.equal(practiceStartBlockedByHiddenTabs({ mode: 'dynamic' }, ctx), null);
  assert.equal(practiceStartBlockedByHiddenTabs({ mode: 'custom', questionIds: [4] }, ctx), null);
  const none = { ...ctx, hiddenTabs: [] as HideableTabId[] };
  assert.equal(practiceStartBlockedByHiddenTabs({ mode: 'saved' }, none), null);
  assert.equal(practiceStartBlockedByHiddenTabs({ mode: 'dynamic' }, none), null);
});

async function withApp(
  hidden: HideableTabId[] | (() => Promise<HideableTabId[]>),
  fn: (base: string) => Promise<void>
) {
  const app = express();
  const getHiddenTabs = typeof hidden === 'function' ? hidden : async () => hidden;
  app.use('/api', createHiddenTabGuard({ getHiddenTabs }));
  app.all(/^\/api\/.*/, (_req, res) => res.json({ reached: true }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

test('guard returns 404 FEATURE_HIDDEN for a hidden tab and passes everything else', async () => {
  await withApp(['rush', 'vocabulary', 'subscribe'], async (base) => {
    const blocked = await fetch(`${base}/api/rush/start`, { method: 'POST' });
    assert.equal(blocked.status, 404);
    const body = (await blocked.json()) as { code: string; tab: string; error: string };
    assert.equal(body.code, 'FEATURE_HIDDEN');
    assert.equal(body.tab, 'rush');
    assert.equal(body.error, 'FLASH is currently unavailable.');
    assert.equal(blocked.headers.get('cache-control'), 'no-store');

    assert.equal((await fetch(`${base}/api/vocab/words`)).status, 404);
    assert.equal((await fetch(`${base}/api/payments/create`, { method: 'POST' })).status, 404);

    // Admin vocabulary tools, other tabs and payment status keep working.
    assert.equal((await fetch(`${base}/api/vocab/admin/words`)).status, 200);
    assert.equal((await fetch(`${base}/api/exams`)).status, 200);
    assert.equal((await fetch(`${base}/api/payments/4/status`)).status, 200);
    assert.equal((await fetch(`${base}/api/account/me`)).status, 200);
  });
});

test('guard passes when nothing is hidden or the setting cannot be read', async () => {
  await withApp([], async (base) => {
    assert.equal((await fetch(`${base}/api/rush/overview`)).status, 200);
  });
  await withApp(
    async () => {
      throw new Error('db down');
    },
    async (base) => {
      const orig = console.error;
      console.error = () => {};
      try {
        assert.equal((await fetch(`${base}/api/rush/overview`)).status, 200);
      } finally {
        console.error = orig;
      }
    }
  );
});
