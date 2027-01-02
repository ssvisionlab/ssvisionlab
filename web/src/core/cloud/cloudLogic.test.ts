import test from 'node:test';
import assert from 'node:assert/strict';
import { SessionProjectIdMap } from './sessionIdMap';
import {
  DRIVE_MANIFEST_FILENAME,
  DRIVE_ROOT_FOLDER_NAME,
  DRIVE_SCOPE,
  escapeDriveQueryValue,
  manifestToFPGAProject,
  parseAndValidateDriveManifest,
  projectToBackendFiles,
  serializeDriveManifest,
} from './driveManifest';
import { makeTemplateProject } from '../../ui/workspaces/fpga/workbenchHelpers';

test('SessionProjectIdMap isolates Drive folder IDs from backend project IDs', () => {
  const map = new SessionProjectIdMap();
  map.registerDriveFolder('1AbC_DriveFolderId');

  assert.equal(map.isDriveFolderId('1AbC_DriveFolderId'), true);
  assert.equal(map.isDriveFolderId('backend_99'), false);

  assert.throws(
    () => map.assertNotDriveProjectId('1AbC_DriveFolderId', 'POST /api/v1/compile'),
    /Refusing to send Google Drive folder ID/
  );
  assert.throws(
    () => map.setMapping('1AbC_DriveFolderId', '1AbC_DriveFolderId'),
    /Cannot map a Google Drive folder ID to itself/
  );
  assert.throws(
    () => map.resolveBackendProjectId('1AbC_DriveFolderId'),
    /active temporary backend session ID/
  );

  map.setMapping('1AbC_DriveFolderId', 'tmp_backend_42');
  assert.equal(map.getBackendId('1AbC_DriveFolderId'), 'tmp_backend_42');
  assert.equal(map.getDriveIdByBackendId('tmp_backend_42'), '1AbC_DriveFolderId');
  assert.equal(map.resolveBackendProjectId('1AbC_DriveFolderId'), 'tmp_backend_42');
  assert.equal(map.resolveBackendProjectId('guest_proj_7'), 'guest_proj_7');
  assert.doesNotThrow(() => map.assertNotDriveProjectId('tmp_backend_42', 'WS'));

  map.clear();
  assert.equal(map.isDriveFolderId('1AbC_DriveFolderId'), false);
  assert.equal(map.getBackendId('1AbC_DriveFolderId'), null);
});

test('driveManifest uses minimal drive.file scope and Engineering Karnal / project.json constants', () => {
  assert.equal(DRIVE_SCOPE, 'https://www.googleapis.com/auth/drive.file');
  assert.equal(DRIVE_ROOT_FOLDER_NAME, 'Engineering Karnal');
  assert.equal(DRIVE_MANIFEST_FILENAME, 'project.json');
});

test('driveManifest round-trips FPGAProject and keeps Drive folder ID as frontend identity', () => {
  const created = makeTemplateProject('ALU Demo', 'counter', 'fpga_local_1');
  const manifest = serializeDriveManifest(created.project, created.meta);
  const raw = JSON.stringify(manifest);

  const parsed = parseAndValidateDriveManifest(raw);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.manifest.name, 'ALU Demo');
  assert.ok(parsed.manifest.files.length >= 1);

  const restored = manifestToFPGAProject('drive_folder_xyz', parsed.manifest);
  assert.equal(restored.project.id, 'drive_folder_xyz');
  assert.equal(restored.project.name, 'ALU Demo');

  const backendFiles = projectToBackendFiles(restored.project);
  assert.ok(backendFiles.some((f) => f.path.endsWith('.v')));
});

test('parseAndValidateDriveManifest rejects invalid manifests cleanly', () => {
  assert.equal(parseAndValidateDriveManifest('{bad json').ok, false);
  assert.equal(parseAndValidateDriveManifest(JSON.stringify({ files: [] })).ok, false);
  assert.equal(parseAndValidateDriveManifest(JSON.stringify({ name: 'X', files: 'nope' })).ok, false);
});

test('escapeDriveQueryValue escapes backslashes and single quotes', () => {
  assert.equal(escapeDriveQueryValue("Bob's \\ FPGA"), "Bob\\'s \\\\ FPGA");
});

test('serializeWorkspaceDriveManifest round-trips circuit and microcontroller manifests', async () => {
  const { serializeWorkspaceDriveManifest } = await import('./driveManifest');

  const circuitManifest = serializeWorkspaceDriveManifest({
    workspaceType: 'circuit',
    name: 'RC Low Pass',
    circuitData: '{"version":"1.0.0","components":[]}',
  });
  const parsedCircuit = parseAndValidateDriveManifest(JSON.stringify(circuitManifest));
  assert.equal(parsedCircuit.ok, true);
  if (parsedCircuit.ok) {
    assert.equal(parsedCircuit.manifest.workspaceType, 'circuit');
    assert.equal(parsedCircuit.manifest.circuitData, '{"version":"1.0.0","components":[]}');
    assert.equal(parsedCircuit.manifest.meta.platform, 'Circuit Simulation');
  }

  const mcuManifest = serializeWorkspaceDriveManifest({
    workspaceType: 'microcontroller',
    name: 'Uno Blink Firmware',
    boardId: 'avr_atmega328p',
    circuitData: '{"version":"1.0.0","components":[]}',
    embeddedProject: { id: 'p1', name: 'Uno Blink Firmware', deviceId: 'avr_atmega328p' },
  });
  const parsedMcu = parseAndValidateDriveManifest(JSON.stringify(mcuManifest));
  assert.equal(parsedMcu.ok, true);
  if (parsedMcu.ok) {
    assert.equal(parsedMcu.manifest.workspaceType, 'microcontroller');
    assert.equal(parsedMcu.manifest.embeddedProject?.deviceId, 'avr_atmega328p');
    assert.equal(parsedMcu.manifest.meta.platform, 'Microcontroller');
  }

  // Legacy v1 manifests without workspaceType default to fpga
  const legacyParsed = parseAndValidateDriveManifest(
    JSON.stringify({ name: 'Legacy Design', files: [{ path: 'hdl/top.v', content: 'module top; endmodule' }] })
  );
  assert.equal(legacyParsed.ok, true);
  if (legacyParsed.ok) {
    assert.equal(legacyParsed.manifest.workspaceType, 'fpga');
  }
});

test('tokenCache persists valid tokens across reloads and rejects expired or mismatched uid tokens', async () => {
  const {
    clearDriveTokenFromStorage,
    readDriveTokenFromStorage,
    saveDriveTokenToStorage,
  } = await import('./tokenCache');

  const backing = new Map<string, string>();
  const memoryStore = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => {
      backing.set(k, v);
    },
    removeItem: (k: string) => {
      backing.delete(k);
    },
  };

  const t0 = 1_700_000_000_000;
  saveDriveTokenToStorage('tok_abc', 'user_1', 55 * 60 * 1000, t0, [memoryStore]);

  const restored = readDriveTokenFromStorage('user_1', t0 + 10 * 60 * 1000, [memoryStore]);
  assert.equal(restored?.accessToken, 'tok_abc');
  assert.equal(restored?.uid, 'user_1');

  // Expired token clears itself
  const expired = readDriveTokenFromStorage('user_1', t0 + 54 * 60 * 1000, [memoryStore]);
  assert.equal(expired, null);
  assert.equal(backing.size, 0);

  // Mismatched UID clears token immediately
  saveDriveTokenToStorage('tok_xyz', 'user_1', 55 * 60 * 1000, t0, [memoryStore]);
  const wrongUser = readDriveTokenFromStorage('user_2', t0 + 1000, [memoryStore]);
  assert.equal(wrongUser, null);
  assert.equal(backing.size, 0);

  // Explicit clear wipes token
  saveDriveTokenToStorage('tok_del', 'user_1', 55 * 60 * 1000, t0, [memoryStore]);
  clearDriveTokenFromStorage([memoryStore]);
  assert.equal(backing.size, 0);
});

test('session lifecycle markers distinguish explicit anonymous sessions and close Google tab while keeping auto-login', async () => {
  const {
    GOOGLE_TAB_MARKER_KEY,
    clearAnonymousTabMarkers,
    clearGoogleSessionState,
    isAnonymousTabActive,
    isExplicitAnonymousSession,
    markAnonymousTabActive,
    markGoogleTabActive,
    markGoogleTabClosed,
    readDriveTokenFromStorage,
    readGoogleAutoLoginState,
    saveDriveTokenToStorage,
    shouldTreatAnonymousSessionAsExplicit,
  } = await import('./tokenCache');

  const createStore = () => {
    const map = new Map<string, string>();
    return {
      map,
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    };
  };

  const sessionStore = createStore();
  const localStore = createStore();

  // Background anonymous API session is active in tab but not explicit in UI
  markAnonymousTabActive('anon_bg', false, sessionStore);
  assert.equal(isAnonymousTabActive('anon_bg', sessionStore), true);
  assert.equal(isExplicitAnonymousSession('anon_bg', sessionStore), false);
  assert.equal(shouldTreatAnonymousSessionAsExplicit('anon_bg', false, sessionStore), false);
  assert.equal(shouldTreatAnonymousSessionAsExplicit('anon_pending', true, sessionStore), true);

  // Explicit anonymous session marks both active and explicit
  markAnonymousTabActive('anon_ui', true, sessionStore);
  assert.equal(isAnonymousTabActive('anon_ui', sessionStore), true);
  assert.equal(isExplicitAnonymousSession('anon_ui', sessionStore), true);
  assert.equal(isAnonymousTabActive('anon_other', sessionStore), false);

  clearAnonymousTabMarkers(sessionStore);
  assert.equal(isAnonymousTabActive('anon_ui', sessionStore), false);
  assert.equal(isExplicitAnonymousSession('anon_ui', sessionStore), false);

  // Google account active -> website close clears tab marker & session token,
  // but keeps localStorage auto-login record + valid Drive token for reopen.
  const t0 = 1_700_000_000_000;
  saveDriveTokenToStorage('drive_tok', 'google_u1', 55 * 60 * 1000, t0, [sessionStore, localStore]);
  markGoogleTabActive('google_u1', t0, sessionStore, localStore);
  assert.equal(sessionStore.getItem(GOOGLE_TAB_MARKER_KEY), 'google_u1');
  assert.equal(readGoogleAutoLoginState(localStore)?.lastClosedAt, null);

  markGoogleTabClosed('google_u1', t0 + 5_000, sessionStore, localStore);
  assert.equal(sessionStore.getItem(GOOGLE_TAB_MARKER_KEY), null);
  assert.equal(readDriveTokenFromStorage('google_u1', t0 + 6_000, [sessionStore]), null);
  assert.equal(
    readDriveTokenFromStorage('google_u1', t0 + 6_000, [localStore])?.accessToken,
    'drive_tok'
  );
  assert.equal(readGoogleAutoLoginState(localStore)?.lastClosedAt, t0 + 5_000);

  // Explicit sign-out clears auto-login state completely
  clearGoogleSessionState(sessionStore, localStore);
  assert.equal(readGoogleAutoLoginState(localStore), null);
});

test('shouldFallbackToPkce triggers only for blocked/unsupported popups, never user cancellation', async () => {
  const { shouldFallbackToPkce } = await import('./tokenCache');

  assert.equal(shouldFallbackToPkce({ code: 'auth/popup-blocked' }), true);
  assert.equal(shouldFallbackToPkce({ code: 'auth/operation-not-supported-in-this-environment' }), true);
  assert.equal(shouldFallbackToPkce(new Error('Browser blocked the Google Sign-In pop-up.')), true);

  assert.equal(shouldFallbackToPkce({ code: 'auth/popup-closed-by-user' }), false);
  assert.equal(shouldFallbackToPkce({ code: 'auth/cancelled-popup-request' }), false);
  assert.equal(shouldFallbackToPkce(new Error('Google Sign-In window closed before completing.')), false);
  assert.equal(shouldFallbackToPkce(new Error('Network error')), false);
});
