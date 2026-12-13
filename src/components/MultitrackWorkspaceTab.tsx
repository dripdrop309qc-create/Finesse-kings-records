import React, { useMemo, useRef, useState } from 'react';
import {
  Copy,
  Disc,
  Download,
  FolderOpen,
  FolderPlus,
  Mic,
  Music,
  Pause,
  Play,
  Plus,
  Redo2,
  Repeat,
  RotateCcw,
  Save,
  Scissors,
  Sliders,
  Square,
  Trash2,
  Undo2,
  Volume2,
  X,
} from 'lucide-react';
import { DEFAULT_MASTER_EFFECTS, getTrackClipWindow, normalizeMasterEffects } from '../audio/presets';
import { triggerBlobDownload } from '../context/StudioContext';
import type {
  AudioEngineCapabilities,
  ExportAudioFormat,
  ExportProgressState,
  GridSnapMode,
  MasterEffectsChain,
  StudioProject,
  StudioProjectSummary,
  StudioTrack,
  TimeSignature,
  TrackColor,
  TrackKind,
} from '../types/studio';

interface MultitrackWorkspaceTabProps {
  project: StudioProject;
  savedProjects: StudioProjectSummary[];
  selectedTrackId: string | null;
  isPlaying: boolean;
  isRecording: boolean;
  playbackPosSec: number;
  isRenderingBounce: boolean;
  isGeneratingBeat: boolean;
  exportProgress: ExportProgressState;
  capabilities: AudioEngineCapabilities;
  canUndo: boolean;
  canRedo: boolean;
  hasUnsavedChanges: boolean;
  metronomeEnabled: boolean;
  metronomeVolume: number;
  countInEnabled: boolean;
  onSelectTrack: (trackId: string) => void;
  onUpdateProjectMeta: (
    patch: Partial<
      Pick<
        StudioProject,
        'name' | 'bpm' | 'timeSignature' | 'snapMode' | 'masterVolume'
      >
    >
  ) => void;
  onUpdateMasterEffects: (patch: Partial<MasterEffectsChain>) => void;
  onCreateEmptyTrack: (kind: TrackKind) => void;
  onArmTrack: (trackId: string) => void;
  onUpdateTrack: (trackId: string, patch: Partial<StudioTrack>) => void;
  onRecomputeTrackTrim: (trackId: string, trimStartSec: number, trimEndSec: number) => void;
  onSplitTrackClip: (trackId: string, splitTimelineSec?: number) => void;
  onDuplicateClipOnTimeline: (trackId: string, placeAfter?: boolean) => void;
  onDuplicateTrack: (trackId: string) => void;
  onDeleteTrack: (trackId: string) => void;
  onPushUndoCheckpoint: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onPlayPause: () => void;
  onStop: () => void;
  onSeekPlayback: (sec: number) => void;
  onToggleMetronome: () => void;
  onSetMetronomeVolume: (vol: number) => void;
  onToggleCountIn: () => void;
  onToggleLoop: () => void;
  onSetLoopBounds: (startSec: number, endSec: number) => void;
  onRecordVocalTrack: () => void;
  onImportAudioFile: (file: File) => void;
  onGenerateStudioBeat: (style: 'trap' | 'melodic' | 'drill') => void;
  onStartMixExport: (format: ExportAudioFormat) => void;
  onClearExportState: () => void;
  onSaveProject: () => void;
  onCreateNewProject: () => void;
  onLoadProject: (id: string) => void;
  onDeleteSavedProject: (id: string) => void;
}

const COLOR_STYLES: Record<
  TrackColor,
  { dot: string; clipBg: string; clipBorder: string; wave: string; label: string }
> = {
  gold: {
    dot: 'bg-[#D4AF37]',
    clipBg: 'bg-[#D4AF37]/15',
    clipBorder: 'border-[#D4AF37]/50',
    wave: 'bg-[#F5C451]',
    label: 'Gold',
  },
  purple: {
    dot: 'bg-[#8B5CF6]',
    clipBg: 'bg-[#8B5CF6]/20',
    clipBorder: 'border-[#8B5CF6]/50',
    wave: 'bg-[#C084FC]',
    label: 'Purple',
  },
  emerald: {
    dot: 'bg-emerald-400',
    clipBg: 'bg-emerald-500/15',
    clipBorder: 'border-emerald-400/45',
    wave: 'bg-emerald-300',
    label: 'Emerald',
  },
  cyan: {
    dot: 'bg-cyan-400',
    clipBg: 'bg-cyan-500/15',
    clipBorder: 'border-cyan-400/45',
    wave: 'bg-cyan-300',
    label: 'Cyan',
  },
  rose: {
    dot: 'bg-rose-400',
    clipBg: 'bg-rose-500/15',
    clipBorder: 'border-rose-400/45',
    wave: 'bg-rose-300',
    label: 'Rose',
  },
  silver: {
    dot: 'bg-slate-300',
    clipBg: 'bg-slate-300/15',
    clipBorder: 'border-slate-300/40',
    wave: 'bg-slate-200',
    label: 'Silver',
  },
};

const TRACK_COLOR_KEYS: TrackColor[] = ['gold', 'purple', 'emerald', 'cyan', 'rose', 'silver'];

function getBarAndBeatDuration(bpm: number, timeSignature: TimeSignature): {
  beatSec: number;
  beatsPerBar: number;
  barSec: number;
} {
  const safeBpm = Math.max(50, Math.min(220, bpm));
  const beatSec = timeSignature === '6/8' ? 30 / safeBpm : 60 / safeBpm;
  const beatsPerBar =
    timeSignature === '6/8' ? 6 : timeSignature === '3/4' ? 3 : timeSignature === '2/4' ? 2 : 4;
  return { beatSec, beatsPerBar, barSec: beatSec * beatsPerBar };
}

function formatBarBeat(sec: number, bpm: number, sig: TimeSignature): string {
  const { beatSec, beatsPerBar } = getBarAndBeatDuration(bpm, sig);
  const totalBeats = Math.max(0, sec) / beatSec;
  const bar = Math.floor(totalBeats / beatsPerBar) + 1;
  const beat = Math.floor(totalBeats % beatsPerBar) + 1;
  return `${bar}.${beat}`;
}

function snapTimelineSec(
  sec: number,
  snapMode: GridSnapMode,
  bpm: number,
  sig: TimeSignature
): number {
  const clamped = Math.max(0, sec);
  if (snapMode === 'off') return Math.round(clamped * 100) / 100;
  const { beatSec, barSec } = getBarAndBeatDuration(bpm, sig);
  const step =
    snapMode === 'bar' ? barSec : snapMode === 'half-beat' ? beatSec / 2 : beatSec;
  return Math.max(0, Math.round(clamped / step) * step);
}

export const MultitrackWorkspaceTab: React.FC<MultitrackWorkspaceTabProps> = ({
  project,
  savedProjects,
  selectedTrackId,
  isPlaying,
  isRecording,
  playbackPosSec,
  isRenderingBounce,
  isGeneratingBeat,
  exportProgress,
  capabilities,
  canUndo,
  canRedo,
  hasUnsavedChanges,
  metronomeEnabled,
  metronomeVolume,
  countInEnabled,
  onSelectTrack,
  onUpdateProjectMeta,
  onUpdateMasterEffects,
  onCreateEmptyTrack,
  onArmTrack,
  onUpdateTrack,
  onRecomputeTrackTrim,
  onSplitTrackClip,
  onDuplicateClipOnTimeline,
  onDuplicateTrack,
  onDeleteTrack,
  onPushUndoCheckpoint,
  onUndo,
  onRedo,
  onPlayPause,
  onStop,
  onSeekPlayback,
  onToggleMetronome,
  onSetMetronomeVolume,
  onToggleCountIn,
  onToggleLoop,
  onSetLoopBounds,
  onRecordVocalTrack,
  onImportAudioFile,
  onGenerateStudioBeat,
  onStartMixExport,
  onClearExportState,
  onSaveProject,
  onCreateNewProject,
  onLoadProject,
  onDeleteSavedProject,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const dragStateRef = useRef<{
    trackId: string;
    startClientX: number;
    initialOffsetMs: number;
    laneWidthPx: number;
    pushedUndo: boolean;
  } | null>(null);

  const [showProjectsDrawer, setShowProjectsDrawer] = useState(false);
  const [confirmDeleteProjId, setConfirmDeleteProjId] = useState<string | null>(null);
  const [showMasterConsole, setShowMasterConsole] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [selectedExportFormat, setSelectedExportFormat] = useState<ExportAudioFormat>('wav-16');

  const timeSig: TimeSignature = project.timeSignature ?? '4/4';
  const snapMode: GridSnapMode = project.snapMode ?? 'beat';
  const masterFx = useMemo(
    () => normalizeMasterEffects(project.masterEffects),
    [project.masterEffects]
  );

  const maxDurationSec = Math.max(
    12,
    project.loopEnabled ? (project.loopEndSec ?? 8) + 2 : 0,
    ...project.tracks.map((t) => {
      const win = getTrackClipWindow(t);
      return Math.max(0, t.offsetMs / 1000) + win.clipDurationSec;
    })
  );

  const { barSec } = getBarAndBeatDuration(project.bpm, timeSig);
  const barMarkers = useMemo(() => {
    const bars: { bar: number; sec: number; leftPct: number }[] = [];
    const totalBars = Math.ceil(maxDurationSec / barSec);
    for (let b = 0; b <= totalBars; b++) {
      const sec = b * barSec;
      if (sec > maxDurationSec) break;
      bars.push({
        bar: b + 1,
        sec,
        leftPct: (sec / maxDurationSec) * 100,
      });
    }
    return bars;
  }, [maxDurationSec, barSec]);

  const playheadPct = Math.min(100, Math.max(0, (playbackPosSec / maxDurationSec) * 100));
  const loopStartSec = project.loopStartSec ?? 0;
  const loopEndSec = project.loopEndSec ?? 8;
  const loopLeftPct = Math.min(100, Math.max(0, (loopStartSec / maxDurationSec) * 100));
  const loopWidthPct = Math.max(
    2,
    Math.min(100 - loopLeftPct, ((loopEndSec - loopStartSec) / maxDurationSec) * 100)
  );

  const armedTrack = project.tracks.find((t) => t.armed && t.kind === 'vocal');
  const compressedSupported =
    capabilities.mediaRecorderSupported && capabilities.mediaStreamDestSupported;

  const handleRulerTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const targetSec = snapTimelineSec(ratio * maxDurationSec, snapMode, project.bpm, timeSig);
    onSeekPlayback(targetSec);
  };

  return (
    <div className="space-y-4">
      {/* Top Multitrack Session Header */}
      <div className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <input
              type="text"
              value={project.name}
              onChange={(e) => onUpdateProjectMeta({ name: e.target.value })}
              aria-label="Project name"
              className="min-h-[42px] w-full sm:max-w-[240px] rounded-xl border border-white/10 bg-[#14141D] px-3 font-display text-sm font-bold text-[#F7F5F0] focus:border-[#D4AF37] focus:outline-none"
            />

            {/* BPM */}
            <div className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#14141D] px-2.5">
              <span className="text-[11px] font-semibold text-[#9CA3AF]">BPM</span>
              <input
                type="number"
                min={50}
                max={220}
                value={project.bpm}
                onChange={(e) =>
                  onUpdateProjectMeta({
                    bpm: Math.max(50, Math.min(220, Number(e.target.value) || 120)),
                  })
                }
                aria-label="Session BPM"
                className="font-mono-tabular w-12 bg-transparent text-right text-sm font-bold text-[#F5C451] focus:outline-none"
              />
            </div>

            {/* Time Signature */}
            <select
              value={timeSig}
              onChange={(e) => onUpdateProjectMeta({ timeSignature: e.target.value as TimeSignature })}
              aria-label="Time Signature"
              className="min-h-[42px] rounded-xl border border-white/10 bg-[#14141D] px-2.5 font-mono-tabular text-xs font-bold text-[#E5E7EB] focus:border-[#D4AF37] focus:outline-none"
            >
              <option value="4/4">4/4</option>
              <option value="3/4">3/4</option>
              <option value="6/8">6/8</option>
              <option value="2/4">2/4</option>
            </select>

            {/* Grid Snap */}
            <select
              value={snapMode}
              onChange={(e) => onUpdateProjectMeta({ snapMode: e.target.value as GridSnapMode })}
              aria-label="Grid Snap"
              className="min-h-[42px] rounded-xl border border-white/10 bg-[#14141D] px-2.5 text-xs font-semibold text-[#C084FC] focus:border-[#8B5CF6] focus:outline-none"
            >
              <option value="bar">Snap: Bar</option>
              <option value="beat">Snap: Beat</option>
              <option value="half-beat">Snap: 1/2 Beat</option>
              <option value="off">Snap: Free</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo"
              aria-label="Undo"
              className="flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-white/10 bg-[#14141D] text-[#F7F5F0] hover:border-[#D4AF37] disabled:opacity-35"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo"
              aria-label="Redo"
              className="flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-white/10 bg-[#14141D] text-[#F7F5F0] hover:border-[#D4AF37] disabled:opacity-35"
            >
              <Redo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onSaveProject}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3.5 text-xs font-bold text-[#070709] hover:bg-[#F5C451]"
            >
              <Save className="h-4 w-4" />
              <span>{hasUnsavedChanges ? 'Save*' : 'Saved'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteProjId(null);
                setShowProjectsDrawer((v) => !v);
              }}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#14141D] px-3 text-xs font-semibold text-[#F7F5F0]"
            >
              <FolderOpen className="h-4 w-4 text-[#C084FC]" />
              <span>Projects ({savedProjects.length})</span>
            </button>
            <button
              type="button"
              onClick={onCreateNewProject}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#14141D] px-3 text-xs font-semibold text-[#D1D5DB]"
            >
              <FolderPlus className="h-4 w-4" />
              <span>New</span>
            </button>
          </div>
        </div>

        {/* Saved Projects Drawer (IndexedDB) with Safe Custom Delete Confirmation */}
        {showProjectsDrawer && (
          <div className="rounded-xl border border-white/10 bg-[#070709] p-3">
            <div className="mb-2 flex items-center justify-between text-xs text-[#9CA3AF]">
              <span>Saved Sessions (IndexedDB Offline Storage)</span>
              <button
                type="button"
                onClick={() => setShowProjectsDrawer(false)}
                className="text-xs font-semibold text-[#F5C451]"
              >
                Close
              </button>
            </div>
            {savedProjects.length === 0 ? (
              <p className="py-3 text-xs text-[#9CA3AF]">
                No saved projects yet. Tap Save to store this session offline on your device.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {savedProjects.map((p) => {
                  const awaitingDelete = confirmDeleteProjId === p.id;
                  return (
                    <div
                      key={p.id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5 ${
                        p.id === project.id
                          ? 'border-[#D4AF37]/60 bg-[#14141D]'
                          : 'border-white/5 bg-[#0E0E14]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onLoadProject(p.id);
                          setShowProjectsDrawer(false);
                        }}
                        className="flex-1 text-left min-w-[160px]"
                      >
                        <div className="font-display text-sm font-semibold text-[#F7F5F0]">
                          {p.name}
                        </div>
                        <div className="font-mono-tabular text-[11px] text-[#9CA3AF]">
                          {p.trackCount} tracks · {p.bpm} BPM · {p.musicalKey} {p.scale} ·{' '}
                          {new Date(p.updatedAt).toLocaleDateString()}
                        </div>
                      </button>

                      {awaitingDelete ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteSavedProject(p.id);
                              setConfirmDeleteProjId(null);
                            }}
                            className="min-h-[36px] rounded-lg bg-red-600 px-3 text-xs font-bold text-white"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteProjId(null)}
                            className="min-h-[36px] rounded-lg border border-white/15 bg-[#181824] px-2.5 text-xs text-[#D1D5DB]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProjId(p.id)}
                          aria-label={`Delete ${p.name}`}
                          className="flex h-10 w-10 items-center justify-center rounded-lg text-[#9CA3AF] hover:bg-red-500/15 hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Transport, Metronome, Count-in, Loop & Export Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-white/10 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onPlayPause}
              className="flex h-11 items-center gap-1.5 rounded-xl bg-[#181824] border border-white/15 px-4 text-xs font-bold text-white hover:border-[#D4AF37]/60"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 text-[#F5C451]" />
              ) : (
                <Play className="h-4 w-4 text-[#F5C451]" />
              )}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop transport"
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#181824] border border-white/15 text-[#D1D5DB]"
            >
              <Square className="h-4 w-4 fill-current" />
            </button>
            <button
              type="button"
              onClick={onRecordVocalTrack}
              className={`flex h-11 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold ${
                isRecording
                  ? 'bg-red-600 text-white animate-pulse'
                  : 'bg-[#8B5CF6] text-white hover:bg-[#7C3AED]'
              }`}
            >
              <Mic className="h-4 w-4" />
              <span>
                {isRecording
                  ? 'Stop Take'
                  : armedTrack
                    ? `Rec -> ${armedTrack.name.slice(0, 14)}`
                    : 'Record Vocal'}
              </span>
            </button>

            {/* Time / Bar Display */}
            <div className="flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-[#070709] px-3 font-mono-tabular text-xs">
              <span className="font-bold text-[#F5C451]">
                Bar {formatBarBeat(playbackPosSec, project.bpm, timeSig)}
              </span>
              <span className="text-[#6B7280]">|</span>
              <span className="text-[#E5E7EB]">{playbackPosSec.toFixed(2)}s</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Metronome & Volume */}
            <div className="flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-[#14141D] px-2.5">
              <button
                type="button"
                onClick={onToggleMetronome}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                  metronomeEnabled
                    ? 'bg-[#D4AF37] text-[#070709]'
                    : 'bg-[#1D1D29] text-[#9CA3AF]'
                }`}
              >
                Click {metronomeEnabled ? 'ON' : 'OFF'}
              </button>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={metronomeVolume}
                onChange={(e) => onSetMetronomeVolume(Number(e.target.value))}
                aria-label="Metronome volume"
                className="studio-slider w-16"
              />
            </div>

            {/* Count-in Toggle */}
            <button
              type="button"
              onClick={onToggleCountIn}
              className={`inline-flex h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
                countInEnabled
                  ? 'border-[#8B5CF6] bg-[#8B5CF6]/20 text-[#E9D5FF]'
                  : 'border-white/10 bg-[#14141D] text-[#9CA3AF]'
              }`}
            >
              <span>Count-In: {countInEnabled ? 'ON' : 'OFF'}</span>
            </button>

            {/* Loop Toggle & Range */}
            <div className="flex h-11 items-center gap-1.5 rounded-xl border border-white/10 bg-[#14141D] px-2">
              <button
                type="button"
                onClick={onToggleLoop}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                  project.loopEnabled
                    ? 'bg-[#D4AF37] text-[#070709]'
                    : 'bg-[#1D1D29] text-[#9CA3AF]'
                }`}
              >
                <Repeat className="h-3.5 w-3.5" />
                <span>Loop</span>
              </button>
              <input
                type="number"
                min={0}
                max={Math.max(0, loopEndSec - 0.5)}
                step={0.5}
                value={loopStartSec}
                onChange={(e) => onSetLoopBounds(Number(e.target.value) || 0, loopEndSec)}
                aria-label="Loop start seconds"
                className="font-mono-tabular w-11 rounded bg-[#070709] px-1 py-1 text-center text-[11px] text-[#E5E7EB]"
              />
              <span className="text-[11px] text-[#6B7280]">-</span>
              <input
                type="number"
                min={loopStartSec + 0.5}
                step={0.5}
                value={loopEndSec}
                onChange={(e) => onSetLoopBounds(loopStartSec, Number(e.target.value) || 8)}
                aria-label="Loop end seconds"
                className="font-mono-tabular w-11 rounded bg-[#070709] px-1 py-1 text-center text-[11px] text-[#E5E7EB]"
              />
            </div>
          </div>
        </div>

        {/* Add Tracks / Import / Master Bus / Export Action Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onCreateEmptyTrack('vocal')}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 text-xs font-semibold text-[#E9D5FF]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Vocal Track</span>
            </button>
            <button
              type="button"
              onClick={() => onCreateEmptyTrack('beat')}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-[#14141D] px-3 text-xs font-semibold text-[#E5E7EB]"
            >
              <Plus className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>Add Audio Track</span>
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-[#14141D] px-3 text-xs font-semibold text-[#F7F5F0]"
            >
              <Plus className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>Import Beat / Audio</span>
            </button>
            <input
              ref={fileRef}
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
            <button
              type="button"
              disabled={isGeneratingBeat}
              onClick={() => onGenerateStudioBeat('trap')}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-3 text-xs font-semibold text-[#F5C451] disabled:opacity-50"
            >
              <Music className="h-3.5 w-3.5" />
              <span>{isGeneratingBeat ? 'Rendering...' : 'Drop 808 Beat'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMasterConsole((v) => !v)}
              className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
                showMasterConsole
                  ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F5C451]'
                  : 'border-white/15 bg-[#14141D] text-[#E5E7EB]'
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              <span>Master Bus & FX</span>
            </button>

            <button
              type="button"
              onClick={() => setShowExportModal(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5C451] px-4 text-xs font-extrabold text-[#070709]"
            >
              <Download className="h-4 w-4" />
              <span>Export Song</span>
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Master Bus Console */}
      {showMasterConsole && (
        <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#0E0E14] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Volume2 className="h-4 w-4 text-[#F5C451]" />
              <h3 className="font-display text-sm font-bold text-[#F7F5F0]">
                Master Bus Volume & Mastering Chain
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                onPushUndoCheckpoint();
                onUpdateProjectMeta({ masterVolume: 1.0 });
                onUpdateMasterEffects(DEFAULT_MASTER_EFFECTS);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#14141D] px-2.5 py-1.5 text-[11px] font-semibold text-[#D1D5DB]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset Master</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                <span>Master Output Gain</span>
                <span className="font-mono-tabular text-[#F5C451]">
                  {Math.round(project.masterVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.02}
                value={project.masterVolume}
                onPointerDown={onPushUndoCheckpoint}
                onChange={(e) => onUpdateProjectMeta({ masterVolume: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                <span>Sub Clean HPF</span>
                <span className="font-mono-tabular text-[#E5E7EB]">
                  {Math.round(masterFx.highPassHz)} Hz
                </span>
              </div>
              <input
                type="range"
                min={20}
                max={100}
                step={2}
                value={masterFx.highPassHz}
                onPointerDown={onPushUndoCheckpoint}
                onChange={(e) => onUpdateMasterEffects({ highPassHz: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                <span>Low Warmth (110Hz)</span>
                <span className="font-mono-tabular text-[#E5E7EB]">
                  {masterFx.lowWarmthDb > 0 ? `+${masterFx.lowWarmthDb.toFixed(1)}` : masterFx.lowWarmthDb.toFixed(1)} dB
                </span>
              </div>
              <input
                type="range"
                min={-6}
                max={6}
                step={0.5}
                value={masterFx.lowWarmthDb}
                onPointerDown={onPushUndoCheckpoint}
                onChange={(e) => onUpdateMasterEffects({ lowWarmthDb: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                <span>Air Presence (9kHz)</span>
                <span className="font-mono-tabular text-[#C084FC]">
                  {masterFx.airPresenceDb > 0 ? `+${masterFx.airPresenceDb.toFixed(1)}` : masterFx.airPresenceDb.toFixed(1)} dB
                </span>
              </div>
              <input
                type="range"
                min={-6}
                max={6}
                step={0.5}
                value={masterFx.airPresenceDb}
                onPointerDown={onPushUndoCheckpoint}
                onChange={(e) => onUpdateMasterEffects({ airPresenceDb: Number(e.target.value) })}
                className="studio-slider studio-slider-purple w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                <span>Glue Comp Threshold</span>
                <span className="font-mono-tabular text-[#E5E7EB]">
                  {masterFx.glueThresholdDb} dB
                </span>
              </div>
              <input
                type="range"
                min={-30}
                max={0}
                step={1}
                value={masterFx.glueThresholdDb}
                onPointerDown={onPushUndoCheckpoint}
                onChange={(e) => onUpdateMasterEffects({ glueThresholdDb: Number(e.target.value) })}
                className="studio-slider studio-slider-purple w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                <span>Glue Ratio</span>
                <span className="font-mono-tabular text-[#E5E7EB]">
                  {masterFx.glueRatio.toFixed(1)}:1
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={8}
                step={0.5}
                value={masterFx.glueRatio}
                onPointerDown={onPushUndoCheckpoint}
                onChange={(e) => onUpdateMasterEffects({ glueRatio: Number(e.target.value) })}
                className="studio-slider studio-slider-purple w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                <span>Analog Tape Drive</span>
                <span className="font-mono-tabular text-[#F5C451]">
                  {Math.round(masterFx.tapeDrive * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.45}
                step={0.02}
                value={masterFx.tapeDrive}
                onPointerDown={onPushUndoCheckpoint}
                onChange={(e) => onUpdateMasterEffects({ tapeDrive: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                <span>Limiter Ceiling</span>
                <span className="font-mono-tabular text-[#F5C451]">
                  {masterFx.limiterCeilingDb.toFixed(1)} dB
                </span>
              </div>
              <input
                type="range"
                min={-6}
                max={-0.3}
                step={0.1}
                value={masterFx.limiterCeilingDb}
                onPointerDown={onPushUndoCheckpoint}
                onChange={(e) => onUpdateMasterEffects({ limiterCeilingDb: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>
          </div>
        </div>
      )}

      {/* Interactive Timeline Ruler (Bar Markers + Loop Bracket + Tap-to-Seek) */}
      <div className="rounded-2xl border border-white/10 bg-[#0E0E14] px-4 py-3">
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#9CA3AF]">
          <span>Timeline Ruler (Tap bar grid to move playhead · Drag clips horizontally)</span>
          <span className="font-mono-tabular text-[#F5C451]">
            {playbackPosSec.toFixed(2)}s / {maxDurationSec.toFixed(1)}s
          </span>
        </div>
        <div
          onClick={handleRulerTap}
          role="slider"
          aria-label="Timeline playhead ruler"
          aria-valuemin={0}
          aria-valuemax={maxDurationSec}
          aria-valuenow={playbackPosSec}
          tabIndex={0}
          className="relative h-9 w-full cursor-pointer overflow-hidden rounded-xl border border-white/10 bg-[#070709]"
        >
          {/* Loop Highlight */}
          {project.loopEnabled && (
            <div
              className="absolute top-0 bottom-0 border-x-2 border-[#D4AF37] bg-[#D4AF37]/15"
              style={{ left: `${loopLeftPct}%`, width: `${loopWidthPct}%` }}
            />
          )}

          {/* Bar Ticks */}
          {barMarkers.map((m) => (
            <div
              key={m.bar}
              className="absolute top-0 bottom-0 border-l border-white/10 pl-1 pt-1 font-mono-tabular text-[10px] text-[#9CA3AF] select-none"
              style={{ left: `${m.leftPct}%` }}
            >
              {m.bar}
            </div>
          ))}

          {/* Playhead */}
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.85)]"
            style={{ left: `${playheadPct}%` }}
          />
        </div>
      </div>

      {/* Multitrack Strips & Clips */}
      {project.tracks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#0E0E14] p-8 text-center">
          <p className="font-display text-base font-bold text-[#F7F5F0]">
            No Tracks in Session Yet
          </p>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            Tap Add Vocal Track to arm a track, Import Beat / Audio from Files, or Drop 808 Beat.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {project.tracks.map((track) => {
            const isSelected = track.id === selectedTrackId;
            const colorCfg = COLOR_STYLES[track.color] ?? COLOR_STYLES.purple;
            const hasAudio = track.channelData.length > 0 && track.durationSec > 0;
            const win = getTrackClipWindow(track);
            const leftPct = Math.max(
              0,
              Math.min(88, ((track.offsetMs / 1000) / maxDurationSec) * 100)
            );
            const widthPct = hasAudio
              ? Math.max(8, Math.min(100 - leftPct, (win.clipDurationSec / maxDurationSec) * 100))
              : 0;

            return (
              <div
                key={track.id}
                onClick={() => onSelectTrack(track.id)}
                className={`rounded-2xl border p-3.5 transition ${
                  isSelected
                    ? 'border-[#D4AF37]/80 bg-[#13131C]'
                    : 'border-white/10 bg-[#0E0E14]'
                }`}
              >
                {/* Track Header */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`h-3 w-3 shrink-0 rounded-full ${colorCfg.dot}`} />
                    <input
                      type="text"
                      value={track.name}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => onUpdateTrack(track.id, { name: e.target.value })}
                      className="min-w-0 bg-transparent font-display text-sm font-bold text-[#F7F5F0] focus:outline-none"
                    />
                    <span className="font-mono-tabular text-[11px] text-[#9CA3AF] shrink-0">
                      {hasAudio
                        ? `${win.clipDurationSec.toFixed(1)}s`
                        : track.armed
                          ? 'Armed (Empty)'
                          : 'Empty'}
                    </span>
                  </div>

                  {/* Track Controls: Arm / M / S / Duplicate / Delete */}
                  <div
                    className="flex flex-wrap items-center gap-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {track.kind === 'vocal' && (
                      <button
                        type="button"
                        onClick={() => onArmTrack(track.id)}
                        title="Arm track for vocal recording"
                        className={`flex h-10 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition ${
                          track.armed
                            ? 'bg-red-600 text-white'
                            : 'border border-white/10 bg-[#181824] text-[#9CA3AF]'
                        }`}
                      >
                        <Disc className="h-3.5 w-3.5" />
                        <span>Arm</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onPushUndoCheckpoint();
                        onUpdateTrack(track.id, { muted: !track.muted });
                      }}
                      className={`flex h-10 min-w-[40px] items-center justify-center rounded-lg text-xs font-bold transition ${
                        track.muted
                          ? 'bg-red-600 text-white'
                          : 'border border-white/10 bg-[#181824] text-[#9CA3AF]'
                      }`}
                    >
                      M
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onPushUndoCheckpoint();
                        onUpdateTrack(track.id, { solo: !track.solo });
                      }}
                      className={`flex h-10 min-w-[40px] items-center justify-center rounded-lg text-xs font-bold transition ${
                        track.solo
                          ? 'bg-[#D4AF37] text-[#070709]'
                          : 'border border-white/10 bg-[#181824] text-[#9CA3AF]'
                      }`}
                    >
                      S
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateTrack(track.id)}
                      aria-label={`Duplicate ${track.name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#181824] text-[#D1D5DB] hover:border-white/25"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTrack(track.id)}
                      aria-label={`Delete ${track.name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#181824] text-[#9CA3AF] hover:border-red-500/40 hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Draggable Timeline Waveform Lane */}
                <div className="relative mt-2.5 h-16 w-full overflow-hidden rounded-xl border border-white/5 bg-[#070709]">
                  {/* Subtle Bar Lines */}
                  {barMarkers.map((m) => (
                    <div
                      key={m.bar}
                      className="pointer-events-none absolute top-0 bottom-0 border-l border-white/[0.04]"
                      style={{ left: `${m.leftPct}%` }}
                    />
                  ))}

                  {hasAudio ? (
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectTrack(track.id);
                        const parentRect = e.currentTarget.parentElement?.getBoundingClientRect();
                        if (!parentRect) return;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        dragStateRef.current = {
                          trackId: track.id,
                          startClientX: e.clientX,
                          initialOffsetMs: track.offsetMs,
                          laneWidthPx: Math.max(120, parentRect.width),
                          pushedUndo: false,
                        };
                      }}
                      onPointerMove={(e) => {
                        const drag = dragStateRef.current;
                        if (!drag || drag.trackId !== track.id) return;
                        const dx = e.clientX - drag.startClientX;
                        if (Math.abs(dx) < 3) return;
                        if (!drag.pushedUndo) {
                          onPushUndoCheckpoint();
                          drag.pushedUndo = true;
                        }
                        const deltaSec = (dx / drag.laneWidthPx) * maxDurationSec;
                        const rawSec = Math.max(0, drag.initialOffsetMs / 1000 + deltaSec);
                        const snappedSec = snapTimelineSec(rawSec, snapMode, project.bpm, timeSig);
                        onUpdateTrack(track.id, { offsetMs: Math.round(snappedSec * 1000) });
                      }}
                      onPointerUp={() => {
                        dragStateRef.current = null;
                      }}
                      onPointerCancel={() => {
                        dragStateRef.current = null;
                      }}
                      style={{
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                        touchAction: 'none',
                      }}
                      className={`absolute top-1.5 bottom-1.5 flex cursor-grab active:cursor-grabbing items-center gap-[1.5px] rounded-lg border px-1.5 select-none ${colorCfg.clipBg} ${colorCfg.clipBorder}`}
                    >
                      {track.waveformPeaks.slice(0, 64).map((p, idx) => (
                        <div
                          key={idx}
                          className={`flex-1 rounded-full ${colorCfg.wave}`}
                          style={{ height: `${Math.max(14, Math.round(p * 88))}%` }}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-[#9CA3AF]">
                      {track.armed
                        ? 'Armed lane ready — tap Record Vocal above to capture into this track'
                        : 'Empty track slot — tap Arm and Record Vocal, or Import Audio'}
                    </div>
                  )}

                  {/* Playhead */}
                  <div
                    className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow"
                    style={{ left: `${playheadPct}%` }}
                  />
                </div>

                {/* Volume, Pan, Alignment */}
                <div
                  className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div>
                    <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                      <span>Track Volume</span>
                      <span className="font-mono-tabular text-[#F7F5F0]">
                        {Math.round(track.volume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.4}
                      step={0.02}
                      value={track.volume}
                      onPointerDown={onPushUndoCheckpoint}
                      onChange={(e) =>
                        onUpdateTrack(track.id, { volume: Number(e.target.value) })
                      }
                      className="studio-slider w-full"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                      <span>Stereo Pan</span>
                      <span className="font-mono-tabular text-[#C084FC]">
                        {track.pan === 0
                          ? 'Center'
                          : track.pan < 0
                            ? `L ${Math.abs(Math.round(track.pan * 100))}`
                            : `R ${Math.round(track.pan * 100)}`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={track.pan}
                      onPointerDown={onPushUndoCheckpoint}
                      onChange={(e) =>
                        onUpdateTrack(track.id, { pan: Number(e.target.value) })
                      }
                      className="studio-slider studio-slider-purple w-full"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-[11px] text-[#9CA3AF]">
                      <span>Clip Position / Offset</span>
                      <span className="font-mono-tabular text-[#F5C451]">
                        {(track.offsetMs / 1000).toFixed(2)}s ({track.offsetMs}ms)
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {[-25, -5, 0, 5, 25].map((delta) => (
                        <button
                          key={delta}
                          type="button"
                          onClick={() => {
                            onPushUndoCheckpoint();
                            onUpdateTrack(track.id, {
                              offsetMs: delta === 0 ? 0 : Math.max(0, track.offsetMs + delta),
                            });
                          }}
                          className="min-h-[36px] rounded-lg border border-white/10 bg-[#181824] font-mono-tabular text-[11px] font-semibold text-[#D1D5DB] hover:border-[#D4AF37]/50"
                        >
                          {delta === 0 ? '0s' : delta > 0 ? `+${delta}` : delta}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Selected Track Clip Editing & Color Controls */}
                {isSelected && (
                  <div
                    className="mt-3 rounded-xl border border-white/10 bg-[#0A0A10] p-3 space-y-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-[#9CA3AF] mr-1">
                          Track Color
                        </span>
                        {TRACK_COLOR_KEYS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => {
                              onPushUndoCheckpoint();
                              onUpdateTrack(track.id, { color: c });
                            }}
                            aria-label={`Set track color ${COLOR_STYLES[c].label}`}
                            className={`h-6 w-6 rounded-full ${COLOR_STYLES[c].dot} ${
                              track.color === c ? 'ring-2 ring-white ring-offset-2 ring-offset-[#0A0A10]' : 'opacity-65'
                            }`}
                          />
                        ))}
                      </div>

                      {hasAudio && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSplitTrackClip(track.id, playbackPosSec)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#181824] px-3 text-xs font-semibold text-[#F7F5F0] hover:border-[#D4AF37]"
                          >
                            <Scissors className="h-3.5 w-3.5 text-[#F5C451]" />
                            <span>Split Clip</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicateClipOnTimeline(track.id, true)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#181824] px-3 text-xs font-semibold text-[#F7F5F0] hover:border-[#8B5CF6]"
                          >
                            <Copy className="h-3.5 w-3.5 text-[#C084FC]" />
                            <span>Duplicate Next</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {hasAudio && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-white/10 pt-2.5">
                        <div>
                          <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                            <span>Trim Clip In (Start)</span>
                            <span className="font-mono-tabular text-[#F5C451]">
                              {win.trimStartSec.toFixed(2)}s
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={Math.max(0.1, win.trimEndSec - 0.15)}
                            step={0.05}
                            value={win.trimStartSec}
                            onPointerDown={onPushUndoCheckpoint}
                            onChange={(e) =>
                              onRecomputeTrackTrim(
                                track.id,
                                Number(e.target.value),
                                win.trimEndSec
                              )
                            }
                            className="studio-slider w-full"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                            <span>Trim Clip Out (End)</span>
                            <span className="font-mono-tabular text-[#C084FC]">
                              {win.trimEndSec.toFixed(2)}s / {track.durationSec.toFixed(2)}s
                            </span>
                          </div>
                          <input
                            type="range"
                            min={Math.min(track.durationSec, win.trimStartSec + 0.15)}
                            max={track.durationSec}
                            step={0.05}
                            value={win.trimEndSec}
                            onPointerDown={onPushUndoCheckpoint}
                            onChange={(e) =>
                              onRecomputeTrackTrim(
                                track.id,
                                win.trimStartSec,
                                Number(e.target.value)
                              )
                            }
                            className="studio-slider studio-slider-purple w-full"
                          />
                        </div>

                        <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const rel = playbackPosSec - track.offsetMs / 1000;
                              if (rel > 0.05 && rel < win.clipDurationSec - 0.1) {
                                onPushUndoCheckpoint();
                                onRecomputeTrackTrim(
                                  track.id,
                                  win.trimStartSec + rel,
                                  win.trimEndSec
                                );
                              }
                            }}
                            className="min-h-[34px] rounded-lg border border-white/10 bg-[#14141D] px-2.5 text-[11px] font-semibold text-[#D1D5DB]"
                          >
                            Trim Start to Playhead
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const rel = playbackPosSec - track.offsetMs / 1000;
                              if (rel > 0.1 && rel < win.clipDurationSec - 0.05) {
                                onPushUndoCheckpoint();
                                onRecomputeTrackTrim(
                                  track.id,
                                  win.trimStartSec,
                                  win.trimStartSec + rel
                                );
                              }
                            }}
                            className="min-h-[34px] rounded-lg border border-white/10 bg-[#14141D] px-2.5 text-[11px] font-semibold text-[#D1D5DB]"
                          >
                            Trim End to Playhead
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onPushUndoCheckpoint();
                              onRecomputeTrackTrim(track.id, 0, track.durationSec);
                            }}
                            className="min-h-[34px] rounded-lg border border-white/10 bg-[#14141D] px-2.5 text-[11px] font-semibold text-[#9CA3AF]"
                          >
                            Reset Full Clip
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Finished Song Export Modal */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#D4AF37]/50 bg-[#0E0E14] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-[#F7F5F0]">
                  Export Finished Song
                </h3>
                <p className="text-xs text-[#9CA3AF]">
                  Renders all active tracks, Pitch DSP, vocal FX & Master Bus offline.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isRenderingBounce) {
                    setShowExportModal(false);
                  }
                }}
                aria-label="Close export dialog"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#14141D] text-[#9CA3AF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Format Options */}
            <div className="space-y-2">
              <button
                type="button"
                disabled={isRenderingBounce}
                onClick={() => setSelectedExportFormat('wav-16')}
                className={`w-full rounded-xl border p-3 text-left transition ${
                  selectedExportFormat === 'wav-16'
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15'
                    : 'border-white/10 bg-[#14141D]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-bold text-[#F7F5F0]">
                    Lossless 16-bit WAV
                  </span>
                  <span className="font-mono-tabular text-[11px] font-bold text-[#F5C451]">
                    CD / iPhone Ready
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
                  Fast offline render. Works everywhere on iOS Files, CarPlay, and streaming upload.
                </p>
              </button>

              <button
                type="button"
                disabled={isRenderingBounce}
                onClick={() => setSelectedExportFormat('wav-24')}
                className={`w-full rounded-xl border p-3 text-left transition ${
                  selectedExportFormat === 'wav-24'
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15'
                    : 'border-white/10 bg-[#14141D]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-bold text-[#F7F5F0]">
                    Studio 24-bit WAV Master
                  </span>
                  <span className="font-mono-tabular text-[11px] font-bold text-[#C084FC]">
                    24-bit PCM
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
                  Full studio headroom for mastering engineers and DAW stems.
                </p>
              </button>

              <button
                type="button"
                disabled={isRenderingBounce || !compressedSupported}
                onClick={() => setSelectedExportFormat('compressed')}
                className={`w-full rounded-xl border p-3 text-left transition disabled:opacity-45 ${
                  selectedExportFormat === 'compressed'
                    ? 'border-[#8B5CF6] bg-[#8B5CF6]/20'
                    : 'border-white/10 bg-[#14141D]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-bold text-[#F7F5F0]">
                    Compressed{' '}
                    {capabilities.supportedMimeType.includes('mp4') ? 'M4A (AAC)' : 'WebM (Opus)'}
                  </span>
                  <span className="font-mono-tabular text-[11px] font-bold text-[#9CA3AF]">
                    {compressedSupported ? 'Real-Time Encode' : 'Unsupported'}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
                  {compressedSupported
                    ? 'Compact shareable mix for quick text/AirDrop sharing.'
                    : 'Browser lacks MediaRecorder stream encoding — use Lossless WAV.'}
                </p>
              </button>
            </div>

            {/* Export Progress Bar */}
            {(exportProgress.active || exportProgress.percent > 0) && (
              <div className="rounded-xl border border-white/10 bg-[#070709] p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#E5E7EB] font-medium">{exportProgress.stage}</span>
                  <span className="font-mono-tabular font-bold text-[#F5C451]">
                    {exportProgress.percent}%
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#181824]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#F5C451] transition-all duration-200"
                    style={{ width: `${exportProgress.percent}%` }}
                  />
                </div>
              </div>
            )}

            {/* Ready Player + Direct Download Button */}
            {exportProgress.readyUrl && exportProgress.readyBlob && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-emerald-300 truncate">
                    {exportProgress.filename}
                  </span>
                  <span className="font-mono-tabular text-emerald-200 shrink-0">
                    {exportProgress.durationSec.toFixed(1)}s ·{' '}
                    {(exportProgress.byteSize / (1024 * 1024)).toFixed(2)} MB
                  </span>
                </div>
                <audio controls src={exportProgress.readyUrl} className="w-full h-10" />
                <button
                  type="button"
                  onClick={() => {
                    if (exportProgress.readyBlob) {
                      triggerBlobDownload(exportProgress.readyBlob, exportProgress.filename);
                    }
                  }}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5C451] text-xs font-extrabold text-[#070709]"
                >
                  <Download className="h-4 w-4" />
                  <span>Download Finished Song</span>
                </button>
              </div>
            )}

            {/* Render Action Button */}
            <div className="flex items-center gap-2 pt-1">
              {exportProgress.readyUrl && (
                <button
                  type="button"
                  onClick={onClearExportState}
                  className="min-h-[44px] rounded-xl border border-white/15 bg-[#14141D] px-3 text-xs font-semibold text-[#D1D5DB]"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                disabled={isRenderingBounce || project.tracks.every((t) => t.durationSec === 0)}
                onClick={() => onStartMixExport(selectedExportFormat)}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#8B5CF6] px-4 text-xs font-bold text-white hover:bg-[#7C3AED] disabled:opacity-40"
              >
                <Download className="h-4 w-4" />
                <span>
                  {isRenderingBounce
                    ? 'Rendering Mix...'
                    : exportProgress.readyUrl
                      ? 'Re-Render Mix'
                      : 'Render & Prepare Download'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
