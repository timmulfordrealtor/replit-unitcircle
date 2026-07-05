import React, { useState, useMemo, useCallback } from 'react';
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, LineChart, Line, Cell, ComposedChart, Legend, ReferenceLine
} from 'recharts';
import { ShellData } from './geometry';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

interface SequencePlotProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  shellsData: ShellData[];
  allShellsData: ShellData[];
}

export function SequencePlot({ isOpen, onOpenChange, shellsData, allShellsData }: SequencePlotProps) {
  const [formula, setFormula] = useState<string>("1/n");
  const [activeFormula, setActiveFormula] = useState<string | null>(null);
  
  // Safe math expression evaluator — no eval/Function with user strings
  const safeMathEval = useCallback((expr: string, nVal: number): number | null => {
    if (!expr.trim()) return null;
    try {
      let e = expr;
      // Replace named functions (longest first to avoid partial matches)
      const subs: [RegExp, string][] = [
        [/\barctan\b/gi, 'Math.atan'], [/\barcsin\b/gi, 'Math.asin'], [/\barccos\b/gi, 'Math.acos'],
        [/\batan2\b/gi, 'Math.atan2'], [/\batan\b/gi, 'Math.atan'],
        [/\basin\b/gi, 'Math.asin'], [/\bacos\b/gi, 'Math.acos'],
        [/\bsinh\b/gi, 'Math.sinh'], [/\bcosh\b/gi, 'Math.cosh'], [/\btanh\b/gi, 'Math.tanh'],
        [/\bsin\b/gi, 'Math.sin'], [/\bcos\b/gi, 'Math.cos'], [/\btan\b/gi, 'Math.tan'],
        [/\bsqrt\b/gi, 'Math.sqrt'], [/\bcbrt\b/gi, 'Math.cbrt'], [/\babs\b/gi, 'Math.abs'],
        [/\blog10\b/gi, 'Math.log10'], [/\blog2\b/gi, 'Math.log2'],
        [/\bln\b/gi, 'Math.log'], [/\blog\b/gi, 'Math.log'],
        [/\bfloor\b/gi, 'Math.floor'], [/\bceil\b/gi, 'Math.ceil'], [/\bround\b/gi, 'Math.round'],
        [/\bexp\b/gi, 'Math.exp'], [/\bpow\b/gi, 'Math.pow'],
        [/\bpi\b/gi, Math.PI.toString()],
        [/\bn\b/g, nVal.toString()],
        // Euler's number: only standalone 'e' not adjacent to digits/letters (avoid scientific notation)
        [/(?<![0-9A-Za-z_])e(?![0-9A-Za-z_])/g, Math.E.toString()],
        [/\^/g, '**'], [/\bmod\b/gi, '%'],
      ];
      for (const [pat, rep] of subs) e = e.replace(pat, rep);

      // Validate: strip known Math.xxx, then only digits/operators/parens/spaces should remain
      const stripped = e.replace(
        /Math\.(atan2?|asin|acos|sinh?|cosh?|tanh?|sqrt|cbrt|abs|log10|log2|log|floor|ceil|round|exp|pow)\b/g, '#'
      );
      if (!/^[#\d\s.+\-*/%()**]+$/.test(stripped)) return null;

      const fn = new Function('Math', `"use strict"; return (${e});`);
      const result = fn(Math);
      return typeof result === 'number' && isFinite(result) ? result : null;
    } catch {
      return null;
    }
  }, []);

  // Prepare data with formula fit
  const plotData = useMemo(() => {
    return shellsData.map(d => {
      const n = d.n;
      let fitValue = null;
      
      if (activeFormula) {
        fitValue = safeMathEval(activeFormula, n);
      }

      return {
        ...d,
        expansion: d.m2_R_exp - d.m1_R,
        fit: fitValue,
        ref1: 1 / n,
        ref2: 1 / (n * n),
        ref3: Math.sqrt(n),
        ref4: Math.log(n)
      };
    });
  }, [shellsData, activeFormula]);

  const rmsError = useMemo(() => {
    if (!activeFormula) return null;
    let sumSq = 0;
    let count = 0;
    for (const d of plotData) {
      if (d.fit !== null && !isNaN(d.fit)) {
        // Compare against expansion
        const err = d.expansion - d.fit;
        sumSq += err * err;
        count++;
      }
    }
    return count > 0 ? Math.sqrt(sumSq / count) : null;
  }, [plotData, activeFormula]);

  // Custom tooltips
  const customTooltipStyle = {
    backgroundColor: 'hsl(var(--card))',
    border: '1px solid hsl(var(--border))',
    borderRadius: '4px',
    color: 'hsl(var(--foreground))',
    fontFamily: 'var(--app-font-mono)',
    fontSize: '12px'
  };

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div style={customTooltipStyle} className="p-3 shadow-xl">
          <p className="font-sans font-bold mb-1 border-b border-border pb-1">Shell {label}</p>
          {payload.map((p: any, i: number) => (
            <p key={i} style={{ color: p.color }}>
              {p.name}: {Number(p.value).toFixed(4)}
            </p>
          ))}
        </div>
      );
    }
    return null;
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[95vw] w-[1400px] h-[95vh] flex flex-col bg-card border-border text-foreground">
        <DialogHeader>
          <DialogTitle className="text-xl font-mono text-primary">Sequence Analysis</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Structural patterns and deviations across shells n=1 to {shellsData.length}
          </DialogDescription>
        </DialogHeader>
        
        <div className="flex-1 grid grid-cols-3 grid-rows-2 gap-4 mt-2 min-h-0">
          
          {/* Panel A: M1 Angular Gap */}
          <div className="border border-border rounded-lg bg-[#0f1117] p-4 flex flex-col">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">A. Angular Gap (M1)</h3>
            <div className="flex-1 min-h-0">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={plotData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#222" vertical={false} />
                  <XAxis dataKey="n" stroke="#555" tick={{fill: '#888', fontSize: 10}} />
                  <YAxis stroke="#555" tick={{fill: '#888', fontSize: 10}} />
                  <Tooltip content={<CustomTooltip />} />
                  <Area 
                    type="monotone" 
                    dataKey="m1_angular_gap_deg" 
                    name="Gap (°)"
                    stroke="var(--color-primary)" 
                    fill="var(--color-primary)" 
                    fillOpacity={0.2} 
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Panel B: M1 Linear Gap */}
          <div className="border border-border rounded-lg bg-[#0f1117] p-4 flex flex-col">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">B. Linear Gap Growth (M1)</h3>
            <div className="flex-1 min-h-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={plotData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#222" vertical={false} />
                  <XAxis dataKey="n" stroke="#555" tick={{fill: '#888', fontSize: 10}} />
                  <YAxis stroke="#555" tick={{fill: '#888', fontSize: 10}} />
                  <Tooltip content={<CustomTooltip />} />
                  <Line 
                    type="monotone" 
                    dataKey="m1_linear_gap" 
                    name="Linear Gap"
                    stroke="#ff3366" 
                    strokeWidth={2}
                    dot={{ r: 2, fill: '#ff3366' }} 
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Panel E: Formula Fit Comparison */}
          <div className="col-span-1 row-span-2 border border-border rounded-lg bg-[#0f1117] p-4 flex flex-col">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">E. Formula Fit: Radial Expansion ΔR</h3>
            
            <div className="flex gap-2 mb-4">
              <Input 
                value={formula} 
                onChange={(e) => setFormula(e.target.value)}
                placeholder="e.g. 1/(n*n)"
                className="font-mono text-sm bg-card"
                onKeyDown={(e) => { if (e.key === 'Enter') setActiveFormula(formula); }}
              />
              <Button onClick={() => setActiveFormula(formula)} variant="secondary">Overlay</Button>
            </div>

            {activeFormula && rmsError !== null && (
              <div className="mb-4 text-xs font-mono bg-card/50 p-2 rounded border border-border text-foreground">
                <span className="text-muted-foreground">RMS Error (vs Expansion):</span> <span className="text-secondary">{rmsError.toFixed(6)}</span>
              </div>
            )}

            <div className="flex-1 min-h-0">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={plotData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#222" vertical={false} />
                  <XAxis dataKey="n" stroke="#555" tick={{fill: '#888', fontSize: 10}} />
                  <YAxis stroke="#555" tick={{fill: '#888', fontSize: 10}} />
                  <Tooltip content={<CustomTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 10, fontFamily: 'var(--app-font-sans)' }} />
                  
                  {/* Reference curves - faint */}
                  <Line type="monotone" dataKey="ref1" name="1/n" stroke="#555" strokeDasharray="3 3" dot={false} strokeWidth={1} />
                  <Line type="monotone" dataKey="ref2" name="1/n²" stroke="#665" strokeDasharray="3 3" dot={false} strokeWidth={1} />
                  <Line type="monotone" dataKey="ref3" name="√n" stroke="#566" strokeDasharray="3 3" dot={false} strokeWidth={1} />
                  <Line type="monotone" dataKey="ref4" name="ln(n)" stroke="#556" strokeDasharray="3 3" dot={false} strokeWidth={1} />
                  
                  {/* Actual Expansion */}
                  <Line type="monotone" dataKey="expansion" name="Actual ΔR" stroke="var(--color-secondary)" strokeWidth={3} dot={{r: 3, fill: "var(--color-secondary)"}} />
                  
                  {/* Formula Fit */}
                  {activeFormula && (
                    <Line type="monotone" dataKey="fit" name={`Fit: ${activeFormula}`} stroke="#ffd700" strokeWidth={2} dot={false} />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Panel C: M2 Moat Thickness */}
          <div className="border border-border rounded-lg bg-[#0f1117] p-4 flex flex-col">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">C. Moat Void Thickness (M2)</h3>
            <div className="flex-1 min-h-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={plotData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#222" vertical={false} />
                  <XAxis dataKey="n" stroke="#555" tick={{fill: '#888', fontSize: 10}} />
                  <YAxis stroke="#555" tick={{fill: '#888', fontSize: 10}} />
                  <Tooltip content={<CustomTooltip />} />
                  <Bar dataKey="m2_moat" name="Moat Thickness">
                    {plotData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.m2_moat >= 0 ? 'var(--color-secondary)' : 'var(--color-destructive)'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Panel D: Expansion vs Baseline */}
          <div className="border border-border rounded-lg bg-[#0f1117] p-4 flex flex-col">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">D. Radial Expansion ΔR (M2)</h3>
            <div className="flex-1 min-h-0">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={plotData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#222" vertical={false} />
                  <XAxis dataKey="n" stroke="#555" tick={{fill: '#888', fontSize: 10}} />
                  <YAxis stroke="#555" tick={{fill: '#888', fontSize: 10}} />
                  <Tooltip content={<CustomTooltip />} />
                  <Area 
                    type="step" 
                    dataKey="expansion"
                    name="Expansion ΔR"
                    stroke="var(--color-secondary)" 
                    fill="var(--color-secondary)" 
                    fillOpacity={0.2} 
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

        </div>
      </DialogContent>
    </Dialog>
  );
}
