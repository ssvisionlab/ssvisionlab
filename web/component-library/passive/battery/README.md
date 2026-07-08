# DC Battery

## Purpose
The Battery is an active, polarized two-terminal component that provides a constant DC voltage to power electronic circuits, serving as the primary electrical energy source in simulations.

## Pin Description
* **pin_pos**: Positive Terminal (Output, Power) - Located at `(0, -12)` on the top side of the schematic symbol.
* **pin_neg**: Negative Terminal (Output, Power) - Located at `(0, 12)` on the bottom side of the schematic symbol.
* *Note: Batteries are highly polarized components. Reversing the connections will invert the voltage polarity in the connected nets.*

## Properties
* **Voltage** (`prop_voltage`): The potential difference across the battery terminals.
  * *Type*: Numeric
  * *Unit*: Volt (V)
  * *Default Value*: 9 V
  * *Validation*: Minimum 0 V
  * *Standard Source*: StandardVoltageRatings (1.5V, 3.3V, 5V, 9V, 12V, 24V)

## Simulation Notes
The battery is simulated as an ideal independent DC voltage source (`V` primitive in SPICE models). Current flows out of the positive terminal (`pin_pos`) and returns through the negative terminal (`pin_neg`). The transient simulator tracks instantaneous terminal voltage and output current. Future iterations will support internal series resistance (ESR) modeling and chemical discharge curves.

## Applications
1. **Primary Power Supply**: Providing stable 5V or 9V rails to microcontrollers, logic gates, and analog circuitry.
2. **Biasing Reference**: Establishing fixed DC bias voltages in transistor amplifiers.
3. **Automotive & Portable Systems**: Representing batteries (e.g. Li-ion, Lead-acid) in transient load analysis.
