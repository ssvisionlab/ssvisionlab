/**
 * Solves a linear system of equations A * x = B using Gaussian elimination with partial pivoting.
 */
export function solveLinearSystem(A: number[][], B: number[]): number[] {
  const n = B.length;
  if (n === 0) return [];

  // Deep copy A and B
  const a = A.map(row => [...row]);
  const b = [...B];

  for (let i = 0; i < n; i++) {
    // 1. Pivot selection
    let maxEl = Math.abs(a[i][i]);
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(a[k][i]) > maxEl) {
        maxEl = Math.abs(a[k][i]);
        maxRow = k;
      }
    }

    // Swap maximum row with current row
    if (maxRow !== i) {
      const tempRow = a[i];
      a[i] = a[maxRow];
      a[maxRow] = tempRow;
      const tempVal = b[i];
      b[i] = b[maxRow];
      b[maxRow] = tempVal;
    }

    // Handle near-singular rows
    if (Math.abs(a[i][i]) < 1e-12) {
      a[i][i] = 1e-12; // Regularization
    }

    // 2. Elimination
    for (let k = i + 1; k < n; k++) {
      const factor = -a[k][i] / a[i][i];
      for (let j = i; j < n; j++) {
        if (i === j) {
          a[k][j] = 0;
        } else {
          a[k][j] += factor * a[i][j];
        }
      }
      b[k] += factor * b[i];
    }
  }

  // 3. Back substitution
  const x = Array.from({ length: n }, () => 0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = 0;
    for (let j = i + 1; j < n; j++) {
      sum += a[i][j] * x[j];
    }
    x[i] = (b[i] - sum) / a[i][i];
  }

  return x;
}

/**
 * MnaMatrix wraps the coefficient matrix A and right-hand side vector B.
 */
export class MnaMatrix {
  public size: number;
  public A: number[][];
  public B: number[];
  private numNodes: number; // N

  constructor(numNodes: number, numVoltSources: number) {
    this.numNodes = numNodes;
    // Equations size: (N - 1) node equations + M branch equations
    this.size = Math.max(0, (numNodes - 1) + numVoltSources);
    this.A = Array.from({ length: this.size }, () => Array.from({ length: this.size }, () => 0));
    this.B = Array.from({ length: this.size }, () => 0);
  }

  /**
   * Stamp a resistor or conductance between node u and node v
   */
  public stampConductance(u: number, v: number, g: number): void {
    if (u > 0) {
      this.A[u - 1][u - 1] += g;
    }
    if (v > 0) {
      this.A[v - 1][v - 1] += g;
    }
    if (u > 0 && v > 0) {
      this.A[u - 1][v - 1] -= g;
      this.A[v - 1][u - 1] -= g;
    }
  }

  /**
   * Stamp a current source flowing from node u to node v
   */
  public stampCurrentSource(u: number, v: number, i: number): void {
    if (u > 0) {
      this.B[u - 1] -= i; // Out of u
    }
    if (v > 0) {
      this.B[v - 1] += i; // Into v
    }
  }

  /**
   * Stamp a voltage source V between node positive (p) and negative (n)
   * branchIdx is the branch offset index (0-indexed offset within voltage sources)
   */
  public stampVoltageSource(p: number, n: number, v: number, branchIdx: number): void {
    const r_b = (this.numNodes - 1) + branchIdx;
    if (r_b >= this.size) return;

    if (p > 0) {
      this.A[r_b][p - 1] += 1;
      this.A[p - 1][r_b] += 1;
    }
    if (n > 0) {
      this.A[r_b][n - 1] -= 1;
      this.A[n - 1][r_b] -= 1;
    }
    this.B[r_b] += v;
  }

  /**
   * Stamps a voltage-controlled voltage source (VCVS) e.g., for Op-Amps
   * V(out) - V(ref) = Gain * (V(pos) - V(neg)) + offset
   */
  public stampVCVS(
    out: number,
    ref: number,
    pos: number,
    neg: number,
    gain: number,
    branchIdx: number,
    offset = 0
  ): void {
    const r_b = (this.numNodes - 1) + branchIdx;
    if (r_b >= this.size) return;

    // Equation: V(out) - V(ref) - Gain*(V(pos) - V(neg)) = 0
    if (out > 0) this.A[r_b][out - 1] += 1;
    if (ref > 0) this.A[r_b][ref - 1] -= 1;
    if (pos > 0) this.A[r_b][pos - 1] -= gain;
    if (neg > 0) this.A[r_b][neg - 1] += gain;

    // Intersecting current output
    if (out > 0) this.A[out - 1][r_b] += 1;
    if (ref > 0) this.A[ref - 1][r_b] -= 1;
    this.B[r_b] += offset;
  }
}
