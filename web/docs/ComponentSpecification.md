# Component Package Specification (v2.0)

This document defines the standard layout, file formats, and specification rules for components in the SSVisionLab Symbol Library v2.0.

## Package Directory Structure

Under the Symbol Library v2.0 architecture, every component must reside in its corresponding category sub-directory inside `component-library/` (e.g. `component-library/passive/`). A complete component package consists of:

```
component-library/<category>/<component-id>/
├── manifest.json             # Strict manifest file describing component name, template, and categories
├── component.svg             # Centered SVG vector drawing of the component body (artwork only)
├── icon.svg                  # Tiny vector representation for the parts list sidebar
├── README.md                 # User documentation and technical reference guide
└── locales/                  # Localization folder for multi-language display names
    ├── en.json
    └── es.json
```

---

## Specification Requirements

### 1. Separation of Visuals and Connectivity
* **The Template Rules**: Direct coordinates of pins, bounding boxes, collision areas, and hover halos are **NOT** specified within the component's package files. They are inherited directly from the referenced `"template"` (defined in the `component-library/templates/` folder).
* **Grid Alignment**: All visual boundaries inside the SVG must snap precisely to the 5-pixel minor grid, and pins must align precisely with the 10-pixel major grid, centered on $(0, 0)$.

### 2. SVG Vector Format (`component.svg`, `icon.svg`)
* Must be a clean, standardized SVG file.
* Wrapping namespaces or elements (like custom editor groups or device frames) are strictly prohibited.
* Background elements must be transparent. No decorative colored box boundaries or container shapes are allowed inside the raw SVG; borders are added dynamically by the workspace renderer.
* Structural vector lines use a stroke thickness of $2\text{px}$. Inner decorative elements use $1\text{px}$ or $1.5\text{px}$.

### 3. Localization Support (`locales/`)
* Any display texts, pin names, descriptions, or tooltips must be externalized to JSON translation sheets inside the `locales/` directory.
* English (`en.json`) is the absolute fallback translation.

### 4. Zero Placeholders Rule
* Mock artwork, "Artwork not implemented" notices, or visual dummy assets are strictly prohibited. 
* A component package must be fully populated with valid SVG artwork and matching manifests before it is registered in the index.
