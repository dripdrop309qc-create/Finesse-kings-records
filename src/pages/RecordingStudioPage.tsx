import React from 'react';
import { Timer } from 'lucide-react';
import { StudioConsoleTab } from '../components/StudioConsoleTab';
import { useStudio } from '../context/StudioContext';

export const RecordingStudioPage: React.FC = () => {
  const {
    engine,
    isMicActive,
    isMonitoring,
    studioRawMode,
    isRecording,
    isRecordingPaused,
    recordProcessed,
    isPlaying,
    recordingSeconds,
    liveRecordingPeaks,
    playbackPosSec,
    selectedTrack,
    effects,
    project,
    devices,
    selectedDeviceId,
    hasBluetoothWarning,
    capabilities,
    audioFallbackNotice,
    lastCompressedExport,
    lastTakePreviewUrl,
    settings,
    toggleMic,
    toggleMonitor,
    toggleStudioRawMode,
    selectDevice,
    setRecordProcessed,
    toggleRecord,
    pauseResumeRecord,
    playPause,
    stopTransport,
    importAudioFileToProject,
    updateEffects,
    updateProjectMeta,
    exportSelectedTrackWav,
    exportLastCompressed,
    updateSettings,
  } = useStudio();

  return (
    <div className="space-y-4">
      {/* Recording Countdown Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0E0E14] px-4 py-3">
        <div className="flex items-center gap-2 text-xs font-medium text-[#D1D5DB]">
          <Timer className="h-4 w-4 text-[#D4AF37]" />
          <span>Recording Count-In</span>
        </div>
        <div className="flex items-center gap-1.5 rounded-xl bg-[#070709] p-1 border border-white/5">
          {([0, 3, 4] as const).map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => updateSettings({ countdownSeconds: sec })}
              className={`min-h-[36px] rounded-lg px-3 font-mono-tabular text-xs font-semibold transition ${
                settings.countdownSeconds === sec
                  ? 'bg-[#D4AF37] text-[#070709]'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              {sec === 0 ? 'Off' : `${sec}s`}
            </button>
          ))}
        </div>
      </div>

      <StudioConsoleTab
        engine={engine}
        isMicActive={isMicActive}
        isMonitoring={isMonitoring}
        studioRawMode={studioRawMode}
        isRecording={isRecording}
        isRecordingPaused={isRecordingPaused}
        recordProcessed={recordProcessed}
        isPlaying={isPlaying}
        recordingSeconds={recordingSeconds}
        liveRecordingPeaks={liveRecordingPeaks}
        playbackPosSec={playbackPosSec}
        selectedTrack={selectedTrack}
        effects={effects}
        masterVolume={project.masterVolume}
        devices={devices}
        selectedDeviceId={selectedDeviceId}
        hasBluetoothWarning={hasBluetoothWarning}
        capabilities={capabilities}
        audioFallbackNotice={audioFallbackNotice}
        lastCompressedExport={lastCompressedExport}
        lastTakePreviewUrl={lastTakePreviewUrl}
        onToggleMic={toggleMic}
        onToggleMonitor={toggleMonitor}
        onToggleStudioRawMode={toggleStudioRawMode}
        onSelectDevice={selectDevice}
        onToggleRecordProcessed={setRecordProcessed}
        onToggleRecord={toggleRecord}
        onPauseResumeRecord={pauseResumeRecord}
        onPlayPause={playPause}
        onStop={stopTransport}
        onImportAudioFile={importAudioFileToProject}
        onUpdateEffects={updateEffects}
        onMasterVolumeChange={(vol) => updateProjectMeta({ masterVolume: vol })}
        onExportSelectedTrackWav={exportSelectedTrackWav}
        onExportLastCompressed={exportLastCompressed}
      />
    </div>
  );
};
