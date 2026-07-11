# SSVisionLab Symbol Library v2.0
## Geometry and Coordinate System Framework

This framework specifies the unified mathematical, spatial, and relational model for all components, templates, and wires within the SSVisionLab simulation workspace. Adherence to this framework is mandatory to maintain perfect visual and connectivity alignment under any combination of translation, rotation, and scaling transforms.

---

### 1. The Coordinate Systems

The application defines and maps positions across three distinct coordinate spaces:

#### A. Canvas / Workspace Coordinates $(X_w, Y_w)$
The global coordinate space of the circuit schematic sheet. 
* Measured in relative vector units where $1\text{ unit} = 1\text{px}$ at $100\%$ scale.
* All placement translations are snapped to the **10-unit major grid**.

#### B. Local / Component Coordinates $(x_l, y_l)$
The local coordinate system defined within each component's vector asset and template definition.
* Center of mass/symmetry is defined exactly at the local origin $(0, 0)$.
* All pin positions are declared relative to this local coordinate origin.

#### C. Coordinate Transformation Mapping
To map a local vector point $\mathbf{p}_l = [x_l, y_l]^T$ to its workspace equivalent $\mathbf{P}_w = [X_w, Y_w]^T$, the rendering engine applies a combination of Translation, Rotation, and Mirroring transformations:

$$\mathbf{P}_w = \mathbf{T}(X_{\text{offset}}, Y_{\text{offset}}) \cdot \mathbf{R}(\theta) \cdot \mathbf{M}(f_x, f_y) \cdot \mathbf{p}_l$$

Where:
* $\mathbf{T}$ represents the translation matrix moving the component to its workspace position.
* $\mathbf{R}(\theta)$ is the rotation matrix, where $\theta \in \{0^\circ, 90^\circ, 180^\circ, 270^\circ\}$.
* $\mathbf{M}$ is the reflection/mirror matrix, where $f_x, f_y \in \{-1, 1\}$.

Centering the local origin at $(0,0)$ mathematically ensures that:
1. Rotations do not introduce coordinate offset drift (e.g. rotation about the center keeps pins perfectly grid-aligned).
2. Reflection/mirroring occurs perfectly about the primary axes without requiring secondary translation corrections.

---

### 2. Standard Viewport Boundaries & ViewBoxes

To accommodate different classes of physical and logical components, the library defines standard viewBox proportions:

| Template Class | Width | Height | local viewBox | Aspect Ratio | Primary Use Cases |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Passives** | $50$ | $30$ | `viewBox="-25 -15 50 30"` | $5:3$ | Bilateral 2-terminal passives (Resistors, Capacitors, etc.) |
| **Logic & Actives**| $50$ | $50$ | `viewBox="-25 -25 50 50"` | $1:1$ | Gates, Transistors, vertical Signal Sources |
| **Standard ICs** | $60$ | $80$ | `viewBox="-30 -40 60 80"` | $3:4$ | DIP-8 packages, small integrated blocks, timers |
| **Large ICs** | $120$ | $160$ | `viewBox="-60 -80 120 160"` | $3:4$ | High-density MCUs, FPGAs, complex arrays |
| **Instruments** | $80$ | $60$ | `viewBox="-40 -30 80 60"` | $4:3$ | Virtual measurement systems and scopes |

---

### 3. Pin Terminal & Wire Connection Philosophy

Pins are mathematical contact vectors mapping where wires connect to components:
* **Grid Clamping**: Every pin's terminal point must fall exactly on a coordinate that is an integer multiple of $10$ units relative to the local origin $(0, 0)$.
* **Direction Exit Vector**: Each pin is assigned an outward unit normal vector $\mathbf{\hat{d}}$ describing the exit direction for orthogonal auto-routing (e.g. $[-1, 0]$ for left-facing pins, $[0, 1]$ for bottom-facing pins).
* **Wire Snap Radius**: The active snapping hitbox is a circle of radius $4$ units centered exactly on the computed workspace position of the pin.
* **Connection Alignment**: Wires attach to pin coordinate vectors exactly. Because pins are strictly aligned to the 10-unit grid, wires route cleanly along horizontal and vertical lines without requiring sub-pixel offset compensation.

---

### 4. Interactive Decorative Overlays

Component files must remain purely aesthetic, representing only static lines. All interactive and dynamic visual states are rendered dynamically by the engine:

* **Selection Halo**: The selection engine renders a thin, glowing, dashed outline around the component's calculated viewport rectangle.
* **Hover Footprint**: Approaching a component generates a programmatic hover outline. This is computed by creating an expansion envelope of $+4$ units around the static body viewBox.
* **Hitbox Area**: Click target hitboxes are rectangular or circular envelopes defined by the parent template. Small components expand their hitbox to a minimum bounding box of $44 \times 44$ interactive units to ensure easy selection on touch screens and desktop displays.

---

### 5. Transform Behavior Specs

* **Rotation Center**: All rotations are performed relative to the local coordinate origin $(0,0)$. Rotation is locked to standard multiples of $90^\circ$ ($0^\circ, 90^\circ, 180^\circ, 270^\circ$).
* **Mirror Transform**: Mirrors negate local coordinates across the X-axis ($y \to -y$) or Y-axis ($x \to -x$). For asymmetric devices, pin indices swap roles accordingly in the logic layer while maintaining precise physical grid registration.
* **No Individual Scale**: Components do not scale individually to prevent stroke distortion and coordinate mismatch. Scaling is performed globally on the entire workspace canvas via zoom levels, maintaining uniform line density.
