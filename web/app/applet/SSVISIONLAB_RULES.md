# SSVISIONLAB Universal Rules & Design Contract

## 1. Single Logic Gates & Rendering
- **Unified Naming**: Strip any `"CMOS "` prefix from gate names across sidebar, canvas, Inspector, and X-Ray breadcrumbs so users only see `NOT Gate`, `NAND Gate`, `NOR Gate`, `AND Gate`, `OR Gate`, `XOR Gate`, and `XNOR Gate`.
- **IEEE Gate Symbols**: Always render every single logic gate on the canvas and palette using its IEEE gate SVG symbol (`schematic?.shape === "gate"` or resolved gate kind) before any rectangular `ic_box` renderer. Never render a single gate as a rectangular IC box, never show chip badges (e.g. `7408`) on single logic gates, and hide `VDD`/`VSS` stubs on palette thumbnails.
- **Peek Inside (Layers)**: Every single logic gate must link to its backend catalog ID (`cmos_nand`, `cmos_nor`, `cmos_not`, `and_gate`, `or_gate`, `xor_gate`, `xnor_gate`, `buffer_gate`) so double-clicking or clicking the layers icon opens its real transistor/subcircuit schematic via `GET /api/catalog/:id/internals`.

## 2. Multi-Gate ICs & Palette Separation
- **Strict Palette Isolation**: Keep single logic gates strictly under the `Logic Gates` palette and filter them out of the `ICs` palette category so only real multi-pin chips (`SN74HC08`, `SN74HC151`, `CD4017B`, `LM358`, `NE555`, etc.) appear as IC cards.
- **Multi-Gate IC Rendering**: Full chips must never collapse into a 1-gate box—render all 14/16 pins in Physical mode and all internal gate ports in Schematic mode. Peeking inside multi-gate ICs renders their internal gates as pure IEEE gate symbols.
- **Silkscreen Labels**: Never slice raw database UUID hex strings (`8ACE9F6`, etc.) inside IC icons or DIP bodies. Extract real part numbers from `partNumber`, `metadata.partNumber`, or regex-matched `displayName` (`74HC151`, `CD4017B`, `LM358`, `NE555`), falling back to a clean short word or `"IC"`.
- **Palette Card Polish**: Apply clean single-line `truncate` + `title` tooltips on palette card labels.

## 3. Authentication & Integrations
- **Firebase Auth**: Fallback to `signInWithRedirect` when popup authentication is blocked (`auth/popup-blocked`).
- **Feedback Widget**: Post user feedback directly to the designated Google Apps Script webhook URL.

## 4. Build & Verification
- **Zero Errors / Zero Maps**: Run `npm run build` with 0 build errors and 0 `.map` files generated in `dist/`. Co-execute `compile_applet` and `lint_applet` on final verification.
