import React from 'react';
import { ShellData } from './geometry';
import { DisplayMethod } from './useCirclePacking';

interface DataPanelProps {
  shellsData: ShellData[];
  method: DisplayMethod;
  selectedShell: number | null;
  onSelectShell: (shell: number | null) => void;
}

export function DataPanel({ shellsData, method, selectedShell, onSelectShell }: DataPanelProps) {
  // Compute totals
  const totalM1 = shellsData.reduce((sum, s) => sum + s.m1_N, 1); // +1 for center
  const totalM2 = shellsData.reduce((sum, s) => sum + s.m2_N, 1);

  return (
    <div className="flex flex-col h-full bg-card border-l border-border rounded-r-lg overflow-hidden">
      <div className="p-4 border-b border-border bg-muted/30">
        <h2 className="text-sm font-semibold tracking-wide uppercase text-muted-foreground">Packing Data</h2>
      </div>
      
      <div className="flex-1 overflow-auto p-2">
        <table className="w-full text-xs font-mono text-right">
          <thead className="text-muted-foreground sticky top-0 bg-card z-10 shadow-sm">
            <tr>
              <th className="py-2 px-2 text-center font-normal border-b border-border">n</th>
              {['M1', 'COMPARE'].includes(method) && (
                <>
                  <th className="py-2 px-2 font-normal border-b border-border text-primary/80">N</th>
                  <th className="py-2 px-2 font-normal border-b border-border text-primary/80">Gap°</th>
                </>
              )}
              {['M2', 'COMPARE'].includes(method) && (
                <>
                  <th className="py-2 px-2 font-normal border-b border-border text-secondary/80">N2</th>
                  <th className="py-2 px-2 font-normal border-b border-border text-secondary/80" title="Positive = void gap; Negative = shell overlap">Moat (+void/-lap)</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {shellsData.map(shell => (
              <tr 
                key={shell.n}
                onClick={() => onSelectShell(selectedShell === shell.n ? null : shell.n)}
                className={`
                  cursor-pointer transition-colors border-b border-border/50
                  ${selectedShell === shell.n ? 'bg-accent/50 text-[#ffd700]' : 'hover:bg-muted/50'}
                `}
              >
                <td className="py-2 px-2 text-center text-muted-foreground">{shell.n}</td>
                
                {['M1', 'COMPARE'].includes(method) && (
                  <>
                    <td className="py-2 px-2">{shell.m1_N}</td>
                    <td className="py-2 px-2">{shell.m1_angular_gap_deg.toFixed(1)}°</td>
                  </>
                )}
                
                {['M2', 'COMPARE'].includes(method) && (
                  <>
                    <td className="py-2 px-2">{shell.m2_N}</td>
                    <td className="py-2 px-2">{shell.m2_moat.toFixed(3)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="p-4 border-t border-border bg-muted/20 text-xs font-mono space-y-1">
        <div className="text-muted-foreground mb-2 font-sans font-medium uppercase tracking-wider text-[10px]">Total Circles Packed</div>
        {['M1', 'COMPARE'].includes(method) && (
          <div className="flex justify-between">
            <span className="text-primary">Method 1:</span>
            <span className="text-foreground">{totalM1}</span>
          </div>
        )}
        {['M2', 'COMPARE'].includes(method) && (
          <div className="flex justify-between">
            <span className="text-secondary">Method 2:</span>
            <span className="text-foreground">{totalM2}</span>
          </div>
        )}
      </div>
    </div>
  );
}
