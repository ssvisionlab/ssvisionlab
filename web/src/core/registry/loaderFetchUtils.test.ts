import test from 'node:test';
import assert from 'node:assert/strict';
import { AsyncValueCache, fetchWithRetry, runWithConcurrency } from './loaderFetchUtils';

test('fetchWithRetry retries 429 and 503 responses and succeeds once recovered', async () => {
  const responses = [
    new Response('rate exceeded', { status: 429, headers: { 'retry-after': '0' } }),
    new Response('unavailable', { status: 503 }),
    new Response('{"ok":true}', { status: 200 }),
  ];
  let calls = 0;
  const slept: number[] = [];

  const res = await fetchWithRetry(
    '/component-library/sequential/register_4bit/manifest.json',
    async () => responses[calls++],
    {
      maxRetries: 3,
      baseDelayMs: 100,
      sleep: async (ms) => {
        slept.push(ms);
      },
      random: () => 0,
    }
  );

  assert.equal(res.status, 200);
  assert.equal(calls, 3);
  assert.deepEqual(slept, [0, 200]);
});

test('fetchWithRetry does not retry non-retryable 404 responses', async () => {
  let calls = 0;
  const res = await fetchWithRetry(
    '/component-library/missing.json',
    async () => {
      calls++;
      return new Response('not found', { status: 404 });
    },
    { maxRetries: 3, sleep: async () => {} }
  );
  assert.equal(res.status, 404);
  assert.equal(calls, 1);
});

test('runWithConcurrency caps concurrent executions and preserves result ordering', async () => {
  let active = 0;
  let maxActive = 0;
  const results = await runWithConcurrency([10, 20, 30, 40, 50], 2, async (value) => {
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 5));
    active--;
    return value * 2;
  });

  assert.ok(maxActive <= 2);
  assert.deepEqual(results, [20, 40, 60, 80, 100]);
});

test('AsyncValueCache deduplicates concurrent loads and clears failed entries', async () => {
  const cache = new AsyncValueCache<string>();
  let calls = 0;

  const [a, b] = await Promise.all([
    cache.getOrLoad('k1', async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 10));
      return 'value1';
    }),
    cache.getOrLoad('k1', async () => {
      calls++;
      return 'value2';
    }),
  ]);
  assert.equal(a, 'value1');
  assert.equal(b, 'value1');
  assert.equal(calls, 1);

  await assert.rejects(() =>
    cache.getOrLoad('bad', async () => {
      throw new Error('boom');
    })
  );
  assert.equal(cache.has('bad'), false);
});
