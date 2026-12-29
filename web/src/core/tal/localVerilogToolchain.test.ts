import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTemplateProject } from '../../ui/workspaces/fpga/workbenchHelpers';
import {
  compileVerilogLocally,
  placeAndRouteLocally,
  simulateVerilogLocally,
  synthesizeVerilogLocally,
} from './localVerilogToolchain';
import { FPGAToolchainAdapter } from './FPGAToolchainAdapter';
import { apiClient } from '../api/ApiClient';

test('compileVerilogLocally succeeds on blinky and counter templates', () => {
  const blinky = makeTemplateProject('Blinky Test', 'blinky').project;
  const res1 = compileVerilogLocally(blinky);
  assert.equal(res1.success, true);
  assert.equal(res1.errors.length, 0);

  const counter = makeTemplateProject('Counter Test', 'counter').project;
  const res2 = compileVerilogLocally(counter);
  assert.equal(res2.success, true);
  assert.equal(res2.errors.length, 0);
});

test('compileVerilogLocally detects missing endmodule, missing end, and missing semicolon', () => {
  const broken = makeTemplateProject('Broken', 'blank').project;
  broken.files['hdl/top.v'].content = `
module top (
  input wire clk,
  input wire [15:0] sw,
  output wire [15:0] led
);
  always @(posedge clk) begin
    if (sw[0])
      led[0] <= 1'b1;
  assign led = sw
`;
  const res = compileVerilogLocally(broken);
  assert.equal(res.success, false);
  assert.ok(res.errors.length >= 2);
  const combined = res.errors.map((e) => e.text).join('\n');
  assert.match(combined, /endmodule/i);
  assert.match(combined, /'end'/i);
});

test('simulateVerilogLocally generates valid VCD and traces toggles for blinky + testbench', () => {
  const blinky = makeTemplateProject('Blinky Sim', 'blinky').project;
  const sim = simulateVerilogLocally(blinky);
  assert.equal(sim.success, true);
  assert.ok(sim.vcdContent.includes('$timescale 1ns $end'));
  assert.ok(sim.signals.length >= 4);

  const clkSig = sim.signals.find((s) => s.name === 'clk');
  assert.ok(clkSig && clkSig.values.length > 4);

  const swSig = sim.signals.find((s) => s.name.startsWith('sw'));
  assert.ok(swSig && swSig.values.some((v) => String(v.val).includes('1010101111001101')));
});

test('synthesizeVerilogLocally and placeAndRouteLocally compute hardware utilization & XDC slack', () => {
  const counter = makeTemplateProject('Counter PnR', 'counter').project;
  const synth = synthesizeVerilogLocally(counter);
  assert.equal(synth.success, true);
  assert.ok(synth.metrics.lutsUsed > 0);
  assert.ok(synth.metrics.ffsUsed >= 24);
  assert.ok(synth.metrics.ioUsed >= 17);

  const pnr = placeAndRouteLocally(counter);
  assert.equal(pnr.success, true);
  assert.ok(pnr.logs.some((l) => l.text.includes('WNS')));
});

test('FPGAToolchainAdapter falls back cleanly to local Verilog compile when fetch returns Cloudflare 429/HTML', async () => {
  const originalFetch = globalThis.fetch;
  apiClient.resetKernelCooldown();

  globalThis.fetch = (async () =>
    new Response(
      '<!DOCTYPE html><html><head><title>Just a moment...</title></head><body>cf_chl_opt</body></html>',
      {
        status: 403,
        headers: { 'content-type': 'text/html' },
      }
    )) as typeof fetch;

  try {
    const adapter = new FPGAToolchainAdapter();
    const proj = makeTemplateProject('Cloudflare Fallback', 'blinky').project;
    const res = await adapter.compile(proj);
    assert.equal(res.success, true);
    assert.equal(res.logs.some((l) => l.text.includes('<!DOCTYPE')), false);
    assert.ok(res.logs.some((l) => l.text.includes('local browser Verilog engine')));
  } finally {
    apiClient.resetKernelCooldown();
    globalThis.fetch = originalFetch;
  }
});

function makeMockFetchWithFirebaseAuth(
  apiHandler: (url: string, init?: RequestInit) => Promise<Response> | Response
): typeof fetch {
  return (async (input: any, init?: RequestInit) => {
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
    return apiHandler(url, init);
  }) as typeof fetch;
}

test('FPGAToolchainAdapter falls back to local PnR when remote nextpnr rejects unmapped $_DFF_P_ cells', async () => {
  const originalFetch = globalThis.fetch;
  apiClient.resetKernelCooldown();
  let hitPlaceRoute = false;

  globalThis.fetch = makeMockFetchWithFirebaseAuth((url) => {
    if (url.includes('/api/v1/project/create')) {
      return new Response(JSON.stringify({ id: 'srv-proj-1' }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.includes('/api/v1/place-route')) {
      hitPlaceRoute = true;
      return new Response(JSON.stringify({ id: 'job-pnr-1', status: 'queued' }), {
        status: 202,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.includes('/api/v1/job/job-pnr-1')) {
      return new Response(
        JSON.stringify({
          id: 'job-pnr-1',
          status: 'failed',
          progress: 95,
          logs: [
            {
              timestamp: '12:00:00',
              text: "[NEXTPNR] ERROR: cell type '$_DFF_P_' is unsupported (instantiated as '$auto$ff.cc:266:slice$81')",
              type: 'error',
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });

  try {
    const adapter = new FPGAToolchainAdapter();
    const proj = makeTemplateProject('Counter PnR Remote Fail', 'counter').project;
    const res = await adapter.placeAndRoute(proj);
    assert.equal(hitPlaceRoute, true);
    assert.equal(res.success, true);
    assert.ok(res.metrics.lutsUsed > 0);
    assert.ok(res.metrics.ffsUsed >= 24);
    assert.ok(res.logs.some((l) => l.text.includes('WNS')));
    assert.ok(res.logs.some((l) => l.text.includes('nextpnr')));
  } finally {
    apiClient.resetKernelCooldown();
    globalThis.fetch = originalFetch;
  }
});

test('FPGAToolchainAdapter synthesize returns real resource metrics when backend job completes without cell counts', async () => {
  const originalFetch = globalThis.fetch;
  apiClient.resetKernelCooldown();
  let hitSynthesize = false;

  globalThis.fetch = makeMockFetchWithFirebaseAuth((url) => {
    if (url.includes('/api/v1/project/create')) {
      return new Response(JSON.stringify({ id: 'srv-proj-2' }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.includes('/api/v1/synthesize')) {
      hitSynthesize = true;
      return new Response(JSON.stringify({ id: 'job-synth-1', status: 'queued' }), {
        status: 202,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.includes('/api/v1/job/job-synth-1')) {
      return new Response(
        JSON.stringify({
          id: 'job-synth-1',
          status: 'completed',
          progress: 100,
          logs: [{ timestamp: '12:00:00', text: '[YOSYS] Synthesis completed cleanly.', type: 'success' }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ status: 'project files saved', success: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });

  try {
    const adapter = new FPGAToolchainAdapter();
    const proj = makeTemplateProject('Counter Synth Metrics', 'counter').project;
    const res = await adapter.synthesize(proj);
    assert.equal(hitSynthesize, true);
    assert.equal(res.success, true);
    assert.ok(res.metrics.lutsUsed > 0);
    assert.ok(res.metrics.ffsUsed >= 24);
    assert.ok(res.metrics.ioUsed >= 17);
  } finally {
    apiClient.resetKernelCooldown();
    globalThis.fetch = originalFetch;
  }
});

