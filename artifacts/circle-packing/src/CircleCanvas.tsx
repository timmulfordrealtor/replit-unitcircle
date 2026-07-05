import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ShellData } from './geometry';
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
  m1Glow: 'rgba(74, 158, 255, 0.2)',
  m2: '#ff8c42',
  m2Glow: 'rgba(255, 140, 66, 0.2)',
  m2Moat: 'rgba(255, 50, 50, 0.3)',
  selected: '#ffd700',
  dim: 0.2,
  divider: 'rgba(255,255,255,0.3)',
  gapArc: '#ff3366',
};

// Colors for the heatmap (Navy -> Purple -> Magenta -> Orange -> Gold -> White)
const HEATMAP_COLORS = [
  [15, 17, 23, 0],       // background (transparent)
  [20, 30, 80, 255],     // navy
  [100, 30, 120, 255],   // purple
  [200, 40, 100, 255],   // magenta
  [255, 100, 40, 255],   // orange
  [255, 215, 0, 255],    // gold
  [255, 255, 255, 255]   // white
];

function getHeatmapColor(value: number): [number, number, number, number] {
  value = Math.max(0, Math.min(1, value));
  if (value === 0) return [15, 17, 23, 0];
  
  const steps = HEATMAP_COLORS.length - 1;
  const scaledValue = value * steps;
  const index = Math.floor(scaledValue);
  const remainder = scaledValue - index;

  if (index >= steps) return HEATMAP_COLORS[steps] as [number, number, number, number];

  const c1 = HEATMAP_COLORS[index];
  const c2 = HEATMAP_COLORS[index + 1];

  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * remainder),
    Math.round(c1[1] + (c2[1] - c1[1]) * remainder),
    Math.round(c1[2] + (c2[2] - c1[2]) * remainder),
    Math.round(c1[3] + (c2[3] - c1[3]) * remainder)
  ];
}

export function CircleCanvas({
  shellsData,
  method,
  showHeatmap,
  selectedShell,
  onSelectShell,
}: CircleCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  const [scale, setScale] = useState(20);
  const [offset, setOffset] = useState({ x: 400, y: 300 });
  const [hoveredShell, setHoveredShell] = useState<number | null>(null);
  
  // Resize observer
  useEffect(() => {
    if (!wrapperRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (let entry of entries) {
        setDimensions({
          width: entry.contentRect.width,
          height: entry.contentRect.height
        });
      }
    });
    observer.observe(wrapperRef.current);
    return () => observer.disconnect();
  }, []);

  // Compute view transform based on data
  useEffect(() => {
    const maxR = shellsData.length > 0 
      ? Math.max(shellsData[shellsData.length-1].m1_R, shellsData[shellsData.length-1].m2_R_exp) + 2
      : 3;
    
    // Fit to smaller dimension with padding
    const minDim = Math.min(dimensions.width, dimensions.height);
    const newScale = (minDim * 0.9) / (maxR * 2);
    
    setScale(newScale);
    setOffset({
      x: dimensions.width / 2,
      y: dimensions.height / 2
    });
  }, [shellsData, dimensions]);

  const drawHeatmap = useCallback((ctx: CanvasRenderingContext2D, width: number, height: number) => {
    const gridRes = 150; // lower for performance, higher for quality
    
    // Collect all points based on current method
    const points: {x: number, y: number}[] = [{x: 0, y: 0}]; // center
    shellsData.forEach(shell => {
      if (method === 'M1' || method === 'COMPARE') {
        points.push(...shell.m1_centers);
      }
      if (method === 'M2' || method === 'COMPARE') {
        points.push(...shell.m2_centers);
      }
    });

    const imgData = ctx.createImageData(gridRes, gridRes);
    const cellSizeX = width / gridRes;
    const cellSizeY = height / gridRes;
    const radiusSq = (3 * scale) * (3 * scale); // Influence radius

    // Create a temporary canvas to draw the heatmap
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = gridRes;
    tempCanvas.height = gridRes;
    const tempCtx = tempCanvas.getContext('2d')!;

    // Draw radial gradients for each point to simulate KDE
    tempCtx.globalCompositeOperation = 'screen';
    
    points.forEach(p => {
      const px = (p.x * scale + offset.x) / cellSizeX;
      const py = (p.y * scale + offset.y) / cellSizeY;
      const r = 30; // pixels in temp canvas
      
      const grad = tempCtx.createRadialGradient(px, py, 0, px, py, r);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.15)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      tempCtx.fillStyle = grad;
      tempCtx.beginPath();
      tempCtx.arc(px, py, r, 0, Math.PI * 2);
      tempCtx.fill();
    });

    // Map grayscale to colors
    const rawData = tempCtx.getImageData(0, 0, gridRes, gridRes);
    for (let i = 0; i < rawData.data.length; i += 4) {
      const val = rawData.data[i] / 255;
      const color = getHeatmapColor(val);
      imgData.data[i] = color[0];
      imgData.data[i+1] = color[1];
      imgData.data[i+2] = color[2];
      imgData.data[i+3] = color[3];
    }
    
    tempCtx.putImageData(imgData, 0, 0);
    
    ctx.save();
    ctx.globalAlpha = 0.8;
    ctx.drawImage(tempCanvas, 0, 0, width, height);
    ctx.restore();

  }, [shellsData, method, scale, offset]);

  // Main render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, dimensions.width, dimensions.height);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, dimensions.width, dimensions.height);

    if (showHeatmap) {
      drawHeatmap(ctx, dimensions.width, dimensions.height);
    }

    const drawCircle = (x: number, y: number, r: number, stroke: string, fill?: string) => {
      ctx.beginPath();
      ctx.arc(x * scale + offset.x, y * scale + offset.y, r * scale, 0, Math.PI * 2);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    };

    const isDimmed = (n: number) => {
      if (selectedShell === null && hoveredShell === null) return false;
      if (selectedShell === n) return false;
      if (selectedShell === null && hoveredShell === n) return false;
      return true;
    };

    const getAlpha = (n: number) => {
      if (showHeatmap) {
        return isDimmed(n) ? 0.1 : 0.7;
      }
      return isDimmed(n) ? COLORS.dim : 1.0;
    };

    // Draw M2 moats first so they are behind circles
    if (method === 'M2' || method === 'COMPARE') {
      shellsData.forEach(shell => {
        if (shell.m2_moat > 0.01) { // Only draw if visually significant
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
        }
      });
    }

    // Draw center circle
    ctx.save();
    ctx.globalAlpha = getAlpha(0);
    drawCircle(0, 0, 1, '#ffffff', 'rgba(255,255,255,0.1)');
    ctx.restore();

    // Draw shells
    shellsData.forEach(shell => {
      const alpha = getAlpha(shell.n);
      const isHighlighted = selectedShell === shell.n || hoveredShell === shell.n;
      
      // Method 1
      if (method === 'M1' || method === 'COMPARE') {
        ctx.save();
        if (method === 'COMPARE') {
          ctx.beginPath();
          ctx.rect(0, 0, offset.x, dimensions.height);
          ctx.clip();
        }
        
        ctx.globalAlpha = alpha;
        const color = isHighlighted ? COLORS.selected : COLORS.m1;
        const fill = isHighlighted ? 'rgba(255,215,0,0.1)' : undefined;
        
        // Draw baseline circle
        ctx.beginPath();
        ctx.arc(offset.x, offset.y, shell.m1_R * scale, 0, Math.PI * 2);
        ctx.strokeStyle = isHighlighted ? 'rgba(255,215,0,0.3)' : COLORS.m1Glow;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
        
        shell.m1_centers.forEach(c => drawCircle(c.x, c.y, 1, color, fill));

        // Draw angular gap indicator if not comparing (too cluttered)
        if (method === 'M1' && shell.m1_angular_gap_deg > 0.1) {
          // Gap runs from the far edge of the last circle to the near edge of the first circle (at 0°)
          // Each circle subtends theta radians; half-theta is the angular radius of one circle
          const halfTheta = shell.m1_theta / 2;
          const gapStart = (shell.m1_N - 1) * shell.m1_theta + halfTheta; // far edge of last circle
          const gapEnd = 2 * Math.PI - halfTheta;                          // near edge of first circle

          ctx.beginPath();
          ctx.arc(offset.x, offset.y, shell.m1_R * scale, gapStart, gapEnd, false);
          ctx.strokeStyle = COLORS.gapArc;
          ctx.lineWidth = 3;
          ctx.stroke();

          // Gap label
          if (isHighlighted) {
            const midAngle = (startAngle + endAngle) / 2;
            const lx = offset.x + (shell.m1_R * scale + 20) * Math.cos(midAngle);
            const ly = offset.y + (shell.m1_R * scale + 20) * Math.sin(midAngle);
            ctx.fillStyle = COLORS.gapArc;
            ctx.font = '12px var(--app-font-mono)';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(`${shell.m1_angular_gap_deg.toFixed(1)}°`, lx, ly);
          }
        }
        
        ctx.restore();
      }

      // Method 2
      if (method === 'M2' || method === 'COMPARE') {
        ctx.save();
        if (method === 'COMPARE') {
          ctx.beginPath();
          ctx.rect(offset.x, 0, dimensions.width / 2, dimensions.height);
          ctx.clip();
        }
        
        ctx.globalAlpha = alpha;
        const color = isHighlighted ? COLORS.selected : COLORS.m2;
        const fill = isHighlighted ? 'rgba(255,215,0,0.1)' : undefined;
        
        // Draw expanded baseline circle
        ctx.beginPath();
        ctx.arc(offset.x, offset.y, shell.m2_R_exp * scale, 0, Math.PI * 2);
        ctx.strokeStyle = isHighlighted ? 'rgba(255,215,0,0.3)' : COLORS.m2Glow;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        shell.m2_centers.forEach(c => drawCircle(c.x, c.y, 1, color, fill));
        ctx.restore();
      }
    });

    // Draw compare divider
    if (method === 'COMPARE') {
      ctx.beginPath();
      ctx.moveTo(offset.x, 0);
      ctx.lineTo(offset.x, dimensions.height);
      ctx.strokeStyle = COLORS.divider;
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
      
      // Labels
      ctx.fillStyle = COLORS.m1;
      ctx.font = 'bold 16px var(--app-font-sans)';
      ctx.textAlign = 'right';
      ctx.fillText('Fixed Shells (M1)', offset.x - 20, 30);
      
      ctx.fillStyle = COLORS.m2;
      ctx.textAlign = 'left';
      ctx.fillText('Expanded Shells (M2)', offset.x + 20, 30);
    }

  }, [shellsData, method, showHeatmap, selectedShell, hoveredShell, dimensions, scale, offset, drawHeatmap]);

  // Handle interaction
  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    
    const x = (e.clientX - rect.left - offset.x) / scale;
    const y = (e.clientY - rect.top - offset.y) / scale;
    const r = Math.sqrt(x*x + y*y);
    
    // Find closest shell
    let closestShell = null;
    let minDiff = 1.5; // Threshold radius difference to snap
    
    shellsData.forEach(shell => {
      let r_target = method === 'M1' || method === 'COMPARE' ? shell.m1_R : shell.m2_R_exp;
      if (method === 'COMPARE') {
         r_target = x < 0 ? shell.m1_R : shell.m2_R_exp;
      }
      
      const diff = Math.abs(r - r_target);
      if (diff < minDiff) {
        minDiff = diff;
        closestShell = shell.n;
      }
    });
    
    setHoveredShell(closestShell);
  };

  const handleClick = () => {
    if (hoveredShell !== null) {
      onSelectShell(hoveredShell === selectedShell ? null : hoveredShell);
    } else {
      onSelectShell(null);
    }
  };

  const selectedData = selectedShell !== null ? shellsData.find(s => s.n === selectedShell) : null;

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
      
      {/* Shell Inspector Annotation */}
      {selectedData && (
        <div className="absolute bottom-6 right-6 bg-card/90 backdrop-blur border border-border rounded-lg p-4 shadow-xl max-w-xs animate-in fade-in slide-in-from-bottom-4">
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-border">
            <h3 className="font-bold text-selected text-lg">Shell {selectedData.n}</h3>
            <button onClick={() => onSelectShell(null)} className="text-muted-foreground hover:text-foreground text-sm">
              ✕
            </button>
          </div>
          
          <div className="space-y-4 text-sm font-mono">
            {['M1', 'COMPARE'].includes(method) && (
              <div className="space-y-1">
                <div className="text-primary font-bold font-sans text-xs uppercase tracking-wider mb-2">Method 1 (Fixed)</div>
                <div className="flex justify-between"><span>Radius:</span> <span className="text-foreground">{selectedData.m1_R}</span></div>
                <div className="flex justify-between"><span>Circles (N):</span> <span className="text-foreground">{selectedData.m1_N}</span></div>
                <div className="flex justify-between"><span>Gap Angle:</span> <span className="text-destructive">{selectedData.m1_angular_gap_deg.toFixed(2)}°</span></div>
                <div className="flex justify-between"><span>Gap Linear:</span> <span className="text-destructive">{selectedData.m1_linear_gap.toFixed(4)}</span></div>
              </div>
            )}
            
            {['M2', 'COMPARE'].includes(method) && (
              <div className="space-y-1">
                <div className="text-secondary font-bold font-sans text-xs uppercase tracking-wider mb-2 mt-3">Method 2 (Expanded)</div>
                <div className="flex justify-between"><span>Exp. Radius:</span> <span className="text-foreground">{selectedData.m2_R_exp.toFixed(4)}</span></div>
                <div className="flex justify-between"><span>Circles (N):</span> <span className="text-foreground">{selectedData.m2_N}</span></div>
                <div className="flex justify-between"><span>Expansion:</span> <span className="text-secondary">+{(selectedData.m2_R_exp - selectedData.m1_R).toFixed(4)}</span></div>
                <div className="flex justify-between"><span>Moat Void:</span> <span className="text-destructive">{selectedData.m2_moat.toFixed(4)}</span></div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
