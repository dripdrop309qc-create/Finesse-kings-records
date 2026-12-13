import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Download,
  Headphones,
  Heart,
  Mic,
  Pause,
  Pencil,
  Play,
  Plus,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { getScaleNoteNames, MUSICAL_KEYS, MUSICAL_SCALES } from '../audio/musicTheory';
import type { StudioAudioEngine } from '../audio/StudioAudioEngine';
import type {
  MusicalKey,
  MusicalScale,
  PitchTelemetry,
  StudioTrack,
  VocalEffectsChain,
  VocalPreset,
} from '../types/studio';
import { LiveVisualizer } from './LiveVisualizer';

interface PitchStudioTabProps {
  engine: StudioAudioEngine;
  workletSupported: boolean;
  isMicActive: boolean;
  isMonitoring: boolean;
  isRecording: boolean;
  isRecordingPaused: boolean;
  isPlaying: boolean;
  recordingSeconds: number;
  liveRecordingPeaks: number[];
  recordProcessed: boolean;
  hasBluetoothWarning: boolean;
  musicalKey: MusicalKey;
  scale: MusicalScale;
  effects: VocalEffectsChain;
  allPresets: VocalPreset[];
  favoritePresetIds: string[];
  activePresetId: string | null;
  telemetry: PitchTelemetry;
  selectedTrack: StudioTrack | null;
  isBakingTrack: boolean;
  isExportingProcessed: boolean;
  lastCompressedExport: { blob: Blob; mimeType: string } | null;
  lastTakePreviewUrl: string | null;
  onToggleMic: () => void;
  onToggleMonitor: () => void;
  onToggleRecordProcessed: (processed: boolean) => void;
  onToggleRecord: () => void;
  onPauseResumeRecord: () => void;
  onPlayPause: () => void;
  onStopTransport: () => void;
  onKeyChange: (key: MusicalKey) => void;
  onScaleChange: (scale: MusicalScale) => void;
  onUpdateEffects: (patch: Partial<VocalEffectsChain>) => void;
  onApplyPreset: (preset: VocalPreset) => void;
  onToggleFavoritePreset: (id: string) => void;
  onSaveCustomPreset: (name: string, category: string, description: string) => Promise<void>;
  onRenamePreset: (id: string, newName: string) => Promise<void>;
  onDeleteCustomPreset: (id: string) => Promise<void>;
  onBakePitchToSelectedTrack: () => void;
  onExportProcessedWav: () => void;
  onExportLastCompressed: () => void;
}

type FxRackTab = 'filters-eq' | 'comp-drive' | 'chorus-echo' | 'delay-reverb';

function formatTimer(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe % 1) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export const PitchStudioTab: React.FC<PitchStudioTabProps> = ({
  engine,
  workletSupported,
  isMicActive,
  isMonitoring,
  isRecording,
  isRecordingPaused,
  isPlaying,
  recordingSeconds,
  liveRecordingPeaks,
  recordProcessed,
  hasBluetoothWarning,
  musicalKey,
  scale,
  effects,
  allPresets,
  favoritePresetIds,
  activePresetId,
  telemetry,
  selectedTrack,
  isBakingTrack,
  isExportingProcessed,
  lastCompressedExport,
  lastTakePreviewUrl,
  onToggleMic,
  onToggleMonitor,
  onToggleRecordProcessed,
  onToggleRecord,
  onPauseResumeRecord,
  onPlayPause,
  onStopTransport,
  onKeyChange,
  onScaleChange,
  onUpdateEffects,
  onApplyPreset,
  onToggleFavoritePreset,
  onSaveCustomPreset,
  onRenamePreset,
  onDeleteCustomPreset,
  onBakePitchToSelectedTrack,
  onExportProcessedWav,
  onExportLastCompressed,
}) => {
  const [fxTab, setFxTab] = useState<FxRackTab>('filters-eq');
  const [presetFilter, setPresetFilter] = useState<'all' | 'favorites' | 'custom'>('all');
  const [showSavePreset, setShowSavePreset] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [newPresetCategory, setNewPresetCategory] = useState('Custom Pitch Chain');
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  const [draftPresetName, setDraftPresetName] = useState('');

  const centsClamp = Math.max(-50, Math.min(50, telemetry.centsOff || 0));
  const needlePercent = 50 + centsClamp;
  const activeScaleNotes = useMemo(
    () => getScaleNoteNames(musicalKey, scale),
    [musicalKey, scale]
  );

  const visiblePresets = useMemo(() => {
    if (presetFilter === 'favorites') {
      return allPresets.filter((p) => favoritePresetIds.includes(p.id));
    }
    if (presetFilter === 'custom') {
      return allPresets.filter((p) => p.isCustom);
    }
    return allPresets;
  }, [allPresets, presetFilter, favoritePresetIds]);

  const handleSaveCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPresetName.trim()) return;
    await onSaveCustomPreset(
      newPresetName,
      newPresetCategory,
      `${musicalKey} ${scale} · Tune ${effects.pitchEnabled ? `${effects.retuneSpeed}%` : 'Off'} · Rev ${Math.round(effects.reverbMix * 100)}%`
    );
    setNewPresetName('');
    setShowSavePreset(false);
  };

  const handleCommitRename = async (presetId: string) => {
    if (!draftPresetName.trim()) {
      setEditingPresetId(null);
      return;
    }
    await onRenamePreset(presetId, draftPresetName);
    setEditingPresetId(null);
    setDraftPresetName('');
  };

  return (
    <div className="space-y-4 lg:grid lg:grid-cols-12 lg:gap-6 lg:space-y-0">
      {/* Left Column: Real-Time Pitch Engine, Monitoring, Recording & Export */}
      <div className="space-y-4 lg:col-span-6">
        {!workletSupported && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <p>
              AudioWorklet live pitch shifting is unavailable in this browser context. Pitch detection uses YIN fallback polling, and offline pitch baking works on recorded takes.
            </p>
          </div>
        )}

        {/* Input / Post-FX Output Monitoring & Waveform */}
        <LiveVisualizer
          engine={engine}
          isMicActive={isMicActive}
          isRecording={isRecording && !isRecordingPaused}
          isPlaying={isPlaying}
        />

        {/* Live Pitch Tracker & DSP Tuning Controls */}
        <div className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[#F7F5F0]">
                Live DSP Pitch Engine
              </h2>
              <p className="text-xs text-[#9CA3AF]">
                YIN pitch tracking + real-time overlap-add scale correction
              </p>
            </div>

            <button
              type="button"
              onClick={() => onUpdateEffects({ pitchEnabled: !effects.pitchEnabled })}
              className={`min-h-[44px] rounded-xl px-4 text-xs font-bold transition ${
                effects.pitchEnabled
                  ? 'bg-[#8B5CF6] text-white shadow-lg shadow-[#8B5CF6]/25'
                  : 'border border-white/15 bg-[#14141D] text-[#9CA3AF]'
              }`}
            >
              {effects.pitchEnabled ? 'Pitch Tune ON' : 'Pitch Tune OFF'}
            </button>
          </div>

          {/* Pitch Telemetry Readout */}
          <div className="mt-4 grid grid-cols-3 gap-2.5 rounded-xl border border-white/5 bg-[#070709] p-3">
            <div>
              <div className="text-[11px] text-[#9CA3AF]">Sung Note</div>
              <div className="font-mono-tabular mt-0.5 text-2xl font-bold text-[#F7F5F0]">
                {telemetry.active ? telemetry.detectedNote : '--'}
              </div>
              <div className="font-mono-tabular text-[11px] text-[#9CA3AF]">
                {telemetry.active ? `${telemetry.detectedFreq.toFixed(1)} Hz` : '0.0 Hz'}
              </div>
            </div>

            <div className="border-x border-white/10 px-2 text-center">
              <div className="text-[11px] text-[#9CA3AF]">Target Snap</div>
              <div className="font-mono-tabular mt-0.5 text-2xl font-bold text-[#F5C451]">
                {telemetry.active ? telemetry.targetNote : '--'}
              </div>
              <div className="font-mono-tabular text-[11px] text-[#C084FC]">
                {telemetry.active ? `${telemetry.pitchRatio.toFixed(3)}x` : '1.000x'}
              </div>
            </div>

            <div className="text-right">
              <div className="text-[11px] text-[#9CA3AF]">Deviation</div>
              <div className="font-mono-tabular mt-0.5 text-2xl font-bold text-[#C084FC]">
                {telemetry.active
                  ? `${telemetry.centsOff > 0 ? '+' : ''}${Math.round(telemetry.centsOff)}c`
                  : '0c'}
              </div>
              <div className="font-mono-tabular text-[11px] text-[#9CA3AF]">
                Conf {Math.round((telemetry.confidence || 0) * 100)}%
              </div>
            </div>
          </div>

          {/* Cents Deviation Meter */}
          <div className="mt-3">
            <div className="relative h-3 w-full overflow-hidden rounded-full border border-white/10 bg-[#070709]">
              <div className="absolute bottom-0 left-1/2 top-0 w-0.5 -translate-x-1/2 bg-[#D4AF37]/60" />
              <div
                className="absolute bottom-0.5 top-0.5 w-3 -translate-x-1/2 rounded-full bg-[#C084FC] transition-all duration-75"
                style={{ left: `${needlePercent}%`, opacity: telemetry.active ? 1 : 0.25 }}
              />
            </div>
            <div className="mt-1 flex justify-between font-mono-tabular text-[10px] text-[#9CA3AF]">
              <span>-50 cents</span>
              <span>In Tune</span>
              <span>+50 cents</span>
            </div>
          </div>

          {/* Musical Key & Scale Selection (with Major/Minor quick toggle + active scale notes) */}
          <div className="mt-4 space-y-2.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#D1D5DB]">
                  Musical Key
                </label>
                <select
                  value={musicalKey}
                  onChange={(e) => onKeyChange(e.target.value as MusicalKey)}
                  className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#14141D] px-3 text-sm font-semibold text-[#F5C451] focus:border-[#D4AF37] focus:outline-none"
                >
                  {MUSICAL_KEYS.map((k) => (
                    <option key={k} value={k}>
                      Key of {k}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#D1D5DB]">
                  Scale Mode
                </label>
                <select
                  value={scale}
                  onChange={(e) => onScaleChange(e.target.value as MusicalScale)}
                  className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#14141D] px-3 text-sm font-semibold text-[#E9D5FF] focus:border-[#8B5CF6] focus:outline-none"
                >
                  {MUSICAL_SCALES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/5 bg-[#070709] px-3 py-2">
              <div className="flex items-center gap-1.5">
                {(['Minor', 'Major'] as const).map((quickScale) => (
                  <button
                    key={quickScale}
                    type="button"
                    onClick={() => onScaleChange(quickScale)}
                    className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-bold transition ${
                      scale === quickScale
                        ? 'bg-[#D4AF37] text-[#070709]'
                        : 'bg-[#14141D] text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    {quickScale}
                  </button>
                ))}
              </div>
              <div className="font-mono-tabular text-[11px] text-[#C084FC]">
                Notes: {activeScaleNotes.join(' · ')}
              </div>
            </div>
          </div>

          {/* Real DSP Pitch Parameters */}
          <div className="mt-4 space-y-3">
            <div>
              <div className="flex justify-between text-xs text-[#D1D5DB]">
                <span>Correction Speed (100 = Instant Snap)</span>
                <span className="font-mono-tabular text-[#F5C451]">{effects.retuneSpeed}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={effects.retuneSpeed}
                onChange={(e) => onUpdateEffects({ retuneSpeed: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-[#D1D5DB]">
                <span>Correction Strength</span>
                <span className="font-mono-tabular text-[#C084FC]">
                  {effects.correctionStrength}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={effects.correctionStrength}
                onChange={(e) => onUpdateEffects({ correctionStrength: Number(e.target.value) })}
                className="studio-slider studio-slider-purple w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-[#D1D5DB]">
                <span>Humanization (Natural Vibrato Pass)</span>
                <span className="font-mono-tabular">{effects.humanize}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={effects.humanize}
                onChange={(e) => onUpdateEffects({ humanize: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-[#D1D5DB]">
                <span>Pitch / Throat Transpose</span>
                <span className="font-mono-tabular text-[#F5C451]">
                  {effects.pitchShiftSemitones > 0
                    ? `+${effects.pitchShiftSemitones}`
                    : effects.pitchShiftSemitones}{' '}
                  st
                </span>
              </div>
              <input
                type="range"
                min={-12}
                max={12}
                step={1}
                value={effects.pitchShiftSemitones}
                onChange={(e) =>
                  onUpdateEffects({ pitchShiftSemitones: Number(e.target.value) })
                }
                className="studio-slider studio-slider-purple w-full"
              />
            </div>
          </div>

          {/* Input/Output Monitor & Processed Vocal Recording */}
          <div className="mt-4 space-y-2.5 border-t border-white/10 pt-4">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onToggleMic}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold ${
                  isMicActive
                    ? 'border-[#8B5CF6] bg-[#8B5CF6]/20 text-white'
                    : 'border-white/10 bg-[#14141D] text-[#D1D5DB]'
                }`}
              >
                <Mic className="h-4 w-4" />
                <span>{isMicActive ? 'Mic Active' : 'Enable Mic'}</span>
              </button>

              <button
                type="button"
                disabled={!isMicActive}
                onClick={onToggleMonitor}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold disabled:opacity-40 ${
                  isMonitoring
                    ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#F5C451]'
                    : 'border-white/10 bg-[#14141D] text-[#D1D5DB]'
                }`}
              >
                <Headphones className="h-4 w-4" />
                <span>{isMonitoring ? 'Output Monitor On' : 'Output Monitor Off'}</span>
              </button>
            </div>

            {hasBluetoothWarning && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                <p>
                  Bluetooth headphones add 120–220ms latency. Keep Output Monitor off or use wired Lightning/USB-C headphones for live monitoring.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#14141D] p-2.5">
              <span className="text-xs text-[#D1D5DB]">Recording Bus:</span>
              <div className="flex rounded-lg bg-[#070709] p-1">
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => onToggleRecordProcessed(true)}
                  className={`min-h-[34px] rounded-md px-2.5 text-xs font-semibold disabled:opacity-50 ${
                    recordProcessed ? 'bg-[#8B5CF6] text-white' : 'text-[#9CA3AF]'
                  }`}
                >
                  Processed (Tune + FX)
                </button>
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => onToggleRecordProcessed(false)}
                  className={`min-h-[34px] rounded-md px-2.5 text-xs font-semibold disabled:opacity-50 ${
                    !recordProcessed ? 'bg-[#D4AF37] text-[#070709]' : 'text-[#9CA3AF]'
                  }`}
                >
                  Dry Vocal
                </button>
              </div>
            </div>

            {isRecording && (
              <div className="rounded-xl border border-red-500/25 bg-[#070709] px-3 py-2">
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="text-red-300">
                    {isRecordingPaused
                      ? 'Recording Paused'
                      : recordProcessed
                        ? 'Printing Pitch Correction + Full FX Chain'
                        : 'Capturing Dry Studio Mic'}
                  </span>
                  <span className="font-mono-tabular font-bold text-[#F5C451]">
                    {formatTimer(recordingSeconds)}
                  </span>
                </div>
                <div className="flex h-8 items-center gap-[2px]">
                  {(liveRecordingPeaks.length > 0 ? liveRecordingPeaks : [0.08]).map((p, idx) => (
                    <div
                      key={idx}
                      className="flex-1 rounded-full bg-gradient-to-t from-red-500 to-[#F5C451]"
                      style={{ height: `${Math.max(10, Math.round(p * 100))}%` }}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex gap-2">
                {isRecording && (
                  <button
                    type="button"
                    onClick={onPauseResumeRecord}
                    className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[#8B5CF6]/50 bg-[#8B5CF6]/20 px-3 text-xs font-semibold text-white transition"
                  >
                    {isRecordingPaused ? (
                      <>
                        <Play className="h-3.5 w-3.5 text-[#F5C451]" />
                        <span>Resume</span>
                      </>
                    ) : (
                      <>
                        <Pause className="h-3.5 w-3.5 text-[#C084FC]" />
                        <span>Pause</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onToggleRecord}
                  className={`flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl text-xs font-bold transition ${
                    isRecording
                      ? 'bg-red-600 text-white'
                      : 'bg-gradient-to-r from-[#D4AF37] to-[#F5C451] text-[#070709]'
                  }`}
                >
                  <span>
                    {isRecording
                      ? 'Stop Recording'
                      : recordProcessed
                        ? 'Record Processed Vocal'
                        : 'Record Dry Vocal'}
                  </span>
                </button>
              </div>

              <button
                type="button"
                disabled={!selectedTrack || selectedTrack.kind !== 'vocal' || isBakingTrack}
                onClick={onBakePitchToSelectedTrack}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 text-xs font-semibold text-[#E9D5FF] transition hover:bg-[#8B5CF6]/25 disabled:opacity-40"
              >
                <Wand2 className="h-4 w-4" />
                <span>{isBakingTrack ? 'Baking DSP...' : 'Bake Pitch to Track'}</span>
              </button>
            </div>

            {/* Playback & Export Processed Vocal Bar */}
            <div className="rounded-xl border border-white/10 bg-[#070709] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] text-[#9CA3AF]">Active Vocal Take</div>
                  <div className="truncate text-xs font-bold text-[#F7F5F0]">
                    {selectedTrack ? selectedTrack.name : 'No vocal take recorded yet'}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!selectedTrack}
                    onClick={onPlayPause}
                    className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#14141D] px-3 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    {isPlaying ? (
                      <Pause className="h-3.5 w-3.5 text-[#F5C451]" />
                    ) : (
                      <Play className="h-3.5 w-3.5 text-[#F5C451]" />
                    )}
                    <span>{isPlaying ? 'Pause' : 'Play'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onStopTransport}
                    aria-label="Stop playback"
                    className="flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-white/10 bg-[#14141D] text-[#D1D5DB]"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!selectedTrack || isExportingProcessed}
                  onClick={onExportProcessedWav}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#8B5CF6] px-3 text-xs font-bold text-white transition hover:bg-[#7C3AED] disabled:opacity-40"
                >
                  <Download className="h-4 w-4" />
                  <span>
                    {isExportingProcessed ? 'Rendering WAV...' : 'Export Processed WAV'}
                  </span>
                </button>

                {lastCompressedExport && (
                  <button
                    type="button"
                    onClick={onExportLastCompressed}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#14141D] px-3 text-xs font-semibold text-[#F7F5F0] hover:border-[#D4AF37]"
                  >
                    <Download className="h-4 w-4 text-[#D4AF37]" />
                    <span>
                      {lastCompressedExport.mimeType.includes('mp4') ? 'Save M4A' : 'Save WebM'}
                    </span>
                  </button>
                )}
              </div>

              {lastTakePreviewUrl && (
                <audio
                  controls
                  src={lastTakePreviewUrl}
                  className="h-9 w-full"
                  preload="metadata"
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Right Column: Full 8-Effect Vocal FX Rack + 13 Presets & Custom/Rename Manager */}
      <div className="space-y-4 lg:col-span-6">
        {/* Full 8-Effect DSP Rack */}
        <div className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#F7F5F0]">
                <Sliders className="h-4 w-4 text-[#8B5CF6]" />
                8-Stage Vocal Effects Rack
              </h2>
              <p className="text-[11px] text-[#9CA3AF]">
                Filters, EQ, Compression, Distortion, Chorus, Delay, Echo & Reverb
              </p>
            </div>
          </div>

          <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-xl border border-white/5 bg-[#070709] p-1 sm:grid-cols-4">
            {(
              [
                { id: 'filters-eq', label: 'Filters & EQ' },
                { id: 'comp-drive', label: 'Comp & Drive' },
                { id: 'chorus-echo', label: 'Chorus & Echo' },
                { id: 'delay-reverb', label: 'Delay & Reverb' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFxTab(tab.id)}
                className={`min-h-[36px] rounded-lg px-2 text-xs font-semibold transition ${
                  fxTab === tab.id
                    ? 'bg-[#D4AF37] text-[#070709]'
                    : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {fxTab === 'filters-eq' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="flex justify-between text-xs text-[#D1D5DB]">
                    <span>High-Pass Filter</span>
                    <span className="font-mono-tabular text-[#F5C451]">{effects.highPassHz} Hz</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={250}
                    step={5}
                    value={effects.highPassHz}
                    onChange={(e) => onUpdateEffects({ highPassHz: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs text-[#D1D5DB]">
                    <span>Low-Pass Filter</span>
                    <span className="font-mono-tabular text-[#C084FC]">
                      {(effects.lowPassHz / 1000).toFixed(1)} kHz
                    </span>
                  </div>
                  <input
                    type="range"
                    min={3000}
                    max={20000}
                    step={250}
                    value={effects.lowPassHz}
                    onChange={(e) => onUpdateEffects({ lowPassHz: Number(e.target.value) })}
                    className="studio-slider studio-slider-purple w-full"
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs text-[#D1D5DB]">
                  <span>EQ Low Warmth (140 Hz)</span>
                  <span className="font-mono-tabular">
                    {effects.lowGainDb > 0 ? `+${effects.lowGainDb}` : effects.lowGainDb} dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={effects.lowGainDb}
                  onChange={(e) => onUpdateEffects({ lowGainDb: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="flex justify-between text-xs text-[#D1D5DB]">
                    <span>EQ Mid Peak ({effects.midFreqHz} Hz)</span>
                    <span className="font-mono-tabular">
                      {effects.midGainDb > 0 ? `+${effects.midGainDb}` : effects.midGainDb} dB
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={effects.midGainDb}
                    onChange={(e) => onUpdateEffects({ midGainDb: Number(e.target.value) })}
                    className="studio-slider studio-slider-purple w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs text-[#D1D5DB]">
                    <span>Mid Sweep Frequency</span>
                    <span className="font-mono-tabular text-[#C084FC]">{effects.midFreqHz} Hz</span>
                  </div>
                  <input
                    type="range"
                    min={700}
                    max={5000}
                    step={100}
                    value={effects.midFreqHz}
                    onChange={(e) => onUpdateEffects({ midFreqHz: Number(e.target.value) })}
                    className="studio-slider studio-slider-purple w-full"
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs text-[#D1D5DB]">
                  <span>EQ Air & Presence (8 kHz)</span>
                  <span className="font-mono-tabular text-[#F5C451]">
                    {effects.highGainDb > 0 ? `+${effects.highGainDb}` : effects.highGainDb} dB
                  </span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={effects.highGainDb}
                  onChange={(e) => onUpdateEffects({ highGainDb: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>
            </div>
          )}

          {fxTab === 'comp-drive' && (
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs text-[#D1D5DB]">
                  <span>Preamp Input Gain</span>
                  <span className="font-mono-tabular text-[#F5C451]">
                    {(effects.inputGain * 100).toFixed(0)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={2.4}
                  step={0.05}
                  value={effects.inputGain}
                  onChange={(e) => onUpdateEffects({ inputGain: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="flex justify-between text-xs text-[#D1D5DB]">
                    <span>Compressor Threshold</span>
                    <span className="font-mono-tabular text-[#F5C451]">
                      {effects.compThresholdDb} dB
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-42}
                    max={0}
                    step={1}
                    value={effects.compThresholdDb}
                    onChange={(e) => onUpdateEffects({ compThresholdDb: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs text-[#D1D5DB]">
                    <span>Compression Ratio</span>
                    <span className="font-mono-tabular">{effects.compRatio.toFixed(1)}:1</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={12}
                    step={0.5}
                    value={effects.compRatio}
                    onChange={(e) => onUpdateEffects({ compRatio: Number(e.target.value) })}
                    className="studio-slider studio-slider-purple w-full"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="flex justify-between text-xs text-[#D1D5DB]">
                    <span>Comp Attack</span>
                    <span className="font-mono-tabular">{effects.compAttackMs} ms</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={50}
                    step={1}
                    value={effects.compAttackMs}
                    onChange={(e) => onUpdateEffects({ compAttackMs: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs text-[#D1D5DB]">
                    <span>Comp Release</span>
                    <span className="font-mono-tabular">{effects.compReleaseMs} ms</span>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={400}
                    step={10}
                    value={effects.compReleaseMs}
                    onChange={(e) => onUpdateEffects({ compReleaseMs: Number(e.target.value) })}
                    className="studio-slider studio-slider-purple w-full"
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs text-[#D1D5DB]">
                  <span>Distortion / Harmonic Saturation</span>
                  <span className="font-mono-tabular text-[#C084FC]">
                    {Math.round(effects.driveAmount * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.75}
                  step={0.02}
                  value={effects.driveAmount}
                  onChange={(e) => onUpdateEffects({ driveAmount: Number(e.target.value) })}
                  className="studio-slider studio-slider-purple w-full"
                />
              </div>
            </div>
          )}

          {fxTab === 'chorus-echo' && (
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs text-[#D1D5DB]">
                  <span>Stereo Chorus Mix</span>
                  <span className="font-mono-tabular text-[#C084FC]">
                    {Math.round(effects.chorusMix * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.7}
                  step={0.02}
                  value={effects.chorusMix}
                  onChange={(e) => onUpdateEffects({ chorusMix: Number(e.target.value) })}
                  className="studio-slider studio-slider-purple w-full"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="flex justify-between text-xs text-[#D1D5DB]">
                    <span>Chorus Rate</span>
                    <span className="font-mono-tabular">{effects.chorusRateHz.toFixed(2)} Hz</span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={4.5}
                    step={0.05}
                    value={effects.chorusRateHz}
                    onChange={(e) => onUpdateEffects({ chorusRateHz: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs text-[#D1D5DB]">
                    <span>Chorus Depth</span>
                    <span className="font-mono-tabular">{effects.chorusDepthMs.toFixed(1)} ms</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={12}
                    step={0.5}
                    value={effects.chorusDepthMs}
                    onChange={(e) => onUpdateEffects({ chorusDepthMs: Number(e.target.value) })}
                    className="studio-slider studio-slider-purple w-full"
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs text-[#D1D5DB]">
                  <span>Tape Echo Mix</span>
                  <span className="font-mono-tabular text-[#F5C451]">
                    {Math.round(effects.echoMix * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.65}
                  step={0.02}
                  value={effects.echoMix}
                  onChange={(e) => onUpdateEffects({ echoMix: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="flex justify-between text-xs text-[#D1D5DB]">
                    <span>Echo Time</span>
                    <span className="font-mono-tabular">{effects.echoTimeMs} ms</span>
                  </div>
                  <input
                    type="range"
                    min={120}
                    max={1100}
                    step={10}
                    value={effects.echoTimeMs}
                    onChange={(e) => onUpdateEffects({ echoTimeMs: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs text-[#D1D5DB]">
                    <span>Echo Feedback</span>
                    <span className="font-mono-tabular">
                      {Math.round(effects.echoFeedback * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.78}
                    step={0.02}
                    value={effects.echoFeedback}
                    onChange={(e) => onUpdateEffects({ echoFeedback: Number(e.target.value) })}
                    className="studio-slider studio-slider-purple w-full"
                  />
                </div>
              </div>
            </div>
          )}

          {fxTab === 'delay-reverb' && (
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs text-[#D1D5DB]">
                  <span>Stereo Delay Mix</span>
                  <span className="font-mono-tabular text-[#F5C451]">
                    {Math.round(effects.delayMix * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.65}
                  step={0.02}
                  value={effects.delayMix}
                  onChange={(e) => onUpdateEffects({ delayMix: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="flex justify-between text-xs text-[#D1D5DB]">
                    <span>Delay Time</span>
                    <span className="font-mono-tabular">{effects.delayTimeMs} ms</span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={650}
                    step={10}
                    value={effects.delayTimeMs}
                    onChange={(e) => onUpdateEffects({ delayTimeMs: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs text-[#D1D5DB]">
                    <span>Delay Feedback</span>
                    <span className="font-mono-tabular">
                      {Math.round(effects.delayFeedback * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.75}
                    step={0.02}
                    value={effects.delayFeedback}
                    onChange={(e) => onUpdateEffects({ delayFeedback: Number(e.target.value) })}
                    className="studio-slider studio-slider-purple w-full"
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs text-[#D1D5DB]">
                  <span>Reverb Mix</span>
                  <span className="font-mono-tabular text-[#C084FC]">
                    {Math.round(effects.reverbMix * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.7}
                  step={0.02}
                  value={effects.reverbMix}
                  onChange={(e) => onUpdateEffects({ reverbMix: Number(e.target.value) })}
                  className="studio-slider studio-slider-purple w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs text-[#D1D5DB]">
                  <span>Reverb Tail Decay</span>
                  <span className="font-mono-tabular">{effects.reverbDecay.toFixed(1)} s</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={4.5}
                  step={0.1}
                  value={effects.reverbDecay}
                  onChange={(e) => onUpdateEffects({ reverbDecay: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </div>
            </div>
          )}
        </div>

        {/* 13 Signature Presets + Custom Save, Rename & Favorite */}
        <div className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#F7F5F0]">
                <Sparkles className="h-4 w-4 text-[#D4AF37]" />
                Vocal Preset Collection ({allPresets.length})
              </h2>
              <p className="text-xs text-[#9CA3AF]">
                Apply, customize, favorite, rename, or save your own DSP preset
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowSavePreset((v) => !v)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5C451] px-3 text-xs font-extrabold text-[#070709]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Save Preset</span>
            </button>
          </div>

          {showSavePreset && (
            <form
              onSubmit={(e) => void handleSaveCustomSubmit(e)}
              className="space-y-2.5 rounded-xl border border-[#D4AF37]/35 bg-[#070709] p-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#F5C451]">
                  Save Current Pitch + 8-FX Chain
                </span>
                <button
                  type="button"
                  onClick={() => setShowSavePreset(false)}
                  className="text-[#9CA3AF] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  placeholder="Preset name (e.g. Late Night Hook)"
                  className="min-h-[40px] rounded-xl border border-white/10 bg-[#14141D] px-3 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                />
                <input
                  type="text"
                  value={newPresetCategory}
                  onChange={(e) => setNewPresetCategory(e.target.value)}
                  placeholder="Style tag"
                  className="min-h-[40px] rounded-xl border border-white/10 bg-[#14141D] px-3 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="min-h-[38px] rounded-xl bg-[#D4AF37] px-4 text-xs font-extrabold text-[#070709]"
              >
                Save to Preset Collection
              </button>
            </form>
          )}

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: `All (${allPresets.length})` },
                { id: 'favorites', label: `Favorites (${favoritePresetIds.length})` },
                {
                  id: 'custom',
                  label: `Custom (${allPresets.filter((p) => p.isCustom).length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPresetFilter(tab.id)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition ${
                  presetFilter === tab.id
                    ? 'bg-[#8B5CF6] text-white'
                    : 'border border-white/10 bg-[#14141D] text-[#9CA3AF] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {visiblePresets.map((preset) => {
              const isActive = activePresetId === preset.id;
              const isFav = favoritePresetIds.includes(preset.id);
              const isEditing = editingPresetId === preset.id;

              return (
                <div
                  key={preset.id}
                  className={`flex flex-col justify-between rounded-xl border p-3 transition ${
                    isActive
                      ? 'border-[#D4AF37] bg-gradient-to-br from-[#D4AF37]/15 to-[#8B5CF6]/15'
                      : 'border-white/10 bg-[#14141D]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-1.5">
                      {isEditing ? (
                        <div className="flex flex-1 items-center gap-1">
                          <input
                            type="text"
                            autoFocus
                            value={draftPresetName}
                            onChange={(e) => setDraftPresetName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleCommitRename(preset.id);
                              if (e.key === 'Escape') setEditingPresetId(null);
                            }}
                            className="min-h-[32px] w-full rounded-lg border border-[#D4AF37] bg-[#070709] px-2 text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleCommitRename(preset.id)}
                            aria-label="Save preset name"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#D4AF37] text-[#070709]"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onApplyPreset(preset)}
                          className="flex-1 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="font-display text-sm font-bold text-[#F7F5F0]">
                              {preset.name}
                            </span>
                            {isActive && <Check className="h-3.5 w-3.5 text-[#F5C451]" />}
                          </div>
                        </button>
                      )}

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleFavoritePreset(preset.id)}
                          aria-label={`Favorite ${preset.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/5"
                        >
                          <Heart
                            className={`h-3.5 w-3.5 ${
                              isFav ? 'fill-[#F5C451] text-[#F5C451]' : 'text-[#9CA3AF]'
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPresetId(preset.id);
                            setDraftPresetName(preset.name);
                          }}
                          aria-label={`Rename ${preset.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9CA3AF] hover:bg-white/5 hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {preset.isCustom && (
                          <button
                            type="button"
                            onClick={() => void onDeleteCustomPreset(preset.id)}
                            aria-label={`Delete ${preset.name}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9CA3AF] hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onApplyPreset(preset)}
                      className="mt-1 w-full text-left"
                    >
                      <p className="text-xs leading-snug text-[#9CA3AF]">{preset.description}</p>
                      <div className="mt-2 font-mono-tabular text-[10px] text-[#C084FC]">
                        {preset.category} · Tune{' '}
                        {preset.effects.pitchEnabled ? `${preset.effects.retuneSpeed}%` : 'Off'} ·
                        Rev {Math.round(preset.effects.reverbMix * 100)}% · Echo{' '}
                        {Math.round(preset.effects.echoMix * 100)}%
                      </div>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
