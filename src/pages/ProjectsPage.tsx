import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  Copy,
  Edit3,
  FolderOpen,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';

export const ProjectsPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    project,
    savedProjects,
    settings,
    saveCurrentProject,
    createNewProject,
    loadProjectById,
    renameProjectById,
    duplicateProjectById,
    deleteProjectById,
    updateSettings,
  } = useStudio();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleStartRename = (id: string, currentName: string) => {
    setEditingId(id);
    setDraftName(currentName);
  };

  const handleConfirmRename = async (id: string) => {
    await renameProjectById(id, draftName);
    setEditingId(null);
  };

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#0E0E14] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-base font-bold text-[#F7F5F0]">
            All Saved Projects ({savedProjects.length})
          </h2>
          <p className="text-xs text-[#9CA3AF]">
            Stored locally in IndexedDB with full multitrack audio & DSP presets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void updateSettings({ autoSaveEnabled: !settings.autoSaveEnabled })}
            className={`min-h-[42px] rounded-xl border px-3 text-xs font-semibold ${
              settings.autoSaveEnabled
                ? 'border-[#8B5CF6] bg-[#8B5CF6]/20 text-[#E9D5FF]'
                : 'border-white/10 bg-[#14141D] text-[#9CA3AF]'
            }`}
          >
            Auto-Save: {settings.autoSaveEnabled ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={() => void saveCurrentProject()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#D4AF37]/40 bg-[#14141D] px-3.5 text-xs font-bold text-[#F5C451]"
          >
            <Save className="h-4 w-4" />
            <span>Save Active</span>
          </button>

          <button
            type="button"
            onClick={() => {
              createNewProject();
              navigate('/studio');
            }}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5C451] px-4 text-xs font-extrabold text-[#070709]"
          >
            <Plus className="h-4 w-4" />
            <span>New Song</span>
          </button>
        </div>
      </div>

      {/* Recently Opened & Saved Projects Grid */}
      {savedProjects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#0E0E14] p-10 text-center">
          <p className="font-display text-base font-bold text-[#F7F5F0]">
            No Saved Projects Yet
          </p>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            Tap Save Active to store "{project.name}" or start a new recording session.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {savedProjects.map((p) => {
            const isCurrent = p.id === project.id;
            const isEditing = editingId === p.id;
            const isDeleting = confirmDeleteId === p.id;

            return (
              <div
                key={p.id}
                className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                  isCurrent
                    ? 'border-[#D4AF37] bg-gradient-to-br from-[#16151E] to-[#0E0E14]'
                    : 'border-white/10 bg-[#0E0E14]'
                }`}
              >
                <div>
                  {/* Project Waveform Thumbnail */}
                  <div className="mb-3 flex h-16 items-center gap-[2px] rounded-xl bg-[#070709] px-3 border border-white/5">
                    {(p.waveformPreview.length > 0 ? p.waveformPreview : new Array(28).fill(0.2)).map(
                      (pk, idx) => (
                        <div
                          key={idx}
                          className="flex-1 rounded-full bg-gradient-to-t from-[#8B5CF6] to-[#F5C451]"
                          style={{ height: `${Math.max(14, Math.round(pk * 85))}%` }}
                        />
                      )
                    )}
                  </div>

                  {isEditing ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        className="min-h-[38px] flex-1 rounded-lg border border-[#D4AF37] bg-[#14141D] px-2.5 text-sm font-bold text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleConfirmRename(p.id)}
                        className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#D4AF37] text-[#070709]"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="truncate font-display text-base font-bold text-[#F7F5F0]">
                        {p.name}
                      </h3>
                      {isCurrent && (
                        <span className="font-mono-tabular text-[10px] font-bold text-[#F5C451]">
                          OPEN
                        </span>
                      )}
                    </div>
                  )}

                  <div className="mt-1 font-mono-tabular text-xs text-[#9CA3AF]">
                    {p.trackCount} tracks · {p.totalDurationSec.toFixed(1)}s · {p.bpm} BPM ·{' '}
                    {p.musicalKey} {p.scale}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6B7280]">
                    Updated {new Date(p.updatedAt).toLocaleString()}
                  </div>
                </div>

                {isDeleting ? (
                  <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 p-2.5">
                    <p className="text-xs font-semibold text-red-200 mb-2">
                      Delete "{p.name}" and its saved tracks?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void deleteProjectById(p.id);
                          setConfirmDeleteId(null);
                        }}
                        className="min-h-[38px] flex-1 rounded-lg bg-red-600 px-3 text-xs font-bold text-white"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[38px] flex-1 rounded-lg border border-white/15 bg-[#14141D] px-3 text-xs font-semibold text-[#D1D5DB]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await loadProjectById(p.id);
                        navigate('/mixer');
                      }}
                      className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#8B5CF6] px-3 text-xs font-bold text-white hover:bg-[#7C3AED]"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      <span>Reopen</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleStartRename(p.id, p.name)}
                      aria-label={`Rename ${p.name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#14141D] text-[#D1D5DB] hover:border-[#D4AF37]"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => void duplicateProjectById(p.id)}
                      aria-label={`Duplicate ${p.name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#14141D] text-[#D1D5DB] hover:border-[#D4AF37]"
                    >
                      <Copy className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(p.id)}
                      aria-label={`Delete ${p.name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#14141D] text-[#9CA3AF] hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
