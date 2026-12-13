import React from 'react';
import { normalizeVocalChain } from '../audio/presets';
import { AIProducerTab } from '../components/AIProducerTab';
import { useStudio } from '../context/StudioContext';

export const AIAssistantPage: React.FC = () => {
  const {
    engine,
    project,
    allPresets,
    activePresetId,
    workletSupported,
    updateEffects,
    setKey,
    setScale,
    updateProjectMeta,
    notifySuccess,
    saveCustomPreset,
  } = useStudio();

  const activePresetName =
    allPresets.find((p) => p.id === activePresetId)?.name ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0E0E14] px-4 py-3">
        <div>
          <div className="text-xs text-[#9CA3AF]">
            Generate custom AI vocal chains, key/scale tuning advice, or save your live rack directly to Presets
          </div>
        </div>
        <button
          type="button"
          onClick={() =>
            void saveCustomPreset(
              `AI ${project.musicalKey} ${project.scale} Chain`,
              'AI Engineered',
              `Custom chain tailored for ${project.bpm} BPM.`
            )
          }
          className="min-h-[40px] rounded-xl border border-[#D4AF37]/40 bg-[#14141D] px-3.5 text-xs font-semibold text-[#F5C451] hover:border-[#D4AF37]"
        >
          Save Active Chain to Presets
        </button>
      </div>

      <AIProducerTab
        bpm={project.bpm}
        musicalKey={project.musicalKey}
        scale={project.scale}
        activePresetName={activePresetName}
        trackCount={project.tracks.length}
        sampleRate={engine.getSampleRate()}
        workletSupported={workletSupported}
        supportedMimeType={engine.getSupportedRecordMimeType()}
        latencyCompensationMs={project.latencyCompensationMs}
        onLatencyCompensationChange={(ms) =>
          updateProjectMeta({ latencyCompensationMs: ms })
        }
        onApplyRecommendedChain={(chain, recKey, recScale) => {
          updateEffects(chain);
          if (recKey) setKey(recKey);
          if (recScale) setScale(recScale);
          notifySuccess(
            recKey && recScale
              ? `Applied AI chain + tuned session to ${recKey} ${recScale}`
              : 'Applied AI Engineer chain to live Vocal Rack'
          );
        }}
        onSaveGeneratedPreset={async (name, category, description, chain, recScale) => {
          const normalized = normalizeVocalChain(chain);
          await saveCustomPreset(name, category, description, normalized, recScale);
        }}
      />
    </div>
  );
};
