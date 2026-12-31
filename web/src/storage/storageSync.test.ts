import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearUserApiKey,
  getClientIdentityHeaders,
  getOrCreateDeviceId,
  setUserApiKey,
} from './deviceSync';
import {
  computeContentHash,
  deleteProjectRecord,
  listProjectRecords,
  saveProjectRecord,
} from './localVault';
import { buildSanitizedVaultPayload, mergeVaultRecords } from './driveSync';

test('deviceSync produces persistent device ID and attaches X-Device-Id + X-User-Api-Key headers', () => {
  const id1 = getOrCreateDeviceId();
  const id2 = getOrCreateDeviceId();
  assert.ok(id1.length > 8);
  assert.equal(id1, id2);

  clearUserApiKey();
  const baseHeaders = getClientIdentityHeaders();
  assert.equal(baseHeaders['X-Device-Id'], id1);
  assert.equal(baseHeaders['X-User-Api-Key'], undefined);

  setUserApiKey('AIza_test_byok_key');
  const byokHeaders = getClientIdentityHeaders();
  assert.equal(byokHeaders['X-Device-Id'], id1);
  assert.equal(byokHeaders['X-User-Api-Key'], 'AIza_test_byok_key');

  clearUserApiKey();
});

test('localVault CRUD works deterministically with fallback storage and content hashing', async () => {
  const rec = await saveProjectRecord('proj_alpha', { name: 'RC Filter', components: [1, 2] });
  assert.equal(rec.id, 'proj_alpha');
  assert.equal(rec.syncStatus, 'dirty');
  assert.ok(rec.contentHash.startsWith('fnv_'));

  const list = await listProjectRecords();
  assert.ok(list.some((item) => item.id === 'proj_alpha'));

  await deleteProjectRecord('proj_alpha');
  const afterDelete = await listProjectRecords();
  assert.equal(afterDelete.some((item) => item.id === 'proj_alpha'), false);
});

test('mergeVaultRecords deduplicates identical hashes and preserves conflicting copies cleanly', () => {
  const dataA = { id: 'p1', name: 'Amplifier', gain: 10 };
  const dataB = { id: 'p1', name: 'Amplifier', gain: 25 };
  const dataLocalOnly = { id: 'p2', name: 'Local Oscillator' };
  const dataRemoteOnly = { id: 'p3', name: 'Remote Buck Converter' };

  const res = mergeVaultRecords(
    [
      {
        id: 'p1',
        name: 'Amplifier',
        updatedAt: '2026-01-01T10:00:00.000Z',
        contentHash: computeContentHash(dataA),
        syncStatus: 'dirty',
        data: dataA,
      },
      {
        id: 'p2',
        name: 'Local Oscillator',
        updatedAt: '2026-01-01T09:00:00.000Z',
        contentHash: computeContentHash(dataLocalOnly),
        syncStatus: 'local',
        data: dataLocalOnly,
      },
      {
        id: 'p4',
        name: 'Same File',
        updatedAt: '2026-01-01T08:00:00.000Z',
        contentHash: computeContentHash({ ok: true }),
        syncStatus: 'dirty',
        data: { ok: true },
      },
    ],
    [
      {
        id: 'p1',
        name: 'Amplifier',
        updatedAt: '2026-01-01T12:00:00.000Z',
        contentHash: computeContentHash(dataB),
        syncStatus: 'synced',
        data: dataB,
      },
      {
        id: 'p3',
        name: 'Remote Buck Converter',
        updatedAt: '2026-01-01T11:00:00.000Z',
        contentHash: computeContentHash(dataRemoteOnly),
        syncStatus: 'synced',
        data: dataRemoteOnly,
      },
      {
        id: 'p4',
        name: 'Same File',
        updatedAt: '2026-01-01T08:00:00.000Z',
        contentHash: computeContentHash({ ok: true }),
        syncStatus: 'synced',
        data: { ok: true },
      },
    ]
  );

  assert.equal(res.conflictCount, 1);
  assert.equal(res.hasLocalChangesToPush, true);
  assert.ok(res.merged.some((r) => r.id === 'p1' && r.data.gain === 25));
  assert.ok(res.merged.some((r) => r.name === 'Amplifier (Local Conflict Copy)' && r.data.gain === 10));
  assert.ok(res.merged.some((r) => r.id === 'p2'));
  assert.ok(res.merged.some((r) => r.id === 'p3'));
  assert.equal(res.merged.filter((r) => r.id === 'p4').length, 1);
});

test('buildSanitizedVaultPayload strips BYOK keys from backed up records', () => {
  const payload = buildSanitizedVaultPayload(
    [
      {
        id: 'proj_secret_check',
        name: 'Check',
        updatedAt: '2026-01-01T00:00:00.000Z',
        contentHash: 'fnv_1',
        syncStatus: 'dirty',
        data: {
          name: 'Check',
          ssv_user_api_key: 'SECRET_SHOULD_STRIP',
          userApiKey: 'SECRET_SHOULD_STRIP',
        },
      },
    ],
    []
  );

  const dumped = JSON.stringify(payload);
  assert.equal(dumped.includes('SECRET_SHOULD_STRIP'), false);
});
