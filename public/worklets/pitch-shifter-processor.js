// Real-Time Monophonic YIN Pitch Detector + Dual-Pointer Hann Overlap-Add Pitch Shifter
// Runs on the Web Audio API AudioWorklet rendering thread.

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function midiToNoteName(midi) {
  if (!Number.isFinite(midi) || midi <= 0) return '--';
  const rounded = Math.round(midi);
  const name = NOTE_NAMES[((rounded % 12) + 12) % 12];
  const octave = Math.floor(rounded / 12) - 1;
  return `${name}${octave}`;
}

class FinessePitchShifterProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ringSize = 8192;
    this.ringBuffer = new Float32Array(this.ringSize);
    this.writeIdx = 0;

    // Analysis buffer for YIN pitch detection
    this.analysisSize = 1536;
    this.analysisBuf = new Float32Array(this.analysisSize);
    this.yinDiff = new Float32Array(Math.floor(this.analysisSize / 2));
    this.samplesSinceAnalysis = 0;
    this.analysisHop = 256; // ~5.3ms at 48kHz for responsive live retuning

    // Dual-pointer overlap-add grain shifters with safety margin
    this.windowSize = 1536;
    this.halfWindow = this.windowSize / 2;
    this.safetyLead = 24;
    this.readPhaseA = 0;
    this.readPhaseB = this.halfWindow;
    this.readPtrA = 0;
    this.readPtrB = 0;
    this.initializedPtrs = false;

    // DSP Parameters
    this.enabled = false;
    this.rootNote = 0; // C = 0 .. B = 11
    this.scaleIntervals = [0, 2, 3, 5, 7, 8, 10]; // Minor default
    this.retuneSpeed = 75; // 0..100
    this.correctionStrength = 85; // 0..100
    this.humanize = 20; // 0..100
    this.manualShiftSemitones = 0;

    // State
    this.smoothedRatio = 1.0;
    this.wetBlend = 0.0;
    this.lastPeriod = 0;
    this.lastDetectedFreq = 0;
    this.lastTargetFreq = 0;
    this.lastDetectedMidi = 0;
    this.lastTargetMidi = 0;
    this.lastConfidence = 0;
    this.lastActive = false;
    this.telemetryCounter = 0;

    // Optional raw PCM capture for recording straight from worklet
    this.isCapturing = false;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg) return;
      if (msg.type === 'config') {
        if (typeof msg.enabled === 'boolean') this.enabled = msg.enabled;
        if (typeof msg.rootNote === 'number') this.rootNote = msg.rootNote;
        if (Array.isArray(msg.scaleIntervals)) this.scaleIntervals = msg.scaleIntervals;
        if (typeof msg.retuneSpeed === 'number') this.retuneSpeed = msg.retuneSpeed;
        if (typeof msg.correctionStrength === 'number') this.correctionStrength = msg.correctionStrength;
        if (typeof msg.humanize === 'number') this.humanize = msg.humanize;
        if (typeof msg.manualShiftSemitones === 'number') this.manualShiftSemitones = msg.manualShiftSemitones;
      } else if (msg.type === 'capture') {
        this.isCapturing = Boolean(msg.active);
      }
    };
  }

  quantizeMidi(midiFloat) {
    const intervals = this.scaleIntervals && this.scaleIntervals.length > 0
      ? this.scaleIntervals
      : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

    let bestMidi = Math.round(midiFloat);
    let bestDist = Infinity;

    const baseOctave = Math.floor(midiFloat / 12) - 1;
    for (let oct = baseOctave - 1; oct <= baseOctave + 2; oct++) {
      for (let i = 0; i < intervals.length; i++) {
        const candidate = oct * 12 + this.rootNote + intervals[i];
        const dist = Math.abs(candidate - midiFloat);
        if (dist < bestDist) {
          bestDist = dist;
          bestMidi = candidate;
        }
      }
    }
    return bestMidi;
  }

  detectPitchYIN(sr) {
    const half = Math.floor(this.analysisSize / 2);
    const minLag = Math.max(20, Math.floor(sr / 950)); // ~950 Hz max vocal
    const maxLag = Math.min(half - 2, Math.floor(sr / 70)); // ~70 Hz min vocal

    // RMS noise gate so quiet room hiss does not trigger pitch tracking
    let energy = 0;
    for (let i = 0; i < this.analysisSize; i++) {
      const s = this.analysisBuf[i];
      energy += s * s;
    }
    const rms = Math.sqrt(energy / this.analysisSize);
    if (rms < 0.0045) {
      return { freq: 0, confidence: 0 };
    }

    const diff = this.yinDiff;
    diff[0] = 1;
    let runningSum = 0;

    for (let tau = 1; tau <= maxLag; tau++) {
      let sum = 0;
      for (let j = 0; j < half; j++) {
        const d = this.analysisBuf[j] - this.analysisBuf[j + tau];
        sum += d * d;
      }
      runningSum += sum;
      diff[tau] = runningSum > 0 ? (sum * tau) / runningSum : 1;
    }

    const threshold = 0.14;
    let bestTau = -1;
    for (let tau = minLag; tau < maxLag; tau++) {
      if (diff[tau] < threshold) {
        while (tau + 1 < maxLag && diff[tau + 1] < diff[tau]) {
          tau++;
        }
        bestTau = tau;
        break;
      }
    }

    // Fallback to strongest periodic minimum for breathy vocals
    if (bestTau === -1) {
      let minVal = 1;
      for (let tau = minLag; tau < maxLag; tau++) {
        if (diff[tau] < minVal) {
          minVal = diff[tau];
          bestTau = tau;
        }
      }
      if (minVal > 0.34 || bestTau === -1) {
        return { freq: 0, confidence: 0 };
      }
    }

    // Parabolic interpolation around bestTau for sub-sample frequency precision
    let refinedTau = bestTau;
    if (bestTau > 1 && bestTau < maxLag - 1) {
      const s0 = diff[bestTau - 1];
      const s1 = diff[bestTau];
      const s2 = diff[bestTau + 1];
      const denom = 2 * s1 - s2 - s0;
      if (Math.abs(denom) > 1e-6) {
        refinedTau = bestTau + (s2 - s0) / (2 * denom);
      }
    }

    const confidence = Math.max(0, Math.min(1, 1 - diff[bestTau]));
    const freq = sr / refinedTau;
    return { freq, period: refinedTau, confidence };
  }

  readInterpolated(ptr) {
    const mask = this.ringSize - 1;
    const wrapped = ((ptr % this.ringSize) + this.ringSize) % this.ringSize;
    const i0 = Math.floor(wrapped) & mask;
    const i1 = (i0 + 1) & mask;
    const frac = wrapped - Math.floor(wrapped);
    return this.ringBuffer[i0] * (1 - frac) + this.ringBuffer[i1] * frac;
  }

  computePhaseLockedResetPtr(writeIdx, otherPtr, ratio, sr) {
    const minStartDelay = this.safetyLead + Math.max(0, Math.ceil(this.windowSize * (ratio - 1)));
    const maxStartDelay =
      this.ringSize - 512 - Math.max(0, Math.ceil(this.windowSize * (1 - ratio)));
    const idealDelay = Math.min(maxStartDelay - 256, minStartDelay + 320);

    const minPeriod = Math.max(20, sr / 950);
    const maxPeriod = Math.min(Math.floor(this.analysisSize / 2) - 2, sr / 70);
    if (this.lastPeriod >= minPeriod && this.lastPeriod <= maxPeriod) {
      const otherDelay = ((writeIdx - otherPtr) % this.ringSize + this.ringSize) % this.ringSize;
      const m = Math.round((idealDelay - otherDelay) / this.lastPeriod);
      let candidateDelay = otherDelay + m * this.lastPeriod;
      while (candidateDelay < minStartDelay) candidateDelay += this.lastPeriod;
      while (candidateDelay > maxStartDelay) candidateDelay -= this.lastPeriod;
      if (candidateDelay >= minStartDelay && candidateDelay <= maxStartDelay) {
        return ((writeIdx - candidateDelay) % this.ringSize + this.ringSize) % this.ringSize;
      }
    }
    return ((writeIdx - idealDelay) % this.ringSize + this.ringSize) % this.ringSize;
  }

  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || input.length === 0 || !output || output.length === 0) {
      return true;
    }

    const inCh = input[0];
    const outCh0 = output[0];
    const outCh1 = output[1];
    const blockLen = inCh.length;
    const sr = sampleRate;
    const mask = this.ringSize - 1;

    if (!this.initializedPtrs) {
      this.readPtrA = (this.writeIdx - this.windowSize - this.safetyLead + this.ringSize) & mask;
      this.readPtrB = (this.writeIdx - this.windowSize - this.safetyLead + this.ringSize) & mask;
      this.initializedPtrs = true;
    }

    if (this.isCapturing) {
      const copy = new Float32Array(inCh);
      this.port.postMessage({ type: 'pcm', buffer: copy }, [copy.buffer]);
    }

    const targetBlend = this.enabled ? 1.0 : 0.0;

    for (let i = 0; i < blockLen; i++) {
      const sample = inCh[i];
      this.ringBuffer[this.writeIdx] = sample;

      // Run YIN analysis every analysisHop samples
      this.samplesSinceAnalysis++;
      if (this.samplesSinceAnalysis >= this.analysisHop) {
        this.samplesSinceAnalysis = 0;
        let idx = (this.writeIdx - this.analysisSize + 1) & mask;
        for (let k = 0; k < this.analysisSize; k++) {
          this.analysisBuf[k] = this.ringBuffer[idx];
          idx = (idx + 1) & mask;
        }
        const { freq, period, confidence } = this.detectPitchYIN(sr);
        if (freq > 65 && freq < 950 && confidence > 0.56) {
          this.lastPeriod = period;
          const detectedMidi = 69 + 12 * Math.log2(freq / 440);
          const snappedMidi = this.quantizeMidi(detectedMidi);

          // Humanization deadzone lets natural vibrato pass within +/- deadzoneCents
          const centsFromTarget = (snappedMidi - detectedMidi) * 100;
          const deadzoneCents = (this.humanize / 100) * 32;
          let effectiveDelta = snappedMidi - detectedMidi;
          if (Math.abs(centsFromTarget) < deadzoneCents) {
            effectiveDelta *= 0.15;
          }

          const strengthFactor = this.correctionStrength / 100;
          const correctedMidi = detectedMidi + effectiveDelta * strengthFactor + this.manualShiftSemitones;
          const targetRatio = Math.max(0.52, Math.min(1.94, Math.pow(2, (correctedMidi - detectedMidi) / 12)));

          this.lastDetectedFreq = freq;
          this.lastDetectedMidi = detectedMidi;
          this.lastTargetMidi = correctedMidi;
          this.lastTargetFreq = 440 * Math.pow(2, (correctedMidi - 69) / 12);
          this.lastConfidence = confidence;
          this.lastActive = true;

          // Retune speed smoothing: 100 -> instant snap, 0 -> slow natural glide
          const alpha = 0.03 + Math.pow(this.retuneSpeed / 100, 1.75) * 0.89;
          this.smoothedRatio += (targetRatio - this.smoothedRatio) * alpha;
        } else {
          this.lastPeriod = 0;
          this.lastActive = false;
          const manualOnlyRatio = Math.max(0.52, Math.min(1.94, Math.pow(2, this.manualShiftSemitones / 12)));
          this.smoothedRatio += (manualOnlyRatio - this.smoothedRatio) * 0.08;
        }
      }

      // Click-free wet/dry transition when toggling Pitch Tune ON/OFF
      this.wetBlend += (targetBlend - this.wetBlend) * 0.015;

      const ratio = this.smoothedRatio;
      const normA = this.readPhaseA / this.windowSize;
      const normB = this.readPhaseB / this.windowSize;
      const winA = 0.5 * (1 - Math.cos(2 * Math.PI * normA));
      const winB = 0.5 * (1 - Math.cos(2 * Math.PI * normB));

      const shiftedSample =
        this.readInterpolated(this.readPtrA) * winA +
        this.readInterpolated(this.readPtrB) * winB;

      this.readPtrA = (this.readPtrA + ratio) % this.ringSize;
      this.readPtrB = (this.readPtrB + ratio) % this.ringSize;

      this.readPhaseA++;
      this.readPhaseB++;

      if (this.readPhaseA >= this.windowSize) {
        this.readPhaseA = 0;
        this.readPtrA = this.computePhaseLockedResetPtr(this.writeIdx, this.readPtrB, ratio, sr);
      }
      if (this.readPhaseB >= this.windowSize) {
        this.readPhaseB = 0;
        this.readPtrB = this.computePhaseLockedResetPtr(this.writeIdx, this.readPtrA, ratio, sr);
      }

      const outSample = sample * (1 - this.wetBlend) + shiftedSample * this.wetBlend;
      outCh0[i] = outSample;
      if (outCh1) outCh1[i] = outSample;

      this.writeIdx = (this.writeIdx + 1) & mask;
    }

    this.telemetryCounter += blockLen;
    if (this.telemetryCounter >= 1200) {
      this.telemetryCounter = 0;
      const centsOff = this.lastActive ? (this.lastDetectedMidi - Math.round(this.lastDetectedMidi)) * 100 : 0;
      this.port.postMessage({
        type: 'telemetry',
        data: {
          detectedFreq: this.lastActive ? this.lastDetectedFreq : 0,
          targetFreq: this.lastActive ? this.lastTargetFreq : 0,
          detectedMidi: this.lastActive ? this.lastDetectedMidi : 0,
          targetMidi: this.lastActive ? this.lastTargetMidi : 0,
          detectedNote: this.lastActive ? midiToNoteName(this.lastDetectedMidi) : '--',
          targetNote: this.lastActive ? midiToNoteName(this.lastTargetMidi) : '--',
          centsOff,
          confidence: this.lastActive ? this.lastConfidence : 0,
          pitchRatio: this.smoothedRatio,
          active: this.lastActive,
        },
      });
    }

    return true;
  }
}

registerProcessor('finesse-pitch-shifter', FinessePitchShifterProcessor);
