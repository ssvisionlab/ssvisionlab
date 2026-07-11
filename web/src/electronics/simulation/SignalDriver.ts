import { SignalState } from './SignalState';

export interface SignalDriver {
  componentId: string;
  pinName: string;
  state: SignalState;
}

export interface SignalConflict {
  netId: string;
  drivers: SignalDriver[];
  description: string;
}
