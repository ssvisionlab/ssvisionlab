import { useEffect, useRef } from 'react';
import { LogicAnalyzerRenderer } from '../../core/services/render/LogicAnalyzerRenderer';
import type { ChannelTrace } from '../../types';

interface LogicAnalyzerProps {
  traces: ChannelTrace[];
  timebaseNs: number;
  currentTime: number;
}

export default function LogicAnalyzer({ traces, timebaseNs, currentTime }: LogicAnalyzerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<LogicAnalyzerRenderer | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Instantiate high-performance canvas renderer
    const renderer = new LogicAnalyzerRenderer(canvas);
    rendererRef.current = renderer;
    renderer.updateData(traces, timebaseNs, currentTime);
    renderer.start();

    return () => {
      renderer.stop();
    };
  }, []);

  // Update renderer data on prop changes
  useEffect(() => {
    if (rendererRef.current) {
      rendererRef.current.updateData(traces, timebaseNs, currentTime);
    }
  }, [traces, timebaseNs, currentTime]);

  return (
    <div className="grid grid-cols-[120px_1fr] h-full bg-slate-950 border-t border-slate-800/80 overflow-hidden">
      
      <div className="bg-slate-950 border-r border-slate-800 flex flex-col py-3 overflow-y-auto shrink-0 select-none">
        {traces.map((trace, idx) => (
          <div 
            key={idx} 
            className={`h-[40px] mb-[12px] flex items-center pl-3 font-mono text-xs font-bold ${trace.isBus ? 'text-sky-400' : 'text-emerald-400'} border-b border-slate-900/50`}
          >
            {trace.name}
          </div>
        ))}
      </div>

      <div className="relative w-full h-full">
        <canvas 
          ref={canvasRef} 
          width={800} 
          height={260} 
          className="w-full h-full block" 
        />
      </div>

    </div>
  );
}
