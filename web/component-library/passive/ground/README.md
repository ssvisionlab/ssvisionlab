# Ground (GND)

## Purpose
The Ground (GND) component represents the absolute 0V reference node in an electronic circuit, acting as the return path for electric current and the reference node for all node voltage measurements.

## Pin Description
* **pin_gnd**: GND Terminal (Passive, Ground) - Located at `(0, 15)` on the bottom of the ground schematic symbol.
* *Note: Every complete schematic simulation requires at least one Ground component to establish the reference point for the nodal voltage equations.*

## Properties
This component does not have user-editable electrical properties because it represents a fixed, absolute 0V potential.

## Simulation Notes
In simulation, the node connected to the Ground component is assigned the index `0` and held at a constant `0V` potential. All other node voltages are calculated relative to this reference point. Standard SPICE simulation algorithms require node 0 to solve the circuit's conductance matrix.

## Applications
1. **Reference Voltage Point**: Establishing the 0V baseline reference for voltage dividers, op-amps, and signal generator waveforms.
2. **Current Return Path**: Collecting current from different sub-circuits and routing it back to the negative terminal of DC power supplies.
3. **Shielding & Noise Reduction**: Providing a common, stable low-impedance reference across multiple sub-sections of a PCB.
