import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ShellData, getM1StartAngle } from './geometry';
import { DisplayMethod } from './useCirclePacking';

interface CircleCanvasProps {
  shellsData: ShellData[];
  method: DisplayMethod;
  showHeatmap: boolean;
  selectedShell: number | null;
  onSelectShell: (shell: number | null) => void;
}

const COLORS = {
  bg: '#0f1117',
  m1: '#4a9eff',
  m1Glow: 'rgba(74,158,255,0.12)',
  m1Ring: 'rgba(74,158,255,0.35)',   // outer ring-shell boundary
  m2: '#ff8c42',
  m2Glow: 'rgba(255,140,66,0.12)',
  m2Moat: 'rgba(255,50,50,0.22)',
  selected: '#ffd700',
  dim: 0.15,
  divider: 'rgba(255,255,255,0.3)',
  gapArc: '#ff3366',
};

const HEATMAP_COLORS = [
  [15,17,23,0],[20,30,80,255],[100,30,120,255],
  [200,40,100,255],[255,100,40,255],[255,215,0,255],[255,255,255,255],
];
function getHeatmapColor(v: number): [number,number,number,number] {
  v = Math.max(0, Math.min(1, v));
  if (v === 0) return [15,17,23,0];
  const steps = HEATMAP_COLORS.length - 1;
  const sv = v * steps;
  const i = Math.floor(sv), r = sv - i;
  if (i >= steps) return HEATMAP_COLORS[steps] as [number,number,number,number];
  const c1 = HEATMAP_COLORS[i], c2 = HEATMAP_COLORS[i+1];
  return [
    Math.round(c1[0]+(c2[0]-c1[0])*r), Math.round(c1[1]+(c2[1]-c1[1])*r),
    Math.round(c1[2]+(c2[2]-c1[2])*r), Math.round(c1[3]+(c2[3]-c1[3])*r),
  ];
}

const MIN_CIRCLE_PX  = 1.5;   // below this, fall back to ring outlines
const MAX_HEATMAP_SHELLS = 80;
const MIN_SCALE = 0.0001, MAX_SCALE = 500_000;

// Gap arc endpoints (exact, regardless of N or θ):
//   The gap is the arc from the far edge of the last circle to the near edge of
//   the first circle. With the per-shell start angle that centres the gap at the
//   top (3π/2), the arc always runs from (π/2 + N·θ/2) to (5π/2 − N·θ/2).
function m1GapArc(shell: ShellData): { gapStart: number; gapEnd: number } {
  const half = shell.m1_N * shell.m1_theta / 2;
  return { gapStart: Math.PI / 2 + half, gapEnd: 5 * Math.PI / 2 - half };
}

export function CircleCanvas({ shellsData, method, showHeatmap, selectedShell, onSelectShell }: CircleCanvasProps) {
  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  const [viewScale,  setViewScale]  = useState(20);
  const [viewOffset, setViewOffset] = useState({ x: 400, y: 300 });
  const [hasUserZoomed, setHasUserZoomed] = useState(false);
  const [hoveredShell, setHoveredShell]   = useState<number | null>(null);

  const scaleRef  = useRef(viewScale);
  const offsetRef = useRef(viewOffset);
  scaleRef.current  = viewScale;
  offsetRef.current = viewOffset;

  // ── Resize ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!wrapperRef.current) return;
    const obs = new ResizeObserver(entries => {
      for (const e of entries)
        setDimensions({ width: e.contentRect.width, height: e.contentRect.height });
    });
    obs.observe(wrapperRef.current);
    return () => obs.disconnect();
  }, []);

  // ── Auto-fit (suppressed once user has zoomed) ───────────────────────────
  useEffect(() => {
    if (hasUserZoomed) return;
    const last = shellsData[shellsData.length - 1];
    const maxR = last
      ? Math.max(last.m1_ring_R, last.m2_R_exp + 1) + 1
      : 4;
    const minDim = Math.min(dimensions.width, dimensions.height);
    setViewScale((minDim * 0.88) / (maxR * 2));
    setViewOffset({ x: dimensions.width / 2, y: dimensions.height / 2 });
  }, [shellsData, dimensions, hasUserZoomed]);

  // ── Scroll-wheel zoom toward cursor ─────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const rect = canvas.getBoundingClientRect();
      const cx = e.clientX - rect.left, cy = e.clientY - rect.top;
      const ps = scaleRef.current, po = offsetRef.current;
      const ns = Math.max(MIN_SCALE, Math.min(ps * factor, MAX_SCALE));
      const wx = (cx - po.x) / ps, wy = (cy - po.y) / ps;
      setHasUserZoomed(true);
      setViewScale(ns);
      setViewOffset({ x: cx - wx * ns, y: cy - wy * ns });
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  const zoomAt = useCallback((factor: number) => {
    const ps = scaleRef.current, po = offsetRef.current;
    const ns = Math.max(MIN_SCALE, Math.min(ps * factor, MAX_SCALE));
    const cx = dimensions.width / 2, cy = dimensions.height / 2;
    const wx = (cx - po.x) / ps, wy = (cy - po.y) / ps;
    setHasUserZoomed(true);
    setViewScale(ns);
    setViewOffset({ x: cx - wx * ns, y: cy - wy * ns });
  }, [dimensions]);

  const resetZoom = useCallback(() => setHasUserZoomed(false), []);

  // ── Heatmap (small shell counts only) ───────────────────────────────────
  const drawHeatmap = useCallback((
    ctx: CanvasRenderingContext2D, w: number, h: number,
    sc: number, off: { x: number; y: number },
  ) => {
    const R = 140, kR = 30;
    const tc = Object.assign(document.createElement('canvas'), { width: R, height: R })
      .getContext('2d')!;
    tc.globalCompositeOperation = 'screen';
    const csx = w / R, csy = h / R;

    const kern = (wx: number, wy: number) => {
      const px = (wx * sc + off.x) / csx, py = (wy * sc + off.y) / csy;
      const g = tc.createRadialGradient(px, py, 0, px, py, kR);
      g.addColorStop(0, 'rgba(255,255,255,0.15)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      tc.fillStyle = g;
      tc.beginPath(); tc.arc(px, py, kR, 0, Math.PI * 2); tc.fill();
    };
    kern(0, 0);
    shellsData.forEach(s => {
      if (method === 'M1' || method === 'COMPARE') {
        const start = getM1StartAngle(s);
        for (let i = 0; i < s.m1_N; i++) {
          const a = start + i * s.m1_theta;
          kern(s.m1_R * Math.cos(a), s.m1_R * Math.sin(a));
        }
      }
      if (method === 'M2' || method === 'COMPARE') {
        const step = (2 * Math.PI) / s.m2_N;
        for (let i = 0; i < s.m2_N; i++)
          kern(s.m2_R_exp * Math.cos(i * step), s.m2_R_exp * Math.sin(i * step));
      }
    });

    const raw = tc.getImageData(0, 0, R, R);
    const out = ctx.createImageData(R, R);
    for (let i = 0; i < raw.data.length; i += 4) {
      const c = getHeatmapColor(raw.data[i] / 255);
      out.data[i]=c[0]; out.data[i+1]=c[1]; out.data[i+2]=c[2]; out.data[i+3]=c[3];
    }
    tc.putImageData(out, 0, 0);
    ctx.save(); ctx.globalAlpha = 0.8;
    ctx.drawImage(tc.canvas, 0, 0, w, h);
    ctx.restore();
  }, [shellsData, method]);

  // ── Main render ──────────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sc  = viewScale;
    const off = viewOffset;
    const { width: W, height: H } = dimensions;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, W, H);

    const heatOn = showHeatmap && shellsData.length <= MAX_HEATMAP_SHELLS;
    if (heatOn) drawHeatmap(ctx, W, H, sc, off);

    // Viewport culling: max distance from world-origin pixel to any canvas corner
    const maxCorner = Math.sqrt(
      Math.max(off.x, W - off.x) ** 2 + Math.max(off.y, H - off.y) ** 2,
    );

    // Draw a unit circle in world coords
    const drawCircle = (wx: number, wy: number, stroke: string, fill?: string, lw = 1) => {
      const px = wx * sc + off.x, py = wy * sc + off.y;
      const r  = sc; // one world-unit radius → sc pixels
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    };

    const isDimmed  = (n: number) => {
      if (selectedShell === null && hoveredShell === null) return false;
      return n !== selectedShell && n !== hoveredShell;
    };
    const getAlpha  = (n: number) => heatOn
      ? (isDimmed(n) ? 0.08 : 0.7)
      : (isDimmed(n) ? COLORS.dim : 1.0);

    // ── M2 moat rings (behind everything) ───────────────────────────────
    if (method === 'M2' || method === 'COMPARE') {
      shellsData.forEach(s => {
        if ((s.m2_R_exp - 1) * sc > maxCorner) return;
        if (s.m2_moat <= 0.01) return;
        ctx.save();
        if (method === 'COMPARE') {
          ctx.beginPath(); ctx.rect(off.x, 0, W / 2, H); ctx.clip();
        }
        ctx.globalAlpha = getAlpha(s.n) * 0.5;
        ctx.beginPath();
        ctx.arc(off.x, off.y, s.m2_moat_inner * sc, 0, Math.PI * 2);
        ctx.arc(off.x, off.y, (s.m2_moat_inner + s.m2_moat) * sc, 0, Math.PI * 2, true);
        ctx.fillStyle = COLORS.m2Moat; ctx.fill();
        ctx.restore();
      });
    }

    // ── Center circle ────────────────────────────────────────────────────
    ctx.save();
    ctx.globalAlpha = getAlpha(0);
    drawCircle(0, 0, '#cccccc', 'rgba(200,200,200,0.15)');
    ctx.restore();

    // ── Shell rings ──────────────────────────────────────────────────────
    const drawIndividual = sc >= MIN_CIRCLE_PX;

    shellsData.forEach(s => {
      const alpha        = getAlpha(s.n);
      const isHighlighted = selectedShell === s.n || hoveredShell === s.n;

      // ---- Method 1 ------------------------------------------------
      if (method === 'M1' || method === 'COMPARE') {
        const ringPx = s.m1_R * sc;           // orbit (centre-of-circles radius)
        const shellPx = s.m1_ring_R * sc;     // outer ring-shell boundary
        if (shellPx < 0 || ringPx - sc > maxCorner) { /* culled */ } else {
          ctx.save();
          if (method === 'COMPARE') {
            ctx.beginPath(); ctx.rect(0, 0, off.x, H); ctx.clip();
          }
          ctx.globalAlpha = alpha;
          const color = isHighlighted ? COLORS.selected : COLORS.m1;
          const fill  = isHighlighted ? 'rgba(255,215,0,0.08)' : undefined;

          // Outer ring-shell boundary — plain solid circle, no gap marking
          ctx.beginPath();
          ctx.arc(off.x, off.y, shellPx, 0, Math.PI * 2);
          ctx.strokeStyle = isHighlighted ? 'rgba(255,215,0,0.45)' : COLORS.m1Ring;
          ctx.lineWidth = 1;
          ctx.stroke();

          if (drawIndividual) {
            // Place unit circles with per-shell start angle
            const start = getM1StartAngle(s);
            for (let i = 0; i < s.m1_N; i++) {
              const a  = start + i * s.m1_theta;
              const wx = s.m1_R * Math.cos(a);
              const wy = s.m1_R * Math.sin(a);
              drawCircle(wx, wy, color, fill, 1);
            }
          } else {
            // Ring-outline fallback for sub-pixel circles
            ctx.beginPath();
            ctx.arc(off.x, off.y, ringPx, 0, Math.PI * 2);
            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(0.5, 2 * sc);
            ctx.stroke();
          }

          // Circle ring split circle — dotted orbit ring through circle centres,
          // with a solid red arc in the gap region (centred exactly at the top, 3π/2).
          // Applies to both M1 and COMPARE (M1 half); clip is already set above.
          {
            const { gapStart, gapEnd } = m1GapArc(s);
            const hasGap = s.m1_angular_gap_deg > 0.05;
            const orbitColor = isHighlighted ? COLORS.selected : COLORS.m1;
            const orbitAlpha = isHighlighted ? 0.7 : 0.45;

            if (hasGap) {
              // Dotted arc — non-gap portion (from gapEnd clockwise to gapStart)
              ctx.save();
              if (method === 'COMPARE') {
                ctx.beginPath(); ctx.rect(0, 0, off.x, H); ctx.clip();
              }
              ctx.globalAlpha = alpha * orbitAlpha;
              ctx.beginPath();
              ctx.arc(off.x, off.y, ringPx, gapEnd, gapStart, false);
              ctx.strokeStyle = orbitColor;
              ctx.lineWidth = 1;
              ctx.setLineDash([4, 4]);
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.restore();

              // Solid red arc — gap portion (from gapStart clockwise to gapEnd)
              ctx.save();
              if (method === 'COMPARE') {
                ctx.beginPath(); ctx.rect(0, 0, off.x, H); ctx.clip();
              }
              ctx.globalAlpha = alpha;
              ctx.beginPath();
              ctx.arc(off.x, off.y, ringPx, gapStart, gapEnd, false);
              ctx.strokeStyle = COLORS.gapArc;
              ctx.lineWidth = Math.max(1.5, 2.5 * Math.min(sc / 5, 1));
              ctx.stroke();
              ctx.restore();

              // Gap angle label when shell is highlighted (M1 only; compare view too busy)
              if (method === 'M1' && isHighlighted && sc > 3) {
                const midAngle = 3 * Math.PI / 2;
                const lx = off.x + (ringPx + 16) * Math.cos(midAngle);
                const ly = off.y + (ringPx + 16) * Math.sin(midAngle);
                ctx.fillStyle = COLORS.gapArc;
                ctx.font = '11px var(--app-font-mono)';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(`${s.m1_angular_gap_deg.toFixed(1)}°`, lx, ly);
              }
            } else {
              // No gap — full dotted orbit ring
              ctx.save();
              if (method === 'COMPARE') {
                ctx.beginPath(); ctx.rect(0, 0, off.x, H); ctx.clip();
              }
              ctx.globalAlpha = alpha * orbitAlpha;
              ctx.beginPath();
              ctx.arc(off.x, off.y, ringPx, 0, Math.PI * 2);
              ctx.strokeStyle = orbitColor;
              ctx.lineWidth = 1;
              ctx.setLineDash([4, 4]);
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.restore();
            }
          }

          ctx.restore();
        }
      }

      // ---- Method 2 ------------------------------------------------
      if (method === 'M2' || method === 'COMPARE') {
        const ringPx = s.m2_R_exp * sc;
        if (ringPx - sc > maxCorner) { /* culled */ } else {
          ctx.save();
          if (method === 'COMPARE') {
            ctx.beginPath(); ctx.rect(off.x, 0, W / 2, H); ctx.clip();
          }
          ctx.globalAlpha = alpha;
          const color = isHighlighted ? COLORS.selected : COLORS.m2;
          const fill  = isHighlighted ? 'rgba(255,215,0,0.08)' : undefined;

          ctx.beginPath();
          ctx.arc(off.x, off.y, ringPx, 0, Math.PI * 2);
          ctx.strokeStyle = isHighlighted ? 'rgba(255,215,0,0.45)' : COLORS.m2Glow;
          ctx.lineWidth = 1;
          ctx.stroke();

          if (drawIndividual) {
            const step = (2 * Math.PI) / s.m2_N;
            for (let i = 0; i < s.m2_N; i++) {
              const a  = i * step;
              drawCircle(s.m2_R_exp * Math.cos(a), s.m2_R_exp * Math.sin(a), color, fill, 1);
            }
          } else {
            ctx.beginPath();
            ctx.arc(off.x, off.y, ringPx, 0, Math.PI * 2);
            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(0.5, 2 * sc);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    });

    // ── Compare divider ──────────────────────────────────────────────────
    if (method === 'COMPARE') {
      ctx.beginPath();
      ctx.moveTo(off.x, 0); ctx.lineTo(off.x, H);
      ctx.strokeStyle = COLORS.divider;
      ctx.lineWidth = 1; ctx.setLineDash([5,5]); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = COLORS.m1; ctx.font = 'bold 13px var(--app-font-sans)';
      ctx.textAlign = 'right'; ctx.fillText('Fixed (M1)', off.x - 12, 22);
      ctx.fillStyle = COLORS.m2;
      ctx.textAlign = 'left';  ctx.fillText('Expanded (M2)', off.x + 12, 22);
    }

  }, [shellsData, method, showHeatmap, selectedShell, hoveredShell, dimensions, viewScale, viewOffset, drawHeatmap]);

  // ── Mouse interaction ────────────────────────────────────────────────────
  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const wx = (e.clientX - rect.left  - viewOffset.x) / viewScale;
    const wy = (e.clientY - rect.top   - viewOffset.y) / viewScale;
    const r  = Math.sqrt(wx * wx + wy * wy);

    let closest: number | null = null, minDiff = 1.5;
    shellsData.forEach(s => {
      const rT = method === 'COMPARE'
        ? (wx < 0 ? s.m1_R : s.m2_R_exp)
        : method === 'M1' ? s.m1_R : s.m2_R_exp;
      const d = Math.abs(r - rT);
      if (d < minDiff) { minDiff = d; closest = s.n; }
    });
    setHoveredShell(closest);
  }, [viewScale, viewOffset, shellsData, method]);

  const handleClick = useCallback(() => {
    onSelectShell(hoveredShell === null ? null
      : hoveredShell === selectedShell ? null : hoveredShell);
  }, [hoveredShell, selectedShell, onSelectShell]);

  const selectedData = selectedShell !== null
    ? shellsData.find(s => s.n === selectedShell) : null;
  const heatmapSuppressed = showHeatmap && shellsData.length > MAX_HEATMAP_SHELLS;

  return (
    <div ref={wrapperRef} className="relative w-full h-full overflow-hidden bg-[#0f1117] rounded-lg border border-border">
      <canvas
        ref={canvasRef}
        width={dimensions.width}
        height={dimensions.height}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoveredShell(null)}
        onClick={handleClick}
        className="block cursor-crosshair"
      />

      {/* Zoom controls */}
      <div className="absolute bottom-6 left-4 flex flex-col gap-1">
        {[
          { label: '+', title: 'Zoom in',  fn: () => zoomAt(1.25) },
          { label: 'fit', title: 'Fit all', fn: resetZoom },
          { label: '−', title: 'Zoom out', fn: () => zoomAt(1/1.25) },
        ].map(b => (
          <button key={b.label} onClick={b.fn} title={b.title}
            className="w-8 h-8 rounded bg-card/80 border border-border text-foreground hover:bg-muted flex items-center justify-center font-mono text-sm leading-none select-none">
            {b.label}
          </button>
        ))}
      </div>
      <div className="absolute bottom-6 left-16 text-[10px] font-mono text-muted-foreground/50 select-none">
        {viewScale >= 1 ? `${viewScale.toFixed(1)}×` : `1/${(1/viewScale).toFixed(0)}×`}
      </div>

      {heatmapSuppressed && (
        <div className="absolute top-3 right-3 text-[10px] font-mono text-muted-foreground bg-card/70 px-2 py-1 rounded border border-border">
          Heatmap off (&gt;{MAX_HEATMAP_SHELLS} shells)
        </div>
      )}

      {/* Shell inspector */}
      {selectedData && (
        <div className="absolute bottom-6 right-6 bg-card/90 backdrop-blur border border-border rounded-lg p-4 shadow-xl max-w-xs animate-in fade-in slide-in-from-bottom-4">
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-border">
            <h3 className="font-bold text-lg" style={{ color: COLORS.selected }}>Shell {selectedData.n}</h3>
            <button onClick={() => onSelectShell(null)} className="text-muted-foreground hover:text-foreground text-sm">✕</button>
          </div>
          <div className="space-y-4 text-sm font-mono">
            {['M1','COMPARE'].includes(method) && (
              <div className="space-y-1">
                <div className="text-xs uppercase tracking-wider mb-2" style={{ color: COLORS.m1 }}>Method 1 (Fixed)</div>
                <div className="flex justify-between"><span className="text-muted-foreground">Orbit radius:</span><span>{selectedData.m1_R}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Ring shell R:</span><span>{selectedData.m1_ring_R}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Circles (N):</span><span>{selectedData.m1_N}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Gap:</span>
                  <span style={{ color: COLORS.gapArc }}>{selectedData.m1_angular_gap_deg.toFixed(4)}°</span></div>
              </div>
            )}
            {['M2','COMPARE'].includes(method) && (
              <div className="space-y-1">
                <div className="text-xs uppercase tracking-wider mb-2 mt-3" style={{ color: COLORS.m2 }}>Method 2 (Expanded)</div>
                <div className="flex justify-between"><span className="text-muted-foreground">Exp. radius:</span><span>{selectedData.m2_R_exp.toFixed(4)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Circles (N):</span><span>{selectedData.m2_N}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Expansion:</span>
                  <span style={{ color: COLORS.m2 }}>+{(selectedData.m2_R_exp - selectedData.m1_R).toFixed(4)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Moat:</span>
                  <span style={{ color: selectedData.m2_moat >= 0 ? COLORS.gapArc : COLORS.m2 }}>{selectedData.m2_moat.toFixed(4)}</span></div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
