import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Crown,
  Disc3,
  Film,
  FolderKanban,
  Home,
  Layers,
  Menu,
  Mic,
  Radio,
  Save,
  Settings,
  Sliders,
  Sparkles,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { PWAInstallButton } from './PWAInstallButton';

interface NavEntry {
  to: string;
  label: string;
  shortLabel: string;
  icon: typeof Home;
  group: 'studio' | 'library' | 'production';
}

const NAV_ITEMS: NavEntry[] = [
  { to: '/', label: 'Home', shortLabel: 'Home', icon: Home, group: 'studio' },
  { to: '/studio', label: 'Recording Studio', shortLabel: 'Studio', icon: Mic, group: 'studio' },
  { to: '/pitch', label: 'Pitch Studio', shortLabel: 'Pitch', icon: Radio, group: 'studio' },
  { to: '/mixer', label: 'Multitrack Mixer', shortLabel: 'Mixer', icon: Layers, group: 'studio' },
  { to: '/presets', label: 'Vocal Presets', shortLabel: 'Presets', icon: Sliders, group: 'library' },
  { to: '/beats', label: 'Beat Library', shortLabel: 'Beats', icon: Disc3, group: 'library' },
  { to: '/projects', label: 'My Projects', shortLabel: 'Projects', icon: FolderKanban, group: 'library' },
  { to: '/ai', label: 'AI Assistant', shortLabel: 'AI Mix', icon: Sparkles, group: 'production' },
  { to: '/video', label: 'Music Video', shortLabel: 'Video', icon: Film, group: 'production' },
  { to: '/settings', label: 'Profile & Settings', shortLabel: 'Settings', icon: Settings, group: 'production' },
];

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Studio Dashboard',
  '/studio': 'Recording Studio',
  '/pitch': 'Pitch Studio',
  '/mixer': 'Multitrack Mixer',
  '/presets': 'Vocal Presets',
  '/beats': 'Beat Library',
  '/projects': 'My Projects',
  '/ai': 'AI Music Assistant',
  '/video': 'Music Video Creator',
  '/settings': 'Profile & Settings',
};

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const {
    project,
    settings,
    notifications,
    audioCtxState,
    isRecording,
    isRecordingPaused,
    countdownRemaining,
    bannerError,
    bannerSuccess,
    clearError,
    saveCurrentProject,
    markAllNotificationsRead,
    resumeInterruptedAudio,
  } = useStudio();

  const [showMoreSheet, setShowMoreSheet] = useState(false);
  const [showNotifPanel, setShowNotifPanel] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const pageTitle = ROUTE_TITLES[location.pathname] ?? 'FINESSE KINGS RECORDS';

  const mobilePrimary = NAV_ITEMS.slice(0, 4);
  const mobileSecondary = NAV_ITEMS.slice(4);
  const isSecondaryActive = mobileSecondary.some((n) => n.to === location.pathname);

  const themeRing =
    settings.accentTheme === 'royal-purple'
      ? 'from-[#8B5CF6] to-[#C084FC]'
      : settings.accentTheme === 'platinum-gold'
        ? 'from-[#E5E7EB] to-[#D4AF37]'
        : 'from-[#D4AF37] to-[#8B5CF6]';

  const avatarBg =
    settings.avatarColor === 'purple'
      ? 'bg-[#8B5CF6] text-white'
      : settings.avatarColor === 'silver'
        ? 'bg-[#D1D5DB] text-[#070709]'
        : 'bg-[#D4AF37] text-[#070709]';

  const renderNavGroup = (group: NavEntry['group'], heading: string) => (
    <div className="space-y-1">
      <div className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-[#9CA3AF]">
        {heading}
      </div>
      {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `flex min-h-[42px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition whitespace-nowrap ${
                isActive
                  ? 'bg-gradient-to-r from-[#D4AF37]/15 to-[#8B5CF6]/10 text-[#F5C451] border border-[#D4AF37]/30'
                  : 'text-[#D1D5DB] hover:bg-white/5 hover:text-white border border-transparent'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </NavLink>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#070709] text-[#F7F5F0] lg:flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-white/10 lg:bg-[#0A0A0F] lg:sticky lg:top-0 lg:h-screen">
        <div className="flex h-14 items-center gap-2.5 border-b border-white/10 px-4">
          <div className={`flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br ${themeRing} text-[#070709]`}>
            <Crown className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-extrabold tracking-wide text-[#F5C451] truncate">
              FINESSE KINGS
            </div>
            <div className="text-[10px] font-medium tracking-widest text-[#9CA3AF]">
              RECORDS STUDIO
            </div>
          </div>
        </div>

        <nav aria-label="Studio sidebar" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {renderNavGroup('studio', 'Studio')}
          {renderNavGroup('library', 'Library')}
          {renderNavGroup('production', 'Production')}
        </nav>

        {/* Active Session Footer inside Sidebar */}
        <div className="border-t border-white/10 p-3.5">
          <div className="rounded-xl border border-white/10 bg-[#12121A] p-3">
            <div className="text-[11px] text-[#9CA3AF]">Active Session</div>
            <div className="truncate font-display text-sm font-bold text-[#F7F5F0]">
              {project.name}
            </div>
            <div className="mt-1 font-mono-tabular text-[11px] text-[#C084FC]">
              {project.bpm} BPM · {project.musicalKey} {project.scale} · {project.tracks.length} trk
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col pb-24 lg:pb-8">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#070709]/92 backdrop-blur-md pt-safe">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => navigate('/')}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#D4AF37] to-[#8B5CF6] text-[#070709] lg:hidden shrink-0"
                aria-label="Go to FINESSE KINGS Home"
              >
                <Crown className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h1 className="font-display text-sm sm:text-base font-bold text-[#F7F5F0] truncate">
                  {pageTitle}
                </h1>
                <div className="hidden sm:block text-[11px] text-[#9CA3AF] truncate">
                  {project.name} · {project.bpm} BPM · {project.musicalKey} {project.scale}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton />

              <button
                type="button"
                onClick={saveCurrentProject}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#12121A] px-2.5 sm:px-3 text-xs font-semibold text-[#F7F5F0] transition hover:border-[#D4AF37]"
              >
                <Save className="h-3.5 w-3.5 text-[#F5C451]" />
                <span className="hidden sm:inline">Save</span>
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifPanel((v) => !v);
                    if (!showNotifPanel && unreadCount > 0) {
                      markAllNotificationsRead();
                    }
                  }}
                  aria-label="Notifications"
                  className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#12121A] text-[#D1D5DB] hover:border-white/25 hover:text-white"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#D4AF37]" />
                  )}
                </button>

                {showNotifPanel && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-2xl border border-white/15 bg-[#0E0E14] p-3.5 shadow-2xl z-50">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-display text-xs font-bold text-[#F7F5F0]">
                        Studio Activity
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowNotifPanel(false)}
                        className="text-xs text-[#9CA3AF] hover:text-white"
                      >
                        Close
                      </button>
                    </div>
                    <div className="max-h-64 space-y-2 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <p className="py-3 text-xs text-[#9CA3AF]">No recent notifications.</p>
                      ) : (
                        notifications.slice(0, 8).map((n) => (
                          <div
                            key={n.id}
                            className="rounded-xl border border-white/5 bg-[#14141D] p-2.5"
                          >
                            <div className="text-xs font-semibold text-[#F5C451]">{n.title}</div>
                            <div className="mt-0.5 text-[11px] text-[#D1D5DB]">{n.detail}</div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => navigate('/settings')}
                aria-label="Profile and settings"
                className={`flex h-9 w-9 items-center justify-center rounded-full font-display text-xs font-extrabold ${avatarBg}`}
              >
                {settings.artistName.slice(0, 2).toUpperCase()}
              </button>
            </div>
          </div>
        </header>

        {/* System Status & Alerts */}
        <div className="mx-auto w-full max-w-7xl px-3.5 pt-3 sm:px-6">
          {countdownRemaining !== null && (
            <div className="mb-3 flex items-center justify-between rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-4 py-3">
              <span className="font-display text-sm font-bold text-[#F5C451]">
                Count-in starting recording in {countdownRemaining}...
              </span>
              <span className="font-mono-tabular text-2xl font-extrabold text-white">
                {countdownRemaining}
              </span>
            </div>
          )}

          {isRecording && (
            <div className="mb-3 flex items-center justify-between rounded-xl border border-red-500/40 bg-red-500/15 px-4 py-2 text-xs text-red-100">
              <span className="font-semibold">
                {isRecordingPaused ? 'Vocal Recording Paused' : 'Live Vocal Recording Active'}
              </span>
              <button
                type="button"
                onClick={() => navigate('/studio')}
                className="font-semibold text-white underline"
              >
                View Console
              </button>
            </div>
          )}

          {audioCtxState === 'interrupted' && (
            <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/15 p-3 text-xs text-amber-100">
              <div className="flex items-center gap-2">
                <Volume2 className="h-4 w-4 shrink-0 text-amber-400" />
                <span>iOS interrupted the audio engine. Tap Resume to restore playback & mic.</span>
              </div>
              <button
                type="button"
                onClick={resumeInterruptedAudio}
                className="min-h-[38px] rounded-lg bg-[#D4AF37] px-3 font-bold text-[#070709] shrink-0"
              >
                Resume
              </button>
            </div>
          )}

          {!isOnline && (
            <div className="mb-3 flex items-center gap-2 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 py-2 text-xs text-[#E9D5FF]">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>Offline Mode — Recording, DSP Pitch, Presets, Beats & Projects work offline.</span>
            </div>
          )}

          {bannerError && (
            <div className="mb-3 flex items-start justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/15 p-3 text-xs text-red-100">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{bannerError}</span>
              </div>
              <button
                type="button"
                onClick={clearError}
                aria-label="Dismiss error"
                className="text-red-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {bannerSuccess && (
            <div className="mb-3 flex items-center gap-2 rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/15 px-3 py-2.5 text-xs font-medium text-[#F5C451]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{bannerSuccess}</span>
            </div>
          )}

          {/* Routed Page Content */}
          <div className="pt-1">{children}</div>
        </div>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile studio navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/10 bg-[#070709]/95 backdrop-blur-md pb-safe lg:hidden"
      >
        <div className="grid h-16 grid-cols-5 items-center">
          {mobilePrimary.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setShowMoreSheet(false)}
                className={({ isActive }) =>
                  `flex min-h-[48px] flex-col items-center justify-center gap-0.5 transition ${
                    isActive ? 'text-[#F5C451]' : 'text-[#9CA3AF]'
                  }`
                }
              >
                <Icon className="h-5 w-5" />
                <span className="text-[10px] font-semibold tracking-tight">
                  {item.shortLabel}
                </span>
              </NavLink>
            );
          })}

          <button
            type="button"
            onClick={() => setShowMoreSheet((v) => !v)}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 transition ${
              showMoreSheet || isSecondaryActive ? 'text-[#C084FC]' : 'text-[#9CA3AF]'
            }`}
          >
            <Menu className="h-5 w-5" />
            <span className="text-[10px] font-semibold tracking-tight">More</span>
          </button>
        </div>
      </nav>

      {/* Mobile "More" Slide-Up Sheet */}
      {showMoreSheet && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/70 backdrop-blur-sm lg:hidden"
          onClick={() => setShowMoreSheet(false)}
        >
          <div
            className="w-full rounded-t-3xl border-t border-white/15 bg-[#0E0E14] p-5 pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-white/20" />
            <div className="mb-3 flex items-center justify-between">
              <span className="font-display text-sm font-bold text-[#F7F5F0]">
                FINESSE KINGS Suite
              </span>
              <button
                type="button"
                onClick={() => setShowMoreSheet(false)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#9CA3AF] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pb-4">
              {mobileSecondary.map((item) => {
                const Icon = item.icon;
                const active = location.pathname === item.to;
                return (
                  <button
                    key={item.to}
                    type="button"
                    onClick={() => {
                      navigate(item.to);
                      setShowMoreSheet(false);
                    }}
                    className={`flex min-h-[54px] items-center gap-2.5 rounded-xl border px-3.5 text-left text-xs font-semibold transition ${
                      active
                        ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F5C451]'
                        : 'border-white/10 bg-[#14141D] text-[#F7F5F0]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0 text-[#C084FC]" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
