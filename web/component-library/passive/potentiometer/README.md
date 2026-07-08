# Potentiometer

## Purpose
A Potentiometer is a three-terminal variable resistor with a sliding contact (wiper) that forms an adjustable voltage divider, commonly used for volume control, tuning, or sensor calibration.

## Pin Description
* **pin_ccw**: Counter-Clockwise Terminal (Passive) - Located on the left side of the schematic symbol at `(0, 10)` or relative offset.
* **pin_w**: Wiper Terminal (Passive) - Located on the center/slider of the schematic symbol at `(20, 0)`.
* **pin_cw**: Clockwise Terminal (Passive) - Located on the right side of the schematic symbol at `(40, 10)`.

## Properties
* **Resistance** (`prop_resistance`): The total resistance between the outer terminals (`pin_ccw` and `pin_cw`).
  * *Type*: Numeric
  * *Unit*: Ohm (Ω)
  * *Default Value*: 10k Ω
  * *Validation*: Minimum 0 Ω
* **Wiper Position** (`prop_wiper_position`): The fractional position of the wiper slider.
  * *Type*: Numeric
  * *Unit*: Percentage (%)
  * *Default Value*: 50 %
  * *Validation*: Minimum 0%, Maximum 100%

## Simulation Notes
The potentiometer is simulated as two series resistors: $R_{CCW\_W} = R_{total} \times \alpha$ and $R_{CW\_W} = R_{total} \times (1 - \alpha)$, where $\alpha$ is the wiper position fraction (0.0 to 1.0). The wiper pin connects to the junction of these two internal resistors.

## Applications
1. **Adjustable Voltage Divider**: Establishing variable output reference voltages.
2. **Gain Control**: Adjusting feedback resistance in operational amplifiers.
3. **User Input Interface**: Dialing user-specified setpoints for analog or microcontroller systems.
