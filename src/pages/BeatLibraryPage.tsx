import React, { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Disc3,
  FolderPlus,
  Heart,
  Pause,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';

export const BeatLibraryPage: React.FC = () => {
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const {
    beats,
    previewingBeatId,
    isGeneratingBeat,
    importBeatToLibrary,
    generateBeatToLibrary,
    togglePreviewBeat,
    addBeatToProject,
    updateBeatMeta,
    deleteBeatById,
    notifyError,
  } = useStudio();

  const [query, setQuery] = useState('');
  const [selectedFolder, setSelectedFolder] = useState<string>('All');
  const [uploadFolder, setUploadFolder] = useState('Uploaded Beats');

  const folders = useMemo(() => {
    const set = new Set<string>(['All', 'Favorites', 'Uploaded Beats', 'Studio Originals']);
    beats.forEach((b) => {
      if (b.folder) set.add(b.folder);
    });
    return Array.from(set);
  }, [beats]);

  const filteredBeats = useMemo(() => {
    const q = query.trim().toLowerCase();
    return beats.filter((b) => {
      if (selectedFolder === 'Favorites' && !b.favorite) return false;
      if (
        selectedFolder !== 'All' &&
        selectedFolder !== 'Favorites' &&
        b.folder !== selectedFolder
      ) {
        return false;
      }
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.producer.toLowerCase().includes(q) ||
        b.folder.toLowerCase().includes(q) ||
        String(b.bpm).includes(q)
      );
    });
  }, [beats, selectedFolder, query]);

  const handleUpload = async (file: File) => {
    try {
      await importBeatToLibrary(file, uploadFolder.trim() || 'Uploaded Beats');
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to import beat.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Import & Generate Console */}
      <div className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search beats by title, BPM, or folder..."
                className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#14141D] pl-9 pr-3 text-sm text-[#F7F5F0] placeholder:text-[#6B7280] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#14141D] px-3 min-h-[44px]">
              <FolderPlus className="h-4 w-4 text-[#C084FC]" />
              <input
                type="text"
                value={uploadFolder}
                onChange={(e) => setUploadFolder(e.target.value)}
                aria-label="Target folder for imports"
                placeholder="Folder name"
                className="w-28 bg-transparent text-xs font-medium text-[#F7F5F0] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5C451] px-4 text-xs font-extrabold text-[#070709]"
            >
              <Upload className="h-4 w-4" />
              <span>Import Instrumental</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.aac,.flac"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleUpload(file);
                  e.target.value = '';
                }
              }}
            />

            <button
              type="button"
              disabled={isGeneratingBeat}
              onClick={() => void generateBeatToLibrary('trap', 'Studio Originals')}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3.5 text-xs font-semibold text-[#E9D5FF] disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              <span>{isGeneratingBeat ? 'Rendering...' : 'Create 808 Beat'}</span>
            </button>
          </div>
        </div>

        {/* Folder Organization Chips */}
        <div className="flex flex-wrap gap-2">
          {folders.map((folder) => (
            <button
              key={folder}
              type="button"
              onClick={() => setSelectedFolder(folder)}
              className={`min-h-[38px] rounded-xl px-3.5 text-xs font-semibold transition ${
                selectedFolder === folder
                  ? 'bg-[#D4AF37] text-[#070709]'
                  : 'border border-white/10 bg-[#14141D] text-[#9CA3AF] hover:text-white'
              }`}
            >
              {folder}
            </button>
          ))}
        </div>
      </div>

      {/* Beat List */}
      {filteredBeats.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#0E0E14] p-10 text-center">
          <Disc3 className="mx-auto h-9 w-9 text-[#D4AF37]" />
          <h3 className="mt-3 font-display text-base font-bold text-[#F7F5F0]">
            Your Beat Library is Empty
          </h3>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            Import MP3/WAV/M4A instrumentals from iPhone Files or generate a studio 808 beat to store offline.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="min-h-[44px] rounded-xl bg-[#D4AF37] px-4 text-xs font-bold text-[#070709]"
            >
              Import From Files
            </button>
            <button
              type="button"
              onClick={() => void generateBeatToLibrary('melodic', 'Studio Originals')}
              className="min-h-[44px] rounded-xl bg-[#8B5CF6] px-4 text-xs font-bold text-white"
            >
              Generate Melodic Beat
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredBeats.map((beat) => {
            const isPreviewing = previewingBeatId === beat.id;
            return (
              <div
                key={beat.id}
                className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => void togglePreviewBeat(beat)}
                      aria-label={isPreviewing ? `Stop ${beat.title}` : `Preview ${beat.title}`}
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition ${
                        isPreviewing
                          ? 'bg-[#D4AF37] text-[#070709]'
                          : 'bg-[#181824] text-[#F5C451] hover:bg-[#222234]'
                      }`}
                    >
                      {isPreviewing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
                    </button>

                    <div className="min-w-0 flex-1">
                      <input
                        type="text"
                        value={beat.title}
                        onChange={(e) =>
                          void updateBeatMeta(beat.id, { title: e.target.value })
                        }
                        className="w-full truncate bg-transparent font-display text-sm font-bold text-[#F7F5F0] focus:outline-none"
                      />
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono-tabular text-[11px] text-[#9CA3AF]">
                        <span>{beat.folder}</span>
                        <span aria-hidden="true">·</span>
                        <span>{beat.bpm} BPM</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {beat.musicalKey} {beat.scale}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{beat.durationSec.toFixed(1)}s</span>
                      </div>
                    </div>
                  </div>

                  {/* Beat Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void updateBeatMeta(beat.id, { favorite: !beat.favorite })
                      }
                      aria-label={`Favorite ${beat.title}`}
                      className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-[#14141D]"
                    >
                      <Heart
                        className={`h-4 w-4 ${
                          beat.favorite ? 'fill-[#F5C451] text-[#F5C451]' : 'text-[#9CA3AF]'
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        addBeatToProject(beat, false);
                        navigate('/mixer');
                      }}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#D4AF37]/40 bg-[#14141D] px-3 text-xs font-semibold text-[#F5C451] hover:border-[#D4AF37]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add to Project</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        addBeatToProject(beat, true);
                        navigate('/studio');
                      }}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#8B5CF6] px-3 text-xs font-bold text-white hover:bg-[#7C3AED]"
                    >
                      <span>Record Song</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void deleteBeatById(beat.id)}
                      aria-label={`Delete ${beat.title}`}
                      className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-[#14141D] text-[#9CA3AF] hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Waveform Strip */}
                <div className="mt-3 flex h-9 items-center gap-[2px] rounded-xl bg-[#070709] px-2.5 border border-white/5">
                  {beat.waveformPeaks.slice(0, 72).map((p, idx) => (
                    <div
                      key={idx}
                      className="flex-1 rounded-full bg-gradient-to-t from-[#8B5CF6] to-[#D4AF37]"
                      style={{ height: `${Math.max(14, Math.round(p * 86))}%` }}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
