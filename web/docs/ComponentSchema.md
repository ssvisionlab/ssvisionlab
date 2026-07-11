# Component Schema Specification (v2.0)

This document defines the schema of the component manifest (`manifest.json`) for the SSVisionLab Symbol Library v2.0. Every component package must provide a matching `manifest.json` describing its identification, category, template inheritance, default values, and metadata.

## Schema Definition

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "ComponentPackageManifestV2",
  "description": "JSON Schema specification for SSVisionLab Symbol Library v2.0 Component packages.",
  "type": "object",
  "required": [
    "name",
    "template",
    "category"
  ],
  "properties": {
    "name": {
      "type": "string",
      "description": "Human-readable name of the component."
    },
    "description": {
      "type": "string",
      "description": "Brief description of the component functionality."
    },
    "template": {
      "type": "string",
      "description": "Target base family template to inherit from (e.g. 'two_terminal', 'three_terminal', 'logic_gate')."
    },
    "category": {
      "type": "string",
      "description": "Target category ID under which the component will register (e.g. 'passives', 'logic')."
    },
    "keywords": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "description": "Search tags and keywords for library discovery."
    },
    "author": {
      "type": "string",
      "description": "Author or team who created the component asset."
    },
    "version": {
      "type": "string",
      "pattern": "^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)$",
      "description": "Semantic versioning (semver) of the component package."
    },
    "license": {
      "type": "string",
      "description": "License of the component package (e.g. 'MIT')."
    },
    "simulation": {
      "type": "object",
      "properties": {
        "model": {
          "type": "string",
          "description": "Relative file path to simulation logic file."
        },
        "defaults": {
          "type": "object",
          "description": "Default values for component simulation parameters (e.g., resistance: 1000)."
        }
      }
    },
    "metadata": {
      "type": "object",
      "description": "Open-ended configuration dictionary for custom properties or extension attributes."
    }
  }
}
```

## Key Updates in v2.0

1. **Template Inheritance**: Rather than defining independent pin coordinate maps in every single component, components declare their parent base `"template"`. This enforces direct geometry inheritance, preventing coordinate drift and maintaining absolute visual and grid consistency.
2. **Simplified Asset Definitions**: Assets like bounding areas and pin connectors are fully defined by the inherited template. Component packages only need to provide their specific visual artwork vector file (`component.svg`).
