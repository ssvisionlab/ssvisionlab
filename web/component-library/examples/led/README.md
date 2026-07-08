# Light-Emitting Diode (LED) Indicator component

Standard 5mm Light-Emitting Diode (LED) indicator component package for the SSVisionLab electronics simulator.

## Purpose

The LED acts as a visual status indicator by emitting light when a positive forward voltage bias is applied across its terminals.

## Pins Definition

1. **Anode** (Positive terminal):
   - **ID**: `anode`
   - **Leg**: Longer bent leg (x: 27, y: 75 on schematic canvas).
   - **Description**: Connects to positive voltage source/signal.
2. **Cathode** (Negative terminal):
   - **ID**: `cathode`
   - **Leg**: Shorter straight leg (x: 20, y: 75 on schematic canvas).
   - **Description**: Connects to GND or low voltage potential.

## Usage Guide

- LEDs must always be operated with a series current-limiting resistor to prevent damage from excessive forward current.
- Double-clicking the LED component allows the user to configure the bulb emission color dynamically.

## Future Simulation Remarks

During cycle-accurate simulation steps:
- The simulation logic monitors the potential difference: $V_{anode} - V_{cathode}$.
- If the potential exceeds the configured forward voltage drop threshold (typically $\approx 2.0\text{V}$), the status register is driven high, illuminating the LED bulb SVG on the canvas.
