import { ERCViolation } from './ERCViolation';
import { Net } from './Net';

export type ERCPinType =
  | 'INPUT'
  | 'OUTPUT'
  | 'BIDIRECTIONAL'
  | 'POWER_IN'
  | 'POWER_OUT'
  | 'PASSIVE'
  | 'GROUND';

export interface ERCRule {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  run(nets: Net[], components: any[], labels?: Map<string, { reference: string }>): ERCViolation[];
}

/**
 * Maps a generic runtime Pin and its parent Component to one of the 7 supported ERC pin types.
 */
export function getERCPinType(pin: any, parentComponent: any): ERCPinType {
  // Respect explicit metadata overrides first
  if (pin.metadata?.ercPinType) {
    const ercType = String(pin.metadata.ercPinType).toUpperCase();
    if (['INPUT', 'OUTPUT', 'BIDIRECTIONAL', 'POWER_IN', 'POWER_OUT', 'PASSIVE', 'GROUND'].includes(ercType)) {
      return ercType as ERCPinType;
    }
  }

  // Fallback to definition metadata if present
  if (pin.definition?.metadata?.ercPinType) {
    const ercType = String(pin.definition.metadata.ercPinType).toUpperCase();
    if (['INPUT', 'OUTPUT', 'BIDIRECTIONAL', 'POWER_IN', 'POWER_OUT', 'PASSIVE', 'GROUND'].includes(ercType)) {
      return ercType as ERCPinType;
    }
  }

  const nameUpper = (pin.name || '').toUpperCase();
  const idUpper = (pin.id || '').toUpperCase();
  const typeUpper = (pin.electricalType || pin.type || '').toUpperCase();
  const parentIdentity = [
    parentComponent?.definitionId,
    parentComponent?.definition?.id,
    parentComponent?.definition?.displayName,
    parentComponent?.name,
    parentComponent?.properties?.icPartNumber,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  const isOpAmp =
    /op.?amp|lm741|ua741|lm358|tl072|lm324/.test(parentIdentity);

  if (isOpAmp && ['V-', 'VEE', 'VS-', 'VN'].includes(nameUpper)) {
    return 'POWER_IN';
  }

  // GROUND
  if (
    typeUpper === 'GROUND' || 
    typeUpper === 'GND' || 
    nameUpper === 'GND' || 
    nameUpper === 'GROUND' || 
    nameUpper === 'GND_PIN' ||
    nameUpper === 'NEG' ||
    nameUpper === 'NEGATIVE' ||
    nameUpper === 'V-' ||
    nameUpper === '-' || 
    idUpper.includes('GND') ||
    idUpper.includes('GROUND') ||
    idUpper === 'NEGATIVE' ||
    idUpper === 'NEG'
  ) {
    return 'GROUND';
  }

  // POWER (POWER_IN vs POWER_OUT)
  if (
    typeUpper === 'POWER' || 
    typeUpper === 'PWR' ||
    nameUpper === 'VCC' || 
    nameUpper === 'VDD' || 
    nameUpper === '5V' || 
    nameUpper === '3V3' || 
    nameUpper === '12V' || 
    nameUpper === 'POS' ||
    nameUpper === 'POSITIVE' ||
    nameUpper === 'V+' ||
    nameUpper === '+' || 
    idUpper.includes('POSITIVE') ||
    idUpper === 'POS' ||
    idUpper === 'VCC' ||
    idUpper === 'VDD'
  ) {
    // Determine if parent is a power source (e.g. Battery, DC Source, Voltage Regulator output)
    const parentDefUpper = (parentComponent?.definitionId || '').toUpperCase();
    const parentIdUpper = (parentComponent?.definition?.id || parentComponent?.id || '').toUpperCase();
    const parentTypeUpper = (parentComponent?.definition?.metadata?.electrical?.type || parentComponent?.type || '').toUpperCase();

    const isPowerSource = 
      parentDefUpper.includes('BATTERY') ||
      parentDefUpper.includes('DC_VOLTAGE') ||
      parentDefUpper.includes('AC_VOLTAGE') ||
      parentDefUpper.includes('POWER_SOURCE') ||
      parentDefUpper.includes('VOLTAGE_REF') ||
      parentIdUpper.includes('BATTERY') || 
      parentIdUpper.includes('SOURCE') || 
      parentIdUpper.includes('SUPPLY') ||
      parentTypeUpper.includes('BATTERY') || 
      parentTypeUpper.includes('SOURCE') || 
      parentTypeUpper.includes('DC_SOURCE') ||
      idUpper === 'POSITIVE' || 
      nameUpper === 'POS' ||
      nameUpper === '+';

    return isPowerSource ? 'POWER_OUT' : 'POWER_IN';
  }

  // INPUT
  if (typeUpper === 'INPUT' || pin.direction === 'in' || typeUpper === 'IN') {
    return 'INPUT';
  }

  // OUTPUT
  if (typeUpper === 'OUTPUT' || pin.direction === 'out' || typeUpper === 'OUT') {
    return 'OUTPUT';
  }

  // BIDIRECTIONAL
  if (typeUpper === 'BIDIRECTIONAL' || typeUpper === 'IO' || typeUpper === 'I_O' || pin.direction === 'inout') {
    return 'BIDIRECTIONAL';
  }

  // PASSIVE (Default, e.g. Resistors, Capacitors, Diodes, etc.)
  return 'PASSIVE';
}
