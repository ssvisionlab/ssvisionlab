import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_API_BASE_URL, resolveApiBaseUrl } from './apiConfig';

test('resolveApiBaseUrl defaults to https://ssvisionlab.onrender.com', () => {
  assert.equal(resolveApiBaseUrl(), DEFAULT_API_BASE_URL);
  assert.equal(resolveApiBaseUrl({ explicitUrl: '   ', envUrl: '' }), 'https://ssvisionlab.onrender.com');
});

test('resolveApiBaseUrl prioritizes explicit URL over VITE_API_URL override and strips trailing slashes', () => {
  assert.equal(
    resolveApiBaseUrl({
      explicitUrl: 'https://custom.example.com///',
      envUrl: 'https://env.example.com/',
    }),
    'https://custom.example.com'
  );
  assert.equal(
    resolveApiBaseUrl({
      envUrl: 'https://override.example.com/',
    }),
    'https://override.example.com'
  );
});

test('resolveApiBaseUrl ignores static Firebase Hosting frontend URL in envUrl', () => {
  assert.equal(
    resolveApiBaseUrl({ envUrl: 'https://ssvisionlab-46026.web.app' }),
    'https://ssvisionlab.onrender.com'
  );
  assert.equal(
    resolveApiBaseUrl({ envUrl: 'https://ssvisionlab-46026.firebaseapp.com/' }),
    'https://ssvisionlab.onrender.com'
  );
});

test('resolveApiBaseUrl uses same-origin proxy on localhost and AI Studio preview hosts', () => {
  assert.equal(
    resolveApiBaseUrl({ location: { hostname: 'localhost' } }),
    ''
  );
  assert.equal(
    resolveApiBaseUrl({ location: { hostname: 'ais-dev-example.asia-east1.run.app' } }),
    ''
  );
  assert.equal(
    resolveApiBaseUrl({ location: { hostname: 'ssvisionlab-46026.web.app' } }),
    'https://ssvisionlab.onrender.com'
  );
  assert.equal(
    resolveApiBaseUrl({
      explicitUrl: 'https://override.example.com',
      location: { hostname: 'localhost' },
    }),
    'https://override.example.com'
  );
});

test('isProtectedApiEndpoint marks health, tools, and catalog reads public', async () => {
  const { isProtectedApiEndpoint } = await import('./apiConfig');
  assert.equal(isProtectedApiEndpoint('/api/v1/health'), false);
  assert.equal(isProtectedApiEndpoint('/api/v1/tools'), false);
  assert.equal(isProtectedApiEndpoint('/api/v1/tools?check=1'), false);
  assert.equal(isProtectedApiEndpoint('/api/catalog'), false);
  assert.equal(isProtectedApiEndpoint('/api/catalog/sn74hc04/internals'), false);
  assert.equal(isProtectedApiEndpoint('/api/custom-ics/owned_ic/internals'), true);
  assert.equal(isProtectedApiEndpoint('/api/v1/project/save'), true);
  assert.equal(isProtectedApiEndpoint('/api/v1/project/create'), true);
  assert.equal(isProtectedApiEndpoint('/api/v1/project/list'), true);
  assert.equal(isProtectedApiEndpoint('/api/v1/compile'), true);
  assert.equal(isProtectedApiEndpoint('/api/v1/simulate'), true);
  assert.equal(isProtectedApiEndpoint('api/v1/job/123'), true);
});
