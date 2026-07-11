import test from 'node:test';
import assert from 'node:assert/strict';
import { ResistorProcessor } from './ResistorProcessor.ts';
import { LedProcessor } from './LedProcessor.ts';
import { BatteryProcessor } from './BatteryProcessor.ts';
import { CapacitorProcessor } from './CapacitorProcessor.ts';
import { DiodeProcessor } from './DiodeProcessor.ts';
import { ZenerDiodeProcessor } from './ZenerDiodeProcessor.ts';
import { GroundProcessor } from './GroundProcessor.ts';
import { FuseProcessor } from './FuseProcessor.ts';
import { PotentiometerProcessor } from './PotentiometerProcessor.ts';

class FakeElement {
  public readonly children: FakeElement[] = [];
  public readonly style: Record<string, string> = {};
  private readonly attributes = new Map<string, string>();
  public textContent: string = '';

  public setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  public getAttribute(name: string): string | null {
    return this.attributes.has(name) ? this.attributes.get(name)! : null;
  }

  public querySelector(selector: string): FakeElement | null {
    if (selector.startsWith('#')) {
      const id = selector.slice(1);
      return this.findById(id);
    }
    return null;
  }

  public querySelectorAll(selector: string): FakeElement[] {
    if (selector === 'rect') {
      return this.children.filter(child => child instanceof FakeElement) as FakeElement[];
    }
    if (selector === 'path') {
      return this.children.filter(child => child instanceof FakeElement) as FakeElement[];
    }
    return [];
  }

  public appendChild(child: FakeElement): void {
    this.children.push(child);
  }

  private findById(id: string): FakeElement | null {
    if (this.getAttribute('id') === id) {
      return this;
    }
    for (const child of this.children) {
      const found = child.findById(id);
      if (found) return found;
    }
    return null;
  }
}

test('ResistorProcessor maps resistance properties to band colors', () => {
  const svg = new FakeElement();
  const band1 = new FakeElement();
  band1.setAttribute('id', 'resistor-band-1');
  const band2 = new FakeElement();
  band2.setAttribute('id', 'resistor-band-2');
  const band3 = new FakeElement();
  band3.setAttribute('id', 'resistor-band-3');
  const band4 = new FakeElement();
  band4.setAttribute('id', 'resistor-band-4');

  svg.appendChild(band1);
  svg.appendChild(band2);
  svg.appendChild(band3);
  svg.appendChild(band4);

  const processor = new ResistorProcessor();
  processor.process(svg as unknown as SVGElement, {
    properties: { resistance: '4k7', tolerance: '5%' }
  } as any);

  assert.equal(band1.getAttribute('fill'), '#EAB308');
  assert.equal(band2.getAttribute('fill'), '#A855F7');
  assert.equal(band3.getAttribute('fill'), '#EF4444');
  assert.equal(band4.getAttribute('fill'), '#D97706');
});

test('LedProcessor updates dome and die colors from LED properties', () => {
  const svg = new FakeElement();
  const dome = new FakeElement();
  dome.setAttribute('id', 'led-dome');
  const collar = new FakeElement();
  collar.setAttribute('id', 'led-collar');
  const die = new FakeElement();
  die.setAttribute('id', 'led-die');
  const highlight = new FakeElement();
  highlight.setAttribute('id', 'led-highlight');

  svg.appendChild(dome);
  svg.appendChild(collar);
  svg.appendChild(die);
  svg.appendChild(highlight);

  const processor = new LedProcessor();
  processor.process(svg as unknown as SVGElement, {
    properties: { on: true, color: '#00ff00' }
  } as any);

  assert.equal(dome.getAttribute('fill'), '#00ff00');
  assert.equal(collar.getAttribute('fill'), '#00ff00');
  assert.equal(die.getAttribute('fill'), '#00ff00');
  assert.equal(highlight.getAttribute('stroke'), '#FFFFFF');
  assert.equal(svg.style.filter?.includes('#00ff00'), true);
});

test('BatteryProcessor updates voltage label text', () => {
  const svg = new FakeElement();
  const label = new FakeElement();
  label.setAttribute('id', 'value-label');
  svg.appendChild(label);

  const processor = new BatteryProcessor();
  processor.process(svg as unknown as SVGElement, {
    properties: { voltage: '12' }
  } as any);

  assert.equal(label.textContent, '12V');
});

test('CapacitorProcessor updates capacitance label text', () => {
  const svg = new FakeElement();
  const label = new FakeElement();
  label.setAttribute('id', 'value-label');
  svg.appendChild(label);

  const processor = new CapacitorProcessor();
  processor.process(svg as unknown as SVGElement, {
    properties: { capacitance: '22uF' }
  } as any);

  assert.equal(label.textContent, '22uF');
});

test('DiodeProcessor updates cathode band position and highlight', () => {
  const svg = new FakeElement();
  const band = new FakeElement();
  band.setAttribute('id', 'cathode_band');
  svg.appendChild(band);

  const processor = new DiodeProcessor();
  
  // Normal non-highlighted
  processor.process(svg as unknown as SVGElement, {
    properties: { orientation: 'normal', cathodeHighlight: false }
  } as any);
  assert.equal(band.getAttribute('x'), '4.5');
  assert.equal(band.getAttribute('fill'), '#94A3B8');

  // Reversed and highlighted
  processor.process(svg as unknown as SVGElement, {
    properties: { orientation: 'reversed', cathodeHighlight: true }
  } as any);
  assert.equal(band.getAttribute('x'), '-7.5');
  assert.equal(band.getAttribute('fill'), '#EF4444');
});

test('ZenerDiodeProcessor updates label text', () => {
  const svg = new FakeElement();
  const label = new FakeElement();
  label.setAttribute('id', 'value-label');
  svg.appendChild(label);

  const processor = new ZenerDiodeProcessor();
  processor.process(svg as unknown as SVGElement, {
    properties: { zenerVoltage: '4.7V' }
  } as any);

  assert.equal(label.textContent, '4.7V');
});

test('GroundProcessor alters plate dimensions based on groundType', () => {
  const svg = new FakeElement();
  const p1 = new FakeElement();
  p1.setAttribute('id', 'plate_1');
  const p2 = new FakeElement();
  p2.setAttribute('id', 'plate_2');
  const p3 = new FakeElement();
  p3.setAttribute('id', 'plate_3');
  
  svg.appendChild(p1);
  svg.appendChild(p2);
  svg.appendChild(p3);

  const processor = new GroundProcessor();

  // Digital ground (Triangle)
  processor.process(svg as unknown as SVGElement, {
    properties: { groundType: 'digital' }
  } as any);
  assert.equal(p1.getAttribute('x1'), '-10');
  assert.equal(p2.getAttribute('x2'), '0');
  assert.equal(p3.getAttribute('y2'), '5');

  // Standard ground
  processor.process(svg as unknown as SVGElement, {
    properties: { groundType: 'standard' }
  } as any);
  assert.equal(p1.getAttribute('x1'), '-12');
  assert.equal(p2.getAttribute('x1'), '-7');
  assert.equal(p3.getAttribute('x2'), '2');
});

test('FuseProcessor updates filament shape on blown state', () => {
  const svg = new FakeElement();
  const filament = new FakeElement();
  filament.setAttribute('id', 'filament');
  svg.appendChild(filament);

  const processor = new FuseProcessor();

  // Healthy
  processor.process(svg as unknown as SVGElement, {
    properties: { blown: false }
  } as any);
  assert.equal(filament.getAttribute('opacity'), '1.0');
  assert.equal(filament.getAttribute('stroke'), '#D97706');

  // Blown
  processor.process(svg as unknown as SVGElement, {
    properties: { blown: true }
  } as any);
  assert.equal(filament.getAttribute('opacity'), '0.5');
  assert.equal(filament.getAttribute('stroke'), '#64748B');
});

test('PotentiometerProcessor updates label and wiper angle', () => {
  const svg = new FakeElement();
  const label = new FakeElement();
  label.setAttribute('id', 'value-label');
  const arrow = new FakeElement();
  arrow.setAttribute('id', 'wiper_arrow');
  
  svg.appendChild(label);
  svg.appendChild(arrow);

  const processor = new PotentiometerProcessor();
  processor.process(svg as unknown as SVGElement, {
    properties: { resistance: '50k', wiperPosition: 0 }
  } as any);

  assert.equal(label.textContent, '50k');
  assert.equal(arrow.getAttribute('transform'), 'rotate(-135)');
});

