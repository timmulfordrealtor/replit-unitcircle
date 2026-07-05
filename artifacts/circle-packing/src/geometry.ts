export interface ShellData {
  n: number;

  // Method 1
  m1_R: number;        // orbit radius (unit circle centres lie here)
  m1_N: number;        // number of circles that fit
  m1_theta: number;    // angular step between circle centres (rad)
  m1_angular_gap_rad: number;
  m1_angular_gap_deg: number;
  m1_linear_gap: number;
  m1_ring_R: number;   // outer ring-shell radius = m1_R + 1

  // Method 2
  m2_N: number;
  m2_R_exp: number;
  m2_moat_inner: number;
  m2_moat: number;
}

/**
 * Per-shell start angle that centres the angular gap exactly at the top
 * (angle = −π/2 = 3π/2 in canvas coordinates, which points up on screen).
 *
 * Derivation: gap centre = start + π + (N−1)·θ/2 = 3π/2
 *   ⟹  start = π/2 − (N−1)·θ/2
 *
 * For shells with no gap (N·θ == 2π, e.g. shell 1 where N=6 and θ=π/3),
 * the circles are uniformly placed and there is no gap; the formula still
 * gives a consistent rotation so the first circle lands near the top.
 */
export function getM1StartAngle(shell: ShellData): number {
  return Math.PI / 2 - (shell.m1_N - 1) * shell.m1_theta / 2;
}

/** Compute Method-1 circle centres on demand (gap centred at top). */
export function getM1Centers(shell: ShellData): { x: number; y: number }[] {
  const start = getM1StartAngle(shell);
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < shell.m1_N; i++) {
    const a = start + i * shell.m1_theta;
    out.push({ x: shell.m1_R * Math.cos(a), y: shell.m1_R * Math.sin(a) });
  }
  return out;
}

/** Compute Method-2 circle centres on demand. */
export function getM2Centers(shell: ShellData): { x: number; y: number }[] {
  const step = (2 * Math.PI) / shell.m2_N;
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < shell.m2_N; i++) {
    const a = i * step;
    out.push({ x: shell.m2_R_exp * Math.cos(a), y: shell.m2_R_exp * Math.sin(a) });
  }
  return out;
}

export function computeShellData(numShells: number): ShellData[] {
  const shells: ShellData[] = [];
  let prev_R_exp = 0;

  for (let n = 1; n <= numShells; n++) {
    const m1_R = 2 * n;
    const m1_theta = 2 * Math.asin(1 / m1_R);
    const m1_N = Math.floor(2 * Math.PI / m1_theta + 1e-9);
    const m1_angular_gap_rad = 2 * Math.PI - m1_N * m1_theta;
    const m1_angular_gap_deg = m1_angular_gap_rad * (180 / Math.PI);
    const m1_linear_gap = m1_angular_gap_rad * m1_R;
    const m1_ring_R = m1_R + 1; // outer shell boundary

    const m2_N = m1_N + 1;
    const m2_R_exp = 1 / Math.sin(Math.PI / m2_N);
    const m2_moat_inner = n === 1 ? 1 : prev_R_exp + 1;
    const m2_moat = m2_R_exp - 1 - m2_moat_inner;

    shells.push({
      n, m1_R, m1_N, m1_theta,
      m1_angular_gap_rad, m1_angular_gap_deg, m1_linear_gap, m1_ring_R,
      m2_N, m2_R_exp, m2_moat_inner, m2_moat,
    });

    prev_R_exp = m2_R_exp;
  }

  return shells;
}
