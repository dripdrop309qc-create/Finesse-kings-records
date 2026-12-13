import React from 'react';
import { PitchStudioTab } from '../components/PitchStudioTab';
import { useStudio } from '../context/StudioContext';

export const PitchStudioPage: React.FC = () => {
  const {
    engine,
    workletSupported,
    isMicActive,
    isMonitoring,
    isRecording,
    isRecordingPaused,
    isPlaying,
    recordingSeconds,
    liveRecordingPeaks,
    recordProcessed,
    hasBluetoothWarning,
    project,
    effects,
    allPresets,
    favoritePresetIds,
    activePresetId,
    telemetry,
    selectedTrack,
    isBakingTrack,
    isExportingProcessed,
    lastCompressedExport,
    lastTakePreviewUrl,
    toggleMic,
    toggleMonitor,
    setRecordProcessed,
    toggleRecord,
    pauseResumeRecord,
    playPause,
    stopTransport,
    setKey,
    setScale,
    updateEffects,
    applyPreset,
    toggleFavoritePreset,
    saveCustomPreset,
    renamePreset,
    deleteCustomPreset,
    bakePitchToSelectedTrack,
    exportProcessedVocalWav,
    exportLastCompressed,
  } = useStudio();

  return (
    <div className="space-y-4">
      <PitchStudioTab
        engine={engine}
        workletSupported={workletSupported}
        isMicActive={isMicActive}
        isMonitoring={isMonitoring}
        isRecording={isRecording}
        isRecordingPaused={isRecordingPaused}
        isPlaying={isPlaying}
        recordingSeconds={recordingSeconds}
        liveRecordingPeaks={liveRecordingPeaks}
        recordProcessed={recordProcessed}
        hasBluetoothWarning={hasBluetoothWarning}
        musicalKey={project.musicalKey}
        scale={project.scale}
        effects={effects}
        allPresets={allPresets}
        favoritePresetIds={favoritePresetIds}
        activePresetId={activePresetId}
        telemetry={telemetry}
        selectedTrack={selectedTrack}
        isBakingTrack={isBakingTrack}
        isExportingProcessed={isExportingProcessed}
        lastCompressedExport={lastCompressedExport}
        lastTakePreviewUrl={lastTakePreviewUrl}
        onToggleMic={toggleMic}
        onToggleMonitor={toggleMonitor}
        onToggleRecordProcessed={setRecordProcessed}
        onToggleRecord={toggleRecord}
        onPauseResumeRecord={pauseResumeRecord}
        onPlayPause={playPause}
        onStopTransport={stopTransport}
        onKeyChange={setKey}
        onScaleChange={setScale}
        onUpdateEffects={updateEffects}
        onApplyPreset={applyPreset}
        onToggleFavoritePreset={toggleFavoritePreset}
        onSaveCustomPreset={saveCustomPreset}
        onRenamePreset={renamePreset}
        onDeleteCustomPreset={deleteCustomPreset}
        onBakePitchToSelectedTrack={bakePitchToSelectedTrack}
        onExportProcessedWav={exportProcessedVocalWav}
        onExportLastCompressed={exportLastCompressed}
      />
    </div>
  );
};
