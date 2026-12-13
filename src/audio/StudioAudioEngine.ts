import {
  detectPitchYINFrame,
  keyToRootIndex,
  midiToNoteLabel,
  quantizeMidiToScale,
  SCALE_INTERVALS,
} from './musicTheory';
import {
  DEFAULT_MASTER_EFFECTS,
  DEFAULT_VOCAL_CHAIN,
  getTrackClipWindow,
  normalizeMasterEffects,
  normalizeVocalChain,
} from './presets';
import {
  computeWaveformPeaks,
  createReverbImpulse,
  encodeAudioBufferToWav,
  encodeChannelDataToWav,
  makeWarmthCurve,
} from './wavEncoder';
import type {
  AudioDeviceInfo,
  AudioEngineCapabilities,
  AudioMeterSnapshot,
  MasterEffectsChain,
  MusicalKey,
  MusicalScale,
  PitchTelemetry,
  StudioTrack,
  TimeSignature,
  VocalEffectsChain,
} from '../types/studio';

export interface RecordingResult {
  channels: Float32Array[];
  sampleRate: number;
  durationSec: number;
  waveformPeaks: number[];
  compressedBlob?: Blob;
  compressedMimeType?: string;
  recordingFallbackNote?: string;
}

export interface PlaybackTrackHandle {
  trackId: string;
  source: AudioBufferSourceNode;
  gainNode: GainNode;
  panNode: StereoPannerNode;
  pitchNode?: AudioWorkletNode;
  inputGainNode?: GainNode;
  hpf?: BiquadFilterNode;
  lpf?: BiquadFilterNode;
  lowShelf?: BiquadFilterNode;
  midPeak?: BiquadFilterNode;
  highShelf?: BiquadFilterNode;
  shaper?: WaveShaperNode;
  comp?: DynamicsCompressorNode;
  chorusDelay?: DelayNode;
  chorusLfo?: OscillatorNode;
  chorusDepth?: GainNode;
  chorusWet?: GainNode;
  delayNode?: DelayNode;
  delayFeedback?: GainNode;
  delayTone?: BiquadFilterNode;
  delayWet?: GainNode;
  echoNode?: DelayNode;
  echoFeedback?: GainNode;
  echoTone?: BiquadFilterNode;
  echoWet?: GainNode;
  convolver?: ConvolverNode;
  reverbWet?: GainNode;
}

export class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private workletReady = false;
  private workletSupported = true;
  private mediaStreamDestSupported = true;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;

  // Live Input FX Graph Nodes
  private liveInputGain: GainNode | null = null;
  private livePitchWorklet: AudioWorkletNode | null = null;
  private liveHpf: BiquadFilterNode | null = null;
  private liveLpf: BiquadFilterNode | null = null;
  private liveLowShelf: BiquadFilterNode | null = null;
  private liveMidPeak: BiquadFilterNode | null = null;
  private liveHighShelf: BiquadFilterNode | null = null;
  private liveShaper: WaveShaperNode | null = null;
  private liveComp: DynamicsCompressorNode | null = null;
  private liveDryGain: GainNode | null = null;
  private liveChorusDelay: DelayNode | null = null;
  private liveChorusLfo: OscillatorNode | null = null;
  private liveChorusDepth: GainNode | null = null;
  private liveChorusWet: GainNode | null = null;
  private liveDelay: DelayNode | null = null;
  private liveDelayFeedback: GainNode | null = null;
  private liveDelayTone: BiquadFilterNode | null = null;
  private liveDelayWet: GainNode | null = null;
  private liveEcho: DelayNode | null = null;
  private liveEchoFeedback: GainNode | null = null;
  private liveEchoTone: BiquadFilterNode | null = null;
  private liveEchoWet: GainNode | null = null;
  private liveConvolver: ConvolverNode | null = null;
  private liveReverbWet: GainNode | null = null;
  private liveFxBus: GainNode | null = null;
  private liveMonitorGain: GainNode | null = null;

  // Meters, Master Bus & Analysers
  private inputAnalyser: AnalyserNode | null = null;
  private outputFxAnalyser: AnalyserNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private masterBusInput: GainNode | null = null;
  private masterHpf: BiquadFilterNode | null = null;
  private masterLowShelf: BiquadFilterNode | null = null;
  private masterHighShelf: BiquadFilterNode | null = null;
  private masterShaper: WaveShaperNode | null = null;
  private masterGlueComp: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private currentMasterFx: MasterEffectsChain = { ...DEFAULT_MASTER_EFFECTS };
  private currentMasterVolume = 1.0;
  private fallbackYinTimer: number | null = null;
  private fallbackYinBuf = new Float32Array(2048);

  // Metronome Scheduler
  private metronomeRunning = false;
  private metronomeTimer: number | null = null;
  private metronomeNextTime = 0;
  private metronomeBeatIdx = 0;
  private metronomeBpm = 132;
  private metronomeTimeSig: TimeSignature = '4/4';
  private metronomeGainVal = 0.55;

  // Recording Capture (Dual: PCM Float32 + MediaRecorder)
  private recordDest: MediaStreamAudioDestinationNode | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private mediaChunks: Blob[] = [];
  private pcmLeftChunks: Float32Array[] = [];
  private pcmRightChunks: Float32Array[] = [];
  private livePeaks: number[] = [];
  private recordedSampleCount = 0;
  private scriptCaptureNode: ScriptProcessorNode | null = null;
  private silentCaptureGain: GainNode | null = null;
  private isRecordingFlag = false;
  private isRecordingPausedFlag = false;
  private mediaRecorderPauseFailed = false;
  private recordProcessedFlag = true;
  private supportedMimeType = '';
  private activeRecordingFallbackNote: string | undefined = undefined;

  // Multitrack Playback & Loop Transport
  private activePlaybackHandles: Map<string, PlaybackTrackHandle> = new Map();
  private isPlayingFlag = false;
  private playStartContextTime = 0;
  private playStartOffsetSec = 0;
  private playbackEndTimer: number | null = null;
  private playbackLoopTimer: number | null = null;
  private loopConfig: { enabled: boolean; startSec: number; endSec: number } = {
    enabled: false,
    startSec: 0,
    endSec: 8,
  };
  private onPlaybackEndedCb?: () => void;
  private currentTracksRef: StudioTrack[] = [];

  // Current Settings
  private currentChain: VocalEffectsChain = { ...DEFAULT_VOCAL_CHAIN };
  private currentKey: MusicalKey = 'C';
  private currentScale: MusicalScale = 'Minor';
  private monitoringEnabled = false;
  private lastReverbDecay = DEFAULT_VOCAL_CHAIN.reverbDecay;

  // Callbacks
  private onStateChangeCb?: (state: AudioContextState | 'interrupted') => void;
  private onPitchTelemetryCb?: (telemetry: PitchTelemetry) => void;
  private onDevicesChangedCb?: (devices: AudioDeviceInfo[]) => void;

  private timeDomainBuf = new Uint8Array(256);
  private freqBuf = new Uint8Array(128);
  private inputTimeBuf = new Float32Array(256);
  private outputTimeBuf = new Float32Array(256);

  constructor(callbacks?: {
    onStateChange?: (state: AudioContextState | 'interrupted') => void;
    onPitchTelemetry?: (telemetry: PitchTelemetry) => void;
    onDevicesChanged?: (devices: AudioDeviceInfo[]) => void;
  }) {
    this.onStateChangeCb = callbacks?.onStateChange;
    this.onPitchTelemetryCb = callbacks?.onPitchTelemetry;
    this.onDevicesChangedCb = callbacks?.onDevicesChanged;

    if (typeof window !== 'undefined') {
      if (navigator.mediaDevices?.addEventListener) {
        navigator.mediaDevices.addEventListener('devicechange', () => {
          void this.refreshAudioDevices();
        });
      }
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && this.ctx) {
            this.onStateChangeCb?.(this.ctx.state as AudioContextState | 'interrupted');
          }
        });
      }
    }
  }

  public getContext(): AudioContext | null {
    return this.ctx;
  }

  public getSampleRate(): number {
    return this.ctx?.sampleRate ?? 48000;
  }

  public isRecording(): boolean {
    return this.isRecordingFlag;
  }

  public isRecordingPaused(): boolean {
    return this.isRecordingPausedFlag;
  }

  public getRecordedDurationSec(): number {
    const sr = this.getSampleRate();
    if (this.recordedSampleCount > 0) {
      return this.recordedSampleCount / sr;
    }
    return 0;
  }

  public getLiveRecordingPeaks(): number[] {
    if (this.livePeaks.length <= 96) {
      return [...this.livePeaks];
    }
    // Downsample cleanly to 96 bars representing the full take so far
    const out: number[] = [];
    const step = this.livePeaks.length / 96;
    for (let i = 0; i < 96; i++) {
      const start = Math.floor(i * step);
      const end = Math.max(start + 1, Math.floor((i + 1) * step));
      let peak = 0;
      for (let j = start; j < end && j < this.livePeaks.length; j++) {
        if (this.livePeaks[j] > peak) peak = this.livePeaks[j];
      }
      out.push(peak);
    }
    return out;
  }

  public getSupportedRecordMimeType(): string {
    if (this.supportedMimeType) return this.supportedMimeType;
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
      return '';
    }
    const candidates = [
      'audio/mp4;codecs=mp4a.40.2',
      'audio/mp4',
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
    ];
    for (const mime of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(mime)) {
          this.supportedMimeType = mime;
          return mime;
        }
      } catch {
        // ignore invalid mime checks
      }
    }
    return '';
  }

  public isAudioWorkletSupported(): boolean {
    return this.workletSupported;
  }

  public getCapabilities(): AudioEngineCapabilities {
    const isSecureContext = typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true;
    const webAudioSupported =
      typeof window !== 'undefined' &&
      Boolean(
        window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      );
    const getUserMediaSupported =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    const mediaRecorderSupported = typeof MediaRecorder !== 'undefined';
    const mediaRecorderPauseSupported =
      mediaRecorderSupported &&
      typeof MediaRecorder.prototype.pause === 'function' &&
      typeof MediaRecorder.prototype.resume === 'function';

    const ctxProto =
      typeof window !== 'undefined'
        ? window.AudioContext?.prototype ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext?.prototype
        : undefined;
    const audioWorkletSupported =
      this.ctx ? this.workletSupported : Boolean(ctxProto && 'audioWorklet' in ctxProto);
    const mediaStreamDestSupported = this.ctx
      ? this.mediaStreamDestSupported
      : Boolean(ctxProto && 'createMediaStreamDestination' in ctxProto);
    const supportedMimeType = this.getSupportedRecordMimeType();

    const fallbackNotes: string[] = [];
    if (!isSecureContext) {
      fallbackNotes.push(
        'Insecure HTTP origin detected — iPhone Safari blocks microphone access unless served over HTTPS.'
      );
    }
    if (!getUserMediaSupported) {
      fallbackNotes.push(
        'Microphone capture (getUserMedia) is unavailable here — you can still import audio files from Files.'
      );
    }
    if (!mediaRecorderSupported) {
      fallbackNotes.push(
        'Native MediaRecorder is unsupported on this browser — studio uses Web Audio PCM capture with lossless WAV export.'
      );
    } else if (!mediaRecorderPauseSupported) {
      fallbackNotes.push(
        'MediaRecorder.pause() is unsupported on this browser — pause/resume uses sample-accurate PCM WAV capture fallback.'
      );
    }
    if (!mediaStreamDestSupported) {
      fallbackNotes.push(
        'MediaStreamAudioDestinationNode is unsupported — processed vocal takes record via Web Audio PCM and export as WAV.'
      );
    }
    if (!audioWorkletSupported) {
      fallbackNotes.push(
        'Live AudioWorklet tuning is unsupported here — live EQ/Compressor/Reverb/Delay stays active and offline Pitch Bake works on recorded vocals.'
      );
    }

    return {
      isSecureContext,
      webAudioSupported,
      getUserMediaSupported,
      mediaRecorderSupported,
      mediaRecorderPauseSupported,
      mediaStreamDestSupported,
      audioWorkletSupported,
      supportedMimeType,
      fallbackNotes,
    };
  }

  private getOrCreateContextSync(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        throw new Error('Web Audio API is not supported on this browser.');
      }
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.ctx.onstatechange = () => {
        if (this.ctx) {
          this.onStateChangeCb?.(this.ctx.state as AudioContextState | 'interrupted');
        }
      };

      this.masterBusInput = this.ctx.createGain();
      this.masterBusInput.gain.value = 1.0;

      this.masterHpf = this.ctx.createBiquadFilter();
      this.masterHpf.type = 'highpass';
      this.masterHpf.frequency.value = this.currentMasterFx.highPassHz;

      this.masterLowShelf = this.ctx.createBiquadFilter();
      this.masterLowShelf.type = 'lowshelf';
      this.masterLowShelf.frequency.value = 110;
      this.masterLowShelf.gain.value = this.currentMasterFx.lowWarmthDb;

      this.masterHighShelf = this.ctx.createBiquadFilter();
      this.masterHighShelf.type = 'highshelf';
      this.masterHighShelf.frequency.value = 9000;
      this.masterHighShelf.gain.value = this.currentMasterFx.airPresenceDb;

      this.masterShaper = this.ctx.createWaveShaper();
      this.masterShaper.curve = makeWarmthCurve(this.currentMasterFx.tapeDrive);
      this.masterShaper.oversample = '2x';

      this.masterGlueComp = this.ctx.createDynamicsCompressor();
      this.masterGlueComp.threshold.value = this.currentMasterFx.glueThresholdDb;
      this.masterGlueComp.ratio.value = Math.max(1, this.currentMasterFx.glueRatio);
      this.masterGlueComp.attack.value = 0.01;
      this.masterGlueComp.release.value = 0.14;
      this.masterGlueComp.knee.value = 8;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.currentMasterVolume;

      this.masterLimiter = this.ctx.createDynamicsCompressor();
      this.masterLimiter.threshold.value = this.currentMasterFx.limiterCeilingDb;
      this.masterLimiter.ratio.value = 16;
      this.masterLimiter.attack.value = 0.0015;
      this.masterLimiter.release.value = 0.06;
      this.masterLimiter.knee.value = 1.5;

      this.masterAnalyser = this.ctx.createAnalyser();
      this.masterAnalyser.fftSize = 256;
      this.masterAnalyser.smoothingTimeConstant = 0.78;

      this.masterBusInput.connect(this.masterHpf);
      this.masterHpf.connect(this.masterLowShelf);
      this.masterLowShelf.connect(this.masterHighShelf);
      this.masterHighShelf.connect(this.masterShaper);
      this.masterShaper.connect(this.masterGlueComp);
      this.masterGlueComp.connect(this.masterGain);
      this.masterGain.connect(this.masterLimiter);
      this.masterLimiter.connect(this.masterAnalyser);
      this.masterAnalyser.connect(this.ctx.destination);

      this.mediaStreamDestSupported = typeof this.ctx.createMediaStreamDestination === 'function';
      this.workletSupported = Boolean(this.ctx.audioWorklet);
    }
    return this.ctx;
  }

  private async ensureWorkletLoaded(ctx: AudioContext): Promise<void> {
    if (this.workletReady) return;
    if (ctx.audioWorklet) {
      try {
        await ctx.audioWorklet.addModule('/worklets/pitch-shifter-processor.js');
        this.workletReady = true;
        this.workletSupported = true;
      } catch (err) {
        console.warn('AudioWorklet failed to load, falling back to native nodes:', err);
        this.workletReady = false;
        this.workletSupported = false;
      }
    } else {
      this.workletReady = false;
      this.workletSupported = false;
    }
  }

  public async ensureContext(): Promise<AudioContext> {
    const ctx = this.getOrCreateContextSync();
    await this.ensureWorkletLoaded(ctx);
    if (ctx.state !== 'running') {
      try {
        await ctx.resume();
      } catch {
        // iOS Safari may throw if called without user gesture
      }
    }
    this.onStateChangeCb?.(ctx.state as AudioContextState | 'interrupted');
    return ctx;
  }

  public async refreshAudioDevices(): Promise<AudioDeviceInfo[]> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return [];
    }
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const formatted: AudioDeviceInfo[] = list
        .filter((d) => d.kind === 'audioinput' || d.kind === 'audiooutput')
        .map((d, idx) => {
          const label = d.label || `${d.kind === 'audioinput' ? 'Microphone' : 'Output'} ${idx + 1}`;
          const lower = label.toLowerCase();
          const isBluetoothLikely =
            lower.includes('airpods') ||
            lower.includes('bluetooth') ||
            lower.includes('beats') ||
            lower.includes('hands-free') ||
            lower.includes('headset');
          return {
            deviceId: d.deviceId,
            label,
            kind: d.kind,
            isBluetoothLikely,
          };
        });
      this.onDevicesChangedCb?.(formatted);
      return formatted;
    } catch {
      return [];
    }
  }

  public async enableMicrophone(options: {
    studioRawMode: boolean;
    deviceId?: string;
  }): Promise<{
    sampleRate: number;
    workletActive: boolean;
    devices: AudioDeviceInfo[];
    fallbackNote?: string;
  }> {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      throw new Error('Microphone access requires HTTPS (or localhost). Open this app over HTTPS.');
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(
        'Microphone capture (getUserMedia) is unsupported in this browser. You can still import audio files.'
      );
    }

    // Create & unlock AudioContext synchronously inside user tap BEFORE any await,
    // so iOS Safari preserves gesture activation for both AudioContext & getUserMedia.
    const ctx = this.getOrCreateContextSync();
    if (ctx.state !== 'running') {
      void ctx.resume().catch(() => undefined);
    }
    this.disableMicrophone();

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: !options.studioRawMode,
      noiseSuppression: !options.studioRawMode,
      autoGainControl: !options.studioRawMode,
      channelCount: 1,
    };
    if (options.deviceId) {
      audioConstraints.deviceId = { exact: options.deviceId };
    }

    let fallbackNote: string | undefined;

    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: false,
      });
    } catch (err) {
      const e = err as DOMException;
      if (e?.name === 'OverconstrainedError' || e?.name === 'ConstraintNotSatisfiedError') {
        try {
          this.micStream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: false,
          });
          fallbackNote =
            'Selected mic constraints unavailable on this device — fell back to default iPhone/system microphone input.';
        } catch (fallbackErr) {
          const fe = fallbackErr as DOMException;
          throw new Error(fe?.message || 'Could not access fallback microphone.');
        }
      } else if (e?.name === 'NotAllowedError' || e?.name === 'PermissionDeniedError') {
        throw new Error(
          'Microphone permission denied. On iPhone Safari, tap "aA" in the address bar -> Website Settings -> Microphone -> Allow, or enable in iOS Settings > Safari > Microphone.'
        );
      } else if (e?.name === 'NotFoundError' || e?.name === 'DevicesNotFoundError') {
        throw new Error('No microphone input found. Check your iPhone mic or audio interface.');
      } else if (e?.name === 'NotReadableError' || e?.name === 'AbortError') {
        throw new Error(
          'Microphone is busy in another app (e.g., call or Voice Memos). Close other audio apps and tap Enable Mic again.'
        );
      } else {
        throw new Error(e?.message || 'Could not access microphone.');
      }
    }

    // Load AudioWorklet & resume AudioContext again AFTER getUserMedia permission prompt,
    // because iOS Safari interrupts/suspends AudioContext while the mic dialog is displayed.
    await this.ensureWorkletLoaded(ctx);
    if (ctx.state !== 'running') {
      try {
        await ctx.resume();
      } catch {
        // Ignore if user gesture expired; state callback reflects current status
      }
    }
    this.onStateChangeCb?.(ctx.state as AudioContextState | 'interrupted');

    // Handle iOS interruption on track end or hardware mute
    const audioTrack = this.micStream.getAudioTracks()[0];
    if (audioTrack) {
      audioTrack.onended = () => {
        this.onStateChangeCb?.('interrupted');
      };
      audioTrack.onmute = () => {
        this.onStateChangeCb?.('interrupted');
      };
      audioTrack.onunmute = () => {
        if (this.ctx) {
          this.onStateChangeCb?.(this.ctx.state as AudioContextState | 'interrupted');
        }
      };
    }

    this.buildLiveInputGraph(ctx);
    const devices = await this.refreshAudioDevices();

    return {
      sampleRate: ctx.sampleRate,
      workletActive: this.workletReady && Boolean(this.livePitchWorklet),
      devices,
      fallbackNote,
    };
  }

  public disableMicrophone() {
    if (this.isRecordingFlag) {
      this.stopRecording().catch(() => undefined);
    }
    this.disconnectLiveGraph();
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
  }

  private disconnectLiveGraph() {
    if (this.fallbackYinTimer !== null) {
      window.clearInterval(this.fallbackYinTimer);
      this.fallbackYinTimer = null;
    }
    try {
      this.liveChorusLfo?.stop();
    } catch {
      // ignore
    }
    const nodes: (AudioNode | null)[] = [
      this.micSource,
      this.liveInputGain,
      this.livePitchWorklet,
      this.liveHpf,
      this.liveLpf,
      this.liveLowShelf,
      this.liveMidPeak,
      this.liveHighShelf,
      this.liveShaper,
      this.liveComp,
      this.liveDryGain,
      this.liveChorusDelay,
      this.liveChorusLfo,
      this.liveChorusDepth,
      this.liveChorusWet,
      this.liveDelay,
      this.liveDelayFeedback,
      this.liveDelayTone,
      this.liveDelayWet,
      this.liveEcho,
      this.liveEchoFeedback,
      this.liveEchoTone,
      this.liveEchoWet,
      this.liveConvolver,
      this.liveReverbWet,
      this.liveFxBus,
      this.liveMonitorGain,
      this.inputAnalyser,
      this.outputFxAnalyser,
      this.recordDest,
      this.scriptCaptureNode,
      this.silentCaptureGain,
    ];
    for (const node of nodes) {
      try {
        node?.disconnect();
      } catch {
        // ignore
      }
    }
    this.micSource = null;
    this.livePitchWorklet = null;
    this.liveChorusLfo = null;
    this.outputFxAnalyser = null;
    this.scriptCaptureNode = null;
    this.silentCaptureGain = null;
    this.recordDest = null;
  }

  private buildLiveInputGraph(ctx: AudioContext) {
    if (!this.micStream || !this.masterGain) return;

    this.micSource = ctx.createMediaStreamSource(this.micStream);
    this.liveInputGain = ctx.createGain();

    this.inputAnalyser = ctx.createAnalyser();
    this.inputAnalyser.fftSize = 2048;
    this.inputAnalyser.smoothingTimeConstant = 0.72;

    this.outputFxAnalyser = ctx.createAnalyser();
    this.outputFxAnalyser.fftSize = 256;
    this.outputFxAnalyser.smoothingTimeConstant = 0.72;

    this.liveHpf = ctx.createBiquadFilter();
    this.liveHpf.type = 'highpass';

    this.liveLpf = ctx.createBiquadFilter();
    this.liveLpf.type = 'lowpass';

    this.liveLowShelf = ctx.createBiquadFilter();
    this.liveLowShelf.type = 'lowshelf';
    this.liveLowShelf.frequency.value = 140;

    this.liveMidPeak = ctx.createBiquadFilter();
    this.liveMidPeak.type = 'peaking';
    this.liveMidPeak.Q.value = 1.1;

    this.liveHighShelf = ctx.createBiquadFilter();
    this.liveHighShelf.type = 'highshelf';
    this.liveHighShelf.frequency.value = 8000;

    this.liveShaper = ctx.createWaveShaper();
    this.liveShaper.oversample = '2x';

    this.liveComp = ctx.createDynamicsCompressor();
    this.liveComp.knee.value = 6;

    this.liveDryGain = ctx.createGain();
    this.liveDryGain.gain.value = 1;

    // Modulated Chorus
    this.liveChorusDelay = ctx.createDelay(0.1);
    this.liveChorusDelay.delayTime.value = 0.018;
    this.liveChorusLfo = ctx.createOscillator();
    this.liveChorusLfo.type = 'sine';
    this.liveChorusLfo.frequency.value = 1.15;
    this.liveChorusDepth = ctx.createGain();
    this.liveChorusDepth.gain.value = 0.0045;
    this.liveChorusWet = ctx.createGain();
    this.liveChorusLfo.connect(this.liveChorusDepth);
    this.liveChorusDepth.connect(this.liveChorusDelay.delayTime);
    this.liveChorusLfo.start();

    // Tight Stereo Delay
    this.liveDelay = ctx.createDelay(1.5);
    this.liveDelayFeedback = ctx.createGain();
    this.liveDelayTone = ctx.createBiquadFilter();
    this.liveDelayTone.type = 'lowpass';
    this.liveDelayTone.frequency.value = 4200;
    this.liveDelayWet = ctx.createGain();

    // Bandpass Warm Tape Echo
    this.liveEcho = ctx.createDelay(1.8);
    this.liveEchoFeedback = ctx.createGain();
    this.liveEchoTone = ctx.createBiquadFilter();
    this.liveEchoTone.type = 'bandpass';
    this.liveEchoTone.frequency.value = 1800;
    this.liveEchoTone.Q.value = 0.7;
    this.liveEchoWet = ctx.createGain();

    // Convolution Reverb
    this.liveConvolver = ctx.createConvolver();
    this.liveConvolver.buffer = createReverbImpulse(ctx, this.currentChain.reverbDecay);
    this.lastReverbDecay = this.currentChain.reverbDecay;
    this.liveReverbWet = ctx.createGain();

    this.liveFxBus = ctx.createGain();
    this.liveFxBus.gain.value = 1.0;

    this.liveMonitorGain = ctx.createGain();
    this.liveMonitorGain.gain.value = this.monitoringEnabled ? 1.0 : 0.0;

    if (typeof ctx.createMediaStreamDestination === 'function') {
      try {
        this.recordDest = ctx.createMediaStreamDestination();
        this.mediaStreamDestSupported = true;
      } catch {
        this.recordDest = null;
        this.mediaStreamDestSupported = false;
      }
    } else {
      this.recordDest = null;
      this.mediaStreamDestSupported = false;
    }

    // Connect source -> inputGain -> inputAnalyser -> (PitchWorklet?) -> Filters -> EQ -> Drive -> Comp
    this.micSource.connect(this.liveInputGain);
    this.liveInputGain.connect(this.inputAnalyser);

    let afterPitchNode: AudioNode = this.liveInputGain;
    if (this.workletReady) {
      this.livePitchWorklet = new AudioWorkletNode(ctx, 'finesse-pitch-shifter', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      this.livePitchWorklet.port.onmessage = (e) => {
        if (e.data?.type === 'telemetry') {
          this.onPitchTelemetryCb?.(e.data.data);
        }
      };
      this.liveInputGain.connect(this.livePitchWorklet);
      afterPitchNode = this.livePitchWorklet;
    } else {
      // Fallback YIN Pitch Detection polling on AnalyserNode when AudioWorklet isn't supported
      this.fallbackYinTimer = window.setInterval(() => {
        if (!this.inputAnalyser || !this.ctx) return;
        this.inputAnalyser.getFloatTimeDomainData(this.fallbackYinBuf);
        const { freq, confidence } = detectPitchYINFrame(this.fallbackYinBuf, this.ctx.sampleRate);
        if (freq > 65 && freq < 950 && confidence > 0.55) {
          const detectedMidi = 69 + 12 * Math.log2(freq / 440);
          const snappedMidi = quantizeMidiToScale(detectedMidi, this.currentKey, this.currentScale);
          const correctedMidi =
            detectedMidi +
            (snappedMidi - detectedMidi) * (this.currentChain.correctionStrength / 100) +
            this.currentChain.pitchShiftSemitones;
          this.onPitchTelemetryCb?.({
            detectedFreq: freq,
            targetFreq: 440 * Math.pow(2, (correctedMidi - 69) / 12),
            detectedMidi,
            targetMidi: correctedMidi,
            detectedNote: midiToNoteLabel(detectedMidi),
            targetNote: midiToNoteLabel(correctedMidi),
            centsOff: (detectedMidi - Math.round(detectedMidi)) * 100,
            confidence,
            pitchRatio: Math.pow(2, (correctedMidi - detectedMidi) / 12),
            active: true,
          });
        } else {
          this.onPitchTelemetryCb?.({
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
          });
        }
      }, 45);
    }

    afterPitchNode.connect(this.liveHpf);
    this.liveHpf.connect(this.liveLpf);
    this.liveLpf.connect(this.liveLowShelf);
    this.liveLowShelf.connect(this.liveMidPeak);
    this.liveMidPeak.connect(this.liveHighShelf);
    this.liveHighShelf.connect(this.liveShaper);
    this.liveShaper.connect(this.liveComp);

    // Parallel Dry + Chorus + Delay + Echo + Reverb -> liveFxBus
    this.liveComp.connect(this.liveDryGain);
    this.liveDryGain.connect(this.liveFxBus);

    this.liveComp.connect(this.liveChorusDelay);
    this.liveChorusDelay.connect(this.liveChorusWet);
    this.liveChorusWet.connect(this.liveFxBus);

    this.liveComp.connect(this.liveDelay);
    this.liveDelay.connect(this.liveDelayTone);
    this.liveDelayTone.connect(this.liveDelayFeedback);
    this.liveDelayFeedback.connect(this.liveDelay);
    this.liveDelayTone.connect(this.liveDelayWet);
    this.liveDelayWet.connect(this.liveFxBus);

    this.liveComp.connect(this.liveEcho);
    this.liveEcho.connect(this.liveEchoTone);
    this.liveEchoTone.connect(this.liveEchoFeedback);
    this.liveEchoFeedback.connect(this.liveEcho);
    this.liveEchoTone.connect(this.liveEchoWet);
    this.liveEchoWet.connect(this.liveFxBus);

    this.liveComp.connect(this.liveConvolver);
    this.liveConvolver.connect(this.liveReverbWet);
    this.liveReverbWet.connect(this.liveFxBus);

    // Post-FX Output Meter & Monitor output
    this.liveFxBus.connect(this.outputFxAnalyser);
    this.liveFxBus.connect(this.liveMonitorGain);
    this.liveMonitorGain.connect(this.masterGain);

    this.applyEffectsChain(this.currentChain, this.currentKey, this.currentScale);
  }

  public setMonitoring(enabled: boolean) {
    this.monitoringEnabled = enabled;
    if (this.liveMonitorGain && this.ctx) {
      this.liveMonitorGain.gain.setTargetAtTime(enabled ? 1.0 : 0.0, this.ctx.currentTime, 0.015);
    }
  }

  public setMasterVolume(vol: number) {
    this.currentMasterVolume = Math.max(0, Math.min(1.5, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.currentMasterVolume,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  public applyMasterEffects(
    rawFx?: Partial<MasterEffectsChain> | null,
    masterVolume?: number
  ) {
    const fx = normalizeMasterEffects(rawFx ?? this.currentMasterFx);
    this.currentMasterFx = fx;
    if (typeof masterVolume === 'number') {
      this.currentMasterVolume = Math.max(0, Math.min(1.5, masterVolume));
    }
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.masterHpf) {
      this.masterHpf.frequency.setTargetAtTime(Math.max(20, Math.min(120, fx.highPassHz)), t, 0.02);
    }
    if (this.masterLowShelf) {
      this.masterLowShelf.gain.setTargetAtTime(fx.lowWarmthDb, t, 0.02);
    }
    if (this.masterHighShelf) {
      this.masterHighShelf.gain.setTargetAtTime(fx.airPresenceDb, t, 0.02);
    }
    if (this.masterShaper) {
      this.masterShaper.curve = makeWarmthCurve(fx.tapeDrive);
    }
    if (this.masterGlueComp) {
      this.masterGlueComp.threshold.setTargetAtTime(fx.glueThresholdDb, t, 0.02);
      this.masterGlueComp.ratio.setTargetAtTime(Math.max(1, fx.glueRatio), t, 0.02);
    }
    if (this.masterLimiter) {
      this.masterLimiter.threshold.setTargetAtTime(
        Math.max(-6, Math.min(-0.2, fx.limiterCeilingDb)),
        t,
        0.02
      );
    }
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.currentMasterVolume, t, 0.02);
    }
  }

  public setLoopConfig(enabled: boolean, startSec: number, endSec: number) {
    const safeStart = Math.max(0, startSec);
    const safeEnd = Math.max(safeStart + 0.5, endSec);
    this.loopConfig = {
      enabled,
      startSec: safeStart,
      endSec: safeEnd,
    };
  }

  private getMetronomeTiming(bpm: number, sig: TimeSignature): { stepSec: number; beatsPerBar: number } {
    const safeBpm = Math.max(50, Math.min(220, bpm));
    if (sig === '6/8') {
      return { stepSec: 30 / safeBpm, beatsPerBar: 6 };
    }
    if (sig === '3/4') {
      return { stepSec: 60 / safeBpm, beatsPerBar: 3 };
    }
    if (sig === '2/4') {
      return { stepSec: 60 / safeBpm, beatsPerBar: 2 };
    }
    return { stepSec: 60 / safeBpm, beatsPerBar: 4 };
  }

  private scheduleMetronomeClickAt(ctxTime: number, accented: boolean, volume: number) {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accented ? 1320 : 880, ctxTime);
    const peak = Math.max(0.02, Math.min(0.85, volume * (accented ? 0.45 : 0.3)));
    gain.gain.setValueAtTime(0.0001, ctxTime);
    gain.gain.linearRampToValueAtTime(peak, ctxTime + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctxTime + 0.06);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(ctxTime);
    osc.stop(ctxTime + 0.068);
  }

  public async playSingleClick(accent: boolean, volume = 0.45): Promise<void> {
    const ctx = await this.ensureContext();
    this.scheduleMetronomeClickAt(ctx.currentTime + 0.01, accent, volume);
  }

  public isMetronomeRunning(): boolean {
    return this.metronomeRunning;
  }

  public async startMetronome(
    bpm: number,
    timeSignature: TimeSignature,
    volume = 0.55,
    offsetSec = 0
  ): Promise<void> {
    const ctx = await this.ensureContext();
    this.stopMetronome();
    this.metronomeBpm = bpm;
    this.metronomeTimeSig = timeSignature;
    this.metronomeGainVal = volume;
    const { stepSec } = this.getMetronomeTiming(bpm, timeSignature);
    this.metronomeBeatIdx = Math.max(0, Math.round(offsetSec / stepSec));
    this.metronomeNextTime = ctx.currentTime + 0.04;
    this.metronomeRunning = true;

    const tick = () => {
      if (!this.metronomeRunning || !this.ctx) return;
      const timing = this.getMetronomeTiming(this.metronomeBpm, this.metronomeTimeSig);
      while (this.metronomeNextTime < this.ctx.currentTime + 0.14) {
        const accented = this.metronomeBeatIdx % timing.beatsPerBar === 0;
        this.scheduleMetronomeClickAt(this.metronomeNextTime, accented, this.metronomeGainVal);
        this.metronomeNextTime += timing.stepSec;
        this.metronomeBeatIdx += 1;
      }
    };

    tick();
    this.metronomeTimer = window.setInterval(tick, 25);
  }

  public updateMetronome(bpm: number, timeSignature: TimeSignature, volume: number) {
    this.metronomeBpm = bpm;
    this.metronomeTimeSig = timeSignature;
    this.metronomeGainVal = volume;
  }

  public stopMetronome() {
    this.metronomeRunning = false;
    if (this.metronomeTimer !== null) {
      window.clearInterval(this.metronomeTimer);
      this.metronomeTimer = null;
    }
  }

  public applyEffectsChain(
    rawFx: VocalEffectsChain,
    key: MusicalKey,
    scale: MusicalScale
  ) {
    const fx = normalizeVocalChain(rawFx);
    this.currentChain = fx;
    this.currentKey = key;
    this.currentScale = scale;

    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    if (this.liveInputGain) {
      this.liveInputGain.gain.setTargetAtTime(fx.inputGain, t, 0.015);
    }
    if (this.livePitchWorklet) {
      this.livePitchWorklet.port.postMessage({
        type: 'config',
        enabled: fx.pitchEnabled,
        rootNote: keyToRootIndex(key),
        scaleIntervals: SCALE_INTERVALS[scale],
        retuneSpeed: fx.retuneSpeed,
        correctionStrength: fx.correctionStrength,
        humanize: fx.humanize,
        manualShiftSemitones: fx.pitchShiftSemitones,
      });
    }
    if (this.liveHpf) this.liveHpf.frequency.setTargetAtTime(Math.max(20, fx.highPassHz), t, 0.02);
    if (this.liveLpf) {
      this.liveLpf.frequency.setTargetAtTime(
        Math.max(1500, Math.min(20000, fx.lowPassHz)),
        t,
        0.02
      );
    }
    if (this.liveLowShelf) this.liveLowShelf.gain.setTargetAtTime(fx.lowGainDb, t, 0.02);
    if (this.liveMidPeak) {
      this.liveMidPeak.frequency.setTargetAtTime(fx.midFreqHz, t, 0.02);
      this.liveMidPeak.gain.setTargetAtTime(fx.midGainDb, t, 0.02);
    }
    if (this.liveHighShelf) this.liveHighShelf.gain.setTargetAtTime(fx.highGainDb, t, 0.02);
    if (this.liveShaper) this.liveShaper.curve = makeWarmthCurve(fx.driveAmount);
    if (this.liveComp) {
      this.liveComp.threshold.setTargetAtTime(fx.compThresholdDb, t, 0.02);
      this.liveComp.ratio.setTargetAtTime(Math.max(1, fx.compRatio), t, 0.02);
      this.liveComp.attack.setTargetAtTime(fx.compAttackMs / 1000, t, 0.02);
      this.liveComp.release.setTargetAtTime(fx.compReleaseMs / 1000, t, 0.02);
    }
    if (this.liveChorusLfo) {
      this.liveChorusLfo.frequency.setTargetAtTime(
        Math.max(0.2, Math.min(5, fx.chorusRateHz)),
        t,
        0.02
      );
    }
    if (this.liveChorusDepth) {
      this.liveChorusDepth.gain.setTargetAtTime(
        Math.max(0.0005, Math.min(0.015, fx.chorusDepthMs / 1000)),
        t,
        0.02
      );
    }
    if (this.liveChorusWet) {
      this.liveChorusWet.gain.setTargetAtTime(
        Math.max(0, Math.min(0.75, fx.chorusMix)),
        t,
        0.02
      );
    }
    if (this.liveDelay) {
      this.liveDelay.delayTime.setTargetAtTime(
        Math.max(0.02, Math.min(1.0, fx.delayTimeMs / 1000)),
        t,
        0.02
      );
    }
    if (this.liveDelayFeedback) {
      this.liveDelayFeedback.gain.setTargetAtTime(
        Math.max(0, Math.min(0.8, fx.delayFeedback)),
        t,
        0.02
      );
    }
    if (this.liveDelayWet) this.liveDelayWet.gain.setTargetAtTime(fx.delayMix, t, 0.02);

    if (this.liveEcho) {
      this.liveEcho.delayTime.setTargetAtTime(
        Math.max(0.1, Math.min(1.5, fx.echoTimeMs / 1000)),
        t,
        0.02
      );
    }
    if (this.liveEchoFeedback) {
      this.liveEchoFeedback.gain.setTargetAtTime(
        Math.max(0, Math.min(0.82, fx.echoFeedback)),
        t,
        0.02
      );
    }
    if (this.liveEchoWet) this.liveEchoWet.gain.setTargetAtTime(fx.echoMix, t, 0.02);

    if (this.liveConvolver && Math.abs(this.lastReverbDecay - fx.reverbDecay) > 0.15) {
      this.liveConvolver.buffer = createReverbImpulse(this.ctx, fx.reverbDecay);
      this.lastReverbDecay = fx.reverbDecay;
    }
    if (this.liveReverbWet) this.liveReverbWet.gain.setTargetAtTime(fx.reverbMix, t, 0.02);
  }

  public async startRecording(recordProcessedOutput: boolean): Promise<{ fallbackNote?: string }> {
    const ctx = await this.ensureContext();
    if (!this.micStream || !this.liveInputGain || !this.liveFxBus) {
      throw new Error('Enable microphone input before recording.');
    }
    if (this.isRecordingFlag) return {};

    this.pcmLeftChunks = [];
    this.pcmRightChunks = [];
    this.mediaChunks = [];
    this.livePeaks = [];
    this.recordedSampleCount = 0;
    this.recordProcessedFlag = recordProcessedOutput;
    this.isRecordingFlag = true;
    this.isRecordingPausedFlag = false;
    this.mediaRecorderPauseFailed = false;
    this.activeRecordingFallbackNote = undefined;

    const captureTapNode: AudioNode = recordProcessedOutput
      ? this.liveFxBus
      : this.liveInputGain;

    // 1. Sample-accurate stereo PCM capture via ScriptProcessorNode (universally supported on iOS Safari & Chrome)
    // Connected through a retained 0-gain node to destination so WebKit always ticks the processor
    const proc = ctx.createScriptProcessor(2048, 2, 2);
    const silentOut = ctx.createGain();
    silentOut.gain.value = 0;

    proc.onaudioprocess = (ev) => {
      if (!this.isRecordingFlag || this.isRecordingPausedFlag) return;
      const left = ev.inputBuffer.getChannelData(0);
      const right =
        ev.inputBuffer.numberOfChannels > 1 ? ev.inputBuffer.getChannelData(1) : left;
      this.pcmLeftChunks.push(new Float32Array(left));
      this.pcmRightChunks.push(new Float32Array(right));
      this.recordedSampleCount += left.length;

      let blockPeak = 0;
      for (let i = 0; i < left.length; i += 4) {
        const a = Math.max(Math.abs(left[i]), Math.abs(right[i]));
        if (a > blockPeak) blockPeak = a;
      }
      this.livePeaks.push(Math.min(1, blockPeak));
    };

    captureTapNode.connect(proc);
    proc.connect(silentOut);
    silentOut.connect(ctx.destination);
    this.scriptCaptureNode = proc;
    this.silentCaptureGain = silentOut;

    // 2. Native MediaRecorder capture via MediaStreamAudioDestinationNode (or micStream fallback if dry)
    if (typeof MediaRecorder !== 'undefined') {
      let targetStream: MediaStream | null = null;
      if (this.recordDest) {
        captureTapNode.connect(this.recordDest);
        targetStream = this.recordDest.stream;
      } else if (!recordProcessedOutput) {
        targetStream = this.micStream;
        this.activeRecordingFallbackNote =
          'MediaStreamAudioDestinationNode unavailable — MediaRecorder is capturing raw mic directly while WAV captures Web Audio.';
      } else {
        this.activeRecordingFallbackNote =
          'MediaStreamAudioDestinationNode unavailable on this browser — processed FX vocal recording is captured via lossless PCM WAV.';
      }

      if (targetStream) {
        try {
          const mime = this.getSupportedRecordMimeType();
          this.mediaRecorder = mime
            ? new MediaRecorder(targetStream, { mimeType: mime })
            : new MediaRecorder(targetStream);

          this.mediaRecorder.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) {
              this.mediaChunks.push(e.data);
            }
          };
          this.mediaRecorder.onerror = () => {
            this.activeRecordingFallbackNote =
              'Compressed MediaRecorder encountered a device issue — studio fell back seamlessly to lossless PCM WAV capture.';
          };
          this.mediaRecorder.start(250);
        } catch {
          this.mediaRecorder = null;
          this.activeRecordingFallbackNote =
            'MediaRecorder could not initialize for this stream — studio fell back to lossless PCM WAV capture.';
        }
      }
    } else {
      this.mediaRecorder = null;
      this.activeRecordingFallbackNote =
        'MediaRecorder is unsupported on this browser — studio is recording via Web Audio PCM WAV capture.';
    }

    return { fallbackNote: this.activeRecordingFallbackNote };
  }

  public pauseRecording(): { nativePaused: boolean; fallbackNote?: string } {
    if (!this.isRecordingFlag || this.isRecordingPausedFlag) {
      return { nativePaused: true };
    }
    this.isRecordingPausedFlag = true;

    let nativePaused = false;
    let fallbackNote: string | undefined;

    if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
      if (typeof this.mediaRecorder.pause === 'function') {
        try {
          this.mediaRecorder.pause();
          nativePaused = true;
        } catch {
          nativePaused = false;
        }
      }
      if (!nativePaused) {
        this.mediaRecorderPauseFailed = true;
        try {
          this.mediaRecorder.stop();
        } catch {
          // ignore
        }
        this.mediaRecorder = null;
        fallbackNote =
          'MediaRecorder.pause() is unsupported on this Safari/stream build — recording paused using sample-accurate PCM WAV capture.';
        this.activeRecordingFallbackNote = fallbackNote;
      }
    } else {
      fallbackNote =
        'Recording paused cleanly via Web Audio PCM buffer.';
    }

    return { nativePaused, fallbackNote };
  }

  public resumeRecording(): { nativeResumed: boolean; fallbackNote?: string } {
    if (!this.isRecordingFlag || !this.isRecordingPausedFlag) {
      return { nativeResumed: true };
    }
    this.isRecordingPausedFlag = false;

    let nativeResumed = false;
    if (this.mediaRecorder && this.mediaRecorder.state === 'paused') {
      if (typeof this.mediaRecorder.resume === 'function') {
        try {
          this.mediaRecorder.resume();
          nativeResumed = true;
        } catch {
          this.mediaRecorderPauseFailed = true;
          nativeResumed = false;
        }
      }
    }

    return {
      nativeResumed,
      fallbackNote: this.mediaRecorderPauseFailed ? this.activeRecordingFallbackNote : undefined,
    };
  }

  public async stopRecording(): Promise<RecordingResult> {
    if (!this.isRecordingFlag) {
      throw new Error('Not currently recording.');
    }
    this.isRecordingFlag = false;
    this.isRecordingPausedFlag = false;

    const sr = this.getSampleRate();

    // Stop ScriptProcessor PCM capture
    if (this.scriptCaptureNode) {
      try {
        this.scriptCaptureNode.disconnect();
      } catch {
        // ignore
      }
      this.scriptCaptureNode = null;
    }
    if (this.silentCaptureGain) {
      try {
        this.silentCaptureGain.disconnect();
      } catch {
        // ignore
      }
      this.silentCaptureGain = null;
    }

    // Stop MediaRecorder if active (with timeout protection so Safari never hangs)
    let compressedBlob: Blob | undefined;
    let compressedMimeType: string | undefined;
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      const rec = this.mediaRecorder;
      compressedMimeType = rec.mimeType || this.getSupportedRecordMimeType() || 'audio/mp4';
      compressedBlob = await new Promise<Blob | undefined>((resolve) => {
        let settled = false;
        const finish = (blob?: Blob) => {
          if (settled) return;
          settled = true;
          resolve(blob);
        };
        const timer = window.setTimeout(() => {
          finish(
            this.mediaChunks.length > 0
              ? new Blob(this.mediaChunks, { type: compressedMimeType })
              : undefined
          );
        }, 1200);
        rec.onstop = () => {
          window.clearTimeout(timer);
          finish(new Blob(this.mediaChunks, { type: compressedMimeType }));
        };
        try {
          rec.stop();
        } catch {
          window.clearTimeout(timer);
          finish(undefined);
        }
      });
    }

    if (this.recordDest) {
      try {
        this.liveFxBus?.disconnect(this.recordDest);
      } catch {
        // ignore if liveFxBus wasn't connected (dry mode)
      }
      try {
        this.liveInputGain?.disconnect(this.recordDest);
      } catch {
        // ignore if liveInputGain wasn't connected (processed mode)
      }
    }
    this.mediaRecorder = null;

    // Assemble contiguous stereo Float32Arrays from ScriptProcessor chunks
    let totalSamples = this.pcmLeftChunks.reduce((acc, c) => acc + c.length, 0);
    let channels: Float32Array[] = [];
    let finalSampleRate = sr;

    if (totalSamples > 0) {
      const mergedLeft = new Float32Array(totalSamples);
      const mergedRight = new Float32Array(totalSamples);
      let offset = 0;
      for (let i = 0; i < this.pcmLeftChunks.length; i++) {
        const leftChunk = this.pcmLeftChunks[i];
        const rightChunk = this.pcmRightChunks[i] ?? leftChunk;
        mergedLeft.set(leftChunk, offset);
        mergedRight.set(rightChunk, offset);
        offset += leftChunk.length;
      }
      channels = [mergedLeft, mergedRight];
    } else if (compressedBlob && compressedBlob.size > 0 && this.ctx) {
      // Fallback: recover audio directly from MediaRecorder blob if ScriptProcessor didn't yield samples
      try {
        const arrBuf = await compressedBlob.arrayBuffer();
        const decoded = await this.ctx.decodeAudioData(arrBuf);
        finalSampleRate = decoded.sampleRate;
        totalSamples = decoded.length;
        for (let c = 0; c < Math.min(2, decoded.numberOfChannels); c++) {
          channels.push(new Float32Array(decoded.getChannelData(c)));
        }
        if (channels.length === 1) {
          channels.push(new Float32Array(channels[0]));
        }
        this.activeRecordingFallbackNote =
          'Recovered vocal audio from native MediaRecorder stream.';
      } catch {
        // handled below
      }
    }

    this.pcmLeftChunks = [];
    this.pcmRightChunks = [];
    this.recordedSampleCount = 0;

    if (channels.length === 0 || totalSamples === 0) {
      throw new Error(
        'No audio samples were captured. Ensure iPhone microphone permission is allowed and you did not stop immediately while paused.'
      );
    }

    // If MediaRecorder.pause() failed mid-take, omit partial compressedBlob so user exports complete contiguous WAV
    const safeCompressedBlob =
      !this.mediaRecorderPauseFailed && compressedBlob && compressedBlob.size > 0
        ? compressedBlob
        : undefined;

    const durationSec = totalSamples / finalSampleRate;
    const waveformPeaks = computeWaveformPeaks(channels, 160);

    return {
      channels,
      sampleRate: finalSampleRate,
      durationSec,
      waveformPeaks,
      compressedBlob: safeCompressedBlob,
      compressedMimeType: safeCompressedBlob ? compressedMimeType : undefined,
      recordingFallbackNote: this.activeRecordingFallbackNote,
    };
  }

  public async decodeAudioFile(file: File): Promise<{
    channels: Float32Array[];
    sampleRate: number;
    durationSec: number;
    waveformPeaks: number[];
  }> {
    const ctx = await this.ensureContext();
    const arrayBuffer = await file.arrayBuffer();
    let decoded: AudioBuffer;
    try {
      decoded = await new Promise<AudioBuffer>((resolve, reject) => {
        const maybePromise = ctx.decodeAudioData(
          arrayBuffer.slice(0),
          (buf) => resolve(buf),
          (err) => reject(err)
        );
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(resolve).catch(reject);
        }
      });
    } catch {
      throw new Error(
        `Could not decode "${file.name}". Please import a standard WAV, MP3, M4A, or AAC audio file.`
      );
    }
    const channels: Float32Array[] = [];
    for (let c = 0; c < Math.min(2, decoded.numberOfChannels); c++) {
      channels.push(new Float32Array(decoded.getChannelData(c)));
    }
    if (channels.length === 1) {
      channels.push(new Float32Array(channels[0]));
    }
    return {
      channels,
      sampleRate: decoded.sampleRate,
      durationSec: decoded.duration,
      waveformPeaks: computeWaveformPeaks(channels, 160),
    };
  }

  public async startMultitrackPlayback(
    tracks: StudioTrack[],
    startFromSec: number,
    musicalKey: MusicalKey,
    scale: MusicalScale,
    onEnded?: () => void
  ): Promise<void> {
    const ctx = await this.ensureContext();
    this.stopPlayback();

    this.currentTracksRef = tracks;
    this.currentKey = musicalKey;
    this.currentScale = scale;
    this.onPlaybackEndedCb = onEnded;

    if (!this.masterGain) return;

    const anySolo = tracks.some((t) => t.solo);
    let maxRemainingSec = 0;
    const now = ctx.currentTime + 0.04;
    this.playStartContextTime = now;
    this.playStartOffsetSec = Math.max(0, startFromSec);
    this.isPlayingFlag = true;

    for (const track of tracks) {
      if (!track.channelData.length || track.channelData[0].length === 0) continue;
      const win = getTrackClipWindow(track);
      if (win.clipDurationSec <= 0.005) continue;

      const audioBuf = ctx.createBuffer(
        Math.min(2, track.channelData.length),
        track.channelData[0].length,
        track.sampleRate
      );
      for (let c = 0; c < audioBuf.numberOfChannels; c++) {
        audioBuf.getChannelData(c).set(track.channelData[c]);
      }

      const source = ctx.createBufferSource();
      source.buffer = audioBuf;

      const gainNode = ctx.createGain();
      const audible = anySolo ? track.solo : !track.muted;
      gainNode.gain.value = audible ? track.volume : 0;

      const panNode = ctx.createStereoPanner();
      panNode.pan.value = Math.max(-1, Math.min(1, track.pan));

      const handle: PlaybackTrackHandle = {
        trackId: track.id,
        source,
        gainNode,
        panNode,
      };

      if (track.kind === 'vocal') {
        const fx = normalizeVocalChain(track.effects);
        const inputGainNode = ctx.createGain();
        inputGainNode.gain.value = fx.inputGain;

        const hpf = ctx.createBiquadFilter();
        hpf.type = 'highpass';
        hpf.frequency.value = Math.max(20, fx.highPassHz);

        const lpf = ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.value = Math.max(1500, Math.min(20000, fx.lowPassHz));

        const lowShelf = ctx.createBiquadFilter();
        lowShelf.type = 'lowshelf';
        lowShelf.frequency.value = 140;
        lowShelf.gain.value = fx.lowGainDb;

        const midPeak = ctx.createBiquadFilter();
        midPeak.type = 'peaking';
        midPeak.frequency.value = fx.midFreqHz;
        midPeak.Q.value = 1.1;
        midPeak.gain.value = fx.midGainDb;

        const highShelf = ctx.createBiquadFilter();
        highShelf.type = 'highshelf';
        highShelf.frequency.value = 8000;
        highShelf.gain.value = fx.highGainDb;

        const shaper = ctx.createWaveShaper();
        shaper.curve = makeWarmthCurve(fx.driveAmount);
        shaper.oversample = '2x';

        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = fx.compThresholdDb;
        comp.ratio.value = Math.max(1, fx.compRatio);
        comp.attack.value = fx.compAttackMs / 1000;
        comp.release.value = fx.compReleaseMs / 1000;

        const chorusDelay = ctx.createDelay(0.1);
        chorusDelay.delayTime.value = 0.018;
        const chorusLfo = ctx.createOscillator();
        chorusLfo.type = 'sine';
        chorusLfo.frequency.value = Math.max(0.2, Math.min(5, fx.chorusRateHz));
        const chorusDepth = ctx.createGain();
        chorusDepth.gain.value = Math.max(0.0005, Math.min(0.015, fx.chorusDepthMs / 1000));
        const chorusWet = ctx.createGain();
        chorusWet.gain.value = Math.max(0, Math.min(0.75, fx.chorusMix));
        chorusLfo.connect(chorusDepth);
        chorusDepth.connect(chorusDelay.delayTime);
        chorusLfo.start();

        const delayNode = ctx.createDelay(1.5);
        delayNode.delayTime.value = Math.max(0.02, Math.min(1.0, fx.delayTimeMs / 1000));
        const delayFeedback = ctx.createGain();
        delayFeedback.gain.value = Math.max(0, Math.min(0.8, fx.delayFeedback));
        const delayTone = ctx.createBiquadFilter();
        delayTone.type = 'lowpass';
        delayTone.frequency.value = 4200;
        const delayWet = ctx.createGain();
        delayWet.gain.value = fx.delayMix;

        const echoNode = ctx.createDelay(1.8);
        echoNode.delayTime.value = Math.max(0.1, Math.min(1.5, fx.echoTimeMs / 1000));
        const echoFeedback = ctx.createGain();
        echoFeedback.gain.value = Math.max(0, Math.min(0.82, fx.echoFeedback));
        const echoTone = ctx.createBiquadFilter();
        echoTone.type = 'bandpass';
        echoTone.frequency.value = 1800;
        echoTone.Q.value = 0.7;
        const echoWet = ctx.createGain();
        echoWet.gain.value = fx.echoMix;

        const convolver = ctx.createConvolver();
        convolver.buffer = createReverbImpulse(ctx, fx.reverbDecay);
        const reverbWet = ctx.createGain();
        reverbWet.gain.value = fx.reverbMix;

        source.connect(inputGainNode);

        let postPitch: AudioNode = inputGainNode;
        if (this.workletReady) {
          const pitchNode = new AudioWorkletNode(ctx, 'finesse-pitch-shifter', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [2],
          });
          pitchNode.port.postMessage({
            type: 'config',
            enabled: fx.pitchEnabled,
            rootNote: keyToRootIndex(musicalKey),
            scaleIntervals: SCALE_INTERVALS[scale],
            retuneSpeed: fx.retuneSpeed,
            correctionStrength: fx.correctionStrength,
            humanize: fx.humanize,
            manualShiftSemitones: fx.pitchShiftSemitones,
          });
          inputGainNode.connect(pitchNode);
          postPitch = pitchNode;
          handle.pitchNode = pitchNode;
        }

        postPitch.connect(hpf);
        hpf.connect(lpf);
        lpf.connect(lowShelf);
        lowShelf.connect(midPeak);
        midPeak.connect(highShelf);
        highShelf.connect(shaper);
        shaper.connect(comp);

        comp.connect(gainNode);

        comp.connect(chorusDelay);
        chorusDelay.connect(chorusWet);
        chorusWet.connect(gainNode);

        comp.connect(delayNode);
        delayNode.connect(delayTone);
        delayTone.connect(delayFeedback);
        delayFeedback.connect(delayNode);
        delayTone.connect(delayWet);
        delayWet.connect(gainNode);

        comp.connect(echoNode);
        echoNode.connect(echoTone);
        echoTone.connect(echoFeedback);
        echoFeedback.connect(echoNode);
        echoTone.connect(echoWet);
        echoWet.connect(gainNode);

        comp.connect(convolver);
        convolver.connect(reverbWet);
        reverbWet.connect(gainNode);

        handle.inputGainNode = inputGainNode;
        handle.hpf = hpf;
        handle.lpf = lpf;
        handle.lowShelf = lowShelf;
        handle.midPeak = midPeak;
        handle.highShelf = highShelf;
        handle.shaper = shaper;
        handle.comp = comp;
        handle.chorusDelay = chorusDelay;
        handle.chorusLfo = chorusLfo;
        handle.chorusDepth = chorusDepth;
        handle.chorusWet = chorusWet;
        handle.delayNode = delayNode;
        handle.delayFeedback = delayFeedback;
        handle.delayTone = delayTone;
        handle.delayWet = delayWet;
        handle.echoNode = echoNode;
        handle.echoFeedback = echoFeedback;
        handle.echoTone = echoTone;
        handle.echoWet = echoWet;
        handle.convolver = convolver;
        handle.reverbWet = reverbWet;
      } else {
        source.connect(gainNode);
      }

      gainNode.connect(panNode);
      panNode.connect(this.masterBusInput ?? this.masterGain);

      const trackStartOnTimeline = track.offsetMs / 1000;
      const relativeStart = trackStartOnTimeline - this.playStartOffsetSec;

      if (relativeStart >= 0) {
        source.start(now + relativeStart, win.trimStartSec, win.clipDurationSec);
        maxRemainingSec = Math.max(maxRemainingSec, relativeStart + win.clipDurationSec);
      } else {
        const offsetInsideClip = Math.abs(relativeStart);
        if (offsetInsideClip < win.clipDurationSec) {
          source.start(now, win.trimStartSec + offsetInsideClip, win.clipDurationSec - offsetInsideClip);
          maxRemainingSec = Math.max(maxRemainingSec, win.clipDurationSec - offsetInsideClip);
        }
      }

      this.activePlaybackHandles.set(track.id, handle);
    }

    // Loop Transport Watchdog
    this.playbackLoopTimer = window.setInterval(() => {
      if (!this.isPlayingFlag || !this.loopConfig.enabled) return;
      if (this.loopConfig.endSec <= this.loopConfig.startSec + 0.15) return;
      if (this.getPlaybackPositionSec() >= this.loopConfig.endSec) {
        const restartPos = this.loopConfig.startSec;
        if (this.metronomeRunning) {
          const { stepSec } = this.getMetronomeTiming(this.metronomeBpm, this.metronomeTimeSig);
          this.metronomeBeatIdx = Math.max(0, Math.round(restartPos / stepSec));
        }
        void this.startMultitrackPlayback(
          this.currentTracksRef,
          restartPos,
          this.currentKey,
          this.currentScale,
          this.onPlaybackEndedCb
        );
      }
    }, 25);

    if (maxRemainingSec > 0 && onEnded) {
      const targetEndSec = this.playStartOffsetSec + maxRemainingSec - 0.05;
      this.playbackEndTimer = window.setTimeout(() => {
        this.playbackEndTimer = null;
        if (
          this.isPlayingFlag &&
          !this.loopConfig.enabled &&
          this.getPlaybackPositionSec() >= targetEndSec
        ) {
          this.stopPlayback();
          onEnded();
        }
      }, Math.ceil((maxRemainingSec + 0.15) * 1000));
    }
  }

  public updatePlaybackMix(
    tracks: StudioTrack[],
    musicalKey: MusicalKey,
    scale: MusicalScale
  ) {
    this.currentTracksRef = tracks;
    if (!this.ctx || !this.isPlayingFlag) return;
    const t = this.ctx.currentTime;
    const anySolo = tracks.some((tr) => tr.solo);

    for (const track of tracks) {
      const handle = this.activePlaybackHandles.get(track.id);
      if (!handle) continue;
      const audible = anySolo ? track.solo : !track.muted;
      handle.gainNode.gain.setTargetAtTime(audible ? track.volume : 0, t, 0.015);
      handle.panNode.pan.setTargetAtTime(Math.max(-1, Math.min(1, track.pan)), t, 0.015);

      if (track.kind === 'vocal') {
        const fx = normalizeVocalChain(track.effects);
        handle.inputGainNode?.gain.setTargetAtTime(fx.inputGain, t, 0.02);
        handle.pitchNode?.port.postMessage({
          type: 'config',
          enabled: fx.pitchEnabled,
          rootNote: keyToRootIndex(musicalKey),
          scaleIntervals: SCALE_INTERVALS[scale],
          retuneSpeed: fx.retuneSpeed,
          correctionStrength: fx.correctionStrength,
          humanize: fx.humanize,
          manualShiftSemitones: fx.pitchShiftSemitones,
        });
        handle.hpf?.frequency.setTargetAtTime(Math.max(20, fx.highPassHz), t, 0.02);
        handle.lpf?.frequency.setTargetAtTime(
          Math.max(1500, Math.min(20000, fx.lowPassHz)),
          t,
          0.02
        );
        handle.lowShelf?.gain.setTargetAtTime(fx.lowGainDb, t, 0.02);
        if (handle.midPeak) {
          handle.midPeak.frequency.setTargetAtTime(fx.midFreqHz, t, 0.02);
          handle.midPeak.gain.setTargetAtTime(fx.midGainDb, t, 0.02);
        }
        handle.highShelf?.gain.setTargetAtTime(fx.highGainDb, t, 0.02);
        if (handle.shaper) handle.shaper.curve = makeWarmthCurve(fx.driveAmount);
        if (handle.comp) {
          handle.comp.threshold.setTargetAtTime(fx.compThresholdDb, t, 0.02);
          handle.comp.ratio.setTargetAtTime(Math.max(1, fx.compRatio), t, 0.02);
        }
        handle.chorusLfo?.frequency.setTargetAtTime(
          Math.max(0.2, Math.min(5, fx.chorusRateHz)),
          t,
          0.02
        );
        handle.chorusDepth?.gain.setTargetAtTime(
          Math.max(0.0005, Math.min(0.015, fx.chorusDepthMs / 1000)),
          t,
          0.02
        );
        handle.chorusWet?.gain.setTargetAtTime(
          Math.max(0, Math.min(0.75, fx.chorusMix)),
          t,
          0.02
        );
        handle.delayNode?.delayTime.setTargetAtTime(
          Math.max(0.02, Math.min(1.0, fx.delayTimeMs / 1000)),
          t,
          0.02
        );
        handle.delayFeedback?.gain.setTargetAtTime(
          Math.max(0, Math.min(0.8, fx.delayFeedback)),
          t,
          0.02
        );
        handle.delayWet?.gain.setTargetAtTime(fx.delayMix, t, 0.02);
        handle.echoNode?.delayTime.setTargetAtTime(
          Math.max(0.1, Math.min(1.5, fx.echoTimeMs / 1000)),
          t,
          0.02
        );
        handle.echoFeedback?.gain.setTargetAtTime(
          Math.max(0, Math.min(0.82, fx.echoFeedback)),
          t,
          0.02
        );
        handle.echoWet?.gain.setTargetAtTime(fx.echoMix, t, 0.02);
        handle.reverbWet?.gain.setTargetAtTime(fx.reverbMix, t, 0.02);
      }
    }
  }

  public stopPlayback() {
    this.isPlayingFlag = false;
    if (this.playbackEndTimer !== null) {
      window.clearTimeout(this.playbackEndTimer);
      this.playbackEndTimer = null;
    }
    if (this.playbackLoopTimer !== null) {
      window.clearInterval(this.playbackLoopTimer);
      this.playbackLoopTimer = null;
    }
    for (const handle of this.activePlaybackHandles.values()) {
      try {
        handle.source.stop();
      } catch {
        // ignore
      }
      try {
        handle.chorusLfo?.stop();
      } catch {
        // ignore
      }
      const nodes: (AudioNode | undefined)[] = [
        handle.source,
        handle.inputGainNode,
        handle.pitchNode,
        handle.hpf,
        handle.lpf,
        handle.lowShelf,
        handle.midPeak,
        handle.highShelf,
        handle.shaper,
        handle.comp,
        handle.chorusLfo,
        handle.chorusDepth,
        handle.chorusDelay,
        handle.chorusWet,
        handle.delayNode,
        handle.delayTone,
        handle.delayFeedback,
        handle.delayWet,
        handle.echoNode,
        handle.echoTone,
        handle.echoFeedback,
        handle.echoWet,
        handle.convolver,
        handle.reverbWet,
        handle.gainNode,
        handle.panNode,
      ];
      for (const n of nodes) {
        if (!n) continue;
        try {
          n.disconnect();
        } catch {
          // ignore
        }
      }
    }
    this.activePlaybackHandles.clear();
  }

  public getPlaybackPositionSec(): number {
    if (!this.ctx || !this.isPlayingFlag) {
      return this.playStartOffsetSec;
    }
    const elapsed = Math.max(0, this.ctx.currentTime - this.playStartContextTime);
    return this.playStartOffsetSec + elapsed;
  }

  public getMeterSnapshot(): AudioMeterSnapshot {
    let inputPeakDb = -60;
    let outputPeakDb = -60;

    if (this.inputAnalyser) {
      this.inputAnalyser.getFloatTimeDomainData(this.inputTimeBuf);
      let peak = 0;
      for (let i = 0; i < this.inputTimeBuf.length; i++) {
        const a = Math.abs(this.inputTimeBuf[i]);
        if (a > peak) peak = a;
      }
      inputPeakDb = peak > 0.0001 ? Math.max(-60, 20 * Math.log10(peak)) : -60;
      this.inputAnalyser.getByteTimeDomainData(this.timeDomainBuf);
      this.inputAnalyser.getByteFrequencyData(this.freqBuf);
    }

    // Use live post-FX output analyser when mic is active and not playing multitrack,
    // otherwise measure master bus output level
    const outAnalyser =
      !this.isPlayingFlag && this.outputFxAnalyser
        ? this.outputFxAnalyser
        : this.masterAnalyser;

    if (outAnalyser) {
      outAnalyser.getFloatTimeDomainData(this.outputTimeBuf);
      let peak = 0;
      for (let i = 0; i < this.outputTimeBuf.length; i++) {
        const a = Math.abs(this.outputTimeBuf[i]);
        if (a > peak) peak = a;
      }
      outputPeakDb = peak > 0.0001 ? Math.max(-60, 20 * Math.log10(peak)) : -60;

      if (!this.inputAnalyser || this.isPlayingFlag) {
        outAnalyser.getByteTimeDomainData(this.timeDomainBuf);
        outAnalyser.getByteFrequencyData(this.freqBuf);
      }
    }

    const compReductionDb = this.liveComp ? this.liveComp.reduction : 0;

    return {
      inputPeakDb,
      outputPeakDb,
      compReductionDb,
      timeDomain: this.timeDomainBuf,
      frequencyBins: this.freqBuf,
    };
  }

  public exportTrackWav(track: StudioTrack, bitDepth: 16 | 24 = 16): Blob {
    const win = getTrackClipWindow(track);
    const startSample = Math.floor(win.trimStartSec * track.sampleRate);
    const endSample = Math.min(
      track.channelData[0]?.length ?? 0,
      Math.ceil(win.trimEndSec * track.sampleRate)
    );
    const sliced =
      startSample > 0 || endSample < (track.channelData[0]?.length ?? 0)
        ? track.channelData.map((ch) => ch.subarray(startSample, Math.max(startSample, endSample)))
        : track.channelData;
    return encodeChannelDataToWav(sliced, track.sampleRate, bitDepth);
  }

  public exportAudioBufferWav(buffer: AudioBuffer, bitDepth: 16 | 24 = 16): Blob {
    return encodeAudioBufferToWav(buffer, bitDepth);
  }

  public async encodeAudioBufferCompressed(
    buffer: AudioBuffer,
    onProgress?: (percent: number, stage: string) => void
  ): Promise<{ blob: Blob; mimeType: string }> {
    const ctx = await this.ensureContext();
    if (
      typeof MediaRecorder === 'undefined' ||
      typeof ctx.createMediaStreamDestination !== 'function'
    ) {
      throw new Error(
        'Compressed M4A/WebM mix encoding is unsupported on this browser — choose Lossless WAV (16-bit or 24-bit) instead.'
      );
    }

    const mimeType = this.getSupportedRecordMimeType() || 'audio/webm';
    const dest = ctx.createMediaStreamDestination();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(dest);

    const chunks: Blob[] = [];
    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(dest.stream, { mimeType })
        : new MediaRecorder(dest.stream);
    } catch {
      throw new Error(
        'This browser declined compressed mix encoding — select Lossless WAV (16-bit or 24-bit) for guaranteed export.'
      );
    }

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    const totalSec = Math.max(0.25, buffer.duration);
    const startMs = Date.now();
    const progressTimer = window.setInterval(() => {
      const elapsedSec = (Date.now() - startMs) / 1000;
      const pct = Math.min(98, 72 + Math.round((elapsedSec / totalSec) * 26));
      onProgress?.(pct, `Encoding ${mimeType.includes('mp4') ? 'M4A' : 'WebM'} audio...`);
    }, 180);

    return new Promise<{ blob: Blob; mimeType: string }>((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        window.clearInterval(progressTimer);
        try {
          src.disconnect();
        } catch {
          // ignore
        }
      };

      recorder.onerror = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('Compressed encoder failed; export as Lossless WAV instead.'));
      };

      recorder.onstop = () => {
        if (settled) return;
        settled = true;
        cleanup();
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size === 0) {
          reject(new Error('Compressed stream produced an empty file; use Lossless WAV export.'));
          return;
        }
        resolve({ blob, mimeType: recorder.mimeType || mimeType });
      };

      src.onended = () => {
        window.setTimeout(() => {
          if (recorder.state !== 'inactive') {
            try {
              recorder.stop();
            } catch {
              // ignore
            }
          }
        }, 120);
      };

      recorder.start(250);
      src.start();
    });
  }
}
