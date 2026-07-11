# SSVisionLab Developer Guide
## Section: Component Creation & Integration Workflow (v1.0)

This developer guide describes the unified, repeatable procedure for designing and adding new electronic symbols to the SSVisionLab Component Library. Under **Rendering Engine v1.0**, contributors must follow this exact step-by-step workflow.

---

## The Workflow

```
┌───────────────────┐     ┌───────────────────┐     ┌───────────────────┐
│ 1. DRAW ARTWORK   │ ──> │ 2. DEFINE PINS    │ ──> │ 3. RUN VALIDATION │
│ (component.svg)   │     │ (pins.json)       │     │ (automated checks)│
└───────────────────┘     └───────────────────┘     └───────────────────┘
                                                              │
                                  ┌───────────────────────────┘
                                  ▼
                        ┌───────────────────┐     ┌───────────────────┐
                        │ 4. REGISTER PATHS │ ──> │ 5. MANUAL REVIEW  │
                        │ (loader mappings) │     │ (visual inspection│
                        └───────────────────┘     └───────────────────┘
```

---

### Step 1: Draw Component Artwork (`component.svg`)
All permanent graphics belong in the SVG file.
1. Use a standard bounding box / viewBox structure.
2. Include body, lead lines, labels, and terminal circles.
3. Terminal circles should have a standard radius of **3.0 units** to facilitate clear visibility.
4. Set centers precisely on the grid (e.g. `cx="-20" cy="0" r="3" fill="currentColor"`).

---

### Step 2: Create Pins Metadata (`pins.json`)
List all logical pins in a JSON manifest matching the coordinates in Step 1.
```json
[
  {
    "id": "p1",
    "name": "Cathode",
    "position": { "x": -20, "y": 0 },
    "direction": "WEST",
    "type": "PASSIVE"
  },
  {
    "id": "p2",
    "name": "Anode",
    "position": { "x": 20, "y": 0 },
    "direction": "EAST",
    "type": "PASSIVE"
  }
]
```
- Coordinate positions `(x, y)` in `pins.json` **must align exactly** with the `cx`/`cy` attributes of terminal circles inside the `component.svg`.

---

### Step 3: Run Validation
Verify that the component files adhere to CAD and electrical guidelines:
- Run the built-in validators or linter rules.
- Confirm coordinate alignments and check that no overlapping identifiers exist.

---

### Step 4: Register Paths
Register the component inside the central registry mapping:
- Add the folder path under its respective family categorization inside `ComponentDefinitionLoader.ts` or relevant loader index.

---

### Step 5: Manual Review
Do a final visual inspection in the live CAD editor:
- Hover over the component: ensure the subtle dashed gray outline renders cleanly.
- Select the component: confirm the blue highlight bounds match.
- Place wires to all terminals: ensure the wire lines attach exactly to the centers of the terminal circles.
