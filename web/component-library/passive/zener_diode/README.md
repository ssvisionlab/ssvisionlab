# Zener Diode

## Purpose
A Zener Diode is a polarized semiconductor PN-junction component designed to operate reliably not only in forward-bias mode but also in reverse-bias breakdown mode. Once the reverse voltage exceeds the specific Zener breakdown voltage threshold, it conducts current backwards while maintaining a highly stable voltage drop, making it ideal for voltage regulation.

## Pin Description
* **pin_a**: Anode (Input, Positive Terminal) - Located at `(-15, 0)` on the left.
* **pin_k**: Cathode (Output, Negative Terminal) - Located at `(15, 0)` on the right (marked with the physical band on the package).
* *Note: For voltage regulation applications, the Zener diode must be reverse-biased (Cathode connected to positive voltage, Anode to negative/ground).*

## Properties
* **Zener Voltage** (`prop_zener_voltage`): The stable reverse breakdown voltage threshold.
  * *Type*: Numeric
  * *Unit*: Volt (V)
  * *Default Value*: 5.1 V
  * *Validation*: Minimum 0 V
  * *Standard Source*: StandardZenerVoltages (3.3V, 4.7V, 5.1V, 12V, 15V)
* **Power Rating** (`prop_power_rating`): The maximum continuous power the Zener junction can safely dissipate.
  * *Type*: Numeric
  * *Unit*: Watt (W)
  * *Default Value*: 0.5 W
  * *Validation*: Minimum 0 W

## Simulation Notes
In simulation, the Zener diode uses a multi-region non-linear model. In the forward direction, it behaves like a normal diode with a 0.7V drop. In the reverse direction, it blocks current until the breakdown threshold ($V_{Zener}$) is reached, where it exhibits a very steep linear conduction slope representing the low dynamic impedance region.

## Applications
1. **Simple Voltage Regulation**: Shunting fluctuations on DC supply lines to provide a stable reference voltage.
2. **Voltage Limiting/Clipping**: Preventing signal overvoltages from damaging sensitive ADC pins or digital inputs.
3. **Reference Voltage Source**: Providing a constant reference level for comparator and feedback operational amplifier stages.
