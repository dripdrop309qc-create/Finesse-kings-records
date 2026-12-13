import { processOfflinePitchCorrection } from './musicTheory';
import { getTrackClipWindow, normalizeMasterEffects, normalizeVocalChain } from './presets';
import type {
  MasterEffectsChain,
  MusicalKey,
  MusicalScale,
  StudioTrack,
  VocalEffectsChain,
} from '../types/studio';

export function computeWaveformPeaks(channels: Float32Array[], peakCount = 160): number[] {
  if (!channels.length || channels[0].length === 0) {
    return new Array(peakCount).fill(0);
  }
  const ch0 = channels[0];
  const ch1 = channels[1] ?? ch0;
  const total = ch0.length;
  const blockSize = Math.max(1, Math.floor(total / peakCount));
  const peaks: number[] = [];

  for (let i = 0; i < peakCount; i++) {
    const start = i * blockSize;
    const end = Math.min(total, start + blockSize);
    let maxAmp = 0;
    for (let j = start; j < end; j += Math.max(1, Math.floor(blockSize / 32))) {
      const amp = Math.max(Math.abs(ch0[j]), Math.abs(ch1[j]));
      if (amp > maxAmp) maxAmp = amp;
    }
    peaks.push(Math.min(1, maxAmp));
  }
  return peaks;
}

export function computeTrimmedWaveformPeaks(
  channels: Float32Array[],
  sampleRate: number,
  trimStartSec: number,
  trimEndSec: number,
  peakCount = 160
): number[] {
  if (!channels.length || channels[0].length === 0) {
    return new Array(peakCount).fill(0);
  }
  const ch0 = channels[0];
  const ch1 = channels[1] ?? ch0;
  const total = ch0.length;
  const startIdx = Math.max(0, Math.min(total - 1, Math.floor(trimStartSec * sampleRate)));
  const endIdx = Math.max(startIdx + 1, Math.min(total, Math.ceil(trimEndSec * sampleRate)));
  const span = Math.max(1, endIdx - startIdx);
  const blockSize = Math.max(1, Math.floor(span / peakCount));
  const peaks: number[] = [];

  for (let i = 0; i < peakCount; i++) {
    const s = startIdx + Math.floor((i * span) / peakCount);
    const e = Math.min(endIdx, startIdx + Math.floor(((i + 1) * span) / peakCount));
    let maxAmp = 0;
    const step = Math.max(1, Math.floor(blockSize / 24));
    for (let j = s; j < Math.max(s + 1, e) && j < total; j += step) {
      const amp = Math.max(Math.abs(ch0[j]), Math.abs(ch1[j]));
      if (amp > maxAmp) maxAmp = amp;
    }
    peaks.push(Math.min(1, maxAmp));
  }
  return peaks;
}

export function createReverbImpulse(
  ctx: BaseAudioContext,
  decaySec: number,
  sampleRate?: number
): AudioBuffer {
  const sr = sampleRate ?? ctx.sampleRate;
  const length = Math.max(sr * 0.2, Math.floor(sr * Math.min(5.0, Math.max(0.25, decaySec))));
  const impulse = ctx.createBuffer(2, length, sr);
  const left = impulse.getChannelData(0);
  const right = impulse.getChannelData(1);

  let lpL = 0;
  let lpR = 0;
  const damping = 0.38;

  for (let i = 0; i < length; i++) {
    const t = i / length;
    const env = Math.pow(1 - t, 2.4);
    const whiteL = (Math.random() * 2 - 1) * env;
    const whiteR = (Math.random() * 2 - 1) * env;
    lpL = lpL + damping * (whiteL - lpL);
    lpR = lpR + damping * (whiteR - lpR);
    left[i] = lpL;
    right[i] = lpR;
  }
  return impulse;
}

export function makeWarmthCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 2048;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  const drive = Math.max(0, Math.min(1, amount)) * 18;
  const deg = Math.PI / 180;

  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    if (drive <= 0.01) {
      curve[i] = x;
    } else {
      curve[i] = ((3 + drive) * x * 20 * deg) / (Math.PI + drive * Math.abs(x));
    }
  }
  return curve;
}

export function encodeChannelDataToWav(
  channels: Float32Array[],
  sampleRate: number,
  bitDepth: 16 | 24 = 16
): Blob {
  const numChannels = Math.min(2, Math.max(1, channels.length));
  const numFrames = channels[0]?.length ?? 0;
  const bytesPerSample = bitDepth === 24 ? 3 : 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const ch0 = channels[0] ?? new Float32Array(0);
  const ch1 = numChannels > 1 ? (channels[1] ?? ch0) : ch0;

  let offset = 44;
  if (bitDepth === 24) {
    for (let i = 0; i < numFrames; i++) {
      const s0 = Math.max(-1, Math.min(1, ch0[i]));
      const v0 = Math.round(s0 < 0 ? s0 * 0x800000 : s0 * 0x7fffff);
      view.setUint8(offset, v0 & 0xff);
      view.setUint8(offset + 1, (v0 >> 8) & 0xff);
      view.setUint8(offset + 2, (v0 >> 16) & 0xff);
      offset += 3;
      if (numChannels > 1) {
        const s1 = Math.max(-1, Math.min(1, ch1[i]));
        const v1 = Math.round(s1 < 0 ? s1 * 0x800000 : s1 * 0x7fffff);
        view.setUint8(offset, v1 & 0xff);
        view.setUint8(offset + 1, (v1 >> 8) & 0xff);
        view.setUint8(offset + 2, (v1 >> 16) & 0xff);
        offset += 3;
      }
    }
  } else {
    for (let i = 0; i < numFrames; i++) {
      const s0 = Math.max(-1, Math.min(1, ch0[i]));
      view.setInt16(offset, s0 < 0 ? s0 * 0x8000 : s0 * 0x7fff, true);
      offset += 2;
      if (numChannels > 1) {
        const s1 = Math.max(-1, Math.min(1, ch1[i]));
        view.setInt16(offset, s1 < 0 ? s1 * 0x8000 : s1 * 0x7fff, true);
        offset += 2;
      }
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export function encodeAudioBufferToWav(
  audioBuffer: AudioBuffer,
  bitDepth: 16 | 24 = 16
): Blob {
  const channels: Float32Array[] = [];
  for (let c = 0; c < Math.min(2, audioBuffer.numberOfChannels); c++) {
    channels.push(audioBuffer.getChannelData(c));
  }
  return encodeChannelDataToWav(channels, audioBuffer.sampleRate, bitDepth);
}

/**
 * Connects a Web Audio VocalEffectsChain onto any AudioContext or OfflineAudioContext.
 */
export function buildEffectsChainOnContext(
  ctx: BaseAudioContext,
  sourceNode: AudioNode,
  destinationNode: AudioNode,
  rawFx: VocalEffectsChain
) {
  const fx: VocalEffectsChain = {
    inputGain: rawFx.inputGain ?? 1,
    highPassHz: rawFx.highPassHz ?? 85,
    lowPassHz: rawFx.lowPassHz ?? 16500,
    lowGainDb: rawFx.lowGainDb ?? 0,
    midFreqHz: rawFx.midFreqHz ?? 2400,
    midGainDb: rawFx.midGainDb ?? 0,
    highGainDb: rawFx.highGainDb ?? 0,
    compThresholdDb: rawFx.compThresholdDb ?? -18,
    compRatio: rawFx.compRatio ?? 4,
    compAttackMs: rawFx.compAttackMs ?? 8,
    compReleaseMs: rawFx.compReleaseMs ?? 140,
    driveAmount: rawFx.driveAmount ?? 0,
    chorusMix: rawFx.chorusMix ?? 0,
    chorusRateHz: rawFx.chorusRateHz ?? 1.15,
    chorusDepthMs: rawFx.chorusDepthMs ?? 4.5,
    delayMix: rawFx.delayMix ?? 0,
    delayTimeMs: rawFx.delayTimeMs ?? 280,
    delayFeedback: rawFx.delayFeedback ?? 0.25,
    echoMix: rawFx.echoMix ?? 0,
    echoTimeMs: rawFx.echoTimeMs ?? 440,
    echoFeedback: rawFx.echoFeedback ?? 0.3,
    reverbMix: rawFx.reverbMix ?? 0,
    reverbDecay: rawFx.reverbDecay ?? 1.8,
    pitchEnabled: Boolean(rawFx.pitchEnabled),
    retuneSpeed: rawFx.retuneSpeed ?? 72,
    correctionStrength: rawFx.correctionStrength ?? 85,
    humanize: rawFx.humanize ?? 24,
    pitchShiftSemitones: rawFx.pitchShiftSemitones ?? 0,
  };

  const inputGain = ctx.createGain();
  inputGain.gain.value = fx.inputGain;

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
  comp.knee.value = 6;

  // Dry bus
  const dryGain = ctx.createGain();
  dryGain.gain.value = 1;

  // Modulated Chorus stage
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

  // Tight Delay stage
  const delayNode = ctx.createDelay(1.5);
  delayNode.delayTime.value = Math.max(0.02, Math.min(1.0, fx.delayTimeMs / 1000));
  const delayFeedback = ctx.createGain();
  delayFeedback.gain.value = Math.max(0, Math.min(0.8, fx.delayFeedback));
  const delayTone = ctx.createBiquadFilter();
  delayTone.type = 'lowpass';
  delayTone.frequency.value = 4200;
  const delayWet = ctx.createGain();
  delayWet.gain.value = fx.delayMix;

  // Warm Repeating Tape Echo stage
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

  // Convolution Reverb stage
  const convolver = ctx.createConvolver();
  convolver.buffer = createReverbImpulse(ctx, fx.reverbDecay, ctx.sampleRate);
  const reverbWet = ctx.createGain();
  reverbWet.gain.value = fx.reverbMix;

  sourceNode.connect(inputGain);
  inputGain.connect(hpf);
  hpf.connect(lpf);
  lpf.connect(lowShelf);
  lowShelf.connect(midPeak);
  midPeak.connect(highShelf);
  highShelf.connect(shaper);
  shaper.connect(comp);

  comp.connect(dryGain);
  dryGain.connect(destinationNode);

  comp.connect(chorusDelay);
  chorusDelay.connect(chorusWet);
  chorusWet.connect(destinationNode);

  comp.connect(delayNode);
  delayNode.connect(delayTone);
  delayTone.connect(delayFeedback);
  delayFeedback.connect(delayNode);
  delayTone.connect(delayWet);
  delayWet.connect(destinationNode);

  comp.connect(echoNode);
  echoNode.connect(echoTone);
  echoTone.connect(echoFeedback);
  echoFeedback.connect(echoNode);
  echoTone.connect(echoWet);
  echoWet.connect(destinationNode);

  comp.connect(convolver);
  convolver.connect(reverbWet);
  reverbWet.connect(destinationNode);
}

/**
 * Renders an entire multitrack project offline into a stereo AudioBuffer,
 * honoring Solo/Mute, Clip Trims, Alignment Offsets, Pan, Volume, Pitch DSP,
 * Track FX, and Master Bus FX.
 */
export async function renderMultitrackMixdown(
  tracks: StudioTrack[],
  musicalKey: MusicalKey,
  scale: MusicalScale,
  masterVolume: number,
  masterEffectsInput?: Partial<MasterEffectsChain>,
  onProgress?: (percent: number, stage: string) => void
): Promise<AudioBuffer> {
  const anySolo = tracks.some((t) => t.solo);
  const activeTracks = tracks.filter(
    (t) => t.channelData.length > 0 && t.channelData[0].length > 0 && (anySolo ? t.solo : !t.muted)
  );

  onProgress?.(8, 'Preparing multitrack timeline...');
  const sampleRate = activeTracks[0]?.sampleRate || 48000;
  let maxEndSec = 2;

  for (const t of activeTracks) {
    const win = getTrackClipWindow(t);
    const startSec = Math.max(0, t.offsetMs / 1000);
    const fx = normalizeVocalChain(t.effects);
    const tailSec = t.kind === 'vocal' ? Math.max(0.5, fx.reverbDecay) : 0.25;
    maxEndSec = Math.max(maxEndSec, startSec + win.clipDurationSec + tailSec);
  }

  const totalFrames = Math.ceil(maxEndSec * sampleRate);
  const offline = new OfflineAudioContext(2, totalFrames, sampleRate);
  const mfx = normalizeMasterEffects(masterEffectsInput);

  // Master Bus Processing Graph
  const masterSum = offline.createGain();
  masterSum.gain.value = 1.0;

  const masterHpf = offline.createBiquadFilter();
  masterHpf.type = 'highpass';
  masterHpf.frequency.value = Math.max(20, Math.min(120, mfx.highPassHz));

  const masterLowShelf = offline.createBiquadFilter();
  masterLowShelf.type = 'lowshelf';
  masterLowShelf.frequency.value = 110;
  masterLowShelf.gain.value = mfx.lowWarmthDb;

  const masterHighShelf = offline.createBiquadFilter();
  masterHighShelf.type = 'highshelf';
  masterHighShelf.frequency.value = 9000;
  masterHighShelf.gain.value = mfx.airPresenceDb;

  const masterShaper = offline.createWaveShaper();
  masterShaper.curve = makeWarmthCurve(mfx.tapeDrive);
  masterShaper.oversample = '2x';

  const masterGlueComp = offline.createDynamicsCompressor();
  masterGlueComp.threshold.value = mfx.glueThresholdDb;
  masterGlueComp.ratio.value = Math.max(1, mfx.glueRatio);
  masterGlueComp.attack.value = 0.01;
  masterGlueComp.release.value = 0.14;
  masterGlueComp.knee.value = 8;

  const masterGain = offline.createGain();
  masterGain.gain.value = Math.max(0, Math.min(1.5, masterVolume));

  const masterLimiter = offline.createDynamicsCompressor();
  masterLimiter.threshold.value = Math.max(-6, Math.min(-0.2, mfx.limiterCeilingDb));
  masterLimiter.ratio.value = 16;
  masterLimiter.attack.value = 0.0015;
  masterLimiter.release.value = 0.06;
  masterLimiter.knee.value = 1.5;

  masterSum.connect(masterHpf);
  masterHpf.connect(masterLowShelf);
  masterLowShelf.connect(masterHighShelf);
  masterHighShelf.connect(masterShaper);
  masterShaper.connect(masterGlueComp);
  masterGlueComp.connect(masterGain);
  masterGain.connect(masterLimiter);
  masterLimiter.connect(offline.destination);

  for (let i = 0; i < activeTracks.length; i++) {
    const track = activeTracks[i];
    const pct = 15 + Math.round(((i + 1) / Math.max(1, activeTracks.length)) * 45);
    onProgress?.(pct, `Processing track: ${track.name}`);

    const fx = normalizeVocalChain(track.effects);
    const win = getTrackClipWindow(track);
    if (win.clipDurationSec <= 0.01) continue;

    let ch0 = track.channelData[0];
    let ch1 = track.channelData[1] ?? ch0;

    // Apply real DSP pitch correction offline if enabled on vocal track
    if (track.kind === 'vocal' && fx.pitchEnabled) {
      ch0 = processOfflinePitchCorrection(ch0, track.sampleRate, {
        key: musicalKey,
        scale,
        retuneSpeed: fx.retuneSpeed,
        correctionStrength: fx.correctionStrength,
        humanize: fx.humanize,
        manualShiftSemitones: fx.pitchShiftSemitones,
      });
      ch1 = ch0;
    }

    const buf = offline.createBuffer(2, ch0.length, track.sampleRate);
    buf.getChannelData(0).set(ch0);
    buf.getChannelData(1).set(ch1);

    const src = offline.createBufferSource();
    src.buffer = buf;

    const trackOut = offline.createGain();
    trackOut.gain.value = track.volume;

    const panner = offline.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, track.pan));

    if (track.kind === 'vocal') {
      buildEffectsChainOnContext(offline, src, trackOut, fx);
    } else {
      src.connect(trackOut);
    }

    trackOut.connect(panner);
    panner.connect(masterSum);

    const offsetSec = track.offsetMs / 1000;
    if (offsetSec >= 0) {
      src.start(offsetSec, win.trimStartSec, win.clipDurationSec);
    } else {
      const skip = Math.abs(offsetSec);
      if (skip < win.clipDurationSec) {
        src.start(0, win.trimStartSec + skip, win.clipDurationSec - skip);
      }
    }
  }

  onProgress?.(72, 'Rendering master stereo mixdown...');
  const rendered = await offline.startRendering();
  onProgress?.(88, 'Finalizing master buffer...');
  return rendered;
}

/**
 * Generates a real synthesized instrumental beat (808 sub, punchy kick, snare/clap,
 * crisp hi-hats, and dark studio chord pad) via OfflineAudioContext so iPhone users
 * can record vocals immediately without waiting to find an MP3.
 */
export async function renderProceduralBeatBuffer(
  sampleRate: number,
  bpm: number,
  bars: number,
  style: 'trap' | 'melodic' | 'drill'
): Promise<Float32Array[]> {
  const safeBpm = Math.max(65, Math.min(180, bpm));
  const stepSec = 60 / safeBpm / 4; // 16th note
  const totalSteps = bars * 16;
  const durationSec = totalSteps * stepSec + 1.0;
  const offline = new OfflineAudioContext(2, Math.ceil(durationSec * sampleRate), sampleRate);

  const noiseBuffer = offline.createBuffer(1, Math.floor(sampleRate * 0.5), sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseData.length; i++) {
    noiseData[i] = Math.random() * 2 - 1;
  }

  const master = offline.createGain();
  master.gain.value = 0.85;
  master.connect(offline.destination);

  const trigger808 = (time: number, freq: number, dur: number) => {
    const osc = offline.createOscillator();
    const gain = offline.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 2.2, time);
    osc.frequency.exponentialRampToValueAtTime(freq, time + 0.035);
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.72, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  };

  const triggerKick = (time: number) => {
    const osc = offline.createOscillator();
    const gain = offline.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.08);
    gain.gain.setValueAtTime(0.9, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);
    osc.connect(gain);
    gain.connect(master);
    osc.start(time);
    osc.stop(time + 0.25);
  };

  const triggerSnare = (time: number) => {
    const src = offline.createBufferSource();
    src.buffer = noiseBuffer;
    const bp = offline.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1900;
    bp.Q.value = 0.8;
    const gain = offline.createGain();
    gain.gain.setValueAtTime(0.55, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(master);
    src.start(time);
    src.stop(time + 0.18);
  };

  const triggerHat = (time: number, open = false) => {
    const src = offline.createBufferSource();
    src.buffer = noiseBuffer;
    const hp = offline.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7800;
    const gain = offline.createGain();
    gain.gain.setValueAtTime(open ? 0.22 : 0.15, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + (open ? 0.18 : 0.045));
    src.connect(hp);
    hp.connect(gain);
    gain.connect(master);
    src.start(time);
    src.stop(time + (open ? 0.2 : 0.06));
  };

  const triggerPadChord = (time: number, freqs: number[], dur: number) => {
    for (const f of freqs) {
      const osc = offline.createOscillator();
      const lp = offline.createBiquadFilter();
      const gain = offline.createGain();
      osc.type = style === 'melodic' ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(f, time);
      lp.type = 'lowpass';
      lp.frequency.value = style === 'melodic' ? 1400 : 950;
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(0.075, time + 0.12);
      gain.gain.setValueAtTime(0.065, time + dur - 0.15);
      gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(master);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }
  };

  const kickSteps =
    style === 'drill'
      ? [0, 3, 6, 10, 12]
      : style === 'melodic'
        ? [0, 6, 10]
        : [0, 3, 8, 10, 14];
  const snareSteps = style === 'drill' ? [4, 12] : [4, 12];
  const chordRoots = [130.81, 103.83, 116.54, 98.0]; // C3, G#2, A#2, G2

  for (let bar = 0; bar < bars; bar++) {
    const barTime = bar * 16 * stepSec;
    const rootHz = chordRoots[bar % chordRoots.length];
    triggerPadChord(barTime, [rootHz * 2, rootHz * 2.378, rootHz * 2.996], 15.5 * stepSec);

    for (let step = 0; step < 16; step++) {
      const t = barTime + step * stepSec;
      if (kickSteps.includes(step)) {
        triggerKick(t);
        if (step === 0 || step === 10 || step === 6) {
          trigger808(t, rootHz / 2, stepSec * 4.5);
        }
      }
      if (snareSteps.includes(step)) {
        triggerSnare(t);
      }
      if (style === 'trap' && (step === 10 || step === 11)) {
        triggerHat(t);
        triggerHat(t + stepSec * 0.5);
      } else if (step % 2 === 0 || (style === 'drill' && step % 3 === 0)) {
        triggerHat(t, step === 14);
      }
    }
  }

  const rendered = await offline.startRendering();
  return [
    new Float32Array(rendered.getChannelData(0)),
    new Float32Array(rendered.getChannelData(1)),
  ];
}
