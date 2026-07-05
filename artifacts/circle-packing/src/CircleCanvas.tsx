import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ShellData, GAP_START_ANGLE } from './geometry';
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
  m1Glow: 'rgba(74, 158, 255, 0.18)',
  m2: '#ff8c42',
  m2Glow: 'rgba(255, 140, 66, 0.18)',
  m2Moat: 'rgba(255, 50, 50, 0.25)',
  selected: '#ffd700',
  dim: 0.18,
  divider: 'rgba(255,255,255,0.3)',
  gapArc: '#ff3366',
};

const HEATMAP_COLORS = [
  [15, 17, 23, 0],
  [20, 30, 80, 255],
  [100, 30, 120, 255],
  [200, 40, 100, 255],
  [255, 100, 40, 255],
  [255, 215, 0, 255],
  [255, 255, 255, 255],
];

function getHeatmapColor(value: number): [number, number, number, number] {
  value = Math.max(0, Math.min(1, value));
  if (value === 0) return [15, 17, 23, 0];
  const steps = HEATMAP_COLORS.length - 1;
  const sv = value * steps;
  const idx = Math.floor(sv);
  const r = sv - idx;
  if (idx >= steps) return HEATMAP_COLORS[steps] as [number, number, number, number];
  const c1 = HEATMAP_COLORS[idx];
  const c2 = HEATMAP_COLORS[idx + 1];
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * r),
    Math.round(c1[1] + (c2[1] - c1[1]) * r),
    Math.round(c1[2] + (c2[2] - c1[2]) * r),
    Math.round(c1[3] + (c2[3] - c1[3]) * r),
  ];
}

// Draw individual circles only when their pixel radius is at least this large
const MIN_CIRCLE_PX = 1.5;
// Disable expensive heatmap above this many shells
const MAX_HEATMAP_SHELLS = 80;
// Zoom limits
const MIN_SCALE = 0.0001;
const MAX_SCALE = 500_000;

export function CircleCanvas({ shellsData, method, showHeatmap, selectedShell, onSelectShell }: CircleCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  // Rendering view: scale (world→px) + offset (canvas coords of world origin)
  const [viewScale, setViewScale] = useState(20);
  const [viewOffset, setViewOffset] = useState({ x: 400, y: 300 });
  // hasUserZoomed: when true, auto-fit is suppressed
  const [hasUserZoomed, setHasUserZoomed] = useState(false);

  const [hoveredShell, setHoveredShell] = useState<number | null>(null);

  // Stable refs for event-handler access without stale closure issues
  const viewScaleRef = useRef(viewScale);
  const viewOffsetRef = useRef(viewOffset);
  viewScaleRef.current = viewScale;
  viewOffsetRef.current = viewOffset;

  // --- Resize observer ---
  useEffect(() => {
    if (!wrapperRef.current) return;
    const obs = new ResizeObserver(entries => {
      for (const e of entries) {
        setDimensions({ width: e.contentRect.width, height: e.contentRect.height });
      }
    });
    obs.observe(wrapperRef.current);
    return () => obs.disconnect();
  }, []);

  // --- Auto-fit (suppressed once the user has manually zoomed) ---
  useEffect(() => {
    if (hasUserZoomed) return;
    const maxR =
      shellsData.length > 0
        ? Math.max(shellsData[shellsData.length - 1].m1_R, shellsData[shellsData.length - 1].m2_R_exp) + 2
        : 3;
    const minDim = Math.min(dimensions.width, dimensions.height);
    setViewScale((minDim * 0.88) / (maxR * 2));
    setViewOffset({ x: dimensions.width / 2, y: dimensions.height / 2 });
  }, [shellsData, dimensions, hasUserZoomed]);

  // --- Scroll-wheel zoom toward cursor (non-passive) ---
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const rect = canvas.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const prev = viewScaleRef.current;
      const off = viewOffsetRef.current;
      const newScale = Math.max(MIN_SCALE, Math.min(prev * factor, MAX_SCALE));
      // World point under cursor stays fixed
      const wx = (cx - off.x) / prev;
      const wy = (cy - off.y) / prev;
      setHasUserZoomed(true);
      setViewScale(newScale);
      setViewOffset({ x: cx - wx * newScale, y: cy - wy * newScale });
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  const zoomAt = useCallback((factor: number) => {
    const s = viewScaleRef.current;
    const off = viewOffsetRef.current;
    const newScale = Math.max(MIN_SCALE, Math.min(s * factor, MAX_SCALE));
    // Zoom toward canvas center
    const cx = dimensions.width / 2;
    const cy = dimensions.height / 2;
    const wx = (cx - off.x) / s;
    const wy = (cy - off.y) / s;
    setHasUserZoomed(true);
    setViewScale(newScale);
    setViewOffset({ x: cx - wx * newScale, y: cy - wy * newScale });
  }, [dimensions]);

  const resetZoom = useCallback(() => {
    setHasUserZoomed(false);
    // auto-fit effect will fire on next render
  }, []);

  // --- Heatmap (only for small shell counts) ---
  const drawHeatmap = useCallback(
    (ctx: CanvasRenderingContext2D, width: number, height: number, scale: number, offset: { x: number; y: number }) => {
      const gridRes = 140;
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = gridRes;
      tempCanvas.height = gridRes;
      const tc = tempCanvas.getContext('2d')!;
      tc.globalCompositeOperation = 'screen';

      const csx = width / gridRes;
      const csy = height / gridRes;
      const kR = 30;

      // center
      const drawKernel = (wx: number, wy: number) => {
        const px = (wx * scale + offset.x) / csx;
        const py = (wy * scale + offset.y) / csy;
        const g = tc.createRadialGradient(px, py, 0, px, py, kR);
        g.addColorStop(0, 'rgba(255,255,255,0.15)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        tc.fillStyle = g;
        tc.beginPath();
        tc.arc(px, py, kR, 0, Math.PI * 2);
        tc.fill();
      };

      drawKernel(0, 0);
      shellsData.forEach(shell => {
        if (method === 'M1' || method === 'COMPARE') {
          for (let i = 0; i < shell.m1_N; i++) {
            const a = GAP_START_ANGLE + i * shell.m1_theta;
            drawKernel(shell.m1_R * Math.cos(a), shell.m1_R * Math.sin(a));
          }
        }
        if (method === 'M2' || method === 'COMPARE') {
          const step = (2 * Math.PI) / shell.m2_N;
          for (let i = 0; i < shell.m2_N; i++) {
            drawKernel(shell.m2_R_exp * Math.cos(i * step), shell.m2_R_exp * Math.sin(i * step));
          }
        }
      });

      const raw = tc.getImageData(0, 0, gridRes, gridRes);
      const out = ctx.createImageData(gridRes, gridRes);
      for (let i = 0; i < raw.data.length; i += 4) {
        const c = getHeatmapColor(raw.data[i] / 255);
        out.data[i] = c[0]; out.data[i + 1] = c[1];
        out.data[i + 2] = c[2]; out.data[i + 3] = c[3];
      }
      tc.putImageData(out, 0, 0);
      ctx.save();
      ctx.globalAlpha = 0.8;
      ctx.drawImage(tempCanvas, 0, 0, width, height);
      ctx.restore();
    },
    [shellsData, method]
  );

  // --- Main render ---
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const scale = viewScale;
    const offset = viewOffset;

    ctx.clearRect(0, 0, dimensions.width, dimensions.height);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, dimensions.width, dimensions.height);

    const heatmapActive = showHeatmap && shellsData.length <= MAX_HEATMAP_SHELLS;
    if (heatmapActive) drawHeatmap(ctx, dimensions.width, dimensions.height, scale, offset);

    // Max distance from canvas origin to any corner (for viewport culling)
    const maxCornerDist = Math.sqrt(
      Math.max(offset.x, dimensions.width - offset.x) ** 2 +
      Math.max(offset.y, dimensions.height - offset.y) ** 2
    );

    // Whether individual circles are big enough to distinguish
    const drawIndividual = scale >= MIN_CIRCLE_PX;

    const drawCircle = (wx: number, wy: number, wr: number, stroke: string, fill?: string) => {
      ctx.beginPath();
      ctx.arc(wx * scale + offset.x, wy * scale + offset.y, wr * scale, 0, Math.PI * 2);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    };

    const isDimmed = (n: number) => {
      if (selectedShell === null && hoveredShell === null) return false;
      if (selectedShell === n || (selectedShell === null && hoveredShell === n)) return false;
      return true;
    };
    const getAlpha = (n: number) => {
      if (heatmapActive) return isDimmed(n) ? 0.1 : 0.7;
      return isDimmed(n) ? COLORS.dim : 1.0;
    };

    // M2 moat rings (drawn behind circles)
    if (method === 'M2' || method === 'COMPARE') {
      shellsData.forEach(shell => {
        if ((shell.m2_R_exp - 1) * scale > maxCornerDist) return;
        if (shell.m2_moat <= 0.01) return;
        ctx.save();
        if (method === 'COMPARE') {
          ctx.beginPath();
          ctx.rect(offset.x, 0, dimensions.width / 2, dimensions.height);
          ctx.clip();
        }
        ctx.globalAlpha = getAlpha(shell.n) * 0.5;
        ctx.beginPath();
        ctx.arc(offset.x, offset.y, shell.m2_moat_inner * scale, 0, Math.PI * 2);
        ctx.arc(offset.x, offset.y, (shell.m2_moat_inner + shell.m2_moat) * scale, 0, Math.PI * 2, true);
        ctx.fillStyle = COLORS.m2Moat;
        ctx.fill();
        ctx.restore();
      });
    }

    // Center circle
    ctx.save();
    ctx.globalAlpha = getAlpha(0);
    drawCircle(0, 0, 1, '#ffffff', 'rgba(255,255,255,0.1)');
    ctx.restore();

    // Shell rings
    shellsData.forEach(shell => {
      const alpha = getAlpha(shell.n);
      const isHighlighted = selectedShell === shell.n || hoveredShell === shell.n;

      // ---- Method 1 ----
      if (method === 'M1' || method === 'COMPARE') {
        const ringPx = shell.m1_R * scale;
        if (ringPx - scale <= maxCornerDist) {
          ctx.save();
          if (method === 'COMPARE') {
            ctx.beginPath();
            ctx.rect(0, 0, offset.x, dimensions.height);
            ctx.clip();
          }
          ctx.globalAlpha = alpha;
          const color = isHighlighted ? COLORS.selected : COLORS.m1;
          const fill = isHighlighted ? 'rgba(255,215,0,0.1)' : undefined;

          // Dashed ring guide
          ctx.beginPath();
          ctx.arc(offset.x, offset.y, ringPx, 0, Math.PI * 2);
          ctx.strokeStyle = isHighlighted ? 'rgba(255,215,0,0.3)' : COLORS.m1Glow;
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.stroke();
          ctx.setLineDash([]);

          if (drawIndividual) {
            // Compute circle centers inline (no allocation beyond this scope)
            for (let i = 0; i < shell.m1_N; i++) {
              const a = GAP_START_ANGLE + i * shell.m1_theta;
              drawCircle(shell.m1_R * Math.cos(a), shell.m1_R * Math.sin(a), 1, color, fill);
            }
          } else {
            // Ring-outline fallback when circles are sub-pixel
            ctx.beginPath();
            ctx.arc(offset.x, offset.y, ringPx, 0, Math.PI * 2);
            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(0.5, 2 * scale);
            ctx.stroke();
          }

          // Gap arc (M1 only, not in compare — too cluttered)
          if (method === 'M1' && shell.m1_angular_gap_deg > 0.05) {
            const halfTheta = shell.m1_theta / 2;
            const gapStart = GAP_START_ANGLE + (shell.m1_N - 1) * shell.m1_theta + halfTheta;
            const gapEnd = GAP_START_ANGLE + 2 * Math.PI - halfTheta;
            ctx.beginPath();
            ctx.arc(offset.x, offset.y, ringPx, gapStart, gapEnd, false);
            ctx.strokeStyle = COLORS.gapArc;
            ctx.lineWidth = Math.max(2, 3 * Math.min(scale / 5, 1));
            ctx.stroke();

            if (isHighlighted && scale > 2) {
              const midAngle = (gapStart + gapEnd) / 2;
              const lx = offset.x + (ringPx + 18) * Math.cos(midAngle);
              const ly = offset.y + (ringPx + 18) * Math.sin(midAngle);
              ctx.fillStyle = COLORS.gapArc;
              ctx.font = '11px var(--app-font-mono)';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(`${shell.m1_angular_gap_deg.toFixed(1)}°`, lx, ly);
            }
          }

          ctx.restore();
        }
      }

      // ---- Method 2 ----
      if (method === 'M2' || method === 'COMPARE') {
        const ringPx = shell.m2_R_exp * scale;
        if (ringPx - scale <= maxCornerDist) {
          ctx.save();
          if (method === 'COMPARE') {
            ctx.beginPath();
            ctx.rect(offset.x, 0, dimensions.width / 2, dimensions.height);
            ctx.clip();
          }
          ctx.globalAlpha = alpha;
          const color = isHighlighted ? COLORS.selected : COLORS.m2;
          const fill = isHighlighted ? 'rgba(255,215,0,0.1)' : undefined;

          ctx.beginPath();
          ctx.arc(offset.x, offset.y, ringPx, 0, Math.PI * 2);
          ctx.strokeStyle = isHighlighted ? 'rgba(255,215,0,0.3)' : COLORS.m2Glow;
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.stroke();
          ctx.setLineDash([]);

          if (drawIndividual) {
            const step = (2 * Math.PI) / shell.m2_N;
            for (let i = 0; i < shell.m2_N; i++) {
              const a = i * step;
              drawCircle(shell.m2_R_exp * Math.cos(a), shell.m2_R_exp * Math.sin(a), 1, color, fill);
            }
          } else {
            ctx.beginPath();
            ctx.arc(offset.x, offset.y, ringPx, 0, Math.PI * 2);
            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(0.5, 2 * scale);
            ctx.stroke();
          }

          ctx.restore();
        }
      }
    });

    // Compare divider
    if (method === 'COMPARE') {
      ctx.beginPath();
      ctx.moveTo(offset.x, 0);
      ctx.lineTo(offset.x, dimensions.height);
      ctx.strokeStyle = COLORS.divider;
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = COLORS.m1;
      ctx.font = 'bold 14px var(--app-font-sans)';
      ctx.textAlign = 'right';
      ctx.fillText('Fixed (M1)', offset.x - 14, 24);
      ctx.fillStyle = COLORS.m2;
      ctx.textAlign = 'left';
      ctx.fillText('Expanded (M2)', offset.x + 14, 24);
    }
  }, [shellsData, method, showHeatmap, selectedShell, hoveredShell, dimensions, viewScale, viewOffset, drawHeatmap]);

  // --- Mouse interaction ---
  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const wx = (e.clientX - rect.left - viewOffset.x) / viewScale;
    const wy = (e.clientY - rect.top - viewOffset.y) / viewScale;
    const r = Math.sqrt(wx * wx + wy * wy);

    let closestShell: number | null = null;
    let minDiff = Math.max(1.5, 1.5 / viewScale); // 1.5 world-units, floor at 1.5px

    shellsData.forEach(shell => {
      const rTarget =
        method === 'COMPARE'
          ? (wx < 0 ? shell.m1_R : shell.m2_R_exp)
          : method === 'M1' ? shell.m1_R : shell.m2_R_exp;
      const diff = Math.abs(r - rTarget);
      if (diff < minDiff) { minDiff = diff; closestShell = shell.n; }
    });

    setHoveredShell(closestShell);
  }, [viewScale, viewOffset, shellsData, method]);

  const handleClick = useCallback(() => {
    onSelectShell(hoveredShell !== null ? (hoveredShell === selectedShell ? null : hoveredShell) : null);
  }, [hoveredShell, selectedShell, onSelectShell]);

  const selectedData = selectedShell !== null ? shellsData.find(s => s.n === selectedShell) : null;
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
        <button
          onClick={() => zoomAt(1.25)}
          title="Zoom in"
          className="w-8 h-8 rounded bg-card/80 border border-border text-foreground hover:bg-muted flex items-center justify-center font-mono text-base leading-none select-none"
        >+</button>
        <button
          onClick={resetZoom}
          title="Reset zoom to fit"
          className="w-8 h-8 rounded bg-card/80 border border-border text-muted-foreground hover:bg-muted flex items-center justify-center font-mono text-xs leading-none select-none"
        >fit</button>
        <button
          onClick={() => zoomAt(1 / 1.25)}
          title="Zoom out"
          className="w-8 h-8 rounded bg-card/80 border border-border text-foreground hover:bg-muted flex items-center justify-center font-mono text-base leading-none select-none"
        >−</button>
      </div>

      {/* Zoom level badge */}
      <div className="absolute bottom-6 left-16 text-[10px] font-mono text-muted-foreground/60 select-none">
        {viewScale >= 1 ? `${viewScale.toFixed(1)}×` : `1/${(1 / viewScale).toFixed(0)}×`}
      </div>

      {/* Heatmap suppressed notice */}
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
            {['M1', 'COMPARE'].includes(method) && (
              <div className="space-y-1">
                <div className="text-xs uppercase tracking-wider mb-2" style={{ color: COLORS.m1 }}>Method 1 (Fixed)</div>
                <div className="flex justify-between"><span className="text-muted-foreground">Radius:</span><span>{selectedData.m1_R}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Circles (N):</span><span>{selectedData.m1_N}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Gap Angle:</span><span style={{ color: COLORS.gapArc }}>{selectedData.m1_angular_gap_deg.toFixed(4)}°</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Gap Linear:</span><span style={{ color: COLORS.gapArc }}>{selectedData.m1_linear_gap.toFixed(4)}</span></div>
              </div>
            )}
            {['M2', 'COMPARE'].includes(method) && (
              <div className="space-y-1">
                <div className="text-xs uppercase tracking-wider mb-2 mt-3" style={{ color: COLORS.m2 }}>Method 2 (Expanded)</div>
                <div className="flex justify-between"><span className="text-muted-foreground">Exp. Radius:</span><span>{selectedData.m2_R_exp.toFixed(4)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Circles (N):</span><span>{selectedData.m2_N}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Expansion:</span><span style={{ color: COLORS.m2 }}>+{(selectedData.m2_R_exp - selectedData.m1_R).toFixed(4)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Moat:</span><span style={{ color: selectedData.m2_moat >= 0 ? COLORS.gapArc : COLORS.m2 }}>{selectedData.m2_moat.toFixed(4)}</span></div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
