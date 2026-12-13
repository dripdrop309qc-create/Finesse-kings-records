import React from 'react';
import {
  Download,
  Palette,
  Sliders,
  User,
  Volume2,
} from 'lucide-react';
import { MUSICAL_KEYS, MUSICAL_SCALES } from '../audio/musicTheory';
import { useStudio } from '../context/StudioContext';
import type { MusicalKey, MusicalScale, StudioSettings } from '../types/studio';

export const SettingsPage: React.FC = () => {
  const {
    settings,
    engine,
    workletSupported,
    updateSettings,
    notifySuccess,
  } = useStudio();

  const handleSavePatch = async (patch: Partial<StudioSettings>, message?: string) => {
    await updateSettings(patch);
    if (message) notifySuccess(message);
  };

  return (
    <div className="space-y-4 lg:grid lg:grid-cols-12 lg:gap-6 lg:space-y-0">
      {/* Left Column: Account & Theme */}
      <div className="space-y-4 lg:col-span-6">
        {/* Account Settings */}
        <section className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4 space-y-3">
          <h2 className="font-display text-base font-bold text-[#F7F5F0] flex items-center gap-2">
            <User className="h-4 w-4 text-[#D4AF37]" />
            Artist Profile & Brand
          </h2>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#D1D5DB]">
              Artist / Producer Name
            </label>
            <input
              type="text"
              value={settings.artistName}
              onChange={(e) => void handleSavePatch({ artistName: e.target.value })}
              className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#14141D] px-3 text-sm text-[#F7F5F0] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#D1D5DB]">
              Studio Label Tag
            </label>
            <input
              type="text"
              value={settings.studioTag}
              onChange={(e) => void handleSavePatch({ studioTag: e.target.value })}
              className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#14141D] px-3 text-sm text-[#F7F5F0] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#D1D5DB]">
              Profile Badge Accent
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['gold', 'purple', 'silver'] as const).map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => void handleSavePatch({ avatarColor: color }, 'Updated badge color')}
                  className={`min-h-[42px] rounded-xl border text-xs font-semibold capitalize ${
                    settings.avatarColor === color
                      ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F5C451]'
                      : 'border-white/10 bg-[#14141D] text-[#9CA3AF]'
                  }`}
                >
                  {color}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Theme Preferences */}
        <section className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4 space-y-3">
          <h2 className="font-display text-base font-bold text-[#F7F5F0] flex items-center gap-2">
            <Palette className="h-4 w-4 text-[#C084FC]" />
            Console Theme Preferences
          </h2>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {(
              [
                { id: 'gold-purple', label: 'Gold & Purple' },
                { id: 'royal-purple', label: 'Royal Purple' },
                { id: 'platinum-gold', label: 'Platinum & Gold' },
              ] as const
            ).map((theme) => (
              <button
                key={theme.id}
                type="button"
                onClick={() =>
                  void handleSavePatch({ accentTheme: theme.id }, `Theme set to ${theme.label}`)
                }
                className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold ${
                  settings.accentTheme === theme.id
                    ? 'border-[#8B5CF6] bg-[#8B5CF6]/20 text-white'
                    : 'border-white/10 bg-[#14141D] text-[#9CA3AF]'
                }`}
              >
                {theme.label}
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Right Column: Studio, Audio & Export Preferences */}
      <div className="space-y-4 lg:col-span-6">
        {/* Studio Preferences */}
        <section className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4 space-y-3">
          <h2 className="font-display text-base font-bold text-[#F7F5F0] flex items-center gap-2">
            <Sliders className="h-4 w-4 text-[#D4AF37]" />
            Studio Defaults
          </h2>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="mb-1 block text-xs text-[#D1D5DB]">Default BPM</label>
              <input
                type="number"
                min={65}
                max={190}
                value={settings.defaultBpm}
                onChange={(e) =>
                  void handleSavePatch({
                    defaultBpm: Math.max(65, Math.min(190, Number(e.target.value) || 130)),
                  })
                }
                className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-white/10 bg-[#14141D] px-3 text-sm font-bold text-[#F5C451] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#D1D5DB]">Default Key</label>
              <select
                value={settings.defaultKey}
                onChange={(e) =>
                  void handleSavePatch({ defaultKey: e.target.value as MusicalKey })
                }
                className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#14141D] px-2.5 text-sm font-semibold text-[#F7F5F0]"
              >
                {MUSICAL_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#D1D5DB]">Default Scale</label>
              <select
                value={settings.defaultScale}
                onChange={(e) =>
                  void handleSavePatch({ defaultScale: e.target.value as MusicalScale })
                }
                className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#14141D] px-2.5 text-sm font-semibold text-[#F7F5F0]"
              >
                {MUSICAL_SCALES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() =>
                void handleSavePatch(
                  { autoSaveEnabled: !settings.autoSaveEnabled },
                  `Auto-save ${!settings.autoSaveEnabled ? 'enabled' : 'disabled'}`
                )
              }
              className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold ${
                settings.autoSaveEnabled
                  ? 'border-[#8B5CF6] bg-[#8B5CF6]/20 text-white'
                  : 'border-white/10 bg-[#14141D] text-[#9CA3AF]'
              }`}
            >
              Auto-Save Projects: {settings.autoSaveEnabled ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={() =>
                void handleSavePatch({
                  metronomeClickOnCountdown: !settings.metronomeClickOnCountdown,
                })
              }
              className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold ${
                settings.metronomeClickOnCountdown
                  ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F5C451]'
                  : 'border-white/10 bg-[#14141D] text-[#9CA3AF]'
              }`}
            >
              Countdown Click: {settings.metronomeClickOnCountdown ? 'ON' : 'OFF'}
            </button>
          </div>
        </section>

        {/* Audio & Export Settings */}
        <section className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4 space-y-3">
          <h2 className="font-display text-base font-bold text-[#F7F5F0] flex items-center gap-2">
            <Volume2 className="h-4 w-4 text-[#C084FC]" />
            Audio & Export Configuration
          </h2>

          <button
            type="button"
            onClick={() =>
              void handleSavePatch(
                { studioRawMicDefault: !settings.studioRawMicDefault },
                'Updated default microphone processing'
              )
            }
            className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-white/10 bg-[#14141D] px-3.5 text-xs"
          >
            <span className="text-[#D1D5DB]">Default Mic Processing</span>
            <strong className="text-[#F5C451]">
              {settings.studioRawMicDefault ? 'Studio Raw (Wired)' : 'Speaker-Safe'}
            </strong>
          </button>

          <div>
            <div className="flex justify-between text-xs text-[#D1D5DB]">
              <span>Default Overdub Alignment Compensation</span>
              <span className="font-mono-tabular text-[#F5C451]">
                {settings.defaultLatencyCompensationMs} ms
              </span>
            </div>
            <input
              type="range"
              min={-250}
              max={0}
              step={5}
              value={settings.defaultLatencyCompensationMs}
              onChange={(e) =>
                void handleSavePatch({
                  defaultLatencyCompensationMs: Number(e.target.value),
                })
              }
              className="studio-slider w-full"
            />
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#D1D5DB]">
              <Download className="h-3.5 w-3.5 text-[#D4AF37]" />
              Preferred Export Format
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'wav', label: 'Lossless 16-bit WAV' },
                  { id: 'native', label: 'Native Safari M4A / WebM' },
                ] as const
              ).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() =>
                    void handleSavePatch(
                      { preferredExportFormat: fmt.id },
                      `Preferred export: ${fmt.label}`
                    )
                  }
                  className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold ${
                    settings.preferredExportFormat === fmt.id
                      ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F5C451]'
                      : 'border-white/10 bg-[#14141D] text-[#9CA3AF]'
                  }`}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-[#070709] p-3 font-mono-tabular text-[11px] text-[#9CA3AF] border border-white/5">
            Engine: {(engine.getSampleRate() / 1000).toFixed(1)} kHz · AudioWorklet:{' '}
            {workletSupported ? 'Supported' : 'Fallback'} · Recorder:{' '}
            {engine.getSupportedRecordMimeType() || 'WAV PCM'}
          </div>
        </section>
      </div>
    </div>
  );
};
