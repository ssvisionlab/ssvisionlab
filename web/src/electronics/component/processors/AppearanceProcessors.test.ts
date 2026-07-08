import test from 'node:test';
import assert from 'node:assert/strict';
import { ResistorProcessor } from './ResistorProcessor.ts';
import { LedProcessor } from './LedProcessor.ts';

class FakeElement {
  public readonly children: FakeElement[] = [];
  public readonly style: Record<string, string> = {};
  private readonly attributes = new Map<string, string>();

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
