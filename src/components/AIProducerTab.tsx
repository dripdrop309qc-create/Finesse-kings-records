import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  KeyRound,
  Mic2,
  Sliders,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type {
  AILyricsResult,
  AIProducerRecommendation,
  MusicalKey,
  MusicalScale,
  VocalEffectsChain,
} from '../types/studio';

interface AIProducerTabProps {
  bpm: number;
  musicalKey: MusicalKey;
  scale: MusicalScale;
  activePresetName: string | null;
  trackCount: number;
  sampleRate: number;
  workletSupported: boolean;
  supportedMimeType: string;
  latencyCompensationMs: number;
  onLatencyCompensationChange: (ms: number) => void;
  onApplyRecommendedChain: (
    chain: Partial<VocalEffectsChain>,
    recommendedKey?: MusicalKey,
    recommendedScale?: MusicalScale
  ) => void;
  onSaveGeneratedPreset: (
    name: string,
    category: string,
    description: string,
    chain: Partial<VocalEffectsChain>,
    recommendedScale: MusicalScale
  ) => Promise<void>;
}

const SOUND_STARTERS = [
  {
    label: 'Crystal Melodic Trap',
    goal: 'Crisp melodic trap vocal with fast pitch lock, bright 8k air, tight 4:1 punch, and atmospheric wide reverb that clears heavy 808s.',
    vibe: 'Melodic Rap / Late Night Luxury',
  },
  {
    label: 'Warm Silk R&B',
    goal: 'Velvety modern R&B vocal with natural humanization, lush stereo chorus, warm 140Hz body, smooth tape echo, and glossy plate tail.',
    vibe: 'Modern R&B / Smooth Vocals',
  },
  {
    label: 'Gritty Detroit / Punch',
    goal: 'Aggressive in-your-face rap vocal with tight low-cut at 120Hz, forward 3kHz bite, fast compressor attack, subtle analog saturation, and short room slap.',
    vibe: 'Detroit Rap / Raw Pocket',
  },
  {
    label: 'Dark Spatial Drill',
    goal: 'Dark moody drill vocal with minor scale pitch snap, subtle deep throat saturation, dark low-pass rolloff, and cavernous stereo delay.',
    vibe: 'Dark Melodic Drill',
  },
];

export const AIProducerTab: React.FC<AIProducerTabProps> = ({
  bpm,
  musicalKey,
  scale,
  activePresetName,
  trackCount,
  sampleRate,
  workletSupported,
  supportedMimeType,
  latencyCompensationMs,
  onLatencyCompensationChange,
  onApplyRecommendedChain,
  onSaveGeneratedPreset,
}) => {
  const [goal, setGoal] = useState(
    'Crisp melodic trap vocal that cuts cleanly through heavy 808s without harshness'
  );
  const [vibe, setVibe] = useState('Melodic Rap / Late Night Luxury');
  const [isLoadingChain, setIsLoadingChain] = useState(false);
  const [chainError, setChainError] = useState<string | null>(null);
  const [recommendation, setRecommendation] = useState<AIProducerRecommendation | null>(null);
  const [presetNameDraft, setPresetNameDraft] = useState('');
  const [appliedBanner, setAppliedBanner] = useState(false);
  const [savedPresetBanner, setSavedPresetBanner] = useState(false);

  const [lyricTopic, setLyricTopic] = useState('Late night studio grind, chasing crowns in gold');
  const [lyricSubgenre, setLyricSubgenre] = useState('Melodic Rap');
  const [isLoadingLyrics, setIsLoadingLyrics] = useState(false);
  const [lyricError, setLyricError] = useState<string | null>(null);
  const [lyrics, setLyrics] = useState<AILyricsResult | null>(null);
  const [copiedSheet, setCopiedSheet] = useState(false);

  useEffect(() => {
    if (recommendation?.suggestedPresetName) {
      setPresetNameDraft(recommendation.suggestedPresetName);
    }
  }, [recommendation]);

  const handleRequestMixChain = async () => {
    setIsLoadingChain(true);
    setChainError(null);
    setAppliedBanner(false);
    setSavedPresetBanner(false);
    try {
      const res = await fetch('/api/ai/producer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goal,
          vibe,
          bpm,
          musicalKey,
          scale,
          currentPresetName: activePresetName,
          trackCount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to get AI Vocal Assistant recommendation.');
      }
      setRecommendation(data as AIProducerRecommendation);
    } catch (err) {
      setChainError(err instanceof Error ? err.message : 'AI Vocal Assistant request failed.');
    } finally {
      setIsLoadingChain(false);
    }
  };

  const handleSavePresetFromAI = async () => {
    if (!recommendation) return;
    const cleanName = presetNameDraft.trim() || recommendation.suggestedPresetName || 'AI Custom Vocal';
    await onSaveGeneratedPreset(
      cleanName,
      recommendation.presetCategory || 'AI Engineered',
      recommendation.explanation.slice(0, 140),
      recommendation.recommendedChain,
      recommendation.recommendedScale
    );
    setSavedPresetBanner(true);
  };

  const handleGenerateLyrics = async () => {
    setIsLoadingLyrics(true);
    setLyricError(null);
    setCopiedSheet(false);
    try {
      const res = await fetch('/api/ai/lyrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: lyricTopic,
          subgenre: lyricSubgenre,
          bpm,
          musicalKey,
          scale,
          mood: vibe,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate song sheet.');
      }
      setLyrics(data as AILyricsResult);
    } catch (err) {
      setLyricError(err instanceof Error ? err.message : 'AI Song Assistant request failed.');
    } finally {
      setIsLoadingLyrics(false);
    }
  };

  const handleCopyLyricsSheet = async () => {
    if (!lyrics) return;
    const text = [
      `FINESSE KINGS RECORDS — SONG SHEET (${bpm} BPM · ${musicalKey} ${scale})`,
      '',
      'HOOK:',
      ...(lyrics.hook ?? []),
      '',
      'VERSE BARS:',
      ...(lyrics.verseBars ?? []),
      '',
      `AD-LIBS: ${(lyrics.adlibs ?? []).join(' · ')}`,
      `FLOW & CADENCE: ${lyrics.flowAndCadence ?? ''}`,
      `DELIVERY: ${lyrics.deliveryNotes ?? ''}`,
      '',
      'SONG STRUCTURE:',
      ...(lyrics.songStructure ?? []),
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedSheet(true);
      window.setTimeout(() => setCopiedSheet(false), 2400);
    } catch {
      // Clipboard fallback ignored if blocked in non-HTTPS iframe
    }
  };

  return (
    <div className="space-y-4 lg:grid lg:grid-cols-12 lg:gap-6 lg:space-y-0">
      {/* Left: AI Vocal Assistant & Preset Generator */}
      <div className="space-y-4 lg:col-span-6">
        <div className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4">
          <div className="mb-3">
            <h2 className="font-display text-base font-bold text-[#F7F5F0] flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#D4AF37]" />
              AI Vocal Assistant & Preset Generator
            </h2>
            <p className="text-xs text-[#9CA3AF]">
              Describe the vocal sound you want to generate real DSP settings, key/scale tuning & mix explanations ({bpm} BPM · {musicalKey} {scale})
            </p>
          </div>

          {/* Quick Sound Prompts */}
          <div className="mb-3 flex flex-wrap gap-1.5">
            {SOUND_STARTERS.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => {
                  setGoal(s.goal);
                  setVibe(s.vibe);
                }}
                className="min-h-[32px] rounded-lg border border-white/10 bg-[#14141D] px-2.5 text-[11px] font-semibold text-[#D1D5DB] hover:border-[#D4AF37]/50 hover:text-[#F5C451]"
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#D1D5DB]">
                Describe Desired Vocal Sound
              </label>
              <textarea
                rows={3}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#14141D] p-3 text-sm text-[#F7F5F0] focus:border-[#D4AF37] focus:outline-none"
                placeholder="Describe brightness, pitch snap, warmth, reverb space, punch, or artist style..."
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#D1D5DB]">
                Genre / Vocal Vibe
              </label>
              <input
                type="text"
                value={vibe}
                onChange={(e) => setVibe(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#14141D] px-3 text-sm text-[#F7F5F0] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={isLoadingChain}
              onClick={handleRequestMixChain}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5C451] text-sm font-bold text-[#070709] transition hover:opacity-95 disabled:opacity-50"
            >
              <Wand2 className="h-4 w-4" />
              <span>
                {isLoadingChain
                  ? 'Engineering Vocal Chain & Preset...'
                  : 'Generate Vocal Chain & Custom Preset'}
              </span>
            </button>
          </div>

          {chainError && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <p>{chainError}</p>
            </div>
          )}

          {recommendation && (
            <div className="mt-4 space-y-3.5 rounded-xl border border-[#D4AF37]/30 bg-[#070709] p-3.5">
              <div>
                <div className="text-[11px] font-semibold text-[#C084FC]">
                  {recommendation.presetCategory || 'AI Custom Chain'}
                </div>
                <h3 className="font-display text-sm font-bold text-[#F5C451]">
                  {recommendation.headline}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#D1D5DB]">
                  {recommendation.explanation}
                </p>
              </div>

              {/* Recommended Key & Scale Box */}
              <div className="rounded-xl border border-[#8B5CF6]/30 bg-[#0E0E14] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#E9D5FF]">
                    <KeyRound className="h-3.5 w-3.5 text-[#C084FC]" />
                    <span>
                      Recommended Key & Scale: {recommendation.recommendedKey}{' '}
                      {recommendation.recommendedScale}
                    </span>
                  </div>
                </div>
                {recommendation.keyScaleReason && (
                  <p className="mt-1 text-[11px] leading-relaxed text-[#9CA3AF]">
                    {recommendation.keyScaleReason}
                  </p>
                )}
              </div>

              {/* Full Real DSP Readout */}
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-[#0E0E14] p-2.5 font-mono-tabular text-[11px] text-[#D1D5DB]">
                <div>
                  Tune:{' '}
                  {recommendation.recommendedChain.pitchEnabled
                    ? `${Math.round(recommendation.recommendedChain.retuneSpeed ?? 70)}%`
                    : 'Off'}
                </div>
                <div>Humanize: {Math.round(recommendation.recommendedChain.humanize ?? 25)}%</div>
                <div>Comp: {recommendation.recommendedChain.compRatio ?? 4}:1</div>
                <div>HPF: {Math.round(recommendation.recommendedChain.highPassHz ?? 90)} Hz</div>
                <div>Air: +{recommendation.recommendedChain.highGainDb ?? 3} dB</div>
                <div>Drive: {Math.round((recommendation.recommendedChain.driveAmount ?? 0) * 100)}%</div>
                <div>Chorus: {Math.round((recommendation.recommendedChain.chorusMix ?? 0) * 100)}%</div>
                <div>Delay: {Math.round((recommendation.recommendedChain.delayMix ?? 0) * 100)}%</div>
                <div>Reverb: {Math.round((recommendation.recommendedChain.reverbMix ?? 0.2) * 100)}%</div>
              </div>

              {/* Mixing Settings Explanation Breakdown */}
              {recommendation.mixingBreakdown && recommendation.mixingBreakdown.length > 0 && (
                <div className="space-y-1.5 border-t border-white/10 pt-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F5C451]">
                    <Sliders className="h-3.5 w-3.5" />
                    <span>Why These Mix Settings Work</span>
                  </div>
                  <div className="space-y-1.5">
                    {recommendation.mixingBreakdown.map((item, idx) => (
                      <div key={idx} className="rounded-lg bg-[#0E0E14] px-2.5 py-2 text-[11px]">
                        <div className="font-semibold text-[#F7F5F0]">
                          {item.stage} <span className="font-mono-tabular text-[#C084FC]">({item.setting})</span>
                        </div>
                        <div className="mt-0.5 text-[#9CA3AF]">{item.reason}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* iPhone Recording Improvements & Arrangement Tips */}
              {recommendation.recordingImprovements && recommendation.recordingImprovements.length > 0 && (
                <div className="border-t border-white/10 pt-2.5">
                  <div className="text-xs font-semibold text-[#C084FC] mb-1">
                    Booth & Recording Improvements
                  </div>
                  <ul className="space-y-1 text-xs text-[#D1D5DB]">
                    {recommendation.recordingImprovements.map((tip, idx) => (
                      <li key={idx}>• {tip}</li>
                    ))}
                  </ul>
                </div>
              )}

              {recommendation.arrangementTips && recommendation.arrangementTips.length > 0 && (
                <div className="border-t border-white/10 pt-2.5">
                  <div className="text-xs font-semibold text-[#9CA3AF] mb-1">
                    Mix & Layering Tips
                  </div>
                  <ul className="space-y-1 text-xs text-[#9CA3AF]">
                    {recommendation.arrangementTips.map((tip, idx) => (
                      <li key={idx}>• {tip}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Apply Actions */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    onApplyRecommendedChain(
                      recommendation.recommendedChain,
                      recommendation.recommendedKey,
                      recommendation.recommendedScale
                    );
                    setAppliedBanner(true);
                  }}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#8B5CF6] px-3 text-xs font-bold text-white hover:bg-[#7C3AED]"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    {appliedBanner
                      ? 'Chain & Key Applied'
                      : `Apply Chain + ${recommendation.recommendedKey} ${recommendation.recommendedScale}`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onApplyRecommendedChain(recommendation.recommendedChain);
                    setAppliedBanner(true);
                  }}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#14141D] px-3 text-xs font-semibold text-[#F7F5F0] hover:border-[#D4AF37]"
                >
                  <span>Apply FX Only</span>
                </button>
              </div>

              {/* AI Preset Generator Save Bar */}
              <div className="border-t border-white/10 pt-3">
                <label className="mb-1 block text-[11px] font-medium text-[#D1D5DB]">
                  Save Generated Chain as Custom Preset
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={presetNameDraft}
                    onChange={(e) => setPresetNameDraft(e.target.value)}
                    placeholder="Preset name..."
                    className="min-h-[40px] flex-1 rounded-xl border border-white/10 bg-[#14141D] px-3 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSavePresetFromAI()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3.5 text-xs font-extrabold text-[#070709]"
                  >
                    <BookmarkPlus className="h-4 w-4" />
                    <span>{savedPresetBanner ? 'Saved!' : 'Save Preset'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* iPhone Studio Calibration & Audio Hardware Info */}
        <div className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4 space-y-3">
          <h2 className="font-display text-sm font-bold text-[#F7F5F0] flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[#8B5CF6]" />
            iPhone Hardware & Latency Calibration
          </h2>

          <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-[#070709] p-3 font-mono-tabular text-xs">
            <div>
              <div className="text-[11px] text-[#9CA3AF]">Sample Rate</div>
              <div className="font-bold text-[#F5C451]">{(sampleRate / 1000).toFixed(1)} kHz</div>
            </div>
            <div>
              <div className="text-[11px] text-[#9CA3AF]">DSP Pitch Worklet</div>
              <div className="font-bold text-[#C084FC]">
                {workletSupported ? 'Active' : 'Fallback'}
              </div>
            </div>
            <div className="col-span-2">
              <div className="text-[11px] text-[#9CA3AF]">Native MediaRecorder Format</div>
              <div className="truncate font-bold text-[#F7F5F0]">
                {supportedMimeType || 'WAV PCM Engine'}
              </div>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs text-[#D1D5DB]">
              <span>Auto-Align Vocal Overdub Offset</span>
              <span className="font-mono-tabular text-[#F5C451]">
                {latencyCompensationMs} ms
              </span>
            </div>
            <input
              type="range"
              min={-250}
              max={0}
              step={5}
              value={latencyCompensationMs}
              onChange={(e) => onLatencyCompensationChange(Number(e.target.value))}
              className="studio-slider w-full"
            />
            <p className="mt-1 text-[11px] text-[#9CA3AF]">
              Automatically shifts newly overdubbed vocal takes earlier to match iPhone speaker/mic latency.
            </p>
          </div>
        </div>
      </div>

      {/* Right: AI Song Assistant (Ideas, Rhymes, Hook, Structure, Flow & Recording Coach) */}
      <div className="space-y-4 lg:col-span-6">
        <div className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4">
          <div className="mb-3">
            <h2 className="font-display text-base font-bold text-[#F7F5F0] flex items-center gap-2">
              <Mic2 className="h-4 w-4 text-[#C084FC]" />
              AI Song Assistant & Flow Coach
            </h2>
            <p className="text-xs text-[#9CA3AF]">
              Song concepts, rhyme pockets, hooks, structure, flow cadence & booth advice timed to {bpm} BPM in {musicalKey} {scale}
            </p>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#D1D5DB]">
                  Subgenre Pocket
                </label>
                <select
                  value={lyricSubgenre}
                  onChange={(e) => setLyricSubgenre(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#14141D] px-3 text-sm text-[#F7F5F0] focus:border-[#8B5CF6] focus:outline-none"
                >
                  <option value="Melodic Rap">Melodic Rap</option>
                  <option value="Trap">Trap</option>
                  <option value="R&B">R&B</option>
                  <option value="Drill">Drill</option>
                  <option value="Detroit Rap">Detroit Rap</option>
                  <option value="Country Rap">Country Rap</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#D1D5DB]">
                  Theme / Song Prompt
                </label>
                <input
                  type="text"
                  value={lyricTopic}
                  onChange={(e) => setLyricTopic(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#14141D] px-3 text-sm text-[#F7F5F0] focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={isLoadingLyrics}
              onClick={handleGenerateLyrics}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#8B5CF6] text-sm font-bold text-white transition hover:bg-[#7C3AED] disabled:opacity-50"
            >
              <span>
                {isLoadingLyrics
                  ? 'Building Song Blueprint...'
                  : 'Generate Song Ideas, Rhymes, Hook & Flow'}
              </span>
            </button>
          </div>

          {lyricError && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <p>{lyricError}</p>
            </div>
          )}

          {lyrics && (
            <div className="mt-4 space-y-4 rounded-xl border border-white/10 bg-[#070709] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#F5C451]">Song Blueprint</span>
                <button
                  type="button"
                  onClick={() => void handleCopyLyricsSheet()}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#14141D] px-2.5 text-[11px] font-semibold text-[#D1D5DB] hover:border-[#D4AF37]"
                >
                  {copiedSheet ? (
                    <Check className="h-3.5 w-3.5 text-[#F5C451]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedSheet ? 'Copied' : 'Copy Sheet'}</span>
                </button>
              </div>

              {/* Song Ideas */}
              {lyrics.songIdeas && lyrics.songIdeas.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-[#C084FC]">Song Concepts</div>
                  <div className="space-y-1.5">
                    {lyrics.songIdeas.map((idea, i) => (
                      <div key={i} className="rounded-lg bg-[#0E0E14] px-3 py-2 text-xs">
                        <div className="font-bold text-[#F5C451]">
                          {idea.title}{' '}
                          <span className="font-normal text-[#9CA3AF]">({idea.mood})</span>
                        </div>
                        <div className="mt-0.5 text-[#D1D5DB]">{idea.concept}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Hook */}
              <div className="border-t border-white/10 pt-3">
                <div className="text-xs font-semibold text-[#F5C451]">Hook Ideas</div>
                <div className="mt-1.5 space-y-1 text-sm font-medium text-[#F7F5F0]">
                  {(lyrics.hook ?? []).map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
              </div>

              {/* Rhyme Suggestions */}
              {lyrics.rhymeSuggestions && lyrics.rhymeSuggestions.length > 0 && (
                <div className="border-t border-white/10 pt-3">
                  <div className="text-xs font-semibold text-[#C084FC]">Rhyme Pockets</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {lyrics.rhymeSuggestions.map((rhyme, i) => (
                      <span
                        key={i}
                        className="rounded-lg border border-white/10 bg-[#14141D] px-2.5 py-1 font-mono-tabular text-[11px] text-[#E5E7EB]"
                      >
                        {rhyme}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Verse Bars */}
              <div className="border-t border-white/10 pt-3">
                <div className="text-xs font-semibold text-[#C084FC]">Verse Bars</div>
                <div className="mt-1.5 space-y-1.5 text-sm text-[#D1D5DB]">
                  {(lyrics.verseBars ?? []).map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
              </div>

              {/* Song Structure */}
              {lyrics.songStructure && lyrics.songStructure.length > 0 && (
                <div className="border-t border-white/10 pt-3">
                  <div className="text-xs font-semibold text-[#F5C451]">Song Structure Map</div>
                  <ul className="mt-1.5 space-y-1 font-mono-tabular text-xs text-[#D1D5DB]">
                    {lyrics.songStructure.map((part, i) => (
                      <li key={i}>• {part}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Flow & Cadence + Ad-libs + Recording Advice */}
              <div className="border-t border-white/10 pt-3 space-y-2">
                <div>
                  <div className="text-xs font-semibold text-[#C084FC]">Flow & Cadence Pocket</div>
                  <p className="mt-1 text-xs leading-relaxed text-[#D1D5DB]">
                    {lyrics.flowAndCadence}
                  </p>
                </div>

                <div>
                  <div className="text-xs font-semibold text-[#9CA3AF]">Ad-Libs & Delivery</div>
                  <p className="mt-1 font-mono-tabular text-xs text-[#F5C451]">
                    {(lyrics.adlibs ?? []).join(' · ')}
                  </p>
                  <p className="mt-1 text-xs text-[#9CA3AF]">{lyrics.deliveryNotes}</p>
                </div>

                {lyrics.recordingAdvice && lyrics.recordingAdvice.length > 0 && (
                  <div className="pt-1">
                    <div className="text-xs font-semibold text-[#F5C451]">
                      Vocal Booth Recording Advice
                    </div>
                    <ul className="mt-1 space-y-1 text-xs text-[#D1D5DB]">
                      {lyrics.recordingAdvice.map((tip, i) => (
                        <li key={i}>• {tip}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
