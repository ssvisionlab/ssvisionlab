# SSVisionLab Coding Standards and Guidelines

This document outlines the strict engineering standards required for the SSVisionLab codebase. All code, files, and integrations must align with these directives to ensure robust execution, fast loading times, and maintainability.

---

## 1. TypeScript and Core Language Guidelines

### 1.1 Type Safety and Imports
- **Explicit Typings**: Avoid using `any` or generic object bindings where strict types can be applied. Define custom interfaces in `/src/types/` or adjacent to components.
- **Top-Level Imports**: Place all `import` statements exclusively at the top of the file.
- **Named Imports**: Always prefer named imports (`import { Component } from './Component'`) over namespace/default imports unless explicitly required.
- **Import Type Constraint**: Do NOT use `import type` when importing standard `enum` values; use standard imports so the compiler can bind the runtime values properly.

### 1.2 Enums and Constants
- **Standard Enums**: Always declare enums using the standard `enum` keyword:
  ```typescript
  export enum PinDirection {
    INPUT = 'INPUT',
    OUTPUT = 'OUTPUT',
    BIDIRECTIONAL = 'BIDIRECTIONAL'
  }
  ```
- **No Const Enums**: Do NOT use `const enum` because it prevents compilation-phase safety checks and type-stripping across separate bundlers.

---

## 2. React UI & Component Guidelines

### 2.1 Functional Components and React Hooks
- **Functional Components Only**: Class-based components are deprecated. Write all new views as pure React functional components utilizing standard hooks (`useState`, `useEffect`, `useMemo`, `useCallback`).
- **Effect Cleanup**: Always provide robust cleanup functions in `useEffect` setups that subscribe to events, start timers, or allocate listeners to avoid memory leaks:
  ```typescript
  useEffect(() => {
    const handleEvent = (data: string) => { ... };
    eventBus.subscribe('update', handleEvent);
    return () => eventBus.unsubscribe('update', handleEvent);
  }, []);
  ```
- **Avoid Infinite Re-renders**: Do not update state directly inside the component body. Keep dependency arrays primitive (e.g. strings, booleans, numbers) rather than raw arrays or object literals to avoid unnecessary re-triggers.

### 2.2 Styling with Tailwind CSS
- **Tailwind Only**: Style all components exclusively with Tailwind utility classes.
- **No Custom CSS Files**: Do not introduce individual `.css` or `.scss` files. Global definitions are placed solely inside `/src/index.css` via `@import "tailwindcss";`.
- **No Inline Styles**: Avoid using the `style` prop unless calculating dynamic values that change at 60 FPS (such as zoom coordinates or mouse tracer paths).
- **Responsive Classes**: Design with responsiveness in mind. Use mobile-first tailwind modifiers (`sm:`, `md:`, `lg:`, `xl:`) where appropriate, but maintain absolute desktop fidelity.

### 2.3 Iconography
- **Lucide Icons**: All icons MUST be imported from `lucide-react`. Do not write raw inline SVGs for simple icons or introduce third-party icon packages.

---

## 3. Modularity and Token Constraints

### 3.1 Separate Concerns
- **Single-Responsibility Principle (SRP)**: Keep files focused on a single function, class, or React component.
- **No Giant Files**: Avoid consolidating massive blocks of state, types, layout, and simulation math inside `App.tsx` or similar files. Large files are difficult to read and hit token limits during AI edits.
- **Extract Early**: Break sub-views into separate, self-contained files under `src/components/` or `src/ui/`.
- **Shared Types**: Maintain shared types in `src/types.ts` or the `/src/types/` folder to prevent circular dependencies.

---

## 4. Performance & Memory Management

### 4.1 Canvas and Workspace Dimensions
- **Resize Observer**: Never use hardcoded values (like `window.innerWidth`) for canvas measurements. Always attach a `ResizeObserver` on the parent container element and update state dynamically.
- **Debounced Redraws**: Debounce rapid window-resize redraw triggers to preserve frame rates.
- **Memoization**: Wrap computationally expensive data mapping, list filtering, and netlist matrix calculations in `useMemo` hooks.
