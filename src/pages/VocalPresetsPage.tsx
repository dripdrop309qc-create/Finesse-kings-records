import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  Heart,
  Pencil,
  Play,
  Plus,
  Search,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import type { VocalPreset } from '../types/studio';

export const VocalPresetsPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    allPresets,
    activePresetId,
    favoritePresetIds,
    selectedTrack,
    isPlaying,
    applyPreset,
    toggleFavoritePreset,
    saveCustomPreset,
    renamePreset,
    deleteCustomPreset,
    playPause,
  } = useStudio();

  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'favorites' | 'custom' | 'tuned'>('all');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('Custom Chain');
  const [newDesc, setNewDesc] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allPresets.filter((p) => {
      if (filterMode === 'favorites' && !favoritePresetIds.includes(p.id)) return false;
      if (filterMode === 'custom' && !p.isCustom) return false;
      if (filterMode === 'tuned' && !p.effects.pitchEnabled) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [allPresets, filterMode, favoritePresetIds, query]);

  const handlePreviewPreset = async (preset: VocalPreset) => {
    applyPreset(preset);
    if (selectedTrack && !isPlaying) {
      await playPause();
    }
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveCustomPreset(newName, newCategory, newDesc);
    setNewName('');
    setNewDesc('');
    setShowCreateForm(false);
  };

  const handleSaveRename = async (id: string) => {
    if (!draftName.trim()) {
      setEditingId(null);
      return;
    }
    await renamePreset(id, draftName);
    setEditingId(null);
    setDraftName('');
  };

  return (
    <div className="space-y-4">
      {/* Top Search, Filter & Create Bar */}
      <div className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search vocal presets (Melodic, Trap, R&B, Drill...)"
              className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#14141D] pl-9 pr-3 text-sm text-[#F7F5F0] placeholder:text-[#6B7280] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5C451] px-4 text-xs font-extrabold text-[#070709]"
          >
            <Plus className="h-4 w-4" />
            <span>Save Current Chain as Preset</span>
          </button>
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'all', label: `All (${allPresets.length})` },
              { id: 'favorites', label: `Favorites (${favoritePresetIds.length})` },
              { id: 'tuned', label: 'Pitch Tuned' },
              { id: 'custom', label: 'Custom' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`min-h-[38px] rounded-xl px-3.5 text-xs font-semibold transition ${
                filterMode === tab.id
                  ? 'bg-[#8B5CF6] text-white'
                  : 'border border-white/10 bg-[#14141D] text-[#9CA3AF] hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Custom Preset Creator Form */}
        {showCreateForm && (
          <form
            onSubmit={handleCreateCustom}
            className="rounded-xl border border-[#D4AF37]/35 bg-[#070709] p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[#F5C451]">
                Create Custom Vocal Preset from Current Rack
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="text-[#9CA3AF] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Preset Name (e.g. Late Night Hook)"
                className="min-h-[42px] rounded-xl border border-white/10 bg-[#14141D] px-3 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              />
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="Category (e.g. Melodic / Custom)"
                className="min-h-[42px] rounded-xl border border-white/10 bg-[#14141D] px-3 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Short description of EQ, pitch, and reverb vibe"
              className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#14141D] px-3 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-[#D4AF37] px-5 text-xs font-extrabold text-[#070709]"
            >
              Save Custom Preset
            </button>
          </form>
        )}
      </div>

      {/* Presets Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#0E0E14] p-8 text-center">
          <Sliders className="mx-auto h-7 w-7 text-[#9CA3AF]" />
          <p className="mt-2 text-sm font-semibold text-[#F7F5F0]">No presets match your filter</p>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            Try clearing your search or save your current vocal chain as a custom preset.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((preset) => {
            const isActive = activePresetId === preset.id;
            const isFav = favoritePresetIds.includes(preset.id);

            return (
              <div
                key={preset.id}
                className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                  isActive
                    ? 'border-[#D4AF37] bg-gradient-to-br from-[#D4AF37]/12 to-[#8B5CF6]/12'
                    : 'border-white/10 bg-[#0E0E14]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold text-[#C084FC]">
                        {preset.category}
                      </div>
                      {editingId === preset.id ? (
                        <div className="mt-1 flex items-center gap-1.5">
                          <input
                            type="text"
                            autoFocus
                            value={draftName}
                            onChange={(e) => setDraftName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleSaveRename(preset.id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            className="min-h-[34px] w-full rounded-lg border border-[#D4AF37] bg-[#070709] px-2 text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveRename(preset.id)}
                            aria-label="Confirm rename"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#D4AF37] text-[#070709]"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <h3 className="font-display truncate text-base font-bold text-[#F7F5F0]">
                          {preset.name}
                        </h3>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleFavoritePreset(preset.id)}
                        aria-label={`Favorite ${preset.name}`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-white/5"
                      >
                        <Heart
                          className={`h-4 w-4 ${
                            isFav ? 'fill-[#F5C451] text-[#F5C451]' : 'text-[#9CA3AF]'
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(preset.id);
                          setDraftName(preset.name);
                        }}
                        aria-label={`Rename ${preset.name}`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9CA3AF] hover:bg-white/5 hover:text-white"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      {preset.isCustom && (
                        <button
                          type="button"
                          onClick={() => void deleteCustomPreset(preset.id)}
                          aria-label={`Delete ${preset.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9CA3AF] hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="mt-1.5 text-xs leading-relaxed text-[#D1D5DB]">
                    {preset.description}
                  </p>

                  <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl bg-[#070709] p-2 font-mono-tabular text-[11px] text-[#9CA3AF] border border-white/5">
                    <div>Tune: {preset.effects.pitchEnabled ? `${preset.effects.retuneSpeed}%` : 'Off'}</div>
                    <div>Comp: {preset.effects.compRatio}:1</div>
                    <div>Rev: {Math.round(preset.effects.reverbMix * 100)}%</div>
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition ${
                      isActive
                        ? 'bg-[#D4AF37] text-[#070709]'
                        : 'bg-[#181824] text-white hover:bg-[#222233]'
                    }`}
                  >
                    {isActive && <Check className="h-3.5 w-3.5" />}
                    <span>{isActive ? 'Active Chain' : 'Apply Preset'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handlePreviewPreset(preset)}
                    className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 text-xs font-semibold text-[#E9D5FF] hover:bg-[#8B5CF6]/25"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Preview</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      applyPreset(preset);
                      navigate('/pitch');
                    }}
                    className="min-h-[42px] rounded-xl border border-white/10 bg-[#14141D] px-2.5 text-xs font-semibold text-[#9CA3AF] hover:text-white"
                  >
                    Edit
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
