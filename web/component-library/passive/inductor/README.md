# Inductor

## Purpose
An Inductor is a passive two-terminal electrical component that stores energy in a magnetic field when electrical current flows through it. It opposes sudden changes in current, acting as a low-resistance path for DC signals and a high-impedance barrier for high-frequency AC signals.

## Pin Description
* **pin_1**: Terminal 1 (Bidirectional, Passive) - Located at `(-12, 0)` on the left side of the schematic symbol.
* **pin_2**: Terminal 2 (Bidirectional, Passive) - Located at `(12, 0)` on the right side of the schematic symbol.
* *Note: Inductors are non-polarized components; pin_1 and pin_2 are completely interchangeable.*

## Properties
* **Inductance** (`prop_inductance`): The measure of the inductor's opposition to changes in electric current.
  * *Type*: Numeric
  * *Unit*: Henry (H)
  * *Default Value*: 10m H
  * *Validation*: Minimum 0 H
  * *Standard Source*: E12 (e.g., 1mH, 10mH, 100mH)
* **Current Rating** (`prop_current_rating`): The maximum continuous DC current that can flow through the inductor without causing saturation or overheating.
  * *Type*: Numeric
  * *Unit*: Ampere (A)
  * *Default Value*: 1 A
  * *Validation*: Minimum 0 A
  * *Standard Source*: StandardCurrentRatings

## Simulation Notes
In transient simulation, inductors are modeled according to the differential relationship: $v(t) = L \frac{di(t)}{dt}$. The numerical transient engine uses numerical integration (e.g., trapezoidal rule) to convert this relation into an equivalent parallel Norton conductance and current source for matrix solving.

## Applications
1. **Power Supply Filtering**: Working with capacitors (LC filters) to smooth high-frequency ripples in switching DC-DC converters (buck/boost).
2. **RF Tuning Circuits**: Creating resonant LC tank circuits for wireless signal filtering and oscillators.
3. **Choking High Frequencies**: Using RF chokes to block high-frequency electromagnetic interference (EMI) on signal or power lines.
