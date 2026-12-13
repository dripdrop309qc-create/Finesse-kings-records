import type { MusicalKey, MusicalScale } from '../types/studio';

export const MUSICAL_KEYS: MusicalKey[] = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
];

export const MUSICAL_SCALES: MusicalScale[] = [
  'Minor',
  'Major',
  'Pentatonic Minor',
  'Pentatonic Major',
  'Harmonic Minor',
  'Dorian',
  'Phrygian',
  'Blues',
  'Chromatic',
];

export const SCALE_INTERVALS: Record<MusicalScale, number[]> = {
  Chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  Major: [0, 2, 4, 5, 7, 9, 11],
  Minor: [0, 2, 3, 5, 7, 8, 10],
  Dorian: [0, 2, 3, 5, 7, 9, 10],
  Phrygian: [0, 1, 3, 5, 7, 8, 10],
  'Harmonic Minor': [0, 2, 3, 5, 7, 8, 11],
  'Pentatonic Major': [0, 2, 4, 7, 9],
  'Pentatonic Minor': [0, 3, 5, 7, 10],
  Blues: [0, 3, 5, 6, 7, 10],
};

export function keyToRootIndex(key: MusicalKey): number {
  return MUSICAL_KEYS.indexOf(key);
}

export function midiToNoteLabel(midi: number): string {
  if (!Number.isFinite(midi) || midi <= 0) return '--';
  const rounded = Math.round(midi);
  const note = MUSICAL_KEYS[((rounded % 12) + 12) % 12];
  const octave = Math.floor(rounded / 12) - 1;
  return `${note}${octave}`;
}

export function getScaleNoteNames(key: MusicalKey, scale: MusicalScale): string[] {
  const root = keyToRootIndex(key);
  const intervals = SCALE_INTERVALS[scale] ?? SCALE_INTERVALS.Minor;
  return intervals.map((iv) => MUSICAL_KEYS[(root + iv) % 12]);
}

export function detectPitchYINFrame(
  samples: Float32Array,
  sampleRate: number
): { freq: number; confidence: number } {
  const n = samples.length;
  const half = Math.floor(n / 2);
  if (half < 64) return { freq: 0, confidence: 0 };

  let energy = 0;
  for (let i = 0; i < n; i++) {
    energy += samples[i] * samples[i];
  }
  const rms = Math.sqrt(energy / n);
  if (rms < 0.0045) return { freq: 0, confidence: 0 };

  const minLag = Math.max(20, Math.floor(sampleRate / 950));
  const maxLag = Math.min(half - 2, Math.floor(sampleRate / 70));
  if (maxLag <= minLag) return { freq: 0, confidence: 0 };

  const diff = new Float32Array(maxLag + 1);
  diff[0] = 1;
  let runningSum = 0;

  for (let tau = 1; tau <= maxLag; tau++) {
    let sum = 0;
    for (let j = 0; j < half; j++) {
      const d = samples[j] - samples[j + tau];
      sum += d * d;
    }
    runningSum += sum;
    diff[tau] = runningSum > 0 ? (sum * tau) / runningSum : 1;
  }

  let bestTau = -1;
  for (let tau = minLag; tau < maxLag; tau++) {
    if (diff[tau] < 0.16) {
      while (tau + 1 < maxLag && diff[tau + 1] < diff[tau]) tau++;
      bestTau = tau;
      break;
    }
  }
  if (bestTau === -1) return { freq: 0, confidence: 0 };

  const confidence = Math.max(0, Math.min(1, 1 - diff[bestTau]));
  return { freq: sampleRate / bestTau, confidence };
}

export function quantizeMidiToScale(
  midiFloat: number,
  key: MusicalKey,
  scale: MusicalScale
): number {
  const root = keyToRootIndex(key);
  const intervals = SCALE_INTERVALS[scale] ?? SCALE_INTERVALS.Minor;
  const baseOctave = Math.floor(midiFloat / 12) - 1;
  let bestMidi = Math.round(midiFloat);
  let bestDist = Infinity;

  for (let oct = baseOctave - 1; oct <= baseOctave + 2; oct++) {
    for (let i = 0; i < intervals.length; i++) {
      const candidate = oct * 12 + root + intervals[i];
      const dist = Math.abs(candidate - midiFloat);
      if (dist < bestDist) {
        bestDist = dist;
        bestMidi = candidate;
      }
    }
  }
  return bestMidi;
}

/**
 * Offline YIN + Phase-Locked Pitch-Synchronous Overlap-Add (PSOLA) Pitch Correction
 * for rendering/baking pitch correction onto recorded vocal AudioBuffers cleanly.
 */
export function processOfflinePitchCorrection(
  input: Float32Array,
  sampleRate: number,
  options: {
    key: MusicalKey;
    scale: MusicalScale;
    retuneSpeed: number;
    correctionStrength: number;
    humanize: number;
    manualShiftSemitones: number;
  }
): Float32Array {
  const len = input.length;
  const output = new Float32Array(len);
  if (len === 0) return output;

  const ringSize = 8192;
  const ringMask = ringSize - 1;
  const ring = new Float32Array(ringSize);
  const analysisSize = 1536;
  const half = analysisSize / 2;
  const diff = new Float32Array(half);
  const hop = 256;

  const minLag = Math.max(20, Math.floor(sampleRate / 950));
  const maxLag = Math.min(half - 2, Math.floor(sampleRate / 70));

  const windowSize = 1536;
  const halfWin = windowSize / 2;
  const safetyLead = 32;
  const initialLead = 1024;

  let readPhaseA = 0;
  let readPhaseB = halfWin;
  let readPtrA = 0;
  let readPtrB = 0;
  let smoothedRatio = Math.max(
    0.52,
    Math.min(1.94, Math.pow(2, options.manualShiftSemitones / 12))
  );
  let lastPeriod = 0;

  const readInterp = (ptr: number) => {
    const wrapped = ((ptr % ringSize) + ringSize) % ringSize;
    const i0 = Math.floor(wrapped) & ringMask;
    const i1 = (i0 + 1) & ringMask;
    const f = wrapped - Math.floor(wrapped);
    return ring[i0] * (1 - f) + ring[i1] * f;
  };

  const computePhaseLockedResetPtr = (
    writeIdx: number,
    otherPtr: number,
    ratio: number
  ): number => {
    const minStartDelay = safetyLead + Math.max(0, Math.ceil(windowSize * (ratio - 1)));
    const maxStartDelay =
      ringSize - 512 - Math.max(0, Math.ceil(windowSize * (1 - ratio)));
    const idealDelay = Math.min(maxStartDelay - 256, minStartDelay + 320);

    if (lastPeriod >= minLag && lastPeriod <= maxLag) {
      const otherDelay = ((writeIdx - otherPtr) % ringSize + ringSize) % ringSize;
      const m = Math.round((idealDelay - otherDelay) / lastPeriod);
      let candidateDelay = otherDelay + m * lastPeriod;
      while (candidateDelay < minStartDelay) candidateDelay += lastPeriod;
      while (candidateDelay > maxStartDelay) candidateDelay -= lastPeriod;
      if (candidateDelay >= minStartDelay && candidateDelay <= maxStartDelay) {
        return ((writeIdx - candidateDelay) % ringSize + ringSize) % ringSize;
      }
    }
    return ((writeIdx - idealDelay) % ringSize + ringSize) % ringSize;
  };

  const totalSamples = len + initialLead;
  for (let n = 0; n < totalSamples; n++) {
    const writeIdx = n & ringMask;
    ring[writeIdx] = n < len ? input[n] : 0;

    if (n === initialLead) {
      readPtrA = ((writeIdx - initialLead) % ringSize + ringSize) % ringSize;
      readPtrB = ((writeIdx - initialLead) % ringSize + ringSize) % ringSize;
    }

    if (n >= analysisSize && n % hop === 0) {
      let energy = 0;
      for (let k = 0; k < analysisSize; k++) {
        const s = ring[(n - analysisSize + 1 + k) & ringMask];
        energy += s * s;
      }
      const rms = Math.sqrt(energy / analysisSize);
      if (rms >= 0.004) {
        let runningSum = 0;
        let bestTau = -1;
        for (let tau = 1; tau <= maxLag; tau++) {
          let sum = 0;
          for (let j = 0; j < half; j++) {
            const a = ring[(n - analysisSize + 1 + j) & ringMask];
            const b = ring[(n - analysisSize + 1 + j + tau) & ringMask];
            const d = a - b;
            sum += d * d;
          }
          runningSum += sum;
          diff[tau] = runningSum > 0 ? (sum * tau) / runningSum : 1;
        }
        for (let tau = minLag; tau < maxLag; tau++) {
          if (diff[tau] < 0.14) {
            while (tau + 1 < maxLag && diff[tau + 1] < diff[tau]) tau++;
            bestTau = tau;
            break;
          }
        }
        if (bestTau === -1) {
          let minVal = 1;
          for (let tau = minLag; tau < maxLag; tau++) {
            if (diff[tau] < minVal) {
              minVal = diff[tau];
              bestTau = tau;
            }
          }
          if (minVal > 0.34) bestTau = -1;
        }
        if (bestTau !== -1) {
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
          const freq = sampleRate / refinedTau;
          if (freq > 65 && freq < 950) {
            lastPeriod = refinedTau;
            const detectedMidi = 69 + 12 * Math.log2(freq / 440);
            const snappedMidi = quantizeMidiToScale(detectedMidi, options.key, options.scale);
            let delta = snappedMidi - detectedMidi;
            const deadzoneCents = (options.humanize / 100) * 32;
            if (Math.abs(delta * 100) < deadzoneCents) delta *= 0.15;
            const corrected =
              detectedMidi +
              delta * (options.correctionStrength / 100) +
              options.manualShiftSemitones;
            const targetRatio = Math.max(
              0.52,
              Math.min(1.94, Math.pow(2, (corrected - detectedMidi) / 12))
            );
            const alpha = 0.04 + Math.pow(options.retuneSpeed / 100, 1.75) * 0.9;
            smoothedRatio += (targetRatio - smoothedRatio) * alpha;
          }
        } else {
          lastPeriod = 0;
        }
      } else {
        lastPeriod = 0;
      }
    }

    if (n >= initialLead) {
      const winA = 0.5 * (1 - Math.cos((2 * Math.PI * readPhaseA) / windowSize));
      const winB = 0.5 * (1 - Math.cos((2 * Math.PI * readPhaseB) / windowSize));
      const outIdx = n - initialLead;
      if (outIdx < len) {
        output[outIdx] = readInterp(readPtrA) * winA + readInterp(readPtrB) * winB;
      }

      readPtrA = (readPtrA + smoothedRatio) % ringSize;
      readPtrB = (readPtrB + smoothedRatio) % ringSize;
      readPhaseA++;
      readPhaseB++;

      if (readPhaseA >= windowSize) {
        readPhaseA = 0;
        readPtrA = computePhaseLockedResetPtr(writeIdx, readPtrB, smoothedRatio);
      }
      if (readPhaseB >= windowSize) {
        readPhaseB = 0;
        readPtrB = computePhaseLockedResetPtr(writeIdx, readPtrA, smoothedRatio);
      }
    }
  }

  return output;
}

