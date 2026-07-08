# Fuse (Overcurrent Protection)

## Purpose
A Fuse is a polarized-independent, safety component that provides overcurrent protection by physically melting its internal sacrificial metal wire when the circuit current exceeds a specified limit, permanently opening the conduction path to safeguard downstream devices.

## Pin Description
* **pin_1**: Terminal 1 (Bidirectional, Passive) - Located at `(-15, 0)` on the left.
* **pin_2**: Terminal 2 (Bidirectional, Passive) - Located at `(15, 0)` on the right.
* *Note: Fuses are completely non-polarized and bidirectional; pin_1 and pin_2 are interchangeable.*

## Properties
* **Current Rating** (`prop_current_rating`): The continuous current threshold above which the fuse begins to melt and blow.
  * *Type*: Numeric
  * *Unit*: Ampere (A)
  * *Default Value*: 1 A
  * *Validation*: Minimum 0 A
  * *Standard Source*: StandardCurrentRatings (0.5A, 1A, 2A, 5A, 10A)
* **Blow State** (`prop_blown`): The physical state of the internal fusible link.
  * *Type*: Enum
  * *Unit*: N/A
  * *Default Value*: "intact"
  * *Validation*: Options ["intact", "blown"]

## Simulation Notes
The fuse is simulated as a dynamic two-state variable resistance. In the "intact" state, the model is a very low series resistance (e.g. $0.05$ Ohms). The simulation engine continuously monitors the current $I$ passing through the fuse. If $I > I_{rated}$ for a sustained period, the model transitions the state to "blown", setting the series resistance to near-infinity ($10^{12}$ Ohms) and logging an engine event.

## Applications
1. **Mains Power Inlet Protection**: Preventing high fault currents from causing fires or severe circuit damage.
2. **Lithium Battery Protection**: Isolating battery packs if a direct short-circuit occurs.
3. **Sensitive Load Isolation**: Safeguarding expensive sensor packages from voltage regulator failures.
