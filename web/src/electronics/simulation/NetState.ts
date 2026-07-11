import { SignalState } from './SignalState';
import { SignalDriver } from './SignalDriver';

export interface NetState {
  readonly netId: string;
  state: SignalState;
  drivers: SignalDriver[];
  hasConflict: boolean;
}
