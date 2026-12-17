import { useEffect, useRef } from 'react';

interface AudioVisualizerProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  isDark: boolean;
}

export function AudioVisualizer({ analyser, isPlaying, isDark }: AudioVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const bufferLength = analyser ? analyser.frequencyBinCount : 64;
    const dataArray = new Uint8Array(bufferLength);

    const draw = () => {
      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      // Subtle center baseline
      ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(100, 116, 139, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
      ctx.stroke();

      if (analyser && isPlaying) {
        analyser.getByteFrequencyData(dataArray);
        const bars = 44;
        const gap = 3;
        const barWidth = (width - gap * (bars - 1)) / bars;

        for (let i = 0; i < bars; i++) {
          const binIndex = Math.floor((i / bars) * (bufferLength * 0.65));
          const val = dataArray[binIndex] / 255;
          const barHeight = Math.max(3, val * (height - 8));
          const x = i * (barWidth + gap);
          const y = (height - barHeight) / 2;

          ctx.fillStyle = val > 0.72 ? '#ef4444' : val > 0.42 ? '#f59e0b' : '#d97706';
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, barHeight, 2);
          ctx.fill();
        }
      } else {
        const bars = 44;
        const gap = 3;
        const barWidth = (width - gap * (bars - 1)) / bars;
        ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(100, 116, 139, 0.22)';
        for (let i = 0; i < bars; i++) {
          const x = i * (barWidth + gap);
          ctx.fillRect(x, height / 2 - 1.5, barWidth, 3);
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [analyser, isPlaying, isDark]);

  return (
    <canvas
      ref={canvasRef}
      width={360}
      height={48}
      aria-label="Live broadcast audio level meter"
      className="w-full h-12 rounded-md bg-slate-100/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800"
    />
  );
}
