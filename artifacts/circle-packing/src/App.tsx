import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Route, Switch, Router as WouterRouter } from 'wouter';
import NotFound from '@/pages/not-found';

import { useCirclePacking } from './useCirclePacking';
import { CircleCanvas } from './CircleCanvas';
import { DataPanel } from './DataPanel';
import { SequencePlot } from './SequencePlot';
import { CumulativePanel } from './CumulativePanel';
import { 
  Play, Pause, Download, BarChart2, PieChart, 
  SplitSquareHorizontal, Grid, Maximize2 
} from 'lucide-react';
import { Slider } from '@/components/ui/slider';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

function CirclePackingApp() {
  const {
    numShells, setNumShells,
    method, setMethod,
    showHeatmap, setShowHeatmap,
    isAnimating, setIsAnimating,
    fps, setFps,
    selectedShell, setSelectedShell,
    showSeqPlot, setShowSeqPlot,
    showCumulative, setShowCumulative,
    shellsData,
    allShellsData
  } = useCirclePacking();

  return (
    <div className="flex flex-col h-screen bg-background text-foreground overflow-hidden selection:bg-primary/30">
      
      {/* Top Bar / Header */}
      <header className="h-16 flex items-center justify-between px-6 border-b border-border bg-card z-10 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-primary/50 flex items-center justify-center bg-primary/10">
            <div className="w-4 h-4 rounded-full border border-secondary bg-secondary/20" />
          </div>
          <div>
            <h1 className="font-sans font-bold text-lg tracking-tight leading-none text-foreground">Concentric Packing</h1>
            <p className="text-[10px] uppercase font-mono tracking-widest text-muted-foreground mt-1">Geometry Visualizer</p>
          </div>
        </div>

        <div className="flex items-center gap-6">
          {/* Controls Group */}
          <div className="flex items-center gap-3 bg-muted/30 p-1.5 rounded-lg border border-border/50">
            
            <div className="flex rounded-md overflow-hidden border border-border">
              <button 
                onClick={() => setMethod('M1')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors ${method === 'M1' ? 'bg-primary text-primary-foreground font-bold' : 'bg-transparent hover:bg-muted text-muted-foreground'}`}
              >
                M1 [Fixed]
              </button>
              <button 
                onClick={() => setMethod('M2')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors ${method === 'M2' ? 'bg-secondary text-secondary-foreground font-bold' : 'bg-transparent hover:bg-muted text-muted-foreground'}`}
              >
                M2 [Exp]
              </button>
              <button 
                onClick={() => setMethod('COMPARE')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors ${method === 'COMPARE' ? 'bg-accent-foreground text-card font-bold' : 'bg-transparent hover:bg-muted text-muted-foreground'}`}
              >
                Compare
              </button>
            </div>

            <div className="h-6 w-px bg-border mx-1" />

            <div className="flex items-center gap-3 w-48 px-2">
              <span className="text-xs font-mono text-muted-foreground w-12 text-right">n={numShells}</span>
              <Slider 
                value={[numShells]} 
                min={1} 
                max={20} 
                step={1}
                onValueChange={(val) => setNumShells(val[0])}
                className="flex-1"
                disabled={isAnimating}
              />
            </div>
          </div>

          {/* Actions Group */}
          <div className="flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button 
                  variant={showHeatmap ? 'default' : 'ghost'} 
                  size="icon" 
                  onClick={() => setShowHeatmap(!showHeatmap)}
                  className={showHeatmap ? 'bg-purple-600 hover:bg-purple-700 text-white' : ''}
                >
                  <Grid className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom"><p className="font-mono text-xs">Heatmap (H)</p></TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button 
                  variant={isAnimating ? 'default' : 'ghost'} 
                  size="icon" 
                  onClick={() => setIsAnimating(!isAnimating)}
                  className={isAnimating ? 'bg-green-600 hover:bg-green-700 text-white' : ''}
                >
                  {isAnimating ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom"><p className="font-mono text-xs">Animate (A)</p></TooltipContent>
            </Tooltip>

            <div className="h-6 w-px bg-border mx-2" />

            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" onClick={() => setShowSeqPlot(true)}>
                  <BarChart2 className="h-4 w-4 text-primary" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom"><p className="font-mono text-xs">Sequence Plot (P)</p></TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" onClick={() => setShowCumulative(true)}>
                  <PieChart className="h-4 w-4 text-secondary" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom"><p className="font-mono text-xs">Cumulative Data (C)</p></TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" onClick={() => {
                  const ev = new KeyboardEvent('keydown', { key: 'e' });
                  window.dispatchEvent(ev);
                }}>
                  <Download className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom"><p className="font-mono text-xs">Export CSV (E)</p></TooltipContent>
            </Tooltip>
            
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" onClick={() => {
                  const ev = new KeyboardEvent('keydown', { key: 's' });
                  window.dispatchEvent(ev);
                }}>
                  <Maximize2 className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom"><p className="font-mono text-xs">Screenshot (S)</p></TooltipContent>
            </Tooltip>

          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 flex p-4 gap-4 min-h-0">
        
        {/* Canvas Area */}
        <section className="flex-1 rounded-lg border border-border shadow-2xl relative">
          <CircleCanvas 
            shellsData={shellsData} 
            method={method} 
            showHeatmap={showHeatmap}
            selectedShell={selectedShell}
            onSelectShell={setSelectedShell}
          />
          
          {/* Animation FPS overlay */}
          {isAnimating && (
            <div className="absolute top-4 left-4 bg-background/80 backdrop-blur border border-border rounded-md px-3 py-2 flex items-center gap-3">
              <span className="text-xs font-mono text-muted-foreground w-12 text-right">{fps} fps</span>
              <Slider 
                value={[fps]} 
                min={1} 
                max={12} 
                step={1}
                onValueChange={(val) => setFps(val[0])}
                className="w-24"
              />
            </div>
          )}
        </section>

        {/* Data Panel Area */}
        <aside className="w-[400px] shrink-0 h-full drop-shadow-xl">
          <DataPanel 
            shellsData={shellsData} 
            method={method}
            selectedShell={selectedShell}
            onSelectShell={setSelectedShell}
          />
        </aside>

      </main>

      {/* Modals */}
      <SequencePlot 
        isOpen={showSeqPlot} 
        onOpenChange={setShowSeqPlot} 
        shellsData={shellsData} 
        allShellsData={allShellsData} 
      />
      
      <CumulativePanel 
        isOpen={showCumulative} 
        onOpenChange={setShowCumulative} 
        shellsData={shellsData} 
      />
      
    </div>
  );
}

const queryClient = new QueryClient();

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Switch>
            <Route path="/" component={CirclePackingApp} />
            <Route component={NotFound} />
          </Switch>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
