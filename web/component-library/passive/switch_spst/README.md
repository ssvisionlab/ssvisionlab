# SPST Toggle Switch

## Purpose
An SPST (Single-Pole Single-Throw) Switch is a passive mechanical component used to connect or disconnect a single electrical conduction path, making it the most fundamental device for power control and signal routing.

## Pin Description
* **pin_1**: Terminal 1 (Bidirectional, Passive) - Located at `(-20, 0)` on the left.
* **pin_2**: Terminal 2 (Bidirectional, Passive) - Located at `(20, 0)` on the right.
* *Note: SPST switches are completely non-polarized and bidirectional.*

## Properties
* **State** (`prop_state`): The open or closed mechanical contact state of the switch lever.
  * *Type*: Enum
  * *Unit*: N/A
  * *Default Value*: "open"
  * *Validation*: Options ["open", "closed"]

## Simulation Notes
The switch is simulated dynamically as an ideal variable resistance element. When the State is "open", the internal model exhibits near-infinite resistance (e.g. $10^{12}$ Ohms), creating an open circuit. When "closed", it exhibits near-zero on-state contact resistance (e.g. $10^{-3}$ Ohms), effectively shorting `pin_1` and `pin_2`.

## Applications
1. **Power Interruption**: Safely isolating power supplies from downstream circuits.
2. **Signal Routing**: Manually connecting reference pull-up/pull-down voltages to microcontroller inputs.
3. **User Mode Selection**: Controlling operation mode states in digital logic systems.
