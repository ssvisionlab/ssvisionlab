# Family Definitions

This document catalogs and defines every standard component family in the SSVisionLab Symbol Library v2.0. Each family serves a distinct class of schematic operations and dictates the underlying geometric, connection, and simulation behavior of its inheritors.

---

## Family A: Two Terminal (Bilateral / Polar Passives)
* **Underlying Template**: `two_terminal`
* **Characteristics**: Two terminal connections aligned horizontally. Symmetrical across both X and Y axes (except for polar elements like capacitors and diodes, which remain geometrically centered).
* **Grid Spacing**: $50 \times 30$ viewBox.
* **Pin Terminals**: Left Pin at $(-20, 0)$, Right Pin at $(20, 0)$.
* **Representative Examples**:
  * Resistors (Standard, Thermistors, Photoresistors)
  * Capacitors (Ceramic, Electrolytic, Tantalum)
  * Inductors
  * Fuses / Circuit Breakers
  * Diodes (Signal, Schottky, Varactor)
  * Zener Diodes
  * Batteries and DC power cells
  * LEDs (Light-Emitting Diodes)

---

## Family B: Three Terminal (Active Components & Regulators)
* **Underlying Template**: `three_terminal`
* **Characteristics**: Three terminals spaced dynamically around a $1:1$ square layout. Typically asymmetrical across at least one axis, requiring careful mirroring transforms.
* **Grid Spacing**: $50 \times 50$ viewBox.
* **Representative Examples**:
  * Potentiometers (Terminals A & B horizontal, wiper vertical)
  * Bipolar Junction Transistors (NPN, PNP)
  * Metal-Oxide-Semiconductor Field-Effect Transistors (N-Channel / P-Channel MOSFETs)
  * Junction Field-Effect Transistors (JFETs)
  * Three-Terminal Voltage Regulators (e.g., LM7805)

---

## Family C: Logic Gates (Combinational Blocks)
* **Underlying Template**: `logic_gate`
* **Characteristics**: One or more inputs located on the left margin; exactly one output terminal on the right. Standardized IEEE shape contours representing logical operators.
* **Grid Spacing**: $50 \times 40$ viewBox.
* **Representative Examples**:
  * Buffer / Driver Gates
  * NOT Gate (Inverter with negation bubble)
  * AND Gate
  * NAND Gate (AND body with negation bubble)
  * OR Gate
  * NOR Gate (OR body with negation bubble)
  * XOR (Exclusive OR) Gate
  * XNOR Gate

---

## Family D: Sequential Logic (Clocked / State Elements)
* **Underlying Template**: `rectangular_ic` or `large_ic`
* **Characteristics**: Edge-triggered clock inputs, synchronous controls, and feedback states. Rectangular block layout with strict side-divided pins.
* **Grid Spacing**: Multiples of $10\text{px}$ based on pin count.
* **Representative Examples**:
  * SR Latches / D Latches
  * D Flip-Flops (with asynchronous Set/Reset)
  * JK Flip-Flops
  * T Flip-Flops
  * Shift Registers (e.g., 4-bit, 8-bit serial-in parallel-out)
  * Binary Counters (4-bit and 8-bit ripple counters)

---

## Family E: Arithmetic Blocks (Data Operators)
* **Underlying Template**: `rectangular_ic`
* **Characteristics**: Parallel multi-bit bus connections, control flags, and output registers.
* **Grid Spacing**: $60 \times 80$ or larger.
* **Representative Examples**:
  * Half Adders and Full Adders
  * Half Subtractors and Full Subtractors
  * Magnitude Comparators
  * Decoders (e.g., 2-to-4, 3-to-8 line decoders)
  * Multiplexers (Mux) and Demultiplexers (Demux)

---

## Family F: Analog (Linear Integrated Circuits)
* **Underlying Template**: `three_terminal` (for simple sub-circuits) or `rectangular_ic`
* **Characteristics**: Triangular or rectangular shapes modeling high gain, differential inputs, and feedback paths.
* **Grid Spacing**: Standardized shapes (e.g., $50 \times 50$ for triangular Op-Amp).
* **Representative Examples**:
  * Operational Amplifiers (Op-Amps, e.g., LM741, TL072)
  * Analog Voltage Comparators (e.g., LM311, LM393)
  * Active Filter Blocks

---

## Family G: Voltage Sources (Power & Signal Generators)
* **Underlying Template**: `source`
* **Characteristics**: Circular symbols providing electrical energy or signal stimulus. Oriented vertically.
* **Grid Spacing**: $50 \times 50$ circular viewBox.
* **Representative Examples**:
  * Ideal DC Voltage Sources
  * Ideal AC Voltage Sources
  * Constant Current Sources
  * Pulse / Function Generators
  * VCC / VDD / VSS Terminal Symbols

---

## Family H: Integrated Circuits (Standard SOP / DIP Packages)
* **Underlying Template**: `rectangular_ic`
* **Characteristics**: Block structures with arbitrary pin configs mapped to dual-inline pins. Pin number 1 begins top-left, wrapping counter-clockwise.
* **Representative Examples**:
  * 555 Timer ICs
  * Logic Gate Arrays (e.g., 7400 Quad NAND, 7408 Quad AND)
  * Motor Drivers (e.g., L293D)

---

## Family I: Virtual Instruments (Diagnostic & Measuring Devices)
* **Underlying Template**: `instrument`
* **Characteristics**: Multi-channel diagnostic interfaces with display screen sections on-symbol and measuring probes.
* **Representative Examples**:
  * Digital Voltmeter
  * Digital Ammeter
  * Virtual Oscilloscope Inputs
  * Logic Analyzer Pod Connectors

---

## Family J: Memory (Storage Arrays)
* **Underlying Template**: `large_ic`
* **Characteristics**: Separated Address bus inputs (left), Data bus pins (right), and Control lines (bottom).
* **Representative Examples**:
  * Static Random-Access Memory (SRAM)
  * Read-Only Memory (ROM)
  * Flash Memory Blocks

---

## Family K: MCU & FPGA (Programmable Systems)
* **Underlying Template**: `large_ic`
* **Characteristics**: High-density peripheral clusters, bus pins, and specialized hardware pins (reset, clock, power).
* **Representative Examples**:
  * ATmega328P Microcontroller
  * STM32F103 (Blue Pill Pinout)
  * ESP32 DevKit Layout
  * Basys 3 Artix-7 FPGA Block
