import { Component } from '../component/Component';
import { SimulationComponent } from './SimulationComponent';
import { SimulationContext } from './SimulationContext';
import { BatterySimulationComponent } from './components/BatterySimulationComponent';
import { SwitchSimulationComponent } from './components/SwitchSimulationComponent';
import { LedSimulationComponent } from './components/LedSimulationComponent';
import { ResistorSimulationComponent } from './components/ResistorSimulationComponent';
import { GroundSimulationComponent } from './components/GroundSimulationComponent';
import { LogicToggleSimulationComponent } from './components/LogicToggleSimulationComponent';
import { NotGateSimulationComponent } from './components/NotGateSimulationComponent';
import { BufferGateSimulationComponent } from './components/BufferGateSimulationComponent';
import { AndGateSimulationComponent } from './components/AndGateSimulationComponent';
import { OrGateSimulationComponent } from './components/OrGateSimulationComponent';
import { NandGateSimulationComponent } from './components/NandGateSimulationComponent';
import { NorGateSimulationComponent } from './components/NorGateSimulationComponent';
import { XorGateSimulationComponent } from './components/XorGateSimulationComponent';
import { XnorGateSimulationComponent } from './components/XnorGateSimulationComponent';
import { SRLatchSimulationComponent } from './components/SRLatchSimulationComponent';
import { DLatchSimulationComponent } from './components/DLatchSimulationComponent';
import { DFlipFlopSimulationComponent } from './components/DFlipFlopSimulationComponent';
import { JKFlipFlopSimulationComponent } from './components/JKFlipFlopSimulationComponent';
import { TFlipFlopSimulationComponent } from './components/TFlipFlopSimulationComponent';
import { HalfAdderSimulationComponent } from './components/HalfAdderSimulationComponent';
import { FullAdderSimulationComponent } from './components/FullAdderSimulationComponent';
import { HalfSubtractorSimulationComponent } from './components/HalfSubtractorSimulationComponent';
import { FullSubtractorSimulationComponent } from './components/FullSubtractorSimulationComponent';
import { ComparatorSimulationComponent } from './components/ComparatorSimulationComponent';
import { Register1BitSimulationComponent } from './components/Register1BitSimulationComponent';
import { Register4BitSimulationComponent } from './components/Register4BitSimulationComponent';
import { Register8BitSimulationComponent } from './components/Register8BitSimulationComponent';
import { ShiftRegister4BitSimulationComponent } from './components/ShiftRegister4BitSimulationComponent';
import { Counter4BitSimulationComponent } from './components/Counter4BitSimulationComponent';
import { Counter8BitSimulationComponent } from './components/Counter8BitSimulationComponent';

// New Sprint W3 Components
import {
  Multiplexer2to1SimulationComponent,
  Multiplexer4to1SimulationComponent,
  Multiplexer8to1SimulationComponent,
  Demultiplexer1to2SimulationComponent,
  Demultiplexer1to4SimulationComponent,
  Demultiplexer1to8SimulationComponent
} from './components/MuxDemuxSimulationComponents';

import {
  PriorityEncoderSimulationComponent,
  BinaryEncoderSimulationComponent,
  BinaryDecoderSimulationComponent,
  BcdToSevenSegmentSimulationComponent
} from './components/EncDecSimulationComponents';

import {
  TriStateBufferSimulationComponent,
  BusTransceiverSimulationComponent,
  BusSplitterSimulationComponent,
  BusJoinerSimulationComponent
} from './components/BusSimulationComponents';

import {
  ClockGeneratorSimulationComponent,
  PulseGeneratorSimulationComponent,
  FrequencyDividerSimulationComponent,
  MonostableSimulationComponent,
  AstableSimulationComponent,
  RingOscillatorSimulationComponent,
  PllAbstractionSimulationComponent
} from './components/SignalGenSimulationComponents';

import {
  FsmBaseSimulationComponent,
  ProgramCounterSimulationComponent,
  InstructionRegisterSimulationComponent,
  AccumulatorRegisterSimulationComponent,
  StatusRegisterSimulationComponent
} from './components/ProcessorSimulationComponents';

import {
  CarryLookaheadAdderSimulationComponent,
  BarrelShifterSimulationComponent,
  ArithmeticShiftUnitSimulationComponent,
  Comparator4BitSimulationComponent,
  Comparator8BitSimulationComponent,
  Alu4BitSimulationComponent,
  Alu8BitSimulationComponent
} from './components/ArithmeticSimulationComponents';

import {
  RamSimulationComponent,
  RomSimulationComponent,
  EepromSimulationComponent
} from './components/MemorySimulationComponents';

import { McuComponent } from '../mcu/McuComponent';

export type SimulationComponentCreator = (comp: Component) => SimulationComponent;

export class SimulationComponentFactory {
  private static creators = new Map<string, SimulationComponentCreator>([
    ['battery', (comp) => new BatterySimulationComponent(comp)],
    ['switch', (comp) => new SwitchSimulationComponent(comp)],
    ['switch_spst', (comp) => new SwitchSimulationComponent(comp)],
    ['spst_switch', (comp) => new SwitchSimulationComponent(comp)],
    ['push_button', (comp) => new SwitchSimulationComponent(comp)],
    ['led', (comp) => new LedSimulationComponent(comp)],
    ['resistor', (comp) => new ResistorSimulationComponent(comp)],
    ['ground', (comp) => new GroundSimulationComponent(comp)],
    ['logic_toggle', (comp) => new LogicToggleSimulationComponent(comp)],
    ['not_gate', (comp) => new NotGateSimulationComponent(comp)],
    ['buffer_gate', (comp) => new BufferGateSimulationComponent(comp)],
    ['and_gate', (comp) => new AndGateSimulationComponent(comp)],
    ['or_gate', (comp) => new OrGateSimulationComponent(comp)],
    ['nand_gate', (comp) => new NandGateSimulationComponent(comp)],
    ['nor_gate', (comp) => new NorGateSimulationComponent(comp)],
    ['xor_gate', (comp) => new XorGateSimulationComponent(comp)],
    ['xnor_gate', (comp) => new XnorGateSimulationComponent(comp)],
    ['sr_latch', (comp) => new SRLatchSimulationComponent(comp)],
    ['d_latch', (comp) => new DLatchSimulationComponent(comp)],
    ['d_flip_flop', (comp) => new DFlipFlopSimulationComponent(comp)],
    ['jk_flip_flop', (comp) => new JKFlipFlopSimulationComponent(comp)],
    ['t_flip_flop', (comp) => new TFlipFlopSimulationComponent(comp)],
    ['half_adder', (comp) => new HalfAdderSimulationComponent(comp)],
    ['full_adder', (comp) => new FullAdderSimulationComponent(comp)],
    ['half_subtractor', (comp) => new HalfSubtractorSimulationComponent(comp)],
    ['full_subtractor', (comp) => new FullSubtractorSimulationComponent(comp)],
    ['comparator', (comp) => new ComparatorSimulationComponent(comp)],
    ['register_1bit', (comp) => new Register1BitSimulationComponent(comp)],
    ['register_4bit', (comp) => new Register4BitSimulationComponent(comp)],
    ['register_8bit', (comp) => new Register8BitSimulationComponent(comp)],
    ['shift_register_4bit', (comp) => new ShiftRegister4BitSimulationComponent(comp)],
    ['counter_4bit', (comp) => new Counter4BitSimulationComponent(comp)],
    ['counter_8bit', (comp) => new Counter8BitSimulationComponent(comp)],

    // Mux / Demux
    ['mux_2to1', (comp) => new Multiplexer2to1SimulationComponent(comp)],
    ['mux_4to1', (comp) => new Multiplexer4to1SimulationComponent(comp)],
    ['mux_8to1', (comp) => new Multiplexer8to1SimulationComponent(comp)],
    ['demux_1to2', (comp) => new Demultiplexer1to2SimulationComponent(comp)],
    ['demux_1to4', (comp) => new Demultiplexer1to4SimulationComponent(comp)],
    ['demux_1to8', (comp) => new Demultiplexer1to8SimulationComponent(comp)],

    // Encoders / Decoders
    ['priority_encoder', (comp) => new PriorityEncoderSimulationComponent(comp)],
    ['binary_encoder', (comp) => new BinaryEncoderSimulationComponent(comp)],
    ['binary_decoder', (comp) => new BinaryDecoderSimulationComponent(comp)],
    ['bcd_to_seven_segment', (comp) => new BcdToSevenSegmentSimulationComponent(comp)],

    // Bus / Buffers
    ['tristate_buffer', (comp) => new TriStateBufferSimulationComponent(comp)],
    ['bus_transceiver', (comp) => new BusTransceiverSimulationComponent(comp)],
    ['bus_splitter', (comp) => new BusSplitterSimulationComponent(comp)],
    ['bus_joiner', (comp) => new BusJoinerSimulationComponent(comp)],

    // Signal Generators / Oscillators
    ['clock_generator', (comp) => new ClockGeneratorSimulationComponent(comp)],
    ['pulse_generator', (comp) => new PulseGeneratorSimulationComponent(comp)],
    ['frequency_divider', (comp) => new FrequencyDividerSimulationComponent(comp)],
    ['monostable', (comp) => new MonostableSimulationComponent(comp)],
    ['astable', (comp) => new AstableSimulationComponent(comp)],
    ['ring_oscillator', (comp) => new RingOscillatorSimulationComponent(comp)],
    ['pll_abstraction', (comp) => new PllAbstractionSimulationComponent(comp)],

    // Processor Core Components
    ['fsm_base', (comp) => new FsmBaseSimulationComponent(comp)],
    ['program_counter', (comp) => new ProgramCounterSimulationComponent(comp)],
    ['instruction_register', (comp) => new InstructionRegisterSimulationComponent(comp)],
    ['accumulator_register', (comp) => new AccumulatorRegisterSimulationComponent(comp)],
    ['status_register', (comp) => new StatusRegisterSimulationComponent(comp)],

    // Arithmetic
    ['carry_lookahead_adder', (comp) => new CarryLookaheadAdderSimulationComponent(comp)],
    ['barrel_shifter', (comp) => new BarrelShifterSimulationComponent(comp)],
    ['arithmetic_shift_unit', (comp) => new ArithmeticShiftUnitSimulationComponent(comp)],
    ['comparator_4bit', (comp) => new Comparator4BitSimulationComponent(comp)],
    ['comparator_8bit', (comp) => new Comparator8BitSimulationComponent(comp)],
    ['alu_4bit', (comp) => new Alu4BitSimulationComponent(comp)],
    ['alu_8bit', (comp) => new Alu8BitSimulationComponent(comp)],

    // Memory
    ['ram_framework', (comp) => new RamSimulationComponent(comp)],
    ['rom_framework', (comp) => new RomSimulationComponent(comp)],
    ['eeprom_framework', (comp) => new EepromSimulationComponent(comp)],

    // MCU Core
    ['mcu_core', (comp) => new McuComponent(comp)]
  ]);

  /**
   * Registers a factory creator for a given component definition ID.
   */
  public static registerCreator(definitionId: string, creator: SimulationComponentCreator): void {
    this.creators.set(definitionId, creator);
  }

  /**
   * Unregisters a factory creator.
   */
  public static unregisterCreator(definitionId: string): void {
    this.creators.delete(definitionId);
  }

  /**
   * Clears all registered creators.
   */
  public static clear(): void {
    this.creators.clear();
  }

  /**
   * Creates a simulation component instance based on the placed workspace component.
   */
  public static create(comp: Component): SimulationComponent {
    const creator = this.creators.get(comp.definitionId);
    if (creator) {
      return creator(comp);
    }
    return new DefaultSimulationComponent(comp);
  }
}

/**
 * Fallback simulation component implementing the unified lifecycle with empty behaviors.
 * Used for passive or unregistered components.
 */
class DefaultSimulationComponent implements SimulationComponent {
  public readonly id: string;
  protected component: Component;

  constructor(component: Component) {
    this.id = component.id;
    this.component = component;
  }

  public initialize(_context: SimulationContext): void {
    // Empty default initialization
  }

  public evaluate(_context: SimulationContext): void {
    // Empty default evaluation
  }

  public commit(_context: SimulationContext): void {
    // Empty default commit
  }

  public reset(): void {
    // Reset specific common properties (like LED state) if applicable, 
    // keeping it backwards-compatible with pre-existing logic.
    if (this.component.definitionId === 'led') {
      this.component.properties.on = false;
    }
  }

  public cleanup(): void {
    // Empty default cleanup
  }
}
