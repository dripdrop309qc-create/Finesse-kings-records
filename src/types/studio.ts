export type MusicalKey =
  | 'C'
  | 'C#'
  | 'D'
  | 'D#'
  | 'E'
  | 'F'
  | 'F#'
  | 'G'
  | 'G#'
  | 'A'
  | 'A#'
  | 'B';

export type MusicalScale =
  | 'Chromatic'
  | 'Major'
  | 'Minor'
  | 'Dorian'
  | 'Phrygian'
  | 'Harmonic Minor'
  | 'Pentatonic Major'
  | 'Pentatonic Minor'
  | 'Blues';

export interface VocalEffectsChain {
  pitchEnabled: boolean;
  retuneSpeed: number; // 0 to 100
  correctionStrength: number; // 0 to 100
  humanize: number; // 0 to 100
  pitchShiftSemitones: number; // -12 to +12
  inputGain: number; // 0.2 to 2.5
  highPassHz: number; // 20 to 250 Hz
  lowPassHz: number; // 2500 to 20000 Hz
  lowGainDb: number; // -12 to +12 dB
  midFreqHz: number; // 400 to 5000 Hz
  midGainDb: number; // -12 to +12 dB
  highGainDb: number; // -12 to +12 dB
  compThresholdDb: number; // -45 to 0 dB
  compRatio: number; // 1 to 16
  compAttackMs: number; // 1 to 80 ms
  compReleaseMs: number; // 30 to 500 ms
  driveAmount: number; // 0 to 1 (distortion/saturation)
  chorusMix: number; // 0 to 0.7
  chorusRateHz: number; // 0.3 to 4.0 Hz
  chorusDepthMs: number; // 1 to 12 ms
  delayMix: number; // 0 to 0.75
  delayTimeMs: number; // 40 to 700 ms
  delayFeedback: number; // 0 to 0.75
  echoMix: number; // 0 to 0.75
  echoTimeMs: number; // 180 to 950 ms
  echoFeedback: number; // 0 to 0.75
  reverbMix: number; // 0 to 0.8
  reverbDecay: number; // 0.3 to 5.0 seconds
}

export interface VocalPreset {
  id: string;
  name: string;
  category: string;
  description: string;
  recommendedScale: MusicalScale;
  isCustom?: boolean;
  createdAt?: number;
  effects: VocalEffectsChain;
}

export interface PitchTelemetry {
  detectedFreq: number;
  targetFreq: number;
  detectedMidi: number;
  targetMidi: number;
  detectedNote: string;
  targetNote: string;
  centsOff: number;
  confidence: number;
  pitchRatio: number;
  active: boolean;
}

export type TrackKind = 'vocal' | 'beat';
export type TrackColor = 'gold' | 'purple' | 'emerald' | 'cyan' | 'rose' | 'silver';
export type TimeSignature = '4/4' | '3/4' | '6/8' | '2/4';
export type GridSnapMode = 'bar' | 'beat' | 'half-beat' | 'off';
export type ExportAudioFormat = 'wav-16' | 'wav-24' | 'compressed';

export interface MasterEffectsChain {
  highPassHz: number; // 20 to 100 Hz
  lowWarmthDb: number; // -6 to +6 dB
  airPresenceDb: number; // -6 to +6 dB
  glueThresholdDb: number; // -30 to 0 dB
  glueRatio: number; // 1 to 8
  tapeDrive: number; // 0 to 0.5
  limiterCeilingDb: number; // -6 to -0.3 dB
}

export interface ExportProgressState {
  active: boolean;
  percent: number;
  stage: string;
  format: ExportAudioFormat;
  readyBlob: Blob | null;
  readyUrl: string | null;
  filename: string;
  mimeType: string;
  durationSec: number;
  byteSize: number;
}

export interface StudioTrack {
  id: string;
  name: string;
  kind: TrackKind;
  color: TrackColor;
  volume: number; // 0 to 1.5
  pan: number; // -1 to 1
  muted: boolean;
  solo: boolean;
  armed?: boolean;
  offsetMs: number; // timeline start position in ms (>= 0 or latency compensated)
  trimStartSec?: number; // non-destructive clip start inside channelData
  trimEndSec?: number; // non-destructive clip end inside channelData
  presetId: string | null;
  effects: VocalEffectsChain;
  sampleRate: number;
  durationSec: number;
  channelData: Float32Array[];
  waveformPeaks: number[];
  createdAt: number;
}

export interface StudioProject {
  id: string;
  name: string;
  bpm: number;
  timeSignature?: TimeSignature;
  snapMode?: GridSnapMode;
  musicalKey: MusicalKey;
  scale: MusicalScale;
  masterVolume: number;
  masterEffects?: MasterEffectsChain;
  loopEnabled?: boolean;
  loopStartSec?: number;
  loopEndSec?: number;
  latencyCompensationMs: number;
  thumbnailAccent?: 'gold' | 'purple' | 'silver';
  tracks: StudioTrack[];
  createdAt: number;
  updatedAt: number;
}

export interface StudioProjectSummary {
  id: string;
  name: string;
  bpm: number;
  musicalKey: MusicalKey;
  scale: MusicalScale;
  trackCount: number;
  totalDurationSec: number;
  thumbnailAccent: 'gold' | 'purple' | 'silver';
  waveformPreview: number[];
  updatedAt: number;
}

export interface BeatLibraryItem {
  id: string;
  title: string;
  producer: string;
  folder: string;
  bpm: number;
  musicalKey: MusicalKey;
  scale: MusicalScale;
  sampleRate: number;
  durationSec: number;
  channelData: Float32Array[];
  waveformPeaks: number[];
  favorite: boolean;
  createdAt: number;
}

export interface StudioSettings {
  artistName: string;
  studioTag: string;
  avatarColor: 'gold' | 'purple' | 'silver';
  defaultBpm: number;
  defaultKey: MusicalKey;
  defaultScale: MusicalScale;
  autoSaveEnabled: boolean;
  countdownSeconds: 0 | 3 | 4;
  studioRawMicDefault: boolean;
  defaultLatencyCompensationMs: number;
  preferredExportFormat: 'wav' | 'native';
  accentTheme: 'gold-purple' | 'royal-purple' | 'platinum-gold';
  metronomeClickOnCountdown: boolean;
}

export interface StudioNotification {
  id: string;
  title: string;
  detail: string;
  category: 'studio' | 'project' | 'ai' | 'audio';
  timestamp: number;
  read: boolean;
}

export interface AudioMeterSnapshot {
  inputPeakDb: number;
  outputPeakDb: number;
  compReductionDb: number;
  timeDomain: Uint8Array;
  frequencyBins: Uint8Array;
}

export interface AudioDeviceInfo {
  deviceId: string;
  label: string;
  kind: MediaDeviceKind;
  isBluetoothLikely: boolean;
}

export interface AudioEngineCapabilities {
  isSecureContext: boolean;
  webAudioSupported: boolean;
  getUserMediaSupported: boolean;
  mediaRecorderSupported: boolean;
  mediaRecorderPauseSupported: boolean;
  mediaStreamDestSupported: boolean;
  audioWorkletSupported: boolean;
  supportedMimeType: string;
  fallbackNotes: string[];
}

export interface AIMixingBreakdownItem {
  stage: string;
  setting: string;
  reason: string;
}

export interface AIProducerRecommendation {
  headline: string;
  suggestedPresetName: string;
  presetCategory: string;
  explanation: string;
  recommendedKey: MusicalKey;
  recommendedScale: MusicalScale;
  keyScaleReason: string;
  recommendedChain: Partial<VocalEffectsChain>;
  mixingBreakdown: AIMixingBreakdownItem[];
  recordingImprovements: string[];
  arrangementTips: string[];
}

export interface AISongIdea {
  title: string;
  concept: string;
  mood: string;
}

export interface AILyricsResult {
  songIdeas: AISongIdea[];
  hook: string[];
  rhymeSuggestions: string[];
  verseBars: string[];
  songStructure: string[];
  flowAndCadence: string;
  adlibs: string[];
  deliveryNotes: string;
  recordingAdvice: string[];
}

export interface VideoScenePlan {
  id: string;
  sceneNumber: number;
  timeRange: string;
  location: string;
  cameraShot: string;
  lightingPalette: string;
  actionNotes: string;
  visualPrompt: string;
  generatedClipUrl?: string;
}

export interface MusicVideoConcept {
  title: string;
  logline: string;
  visualStyle: string;
  colorGrade: string;
  scenes: VideoScenePlan[];
}
