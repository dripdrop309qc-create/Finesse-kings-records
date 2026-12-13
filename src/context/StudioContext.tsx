import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { processOfflinePitchCorrection } from '../audio/musicTheory';
import {
  DEFAULT_MASTER_EFFECTS,
  DEFAULT_VOCAL_CHAIN,
  getTrackClipWindow,
  NEUTRAL_PLAYBACK_CHAIN,
  normalizeMasterEffects,
  normalizeVocalChain,
  VOCAL_PRESETS,
} from '../audio/presets';
import { StudioAudioEngine } from '../audio/StudioAudioEngine';
import {
  computeTrimmedWaveformPeaks,
  computeWaveformPeaks,
  renderMultitrackMixdown,
  renderProceduralBeatBuffer,
} from '../audio/wavEncoder';
import {
  DEFAULT_STUDIO_SETTINGS,
  deleteBeatFromDb,
  deleteCustomPresetFromDb,
  deleteProjectFromDb,
  listBeatsFromDb,
  listCustomPresetsFromDb,
  listProjectsFromDb,
  loadFavoritePresetIds,
  loadNotifications,
  loadPresetAliases,
  loadProjectFromDb,
  loadStudioSettings,
  saveBeatToDb,
  saveCustomPresetToDb,
  saveFavoritePresetIds,
  saveNotifications,
  savePresetAliases,
  saveProjectToDb,
  saveStudioSettings,
} from '../storage/projectDb';
import type {
  AudioDeviceInfo,
  AudioEngineCapabilities,
  BeatLibraryItem,
  ExportAudioFormat,
  ExportProgressState,
  MasterEffectsChain,
  MusicalKey,
  MusicalScale,
  PitchTelemetry,
  StudioNotification,
  StudioProject,
  StudioProjectSummary,
  StudioSettings,
  StudioTrack,
  TrackColor,
  TrackKind,
  VocalEffectsChain,
  VocalPreset,
} from '../types/studio';

function createBlankProject(settings: StudioSettings, name?: string): StudioProject {
  const now = Date.now();
  return {
    id: `proj_${now}`,
    name: name || `Finesse Session ${new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
    bpm: settings.defaultBpm,
    timeSignature: '4/4',
    snapMode: 'beat',
    musicalKey: settings.defaultKey,
    scale: settings.defaultScale,
    masterVolume: 1.0,
    masterEffects: { ...DEFAULT_MASTER_EFFECTS },
    loopEnabled: false,
    loopStartSec: 0,
    loopEndSec: 8,
    latencyCompensationMs: settings.defaultLatencyCompensationMs,
    thumbnailAccent: 'gold',
    tracks: [],
    createdAt: now,
    updatedAt: now,
  };
}

function cloneProjectSnapshot(p: StudioProject): StudioProject {
  return {
    ...p,
    masterEffects: normalizeMasterEffects(p.masterEffects),
    tracks: p.tracks.map((t) => ({
      ...t,
      effects: { ...t.effects },
      waveformPeaks: [...t.waveformPeaks],
    })),
  };
}

const INITIAL_EXPORT_STATE: ExportProgressState = {
  active: false,
  percent: 0,
  stage: '',
  format: 'wav-16',
  readyBlob: null,
  readyUrl: null,
  filename: '',
  mimeType: 'audio/wav',
  durationSec: 0,
  byteSize: 0,
};

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const INITIAL_TELEMETRY: PitchTelemetry = {
  detectedFreq: 0,
  targetFreq: 0,
  detectedMidi: 0,
  targetMidi: 0,
  detectedNote: '--',
  targetNote: '--',
  centsOff: 0,
  confidence: 0,
  pitchRatio: 1,
  active: false,
};

interface StudioContextValue {
  engine: StudioAudioEngine;
  project: StudioProject;
  savedProjects: StudioProjectSummary[];
  selectedTrackId: string | null;
  selectedTrack: StudioTrack | null;
  effects: VocalEffectsChain;
  activePresetId: string | null;
  allPresets: VocalPreset[];
  customPresets: VocalPreset[];
  favoritePresetIds: string[];
  beats: BeatLibraryItem[];
  previewingBeatId: string | null;
  settings: StudioSettings;
  notifications: StudioNotification[];

  // Audio Runtime State
  isMicActive: boolean;
  isMonitoring: boolean;
  studioRawMode: boolean;
  isRecording: boolean;
  isRecordingPaused: boolean;
  countdownRemaining: number | null;
  recordProcessed: boolean;
  recordingSeconds: number;
  liveRecordingPeaks: number[];
  isPlaying: boolean;
  playbackPosSec: number;
  audioCtxState: AudioContextState | 'interrupted';
  workletSupported: boolean;
  capabilities: AudioEngineCapabilities;
  audioFallbackNotice: string | null;
  devices: AudioDeviceInfo[];
  selectedDeviceId: string;
  hasBluetoothWarning: boolean;
  telemetry: PitchTelemetry;
  lastCompressedExport: { blob: Blob; mimeType: string } | null;
  lastTakePreviewUrl: string | null;

  // Busy Flags & Banners
  isBakingTrack: boolean;
  isExportingProcessed: boolean;
  isRenderingBounce: boolean;
  isGeneratingBeat: boolean;
  exportProgress: ExportProgressState;
  canUndo: boolean;
  canRedo: boolean;
  hasUnsavedChanges: boolean;
  metronomeEnabled: boolean;
  metronomeVolume: number;
  countInEnabled: boolean;
  bannerError: string | null;
  bannerSuccess: string | null;
  clearError: () => void;
  notifySuccess: (msg: string) => void;
  notifyError: (msg: string) => void;

  // Actions
  setSelectedTrackId: (id: string | null) => void;
  selectTrack: (id: string) => void;
  toggleMic: () => Promise<void>;
  toggleMonitor: () => void;
  toggleStudioRawMode: () => Promise<void>;
  selectDevice: (deviceId: string) => Promise<void>;
  setRecordProcessed: (v: boolean) => void;
  toggleRecord: () => Promise<void>;
  pauseResumeRecord: () => Promise<void>;
  playPause: () => Promise<void>;
  stopTransport: () => void;
  seekPlayback: (sec: number) => Promise<void>;
  toggleMetronome: () => void;
  setMetronomeVolume: (vol: number) => void;
  toggleCountIn: () => void;
  toggleLoop: () => void;
  setLoopBounds: (startSec: number, endSec: number) => void;
  updateEffects: (patch: Partial<VocalEffectsChain>) => void;
  setKey: (key: MusicalKey) => void;
  setScale: (scale: MusicalScale) => void;
  applyPreset: (preset: VocalPreset) => void;
  toggleFavoritePreset: (presetId: string) => void;
  saveCustomPreset: (
    name: string,
    category: string,
    description: string,
    effectsOverride?: VocalEffectsChain,
    scaleOverride?: MusicalScale
  ) => Promise<void>;
  renamePreset: (id: string, newName: string) => Promise<void>;
  deleteCustomPreset: (id: string) => Promise<void>;
  bakePitchToSelectedTrack: () => Promise<void>;
  exportProcessedVocalWav: () => Promise<void>;

  // Track & Project Actions
  updateProjectMeta: (
    patch: Partial<
      Pick<
        StudioProject,
        | 'name'
        | 'bpm'
        | 'timeSignature'
        | 'snapMode'
        | 'masterVolume'
        | 'latencyCompensationMs'
        | 'thumbnailAccent'
      >
    >
  ) => void;
  updateMasterEffects: (patch: Partial<MasterEffectsChain>) => void;
  createEmptyTrack: (kind: TrackKind) => void;
  armTrack: (trackId: string) => void;
  updateTrack: (trackId: string, patch: Partial<StudioTrack>) => void;
  recomputeTrackTrim: (trackId: string, trimStartSec: number, trimEndSec: number) => void;
  splitTrackClip: (trackId: string, splitTimelineSec?: number) => void;
  duplicateClipOnTimeline: (trackId: string, placeAfter?: boolean) => void;
  duplicateTrack: (trackId: string) => void;
  deleteTrack: (trackId: string) => void;
  pushUndoCheckpoint: () => void;
  undo: () => void;
  redo: () => void;
  importAudioFileToProject: (file: File) => Promise<void>;
  generateStudioBeatToProject: (style: 'trap' | 'melodic' | 'drill') => Promise<void>;
  exportSelectedTrackWav: (trackOverride?: StudioTrack) => void;
  exportLastCompressed: () => void;
  bounceMixWav: () => Promise<void>;
  startMixExport: (format: ExportAudioFormat) => Promise<void>;
  clearExportState: () => void;
  saveCurrentProject: () => Promise<void>;
  createNewProject: (name?: string) => void;
  loadProjectById: (id: string) => Promise<void>;
  renameProjectById: (id: string, name: string) => Promise<void>;
  duplicateProjectById: (id: string) => Promise<void>;
  deleteProjectById: (id: string) => Promise<void>;

  // Beat Library Actions
  importBeatToLibrary: (file: File, folder?: string, bpm?: number) => Promise<BeatLibraryItem>;
  generateBeatToLibrary: (style: 'trap' | 'melodic' | 'drill', folder?: string) => Promise<BeatLibraryItem>;
  togglePreviewBeat: (beat: BeatLibraryItem) => Promise<void>;
  stopBeatPreview: () => void;
  addBeatToProject: (beat: BeatLibraryItem, createNew?: boolean) => void;
  updateBeatMeta: (id: string, patch: Partial<Pick<BeatLibraryItem, 'title' | 'producer' | 'folder' | 'bpm' | 'favorite'>>) => Promise<void>;
  deleteBeatById: (id: string) => Promise<void>;

  // Settings & Notifications
  updateSettings: (patch: Partial<StudioSettings>) => Promise<void>;
  markAllNotificationsRead: () => void;
  pushNotification: (title: string, detail: string, category: StudioNotification['category']) => void;
  resumeInterruptedAudio: () => Promise<void>;
}

const StudioContext = createContext<StudioContextValue | null>(null);

const TRACK_COLORS: TrackColor[] = ['purple', 'gold', 'emerald', 'cyan', 'rose', 'silver'];

export const StudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<StudioSettings>(DEFAULT_STUDIO_SETTINGS);
  const [project, setProject] = useState<StudioProject>(() =>
    createBlankProject(DEFAULT_STUDIO_SETTINGS, 'Finesse Session 01')
  );
  const [savedProjects, setSavedProjects] = useState<StudioProjectSummary[]>([]);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);

  const [effects, setEffects] = useState<VocalEffectsChain>({ ...DEFAULT_VOCAL_CHAIN });
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [customPresets, setCustomPresets] = useState<VocalPreset[]>([]);
  const [presetAliases, setPresetAliases] = useState<Record<string, string>>({});
  const [favoritePresetIds, setFavoritePresetIds] = useState<string[]>([
    'melodic-rap',
    'radio-ready',
  ]);
  const [beats, setBeats] = useState<BeatLibraryItem[]>([]);
  const [previewingBeatId, setPreviewingBeatId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<StudioNotification[]>([]);

  const [isMicActive, setIsMicActive] = useState(false);
  const [isMonitoring, setIsMonitoring] = useState(false);
  const [studioRawMode, setStudioRawMode] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [isRecordingPaused, setIsRecordingPaused] = useState(false);
  const [countdownRemaining, setCountdownRemaining] = useState<number | null>(null);
  const [recordProcessed, setRecordProcessed] = useState(true);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [liveRecordingPeaks, setLiveRecordingPeaks] = useState<number[]>([]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackPosSec, setPlaybackPosSec] = useState(0);
  const [metronomeEnabled, setMetronomeEnabled] = useState(false);
  const [metronomeVolume, setMetronomeVolumeState] = useState(0.6);
  const [countInEnabled, setCountInEnabled] = useState(true);
  const [audioCtxState, setAudioCtxState] = useState<AudioContextState | 'interrupted'>('suspended');
  const [workletSupported, setWorkletSupported] = useState(true);
  const [devices, setDevices] = useState<AudioDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');

  const [telemetry, setTelemetry] = useState<PitchTelemetry>(INITIAL_TELEMETRY);
  const [lastCompressedExport, setLastCompressedExport] = useState<{
    blob: Blob;
    mimeType: string;
  } | null>(null);
  const [lastTakePreviewUrl, setLastTakePreviewUrl] = useState<string | null>(null);
  const [audioFallbackNotice, setAudioFallbackNotice] = useState<string | null>(null);

  const [isBakingTrack, setIsBakingTrack] = useState(false);
  const [isExportingProcessed, setIsExportingProcessed] = useState(false);
  const [isRenderingBounce, setIsRenderingBounce] = useState(false);
  const [isGeneratingBeat, setIsGeneratingBeat] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgressState>(INITIAL_EXPORT_STATE);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  const previewSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const countdownCancelRef = useRef(false);
  const overdubPausedPlaybackRef = useRef(false);
  const recordAnchorSecRef = useRef(0);
  const lastPreviewUrlRef = useRef<string | null>(null);
  const exportUrlRef = useRef<string | null>(null);
  const fxAutoSaveTimerRef = useRef<number | null>(null);
  const undoStackRef = useRef<StudioProject[]>([]);
  const redoStackRef = useRef<StudioProject[]>([]);
  const projectRef = useRef<StudioProject>(project);
  projectRef.current = project;
  const effectsRef = useRef<VocalEffectsChain>(effects);
  effectsRef.current = effects;

  const engineRef = useRef<StudioAudioEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new StudioAudioEngine({
      onStateChange: (state) => setAudioCtxState(state),
      onPitchTelemetry: (t) => setTelemetry(t),
      onDevicesChanged: (list) => setDevices(list),
    });
  }
  const engine = engineRef.current;
  const [capabilities, setCapabilities] = useState<AudioEngineCapabilities>(() =>
    engine.getCapabilities()
  );

  const allPresets = [...customPresets, ...VOCAL_PRESETS].map((p) =>
    presetAliases[p.id] ? { ...p, name: presetAliases[p.id] } : p
  );
  const selectedTrack =
    project.tracks.find((t) => t.id === selectedTrackId) ??
    project.tracks.find((t) => t.kind === 'vocal') ??
    project.tracks[0] ??
    null;

  const hasBluetoothWarning = devices.some((d) => d.isBluetoothLikely);

  const pushNotification = useCallback(
    (title: string, detail: string, category: StudioNotification['category']) => {
      const item: StudioNotification = {
        id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        detail,
        category,
        timestamp: Date.now(),
        read: false,
      };
      setNotifications((prev) => {
        const next = [item, ...prev].slice(0, 30);
        saveNotifications(next).catch(() => undefined);
        return next;
      });
    },
    []
  );

  const notifySuccess = useCallback((msg: string) => {
    setBannerSuccess(msg);
    window.setTimeout(() => {
      setBannerSuccess((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const notifyError = useCallback((msg: string) => {
    setBannerError(msg);
  }, []);

  const clearError = useCallback(() => setBannerError(null), []);

  // Hydrate all IndexedDB stores on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [
          loadedSettings,
          projectList,
          beatList,
          customList,
          favIds,
          aliases,
          notifs,
        ] = await Promise.all([
          loadStudioSettings(),
          listProjectsFromDb(),
          listBeatsFromDb(),
          listCustomPresetsFromDb(),
          loadFavoritePresetIds(),
          loadPresetAliases(),
          loadNotifications(),
        ]);

        if (!mounted) return;
        setSettings(loadedSettings);
        setStudioRawMode(loadedSettings.studioRawMicDefault);
        setCountInEnabled(loadedSettings.countdownSeconds > 0);
        setSavedProjects(projectList);
        setBeats(beatList);
        setCustomPresets(customList);
        setFavoritePresetIds(favIds);
        setPresetAliases(aliases);
        setNotifications(
          notifs.length > 0
            ? notifs
            : [
                {
                  id: 'welcome_1',
                  title: 'FINESSE KINGS Studio Ready',
                  detail: 'Web Audio console, DSP Pitch Studio, and IndexedDB storage initialized.',
                  category: 'studio',
                  timestamp: Date.now(),
                  read: false,
                },
              ]
        );

        if (projectList.length > 0) {
          const latest = await loadProjectFromDb(projectList[0].id);
          if (mounted && latest) {
            setProject(latest);
            engine.applyMasterEffects(latest.masterEffects, latest.masterVolume);
            engine.setLoopConfig(
              Boolean(latest.loopEnabled),
              latest.loopStartSec ?? 0,
              latest.loopEndSec ?? 8
            );
            if (latest.tracks.length > 0) {
              const firstVocal =
                latest.tracks.find((t) => t.kind === 'vocal') ?? latest.tracks[0];
              setSelectedTrackId(firstVocal.id);
              setEffects(normalizeVocalChain(firstVocal.effects));
              setActivePresetId(firstVocal.presetId);
            }
          }
        } else {
          setProject(createBlankProject(loadedSettings, 'Finesse Session 01'));
        }
      } catch {
        // Private browsing fallback
      }
    })();

    return () => {
      mounted = false;
    };
  }, [engine]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (previewSourceRef.current) {
        try {
          previewSourceRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (lastPreviewUrlRef.current) {
        URL.revokeObjectURL(lastPreviewUrlRef.current);
        lastPreviewUrlRef.current = null;
      }
      if (exportUrlRef.current) {
        URL.revokeObjectURL(exportUrlRef.current);
        exportUrlRef.current = null;
      }
      engine.stopMetronome();
      engine.stopPlayback();
      engine.disableMicrophone();
    };
  }, [engine]);

  // Live meter & real audio-sample-backed timer for recording & playback
  useEffect(() => {
    if (!isRecording && !isPlaying) return;
    const interval = window.setInterval(() => {
      if (isRecording) {
        setRecordingSeconds(engine.getRecordedDurationSec());
        setLiveRecordingPeaks(engine.getLiveRecordingPeaks());
      }
      if (isPlaying) {
        setPlaybackPosSec(engine.getPlaybackPositionSec());
      }
    }, 60);
    return () => window.clearInterval(interval);
  }, [isRecording, isPlaying, engine]);

  const persistIfAutoSave = useCallback(
    (nextProject: StudioProject) => {
      setHasUnsavedChanges(true);
      if (!settings.autoSaveEnabled) return;
      saveProjectToDb(nextProject)
        .then(() => {
          setHasUnsavedChanges(false);
          return listProjectsFromDb().then(setSavedProjects);
        })
        .catch(() => undefined);
    },
    [settings.autoSaveEnabled]
  );

  const pushUndoCheckpoint = useCallback(() => {
    const snap = cloneProjectSnapshot(projectRef.current);
    undoStackRef.current = [...undoStackRef.current.slice(-24), snap];
    redoStackRef.current = [];
    setCanUndo(true);
    setCanRedo(false);
  }, []);

  const commitProjectChange = useCallback(
    (updater: (prev: StudioProject) => StudioProject, pushCheckpoint = true) => {
      setProject((prev) => {
        if (pushCheckpoint) {
          const snap = cloneProjectSnapshot(prev);
          undoStackRef.current = [...undoStackRef.current.slice(-24), snap];
          redoStackRef.current = [];
          setCanUndo(true);
          setCanRedo(false);
        }
        const next = updater(prev);
        engine.updatePlaybackMix(next.tracks, next.musicalKey, next.scale);
        engine.applyMasterEffects(next.masterEffects, next.masterVolume);
        engine.setLoopConfig(
          Boolean(next.loopEnabled),
          next.loopStartSec ?? 0,
          next.loopEndSec ?? 8
        );
        persistIfAutoSave(next);
        return next;
      });
    },
    [engine, persistIfAutoSave]
  );

  const undo = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    const previous = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    const currentSnap = cloneProjectSnapshot(projectRef.current);
    redoStackRef.current = [...redoStackRef.current.slice(-24), currentSnap];
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(true);

    setProject(previous);
    engine.updatePlaybackMix(previous.tracks, previous.musicalKey, previous.scale);
    engine.applyMasterEffects(previous.masterEffects, previous.masterVolume);
    engine.setLoopConfig(
      Boolean(previous.loopEnabled),
      previous.loopStartSec ?? 0,
      previous.loopEndSec ?? 8
    );
    if (previous.tracks.length > 0) {
      const match =
        previous.tracks.find((t) => t.id === selectedTrackId) ?? previous.tracks[0];
      setSelectedTrackId(match.id);
      if (match.kind === 'vocal') {
        const fx = normalizeVocalChain(match.effects);
        setEffects(fx);
        engine.applyEffectsChain(fx, previous.musicalKey, previous.scale);
      }
    } else {
      setSelectedTrackId(null);
    }
    persistIfAutoSave(previous);
    notifySuccess('Undid last change');
  }, [engine, selectedTrackId, persistIfAutoSave, notifySuccess]);

  const redo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    const restored = redoStackRef.current[redoStackRef.current.length - 1];
    redoStackRef.current = redoStackRef.current.slice(0, -1);
    const currentSnap = cloneProjectSnapshot(projectRef.current);
    undoStackRef.current = [...undoStackRef.current.slice(-24), currentSnap];
    setCanUndo(true);
    setCanRedo(redoStackRef.current.length > 0);

    setProject(restored);
    engine.updatePlaybackMix(restored.tracks, restored.musicalKey, restored.scale);
    engine.applyMasterEffects(restored.masterEffects, restored.masterVolume);
    engine.setLoopConfig(
      Boolean(restored.loopEnabled),
      restored.loopStartSec ?? 0,
      restored.loopEndSec ?? 8
    );
    if (restored.tracks.length > 0) {
      const match =
        restored.tracks.find((t) => t.id === selectedTrackId) ?? restored.tracks[0];
      setSelectedTrackId(match.id);
    } else {
      setSelectedTrackId(null);
    }
    persistIfAutoSave(restored);
    notifySuccess('Redid change');
  }, [engine, selectedTrackId, persistIfAutoSave, notifySuccess]);

  const stopBeatPreview = useCallback(() => {
    if (previewSourceRef.current) {
      try {
        previewSourceRef.current.stop();
        previewSourceRef.current.disconnect();
      } catch {
        // ignore
      }
      previewSourceRef.current = null;
    }
    setPreviewingBeatId(null);
  }, []);

  const togglePreviewBeat = useCallback(
    async (beat: BeatLibraryItem) => {
      if (previewingBeatId === beat.id) {
        stopBeatPreview();
        return;
      }
      stopBeatPreview();
      try {
        const ctx = await engine.ensureContext();
        const buf = ctx.createBuffer(
          Math.min(2, beat.channelData.length),
          beat.channelData[0].length,
          beat.sampleRate
        );
        for (let c = 0; c < buf.numberOfChannels; c++) {
          buf.getChannelData(c).set(beat.channelData[c]);
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const gain = ctx.createGain();
        gain.gain.value = 0.85;
        src.connect(gain);
        gain.connect(ctx.destination);
        src.onended = () => {
          setPreviewingBeatId((curr) => (curr === beat.id ? null : curr));
        };
        src.start();
        previewSourceRef.current = src;
        setPreviewingBeatId(beat.id);
      } catch (err) {
        notifyError(err instanceof Error ? err.message : 'Could not preview beat.');
      }
    },
    [previewingBeatId, stopBeatPreview, engine, notifyError]
  );

  const selectTrack = useCallback(
    (trackId: string) => {
      setSelectedTrackId(trackId);
      const found = project.tracks.find((t) => t.id === trackId);
      if (found && found.kind === 'vocal') {
        const normalized = normalizeVocalChain(found.effects);
        setEffects(normalized);
        setActivePresetId(found.presetId);
        engine.applyEffectsChain(normalized, project.musicalKey, project.scale);
      }
    },
    [project.tracks, project.musicalKey, project.scale, engine]
  );

  const updateEffects = useCallback(
    (patch: Partial<VocalEffectsChain>) => {
      const next = { ...effectsRef.current, ...patch };
      effectsRef.current = next;
      setEffects(next);

      const currProj = projectRef.current;
      engine.applyEffectsChain(next, currProj.musicalKey, currProj.scale);

      if (selectedTrack && selectedTrack.kind === 'vocal') {
        const updatedTracks = currProj.tracks.map((tr) =>
          tr.id === selectedTrack.id ? { ...tr, effects: next } : tr
        );
        const nextProj = { ...currProj, tracks: updatedTracks, updatedAt: Date.now() };
        engine.updatePlaybackMix(updatedTracks, nextProj.musicalKey, nextProj.scale);
        setProject(nextProj);
        setHasUnsavedChanges(true);
        if (fxAutoSaveTimerRef.current !== null) {
          window.clearTimeout(fxAutoSaveTimerRef.current);
        }
        fxAutoSaveTimerRef.current = window.setTimeout(() => {
          fxAutoSaveTimerRef.current = null;
          persistIfAutoSave(projectRef.current);
        }, 450);
      }
    },
    [engine, selectedTrack, persistIfAutoSave]
  );

  const setKey = useCallback(
    (musicalKey: MusicalKey) => {
      const curr = projectRef.current;
      const next = { ...curr, musicalKey, updatedAt: Date.now() };
      engine.applyEffectsChain(effectsRef.current, musicalKey, next.scale);
      engine.updatePlaybackMix(next.tracks, musicalKey, next.scale);
      setProject(next);
      persistIfAutoSave(next);
    },
    [engine, persistIfAutoSave]
  );

  const setScale = useCallback(
    (scale: MusicalScale) => {
      const curr = projectRef.current;
      const next = { ...curr, scale, updatedAt: Date.now() };
      engine.applyEffectsChain(effectsRef.current, next.musicalKey, scale);
      engine.updatePlaybackMix(next.tracks, next.musicalKey, scale);
      setProject(next);
      persistIfAutoSave(next);
    },
    [engine, persistIfAutoSave]
  );

  const applyPreset = useCallback(
    (preset: VocalPreset) => {
      setActivePresetId(preset.id);
      const nextEffects = normalizeVocalChain(preset.effects);
      setEffects(nextEffects);
      setProject((p) => {
        const nextScale = preset.recommendedScale;
        engine.applyEffectsChain(nextEffects, p.musicalKey, nextScale);
        const updatedTracks = p.tracks.map((tr) =>
          selectedTrack && tr.id === selectedTrack.id && tr.kind === 'vocal'
            ? { ...tr, effects: nextEffects, presetId: preset.id }
            : tr
        );
        engine.updatePlaybackMix(updatedTracks, p.musicalKey, nextScale);
        const nextProj = { ...p, scale: nextScale, tracks: updatedTracks, updatedAt: Date.now() };
        persistIfAutoSave(nextProj);
        return nextProj;
      });
      notifySuccess(`Loaded "${preset.name}" vocal preset`);
    },
    [engine, selectedTrack, persistIfAutoSave, notifySuccess]
  );

  const toggleFavoritePreset = useCallback((presetId: string) => {
    setFavoritePresetIds((prev) => {
      const next = prev.includes(presetId)
        ? prev.filter((id) => id !== presetId)
        : [...prev, presetId];
      saveFavoritePresetIds(next).catch(() => undefined);
      return next;
    });
  }, []);

  const saveCustomPreset = useCallback(
    async (
      name: string,
      category: string,
      description: string,
      effectsOverride?: VocalEffectsChain,
      scaleOverride?: MusicalScale
    ) => {
      const clean = name.trim();
      if (!clean) {
        notifyError('Enter a name for your custom vocal preset.');
        return;
      }
      const preset: VocalPreset = {
        id: `custom_${Date.now()}`,
        name: clean,
        category: category.trim() || 'Custom Chain',
        description: description.trim() || 'User-crafted FINESSE KINGS vocal chain.',
        recommendedScale: scaleOverride ?? project.scale,
        isCustom: true,
        createdAt: Date.now(),
        effects: normalizeVocalChain(effectsOverride ?? effects),
      };
      await saveCustomPresetToDb(preset);
      const list = await listCustomPresetsFromDb();
      setCustomPresets(list);
      setActivePresetId(preset.id);
      pushNotification('Saved Custom Preset', `"${clean}" saved to Vocal Presets.`, 'studio');
      notifySuccess(`Saved custom preset "${clean}"`);
    },
    [project.scale, effects, notifyError, notifySuccess, pushNotification]
  );

  const renamePreset = useCallback(
    async (id: string, newName: string) => {
      const clean = newName.trim();
      if (!clean) {
        notifyError('Enter a preset name.');
        return;
      }
      const customMatch = customPresets.find((p) => p.id === id);
      if (customMatch) {
        await saveCustomPresetToDb({ ...customMatch, name: clean });
        setCustomPresets(await listCustomPresetsFromDb());
      } else {
        setPresetAliases((prev) => {
          const next = { ...prev, [id]: clean };
          savePresetAliases(next).catch(() => undefined);
          return next;
        });
      }
      notifySuccess(`Renamed preset to "${clean}"`);
    },
    [customPresets, notifyError, notifySuccess]
  );

  const deleteCustomPreset = useCallback(
    async (id: string) => {
      await deleteCustomPresetFromDb(id);
      const list = await listCustomPresetsFromDb();
      setCustomPresets(list);
      if (activePresetId === id) setActivePresetId(null);
      notifySuccess('Deleted custom preset');
    },
    [activePresetId, notifySuccess]
  );

  const toggleMic = useCallback(async () => {
    clearError();
    if (isMicActive) {
      engine.disableMicrophone();
      setIsMicActive(false);
      setIsMonitoring(false);
      setTelemetry(INITIAL_TELEMETRY);
      return;
    }
    try {
      const info = await engine.enableMicrophone({
        studioRawMode,
        deviceId: selectedDeviceId || undefined,
      });
      setIsMicActive(true);
      setWorkletSupported(info.workletActive || engine.isAudioWorkletSupported());
      setCapabilities(engine.getCapabilities());
      setDevices(info.devices);
      if (info.fallbackNote) {
        setAudioFallbackNotice(info.fallbackNote);
      }
      engine.applyEffectsChain(effects, project.musicalKey, project.scale);
      notifySuccess(`Microphone enabled (${(info.sampleRate / 1000).toFixed(1)} kHz)`);
    } catch (err) {
      setCapabilities(engine.getCapabilities());
      notifyError(err instanceof Error ? err.message : 'Microphone error.');
    }
  }, [
    clearError,
    isMicActive,
    engine,
    studioRawMode,
    selectedDeviceId,
    effects,
    project.musicalKey,
    project.scale,
    notifySuccess,
    notifyError,
  ]);

  const toggleMonitor = useCallback(() => {
    const next = !isMonitoring;
    setIsMonitoring(next);
    if (next) {
      void engine.ensureContext().catch(() => undefined);
    }
    engine.setMonitoring(next);
  }, [isMonitoring, engine]);

  const toggleStudioRawMode = useCallback(async () => {
    const next = !studioRawMode;
    setStudioRawMode(next);
    if (isMicActive) {
      try {
        await engine.enableMicrophone({
          studioRawMode: next,
          deviceId: selectedDeviceId || undefined,
        });
        engine.applyEffectsChain(effects, project.musicalKey, project.scale);
      } catch (err) {
        notifyError(err instanceof Error ? err.message : 'Failed to switch mic mode.');
      }
    }
  }, [
    studioRawMode,
    isMicActive,
    engine,
    selectedDeviceId,
    effects,
    project.musicalKey,
    project.scale,
    notifyError,
  ]);

  const selectDevice = useCallback(
    async (deviceId: string) => {
      setSelectedDeviceId(deviceId);
      if (isMicActive) {
        try {
          await engine.enableMicrophone({
            studioRawMode,
            deviceId: deviceId || undefined,
          });
          engine.applyEffectsChain(effects, project.musicalKey, project.scale);
        } catch (err) {
          notifyError(err instanceof Error ? err.message : 'Could not switch microphone.');
        }
      }
    },
    [isMicActive, engine, studioRawMode, effects, project.musicalKey, project.scale, notifyError]
  );

  const toggleMetronome = useCallback(() => {
    setMetronomeEnabled((prev) => {
      const next = !prev;
      if (next) {
        if (isPlaying || isRecording) {
          void engine.startMetronome(
            project.bpm,
            project.timeSignature ?? '4/4',
            metronomeVolume,
            playbackPosSec
          );
        } else {
          void engine.playSingleClick(true, metronomeVolume);
        }
      } else {
        engine.stopMetronome();
      }
      return next;
    });
  }, [engine, isPlaying, isRecording, project.bpm, project.timeSignature, metronomeVolume, playbackPosSec]);

  const setMetronomeVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0.05, Math.min(1, vol));
      setMetronomeVolumeState(clamped);
      engine.updateMetronome(project.bpm, project.timeSignature ?? '4/4', clamped);
    },
    [engine, project.bpm, project.timeSignature]
  );

  const toggleCountIn = useCallback(() => {
    setCountInEnabled((v) => !v);
  }, []);

  const toggleLoop = useCallback(() => {
    commitProjectChange((p) => {
      const nextEnabled = !p.loopEnabled;
      const start = Math.max(0, p.loopStartSec ?? 0);
      const end = Math.max(start + 1, p.loopEndSec ?? 8);
      return {
        ...p,
        loopEnabled: nextEnabled,
        loopStartSec: start,
        loopEndSec: end,
        updatedAt: Date.now(),
      };
    });
  }, [commitProjectChange]);

  const setLoopBounds = useCallback(
    (startSec: number, endSec: number) => {
      const safeStart = Math.max(0, Math.round(startSec * 10) / 10);
      const safeEnd = Math.max(safeStart + 0.5, Math.round(endSec * 10) / 10);
      commitProjectChange((p) => ({
        ...p,
        loopStartSec: safeStart,
        loopEndSec: safeEnd,
        updatedAt: Date.now(),
      }));
    },
    [commitProjectChange]
  );

  const playPause = useCallback(async () => {
    clearError();
    stopBeatPreview();
    if (isPlaying) {
      const pos = engine.getPlaybackPositionSec();
      engine.stopPlayback();
      if (!isRecording) engine.stopMetronome();
      setPlaybackPosSec(pos);
      setIsPlaying(false);
      return;
    }
    const playableTracks = project.tracks.filter(
      (t) => t.channelData.length > 0 && t.channelData[0].length > 0
    );
    if (playableTracks.length === 0 && !metronomeEnabled) {
      notifyError('Record a vocal, import audio, or enable Metronome first to play.');
      return;
    }
    try {
      engine.applyMasterEffects(project.masterEffects, project.masterVolume);
      engine.setLoopConfig(
        Boolean(project.loopEnabled),
        project.loopStartSec ?? 0,
        project.loopEndSec ?? 8
      );
      let startPos = playbackPosSec;
      if (
        project.loopEnabled &&
        (startPos < (project.loopStartSec ?? 0) ||
          startPos >= (project.loopEndSec ?? 8))
      ) {
        startPos = project.loopStartSec ?? 0;
        setPlaybackPosSec(startPos);
      }
      await engine.startMultitrackPlayback(
        project.tracks,
        startPos,
        project.musicalKey,
        project.scale,
        () => {
          setIsPlaying(false);
          setPlaybackPosSec(0);
          if (!isRecording) engine.stopMetronome();
        }
      );
      if (metronomeEnabled) {
        await engine.startMetronome(
          project.bpm,
          project.timeSignature ?? '4/4',
          metronomeVolume,
          startPos
        );
      }
      setIsPlaying(true);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Playback failed.');
    }
  }, [
    clearError,
    stopBeatPreview,
    isPlaying,
    isRecording,
    engine,
    project.tracks,
    project.masterEffects,
    project.masterVolume,
    project.loopEnabled,
    project.loopStartSec,
    project.loopEndSec,
    project.musicalKey,
    project.scale,
    project.bpm,
    project.timeSignature,
    metronomeEnabled,
    metronomeVolume,
    playbackPosSec,
    notifyError,
  ]);

  const stopTransport = useCallback(() => {
    countdownCancelRef.current = true;
    setCountdownRemaining(null);
    overdubPausedPlaybackRef.current = false;
    engine.stopPlayback();
    engine.stopMetronome();
    setIsPlaying(false);
    setPlaybackPosSec(project.loopEnabled ? (project.loopStartSec ?? 0) : 0);
  }, [engine, project.loopEnabled, project.loopStartSec]);

  const seekPlayback = useCallback(
    async (sec: number) => {
      const clamped = Math.max(0, sec);
      setPlaybackPosSec(clamped);
      if (isPlaying) {
        await engine.startMultitrackPlayback(
          project.tracks,
          clamped,
          project.musicalKey,
          project.scale,
          () => {
            setIsPlaying(false);
            setPlaybackPosSec(0);
            engine.stopMetronome();
          }
        );
        if (metronomeEnabled) {
          await engine.startMetronome(
            project.bpm,
            project.timeSignature ?? '4/4',
            metronomeVolume,
            clamped
          );
        }
      }
    },
    [
      isPlaying,
      engine,
      project.tracks,
      project.musicalKey,
      project.scale,
      project.bpm,
      project.timeSignature,
      metronomeEnabled,
      metronomeVolume,
    ]
  );

  const playMetronomeClick = useCallback(
    (accent: boolean) => {
      if (!settings.metronomeClickOnCountdown && !metronomeEnabled && !countInEnabled) return;
      void engine.playSingleClick(accent, Math.max(0.42, metronomeVolume));
    },
    [engine, settings.metronomeClickOnCountdown, metronomeEnabled, countInEnabled, metronomeVolume]
  );

  const pauseResumeRecord = useCallback(async () => {
    if (!isRecording) return;
    clearError();
    if (!isRecordingPaused) {
      const res = engine.pauseRecording();
      engine.stopMetronome();
      setIsRecordingPaused(true);
      if (res.fallbackNote) {
        setAudioFallbackNotice(res.fallbackNote);
      }
      if (isPlaying) {
        const pos = engine.getPlaybackPositionSec();
        engine.stopPlayback();
        setPlaybackPosSec(pos);
        setIsPlaying(false);
        overdubPausedPlaybackRef.current = true;
      }
    } else {
      const res = engine.resumeRecording();
      setIsRecordingPaused(false);
      if (res.fallbackNote) {
        setAudioFallbackNotice(res.fallbackNote);
      }
      if (overdubPausedPlaybackRef.current && project.tracks.length > 0) {
        overdubPausedPlaybackRef.current = false;
        await engine.startMultitrackPlayback(
          project.tracks,
          playbackPosSec,
          project.musicalKey,
          project.scale,
          () => {
            setIsPlaying(false);
            setPlaybackPosSec(0);
            engine.stopMetronome();
          }
        );
        setIsPlaying(true);
      }
      if (metronomeEnabled) {
        await engine.startMetronome(
          project.bpm,
          project.timeSignature ?? '4/4',
          metronomeVolume,
          playbackPosSec
        );
      }
    }
  }, [
    isRecording,
    isRecordingPaused,
    clearError,
    engine,
    isPlaying,
    project.tracks,
    project.bpm,
    project.timeSignature,
    playbackPosSec,
    project.musicalKey,
    project.scale,
    metronomeEnabled,
    metronomeVolume,
  ]);

  const toggleRecord = useCallback(async () => {
    clearError();
    stopBeatPreview();

    if (countdownRemaining !== null) {
      countdownCancelRef.current = true;
      setCountdownRemaining(null);
      return;
    }

    if (isRecording) {
      try {
        overdubPausedPlaybackRef.current = false;
        engine.stopMetronome();
        if (isPlaying) {
          engine.stopPlayback();
          setIsPlaying(false);
        }
        const rec = await engine.stopRecording();
        setIsRecording(false);
        setIsRecordingPaused(false);
        setRecordingSeconds(0);
        setLiveRecordingPeaks([]);

        if (rec.recordingFallbackNote) {
          setAudioFallbackNotice(rec.recordingFallbackNote);
        }

        if (rec.compressedBlob && rec.compressedMimeType) {
          setLastCompressedExport({
            blob: rec.compressedBlob,
            mimeType: rec.compressedMimeType,
          });
        } else {
          setLastCompressedExport(null);
        }

        const armedEmpty = project.tracks.find(
          (t) => t.armed && t.kind === 'vocal' && t.durationSec === 0
        );
        const hasOtherAudio = project.tracks.some(
          (t) => t.id !== armedEmpty?.id && t.durationSec > 0
        );
        const offsetMs = Math.max(
          0,
          Math.round(recordAnchorSecRef.current * 1000) +
            (hasOtherAudio ? project.latencyCompensationMs : 0)
        );
        const vocalCount = project.tracks.filter((t) => t.kind === 'vocal').length + 1;
        const resolvedEffects = recordProcessed
          ? { ...NEUTRAL_PLAYBACK_CHAIN }
          : normalizeVocalChain(effects);

        const populatedTrack: StudioTrack = armedEmpty
          ? {
              ...armedEmpty,
              armed: false,
              offsetMs,
              trimStartSec: 0,
              trimEndSec: rec.durationSec,
              presetId: recordProcessed ? null : activePresetId,
              effects: resolvedEffects,
              sampleRate: rec.sampleRate,
              durationSec: rec.durationSec,
              channelData: rec.channels,
              waveformPeaks: rec.waveformPeaks,
            }
          : {
              id: `trk_${Date.now()}`,
              name: recordProcessed
                ? `Vocal Take ${vocalCount} (Processed)`
                : `Vocal Take ${vocalCount}`,
              kind: 'vocal',
              color: TRACK_COLORS[project.tracks.length % TRACK_COLORS.length],
              volume: 1.0,
              pan: 0,
              muted: false,
              solo: false,
              armed: false,
              offsetMs,
              trimStartSec: 0,
              trimEndSec: rec.durationSec,
              presetId: recordProcessed ? null : activePresetId,
              effects: resolvedEffects,
              sampleRate: rec.sampleRate,
              durationSec: rec.durationSec,
              channelData: rec.channels,
              waveformPeaks: rec.waveformPeaks,
              createdAt: Date.now(),
            };

        const previewBlob = rec.compressedBlob ?? engine.exportTrackWav(populatedTrack);
        if (lastPreviewUrlRef.current) {
          URL.revokeObjectURL(lastPreviewUrlRef.current);
        }
        const nextUrl = URL.createObjectURL(previewBlob);
        lastPreviewUrlRef.current = nextUrl;
        setLastTakePreviewUrl(nextUrl);

        commitProjectChange((p) => ({
          ...p,
          tracks: armedEmpty
            ? p.tracks.map((tr) => (tr.id === armedEmpty.id ? populatedTrack : tr))
            : [...p.tracks, populatedTrack],
          updatedAt: Date.now(),
        }));
        setSelectedTrackId(populatedTrack.id);
        pushNotification(
          'Vocal Take Recorded',
          `${populatedTrack.name} (${rec.durationSec.toFixed(1)}s) added to ${project.name}.`,
          'studio'
        );
        notifySuccess(`Recorded "${populatedTrack.name}" (${rec.durationSec.toFixed(1)}s)`);
      } catch (err) {
        setIsRecording(false);
        setIsRecordingPaused(false);
        setRecordingSeconds(0);
        setLiveRecordingPeaks([]);
        notifyError(err instanceof Error ? err.message : 'Failed to stop recording.');
      }
      return;
    }

    try {
      setAudioFallbackNotice(null);
      if (!isMicActive) {
        const info = await engine.enableMicrophone({
          studioRawMode,
          deviceId: selectedDeviceId || undefined,
        });
        setIsMicActive(true);
        setWorkletSupported(info.workletActive || engine.isAudioWorkletSupported());
        setCapabilities(engine.getCapabilities());
        setDevices(info.devices);
        if (info.fallbackNote) {
          setAudioFallbackNotice(info.fallbackNote);
        }
        engine.applyEffectsChain(effects, project.musicalKey, project.scale);
      }

      const startAnchorSec = isPlaying ? engine.getPlaybackPositionSec() : Math.max(0, playbackPosSec);
      recordAnchorSecRef.current = startAnchorSec;

      // Synced count-in bar if enabled
      const sig = project.timeSignature ?? '4/4';
      const beatsPerBar = sig === '6/8' ? 6 : sig === '3/4' ? 3 : sig === '2/4' ? 2 : 4;
      const countBeats = countInEnabled
        ? settings.countdownSeconds > 0
          ? settings.countdownSeconds
          : beatsPerBar
        : 0;
      if (countBeats > 0) {
        countdownCancelRef.current = false;
        const stepMs =
          sig === '6/8'
            ? Math.round((30 / Math.max(55, project.bpm)) * 1000)
            : Math.round((60 / Math.max(55, project.bpm)) * 1000);
        for (let b = 0; b < countBeats; b++) {
          if (countdownCancelRef.current) return;
          setCountdownRemaining(countBeats - b);
          playMetronomeClick(b === 0);
          await new Promise((r) => setTimeout(r, Math.min(950, Math.max(280, stepMs))));
        }
        if (countdownCancelRef.current) return;
        setCountdownRemaining(null);
      }

      const hasAudioTracks = project.tracks.some((t) => t.durationSec > 0);
      if (hasAudioTracks && !isPlaying) {
        engine.applyMasterEffects(project.masterEffects, project.masterVolume);
        engine.setLoopConfig(
          Boolean(project.loopEnabled),
          project.loopStartSec ?? 0,
          project.loopEndSec ?? 8
        );
        await engine.startMultitrackPlayback(
          project.tracks,
          startAnchorSec,
          project.musicalKey,
          project.scale,
          () => setIsPlaying(false)
        );
        setPlaybackPosSec(startAnchorSec);
        setIsPlaying(true);
      }

      if (metronomeEnabled) {
        await engine.startMetronome(
          project.bpm,
          sig,
          metronomeVolume,
          startAnchorSec
        );
      }

      const startRes = await engine.startRecording(recordProcessed);
      setCapabilities(engine.getCapabilities());
      if (startRes.fallbackNote) {
        setAudioFallbackNotice(startRes.fallbackNote);
      }
      setRecordingSeconds(0);
      setLiveRecordingPeaks([]);
      setIsRecordingPaused(false);
      setIsRecording(true);
    } catch (err) {
      setCountdownRemaining(null);
      engine.stopMetronome();
      setCapabilities(engine.getCapabilities());
      notifyError(err instanceof Error ? err.message : 'Could not start recording.');
    }
  }, [
    clearError,
    stopBeatPreview,
    countdownRemaining,
    isRecording,
    isPlaying,
    engine,
    project.tracks,
    project.latencyCompensationMs,
    project.name,
    project.bpm,
    project.timeSignature,
    project.masterEffects,
    project.masterVolume,
    project.loopEnabled,
    project.loopStartSec,
    project.loopEndSec,
    project.musicalKey,
    project.scale,
    activePresetId,
    recordProcessed,
    effects,
    commitProjectChange,
    pushNotification,
    notifySuccess,
    notifyError,
    isMicActive,
    studioRawMode,
    selectedDeviceId,
    playbackPosSec,
    countInEnabled,
    settings.countdownSeconds,
    playMetronomeClick,
    metronomeEnabled,
    metronomeVolume,
  ]);

  const importAudioFileToProject = useCallback(
    async (file: File) => {
      clearError();
      try {
        const decoded = await engine.decodeAudioFile(file);
        const cleanName = file.name.replace(/\.[^.]+$/, '').slice(0, 36) || 'Imported Audio';
        const isBeat = !cleanName.toLowerCase().includes('vocal');
        const newTrack: StudioTrack = {
          id: `trk_${Date.now()}`,
          name: cleanName,
          kind: isBeat ? 'beat' : 'vocal',
          color: isBeat ? 'gold' : 'purple',
          volume: isBeat ? 0.85 : 1.0,
          pan: 0,
          muted: false,
          solo: false,
          armed: false,
          offsetMs: 0,
          trimStartSec: 0,
          trimEndSec: decoded.durationSec,
          presetId: null,
          effects: { ...effects },
          sampleRate: decoded.sampleRate,
          durationSec: decoded.durationSec,
          channelData: decoded.channels,
          waveformPeaks: decoded.waveformPeaks,
          createdAt: Date.now(),
        };

        commitProjectChange((p) => ({
          ...p,
          tracks: [...p.tracks, newTrack],
          updatedAt: Date.now(),
        }));
        setSelectedTrackId(newTrack.id);
        notifySuccess(`Imported "${cleanName}" (${decoded.durationSec.toFixed(1)}s)`);
      } catch (err) {
        notifyError(err instanceof Error ? err.message : 'Audio import failed.');
      }
    },
    [clearError, engine, effects, commitProjectChange, notifySuccess, notifyError]
  );

  const generateStudioBeatToProject = useCallback(
    async (style: 'trap' | 'melodic' | 'drill') => {
      clearError();
      setIsGeneratingBeat(true);
      try {
        await engine.ensureContext();
        const sr = engine.getSampleRate();
        const channels = await renderProceduralBeatBuffer(sr, project.bpm, 8, style);
        const durationSec = channels[0].length / sr;
        const beatTrack: StudioTrack = {
          id: `trk_${Date.now()}`,
          name: `FK ${style.toUpperCase()} Beat (${project.bpm} BPM)`,
          kind: 'beat',
          color: 'gold',
          volume: 0.85,
          pan: 0,
          muted: false,
          solo: false,
          armed: false,
          offsetMs: 0,
          trimStartSec: 0,
          trimEndSec: durationSec,
          presetId: null,
          effects: { ...DEFAULT_VOCAL_CHAIN },
          sampleRate: sr,
          durationSec,
          channelData: channels,
          waveformPeaks: computeWaveformPeaks(channels, 160),
          createdAt: Date.now(),
        };

        commitProjectChange((p) => ({
          ...p,
          tracks: [beatTrack, ...p.tracks],
          updatedAt: Date.now(),
        }));
        setSelectedTrackId(beatTrack.id);
        notifySuccess(`Added ${project.bpm} BPM ${style} beat`);
      } catch (err) {
        notifyError(err instanceof Error ? err.message : 'Could not render beat.');
      } finally {
        setIsGeneratingBeat(false);
      }
    },
    [clearError, engine, project.bpm, commitProjectChange, notifySuccess, notifyError]
  );

  const bakePitchToSelectedTrack = useCallback(async () => {
    if (!selectedTrack || selectedTrack.kind !== 'vocal') return;
    clearError();
    if (isPlaying) {
      engine.stopPlayback();
      setIsPlaying(false);
    }
    setIsBakingTrack(true);
    try {
      await new Promise((r) => setTimeout(r, 30));
      const currEffects = effectsRef.current;
      const correctedCh0 = processOfflinePitchCorrection(
        selectedTrack.channelData[0],
        selectedTrack.sampleRate,
        {
          key: project.musicalKey,
          scale: project.scale,
          retuneSpeed: currEffects.retuneSpeed,
          correctionStrength: currEffects.correctionStrength,
          humanize: currEffects.humanize,
          manualShiftSemitones: currEffects.pitchShiftSemitones,
        }
      );
      const newChannels = [correctedCh0, new Float32Array(correctedCh0)];
      const peaks = computeWaveformPeaks(newChannels, 160);
      const nextEffects = normalizeVocalChain({ ...currEffects, pitchEnabled: false });
      effectsRef.current = nextEffects;
      setEffects(nextEffects);
      engine.applyEffectsChain(nextEffects, project.musicalKey, project.scale);

      commitProjectChange((p) => ({
        ...p,
        tracks: p.tracks.map((t) =>
          t.id === selectedTrack.id
            ? {
                ...t,
                channelData: newChannels,
                waveformPeaks: peaks,
                effects: nextEffects,
              }
            : t
        ),
        updatedAt: Date.now(),
      }));
      notifySuccess(`Baked ${project.musicalKey} ${project.scale} tuning onto "${selectedTrack.name}"`);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Pitch baking failed.');
    } finally {
      setIsBakingTrack(false);
    }
  }, [
    selectedTrack,
    clearError,
    isPlaying,
    engine,
    project.musicalKey,
    project.scale,
    commitProjectChange,
    notifySuccess,
    notifyError,
  ]);

  const updateProjectMeta = useCallback(
    (
      patch: Partial<
        Pick<
          StudioProject,
          | 'name'
          | 'bpm'
          | 'timeSignature'
          | 'snapMode'
          | 'masterVolume'
          | 'latencyCompensationMs'
          | 'thumbnailAccent'
        >
      >
    ) => {
      if (typeof patch.masterVolume === 'number') {
        engine.setMasterVolume(patch.masterVolume);
      }
      if (typeof patch.bpm === 'number' || patch.timeSignature) {
        engine.updateMetronome(
          patch.bpm ?? projectRef.current.bpm,
          patch.timeSignature ?? projectRef.current.timeSignature ?? '4/4',
          metronomeVolume
        );
      }
      const skipUndo = typeof patch.masterVolume === 'number' && Object.keys(patch).length === 1;
      commitProjectChange(
        (p) => ({ ...p, ...patch, updatedAt: Date.now() }),
        !skipUndo
      );
    },
    [engine, metronomeVolume, commitProjectChange]
  );

  const updateMasterEffects = useCallback(
    (patch: Partial<MasterEffectsChain>) => {
      setProject((p) => {
        const nextFx = normalizeMasterEffects({ ...(p.masterEffects ?? DEFAULT_MASTER_EFFECTS), ...patch });
        engine.applyMasterEffects(nextFx, p.masterVolume);
        const updated = { ...p, masterEffects: nextFx, updatedAt: Date.now() };
        persistIfAutoSave(updated);
        return updated;
      });
    },
    [engine, persistIfAutoSave]
  );

  const createEmptyTrack = useCallback(
    (kind: TrackKind) => {
      const count = projectRef.current.tracks.filter((t) => t.kind === kind).length + 1;
      const newTrack: StudioTrack = {
        id: `trk_${Date.now()}`,
        name: kind === 'vocal' ? `Vocal Track ${count}` : `Audio / Beat ${count}`,
        kind,
        color: TRACK_COLORS[projectRef.current.tracks.length % TRACK_COLORS.length],
        volume: kind === 'beat' ? 0.85 : 1.0,
        pan: 0,
        muted: false,
        solo: false,
        armed: kind === 'vocal',
        offsetMs: 0,
        trimStartSec: 0,
        trimEndSec: 0,
        presetId: null,
        effects: { ...effects },
        sampleRate: engine.getSampleRate(),
        durationSec: 0,
        channelData: [],
        waveformPeaks: [],
        createdAt: Date.now(),
      };
      commitProjectChange((p) => ({
        ...p,
        tracks: [
          ...p.tracks.map((tr) => (kind === 'vocal' ? { ...tr, armed: false } : tr)),
          newTrack,
        ],
        updatedAt: Date.now(),
      }));
      setSelectedTrackId(newTrack.id);
      notifySuccess(`Created ${newTrack.name}${kind === 'vocal' ? ' (Armed for recording)' : ''}`);
    },
    [effects, engine, commitProjectChange, notifySuccess]
  );

  const armTrack = useCallback(
    (trackId: string) => {
      commitProjectChange((p) => ({
        ...p,
        tracks: p.tracks.map((tr) => ({
          ...tr,
          armed: tr.id === trackId ? !tr.armed : false,
        })),
        updatedAt: Date.now(),
      }));
      setSelectedTrackId(trackId);
    },
    [commitProjectChange]
  );

  const updateTrack = useCallback(
    (trackId: string, patch: Partial<StudioTrack>) => {
      setProject((p) => {
        const updatedTracks = p.tracks.map((tr) =>
          tr.id === trackId ? { ...tr, ...patch } : tr
        );
        engine.updatePlaybackMix(updatedTracks, p.musicalKey, p.scale);
        const updated = { ...p, tracks: updatedTracks, updatedAt: Date.now() };
        persistIfAutoSave(updated);
        return updated;
      });
    },
    [engine, persistIfAutoSave]
  );

  const recomputeTrackTrim = useCallback(
    (trackId: string, trimStartSec: number, trimEndSec: number) => {
      setProject((p) => {
        const updatedTracks = p.tracks.map((tr) => {
          if (tr.id !== trackId) return tr;
          const safeStart = Math.max(0, Math.min(tr.durationSec - 0.1, trimStartSec));
          const safeEnd = Math.max(safeStart + 0.1, Math.min(tr.durationSec, trimEndSec));
          const peaks = computeTrimmedWaveformPeaks(
            tr.channelData,
            tr.sampleRate,
            safeStart,
            safeEnd,
            160
          );
          return {
            ...tr,
            trimStartSec: safeStart,
            trimEndSec: safeEnd,
            waveformPeaks: peaks,
          };
        });
        const updated = { ...p, tracks: updatedTracks, updatedAt: Date.now() };
        persistIfAutoSave(updated);
        return updated;
      });
    },
    [persistIfAutoSave]
  );

  const splitTrackClip = useCallback(
    (trackId: string, splitTimelineSec?: number) => {
      const target = projectRef.current.tracks.find((t) => t.id === trackId);
      if (!target || target.durationSec <= 0.15 || target.channelData.length === 0) {
        notifyError('Select a recorded or imported audio clip first to split.');
        return;
      }
      const win = getTrackClipWindow(target);
      if (win.clipDurationSec < 0.2) {
        notifyError('Clip is too short to split.');
        return;
      }
      const offsetSec = target.offsetMs / 1000;
      const anchorSec = splitTimelineSec ?? playbackPosSec;
      let rel = anchorSec - offsetSec;
      if (rel <= 0.08 || rel >= win.clipDurationSec - 0.08) {
        rel = win.clipDurationSec / 2;
      }
      const splitPointInFile = win.trimStartSec + rel;

      const leftTrack: StudioTrack = {
        ...target,
        trimStartSec: win.trimStartSec,
        trimEndSec: splitPointInFile,
        waveformPeaks: computeTrimmedWaveformPeaks(
          target.channelData,
          target.sampleRate,
          win.trimStartSec,
          splitPointInFile,
          160
        ),
      };

      const rightTrack: StudioTrack = {
        ...target,
        id: `trk_${Date.now()}`,
        name: `${target.name} (Part 2)`,
        armed: false,
        offsetMs: Math.round((offsetSec + rel) * 1000),
        trimStartSec: splitPointInFile,
        trimEndSec: win.trimEndSec,
        channelData: target.channelData.map((ch) => new Float32Array(ch)),
        waveformPeaks: computeTrimmedWaveformPeaks(
          target.channelData,
          target.sampleRate,
          splitPointInFile,
          win.trimEndSec,
          160
        ),
        effects: { ...target.effects },
        createdAt: Date.now(),
      };

      commitProjectChange((p) => {
        const nextTracks: StudioTrack[] = [];
        for (const tr of p.tracks) {
          if (tr.id === trackId) {
            nextTracks.push(leftTrack, rightTrack);
          } else {
            nextTracks.push(tr);
          }
        }
        return { ...p, tracks: nextTracks, updatedAt: Date.now() };
      });
      setSelectedTrackId(rightTrack.id);
      notifySuccess(`Split "${target.name}" into two clips`);
    },
    [playbackPosSec, commitProjectChange, notifyError, notifySuccess]
  );

  const duplicateClipOnTimeline = useCallback(
    (trackId: string, placeAfter = true) => {
      const target = projectRef.current.tracks.find((t) => t.id === trackId);
      if (!target) return;
      const win = getTrackClipWindow(target);
      const nextOffsetMs = placeAfter
        ? target.offsetMs + Math.round(win.clipDurationSec * 1000)
        : target.offsetMs;
      const cloned: StudioTrack = {
        ...target,
        id: `trk_${Date.now()}`,
        name: `${target.name} Copy`,
        armed: false,
        offsetMs: Math.max(0, nextOffsetMs),
        channelData: target.channelData.map((ch) => new Float32Array(ch)),
        waveformPeaks: [...target.waveformPeaks],
        effects: { ...target.effects },
        createdAt: Date.now(),
      };
      commitProjectChange((p) => ({
        ...p,
        tracks: [...p.tracks, cloned],
        updatedAt: Date.now(),
      }));
      setSelectedTrackId(cloned.id);
      notifySuccess(
        placeAfter
          ? `Duplicated clip right after "${target.name}"`
          : `Duplicated track "${target.name}"`
      );
    },
    [commitProjectChange, notifySuccess]
  );

  const duplicateTrack = useCallback(
    (trackId: string) => {
      duplicateClipOnTimeline(trackId, false);
    },
    [duplicateClipOnTimeline]
  );

  const deleteTrack = useCallback(
    (trackId: string) => {
      if (isPlaying) {
        engine.stopPlayback();
        engine.stopMetronome();
        setIsPlaying(false);
      }
      commitProjectChange((p) => {
        const remaining = p.tracks.filter((t) => t.id !== trackId);
        if (selectedTrackId === trackId) {
          setSelectedTrackId(remaining[0]?.id ?? null);
        }
        return { ...p, tracks: remaining, updatedAt: Date.now() };
      });
    },
    [isPlaying, engine, selectedTrackId, commitProjectChange]
  );

  const exportSelectedTrackWav = useCallback(
    (trackOverride?: StudioTrack) => {
      const target = trackOverride ?? selectedTrack;
      if (!target) return;
      const blob = engine.exportTrackWav(target);
      const safeName = target.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      triggerBlobDownload(blob, `${safeName || 'finesse-track'}.wav`);
      pushNotification('Exported Track', `${target.name}.wav downloaded.`, 'project');
      notifySuccess(`Exported "${target.name}" as WAV`);
    },
    [selectedTrack, engine, pushNotification, notifySuccess]
  );

  const exportProcessedVocalWav = useCallback(async () => {
    if (!selectedTrack) {
      notifyError('Record or select a vocal track first to export processed audio.');
      return;
    }
    clearError();
    setIsExportingProcessed(true);
    try {
      const fx = normalizeVocalChain(selectedTrack.effects);
      const isAlreadyPrinted =
        selectedTrack.name.includes('(Processed)') ||
        (!fx.pitchEnabled &&
          fx.pitchShiftSemitones === 0 &&
          fx.driveAmount === 0 &&
          fx.chorusMix === 0 &&
          fx.delayMix === 0 &&
          fx.echoMix === 0 &&
          fx.reverbMix === 0 &&
          fx.compRatio <= 1 &&
          fx.lowGainDb === 0 &&
          fx.midGainDb === 0 &&
          fx.highGainDb === 0);

      let blob: Blob;
      if (isAlreadyPrinted) {
        blob = engine.exportTrackWav(selectedTrack);
      } else {
        const rendered = await renderMultitrackMixdown(
          [
            {
              ...selectedTrack,
              muted: false,
              solo: false,
              offsetMs: 0,
              volume: 1.0,
              pan: 0,
              effects: fx,
            },
          ],
          project.musicalKey,
          project.scale,
          1.0
        );
        blob = engine.exportAudioBufferWav(rendered);
      }
      const safeName = selectedTrack.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      triggerBlobDownload(blob, `${safeName || 'finesse-vocal'}-processed.wav`);
      pushNotification(
        'Processed Vocal Exported',
        `${selectedTrack.name} exported with pitch & FX chain.`,
        'project'
      );
      notifySuccess(`Exported processed vocal "${selectedTrack.name}" (WAV)`);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Processed export failed.');
    } finally {
      setIsExportingProcessed(false);
    }
  }, [
    selectedTrack,
    clearError,
    engine,
    project.musicalKey,
    project.scale,
    pushNotification,
    notifySuccess,
    notifyError,
  ]);

  const exportLastCompressed = useCallback(() => {
    if (!lastCompressedExport) return;
    const ext = lastCompressedExport.mimeType.includes('mp4') ? 'm4a' : 'webm';
    triggerBlobDownload(lastCompressedExport.blob, `finesse-take.${ext}`);
  }, [lastCompressedExport]);

  const clearExportState = useCallback(() => {
    if (exportUrlRef.current) {
      URL.revokeObjectURL(exportUrlRef.current);
      exportUrlRef.current = null;
    }
    setExportProgress(INITIAL_EXPORT_STATE);
  }, []);

  const startMixExport = useCallback(
    async (format: ExportAudioFormat) => {
      const activeAudio = project.tracks.some(
        (t) => t.channelData.length > 0 && t.channelData[0].length > 0
      );
      if (!activeAudio) {
        notifyError('Add a beat or record a vocal track first before exporting.');
        return;
      }
      clearError();
      if (exportUrlRef.current) {
        URL.revokeObjectURL(exportUrlRef.current);
        exportUrlRef.current = null;
      }

      const safeTitle = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'finesse-mix';
      setIsRenderingBounce(true);
      setExportProgress({
        active: true,
        percent: 5,
        stage: 'Initializing offline mastering mixdown...',
        format,
        readyBlob: null,
        readyUrl: null,
        filename: `${safeTitle}-master.wav`,
        mimeType: 'audio/wav',
        durationSec: 0,
        byteSize: 0,
      });

      try {
        const rendered = await renderMultitrackMixdown(
          project.tracks,
          project.musicalKey,
          project.scale,
          project.masterVolume,
          project.masterEffects,
          (percent, stage) => {
            setExportProgress((prev) => ({
              ...prev,
              percent: format === 'compressed' ? Math.min(70, Math.round(percent * 0.72)) : Math.min(90, percent),
              stage,
            }));
          }
        );

        let finalBlob: Blob;
        let finalFilename: string;
        let finalMime: string;

        if (format === 'compressed') {
          setExportProgress((prev) => ({
            ...prev,
            percent: 72,
            stage: 'Encoding compressed audio stream...',
          }));
          const encoded = await engine.encodeAudioBufferCompressed(rendered, (pct, stg) => {
            setExportProgress((prev) => ({ ...prev, percent: pct, stage: stg }));
          });
          const ext = encoded.mimeType.includes('mp4') ? 'm4a' : 'webm';
          finalBlob = encoded.blob;
          finalMime = encoded.mimeType;
          finalFilename = `${safeTitle}-master.${ext}`;
        } else {
          const bitDepth = format === 'wav-24' ? 24 : 16;
          setExportProgress((prev) => ({
            ...prev,
            percent: 93,
            stage: `Writing ${bitDepth}-bit PCM stereo WAV...`,
          }));
          await new Promise((r) => setTimeout(r, 30));
          finalBlob = engine.exportAudioBufferWav(rendered, bitDepth);
          finalMime = 'audio/wav';
          finalFilename = `${safeTitle}-${bitDepth}bit-master.wav`;
        }

        const nextUrl = URL.createObjectURL(finalBlob);
        exportUrlRef.current = nextUrl;

        setExportProgress({
          active: false,
          percent: 100,
          stage: 'Finished song ready to preview & download',
          format,
          readyBlob: finalBlob,
          readyUrl: nextUrl,
          filename: finalFilename,
          mimeType: finalMime,
          durationSec: rendered.duration,
          byteSize: finalBlob.size,
        });
        pushNotification(
          'Master Mix Exported',
          `${finalFilename} (${(finalBlob.size / (1024 * 1024)).toFixed(2)} MB) ready.`,
          'project'
        );
        notifySuccess(`Master ready: ${finalFilename}`);
      } catch (err) {
        setExportProgress(INITIAL_EXPORT_STATE);
        notifyError(err instanceof Error ? err.message : 'Master mix export failed.');
      } finally {
        setIsRenderingBounce(false);
      }
    },
    [project, clearError, engine, pushNotification, notifySuccess, notifyError]
  );

  const bounceMixWav = useCallback(async () => {
    if (project.tracks.length === 0) return;
    clearError();
    setIsRenderingBounce(true);
    try {
      const rendered = await renderMultitrackMixdown(
        project.tracks,
        project.musicalKey,
        project.scale,
        project.masterVolume,
        project.masterEffects
      );
      const bitDepth = 16;
      const wavBlob = engine.exportAudioBufferWav(rendered, bitDepth);
      const safeTitle = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      triggerBlobDownload(wavBlob, `${safeTitle || 'finesse-mix'}-master.wav`);
      pushNotification('Master Mixdown Exported', `${project.name} bounced to stereo WAV.`, 'project');
      notifySuccess('Bounced master stereo WAV mixdown');
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Master bounce failed.');
    } finally {
      setIsRenderingBounce(false);
    }
  }, [project, clearError, engine, pushNotification, notifySuccess, notifyError]);

  const saveCurrentProject = useCallback(async () => {
    clearError();
    try {
      const stamped = { ...project, updatedAt: Date.now() };
      setProject(stamped);
      await saveProjectToDb(stamped);
      const list = await listProjectsFromDb();
      setSavedProjects(list);
      setHasUnsavedChanges(false);
      pushNotification('Project Saved', `"${project.name}" saved on device.`, 'project');
      notifySuccess(`Saved "${project.name}"`);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to save project.');
    }
  }, [clearError, project, pushNotification, notifySuccess, notifyError]);

  const createNewProject = useCallback(
    (name?: string) => {
      if (isPlaying) {
        engine.stopPlayback();
        engine.stopMetronome();
        setIsPlaying(false);
      }
      const fresh = createBlankProject(settings, name);
      undoStackRef.current = [];
      redoStackRef.current = [];
      setCanUndo(false);
      setCanRedo(false);
      setHasUnsavedChanges(false);
      setProject(fresh);
      engine.applyMasterEffects(fresh.masterEffects, fresh.masterVolume);
      engine.setLoopConfig(false, 0, 8);
      setPlaybackPosSec(0);
      setSelectedTrackId(null);
      setEffects({ ...DEFAULT_VOCAL_CHAIN });
      setActivePresetId(null);
      notifySuccess(`Created "${fresh.name}"`);
    },
    [isPlaying, engine, settings, notifySuccess]
  );

  const loadProjectById = useCallback(
    async (id: string) => {
      clearError();
      try {
        if (isPlaying) {
          engine.stopPlayback();
          engine.stopMetronome();
          setIsPlaying(false);
        }
        const loaded = await loadProjectFromDb(id);
        if (!loaded) return;
        undoStackRef.current = [];
        redoStackRef.current = [];
        setCanUndo(false);
        setCanRedo(false);
        setHasUnsavedChanges(false);
        setProject(loaded);
        engine.applyMasterEffects(loaded.masterEffects, loaded.masterVolume);
        engine.setLoopConfig(
          Boolean(loaded.loopEnabled),
          loaded.loopStartSec ?? 0,
          loaded.loopEndSec ?? 8
        );
        setPlaybackPosSec(loaded.loopEnabled ? (loaded.loopStartSec ?? 0) : 0);
        const firstTrack =
          loaded.tracks.find((t) => t.kind === 'vocal') ?? loaded.tracks[0] ?? null;
        setSelectedTrackId(firstTrack?.id ?? null);
        if (firstTrack) {
          const normalized = normalizeVocalChain(firstTrack.effects);
          setEffects(normalized);
          setActivePresetId(firstTrack.presetId);
          engine.applyEffectsChain(normalized, loaded.musicalKey, loaded.scale);
        }
        notifySuccess(`Opened "${loaded.name}"`);
      } catch (err) {
        notifyError(err instanceof Error ? err.message : 'Failed to open project.');
      }
    },
    [clearError, isPlaying, engine, notifySuccess, notifyError]
  );

  const renameProjectById = useCallback(
    async (id: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      if (id === project.id) {
        const updated = { ...project, name: trimmed, updatedAt: Date.now() };
        setProject(updated);
        await saveProjectToDb(updated);
      } else {
        const existing = await loadProjectFromDb(id);
        if (existing) {
          await saveProjectToDb({ ...existing, name: trimmed, updatedAt: Date.now() });
        }
      }
      setSavedProjects(await listProjectsFromDb());
      notifySuccess(`Renamed project to "${trimmed}"`);
    },
    [project, notifySuccess]
  );

  const duplicateProjectById = useCallback(
    async (id: string) => {
      const source = id === project.id ? project : await loadProjectFromDb(id);
      if (!source) return;
      const now = Date.now();
      const copy: StudioProject = {
        ...source,
        id: `proj_${now}`,
        name: `${source.name} (Copy)`,
        masterEffects: normalizeMasterEffects(source.masterEffects),
        tracks: source.tracks.map((t, idx) => ({
          ...t,
          id: `trk_${now}_${idx}`,
          channelData: t.channelData.map((ch) => new Float32Array(ch)),
          waveformPeaks: [...t.waveformPeaks],
          effects: { ...t.effects },
        })),
        createdAt: now,
        updatedAt: now,
      };
      await saveProjectToDb(copy);
      setSavedProjects(await listProjectsFromDb());
      notifySuccess(`Duplicated "${source.name}"`);
    },
    [project, notifySuccess]
  );

  const deleteProjectById = useCallback(
    async (id: string) => {
      await deleteProjectFromDb(id);
      const list = await listProjectsFromDb();
      setSavedProjects(list);
      if (id === project.id) {
        const fresh = createBlankProject(settings, 'Finesse Session 01');
        setProject(fresh);
        engine.applyMasterEffects(fresh.masterEffects, fresh.masterVolume);
        setSelectedTrackId(null);
      }
      notifySuccess('Deleted project');
    },
    [project.id, settings, engine, notifySuccess]
  );

  // Beat Library Actions
  const importBeatToLibrary = useCallback(
    async (file: File, folder = 'Uploaded Beats', bpm = project.bpm): Promise<BeatLibraryItem> => {
      const decoded = await engine.decodeAudioFile(file);
      const cleanTitle = file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Untitled Beat';
      const beat: BeatLibraryItem = {
        id: `beat_${Date.now()}`,
        title: cleanTitle,
        producer: settings.artistName,
        folder,
        bpm,
        musicalKey: project.musicalKey,
        scale: project.scale,
        sampleRate: decoded.sampleRate,
        durationSec: decoded.durationSec,
        channelData: decoded.channels,
        waveformPeaks: decoded.waveformPeaks,
        favorite: false,
        createdAt: Date.now(),
      };
      await saveBeatToDb(beat);
      setBeats(await listBeatsFromDb());
      pushNotification('Beat Imported', `"${cleanTitle}" added to Beat Library.`, 'audio');
      notifySuccess(`Added "${cleanTitle}" to Beat Library`);
      return beat;
    },
    [engine, project.bpm, project.musicalKey, project.scale, settings.artistName, pushNotification, notifySuccess]
  );

  const generateBeatToLibrary = useCallback(
    async (style: 'trap' | 'melodic' | 'drill', folder = 'Studio Originals'): Promise<BeatLibraryItem> => {
      setIsGeneratingBeat(true);
      try {
        await engine.ensureContext();
        const sr = engine.getSampleRate();
        const channels = await renderProceduralBeatBuffer(sr, project.bpm, 8, style);
        const beat: BeatLibraryItem = {
          id: `beat_${Date.now()}`,
          title: `FK ${style.charAt(0).toUpperCase() + style.slice(1)} Pack (${project.bpm} BPM)`,
          producer: 'FINESSE KINGS',
          folder,
          bpm: project.bpm,
          musicalKey: project.musicalKey,
          scale: project.scale,
          sampleRate: sr,
          durationSec: channels[0].length / sr,
          channelData: channels,
          waveformPeaks: computeWaveformPeaks(channels, 160),
          favorite: false,
          createdAt: Date.now(),
        };
        await saveBeatToDb(beat);
        setBeats(await listBeatsFromDb());
        notifySuccess(`Generated "${beat.title}"`);
        return beat;
      } finally {
        setIsGeneratingBeat(false);
      }
    },
    [engine, project.bpm, project.musicalKey, project.scale, notifySuccess]
  );

  const addBeatToProject = useCallback(
    (beat: BeatLibraryItem, createNew = false) => {
      const beatTrack: StudioTrack = {
        id: `trk_${Date.now()}`,
        name: beat.title,
        kind: 'beat',
        color: 'gold',
        volume: 0.85,
        pan: 0,
        muted: false,
        solo: false,
        armed: false,
        offsetMs: 0,
        trimStartSec: 0,
        trimEndSec: beat.durationSec,
        presetId: null,
        effects: { ...DEFAULT_VOCAL_CHAIN },
        sampleRate: beat.sampleRate,
        durationSec: beat.durationSec,
        channelData: beat.channelData.map((ch) => new Float32Array(ch)),
        waveformPeaks: [...beat.waveformPeaks],
        createdAt: Date.now(),
      };

      if (createNew) {
        const now = Date.now();
        const fresh: StudioProject = {
          id: `proj_${now}`,
          name: `${beat.title} Song`,
          bpm: beat.bpm,
          timeSignature: '4/4',
          snapMode: 'beat',
          musicalKey: beat.musicalKey,
          scale: beat.scale,
          masterVolume: 1.0,
          masterEffects: { ...DEFAULT_MASTER_EFFECTS },
          loopEnabled: false,
          loopStartSec: 0,
          loopEndSec: Math.max(8, Math.ceil(beat.durationSec)),
          latencyCompensationMs: settings.defaultLatencyCompensationMs,
          thumbnailAccent: 'gold',
          tracks: [beatTrack],
          createdAt: now,
          updatedAt: now,
        };
        undoStackRef.current = [];
        redoStackRef.current = [];
        setCanUndo(false);
        setCanRedo(false);
        setProject(fresh);
        engine.applyMasterEffects(fresh.masterEffects, fresh.masterVolume);
        setSelectedTrackId(beatTrack.id);
        persistIfAutoSave(fresh);
        notifySuccess(`Started new song with "${beat.title}"`);
      } else {
        commitProjectChange((p) => ({
          ...p,
          bpm: beat.bpm,
          tracks: [beatTrack, ...p.tracks],
          updatedAt: Date.now(),
        }));
        setSelectedTrackId(beatTrack.id);
        notifySuccess(`Added "${beat.title}" to "${project.name}"`);
      }
    },
    [settings.defaultLatencyCompensationMs, engine, persistIfAutoSave, commitProjectChange, project.name, notifySuccess]
  );

  const updateBeatMeta = useCallback(
    async (
      id: string,
      patch: Partial<Pick<BeatLibraryItem, 'title' | 'producer' | 'folder' | 'bpm' | 'favorite'>>
    ) => {
      const found = beats.find((b) => b.id === id);
      if (!found) return;
      const updated = { ...found, ...patch };
      await saveBeatToDb(updated);
      setBeats(await listBeatsFromDb());
    },
    [beats]
  );

  const deleteBeatById = useCallback(
    async (id: string) => {
      if (previewingBeatId === id) stopBeatPreview();
      await deleteBeatFromDb(id);
      setBeats(await listBeatsFromDb());
      notifySuccess('Removed beat from library');
    },
    [previewingBeatId, stopBeatPreview, notifySuccess]
  );

  const updateSettings = useCallback(async (patch: Partial<StudioSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveStudioSettings(next).catch(() => undefined);
      if (typeof patch.studioRawMicDefault === 'boolean') {
        setStudioRawMode(patch.studioRawMicDefault);
      }
      if (typeof patch.countdownSeconds === 'number') {
        setCountInEnabled(patch.countdownSeconds > 0);
      }
      return next;
    });
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => {
      const next = prev.map((n) => ({ ...n, read: true }));
      saveNotifications(next).catch(() => undefined);
      return next;
    });
  }, []);

  const resumeInterruptedAudio = useCallback(async () => {
    try {
      await engine.ensureContext();
      notifySuccess('Audio engine resumed');
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Could not resume audio.');
    }
  }, [engine, notifySuccess, notifyError]);

  return (
    <StudioContext.Provider
      value={{
        engine,
        project,
        savedProjects,
        selectedTrackId,
        selectedTrack,
        effects,
        activePresetId,
        allPresets,
        customPresets,
        favoritePresetIds,
        beats,
        previewingBeatId,
        settings,
        notifications,
        isMicActive,
        isMonitoring,
        studioRawMode,
        isRecording,
        isRecordingPaused,
        countdownRemaining,
        recordProcessed,
        recordingSeconds,
        liveRecordingPeaks,
        isPlaying,
        playbackPosSec,
        metronomeEnabled,
        metronomeVolume,
        countInEnabled,
        audioCtxState,
        workletSupported,
        capabilities,
        audioFallbackNotice,
        devices,
        selectedDeviceId,
        hasBluetoothWarning,
        telemetry,
        lastCompressedExport,
        lastTakePreviewUrl,
        isBakingTrack,
        isExportingProcessed,
        isRenderingBounce,
        isGeneratingBeat,
        exportProgress,
        canUndo,
        canRedo,
        hasUnsavedChanges,
        bannerError,
        bannerSuccess,
        clearError,
        notifySuccess,
        notifyError,
        setSelectedTrackId,
        selectTrack,
        toggleMic,
        toggleMonitor,
        toggleStudioRawMode,
        selectDevice,
        setRecordProcessed,
        toggleRecord,
        pauseResumeRecord,
        playPause,
        stopTransport,
        seekPlayback,
        toggleMetronome,
        setMetronomeVolume,
        toggleCountIn,
        toggleLoop,
        setLoopBounds,
        updateEffects,
        setKey,
        setScale,
        applyPreset,
        toggleFavoritePreset,
        saveCustomPreset,
        renamePreset,
        deleteCustomPreset,
        bakePitchToSelectedTrack,
        exportProcessedVocalWav,
        updateProjectMeta,
        updateMasterEffects,
        createEmptyTrack,
        armTrack,
        updateTrack,
        recomputeTrackTrim,
        splitTrackClip,
        duplicateClipOnTimeline,
        duplicateTrack,
        deleteTrack,
        pushUndoCheckpoint,
        undo,
        redo,
        importAudioFileToProject,
        generateStudioBeatToProject,
        exportSelectedTrackWav,
        exportLastCompressed,
        bounceMixWav,
        startMixExport,
        clearExportState,
        saveCurrentProject,
        createNewProject,
        loadProjectById,
        renameProjectById,
        duplicateProjectById,
        deleteProjectById,
        importBeatToLibrary,
        generateBeatToLibrary,
        togglePreviewBeat,
        stopBeatPreview,
        addBeatToProject,
        updateBeatMeta,
        deleteBeatById,
        updateSettings,
        markAllNotificationsRead,
        pushNotification,
        resumeInterruptedAudio,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
};

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider');
  return ctx;
}
