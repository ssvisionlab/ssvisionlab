import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCleanApiError,
  isHtmlOrCloudflareChallenge,
  isKernelUnavailableError,
  KernelUnavailableError,
} from './apiError';

test('formatCleanApiError sanitizes HTTP 429 Too Many Requests without HTML noise', () => {
  const res = formatCleanApiError(429, 'Too Many Requests', 'Too Many Requests\n', 'text/plain');
  assert.equal(res.isRateLimited, true);
  assert.equal(res.isOffline, true);
  assert.match(res.message, /429/);
});

test('formatCleanApiError sanitizes Cloudflare Just a moment HTML challenge page', () => {
  const cloudflareHtml =
    '<!DOCTYPE html><html lang="en-US"><head><title>Just a moment...</title></head><body><script>window._cf_chl_opt = {cZone: "ssvisionlab.onrender.com"};</script></body></html>';
  assert.equal(isHtmlOrCloudflareChallenge(cloudflareHtml, 'text/html'), true);

  const res = formatCleanApiError(403, 'Forbidden', cloudflareHtml, 'text/html');
  assert.equal(res.isChallenge, true);
  assert.equal(res.isOffline, true);
  assert.equal(res.message.includes('<!DOCTYPE'), false);
  assert.equal(res.message.includes('_cf_chl_opt'), false);
  assert.match(res.message, /Cloudflare/i);
});

test('formatCleanApiError extracts JSON error fields cleanly and flags KernelUnavailableError', () => {
  const jsonRes = formatCleanApiError(400, 'Bad Request', JSON.stringify({ error: 'Invalid topModule name' }), 'application/json');
  assert.equal(jsonRes.message, 'Invalid topModule name');
  assert.equal(jsonRes.isOffline, false);

  const offlineErr = new KernelUnavailableError('Engineering Kernel Offline (Remote server rate-limited)', {
    status: 429,
    isRateLimited: true,
    isOffline: true,
  });
  assert.equal(isKernelUnavailableError(offlineErr), true);
  assert.equal(isKernelUnavailableError(new Error('Syntax error in file')), false);
});
