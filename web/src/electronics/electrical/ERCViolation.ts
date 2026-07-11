export type ERCViolationSeverity = 'ERROR' | 'WARNING' | 'INFO';

export interface ERCViolation {
  id: string;
  ruleId: string;
  ruleName: string;
  severity: ERCViolationSeverity;
  description: string;
  componentId: string;
  pinName?: string;
  netId?: string;
}
