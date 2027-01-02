import { Net } from './Net';
import { ERCViolation } from './ERCViolation';
import { ERCRule, getERCPinType, ERCPinType } from './ERCRule';
import { buildComponentLabelMap } from '../../editor/workspace/schematicAnnotations';

/**
 * Resolves a pinKey (e.g. "componentId_PINNAME") into the component and pin instances.
 */
function resolvePinKey(pinKey: string, components: any[]): { component: any; pin: any } | null {
  const component = [...components]
    .filter((candidate) => pinKey.startsWith(`${candidate.id}_`))
    .sort((a, b) => String(b.id).length - String(a.id).length)[0];
  if (!component) return null;

  const pinNameUpper = pinKey.slice(String(component.id).length + 1).toUpperCase();
  const pin = (component.pins || []).find((p: any) => (p.name || '').toUpperCase() === pinNameUpper);
  if (!pin) return null;

  return { component, pin };
}

function getComponentLabel(component: any, labels: Map<string, { reference: string }>): string {
  if (!component) return 'unknown';
  return (
    labels.get(component.id)?.reference ||
    component.name ||
    component.definition?.displayName ||
    component.definitionId ||
    component.id
  );
}

function isOpAmpNegativeSupplyPin(component: any, pin: any): boolean {
  const identity = [
    component?.definitionId,
    component?.definition?.id,
    component?.definition?.displayName,
    component?.name,
    component?.properties?.icPartNumber,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  const pinName = String(pin?.name || '').trim().toUpperCase();
  return (
    /op.?amp|lm741|ua741|lm358|tl072|lm324/.test(identity) &&
    ['V-', 'VEE', 'VS-', 'VN'].includes(pinName)
  );
}

function isDrivenSourcePin(component: any, pin: any): boolean {
  const sourceId = String(component?.definitionId || '').toLowerCase();
  const sourcePin = String(pin?.name || '').trim().toUpperCase();
  return (
    ['battery', 'dc_voltage', 'ac_voltage', 'power_source', 'function_generator', 'digital_clock', 'logic_toggle', 'vcc'].includes(sourceId) &&
    ['+', 'POS', 'POSITIVE', 'V+', 'OUT', 'CLK', 'Y', 'Q', 'VCC'].includes(sourcePin)
  );
}

function hasPassiveDrivenPath(startNet: Net, nets: Net[], components: any[]): boolean {
  const netByPin = new Map<string, Net>();
  for (const net of nets) {
    for (const pinKey of net.connectedPins) netByPin.set(pinKey, net);
  }

  const visited = new Set<Net>();
  const pending = [startNet];
  while (pending.length > 0) {
    const net = pending.pop()!;
    if (visited.has(net)) continue;
    visited.add(net);

    for (const pinKey of net.connectedPins) {
      const resolved = resolvePinKey(pinKey, components);
      if (!resolved) continue;
      const pinType = getERCPinType(resolved.pin, resolved.component);
      if (
        pinType === 'GROUND' ||
        pinType === 'OUTPUT' ||
        pinType === 'POWER_OUT' ||
        pinType === 'BIDIRECTIONAL' ||
        isDrivenSourcePin(resolved.component, resolved.pin)
      ) {
        return true;
      }

      const definitionId = String(resolved.component.definitionId || '').toLowerCase();
      if (!/resistor|potentiometer|capacitor|inductor|fuse|switch|relay/.test(definitionId)) continue;

      for (const otherPin of resolved.component.pins || []) {
        if (otherPin === resolved.pin) continue;
        const otherPinKey = `${resolved.component.id}_${String(otherPin.name || '').toUpperCase()}`;
        const otherNet = netByPin.get(otherPinKey);
        if (otherNet && !visited.has(otherNet)) pending.push(otherNet);
      }
    }
  }

  return false;
}

function isIntentionalNegativeRailReference(
  nets: Net[],
  components: any[],
  powerOutputs: Array<{ componentId: string; pinName: string }>
): boolean {
  if (powerOutputs.length === 0) return false;
  return powerOutputs.every(({ componentId, pinName }) => {
    const source = components.find((component) => component.id === componentId);
    const sourceId = String(source?.definitionId || '').toLowerCase();
    const pin = source?.pins?.find((candidate: any) => candidate.name === pinName);
    const positivePin = String(pin?.name || '').trim().toUpperCase();
    if (!['battery', 'dc_voltage', 'ac_voltage', 'power_source'].includes(sourceId)) return false;
    if (!['+', 'POS', 'POSITIVE', 'V+'].includes(positivePin)) return false;

    const returnPin = (source?.pins || []).find((candidate: any) =>
      ['-', 'NEG', 'NEGATIVE', 'V-'].includes(String(candidate?.name || '').trim().toUpperCase())
    );
    if (!returnPin) return false;
    const returnPinKey = `${source.id}_${String(returnPin.name).toUpperCase()}`;
    const returnNet = nets.find((candidate) => candidate.connectedPins.has(returnPinKey));
    if (!returnNet) return false;
    const returnNetPins = Array.from(returnNet.connectedPins)
      .map((pinKey) => resolvePinKey(pinKey, components))
      .filter((resolved): resolved is { component: any; pin: any } => !!resolved);
    const hasGroundSymbol = returnNetPins.some(({ component }) =>
      /ground|gnd/.test(String(component.definitionId || '').toLowerCase())
    );
    return (
      !hasGroundSymbol &&
      returnNetPins.some(({ component, pin }) => isOpAmpNegativeSupplyPin(component, pin))
    );
  });
}

export class ERCEngine {
  private rules: ERCRule[] = [];

  constructor() {
    this.registerDefaultRules();
  }

  public registerRule(rule: ERCRule): void {
    this.rules.push(rule);
  }

  public getRules(): ERCRule[] {
    return this.rules;
  }

  public run(nets: Net[], components: any[]): ERCViolation[] {
    const violations: ERCViolation[] = [];
    const labels = buildComponentLabelMap(components);
    for (const rule of this.rules) {
      if (rule.enabled) {
        try {
          violations.push(...rule.run(nets, components, labels));
        } catch (e) {
          console.error(`Error running ERC rule "${rule.name}" (${rule.id}):`, e);
        }
      }
    }
    return violations;
  }

  private registerDefaultRules(): void {
    let violationCounter = 0;

    // Rule 1: Floating Pins Check
    this.registerRule({
      id: 'floating_pin',
      name: 'Floating Pins Check',
      description: 'Detects input or power-input pins that are not connected to any driving source or are completely disconnected.',
      enabled: true,
      run: (nets: Net[], components: any[]): ERCViolation[] => {
        const violations: ERCViolation[] = [];

        for (const component of components) {
          const pins = component.pins || [];
          for (const pin of pins) {
            const pinType = getERCPinType(pin, component);

            // We check INPUT and POWER_IN pins for floating/disconnected states
            if (pinType === 'INPUT' || pinType === 'POWER_IN') {
              const pinKey = `${component.id}_${(pin.name || '').toUpperCase()}`;
              
              // Find if this pin belongs to any net
              const associatedNet = nets.find(n => n.connectedPins.has(pinKey));

              if (!associatedNet) {
                // Completely disconnected input pin is floating
                violations.push({
                  id: `erc_${violationCounter++}`,
                  ruleId: 'floating_pin',
                  ruleName: 'Floating Pins Check',
                  severity: pinType === 'POWER_IN' ? 'ERROR' : 'WARNING',
                  description: `Floating Pin: Input pin "${pin.name}" on component "${component.id}" is completely disconnected.`,
                  componentId: component.id,
                  pinName: pin.name
                });
              } else {
                // Connected to a net, but check if there are any driving sources on this net
                let hasDriver = false;
                const timerId = String(component.definitionId || '').toLowerCase();
                const timerPin = String(pin.name || '').trim().toUpperCase();
                const isTimerThresholdInput =
                  timerId.includes('555') &&
                  ['TRIG', 'THRS', 'THRESH', 'THRESHOLD'].includes(timerPin);
                let hasResistor = false;
                let hasCapacitor = false;
                for (const otherPinKey of Array.from(associatedNet.connectedPins)) {
                  const resolved = resolvePinKey(otherPinKey, components);
                  if (resolved) {
                    const otherType = getERCPinType(resolved.pin, resolved.component);
                    const sourceId = String(resolved.component.definitionId || '').toLowerCase();
                    if (
                      otherType === 'OUTPUT' ||
                      otherType === 'POWER_OUT' ||
                      otherType === 'BIDIRECTIONAL' ||
                      otherType === 'GROUND' ||
                      isDrivenSourcePin(resolved.component, resolved.pin)
                    ) {
                      hasDriver = true;
                      break;
                    }
                    if (isTimerThresholdInput) {
                      hasResistor ||= sourceId.includes('resistor');
                      hasCapacitor ||= sourceId.includes('capacitor');
                    }
                  }
                }
                hasDriver ||= isTimerThresholdInput && hasResistor && hasCapacitor;
                hasDriver ||= hasPassiveDrivenPath(associatedNet, nets, components);

                if (!hasDriver) {
                  violations.push({
                    id: `erc_${violationCounter++}`,
                    ruleId: 'floating_pin',
                    ruleName: 'Floating Pins Check',
                    severity: pinType === 'POWER_IN' ? 'ERROR' : 'WARNING',
                    description: `Floating Pin: Net "${associatedNet.id}" has input pin "${pin.name}" but lacks any active driving source (Outputs, Power Rails, or Batteries).`,
                    componentId: component.id,
                    pinName: pin.name,
                    netId: associatedNet.id
                  });
                }
              }
            }
          }
        }

        return violations;
      }
    });

    // Rule 2: Isolated Nets (Nets with only one connected pin)
    this.registerRule({
      id: 'isolated_net',
      name: 'Isolated Nets Check',
      description: 'Detects nets that only have a single connected pin, meaning the net leads nowhere.',
      enabled: true,
      run: (nets: Net[], components: any[], labels?: Map<string, { reference: string }>): ERCViolation[] => {
        const violations: ERCViolation[] = [];

        for (const net of nets) {
          if (net.connectedPins.size === 1) {
            const pinKey = Array.from(net.connectedPins)[0];
            const resolved = resolvePinKey(pinKey, components);

            violations.push({
              id: `erc_${violationCounter++}`,
              ruleId: 'isolated_net',
              ruleName: 'Isolated Nets Check',
              severity: 'WARNING',
              description: `Isolated Net: Net "${net.id}" is connected to only one pin ("${getComponentLabel(resolved?.component, labels || new Map())}.${resolved?.pin?.name || pinKey}"). It is electrically isolated.`,
              componentId: resolved?.component?.id || 'unknown',
              pinName: resolved?.pin?.name,
              netId: net.id
            });
          }
        }

        return violations;
      }
    });

    // Rule 3: Output Contention (Output connected to Output)
    this.registerRule({
      id: 'output_contention',
      name: 'Output Contention Check',
      description: 'Detects logic contention caused by shorting multiple active output drivers or power supplies together on the same net.',
      enabled: true,
      run: (nets: Net[], components: any[]): ERCViolation[] => {
        const violations: ERCViolation[] = [];

        for (const net of nets) {
          const drivers: Array<{ componentId: string; pinName: string; type: ERCPinType }> = [];

          for (const pinKey of Array.from(net.connectedPins)) {
            const resolved = resolvePinKey(pinKey, components);
            if (resolved) {
              const pinType = getERCPinType(resolved.pin, resolved.component);
              if (pinType === 'OUTPUT' || pinType === 'POWER_OUT') {
                drivers.push({
                  componentId: resolved.component.id,
                  pinName: resolved.pin.name,
                  type: pinType
                });
              }
            }
          }

          // Case 3a: Multiple OUTPUT drivers connected together
          const outputs = drivers.filter(d => d.type === 'OUTPUT');
          if (outputs.length > 1) {
            violations.push({
              id: `erc_${violationCounter++}`,
              ruleId: 'output_contention',
              ruleName: 'Output Contention Check',
              severity: 'ERROR',
              description: `Output Contention: Multiple active output drivers (${outputs.map(o => `"${o.componentId}:${o.pinName}"`).join(', ')}) are connected together on Net "${net.id}". This will cause high current and logical undefined states.`,
              componentId: outputs[0].componentId,
              pinName: outputs[0].pinName,
              netId: net.id
            });
          }

          // Case 3b: Output shorted directly to a Power Supply Output
          const powerOuts = drivers.filter(d => d.type === 'POWER_OUT');
          if (outputs.length > 0 && powerOuts.length > 0) {
            violations.push({
              id: `erc_${violationCounter++}`,
              ruleId: 'output_contention',
              ruleName: 'Output Contention Check',
              severity: 'ERROR',
              description: `Output Contention: Active output driver "${outputs[0].componentId}:${outputs[0].pinName}" is shorted directly to active power supply "${powerOuts[0].componentId}:${powerOuts[0].pinName}" on Net "${net.id}". This can cause physical component damage.`,
              componentId: outputs[0].componentId,
              pinName: outputs[0].pinName,
              netId: net.id
            });
          }

          // Case 3c: Multiple power supply outputs connected together (e.g. 9V battery and 5V USB output)
          if (powerOuts.length > 1) {
            violations.push({
              id: `erc_${violationCounter++}`,
              ruleId: 'output_contention',
              ruleName: 'Output Contention Check',
              severity: 'ERROR',
              description: `Output Contention: Multiple distinct power supply outputs (${powerOuts.map(p => `"${p.componentId}:${p.pinName}"`).join(', ')}) are shorted together on Net "${net.id}". This can burn out the power supply rails.`,
              componentId: powerOuts[0].componentId,
              pinName: powerOuts[0].pinName,
              netId: net.id
            });
          }
        }

        return violations;
      }
    });

    // Rule 4: Power Short to Ground (Power connected directly to Ground)
    this.registerRule({
      id: 'power_ground_short',
      name: 'Power to Ground Short Check',
      description: 'Detects severe shorts where power rails or supply outputs are connected directly to ground rails.',
      enabled: true,
      run: (nets: Net[], components: any[]): ERCViolation[] => {
        const violations: ERCViolation[] = [];

        for (const net of nets) {
          const powers: Array<{ componentId: string; pinName: string; type: ERCPinType }> = [];
          const grounds: Array<{ componentId: string; pinName: string; type: ERCPinType }> = [];

          for (const pinKey of Array.from(net.connectedPins)) {
            const resolved = resolvePinKey(pinKey, components);
            if (resolved) {
              const pinType = getERCPinType(resolved.pin, resolved.component);
              if (pinType === 'POWER_OUT' || pinType === 'POWER_IN') {
                powers.push({
                  componentId: resolved.component.id,
                  pinName: resolved.pin.name,
                  type: pinType
                });
              } else if (pinType === 'GROUND') {
                grounds.push({
                  componentId: resolved.component.id,
                  pinName: resolved.pin.name,
                  type: pinType
                });
              }
            }
          }

          const powerOutputs = powers
            .filter((power) => power.type === 'POWER_OUT')
            .map(({ componentId, pinName }) => ({ componentId, pinName }));
          const intentionalNegativeRail =
            grounds.length > 0 &&
            isIntentionalNegativeRailReference(nets, components, powerOutputs);

          if (powerOutputs.length > 0 && grounds.length > 0 && !intentionalNegativeRail) {
            const hasSupplySource = true;
            violations.push({
              id: `erc_${violationCounter++}`,
              ruleId: 'power_ground_short',
              ruleName: 'Power to Ground Short Check',
              severity: 'ERROR',
              description: `Power Short Circuit: Direct power-to-ground connection detected on Net "${net.id}" between power pin(s) (${powers.map(p => `"${p.componentId}:${p.pinName}"`).join(', ')}) and ground pin(s) (${grounds.map(g => `"${g.componentId}:${g.pinName}"`).join(', ')}).${hasSupplySource ? ' This will short circuit the active power source!' : ''}`,
              componentId: powers[0].componentId,
              pinName: powers[0].pinName,
              netId: net.id
            });
          }
        }

        return violations;
      }
    });

    // Rule 5: Components with Missing Required Connections
    this.registerRule({
      id: 'missing_required_connection',
      name: 'Required Connections Check',
      description: 'Detects active components (such as microcontrollers) that are missing required power/ground connections, or any pin explicitly marked as required.',
      enabled: true,
      run: (_nets: Net[], components: any[]): ERCViolation[] => {
        const violations: ERCViolation[] = [];

        for (const component of components) {
          const pins = component.pins || [];
          
          // 1. Check for pins with explicit metadata.required = true
          for (const pin of pins) {
            const isExplicitlyRequired = pin.metadata?.required === true || pin.definition?.metadata?.required === true;
            if (isExplicitlyRequired && !pin.isConnected) {
              violations.push({
                id: `erc_${violationCounter++}`,
                ruleId: 'missing_required_connection',
                ruleName: 'Required Connections Check',
                severity: 'WARNING',
                description: `Missing Connection: Pin "${pin.name}" on component "${component.id}" is explicitly marked as required but is completely disconnected.`,
                componentId: component.id,
                pinName: pin.name
              });
            }
          }

          // 2. Auto-detect Microcontrollers / Active boards (like "arduino" or id/type containing MCU/board)
          const compIdUpper = (component.id || '').toUpperCase();
          const compNameUpper = (component.definition?.displayName || '').toUpperCase();
          const isMCU = 
            compIdUpper.includes('ARDUINO') || 
            compIdUpper.includes('MCU') || 
            compIdUpper.includes('MICRO') || 
            compNameUpper.includes('ARDUINO') || 
            compNameUpper.includes('MCU') || 
            compNameUpper.includes('MICROCONTROLLER') ||
            (component.definition?.manifest?.categoryId || '').toUpperCase() === 'MCUS';

          if (isMCU) {
            // Microcontrollers require power and ground
            for (const pin of pins) {
              const pinType = getERCPinType(pin, component);
              if ((pinType === 'POWER_IN' || pinType === 'GROUND') && !pin.isConnected) {
                violations.push({
                  id: `erc_${violationCounter++}`,
                  ruleId: 'missing_required_connection',
                  ruleName: 'Required Connections Check',
                  severity: 'WARNING',
                  description: `Missing Required Power: Microcontroller "${component.id}" is missing connection to its required ${pinType === 'GROUND' ? 'ground' : 'power'} pin "${pin.name}".`,
                  componentId: component.id,
                  pinName: pin.name
                });
              }
            }
          }
        }

        return violations;
      }
    });
  }
}
