# Two-Terminal Component Base Template

This directory defines the base template for two-terminal, bilateral or polar components (such as resistors, capacitors, diodes, and inductors) in the SSVisionLab Symbol Library v2.0.

## Geometric Specifications

All child components inheriting this template have the following characteristics:

* **Canvas Dimension**: $50 \times 30\text{px}$
* **viewBox Boundaries**: `viewBox="-25 -15 50 30"`
* **Local Origin**: Centered at $(0, 0)$
* **Rotation Center**: Centered at $(0, 0)$
* **Primary Pins**:
  * **Pin 1 (Left / Anode / Terminal A)**: Positioned at $(-20, 0)$ with inward/outward route angle at $180^\circ$ (exit vector $[-1, 0]$).
  * **Pin 2 (Right / Cathode / Terminal B)**: Positioned at $(20, 0)$ with inward/outward route angle at $0^\circ$ (exit vector $[1, 0]$).

## Visual Guidelines

* **Bilateral Symmetry**: Standard bilateral components must place visual body structures symmetrically inside the range of $[-15, -15]$ to $[15, 15]$ to allow $10\text{px}$ external connection leads on both sides.
* **Leads Line**: Connection leads routing outward must lie exactly on the line $y = 0$, starting from body edges (at $x = \pm 10$ or $x = \pm 15$) and terminating exactly at pin endpoints $x = \pm 20$.
