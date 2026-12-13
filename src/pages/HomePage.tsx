import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Disc3,
  Download,
  Film,
  FolderKanban,
  Layers,
  Mic,
  Pause,
  Play,
  Plus,
  Radio,
  Sliders,
  Sparkles,
  User,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const {
    project,
    savedProjects,
    beats,
    allPresets,
    settings,
    notifications,
    createNewProject,
    loadProjectById,
    selectTrack,
    selectedTrackId,
    playPause,
    exportSelectedTrackWav,
    toggleRecord,
    isPlaying,
  } = useStudio();

  const recentVocalTracks = project.tracks.filter((t) => t.kind === 'vocal');

  const shortcuts = [
    { to: '/studio', title: 'Recording Studio', desc: 'Mic, waveform & vocal capture', icon: Mic, accent: 'text-[#F5C451]' },
    { to: '/pitch', title: 'Pitch Studio', desc: 'Key/scale lock & live Auto-Tune', icon: Radio, accent: 'text-[#C084FC]' },
    { to: '/mixer', title: 'Multitrack Mixer', desc: 'Timeline, pan, mute, solo & bounce', icon: Layers, accent: 'text-[#F5C451]' },
    { to: '/presets', title: 'Vocal Presets', desc: `${allPresets.length} studio DSP vocal chains`, icon: Sliders, accent: 'text-[#C084FC]' },
    { to: '/beats', title: 'Beat Library', desc: `${beats.length} saved instrumentals`, icon: Disc3, accent: 'text-[#F5C451]' },
    { to: '/ai', title: 'AI Music Assistant', desc: 'Mix chains, lyrics & coaching', icon: Sparkles, accent: 'text-[#C084FC]' },
    { to: '/video', title: 'Music Video Creator', desc: 'Storyboards & AI clip scenes', icon: Film, accent: 'text-[#F5C451]' },
    { to: '/projects', title: 'My Projects', desc: `${savedProjects.length} saved sessions`, icon: FolderKanban, accent: 'text-[#D1D5DB]' },
  ];

  return (
    <div className="space-y-6">
      {/* Welcome Hero Console Card */}
      <section className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#12121B] via-[#0E0E14] to-[#170F24] p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <div className="text-xs font-medium text-[#C084FC]">
              {settings.studioTag} · Mobile & Desktop Workstation
            </div>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#F7F5F0]">
              Welcome back, {settings.artistName}
            </h2>
            <p className="mt-1.5 text-sm text-[#9CA3AF]">
              Active session <strong className="text-[#F7F5F0]">{project.name}</strong> at{' '}
              <span className="font-mono-tabular text-[#F5C451]">{project.bpm} BPM</span> in{' '}
              <span className="font-mono-tabular text-[#C084FC]">
                {project.musicalKey} {project.scale}
              </span>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                createNewProject();
                navigate('/studio');
              }}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[#D4AF37]/40 bg-[#14141D] px-4 text-sm font-bold text-[#F5C451] transition hover:border-[#D4AF37]"
            >
              <Plus className="h-4 w-4" />
              <span>Create New Song</span>
            </button>

            <button
              type="button"
              onClick={() => {
                navigate('/studio');
                void toggleRecord();
              }}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5C451] px-5 text-sm font-extrabold text-[#070709] shadow-lg shadow-[#D4AF37]/15 transition hover:opacity-95 active:scale-[0.98]"
            >
              <Mic className="h-4 w-4" />
              <span>Quick Record</span>
            </button>
          </div>
        </div>
      </section>

      {/* Recently Opened Projects + Recent Recordings */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Recently Opened Projects */}
        <section className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4 sm:p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-[#F7F5F0]">
              Recently Opened Projects
            </h3>
            <button
              type="button"
              onClick={() => navigate('/projects')}
              className="text-xs font-semibold text-[#F5C451] hover:underline"
            >
              View All
            </button>
          </div>

          {savedProjects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 bg-[#070709] p-6 text-center">
              <p className="text-sm font-medium text-[#F7F5F0]">No saved songs yet</p>
              <p className="mt-1 text-xs text-[#9CA3AF]">
                Record a vocal take or import a beat, then tap Save to build your catalog.
              </p>
              <button
                type="button"
                onClick={() => navigate('/studio')}
                className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#8B5CF6] px-4 text-xs font-bold text-white"
              >
                <Mic className="h-3.5 w-3.5" />
                Open Recording Studio
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {savedProjects.slice(0, 4).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={async () => {
                    await loadProjectById(p.id);
                    navigate('/mixer');
                  }}
                  className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#14141D] p-3.5 text-left transition hover:border-[#D4AF37]/50"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-display text-sm font-bold text-[#F7F5F0]">
                        {p.name}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-[#C084FC]">
                        {p.bpm} BPM
                      </span>
                    </div>
                    <div className="mt-1 font-mono-tabular text-[11px] text-[#9CA3AF]">
                      {p.trackCount} tracks · {p.musicalKey} {p.scale} ·{' '}
                      {new Date(p.updatedAt).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="mt-3 flex h-7 items-center gap-[2px] rounded-lg bg-[#070709] px-2">
                    {(p.waveformPreview.length > 0 ? p.waveformPreview : new Array(24).fill(0.25)).map(
                      (pk, i) => (
                        <div
                          key={i}
                          className="flex-1 rounded-full bg-gradient-to-t from-[#8B5CF6] to-[#D4AF37]"
                          style={{ height: `${Math.max(15, Math.round(pk * 85))}%` }}
                        />
                      )
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Recent Recordings */}
        <section className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4 sm:p-5 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-[#F7F5F0]">
              Recent Recordings
            </h3>
            <button
              type="button"
              onClick={() => navigate('/studio')}
              className="text-xs font-semibold text-[#C084FC] hover:underline"
            >
              Record Take
            </button>
          </div>

          {recentVocalTracks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 bg-[#070709] p-6 text-center">
              <p className="text-sm font-medium text-[#F7F5F0]">No vocal takes in current session</p>
              <p className="mt-1 text-xs text-[#9CA3AF]">
                Tap Quick Record above to lay down your first vocal take.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentVocalTracks.slice(0, 4).map((trk) => (
                <div
                  key={trk.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#14141D] p-3"
                >
                  <div className="min-w-0">
                    <div className="truncate font-display text-sm font-semibold text-[#F7F5F0]">
                      {trk.name}
                    </div>
                    <div className="font-mono-tabular text-[11px] text-[#9CA3AF]">
                      {trk.durationSec.toFixed(1)}s · {(trk.sampleRate / 1000).toFixed(1)} kHz
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        selectTrack(trk.id);
                        void playPause();
                      }}
                      aria-label={isPlaying && selectedTrackId === trk.id ? `Pause ${trk.name}` : `Play ${trk.name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#1C1C28] text-[#F5C451] hover:bg-[#242434]"
                    >
                      {isPlaying && selectedTrackId === trk.id ? (
                        <Pause className="h-4 w-4" />
                      ) : (
                        <Play className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        selectTrack(trk.id);
                        exportSelectedTrackWav(trk);
                      }}
                      aria-label={`Export ${trk.name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#1C1C28] text-[#D1D5DB] hover:text-white"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
              {isPlaying && (
                <p className="text-[11px] text-[#F5C451]">Playback active in Studio Engine</p>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Studio Shortcuts */}
      <section>
        <h3 className="mb-3 font-display text-base font-bold text-[#F7F5F0]">
          Studio Shortcuts
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {shortcuts.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.to}
                type="button"
                onClick={() => navigate(item.to)}
                className="flex min-h-[92px] flex-col justify-between rounded-2xl border border-white/10 bg-[#0E0E14] p-3.5 text-left transition hover:border-[#D4AF37]/45 active:scale-[0.98]"
              >
                <Icon className={`h-5 w-5 ${item.accent}`} />
                <div className="mt-2">
                  <div className="font-display text-sm font-bold text-[#F7F5F0]">
                    {item.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#9CA3AF]">{item.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Notifications & Profile Summary */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[#F7F5F0] flex items-center gap-2">
              <Bell className="h-4 w-4 text-[#D4AF37]" />
              Recent Studio Notifications
            </h3>
          </div>
          <div className="space-y-2">
            {notifications.slice(0, 3).map((n) => (
              <div
                key={n.id}
                className="flex items-start justify-between gap-2 rounded-xl bg-[#14141D] px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-[#F5C451]">{n.title}: </span>
                  <span className="text-[#D1D5DB]">{n.detail}</span>
                </div>
                <span className="font-mono-tabular text-[10px] text-[#9CA3AF] shrink-0">
                  {new Date(n.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#0E0E14] p-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#D4AF37] to-[#8B5CF6] text-[#070709]">
              <User className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="truncate font-display text-sm font-bold text-[#F7F5F0]">
                {settings.artistName}
              </div>
              <div className="text-xs text-[#9CA3AF]">
                Auto-Save {settings.autoSaveEnabled ? 'On' : 'Off'} · Countdown{' '}
                {settings.countdownSeconds === 0 ? 'Off' : `${settings.countdownSeconds}s`} · Export{' '}
                {settings.preferredExportFormat.toUpperCase()}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="min-h-[42px] shrink-0 rounded-xl border border-white/15 bg-[#14141D] px-3.5 text-xs font-semibold text-[#F7F5F0] hover:border-[#D4AF37]"
          >
            Settings
          </button>
        </section>
      </div>
    </div>
  );
};
