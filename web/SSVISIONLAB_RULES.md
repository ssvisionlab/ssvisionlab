# SSVISIONLAB Universal Architectural & Operational Rules

This document consolidates all core architectural rules, rendering guidelines, UI standards, instrument behaviors, and integration endpoints established across the SSVISIONLAB development lifecycle.

---

## 1. Single Logic Gates vs. Full Multi-Gate IC Packages
- **Pure Single Logic Gates** (`AND`, `OR`, `NAND`, `NOR`, `XOR`, `XNOR`, `NOT`, `Buffer`):
  - NEVER render single logic gates as rectangular `ic_boxes`.
  - Strip all unit-fraction suffixes (e.g. `(1/4)`) and DIP pin numbers from single gate symbols.
  - Render using crisp standard IEEE gate symbols (`schematic.shape === "gate"`) across Schematic, Physical, FPGA/RTL, and X-Ray views.
  - Label cleanly as `G1 · AND` (or `AND` inside X-Ray) with pins `A`, `B`, `Y` and `16–20px` straight output leads before unconnected terminal rings.
- **Full Multi-Gate IC Packages** (`SN74HC08`, `SN74HC00`, `SN74HC02`, `SN74HC04`, `SN74HC32`, `SN74HC86`, `CD4077`):
  - Maintained as separate catalog items under `ICS` with full physical DIP pinmaps (e.g. all 14 pins of DIP-14).
  - Double-clicking in X-Ray ("Peek Inside") renders the internal gate array cleanly using IEEE gate symbols.

---

## 2. 100% Data-Driven Catalog & Physical Rendering (`GET /api/catalog`)
- Dynamically render `Schematic` mode using `schematic.shape` (`ic_box`, `opamp_triangle`, `seven_segment`, `gate`) and `schematic.ports`.
- Dynamically render `Physical` mode from `physical.package` (`DIP-8`, `DIP-14`, `DIP-16`, `DIP-20`, `DIP-10-7SEG`, `TO-92`, `TO-220`) and `physical.pinMap`.
- Enforce counter-clockwise DIP pin numbering (`1..N/2` left, `N..N/2+1` right) with zero top/bottom pins on DIP packages.
- Apply role-based styling:
  - `power`: soft red (`#F87171`)
  - `ground`: slate (`#94A3B8`)
  - `nc`: dimmed without terminal ring
  - Active signal pins: crisp hollow terminal rings
- Drive 7-segment display segments directly from simulated internal LED currents (`LED_A`–`LED_G`, `LED_DP`).

---

## 3. Simulation Workspace UX & Navigation
- **No Left Live Controls Drawer**: The clutter of the left live controls sidebar in simulation mode is entirely removed.
- **Non-Overlapping Top HUD**: Flow, Wire View, and Schematic | Physical toggle share a single wrapping flex container with proper right clearance so headers never hide behind the right tool dock.
- **Clean Tool Dock in Simulation**: Locked editing controls (`Select`, `Wire`, `Undo`, `Redo`) are hidden in Simulation mode.
- **Default Auto-Pan**: Canvas auto-pan (`Move` active with `grab`/`grabbing` cursor) is active by default in Simulation mode when dragging empty canvas space.

---

## 4. Digital Multimeter (DMM) Probe System
- **Universal Pin/Wire Picking**: Clicking any component pin, junction dot, or wire endpoint instantly attaches the active Red (`+`) or Black (`COM`) DMM probe across Simulation, Select, Wire, and Junction modes.
- **Cursor & Visual Feedback**: The canvas cursor switches to `crosshair` during probe picking, highlighting hovered pins with a matching red or slate halo ring.
- **Cancellation & Management**: Pressing `Escape` cancels probe picking. Placed probes show their component designator in the floating DMM widget with a quick-clear (`X`) button.

---

## 5. Feedback & Webhook Integration
- Feedback widget submissions (Bug Reports, Feature Ideas, General Feedback) are submitted directly via POST requests to the Google Apps Script webhook:
  `https://script.google.com/macros/s/AKfycbz16NTmC47FMeulcO4jbypN5SJ0V6jikq55oFwPBNGqT0VaklEYXRDy9QOfT-6teRF41A/exec`
- Successful submissions display an inline confirmation with a one-click note-copy option.
