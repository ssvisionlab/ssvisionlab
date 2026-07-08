# Electronics Standards Subsystem

The **Standards Subsystem** manages standard electronic component values, series, and tolerance classifications across the SSVisionLab platform (e.g., standard resistor decade series, ceramic/electrolytic capacitor ranges, LED color/forward voltage mappings, crystal resonator frequencies, and standard inductors).

## Directory Structure

```
src/electronics/standards/
  ├── StandardsManager.ts   # Core engine class for standard value lookups
  ├── index.ts              # Unified module exports
  ├── resistor/             # E6, E12, E24, E48, E96 resistor E-series
  ├── capacitor/            # Ceramic and electrolytic capacitor standard decade values
  ├── battery/              # Standard battery voltages (e.g. 1.2V, 1.5V, 3.3V, 5V, 9V, 12V)
  ├── led/                  # Standard LED colors and forward voltages
  ├── crystal/              # Standard quartz crystal frequencies
  └── inductor/             # Standard inductor decade values
```

## Core Features

- **E-Series Resistor Lookups**: Fast lookup and nearest-value matching for standard EIA resistor series (E6, E12, E24, E48, E96).
- **Material-Specific Capacitors**: Dynamic decade scaling for Ceramic vs. Electrolytic standard ranges.
- **Parametric Search & Snapping**: Helper methods to snap arbitrary component properties entered by users to the nearest standard manufactured values.

## Future Extensions

1. **IEC / ISO Mappings**: Integration of IEC standard terminal colors and ISO safety margins.
2. **Tolerance Range Analyzers**: Tooling to run Monte Carlo tolerance simulation sweeps based on selected E-series tolerance ratings.
