export interface ShellData {
  n: number;
  
  // Method 1
  m1_R: number;
  m1_N: number;
  m1_theta: number;
  m1_angular_gap_rad: number;
  m1_angular_gap_deg: number;
  m1_linear_gap: number;
  m1_centers: { x: number; y: number }[];
  
  // Method 2
  m2_N: number;
  m2_R_exp: number;
  m2_moat_inner: number;
  m2_moat: number;
  m2_centers: { x: number; y: number }[];
}

export function computeShellData(numShells: number): ShellData[] {
  const shells: ShellData[] = [];
  let prev_R_exp = 0; // For shell 1, we use a special rule

  for (let n = 1; n <= numShells; n++) {
    // Shared & Method 1
    const m1_R = 2 * n;
    const m1_theta = 2 * Math.asin(1 / m1_R);
    const m1_N = Math.floor((2 * Math.PI / m1_theta) + 1e-9);
    
    const m1_angular_gap_rad = 2 * Math.PI - m1_N * m1_theta;
    const m1_angular_gap_deg = 360 - m1_N * (m1_theta * 180 / Math.PI);
    const m1_linear_gap = m1_angular_gap_rad * m1_R;
    
    const m1_centers = [];
    for (let i = 0; i < m1_N; i++) {
      const angle = i * m1_theta;
      m1_centers.push({
        x: m1_R * Math.cos(angle),
        y: m1_R * Math.sin(angle)
      });
    }

    // Method 2
    const m2_N = m1_N + 1;
    const m2_R_exp = 1 / Math.sin(Math.PI / m2_N);
    
    const m2_moat_inner = (n === 1) ? 1 : (prev_R_exp + 1);
    const m2_moat = (m2_R_exp - 1) - m2_moat_inner;
    
    const m2_centers = [];
    for (let i = 0; i < m2_N; i++) {
      const angle = i * (2 * Math.PI / m2_N);
      m2_centers.push({
        x: m2_R_exp * Math.cos(angle),
        y: m2_R_exp * Math.sin(angle)
      });
    }

    shells.push({
      n,
      m1_R,
      m1_N,
      m1_theta,
      m1_angular_gap_rad,
      m1_angular_gap_deg,
      m1_linear_gap,
      m1_centers,
      m2_N,
      m2_R_exp,
      m2_moat_inner,
      m2_moat,
      m2_centers
    });

    prev_R_exp = m2_R_exp;
  }

  return shells;
}
