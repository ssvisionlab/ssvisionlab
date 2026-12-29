import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EmbeddedToolchainAdapter,
  compileFirmwareLocally,
  createEmbeddedBuildFingerprint,
  prepareFirmwareProjectForBackend,
  transpileArduinoSketchToC,
} from './EmbeddedToolchainAdapter';
import {
  DEFAULT_DEVICES,
  DEFAULT_PROGRAMMERS,
  INITIAL_EMBEDDED_FILES,
} from '../../ui/panels/EmbeddedPlatform/constants';
import type { EmbeddedProject } from '../../ui/panels/EmbeddedPlatform/types';
import { apiClient } from '../api/ApiClient';

function makeInoProject(): EmbeddedProject {
  return {
    id: 'proj_ino_test',
    name: 'BlinkSketch',
    deviceId: 'avr_atmega328p',
    componentId: 'uno_1',
    activeFilePath: 'main.ino',
    openFilePaths: ['main.ino'],
    files: {
      'main.ino': {
        name: 'main.ino',
        path: 'main.ino',
        language: 'c',
        content: `void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(250);
  digitalWrite(LED_BUILTIN, LOW);
  delay(250);
}`,
      },
    },
    settings: {
      baudRate: 115200,
      compilerFlags: '-Wall -g',
      optimization: 'Os',
      port: '/dev/ttyACM0',
      programmerId: 'avrdude',
    },
  };
}

function makeCProject(): EmbeddedProject {
  return {
    id: 'proj_c_test',
    name: 'CProject',
    deviceId: 'avr_atmega328p',
    componentId: 'uno_c',
    activeFilePath: 'src/main.c',
    openFilePaths: ['src/main.c', 'include/main.h'],
    files: JSON.parse(JSON.stringify(INITIAL_EMBEDDED_FILES)),
    settings: {
      baudRate: 115200,
      compilerFlags: '-Wall -g',
      optimization: 'Os',
      port: '/dev/ttyACM0',
      programmerId: 'avrdude',
    },
  };
}

test('transpileArduinoSketchToC & prepareFirmwareProjectForBackend wrap .ino sketches cleanly', () => {
  const inoProj = makeInoProject();
  const cCode = transpileArduinoSketchToC(inoProj.files['main.ino'].content);
  assert.ok(cCode.includes('int main(void)'));
  assert.ok(cCode.includes('pinMode('));
  assert.ok(cCode.includes('digitalWrite('));

  const prepared = prepareFirmwareProjectForBackend(inoProj);
  assert.equal(prepared.transpiledFromIno, true);
  assert.ok(prepared.project.files['src/main.c']);
  assert.equal(prepared.project.files['main.ino'], undefined);
  // Original project remains unmutated
  assert.ok(inoProj.files['main.ino']);
});

test('prepareFirmwareProjectForBackend normalizes bare include/ headers for nested C files without mutating original project', () => {
  const legacyCProj = makeCProject();
  legacyCProj.files['src/main.c'].content = legacyCProj.files['src/main.c'].content.replace(
    '../include/main.h',
    'main.h'
  );
  legacyCProj.files['drivers/gpio.c'].content = legacyCProj.files['drivers/gpio.c'].content.replace(
    '../include/main.h',
    'main.h'
  );

  const prepared = prepareFirmwareProjectForBackend(legacyCProj);
  assert.equal(prepared.transpiledFromIno, false);
  assert.ok(prepared.project.files['src/main.c'].content.includes('#include "../include/main.h"'));
  assert.ok(prepared.project.files['drivers/gpio.c'].content.includes('#include "../include/main.h"'));
  // Original project remains unmutated
  assert.ok(legacyCProj.files['src/main.c'].content.includes('#include "main.h"'));
});

test('compileFirmwareLocally succeeds on valid C & Arduino sketches and catches syntax errors', () => {
  const avr = DEFAULT_DEVICES.find((d) => d.id === 'avr_atmega328p')!;
  const okC = compileFirmwareLocally(makeCProject(), avr);
  assert.equal(okC.success, true);
  assert.ok(okC.binarySize > 300);
  assert.ok(okC.flashPercentage > 0 && okC.flashPercentage <= 100);

  const okIno = compileFirmwareLocally(makeInoProject(), avr);
  assert.equal(okIno.success, true);
  assert.ok(okIno.binarySize > 300);

  const broken = makeInoProject();
  broken.files['main.ino'].content = `void setup() { pinMode(13, OUTPUT); `;
  const badRes = compileFirmwareLocally(broken, avr);
  assert.equal(badRes.success, false);
  assert.ok(badRes.logs.some((l) => l.type === 'error'));
});

test('embedded build fingerprint changes when build inputs change but ignores serial-only settings', () => {
  const project = makeCProject();
  const avr = DEFAULT_DEVICES.find((d) => d.id === 'avr_atmega328p')!;
  const baseline = createEmbeddedBuildFingerprint(project, avr);

  const editedSource = {
    ...project,
    files: {
      ...project.files,
      'src/main.c': {
        ...project.files['src/main.c'],
        content: `${project.files['src/main.c'].content}\n// changed`,
      },
    },
  };
  assert.notEqual(createEmbeddedBuildFingerprint(editedSource, avr), baseline);

  const changedCompilerSettings = {
    ...project,
    settings: { ...project.settings, compilerFlags: '-O2' },
  };
  assert.notEqual(createEmbeddedBuildFingerprint(changedCompilerSettings, avr), baseline);

  const changedSerialSettings = {
    ...project,
    settings: { ...project.settings, baudRate: 9600, port: '/dev/ttyUSB0' },
  };
  assert.equal(createEmbeddedBuildFingerprint(changedSerialSettings, avr), baseline);
});

test('EmbeddedToolchainAdapter transpiles .ino before backend call and falls back cleanly on Cloudflare 429', async () => {
  const avr = DEFAULT_DEVICES.find((d) => d.id === 'avr_atmega328p')!;
  const avrdude = DEFAULT_PROGRAMMERS.find((p) => p.id === 'avrdude')!;
  const originalFetch = globalThis.fetch;
  apiClient.resetKernelCooldown();

  let capturedBody: any = null;
  let hitCompileEndpoint = false;
  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('identitytoolkit.googleapis.com')) {
      return new Response(
        JSON.stringify({
          kind: 'identitytoolkit#SignupNewUserResponse',
          idToken: 'eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJ0ZXN0LXVpZCIsImV4cCI6OTk5OTk5OTk5OX0.sig',
          refreshToken: 'mock-refresh-token',
          expiresIn: '3600',
          localId: 'test-uid',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (url.includes('securetoken.googleapis.com')) {
      return new Response(
        JSON.stringify({
          access_token: 'mock-access',
          expires_in: '3600',
          token_type: 'Bearer',
          refresh_token: 'mock-refresh-token',
          id_token: 'eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJ0ZXN0LXVpZCIsImV4cCI6OTk5OTk5OTk5OX0.sig',
          user_id: 'test-uid',
          project_id: 'ssvisionlab-46026',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (url.includes('/api/compile-firmware')) {
      hitCompileEndpoint = true;
    }
    if (typeof init?.body === 'string') {
      capturedBody = JSON.parse(init.body);
    }
    return new Response(
      JSON.stringify({
        id: 'job_fw_1',
        status: 'Completed',
        progress: 100,
        logs: [{ timestamp: '12:00:00', text: '[AVR-GCC] Compiled firmware cleanly', type: 'success' }],
        result: { binarySize: 842, flashPercentage: 2.57 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const adapter = new EmbeddedToolchainAdapter();
    const res = await adapter.build(makeInoProject(), avr, avrdude);
    assert.equal(hitCompileEndpoint, true);
    assert.equal(res.success, true);
    assert.equal(res.binarySize, 842);
    assert.ok(capturedBody?.project?.files?.['src/main.c']);

    // Now simulate HTTP 429 rate-limit response -> clean local fallback
    globalThis.fetch = (async (input: any) => {
      const url = String(input);
      if (url.includes('identitytoolkit.googleapis.com') || url.includes('securetoken.googleapis.com')) {
        return new Response(
          JSON.stringify({
            idToken: 'eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJ0ZXN0LXVpZCIsImV4cCI6OTk5OTk5OTk5OX0.sig',
            id_token: 'eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJ0ZXN0LXVpZCIsImV4cCI6OTk5OTk5OTk5OX0.sig',
            refreshToken: 'mock-refresh-token',
            expiresIn: '3600',
            localId: 'test-uid',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response('Too Many Requests', { status: 429 });
    }) as typeof fetch;
    const offlineRes = await adapter.build(makeInoProject(), avr, avrdude);
    assert.equal(offlineRes.success, true);
    assert.ok(offlineRes.binarySize > 0);
    assert.ok(offlineRes.logs.some((l) => l.text.includes('Local firmware build')));

    // Also test async 202 Queued job polling path matching live server /api/compile-firmware behavior
    apiClient.resetKernelCooldown();
    let polledJobStatus = false;
    globalThis.fetch = (async (input: any) => {
      const url = String(input);
      if (url.includes('identitytoolkit.googleapis.com') || url.includes('securetoken.googleapis.com')) {
        return new Response(
          JSON.stringify({
            idToken: 'eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJ0ZXN0LXVpZCIsImV4cCI6OTk5OTk5OTk5OX0.sig',
            id_token: 'eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJ0ZXN0LXVpZCIsImV4cCI6OTk5OTk5OTk5OX0.sig',
            refreshToken: 'mock-refresh-token',
            expiresIn: '3600',
            localId: 'test-uid',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/api/compile-firmware')) {
        return new Response(
          JSON.stringify({ id: 'job_queued_1', jobId: 'job_queued_1', status: 'Queued', progress: 0 }),
          { status: 202, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/api/v1/job/job_queued_1')) {
        polledJobStatus = true;
        return new Response(
          JSON.stringify({
            jobId: 'job_queued_1',
            status: 'Completed',
            progress: 100,
            logs: [{ timestamp: '12:00:01', text: '[EMBEDDED] compile completed.', type: 'success' }],
            result: { binarySize: 643, flashPercentage: 1.96 },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const queuedRes = await adapter.build(makeInoProject(), avr, avrdude);
    assert.equal(polledJobStatus, true);
    assert.equal(queuedRes.success, true);
    assert.equal(queuedRes.binarySize, 643);
  } finally {
    apiClient.resetKernelCooldown();
    globalThis.fetch = originalFetch;
  }
});
