# Diode (Rectifier PN-Junction)

## Purpose
A Diode is a polarized semiconductor component that acts as a one-way electrical valve, allowing electric current to flow freely in one direction (forward-biased) while blocking current flow in the opposite direction (reverse-biased).

## Pin Description
* **pin_a**: Anode (Input, Positive Terminal) - Located at `(-15, 0)` on the left.
* **pin_k**: Cathode (Output, Negative Terminal) - Located at `(15, 0)` on the right (denoted by the physical band on the component body).
* *Note: Diodes are highly polarized. Reversing connection blocks the circuit current completely up to the breakdown voltage.*

## Properties
* **Forward Voltage Drop** (`prop_forward_voltage`): The potential drop across the semiconductor junction when forward-biased.
  * *Type*: Numeric
  * *Unit*: Volt (V)
  * *Default Value*: 0.7 V (typical for Silicon)
  * *Validation*: Minimum 0 V
* **Maximum Reverse Voltage** (`prop_reverse_voltage_max`): The maximum peak inverse voltage (PIV) the diode can block.
  * *Type*: Numeric
  * *Unit*: Volt (V)
  * *Default Value*: 400 V
  * *Validation*: Minimum 0 V

## Simulation Notes
The diode is modeled using the non-linear Shockley diode equations: $I = I_s \left( e^{\frac{V_D}{n V_T}} - 1 \right)$. This captures the knee voltage, exponential forward conduction region, reverse saturation leakage, and breakdown characteristics during steady-state DC, transient, and AC frequency sweep simulations.

## Applications
1. **Rectification**: Converting alternating current (AC) into pulsating direct current (DC) in power adapters.
2. **Reverse Polarity Protection**: Protecting sensitive downstream circuitry in case a DC battery/power supply is connected backwards.
3. **Flyback/Freewheeling Diode**: Suppressing transient inductive voltage spikes across relay coils or DC motors during turn-off events.
