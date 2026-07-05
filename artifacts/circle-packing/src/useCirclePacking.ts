import { useState, useEffect, useMemo, useRef } from 'react';
import { computeShellData, ShellData } from './geometry';

export type DisplayMethod = 'M1' | 'M2' | 'COMPARE';

export function useCirclePacking() {
  const [numShells, setNumShells] = useState<number>(5);
  const [method, setMethod] = useState<DisplayMethod>('M1');
  const [showHeatmap, setShowHeatmap] = useState<boolean>(false);
  const [isAnimating, setIsAnimating] = useState<boolean>(false);
  const [fps, setFps] = useState<number>(4);
  const [selectedShell, setSelectedShell] = useState<number | null>(null);
  
  const [showSeqPlot, setShowSeqPlot] = useState<boolean>(false);
  const [showCumulative, setShowCumulative] = useState<boolean>(false);

  const shellsData = useMemo(() => computeShellData(20), []); // compute max up to 20
  
  // Animation loop
  const animationRef = useRef<number | null>(null);
  const lastUpdateRef = useRef<number>(0);

  useEffect(() => {
    if (!isAnimating) {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      return;
    }

    const loop = (time: number) => {
      if (time - lastUpdateRef.current > 1000 / fps) {
        setNumShells(prev => (prev >= 20 ? 1 : prev + 1));
        lastUpdateRef.current = time;
      }
      animationRef.current = requestAnimationFrame(loop);
    };

    animationRef.current = requestAnimationFrame(loop);
    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [isAnimating, fps]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing in an input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      
      const key = e.key.toLowerCase();
      if (key === 'm') setMethod(prev => prev === 'M1' ? 'M2' : 'M1');
      if (key === 'v') setMethod(prev => prev === 'COMPARE' ? 'M1' : 'COMPARE');
      if (key === 'h') setShowHeatmap(prev => !prev);
      if (key === 'a') setIsAnimating(prev => !prev);
      if (key === 'p') setShowSeqPlot(prev => !prev);
      if (key === 'c') setShowCumulative(prev => !prev);
      if (key === 's') {
        const canvas = document.querySelector('canvas');
        if (canvas) {
          const a = document.createElement('a');
          a.href = canvas.toDataURL('image/png');
          a.download = `circle_packing_s${numShells}_${Date.now()}.png`;
          a.click();
        }
      }
      if (key === 'e') {
        exportCSV(shellsData.slice(0, numShells), numShells);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [numShells, shellsData]);

  return {
    numShells, setNumShells,
    method, setMethod,
    showHeatmap, setShowHeatmap,
    isAnimating, setIsAnimating,
    fps, setFps,
    selectedShell, setSelectedShell,
    showSeqPlot, setShowSeqPlot,
    showCumulative, setShowCumulative,
    shellsData: shellsData.slice(0, numShells),
    allShellsData: shellsData
  };
}

function exportCSV(shells: ShellData[], numShells: number) {
  const headers = [
    'Shell',
    'Baseline_R',
    'M1_N',
    'M1_AngularGap_deg',
    'M1_AngularGap_rad',
    'M1_LinearGap',
    'M2_N',
    'M2_R_expanded',
    'M2_Expansion',
    'M2_Moat'
  ];

  const rows = shells.map(s => [
    s.n,
    s.m1_R.toFixed(6),
    s.m1_N,
    s.m1_angular_gap_deg.toFixed(6),
    s.m1_angular_gap_rad.toFixed(6),
    s.m1_linear_gap.toFixed(6),
    s.m2_N,
    s.m2_R_exp.toFixed(6),
    (s.m2_R_exp - s.m1_R).toFixed(6),
    s.m2_moat.toFixed(6)
  ]);

  const csvContent = [
    headers.join(','),
    ...rows.map(r => r.join(','))
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `circle_packing_gaps_s${numShells}_${Date.now()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
