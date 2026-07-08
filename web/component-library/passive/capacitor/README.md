# Capacitor

## Purpose
A Capacitor is a passive two-terminal electronic component that stores electrostatic energy in an electric field between two conductive plates separated by a dielectric medium. It opposes sudden changes in voltage, acting as a low-impedance path for high-frequency AC signals and an open circuit for steady-state DC.

## Pin Description
* **pin_1**: Terminal 1 (Bidirectional, Passive) - Located at `(-12, 0)` on the left.
* **pin_2**: Terminal 2 (Bidirectional, Passive) - Located at `(12, 0)` on the right.
* *Note: Most ceramic and film capacitors are non-polarized and bidirectional. Polarized electrolytic capacitors must have pin_1 connected to the higher relative potential.*

## Properties
* **Capacitance** (`prop_capacitance`): The ability of the component to store electrical charge per unit of potential difference.
  * *Type*: Numeric
  * *Unit*: Farad (F)
  * *Default Value*: 100n F
  * *Validation*: Minimum 0 F
  * *Standard Source*: E12 (e.g., 100nF, 1uF, 10uF, 100uF)
* **Voltage Rating** (`prop_voltage_rating`): The maximum safe DC voltage that can be continuously applied across the capacitor.
  * *Type*: Numeric
  * *Unit*: Volt (V)
  * *Default Value*: 50 V
  * *Validation*: Minimum 0 V
  * *Standard Source*: StandardVoltageRatings (16V, 25V, 35V, 50V, 100V)

## Simulation Notes
In transient simulation, capacitors are modeled according to the differential relationship: $i(t) = C \frac{dv(t)}{dt}$. The numerical engine uses trapezoidal or backward Euler integration to convert the differential model into an equivalent parallel Norton resistance and current source during each time step.

## Applications
1. **Decoupling/Bypassing**: Filtering out high-frequency noise from DC power rails to stabilize IC operation.
2. **AC Coupling / DC Blocking**: Allowing AC signals to pass between amplifier stages while blocking DC bias levels.
3. **Filtering**: Combining with resistors or inductors to create low-pass, high-pass, and band-pass frequency filters.
4. **Energy Storage**: Smoothing voltage ripples in bridge rectifier circuits.
