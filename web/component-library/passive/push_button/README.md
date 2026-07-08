# Push Button (Momentary Switch)

## Purpose
A Push Button (Momentary Tactile Switch) is a passive, non-polarized user-input component that establishes a temporary electrical connection while physically pressed and immediately returns to its default open state when released.

## Pin Description
* **pin_1**: Terminal 1 (Bidirectional, Passive) - Located at `(-20, 0)` on the left side of the schematic symbol.
* **pin_2**: Terminal 2 (Bidirectional, Passive) - Located at `(20, 0)` on the right side of the schematic symbol.
* *Note: Push buttons are non-polarized components; pin_1 and pin_2 are interchangeable.*

## Properties
* **Pressed State** (`prop_pressed`): The active pressed/tactile condition of the button contact dome.
  * *Type*: Enum
  * *Unit*: N/A
  * *Default Value*: "released"
  * *Validation*: Options ["pressed", "released"]

## Simulation Notes
Similar to standard switches, the push button is simulated as a dynamic variable resistance element. In the "released" state, the contact resistance is near-infinite (e.g. $10^{12}$ Ohms). In the "pressed" state, the resistance drops to near-zero (e.g. $10^{-3}$ Ohms), creating a short between `pin_1` and `pin_2`.

## Applications
1. **User Reset Switches**: Triggering microcontrollers or digital ICs into system reset routines (Active-Low Reset).
2. **Pulse Triggering**: Generating short single-pulse transitions for timing, counter, or interrupt circuits.
3. **User Action Inputs**: Registering keystrokes, settings adjustment clicks, or keyboard triggers.
