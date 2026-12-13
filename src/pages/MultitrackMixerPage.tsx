import React from 'react';
import { MultitrackWorkspaceTab } from '../components/MultitrackWorkspaceTab';
import { useStudio } from '../context/StudioContext';

export const MultitrackMixerPage: React.FC = () => {
  const {
    project,
    savedProjects,
    selectedTrack,
    isPlaying,
    isRecording,
    playbackPosSec,
    isRenderingBounce,
    isGeneratingBeat,
    exportProgress,
    capabilities,
    canUndo,
    canRedo,
    hasUnsavedChanges,
    metronomeEnabled,
    metronomeVolume,
    countInEnabled,
    selectTrack,
    updateProjectMeta,
    updateMasterEffects,
    createEmptyTrack,
    armTrack,
    updateTrack,
    recomputeTrackTrim,
    splitTrackClip,
    duplicateClipOnTimeline,
    duplicateTrack,
    deleteTrack,
    pushUndoCheckpoint,
    undo,
    redo,
    playPause,
    stopTransport,
    seekPlayback,
    toggleMetronome,
    setMetronomeVolume,
    toggleCountIn,
    toggleLoop,
    setLoopBounds,
    toggleRecord,
    importAudioFileToProject,
    generateStudioBeatToProject,
    startMixExport,
    clearExportState,
    saveCurrentProject,
    createNewProject,
    loadProjectById,
    deleteProjectById,
  } = useStudio();

  return (
    <div className="space-y-4">
      <MultitrackWorkspaceTab
        project={project}
        savedProjects={savedProjects}
        selectedTrackId={selectedTrack?.id ?? null}
        isPlaying={isPlaying}
        isRecording={isRecording}
        playbackPosSec={playbackPosSec}
        isRenderingBounce={isRenderingBounce}
        isGeneratingBeat={isGeneratingBeat}
        exportProgress={exportProgress}
        capabilities={capabilities}
        canUndo={canUndo}
        canRedo={canRedo}
        hasUnsavedChanges={hasUnsavedChanges}
        metronomeEnabled={metronomeEnabled}
        metronomeVolume={metronomeVolume}
        countInEnabled={countInEnabled}
        onSelectTrack={selectTrack}
        onUpdateProjectMeta={updateProjectMeta}
        onUpdateMasterEffects={updateMasterEffects}
        onCreateEmptyTrack={createEmptyTrack}
        onArmTrack={armTrack}
        onUpdateTrack={updateTrack}
        onRecomputeTrackTrim={recomputeTrackTrim}
        onSplitTrackClip={splitTrackClip}
        onDuplicateClipOnTimeline={duplicateClipOnTimeline}
        onDuplicateTrack={duplicateTrack}
        onDeleteTrack={deleteTrack}
        onPushUndoCheckpoint={pushUndoCheckpoint}
        onUndo={undo}
        onRedo={redo}
        onPlayPause={playPause}
        onStop={stopTransport}
        onSeekPlayback={seekPlayback}
        onToggleMetronome={toggleMetronome}
        onSetMetronomeVolume={setMetronomeVolume}
        onToggleCountIn={toggleCountIn}
        onToggleLoop={toggleLoop}
        onSetLoopBounds={setLoopBounds}
        onRecordVocalTrack={toggleRecord}
        onImportAudioFile={importAudioFileToProject}
        onGenerateStudioBeat={generateStudioBeatToProject}
        onStartMixExport={startMixExport}
        onClearExportState={clearExportState}
        onSaveProject={saveCurrentProject}
        onCreateNewProject={createNewProject}
        onLoadProject={loadProjectById}
        onDeleteSavedProject={deleteProjectById}
      />
    </div>
  );
};
