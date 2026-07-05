import React, { useMemo } from 'react';
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, LineChart, Line, ComposedChart, Legend, ReferenceLine
} from 'recharts';
import { ShellData } from './geometry';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';

interface CumulativePanelProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  shellsData: ShellData[];
}

export function CumulativePanel({ isOpen, onOpenChange, shellsData }: CumulativePanelProps) {
  
  const cumulativeData = useMemo(() => {
    let sumM1 = 1; // start with center circle
    let sumM2 = 1;
    let sumAreaM1 = 0; // area of angular gaps
    let sumAreaM2 = 0; // area of moats

    return shellsData.map(s => {
      sumM1 += s.m1_N;
      sumM2 += s.m2_N;
      
      // Rough area estimation
      // M1 gap area roughly = R * linear_gap * 1 (circle radius is 1, so shell width is ~2)
      // Actually, gap sector area = 0.5 * R^2 * theta. Let's use that for outer edge of shell minus inner edge.
      const R_out = s.m1_R + 1;
      const R_in = s.m1_R - 1;
      const areaM1 = 0.5 * (R_out*R_out - R_in*R_in) * s.m1_angular_gap_rad;
      sumAreaM1 += areaM1;

      // M2 moat area = pi * (R_out^2 - R_in^2)
      const moat_R_out = s.m2_moat_inner + s.m2_moat;
      const moat_R_in = s.m2_moat_inner;
      const areaM2 = s.m2_moat > 0 ? Math.PI * (moat_R_out*moat_R_out - moat_R_in*moat_R_in) : 0;
      sumAreaM2 += areaM2;

      // Efficiency = Area of circles / Area of annulus
      const shellArea = Math.PI * (R_out*R_out - R_in*R_in);
      const circleArea = Math.PI * 1 * 1;
      const effM1 = (s.m1_N * circleArea) / shellArea;
      
      const shellAreaM2 = Math.PI * ((s.m2_R_exp+1)**2 - (s.m2_R_exp-1)**2);
      const effM2 = (s.m2_N * circleArea) / shellAreaM2;

      return {
        n: s.n,
        total_M1: sumM1,
        total_M2: sumM2,
        diff_N: s.m2_N - s.m1_N,
        cum_waste_M1: sumAreaM1,
        cum_waste_M2: sumAreaM2,
        eff_M1: effM1,
        eff_M2: effM2
      };
    });
  }, [shellsData]);

  const customTooltipStyle = {
    backgroundColor: 'hsl(var(--card))',
    border: '1px solid hsl(var(--border))',
    borderRadius: '4px',
    color: 'hsl(var(--foreground))',
    fontFamily: 'var(--app-font-mono)',
    fontSize: '12px'
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[90vw] w-[1200px] h-[90vh] flex flex-col bg-card border-border text-foreground">
        <DialogHeader>
          <DialogTitle className="text-xl font-mono text-primary">Cumulative Metrics</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Aggregate performance comparison of Fixed vs Expanded packing strategies.
          </DialogDescription>
        </DialogHeader>
        
        <div className="flex-1 grid grid-cols-2 grid-rows-2 gap-4 mt-4 min-h-0">
          
          {/* Panel A: Cumulative Count */}
          <div className="border border-border rounded-lg bg-[#0f1117] p-4 flex flex-col">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">A. Cumulative Yield (ΣN)</h3>
            <div className="flex-1 min-h-0">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={cumulativeData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#222" vertical={false} />
                  <XAxis dataKey="n" stroke="#555" tick={{fill: '#888', fontSize: 10}} />
                  <YAxis stroke="#555" tick={{fill: '#888', fontSize: 10}} />
                  <Tooltip contentStyle={customTooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12, fontFamily: 'var(--app-font-sans)' }}/>
                  <Area type="monotone" dataKey="total_M1" name="M1 Total" fillOpacity={0.1} fill="var(--color-primary)" stroke="var(--color-primary)" />
                  <Area type="monotone" dataKey="total_M2" name="M2 Total" fillOpacity={0.1} fill="var(--color-secondary)" stroke="var(--color-secondary)" />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Panel B: Per-shell Yield Diff */}
          <div className="border border-border rounded-lg bg-[#0f1117] p-4 flex flex-col">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">B. Marginal Yield Gain (M2 - M1)</h3>
            <div className="flex-1 min-h-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={cumulativeData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#222" vertical={false} />
                  <XAxis dataKey="n" stroke="#555" tick={{fill: '#888', fontSize: 10}} />
                  <YAxis stroke="#555" tick={{fill: '#888', fontSize: 10}} allowDecimals={false} />
                  <Tooltip contentStyle={customTooltipStyle} />
                  <Bar dataKey="diff_N" name="Extra Circles in M2" fill="var(--color-secondary)" radius={[2,2,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Panel C: Cumulative Waste */}
          <div className="border border-border rounded-lg bg-[#0f1117] p-4 flex flex-col">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">C. Cumulative Spatial Waste</h3>
            <div className="flex-1 min-h-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={cumulativeData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#222" vertical={false} />
                  <XAxis dataKey="n" stroke="#555" tick={{fill: '#888', fontSize: 10}} />
                  <YAxis stroke="#555" tick={{fill: '#888', fontSize: 10}} />
                  <Tooltip contentStyle={customTooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12, fontFamily: 'var(--app-font-sans)' }}/>
                  <Line type="monotone" dataKey="cum_waste_M1" name="M1 Gap Area" stroke="var(--color-primary)" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="cum_waste_M2" name="M2 Moat Area" stroke="var(--color-destructive)" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Panel D: Packing Efficiency */}
          <div className="border border-border rounded-lg bg-[#0f1117] p-4 flex flex-col">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">D. Per-Shell Packing Efficiency</h3>
            <div className="flex-1 min-h-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={cumulativeData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#222" vertical={false} />
                  <XAxis dataKey="n" stroke="#555" tick={{fill: '#888', fontSize: 10}} />
                  <YAxis stroke="#555" tick={{fill: '#888', fontSize: 10}} domain={[0.6, 0.9]} />
                  <Tooltip contentStyle={customTooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12, fontFamily: 'var(--app-font-sans)' }}/>
                  <ReferenceLine y={Math.PI / (2 * Math.sqrt(3))} stroke="#fff" strokeDasharray="3 3" label={{ position: 'top', value: 'Optimal (0.9069)', fill: '#888', fontSize: 10 }} />
                  <Line type="monotone" dataKey="eff_M1" name="M1 Efficiency" stroke="var(--color-primary)" strokeWidth={2} dot={{r:2}} />
                  <Line type="monotone" dataKey="eff_M2" name="M2 Efficiency" stroke="var(--color-secondary)" strokeWidth={2} dot={{r:2}} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

        </div>
      </DialogContent>
    </Dialog>
  );
}
