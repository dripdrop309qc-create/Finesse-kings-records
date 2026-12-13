import React, { useRef, useState } from 'react';
import {
  Download,
  FolderOpen,
  Headphones,
  Mic,
  MicOff,
  Pause,
  Play,
  Sliders,
  Square,
  Volume2,
  AlertTriangle,
} from 'lucide-react';
import type { StudioAudioEngine } from '../audio/StudioAudioEngine';
import { LiveVisualizer } from './LiveVisualizer';
import type {
  AudioDeviceInfo,
  AudioEngineCapabilities,
  StudioTrack,
  VocalEffectsChain,
} from '../types/studio';

interface StudioConsoleTabProps {
  engine: StudioAudioEngine;
  isMicActive: boolean;
  isMonitoring: boolean;
  studioRawMode: boolean;
  isRecording: boolean;
  isRecordingPaused: boolean;
  recordProcessed: boolean;
  isPlaying: boolean;
  recordingSeconds: number;
  liveRecordingPeaks: number[];
  playbackPosSec: number;
  selectedTrack: StudioTrack | null;
  effects: VocalEffectsChain;
  masterVolume: number;
  devices: AudioDeviceInfo[];
  selectedDeviceId: string;
  hasBluetoothWarning: boolean;
  capabilities: AudioEngineCapabilities;
  audioFallbackNotice: string | null;
  lastCompressedExport: { blob: Blob; mimeType: string } | null;
  lastTakePreviewUrl: string | null;
  onToggleMic: () => void;
  onToggleMonitor: () => void;
  onToggleStudioRawMode: () => void;
  onSelectDevice: (deviceId: string) => void;
  onToggleRecordProcessed: (processed: boolean) => void;
  onToggleRecord: () => void;
  onPauseResumeRecord: () => void;
  onPlayPause: () => void;
  onStop: () => void;
  onImportAudioFile: (file: File) => void;
  onUpdateEffects: (patch: Partial<VocalEffectsChain>) => void;
  onMasterVolumeChange: (val: number) => void;
  onExportSelectedTrackWav: () => void;
  onExportLastCompressed: () => void;
}

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe % 1) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export const StudioConsoleTab: React.FC<StudioConsoleTabProps> = ({
  engine,
  isMicActive,
  isMonitoring,
  studioRawMode,
  isRecording,
  isRecordingPaused,
  recordProcessed,
  isPlaying,
  recordingSeconds,
  liveRecordingPeaks,
  playbackPosSec,
  selectedTrack,
  effects,
  masterVolume,
  devices,
  selectedDeviceId,
  hasBluetoothWarning,
  capabilities,
  audioFallbackNotice,
  lastCompressedExport,
  lastTakePreviewUrl,
  onToggleMic,
  onToggleMonitor,
  onToggleStudioRawMode,
  onSelectDevice,
  onToggleRecordProcessed,
  onToggleRecord,
  onPauseResumeRecord,
  onPlayPause,
  onStop,
  onImportAudioFile,
  onUpdateEffects,
  onMasterVolumeChange,
  onExportSelectedTrackWav,
  onExportLastCompressed,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rackSection, setRackSection] = useState<'eq' | 'comp' | 'space'>('eq');

  const inputDevices = devices.filter((d) => d.kind === 'audioinput');
  const activeFallbackNotices = [
    ...(audioFallbackNotice ? [audioFallbackNotice] : []),
    ...capabilities.fallbackNotes,
  ];

  return (
    <div className="space-y-4 lg:grid lg:grid-cols-12 lg:gap-6 lg:space-y-0">
      {/* Left / Primary Console Column */}
      <div className="space-y-4 lg:col-span-7">
        {/* Live Visualizer & Meters */}
        <LiveVisualizer
          engine={engine}
          isMicActive={isMicActive}
          isRecording={isRecording && !isRecordingPaused}
          isPlaying={isPlaying}
        />

        {/* Transport & Timecode Console */}
        <div className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs text-[#9CA3AF]">
                {isRecording
                  ? isRecordingPaused
                    ? 'Recording Paused'
                    : 'Recording Take'
                  : 'Session Timecode'}
              </div>
              <div className="font-mono-tabular text-2xl font-bold tracking-tight text-[#F7F5F0]">
                {formatTimecode(isRecording ? recordingSeconds : playbackPosSec)}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onPlayPause}
                className="flex h-12 min-w-[48px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#181824] px-4 text-sm font-semibold text-white transition hover:border-[#D4AF37]/50 active:scale-[0.97]"
              >
                {isPlaying ? <Pause className="h-5 w-5 text-[#F5C451]" /> : <Play className="h-5 w-5 text-[#F5C451]" />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>

              <button
                type="button"
                onClick={onStop}
                aria-label="Stop transport"
                className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-[#181824] text-[#D1D5DB] transition hover:border-white/25 hover:text-white active:scale-[0.97]"
              >
                <Square className="h-4 w-4 fill-current" />
              </button>

              {isRecording && (
                <button
                  type="button"
                  onClick={onPauseResumeRecord}
                  className="flex h-12 min-w-[104px] items-center justify-center gap-1.5 rounded-xl border border-[#8B5CF6]/50 bg-[#8B5CF6]/20 px-3 text-sm font-semibold text-white transition hover:bg-[#8B5CF6]/30 active:scale-[0.97]"
                >
                  {isRecordingPaused ? (
                    <>
                      <Play className="h-4 w-4 text-[#F5C451]" />
                      <span>Resume</span>
                    </>
                  ) : (
                    <>
                      <Pause className="h-4 w-4 text-[#C084FC]" />
                      <span>Pause Rec</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={onToggleRecord}
                className={`flex h-12 min-w-[116px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition active:scale-[0.97] ${
                  isRecording
                    ? 'bg-red-600 text-white shadow-lg shadow-red-600/30'
                    : 'bg-gradient-to-r from-[#D4AF37] to-[#F5C451] text-[#070709]'
                }`}
              >
                <span
                  className={`h-3 w-3 rounded-full ${
                    isRecording ? 'bg-white' : 'bg-red-600'
                  }`}
                />
                <span>{isRecording ? 'Stop Rec' : 'Record'}</span>
              </button>
            </div>
          </div>

          {/* Live Growing Recording Waveform */}
          {isRecording && (
            <div className="mt-3 rounded-xl border border-red-500/25 bg-[#070709] px-3 py-2">
              <div className="mb-1 flex items-center justify-between text-[11px] text-[#9CA3AF]">
                <span>
                  {isRecordingPaused
                    ? 'Recording Paused — Waveform Held'
                    : recordProcessed
                      ? 'Capturing Live Processed Vocal (MediaStreamDestination + PCM)'
                      : 'Capturing Studio Mic Audio'}
                </span>
                <span className="font-mono-tabular text-[#F5C451]">
                  {capabilities.supportedMimeType || 'PCM WAV'}
                </span>
              </div>
              <div className="flex h-10 items-center gap-[2px]">
                {(liveRecordingPeaks.length > 0 ? liveRecordingPeaks : [0.08]).map((p, idx) => (
                  <div
                    key={idx}
                    className={`flex-1 rounded-full ${
                      isRecordingPaused ? 'bg-[#9CA3AF]/50' : 'bg-gradient-to-t from-red-500 to-[#F5C451]'
                    }`}
                    style={{ height: `${Math.max(10, Math.round(p * 100))}%` }}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Microphone Permission & Monitoring Bar */}
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <button
              type="button"
              onClick={onToggleMic}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold transition ${
                isMicActive
                  ? 'border-[#8B5CF6] bg-[#8B5CF6]/20 text-[#E9D5FF]'
                  : 'border-white/10 bg-[#14141D] text-[#D1D5DB] hover:border-white/25'
              }`}
            >
              {isMicActive ? <Mic className="h-4 w-4 text-[#C084FC]" /> : <MicOff className="h-4 w-4" />}
              <span>{isMicActive ? 'Mic Active' : 'Enable Mic'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleMonitor}
              disabled={!isMicActive}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold transition disabled:opacity-40 ${
                isMonitoring
                  ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#F5C451]'
                  : 'border-white/10 bg-[#14141D] text-[#D1D5DB]'
              }`}
            >
              <Headphones className="h-4 w-4" />
              <span>{isMonitoring ? 'Monitor On' : 'Monitor Off'}</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="col-span-2 sm:col-span-1 flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#14141D] px-3 text-xs font-semibold text-[#F7F5F0] transition hover:border-[#D4AF37]/50"
            >
              <FolderOpen className="h-4 w-4 text-[#D4AF37]" />
              <span>Import iPhone Audio</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.aac,.flac"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onImportAudioFile(file);
                  e.target.value = '';
                }
              }}
            />
          </div>

          {/* iPhone Audio Mode, Capture Mode & Device Routing */}
          <div className="mt-3 flex flex-col gap-2 border-t border-white/10 pt-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={onToggleStudioRawMode}
                className="flex min-h-[40px] items-center justify-between gap-3 rounded-lg bg-[#14141D] px-3 py-2 text-left text-xs text-[#D1D5DB] hover:bg-[#1B1B27]"
              >
                <span>
                  iPhone Mic Mode:{' '}
                  <strong className="text-[#F5C451]">
                    {studioRawMode ? 'Studio Raw (Wired Headphones)' : 'Speaker-Safe (Echo Cancel)'}
                  </strong>
                </span>
              </button>

              {inputDevices.length > 0 && (
                <select
                  aria-label="Select microphone input"
                  value={selectedDeviceId}
                  onChange={(e) => onSelectDevice(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-white/10 bg-[#14141D] px-3 text-xs text-[#F7F5F0] focus:border-[#D4AF37] focus:outline-none"
                >
                  <option value="">Default iPhone Mic</option>
                  {inputDevices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#14141D] px-3 py-2">
              <span className="text-xs text-[#D1D5DB]">
                Capture Bus ({capabilities.mediaStreamDestSupported ? 'MediaStreamDestination' : 'PCM Fallback'}):
              </span>
              <div className="flex rounded-lg bg-[#070709] p-1">
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => onToggleRecordProcessed(false)}
                  className={`min-h-[32px] rounded-md px-2.5 text-xs font-semibold disabled:opacity-50 ${
                    !recordProcessed ? 'bg-[#D4AF37] text-[#070709]' : 'text-[#9CA3AF]'
                  }`}
                >
                  Dry Vocal
                </button>
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => onToggleRecordProcessed(true)}
                  className={`min-h-[32px] rounded-md px-2.5 text-xs font-semibold disabled:opacity-50 ${
                    recordProcessed ? 'bg-[#8B5CF6] text-white' : 'text-[#9CA3AF]'
                  }`}
                >
                  Processed FX
                </button>
              </div>
            </div>
          </div>

          {hasBluetoothWarning && (
            <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <p>
                Bluetooth audio detected. Bluetooth adds 120–220ms latency. Turn{' '}
                <strong>Monitor Off</strong> while recording over a beat or plug in wired Lightning/USB-C headphones for zero-latency monitoring.
              </p>
            </div>
          )}

          {activeFallbackNotices.length > 0 && (
            <div className="mt-3 space-y-1 rounded-xl border border-white/10 bg-[#14141D] p-3 text-xs text-[#D1D5DB]">
              {activeFallbackNotices.map((note, idx) => (
                <p key={idx} className="leading-snug">
                  <strong className="text-[#F5C451]">Engine Note:</strong> {note}
                </p>
              ))}
            </div>
          )}
        </div>

        {/* Active Take Preview & Export */}
        <div className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs text-[#9CA3AF]">Selected Track & Export</div>
              <div className="truncate font-display text-base font-bold text-[#F7F5F0]">
                {selectedTrack ? selectedTrack.name : 'No audio recorded or imported yet'}
              </div>
              {selectedTrack && (
                <div className="font-mono-tabular mt-0.5 text-xs text-[#9CA3AF]">
                  {selectedTrack.durationSec.toFixed(2)}s · {(selectedTrack.sampleRate / 1000).toFixed(1)} kHz · {selectedTrack.kind === 'vocal' ? 'Vocal Chain Active' : 'Instrumental'}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!selectedTrack}
                onClick={onExportSelectedTrackWav}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#8B5CF6] px-4 text-xs font-semibold text-white transition hover:bg-[#7C3AED] disabled:opacity-40"
              >
                <Download className="h-4 w-4" />
                <span>Export WAV</span>
              </button>

              {lastCompressedExport && (
                <button
                  type="button"
                  onClick={onExportLastCompressed}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#14141D] px-3 text-xs font-semibold text-[#F7F5F0] hover:border-[#D4AF37]"
                >
                  <Download className="h-4 w-4 text-[#D4AF37]" />
                  <span>
                    {lastCompressedExport.mimeType.includes('mp4') ? 'Save M4A' : 'Save WebM'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {selectedTrack && (
            <div className="mt-3 flex h-12 items-center gap-[2px] rounded-xl bg-[#070709] px-2.5 py-2 border border-white/5">
              {selectedTrack.waveformPeaks.slice(0, 72).map((p, idx) => (
                <div
                  key={idx}
                  className="flex-1 rounded-full bg-gradient-to-t from-[#8B5CF6] to-[#F5C451]"
                  style={{ height: `${Math.max(12, Math.round(p * 100))}%` }}
                />
              ))}
            </div>
          )}

          {lastTakePreviewUrl && (
            <div className="mt-3 rounded-xl border border-white/10 bg-[#070709] p-2.5">
              <div className="mb-1 text-[11px] text-[#9CA3AF]">
                Latest Take Native Audio Preview
              </div>
              <audio controls src={lastTakePreviewUrl} className="h-9 w-full" preload="metadata" />
            </div>
          )}
        </div>
      </div>

      {/* Right / Effects & Master Volume Column */}
      <div className="space-y-4 lg:col-span-5">
        {/* Input Gain & Master Output */}
        <div className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-[#F7F5F0] flex items-center gap-2">
              <Volume2 className="h-4 w-4 text-[#D4AF37]" />
              Gain & Master Console
            </h2>
          </div>

          <div>
            <div className="flex justify-between text-xs text-[#D1D5DB]">
              <span>Mic Preamp Gain</span>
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

          <div>
            <div className="flex justify-between text-xs text-[#D1D5DB]">
              <span>Master Output Volume</span>
              <span className="font-mono-tabular text-[#C084FC]">
                {(masterVolume * 100).toFixed(0)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1.4}
              step={0.02}
              value={masterVolume}
              onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
              className="studio-slider studio-slider-purple w-full"
            />
          </div>
        </div>

        {/* Real-Time DSP Effects Rack */}
        <div className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-[#F7F5F0] flex items-center gap-2">
              <Sliders className="h-4 w-4 text-[#8B5CF6]" />
              Vocal FX Rack
            </h2>

            <div className="flex rounded-lg bg-[#070709] p-1 border border-white/5">
              {(
                [
                  { id: 'eq', label: 'EQ' },
                  { id: 'comp', label: 'Comp' },
                  { id: 'space', label: 'FX' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRackSection(tab.id)}
                  className={`min-h-[34px] rounded-md px-3 text-xs font-semibold transition ${
                    rackSection === tab.id
                      ? 'bg-[#D4AF37] text-[#070709]'
                      : 'text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {rackSection === 'eq' && (
            <div className="space-y-3">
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

              <div>
                <div className="flex justify-between text-xs text-[#D1D5DB]">
                  <span>Low Body (140 Hz)</span>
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

              <div>
                <div className="flex justify-between text-xs text-[#D1D5DB]">
                  <span>Presence Mid ({effects.midFreqHz} Hz)</span>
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
                  <span>Air Shelf (8 kHz)</span>
                  <span className="font-mono-tabular">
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

          {rackSection === 'comp' && (
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs text-[#D1D5DB]">
                  <span>Threshold</span>
                  <span className="font-mono-tabular text-[#F5C451]">{effects.compThresholdDb} dB</span>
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
                  <span>Ratio</span>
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

              <div>
                <div className="flex justify-between text-xs text-[#D1D5DB]">
                  <span>Attack / Release</span>
                  <span className="font-mono-tabular">
                    {effects.compAttackMs}ms / {effects.compReleaseMs}ms
                  </span>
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
                  <span>Analog Warmth Drive</span>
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

          {rackSection === 'space' && (
            <div className="space-y-3">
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
                  <span>Reverb Decay</span>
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

              <div>
                <div className="flex justify-between text-xs text-[#D1D5DB]">
                  <span>Delay Mix ({effects.delayTimeMs} ms)</span>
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

              <div>
                <div className="flex justify-between text-xs text-[#D1D5DB]">
                  <span>Delay Time / Feedback</span>
                  <span className="font-mono-tabular">
                    {effects.delayTimeMs}ms · {Math.round(effects.delayFeedback * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={80}
                  max={550}
                  step={10}
                  value={effects.delayTimeMs}
                  onChange={(e) => onUpdateEffects({ delayTimeMs: Number(e.target.value) })}
                  className="studio-slider studio-slider-purple w-full"
                />
              </div>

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

              <div>
                <div className="flex justify-between text-xs text-[#D1D5DB]">
                  <span>Tape Echo Mix ({effects.echoTimeMs} ms)</span>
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
