# Contributing to SSVisionLab

First of all, thank you for contributing to SSVisionLab! We welcome community contributions to build the best cyber-physical simulation platform.

---

## Code of Conduct
By participating in this project, you agree to abide by our standards of respectful and professional conduct.

---

## How to Contribute

1. **Understand our Coding Standards**:
   - Ensure your additions strictly follow `/docs/CODING_STANDARD.md`.
   - Write clean, modular TypeScript with explicit interfaces and zero usage of `any`.
   - Use Tailwind CSS directly for all visual updates.

2. **Develop Components**:
   - Every component package added to the `/component-library/` folder must comply with the standardized structure defined in `/docs/COMPONENT_SPECIFICATION.md`.
   - Always include localization, proper pin maps, simulation models, and validation tests.

3. **Submit Pull Requests**:
   - Create focused branches based on a single bugfix or feature request.
   - Run the linter (`npm run lint`) and verify compilation (`npm run build`) before submitting.
