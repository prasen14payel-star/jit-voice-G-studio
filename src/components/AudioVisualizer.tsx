import { useEffect, useRef } from 'react';

interface AudioVisualizerProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  isDark: boolean;
}

const BAR_COUNT = 52;

export function AudioVisualizer({ analyser, isPlaying, isDark }: AudioVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothedBarsRef = useRef<Float32Array>(new Float32Array(BAR_COUNT));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const bufferLength = analyser ? analyser.frequencyBinCount : 64;
    const dataArray = new Uint8Array(bufferLength);
    let phase = 0;

    const draw = () => {
      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);
      phase += isPlaying ? 0.08 : 0.025;

      // Subtle center hairline
      ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
      ctx.stroke();

      const gap = 3;
      const barWidth = (width - 16 - gap * (BAR_COUNT - 1)) / BAR_COUNT;
      const startX = 8;

      if (analyser && isPlaying) {
        analyser.getByteFrequencyData(dataArray);
      }

      for (let i = 0; i < BAR_COUNT; i++) {
        let targetNorm = 0;
        if (analyser && isPlaying) {
          const binIndex = Math.floor((i / BAR_COUNT) * (bufferLength * 0.65));
          const audioVal = dataArray[binIndex] / 255;
          // Combine live frequency energy with subtle harmonic wave so low-level ambience still shimmers smoothly
          const harmonic = 0.08 + 0.06 * Math.sin(phase + i * 0.35);
          targetNorm = Math.max(audioVal, harmonic);
        } else {
          // Subtle sculpted idle waveform bars
          const envelope = Math.sin((i / (BAR_COUNT - 1)) * Math.PI);
          const wave = 0.14 + 0.11 * Math.sin(phase + i * 0.42) * envelope;
          targetNorm = Math.max(0.08, wave);
        }

        const prev = smoothedBarsRef.current[i] || 0.1;
        const smoothed = prev + (targetNorm - prev) * (isPlaying ? 0.32 : 0.12);
        smoothedBarsRef.current[i] = smoothed;

        const barHeight = Math.max(4, smoothed * (height - 10));
        const x = startX + i * (barWidth + gap);
        const y = (height - barHeight) / 2;

        if (isPlaying) {
          const grad = ctx.createLinearGradient(0, y, 0, y + barHeight);
          if (smoothed > 0.72) {
            grad.addColorStop(0, '#ef4444');
            grad.addColorStop(0.5, '#f59e0b');
            grad.addColorStop(1, '#ef4444');
          } else {
            grad.addColorStop(0, '#fbbf24');
            grad.addColorStop(0.5, '#f59e0b');
            grad.addColorStop(1, '#d97706');
          }
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = isDark
            ? 'rgba(245, 158, 11, 0.24)'
            : 'rgba(217, 119, 6, 0.26)';
        }

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [analyser, isPlaying, isDark]);

  return (
    <canvas
      ref={canvasRef}
      width={520}
      height={56}
      aria-label="Live broadcast audio waveform visualizer"
      className="w-full h-14 rounded-lg bg-slate-100/90 dark:bg-[#0B0F17]/80 border border-slate-200 dark:border-white/[0.08]"
    />
  );
}
