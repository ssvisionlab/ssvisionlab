import { SimulationContext } from './SimulationContext';

export interface SimulationComponent {
  readonly id: string;
  initialize(context: SimulationContext): void;
  evaluate(context: SimulationContext): void;
  commit(context: SimulationContext): void;
  reset(): void;
  cleanup(): void;
}
