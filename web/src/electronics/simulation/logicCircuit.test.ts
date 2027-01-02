import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildCanvasLogicProblem } from './logicCircuit';

describe('buildCanvasLogicProblem', () => {
  it('maps wired gate outputs to downstream gates and leaves open inputs as truth-table inputs', () => {
    const components = [
      {
        id: 'g1',
        name: 'G1',
        definitionId: 'and_gate',
        pins: [
          { id: 'A', name: 'A', type: 'input' },
          { id: 'B', name: 'B', type: 'input' },
          { id: 'Y', name: 'Y', type: 'output' },
        ],
      },
      {
        id: 'g2',
        name: 'G2',
        definitionId: 'not_gate',
        pins: [
          { id: 'A', name: 'A', type: 'input' },
          { id: 'Y', name: 'Y', type: 'output' },
        ],
      },
    ];
    const wires = [
      { id: 'w1', from: 'g1', fromPin: 'Y', to: 'g2', toPin: 'A' },
    ];

    assert.deepEqual(buildCanvasLogicProblem(components, wires), {
      gates: [
        { id: 'G1', type: 'AND', in: ['A', 'B'] },
        { id: 'G2', type: 'NOT', in: ['G1'] },
      ],
      inputs: { A: 0, B: 0 },
    });
  });

  it('returns null when the active canvas has no supported logic gates', () => {
    assert.equal(buildCanvasLogicProblem([{ id: 'r1', definitionId: 'resistor', pins: [] }], []), null);
  });

  it('turns a wired logic output indicator into a named truth-table output', () => {
    const components = [
      {
        id: 'g1',
        name: 'G1',
        definitionId: 'and_gate',
        pins: [
          { id: 'A', name: 'A', type: 'input' },
          { id: 'B', name: 'B', type: 'input' },
          { id: 'Y', name: 'Y', type: 'output' },
        ],
      },
      {
        id: 'out1',
        definitionId: 'logic_output',
        pins: [{ id: 'IN', name: 'IN', type: 'input' }],
      },
    ];

    assert.deepEqual(
      buildCanvasLogicProblem(components, [{ id: 'w1', from: 'g1', fromPin: 'Y', to: 'out1', toPin: 'IN' }]),
      {
        gates: [
          { id: 'G1', type: 'AND', in: ['A', 'B'] },
          { id: 'U1', type: 'BUFFER', in: ['G1'] },
        ],
        inputs: { A: 0, B: 0 },
      }
    );
  });
});
