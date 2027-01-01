import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WS_URL,
  appendProjectIdToWsUrl,
  authenticatedWebSocketProtocols,
  getReconnectDelayMs,
  resolveBackendWebSocketUrl,
  resolveWebSocketUrl,
  shouldAutoConnectWebSocket,
} from './wsConfig';

test('resolveWebSocketUrl prioritizes explicit URL over env, storage, and location', () => {
  const url = resolveWebSocketUrl({
    explicitUrl: 'wss://explicit.example.com/ws',
    envUrl: 'wss://env.example.com/ws',
    storedUrl: 'wss://stored.example.com/ws',
    location: { protocol: 'http:', host: 'localhost:3000' },
  });
  assert.equal(url, 'wss://explicit.example.com/ws');
});

test('resolveWebSocketUrl normalizes http and https origins to ws and wss with /ws path', () => {
  assert.equal(
    resolveWebSocketUrl({ explicitUrl: 'https://kernel.example.com' }),
    'wss://kernel.example.com/ws'
  );
  assert.equal(
    resolveWebSocketUrl({ envUrl: 'http://localhost:8080/' }),
    'ws://localhost:8080/ws'
  );
  assert.equal(
    resolveWebSocketUrl({ storedUrl: 'https://kernel.example.com/custom-ws' }),
    'wss://kernel.example.com/custom-ws'
  );
});

test('resolveWebSocketUrl falls back to DEFAULT_WS_URL when no explicit config exists', () => {
  assert.equal(
    resolveWebSocketUrl({
      explicitUrl: '   ',
      envUrl: '',
      storedUrl: null,
      location: { protocol: 'https:', host: 'app.example.com' },
    }),
    DEFAULT_WS_URL
  );
  assert.equal(
    resolveWebSocketUrl({
      envUrl: 'https://ssvisionlab-46026.web.app',
      location: { protocol: 'http:', host: 'localhost:3000' },
    }),
    DEFAULT_WS_URL
  );
  assert.equal(
    resolveWebSocketUrl({
      location: null,
    }),
    ''
  );
});

test('shouldAutoConnectWebSocket only enables auto-connect when a WS endpoint is configured', () => {
  assert.equal(shouldAutoConnectWebSocket({}), false);
  assert.equal(
    shouldAutoConnectWebSocket({ explicitUrl: '  ', envUrl: '', storedUrl: null }),
    false
  );
  assert.equal(
    shouldAutoConnectWebSocket({ envUrl: 'wss://kernel.example.com/ws' }),
    true
  );
  assert.equal(
    shouldAutoConnectWebSocket({ storedUrl: 'ws://localhost:8080/ws' }),
    true
  );
  assert.equal(
    shouldAutoConnectWebSocket({ envUrl: 'https://ssvisionlab-46026.web.app' }),
    false
  );
});

test('getReconnectDelayMs applies capped exponential backoff', () => {
  assert.equal(getReconnectDelayMs(1, 3000, 30000), 3000);
  assert.equal(getReconnectDelayMs(2, 3000, 30000), 6000);
  assert.equal(getReconnectDelayMs(3, 3000, 30000), 12000);
  assert.equal(getReconnectDelayMs(4, 3000, 30000), 24000);
  assert.equal(getReconnectDelayMs(5, 3000, 30000), 30000);
});

test('authenticatedWebSocketProtocols uses the server auth subprotocol and requires a token', () => {
  assert.deepEqual(authenticatedWebSocketProtocols('  jwt-token  '), ['ek-auth', 'jwt-token']);
  assert.throws(() => authenticatedWebSocketProtocols(' '), /ID token is required/);
});

test('resolveBackendWebSocketUrl defaults to wss://ssvisionlab.onrender.com/ws and attaches ?projectId=', () => {
  assert.equal(resolveBackendWebSocketUrl(), DEFAULT_WS_URL);
  assert.equal(
    resolveBackendWebSocketUrl({ projectId: 'backend_proj_42' }),
    'wss://ssvisionlab.onrender.com/ws?projectId=backend_proj_42'
  );
  assert.equal(
    resolveBackendWebSocketUrl({
      envUrl: 'wss://override.example.com/ws',
      projectId: 'proj/with spaces',
    }),
    'wss://override.example.com/ws?projectId=proj%2Fwith+spaces'
  );
});

test('appendProjectIdToWsUrl replaces existing projectId cleanly and preserves extra query params', () => {
  assert.equal(
    appendProjectIdToWsUrl('wss://ssvisionlab.onrender.com/ws?token=abc&projectId=old', 'new_123'),
    'wss://ssvisionlab.onrender.com/ws?token=abc&projectId=new_123'
  );
});

test('resolveBackendWebSocketUrl ignores static Firebase Hosting frontend URL in envUrl', () => {
  assert.equal(
    resolveBackendWebSocketUrl({
      envUrl: 'https://ssvisionlab-46026.web.app',
      projectId: 'proj_7',
    }),
    'wss://ssvisionlab.onrender.com/ws?projectId=proj_7'
  );
});
