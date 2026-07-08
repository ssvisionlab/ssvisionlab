# Light Emitting Diode (LED)

## Purpose
A Light Emitting Diode (LED) is a polarized semiconductor PN-junction component that emits visible light when a forward electric current flows through it, providing visual status indicators or illumination in circuits.

## Pin Description
* **pin_a**: Anode (Input, Positive Terminal) - Located at `(-15, 0)` on the left of the LED symbol.
* **pin_k**: Cathode (Output, Negative Terminal) - Located at `(15, 0)` on the right of the LED symbol.
* *Note: LEDs are highly polarized. Current must flow from Anode to Cathode to illuminate. Connecting it backwards will block current and prevent light emission.*

## Properties
* **Color** (`prop_color`): The physical wavelength color of the emitted light.
  * *Type*: Enum
  * *Unit*: N/A
  * *Default Value*: "red"
  * *Validation*: Options ["red", "green", "blue", "yellow", "white"]
* **Forward Current** (`prop_forward_current`): The typical rated continuous operating current of the LED.
  * *Type*: Numeric
  * *Unit*: Ampere (A)
  * *Default Value*: 0.02 A (20mA)
  * *Validation*: Minimum 0 A
* **Forward Voltage Drop** (`prop_forward_voltage`): The potential drop across the junction when forward-biased.
  * *Type*: Numeric
  * *Unit*: Volt (V)
  * *Default Value*: 2.0 V
  * *Validation*: Minimum 0 V

## Simulation Notes
The LED is simulated using the non-linear diode Shockley equation: $I = I_s \left( e^{\frac{q V}{n k T}} - 1 \right)$. In addition to the exponential forward-bias region, the simulator monitors active power dissipation ($P = V \times I$) and triggers an engine warning if the continuous power or current exceeds safety ratings.

## Applications
1. **Visual State Indicators**: Signaling power status (ON/OFF) or digital line state toggles.
2. **Optoelectronic Coupling**: Providing electrical isolation in optocoupler modules.
3. **Display Backlighting**: Forming matrix alphanumeric segments or light source panels.
