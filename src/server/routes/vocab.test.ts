import assert from 'node:assert/strict';
import http from 'node:http';
import test, { after, before } from 'node:test';
import express from 'express';
import vocabRoutes from './vocab.ts';

interface RouteLayer {
  route?: {
    path: string;
    methods: Record<string, boolean>;
  };
}

function collectRegisteredRoutes() {
  const stack = (vocabRoutes as unknown as { stack: RouteLayer[] }).stack ?? [];
  const entries: Array<{ method: string; path: string }> = [];
  for (const layer of stack) {
    if (!layer.route) continue;
    for (const [method, enabled] of Object.entries(layer.route.methods)) {
      if (enabled) {
        entries.push({ method: method.toUpperCase(), path: layer.route.path });
      }
    }
  }
  return entries;
}

let server: http.Server | null = null;
let baseUrl = '';

before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/vocab', vocabRoutes);
  const srv = await new Promise<http.Server>((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  server = srv;
  const addr = srv.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
});

test('vocab router exposes all required learning/practice/SRS/matching/collection/admin routes', () => {
  const routes = collectRegisteredRoutes();
  const has = (method: string, path: string) =>
    routes.some((r) => r.method === method && r.path === path);

  assert.ok(has('GET', '/overview'));
  assert.ok(has('GET', '/dashboard'));
  assert.ok(has('PATCH', '/settings'));
  assert.ok(has('GET', '/words'));
  assert.ok(has('POST', '/learn/start'));
  assert.ok(has('GET', '/learn/:sessionId'));
  assert.ok(has('PATCH', '/learn/:sessionId/progress'));
  assert.ok(has('POST', '/practice/start'));
  assert.ok(has('GET', '/practice/:sessionId'));
  assert.ok(has('POST', '/sessions/:sessionId/answer'));
  assert.ok(has('GET', '/flashcards'));
  assert.ok(has('POST', '/flashcards/:wordId/rate'));
  assert.ok(has('POST', '/matching/start'));
  assert.ok(has('POST', '/matching/complete'));
  assert.ok(has('GET', '/matching/history'));
  assert.ok(has('GET', '/collections'));
  assert.ok(has('POST', '/collections'));
  assert.ok(has('PATCH', '/collections/:id'));
  assert.ok(has('DELETE', '/collections/:id'));
  assert.ok(has('POST', '/saved'));
  assert.ok(has('DELETE', '/saved/:wordId'));
  assert.ok(has('GET', '/progress'));
  assert.ok(has('GET', '/admin/srs-settings'));
  assert.ok(has('PATCH', '/admin/srs-settings'));
  assert.ok(has('GET', '/admin/words'));
  assert.ok(has('GET', '/admin/words/:wordId'));
  assert.ok(has('POST', '/admin/words'));
  assert.ok(has('PATCH', '/admin/words/reorder'));
  assert.ok(has('PATCH', '/admin/words/:wordId'));
  assert.ok(has('DELETE', '/admin/words/:wordId'));
  assert.ok(has('POST', '/admin/words/import'));
  assert.ok(has('PATCH', '/admin/questions/:questionId'));
});

test('vocab router strictly prohibits student word upload/creation and any tts/audio routes', () => {
  const routes = collectRegisteredRoutes();
  const forbidden = routes.filter((r) => {
    const isAdminRoute = r.path.startsWith('/admin/');
    if (r.path.includes('tts') || r.path.includes('audio')) return true;
    if (!isAdminRoute) {
      return (
        (r.path === '/words' && r.method !== 'GET') ||
        r.path.includes('upload') ||
        r.path.includes('import')
      );
    }
    return false;
  });
  assert.deepEqual(forbidden, []);
});

test('authenticated and admin vocabulary routes reject unauthenticated callers with 401', async () => {
  const checks: Array<{ method: string; path: string; body?: unknown }> = [
    { method: 'GET', path: '/api/vocab/dashboard' },
    { method: 'POST', path: '/api/vocab/learn/start', body: {} },
    { method: 'POST', path: '/api/vocab/practice/start', body: { quizMode: 'definition' } },
    { method: 'GET', path: '/api/vocab/flashcards' },
    { method: 'POST', path: '/api/vocab/flashcards/1/rate', body: { rating: 'good' } },
    { method: 'POST', path: '/api/vocab/matching/start', body: { matchType: 'definition' } },
    { method: 'POST', path: '/api/vocab/collections', body: { name: 'My List' } },
    { method: 'POST', path: '/api/vocab/saved', body: { wordId: 1 } },
    { method: 'GET', path: '/api/vocab/progress' },
    { method: 'GET', path: '/api/vocab/admin/srs-settings' },
    { method: 'PATCH', path: '/api/vocab/admin/srs-settings', body: { againMinutes: 15 } },
    { method: 'GET', path: '/api/vocab/admin/words' },
    { method: 'GET', path: '/api/vocab/admin/words/1' },
    {
      method: 'POST',
      path: '/api/vocab/admin/words',
      body: {
        word: 'ubiquitous',
        partOfSpeech: 'adjective',
        definitionEn: 'present everywhere',
        exampleSentence: 'Sensors are ubiquitous in modern cars.',
      },
    },
    { method: 'PATCH', path: '/api/vocab/admin/words/reorder', body: { wordIds: [1] } },
    { method: 'PATCH', path: '/api/vocab/admin/words/1', body: { isPublished: false } },
    { method: 'DELETE', path: '/api/vocab/admin/words/1' },
    { method: 'POST', path: '/api/vocab/admin/words/import', body: { words: [] } },
    {
      method: 'PATCH',
      path: '/api/vocab/admin/questions/1',
      body: { promptText: 'Updated?', correctChoice: 'A', explanation: 'Updated explanation.' },
    },
  ];

  for (const c of checks) {
    const res = await fetch(`${baseUrl}${c.path}`, {
      method: c.method,
      headers: c.body ? { 'Content-Type': 'application/json' } : undefined,
      body: c.body ? JSON.stringify(c.body) : undefined,
    });
    assert.equal(res.status, 401, `Expected 401 on ${c.method} ${c.path}, got ${res.status}`);
  }
});
