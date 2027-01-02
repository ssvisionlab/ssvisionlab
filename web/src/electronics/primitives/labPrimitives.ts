import type { ComponentRegistry } from '../../electronics/component/ComponentRegistry';
import type { ComponentDefinition } from '../../electronics/component/ComponentDefinition';
import { SCHEMATIC_THEME } from '../../editor/workspace/schematicTheme';

const S = SCHEMATIC_THEME.stroke.symbolWidthPx; // 2.0px
const FG = '#E2E8F0';
const MUTED = '#94A3B8';
const ACCENT = '#38BDF8';
const AMBER = '#FBBF24';
const EMERALD = '#34D399';
const ROSE = '#F87171';

type LabPrimitiveDefinition = ComponentDefinition & {
  componentSvg: string;
  pins: any[];
  normalizedBounds?: { x: number; y: number; width: number; height: number };
  visibleBounds?: { x: number; y: number; width: number; height: number };
};

function buildLabPrimitiveDefinitions(): LabPrimitiveDefinition[] {
  return [
    {
      id: 'capacitor_electrolytic',
      displayName: 'Electrolytic Cap',
      categoryId: 'passives',
      description: 'Polarized electrolytic capacitor for bulk decoupling and filtering',
      svgPath: '',
      icon: '',
      simulationClass: class {},
      tags: ['capacitor', 'electrolytic', 'polarized', 'passive', 'filter'],
      metadata: {
        keywords: ['cap', 'electrolytic', 'polarized', 'decoupling', 'uf'],
        defaultProperties: { capacitance: '10uF', capType: 'electrolytic', maxVoltage: '25V' },
      },
      componentSvg: `<svg viewBox="-40 -26 80 52" width="80" height="52" xmlns="http://www.w3.org/2000/svg">
        <line x1="-40" y1="0" x2="-6" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <line x1="6" y1="0" x2="40" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <line x1="-6" y1="-14" x2="-6" y2="14" stroke="${FG}" stroke-width="${S + 0.4}" stroke-linecap="round"/>
        <path d="M 10 -14 Q 2 0 10 14" fill="none" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <text x="-15" y="-9" text-anchor="middle" font-size="10" font-family="ui-monospace, monospace" font-weight="700" fill="${AMBER}">+</text>
      </svg>`,
      pins: [
        { id: '1', name: '+', position: { x: -40, y: 0 }, type: 'passive', electricalType: 'passive', side: 'left' } as any,
        { id: '2', name: '-', position: { x: 40, y: 0 }, type: 'passive', electricalType: 'passive', side: 'right' } as any,
      ],
      normalizedBounds: { x: -40, y: -26, width: 80, height: 52 },
      visibleBounds: { x: -40, y: -18, width: 80, height: 36 },
    },
    {
      id: 'op_amp',
      displayName: 'Op-Amp',
      categoryId: 'semiconductors',
      description: 'Operational amplifier with non-inverting (+), inverting (−), output, and V+/V− supply terminals',
      svgPath: '',
      icon: '',
      simulationClass: class {},
      tags: ['opamp', 'op-amp', 'amplifier', 'analog', 'lm741', 'lm358', 'semiconductor'],
      metadata: {
        keywords: ['operational amplifier', 'opamp', 'comparator', 'gain', 'lm358', 'lm741'],
        defaultProperties: {
          openLoopGain: 200000,
          inputImpedance: '2 MΩ',
          outputImpedance: '75 Ω',
          supplyVoltage: 15,
          showSupplyRails: true,
          icPartNumber: 'LM741',
        },
      },
      componentSvg: `<svg viewBox="-40 -40 80 80" width="80" height="80" xmlns="http://www.w3.org/2000/svg">
        <line x1="-40" y1="-20" x2="-22" y2="-20" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <line x1="-40" y1="20" x2="-22" y2="20" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <line x1="26" y1="0" x2="40" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <line x1="0" y1="-40" x2="0" y2="-15" stroke="${ROSE}" stroke-width="${S}" stroke-linecap="round"/>
        <line x1="0" y1="15" x2="0" y2="40" stroke="${MUTED}" stroke-width="${S}" stroke-linecap="round"/>
        <polygon points="-22,-28 -22,28 26,0" fill="#0B1120" stroke="${FG}" stroke-width="${S}" stroke-linejoin="round"/>
        <text x="-14" y="-16" text-anchor="middle" font-size="11" font-family="ui-monospace, monospace" font-weight="700" fill="${EMERALD}">+</text>
        <text x="-14" y="23" text-anchor="middle" font-size="12" font-family="ui-monospace, monospace" font-weight="700" fill="${ROSE}">−</text>
        <text x="6" y="-26" text-anchor="start" font-size="7" font-family="ui-monospace, monospace" font-weight="700" fill="${ROSE}">V+</text>
        <text x="6" y="32" text-anchor="start" font-size="7" font-family="ui-monospace, monospace" font-weight="700" fill="${MUTED}">V−</text>
      </svg>`,
      pins: [
        { id: 'IN+', name: 'IN+', position: { x: -40, y: -20 }, type: 'input', electricalType: 'input', side: 'left' } as any,
        { id: 'IN-', name: 'IN-', position: { x: -40, y: 20 }, type: 'input', electricalType: 'input', side: 'left' } as any,
        { id: 'OUT', name: 'OUT', position: { x: 40, y: 0 }, type: 'output', electricalType: 'output', side: 'right' } as any,
        { id: 'V+', name: 'V+', position: { x: 0, y: -40 }, type: 'power', electricalType: 'power', side: 'top' } as any,
        { id: 'V-', name: 'V-', position: { x: 0, y: 40 }, type: 'power', electricalType: 'power', side: 'bottom' } as any,
      ],
      normalizedBounds: { x: -40, y: -40, width: 80, height: 80 },
      visibleBounds: { x: -40, y: -40, width: 80, height: 80 },
    },
    {
      id: 'function_generator',
      displayName: 'Function Generator',
      categoryId: 'sources',
      description: 'Benchtop waveform generator supporting Sine, Square, Triangle, Sawtooth, and Pulse',
      svgPath: '',
      icon: '',
      simulationClass: class {},
      tags: ['source', 'generator', 'waveform', 'oscillator', 'sine', 'square', 'triangle', 'sawtooth', 'pulse'],
      metadata: {
        keywords: ['function generator', 'signal generator', 'oscillator', 'fg', 'awg', 'sine', 'square', 'triangle', 'sawtooth', 'pulse'],
        defaultProperties: {
          waveform: 'sine',
          frequency: 1,
          frequencyUnit: 'kHz',
          amplitudeVpp: 5,
          dcOffsetV: 0,
          phaseDeg: 0,
          dutyCyclePct: 50,
        },
      },
      componentSvg: `<svg viewBox="-40 -26 80 52" width="80" height="52" xmlns="http://www.w3.org/2000/svg">
        <line x1="-40" y1="0" x2="-22" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <line x1="22" y1="0" x2="40" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <circle cx="0" cy="0" r="21" fill="#0B1120" stroke="${ACCENT}" stroke-width="${S}"/>
        <path d="M -12 0 C -9 -10, -3 -10, 0 0 C 3 10, 9 10, 12 0" fill="none" stroke="${AMBER}" stroke-width="1.8" stroke-linecap="round"/>
        <text x="-15" y="-12" text-anchor="middle" font-size="8" font-family="ui-monospace, monospace" font-weight="700" fill="${MUTED}">−</text>
        <text x="15" y="-12" text-anchor="middle" font-size="8" font-family="ui-monospace, monospace" font-weight="700" fill="${EMERALD}">+</text>
      </svg>`,
      pins: [
        { id: 'COM', name: 'COM', position: { x: -40, y: 0 }, type: 'passive', electricalType: 'passive', side: 'left' } as any,
        { id: 'OUT', name: 'OUT', position: { x: 40, y: 0 }, type: 'output', electricalType: 'output', side: 'right' } as any,
      ],
      normalizedBounds: { x: -40, y: -26, width: 80, height: 52 },
      visibleBounds: { x: -40, y: -22, width: 80, height: 44 },
    },
    {
      id: 'digital_clock',
      displayName: 'Digital Clock',
      categoryId: 'sources',
      description: 'Configurable square-wave digital clock source (CLK)',
      svgPath: '',
      icon: '',
      simulationClass: class {},
      tags: ['clock', 'clk', 'source', 'digital', 'pulse', 'square', 'oscillator'],
      metadata: {
        keywords: ['clock', 'clk', 'square wave', 'timing', 'hz'],
        defaultProperties: { frequency: 1, frequencyUnit: 'kHz', dutyCyclePct: 50, logicHighV: 5, enabled: true },
      },
      componentSvg: `<svg viewBox="-40 -24 80 48" width="80" height="48" xmlns="http://www.w3.org/2000/svg">
        <rect x="-26" y="-16" width="44" height="32" rx="3" fill="#0B1120" stroke="${FG}" stroke-width="${S}"/>
        <line x1="18" y1="0" x2="40" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <path d="M -18 6 L -12 6 L -12 -6 L -4 -6 L -4 6 L 4 6 L 4 -6 L 10 -6 L 10 6" fill="none" stroke="${ACCENT}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
      </svg>`,
      pins: [
        { id: 'CLK', name: 'CLK', position: { x: 40, y: 0 }, type: 'output', electricalType: 'output', side: 'right' } as any,
      ],
      normalizedBounds: { x: -40, y: -24, width: 80, height: 48 },
      visibleBounds: { x: -28, y: -18, width: 68, height: 36 },
    },
    {
      id: 'vcc',
      displayName: 'VCC Rail',
      categoryId: 'sources',
      description: 'Positive DC supply rail symbol (default +5V)',
      svgPath: '',
      icon: '',
      simulationClass: class {},
      tags: ['vcc', 'vdd', 'power', 'rail', 'source', '5v', '3.3v'],
      metadata: {
        keywords: ['vcc', 'vdd', 'power rail', 'supply', '+5v', '3.3v'],
        defaultProperties: { voltage: 5 },
      },
      componentSvg: `<svg viewBox="-24 -24 48 48" width="48" height="48" xmlns="http://www.w3.org/2000/svg">
        <line x1="0" y1="-8" x2="0" y2="20" stroke="${ROSE}" stroke-width="${S}" stroke-linecap="round"/>
        <polyline points="-10,2 0,-10 10,2" fill="none" stroke="${ROSE}" stroke-width="${S}" stroke-linecap="round" stroke-linejoin="round"/>
        <text x="0" y="-14" text-anchor="middle" font-size="8.5" font-family="ui-monospace, monospace" font-weight="700" fill="${ROSE}">VCC</text>
      </svg>`,
      pins: [
        { id: 'VCC', name: 'VCC', position: { x: 0, y: 20 }, type: 'power', electricalType: 'power', side: 'bottom' } as any,
      ],
      normalizedBounds: { x: -24, y: -24, width: 48, height: 48 },
      visibleBounds: { x: -16, y: -22, width: 32, height: 42 },
    },
    {
      id: 'logic_toggle',
      displayName: 'Logic Input (0/1)',
      categoryId: 'logic_inputs',
      description: 'Interactive binary input switch toggling between logic 0 (LOW) and 1 (HIGH)',
      svgPath: '',
      icon: '',
      simulationClass: class {},
      tags: ['input', 'logic', 'toggle', 'switch', 'binary', '0', '1', 'digital'],
      metadata: {
        keywords: ['toggle', 'logic input', 'bit', 'high', 'low'],
        defaultProperties: { logicState: 0, logicHighV: 5 },
      },
      componentSvg: `<svg viewBox="-40 -22 80 44" width="80" height="44" xmlns="http://www.w3.org/2000/svg">
        <rect class="logic-toggle-box" x="-24" y="-16" width="38" height="32" rx="4" fill="#0B1120" stroke="${FG}" stroke-width="${S}"/>
        <line x1="14" y1="0" x2="40" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <text class="logic-toggle-text" x="-5" y="1" text-anchor="middle" dominant-baseline="central" font-size="14" font-family="ui-monospace, monospace" font-weight="700" fill="${ACCENT}">0</text>
      </svg>`,
      pins: [
        { id: 'OUT', name: 'OUT', position: { x: 40, y: 0 }, type: 'output', electricalType: 'output', side: 'right' } as any,
      ],
      normalizedBounds: { x: -40, y: -22, width: 80, height: 44 },
      visibleBounds: { x: -26, y: -18, width: 66, height: 36 },
    },
    {
      id: 'logic_output',
      displayName: 'Logic Output Indicator',
      categoryId: 'logic_outputs',
      description: 'Digital output indicator that displays the solved logic state of its input net',
      svgPath: '',
      icon: '',
      simulationClass: class {},
      tags: ['output', 'logic', 'indicator', 'digital', 'display'],
      metadata: {
        keywords: ['logic output', 'output indicator', 'digital output'],
        defaultProperties: { logicState: 0 },
      },
      componentSvg: `<svg viewBox="-40 -24 80 48" width="80" height="48" xmlns="http://www.w3.org/2000/svg">
        <line x1="-40" y1="0" x2="-18" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <circle cx="0" cy="0" r="18" fill="#0B1120" stroke="${ACCENT}" stroke-width="${S}"/>
        <circle cx="0" cy="0" r="11" fill="#334155"/>
        <text x="0" y="1" text-anchor="middle" dominant-baseline="central" font-size="12" font-family="ui-monospace, monospace" font-weight="700" fill="${FG}">0</text>
      </svg>`,
      pins: [
        { id: 'IN', name: 'IN', position: { x: -40, y: 0 }, type: 'input', electricalType: 'input', side: 'left' } as any,
      ],
      normalizedBounds: { x: -40, y: -24, width: 80, height: 48 },
      visibleBounds: { x: -40, y: -20, width: 58, height: 40 },
    },
    {
      id: 'spdt_switch',
      displayName: 'SPDT Switch',
      categoryId: 'inputs_outputs',
      description: 'Single-pole double-throw interactive changeover switch',
      svgPath: '',
      icon: '',
      simulationClass: class {},
      tags: ['switch', 'spdt', 'input', 'toggle', 'relay', 'selector'],
      metadata: {
        keywords: ['spdt', 'switch', 'double throw', 'changeover'],
        defaultProperties: { activeThrow: 'A' },
      },
      componentSvg: `<svg viewBox="-40 -30 80 60" width="80" height="60" xmlns="http://www.w3.org/2000/svg">
        <line x1="-40" y1="0" x2="-16" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <line x1="16" y1="-20" x2="40" y2="-20" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <line x1="16" y1="20" x2="40" y2="20" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <path class="spdt-lever" d="M -12 0 L 14 -17" fill="none" stroke="${ACCENT}" stroke-width="${S + 0.2}" stroke-linecap="round"/>
        <circle cx="-14" cy="0" r="3.5" fill="#0B1120" stroke="${FG}" stroke-width="1.6"/>
        <circle cx="14" cy="-20" r="3.5" fill="#0B1120" stroke="${FG}" stroke-width="1.6"/>
        <circle cx="14" cy="20" r="3.5" fill="#0B1120" stroke="${FG}" stroke-width="1.6"/>
      </svg>`,
      pins: [
        { id: 'COM', name: 'COM', position: { x: -40, y: 0 }, type: 'passive', electricalType: 'passive', side: 'left' } as any,
        { id: 'A', name: 'A', position: { x: 40, y: -20 }, type: 'passive', electricalType: 'passive', side: 'right' } as any,
        { id: 'B', name: 'B', position: { x: 40, y: 20 }, type: 'passive', electricalType: 'passive', side: 'right' } as any,
      ],
      normalizedBounds: { x: -40, y: -30, width: 80, height: 60 },
      visibleBounds: { x: -40, y: -24, width: 80, height: 48 },
    },
    {
      id: 'seven_segment',
      displayName: '7-Segment Display',
      categoryId: 'inputs_outputs',
      description: 'Common-cathode / common-anode numeric 7-segment LED display module',
      svgPath: '',
      icon: '',
      simulationClass: class {},
      tags: ['display', '7-segment', 'seven_segment', '7seg', 'led', 'output', 'digit'],
      metadata: {
        keywords: ['7-segment', 'seven segment', 'hex display', 'numeric led', 'bcd display'],
        defaultProperties: { displayValue: '0', commonMode: 'cathode', segmentColor: '#F87171' },
      },
      componentSvg: `<svg viewBox="-44 -54 88 118" width="88" height="118" xmlns="http://www.w3.org/2000/svg">
        <rect x="-28" y="-52" width="56" height="88" rx="4" fill="#0B1120" stroke="${FG}" stroke-width="${S}"/>
        <line x1="-40" y1="-40" x2="-28" y2="-40" stroke="${FG}" stroke-width="${S}"/>
        <line x1="-40" y1="-20" x2="-28" y2="-20" stroke="${FG}" stroke-width="${S}"/>
        <line x1="-40" y1="0" x2="-28" y2="0" stroke="${FG}" stroke-width="${S}"/>
        <line x1="-40" y1="20" x2="-28" y2="20" stroke="${FG}" stroke-width="${S}"/>
        <line x1="28" y1="-40" x2="40" y2="-40" stroke="${FG}" stroke-width="${S}"/>
        <line x1="28" y1="-20" x2="40" y2="-20" stroke="${FG}" stroke-width="${S}"/>
        <line x1="28" y1="0" x2="40" y2="0" stroke="${FG}" stroke-width="${S}"/>
        <line x1="28" y1="20" x2="40" y2="20" stroke="${FG}" stroke-width="${S}"/>
        <line x1="0" y1="36" x2="0" y2="60" stroke="${FG}" stroke-width="${S}"/>
        <line id="seg-a" x1="-9" y1="-32" x2="9" y2="-32" stroke="#1E293B" stroke-width="3.2" stroke-linecap="round"/>
        <line id="seg-b" x1="11" y1="-29" x2="11" y2="-10" stroke="#1E293B" stroke-width="3.2" stroke-linecap="round"/>
        <line id="seg-c" x1="11" y1="-6" x2="11" y2="13" stroke="#1E293B" stroke-width="3.2" stroke-linecap="round"/>
        <line id="seg-d" x1="-9" y1="16" x2="9" y2="16" stroke="#1E293B" stroke-width="3.2" stroke-linecap="round"/>
        <line id="seg-e" x1="-11" y1="-6" x2="-11" y2="13" stroke="#1E293B" stroke-width="3.2" stroke-linecap="round"/>
        <line id="seg-f" x1="-11" y1="-29" x2="-11" y2="-10" stroke="#1E293B" stroke-width="3.2" stroke-linecap="round"/>
        <line id="seg-g" x1="-9" y1="-8" x2="9" y2="-8" stroke="#1E293B" stroke-width="3.2" stroke-linecap="round"/>
        <circle id="seg-dp" cx="18" cy="17" r="2.4" fill="#1E293B"/>
        <g id="seg-fault-badge" opacity="0">
          <circle cx="19" cy="-42" r="6" fill="#450A0A" stroke="${ROSE}" stroke-width="1.2"/>
          <text x="19" y="-42" text-anchor="middle" dominant-baseline="central" font-size="8" font-weight="800" font-family="ui-monospace, monospace" fill="${ROSE}">!</text>
        </g>
      </svg>`,
      pins: [
        { id: 'A', name: 'A', position: { x: -40, y: -40 }, type: 'input', electricalType: 'input', side: 'left' } as any,
        { id: 'B', name: 'B', position: { x: -40, y: -20 }, type: 'input', electricalType: 'input', side: 'left' } as any,
        { id: 'C', name: 'C', position: { x: -40, y: 0 }, type: 'input', electricalType: 'input', side: 'left' } as any,
        { id: 'D', name: 'D', position: { x: -40, y: 20 }, type: 'input', electricalType: 'input', side: 'left' } as any,
        { id: 'E', name: 'E', position: { x: 40, y: -40 }, type: 'input', electricalType: 'input', side: 'right' } as any,
        { id: 'F', name: 'F', position: { x: 40, y: -20 }, type: 'input', electricalType: 'input', side: 'right' } as any,
        { id: 'G', name: 'G', position: { x: 40, y: 0 }, type: 'input', electricalType: 'input', side: 'right' } as any,
        { id: 'DP', name: 'DP', position: { x: 40, y: 20 }, type: 'input', electricalType: 'input', side: 'right' } as any,
        { id: 'COM', name: 'COM', position: { x: 0, y: 60 }, type: 'passive', electricalType: 'passive', side: 'bottom' } as any,
      ],
      normalizedBounds: { x: -44, y: -54, width: 88, height: 118 },
      visibleBounds: { x: -40, y: -52, width: 80, height: 112 },
    },
    {
      id: 'logic_lamp',
      displayName: 'Logic Lamp',
      categoryId: 'inputs_outputs',
      description: 'Indicator lamp illuminating when driven by logic HIGH or sufficient voltage',
      svgPath: '',
      icon: '',
      simulationClass: class {},
      tags: ['lamp', 'bulb', 'indicator', 'output', 'logic', 'digital'],
      metadata: {
        keywords: ['lamp', 'indicator', 'light', 'logic lamp', 'output'],
        defaultProperties: { color: '#34D399', thresholdV: 2.0 },
      },
      componentSvg: `<svg viewBox="-40 -24 80 48" width="80" height="48" xmlns="http://www.w3.org/2000/svg">
        <line x1="-40" y1="0" x2="-15" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <line x1="15" y1="0" x2="40" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <circle cx="0" cy="0" r="15" fill="#0B1120" stroke="${FG}" stroke-width="${S}"/>
        <line x1="-10.5" y1="-10.5" x2="10.5" y2="10.5" stroke="${AMBER}" stroke-width="1.8" stroke-linecap="round"/>
        <line x1="10.5" y1="-10.5" x2="-10.5" y2="10.5" stroke="${AMBER}" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`,
      pins: [
        { id: 'IN', name: 'IN', position: { x: -40, y: 0 }, type: 'input', electricalType: 'input', side: 'left' } as any,
        { id: 'GND', name: 'GND', position: { x: 40, y: 0 }, type: 'passive', electricalType: 'passive', side: 'right' } as any,
      ],
      normalizedBounds: { x: -40, y: -24, width: 80, height: 48 },
      visibleBounds: { x: -40, y: -18, width: 80, height: 36 },
    },
    {
      id: 'buzzer',
      displayName: 'Buzzer',
      categoryId: 'inputs_outputs',
      description: 'Active piezo buzzer audio output indicator',
      svgPath: '',
      icon: '',
      simulationClass: class {},
      tags: ['buzzer', 'speaker', 'piezo', 'audio', 'output', 'sound'],
      metadata: {
        keywords: ['buzzer', 'piezo', 'alarm', 'sound', 'tone'],
        defaultProperties: { toneHz: 2400, thresholdV: 2.5, soundEnabled: true },
      },
      componentSvg: `<svg viewBox="-40 -26 80 52" width="80" height="52" xmlns="http://www.w3.org/2000/svg">
        <line x1="-40" y1="0" x2="-14" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <line x1="14" y1="0" x2="40" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>
        <path d="M -14 -14 L 4 -14 L 14 -20 L 14 20 L 4 14 L -14 14 Z" fill="#0B1120" stroke="${FG}" stroke-width="${S}" stroke-linejoin="round"/>
        <text x="-5" y="1" text-anchor="middle" dominant-baseline="central" font-size="8" font-family="ui-monospace, monospace" font-weight="700" fill="${AMBER}">BZ</text>
      </svg>`,
      pins: [
        { id: '+', name: '+', position: { x: -40, y: 0 }, type: 'passive', electricalType: 'passive', side: 'left' } as any,
        { id: '-', name: '-', position: { x: 40, y: 0 }, type: 'passive', electricalType: 'passive', side: 'right' } as any,
      ],
      normalizedBounds: { x: -40, y: -26, width: 80, height: 52 },
      visibleBounds: { x: -40, y: -22, width: 80, height: 44 },
    },
    {
      id: 'cro_probe',
      displayName: 'CRO Probe',
      categoryId: 'instruments',
      description: 'Oscilloscope voltage channel probe assignable to CH1, CH2, CH3, or CH4',
      svgPath: '',
      icon: '',
      simulationClass: class {},
      tags: ['cro', 'oscilloscope', 'probe', 'instrument', 'ch1', 'ch2', 'ch3', 'ch4', 'scope'],
      metadata: {
        keywords: ['oscilloscope', 'cro', 'dso', 'probe', 'trace', 'channel'],
        defaultProperties: { channel: 'CH1', attenuation: '1x' },
      },
      componentSvg: `<svg viewBox="-26 -28 52 52" width="52" height="52" xmlns="http://www.w3.org/2000/svg">
        <line x1="0" y1="0" x2="0" y2="20" stroke="${AMBER}" stroke-width="${S}" stroke-linecap="round"/>
        <polygon points="0,4 -9,-8 -9,-22 9,-22 9,-8" fill="#0B1120" stroke="${AMBER}" stroke-width="${S}" stroke-linejoin="round"/>
        <text x="0" y="-13" text-anchor="middle" dominant-baseline="central" font-size="7.5" font-family="ui-monospace, monospace" font-weight="700" fill="${AMBER}">CH1</text>
      </svg>`,
      pins: [
        { id: 'IN', name: 'IN', position: { x: 0, y: 20 }, type: 'input', electricalType: 'input', side: 'bottom' } as any,
      ],
      normalizedBounds: { x: -26, y: -28, width: 52, height: 52 },
      visibleBounds: { x: -12, y: -24, width: 24, height: 44 },
    },
    {
      id: 'multimeter_dmm',
      displayName: 'Multimeter (DMM)',
      categoryId: 'instruments',
      description: 'Digital multimeter measuring DC/AC voltage, current, resistance, diode drop, and continuity',
      svgPath: '',
      icon: '',
      simulationClass: class {},
      tags: ['dmm', 'multimeter', 'voltmeter', 'ammeter', 'ohmmeter', 'instrument', 'probe'],
      metadata: {
        keywords: ['dmm', 'multimeter', 'meter', 'continuity', 'resistance', 'voltage', 'current'],
        defaultProperties: { mode: 'vdc' },
      },
      componentSvg: `<svg viewBox="-32 -28 64 52" width="64" height="52" xmlns="http://www.w3.org/2000/svg">
        <rect x="-24" y="-22" width="48" height="32" rx="4" fill="#0B1120" stroke="${ACCENT}" stroke-width="${S}"/>
        <rect x="-18" y="-16" width="36" height="12" rx="2" fill="#0F2922" stroke="#1E3A34" stroke-width="1"/>
        <text x="0" y="-10" text-anchor="middle" dominant-baseline="central" font-size="7" font-family="ui-monospace, monospace" font-weight="700" fill="${EMERALD}">DMM</text>
        <line x1="-20" y1="10" x2="-20" y2="20" stroke="${ROSE}" stroke-width="${S}" stroke-linecap="round"/>
        <line x1="20" y1="10" x2="20" y2="20" stroke="${MUTED}" stroke-width="${S}" stroke-linecap="round"/>
        <text x="-12" y="4" text-anchor="middle" font-size="7" font-family="ui-monospace, monospace" font-weight="700" fill="${ROSE}">+</text>
        <text x="12" y="4" text-anchor="middle" font-size="7" font-family="ui-monospace, monospace" font-weight="700" fill="${MUTED}">−</text>
      </svg>`,
      pins: [
        { id: 'POS', name: 'VΩ', position: { x: -20, y: 20 }, type: 'input', electricalType: 'input', side: 'bottom' } as any,
        { id: 'COM', name: 'COM', position: { x: 20, y: 20 }, type: 'input', electricalType: 'input', side: 'bottom' } as any,
      ],
      normalizedBounds: { x: -32, y: -28, width: 64, height: 52 },
      visibleBounds: { x: -26, y: -24, width: 52, height: 44 },
    },
    {
      id: 'logic_analyzer_probe',
      displayName: 'Logic Analyzer Probe',
      categoryId: 'instruments',
      description: 'Digital timing channel capture probe for inspecting counters, flip-flops, and decoders',
      svgPath: '',
      icon: '',
      simulationClass: class {},
      tags: ['logic', 'analyzer', 'probe', 'timing', 'instrument', 'digital'],
      metadata: {
        keywords: ['logic analyzer', 'timing diagram', 'la', 'digital probe'],
        defaultProperties: { channel: 'D0' },
      },
      componentSvg: `<svg viewBox="-26 -28 52 52" width="52" height="52" xmlns="http://www.w3.org/2000/svg">
        <line x1="0" y1="0" x2="0" y2="20" stroke="${EMERALD}" stroke-width="${S}" stroke-linecap="round"/>
        <rect x="-13" y="-22" width="26" height="22" rx="3" fill="#0B1120" stroke="${EMERALD}" stroke-width="${S}"/>
        <path d="M -8 -7 L -4 -7 L -4 -15 L 2 -15 L 2 -7 L 8 -7" fill="none" stroke="${EMERALD}" stroke-width="1.6" stroke-linejoin="round"/>
      </svg>`,
      pins: [
        { id: 'IN', name: 'D0', position: { x: 0, y: 20 }, type: 'input', electricalType: 'input', side: 'bottom' } as any,
      ],
      normalizedBounds: { x: -26, y: -28, width: 52, height: 52 },
      visibleBounds: { x: -16, y: -24, width: 32, height: 44 },
    },
    {
      id: 'logic_probe',
      displayName: 'Handheld Logic Probe',
      categoryId: 'instruments',
      description: 'Live handheld logic state detector indicating HIGH, LOW, PULSE, and HIGH-Z',
      svgPath: '',
      icon: '',
      simulationClass: class {},
      tags: ['logic', 'probe', 'handheld', 'high', 'low', 'pulse', 'instrument'],
      metadata: {
        keywords: ['logic probe', 'handheld probe', 'detector', 'high-z', 'pulse'],
        defaultProperties: { thresholdHighV: 2.0, thresholdLowV: 0.8 },
      },
      componentSvg: `<svg viewBox="-40 -18 80 36" width="80" height="36" xmlns="http://www.w3.org/2000/svg">
        <line x1="-40" y1="0" x2="-22" y2="0" stroke="${ACCENT}" stroke-width="${S}" stroke-linecap="round"/>
        <polygon points="-22,0 -12,-9 32,-9 32,9 -12,9" fill="#0B1120" stroke="${FG}" stroke-width="${S}" stroke-linejoin="round"/>
        <circle cx="0" cy="0" r="2.6" fill="${ROSE}"/>
        <circle cx="10" cy="0" r="2.6" fill="${AMBER}"/>
        <circle cx="20" cy="0" r="2.6" fill="${EMERALD}"/>
      </svg>`,
      pins: [
        { id: 'TIP', name: 'TIP', position: { x: -40, y: 0 }, type: 'input', electricalType: 'input', side: 'left' } as any,
      ],
      normalizedBounds: { x: -40, y: -18, width: 80, height: 36 },
      visibleBounds: { x: -40, y: -12, width: 74, height: 24 },
    },
  ];
}

export function registerLabPrimitives(registry: ComponentRegistry): void {
  if (!registry.getCategory('inputs_outputs')) {
    registry.registerCategory({ id: 'inputs_outputs', displayName: 'Inputs & Outputs' });
  }
  if (!registry.getCategory('logic_inputs')) {
    registry.registerCategory({ id: 'logic_inputs', displayName: 'Logic Inputs' });
  }
  if (!registry.getCategory('logic_outputs')) {
    registry.registerCategory({ id: 'logic_outputs', displayName: 'Logic Outputs' });
  }
  if (!registry.getCategory('instruments')) {
    registry.registerCategory({ id: 'instruments', displayName: 'Instruments & Probes' });
  }

  for (const def of buildLabPrimitiveDefinitions()) {
    if (!registry.getComponent(def.id)) {
      registry.registerComponent(def as any);
    }
  }
}

export function registerLogicIoPrimitives(registry: ComponentRegistry): void {
  const definitions = buildLabPrimitiveDefinitions().filter(
    (definition) => definition.id === 'logic_toggle' || definition.id === 'logic_output'
  );
  const categories = [
    { id: 'logic_inputs', displayName: 'Logic Inputs' },
    { id: 'logic_outputs', displayName: 'Logic Outputs' },
  ];

  for (const category of categories) {
    if (!registry.getCategory(category.id)) {
      registry.registerCategory(category);
    }
  }

  for (const definition of definitions) {
    if (!registry.getComponent(definition.id)) {
      registry.registerComponent(definition as any);
    }
  }
}

export { buildLabPrimitiveDefinitions };
