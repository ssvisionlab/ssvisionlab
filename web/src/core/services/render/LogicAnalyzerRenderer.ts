import type { ChannelTrace } from '../../../types';

export class LogicAnalyzerRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private traces: ChannelTrace[] = [];
  private timebaseNs: number = 5000;
  private currentTime: number = 0;
  private animationFrameId: number | null = null;
  private isRunning: boolean = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not get 2D context from canvas');
    }
    this.ctx = context;
  }

  public updateData(traces: ChannelTrace[], timebaseNs: number, currentTime: number) {
    this.traces = traces;
    this.timebaseNs = timebaseNs;
    this.currentTime = currentTime;
  }

  public start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.loop();
  }

  public stop() {
    this.isRunning = false;
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  private loop = () => {
    if (!this.isRunning) return;
    this.render();
    this.animationFrameId = requestAnimationFrame(this.loop);
  };

  public render() {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;

    // Clear background with premium engineering dark slate color
    ctx.fillStyle = '#0f172a'; // slate-900
    ctx.fillRect(0, 0, W, H);

    const channelHeight = 40;
    const padding = 12;
    const spacing = 12;

    // Draw grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)'; // slate-400 at 5% opacity
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }

    this.traces.forEach((trace, idx) => {
      const trackTop = padding + idx * (channelHeight + spacing);
      const trackBottom = trackTop + channelHeight;
      const trackMid = trackTop + channelHeight / 2;

      // Draw channel lane background
      ctx.fillStyle = 'rgba(15, 23, 42, 0.6)'; // slate-950
      ctx.fillRect(0, trackTop, W, channelHeight);

      // Lane bottom border
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.6)'; // slate-800
      ctx.beginPath();
      ctx.moveTo(0, trackBottom);
      ctx.lineTo(W, trackBottom);
      ctx.stroke();

      if (!trace.samples || trace.samples.length === 0) return;

      const startTime = Math.max(0, this.currentTime - this.timebaseNs);

      if (!trace.isBus) {
        // Render binary waveform
        ctx.strokeStyle = '#10b981'; // emerald-500
        ctx.lineWidth = 2;
        ctx.beginPath();

        let first = true;
        trace.samples.forEach((s, sIdx) => {
          if (s.time < startTime) return;

          const x = ((s.time - startTime) / this.timebaseNs) * W;
          const y = s.value === 1 ? trackTop + 6 : trackBottom - 6;

          if (first) {
            ctx.moveTo(x, y);
            first = false;
          } else {
            const prevVal = trace.samples[sIdx - 1].value;
            const prevY = prevVal === 1 ? trackTop + 6 : trackBottom - 6;
            ctx.lineTo(x, prevY);
            ctx.lineTo(x, y);
          }
        });
        ctx.stroke();
      } else {
        // Render multi-bit bus waveform (hex / binary label inside hexagons)
        ctx.lineWidth = 1.5;

        for (let i = 0; i < trace.samples.length; i++) {
          const s = trace.samples[i];
          if (s.time < startTime) continue;

          const nextSample = trace.samples[i + 1];
          const xStart = ((s.time - startTime) / this.timebaseNs) * W;
          const xEnd = nextSample ? ((nextSample.time - startTime) / this.timebaseNs) * W : W;

          if (xStart >= W) break;

          ctx.strokeStyle = '#38bdf8'; // sky-400
          ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';

          ctx.beginPath();
          // Hexagon shape for bus data interval
          ctx.moveTo(xStart, trackMid);
          ctx.lineTo(xStart + 6, trackTop + 4);
          ctx.lineTo(xEnd - 6, trackTop + 4);
          ctx.lineTo(xEnd, trackMid);
          ctx.lineTo(xEnd - 6, trackBottom - 4);
          ctx.lineTo(xStart + 6, trackBottom - 4);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Render value string inside the hexagon
          ctx.fillStyle = '#f1f5f9';
          ctx.font = 'bold 9px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';

          const textVal = String(s.value);
          const textWidth = ctx.measureText(textVal).width;
          const boxWidth = xEnd - xStart;

          if (boxWidth > textWidth + 14) {
            ctx.fillText(textVal, xStart + boxWidth / 2, trackMid);
          }
        }
      }
    });
  }
}
