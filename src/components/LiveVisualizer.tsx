import React, { useEffect, useRef, useState } from 'react';
import type { StudioAudioEngine } from '../audio/StudioAudioEngine';

interface LiveVisualizerProps {
  engine: StudioAudioEngine;
  isMicActive: boolean;
  isRecording: boolean;
  isPlaying: boolean;
}

export const LiveVisualizer: React.FC<LiveVisualizerProps> = ({
  engine,
  isMicActive,
  isRecording,
  isPlaying,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [meters, setMeters] = useState({ inDb: -60, outDb: -60, grDb: 0 });

  useEffect(() => {
    let rafId = 0;
    let frameCounter = 0;

    const renderFrame = () => {
      const canvas = canvasRef.current;
      const snap = engine.getMeterSnapshot();

      frameCounter++;
      if (frameCounter % 4 === 0) {
        setMeters({
          inDb: Math.round(snap.inputPeakDb),
          outDb: Math.round(snap.outputPeakDb),
          grDb: Math.round(snap.compReductionDb * 10) / 10,
        });
      }

      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const rect = canvas.getBoundingClientRect();
        const width = Math.max(200, Math.floor(rect.width * dpr));
        const height = Math.max(96, Math.floor(rect.height * dpr));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, width, height);

          // Console grid lines
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
          ctx.lineWidth = 1;
          for (let y = 1; y < 4; y++) {
            const gy = (height / 4) * y;
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.lineTo(width, gy);
            ctx.stroke();
          }

          // Frequency Spectrum Bars (Purple -> Gold gradient)
          const bins = snap.frequencyBins;
          const barCount = 42;
          const step = Math.max(1, Math.floor(bins.length / barCount));
          const barWidth = width / barCount;

          for (let i = 0; i < barCount; i++) {
            const val = bins[i * step] / 255;
            const barH = val * height * 0.72;
            const x = i * barWidth + 1;
            const y = height - barH;
            const ratio = i / barCount;
            ctx.fillStyle =
              ratio > 0.55
                ? `rgba(212, 175, 55, ${0.14 + val * 0.35})`
                : `rgba(139, 92, 246, ${0.16 + val * 0.38})`;
            ctx.fillRect(x, y, Math.max(2, barWidth - 2), barH);
          }

          // Oscilloscope Waveform Line
          const td = snap.timeDomain;
          ctx.beginPath();
          ctx.lineWidth = 2 * dpr;
          ctx.strokeStyle = isRecording
            ? '#EF4444'
            : isMicActive || isPlaying
              ? '#F5C451'
              : 'rgba(139, 92, 246, 0.55)';

          const slice = width / td.length;
          for (let i = 0; i < td.length; i++) {
            const v = td[i] / 128.0;
            const y = (v * height) / 2;
            const x = i * slice;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [engine, isMicActive, isRecording, isPlaying]);

  const inPct = Math.max(0, Math.min(100, ((meters.inDb + 60) / 60) * 100));
  const outPct = Math.max(0, Math.min(100, ((meters.outDb + 60) / 60) * 100));

  return (
    <div className="rounded-2xl border border-white/10 bg-[#0E0E14] p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-[#9CA3AF]">
        <span className="font-medium text-[#F7F5F0]">
          {isRecording
            ? 'Recording Live Signal'
            : isPlaying
              ? 'Master Output Signal'
              : isMicActive
                ? 'Live Mic Input'
                : 'Console Analyzer Ready'}
        </span>
        <div className="font-mono-tabular flex items-center gap-2.5 text-[11px] sm:gap-3 sm:text-xs">
          <span>IN {meters.inDb <= -59 ? '-inf' : `${meters.inDb} dB`}</span>
          <span>OUT {meters.outDb <= -59 ? '-inf' : `${meters.outDb} dB`}</span>
          <span>GR {meters.grDb.toFixed(1)} dB</span>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        className="h-28 w-full rounded-xl bg-[#070709] border border-white/5"
      />

      {/* Stereo Input / Output Level Bars */}
      <div className="mt-2.5 grid grid-cols-2 gap-3">
        <div>
          <div className="mb-1 flex justify-between text-[11px] text-[#9CA3AF]">
            <span>Mic Input Level</span>
            <span className="font-mono-tabular">{meters.inDb} dBFS</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#F5C451] transition-all duration-75"
              style={{ width: `${inPct}%` }}
            />
          </div>
        </div>
        <div>
          <div className="mb-1 flex justify-between text-[11px] text-[#9CA3AF]">
            <span>Master Bus Level</span>
            <span className="font-mono-tabular">{meters.outDb} dBFS</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full transition-all duration-75 ${
                meters.outDb > -2
                  ? 'bg-red-500'
                  : 'bg-gradient-to-r from-[#D4AF37] to-[#F5C451]'
              }`}
              style={{ width: `${outPct}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
