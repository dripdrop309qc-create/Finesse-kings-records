import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Clapperboard,
  Download,
  FileText,
  Film,
  Music,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { encodeAudioBufferToWav, renderMultitrackMixdown } from '../audio/wavEncoder';
import { triggerBlobDownload, useStudio } from '../context/StudioContext';
import type { MusicVideoConcept, VideoScenePlan } from '../types/studio';

export const MusicVideoPage: React.FC = () => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const songUrlRef = useRef<string | null>(null);
  const { project, engine, notifySuccess, notifyError } = useStudio();

  const [songTitle, setSongTitle] = useState(project.name);
  const [songUrl, setSongUrl] = useState<string | null>(null);
  const [songDurationSec, setSongDurationSec] = useState(90);
  const [songFilename, setSongFilename] = useState<string | null>(null);

  const [genre, setGenre] = useState('Melodic Trap / Luxury Hip-Hop');
  const [mood, setMood] = useState('Nocturnal, gold and royal purple studio lighting');
  const [visualDirection, setVisualDirection] = useState(
    'Intimate late-night booth performance cutting to rooftop city skyline shots'
  );
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('9:16');
  const [clipDuration, setClipDuration] = useState<'5s' | '10s'>('5s');

  const [isGeneratingConcept, setIsGeneratingConcept] = useState(false);
  const [concept, setConcept] = useState<MusicVideoConcept | null>(null);
  const [renderingSceneId, setRenderingSceneId] = useState<string | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);

  useEffect(() => {
    songUrlRef.current = songUrl;
  }, [songUrl]);

  useEffect(() => {
    return () => {
      if (songUrlRef.current) {
        URL.revokeObjectURL(songUrlRef.current);
      }
    };
  }, []);

  const handleUploadFinishedSong = async (file: File) => {
    setVideoError(null);
    if (songUrl) URL.revokeObjectURL(songUrl);
    const url = URL.createObjectURL(file);
    setSongUrl(url);
    setSongFilename(file.name);
    setSongTitle(file.name.replace(/\.[^.]+$/, ''));

    try {
      const decoded = await engine.decodeAudioFile(file);
      setSongDurationSec(Math.round(decoded.durationSec));
      notifySuccess(`Loaded "${file.name}" (${decoded.durationSec.toFixed(1)}s)`);
    } catch {
      // Keep native <audio> playback working even if Web Audio decode has codec variance
    }
  };

  const handleLoadCurrentProjectMix = async () => {
    if (project.tracks.length === 0 || project.tracks.every((t) => t.durationSec === 0)) {
      notifyError('Current project has no audio tracks yet. Record or import a song first.');
      return;
    }
    try {
      const buf = await renderMultitrackMixdown(
        project.tracks,
        project.musicalKey,
        project.scale,
        project.masterVolume,
        project.masterEffects
      );
      const blob = encodeAudioBufferToWav(buf, 16);
      if (songUrl) URL.revokeObjectURL(songUrl);
      const url = URL.createObjectURL(blob);
      setSongUrl(url);
      setSongFilename(`${project.name}-master.wav`);
      setSongTitle(project.name);
      setSongDurationSec(Math.max(15, Math.round(buf.duration)));
      notifySuccess(`Loaded mastered mix of "${project.name}"`);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Could not render project audio.');
    }
  };

  const handleGenerateConcept = async () => {
    setIsGeneratingConcept(true);
    setVideoError(null);
    try {
      const res = await fetch('/api/ai/video-concept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          songTitle,
          durationSec: songDurationSec,
          genre,
          mood,
          visualDirection,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate music video concept.');

      const scenes: VideoScenePlan[] = (data.scenes ?? []).map(
        (s: Omit<VideoScenePlan, 'id'>, idx: number) => ({
          ...s,
          id: `scene_${Date.now()}_${idx}`,
        })
      );

      setConcept({
        title: data.title,
        logline: data.logline,
        visualStyle: data.visualStyle,
        colorGrade: data.colorGrade,
        scenes,
      });
      notifySuccess('Generated music video treatment & storyboard');
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Concept generation failed.');
    } finally {
      setIsGeneratingConcept(false);
    }
  };

  const handleRenderSceneVideo = async (scene: VideoScenePlan) => {
    setRenderingSceneId(scene.id);
    setVideoError(null);
    try {
      const res = await fetch('/api/ai/video-render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: `${scene.visualPrompt}. Action: ${scene.actionNotes}. Camera: ${scene.cameraShot}. Lighting: ${scene.lightingPalette}.`,
          aspectRatio,
          duration: clipDuration,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Video generation failed.');
      }

      setConcept((prev) =>
        prev
          ? {
              ...prev,
              scenes: prev.scenes.map((s) =>
                s.id === scene.id ? { ...s, generatedClipUrl: data.videoDataUrl } : s
              ),
            }
          : prev
      );
      notifySuccess(`Rendered ${clipDuration} video clip for Scene ${scene.sceneNumber}`);
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Video rendering failed.');
    } finally {
      setRenderingSceneId(null);
    }
  };

  const handleExportStoryboardText = () => {
    if (!concept) return;
    const lines = [
      `FINESSE KINGS RECORDS — MUSIC VIDEO TREATMENT`,
      `Title: ${concept.title}`,
      `Song: ${songTitle} (${songDurationSec}s)`,
      `Aspect Ratio: ${aspectRatio}`,
      `Visual Style: ${concept.visualStyle}`,
      `Color Grade: ${concept.colorGrade}`,
      `Logline: ${concept.logline}`,
      '',
      'SCENE STORYBOARD:',
      ...concept.scenes.flatMap((s) => [
        `--- Scene ${s.sceneNumber} (${s.timeRange}) ---`,
        `Location: ${s.location}`,
        `Camera Shot: ${s.cameraShot}`,
        `Lighting: ${s.lightingPalette}`,
        `Action: ${s.actionNotes}`,
        `AI Video Prompt: ${s.visualPrompt}`,
        '',
      ]),
    ].join('\n');
    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const slug = concept.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'treatment';
    triggerBlobDownload(blob, `${slug}-storyboard.txt`);
    notifySuccess('Downloaded storyboard treatment');
  };

  const handleAddBlankScene = () => {
    setConcept((prev) => {
      const base: MusicVideoConcept = prev ?? {
        title: `${songTitle} — Visual Treatment`,
        logline: 'Custom storyboard sequence.',
        visualStyle: 'Anamorphic nocturnal cinema',
        colorGrade: 'Obsidian shadows with burnished gold and violet highlights',
        scenes: [],
      };
      const nextNum = base.scenes.length + 1;
      return {
        ...base,
        scenes: [
          ...base.scenes,
          {
            id: `scene_${Date.now()}`,
            sceneNumber: nextNum,
            timeRange: '00:00 - 00:15',
            location: 'Recording Booth / City Rooftop',
            cameraShot: 'Slow push-in medium close-up',
            lightingPalette: 'Warm gold key light + purple rim',
            actionNotes: 'Artist delivers hook directly to lens',
            visualPrompt:
              'Cinematic hip-hop artist performing in a dark luxury recording studio bathed in warm gold and royal purple rim lighting, shallow depth of field, 35mm film grain.',
          },
        ],
      };
    });
  };

  const handleUpdateScene = (id: string, patch: Partial<VideoScenePlan>) => {
    setConcept((prev) =>
      prev
        ? {
            ...prev,
            scenes: prev.scenes.map((s) => (s.id === id ? { ...s, ...patch } : s)),
          }
        : prev
    );
  };

  const handleDeleteScene = (id: string) => {
    setConcept((prev) =>
      prev
        ? {
            ...prev,
            scenes: prev.scenes.filter((s) => s.id !== id),
          }
        : prev
    );
  };

  return (
    <div className="space-y-4 lg:grid lg:grid-cols-12 lg:gap-6 lg:space-y-0">
      {/* Left: Song Upload & Concept Planner */}
      <div className="space-y-4 lg:col-span-5">
        {/* Finished Song Upload */}
        <div className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4 space-y-3">
          <h2 className="font-display text-base font-bold text-[#F7F5F0] flex items-center gap-2">
            <Music className="h-4 w-4 text-[#D4AF37]" />
            1. Finished Song Source
          </h2>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5C451] px-4 text-xs font-extrabold text-[#070709]"
            >
              <Upload className="h-4 w-4" />
              <span>Upload Finished Song</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.aac"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleUploadFinishedSong(file);
                  e.target.value = '';
                }
              }}
            />

            <button
              type="button"
              onClick={() => void handleLoadCurrentProjectMix()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#14141D] px-3.5 text-xs font-semibold text-[#F7F5F0] hover:border-[#8B5CF6]"
            >
              <span>Use Active Project</span>
            </button>
          </div>

          {songUrl && (
            <div className="rounded-xl border border-white/10 bg-[#070709] p-3">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="truncate font-semibold text-[#F5C451]">
                  {songFilename || songTitle}
                </span>
                <span className="font-mono-tabular text-[#9CA3AF]">{songDurationSec}s</span>
              </div>
              <audio controls src={songUrl} className="w-full h-9" />
            </div>
          )}
        </div>

        {/* Concept & Treatment Form */}
        <div className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4 space-y-3">
          <h2 className="font-display text-base font-bold text-[#F7F5F0] flex items-center gap-2">
            <Clapperboard className="h-4 w-4 text-[#C084FC]" />
            2. Video Concept & Direction
          </h2>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#D1D5DB]">Song Title</label>
            <input
              type="text"
              value={songTitle}
              onChange={(e) => setSongTitle(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#14141D] px-3 text-sm text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#D1D5DB]">Genre</label>
              <input
                type="text"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#14141D] px-3 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#D1D5DB]">Aspect Ratio</label>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as '16:9' | '9:16')}
                className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#14141D] px-3 text-xs font-semibold text-[#F5C451] focus:outline-none"
              >
                <option value="9:16">9:16 Vertical</option>
                <option value="16:9">16:9 Cinema</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#D1D5DB]">Clip Length</label>
              <select
                value={clipDuration}
                onChange={(e) => setClipDuration(e.target.value as '5s' | '10s')}
                className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#14141D] px-3 text-xs font-semibold text-[#C084FC] focus:outline-none"
              >
                <option value="5s">5 Seconds</option>
                <option value="10s">10 Seconds</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#D1D5DB]">Mood & Lighting</label>
            <input
              type="text"
              value={mood}
              onChange={(e) => setMood(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#14141D] px-3 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#D1D5DB]">
              Visual Story & Locations
            </label>
            <textarea
              rows={2}
              value={visualDirection}
              onChange={(e) => setVisualDirection(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#14141D] p-3 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isGeneratingConcept}
              onClick={() => void handleGenerateConcept()}
              className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#8B5CF6] px-4 text-xs font-bold text-white hover:bg-[#7C3AED] disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              <span>{isGeneratingConcept ? 'Directing Scenes...' : 'Generate AI Storyboard'}</span>
            </button>

            <button
              type="button"
              onClick={handleAddBlankScene}
              className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#14141D] px-3 text-xs font-semibold text-[#F7F5F0]"
            >
              <Plus className="h-4 w-4 text-[#D4AF37]" />
              <span>Add Scene</span>
            </button>
          </div>
        </div>
      </div>

      {/* Right: Storyboard & Video Generation Workspace */}
      <div className="space-y-4 lg:col-span-7">
        {videoError && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-100">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <p>{videoError}</p>
          </div>
        )}

        {!concept ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-[#0E0E14] p-10 text-center">
            <Film className="mx-auto h-10 w-10 text-[#C084FC]" />
            <h3 className="mt-3 font-display text-base font-bold text-[#F7F5F0]">
              Storyboard & Scene Planner
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-[#9CA3AF]">
              Upload your finished track or use your active project, then generate an AI scene-by-scene treatment or add custom scenes. Scene video clips render via Gemini Omni Flash when a billing-enabled key is configured.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Treatment Header */}
            <div className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[#C084FC]">Director Treatment</div>
                  <h3 className="font-display text-lg font-extrabold text-[#F5C451]">
                    {concept.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={handleExportStoryboardText}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#14141D] px-3 text-xs font-semibold text-[#F7F5F0] hover:border-[#D4AF37]"
                >
                  <FileText className="h-3.5 w-3.5 text-[#D4AF37]" />
                  <span>Export Script</span>
                </button>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#D1D5DB]">{concept.logline}</p>
              <div className="mt-2.5 flex flex-wrap gap-3 text-[11px] text-[#9CA3AF]">
                <span>Style: {concept.visualStyle}</span>
                <span aria-hidden="true">·</span>
                <span>Grade: {concept.colorGrade}</span>
              </div>
            </div>

            {/* Scene Cards */}
            {concept.scenes.map((scene) => {
              const isRendering = renderingSceneId === scene.id;
              return (
                <div
                  key={scene.id}
                  className="rounded-2xl border border-white/10 bg-[#0E0E14] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular rounded-lg bg-[#8B5CF6]/20 px-2 py-1 text-xs font-bold text-[#C084FC]">
                        Scene {scene.sceneNumber}
                      </span>
                      <input
                        type="text"
                        value={scene.timeRange}
                        onChange={(e) =>
                          handleUpdateScene(scene.id, { timeRange: e.target.value })
                        }
                        aria-label={`Scene ${scene.sceneNumber} time range`}
                        className="font-mono-tabular w-28 bg-transparent text-xs font-semibold text-[#F5C451] focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteScene(scene.id)}
                      aria-label={`Delete scene ${scene.sceneNumber}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9CA3AF] hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                    <div className="rounded-xl bg-[#070709] p-2.5 border border-white/5">
                      <span className="text-[#9CA3AF]">Location & Shot: </span>
                      <span className="text-[#F7F5F0]">
                        {scene.location} — {scene.cameraShot}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#070709] p-2.5 border border-white/5">
                      <span className="text-[#9CA3AF]">Lighting: </span>
                      <span className="text-[#F7F5F0]">{scene.lightingPalette}</span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#070709] p-2.5 border border-white/5 text-xs">
                    <span className="text-[#9CA3AF]">Action Direction: </span>
                    <span className="text-[#D1D5DB]">{scene.actionNotes}</span>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] text-[#9CA3AF]">
                      Video Generation Prompt (Editable)
                    </label>
                    <textarea
                      rows={2}
                      value={scene.visualPrompt}
                      onChange={(e) =>
                        handleUpdateScene(scene.id, { visualPrompt: e.target.value })
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#14141D] p-2.5 text-xs text-[#F7F5F0] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  {scene.generatedClipUrl && (
                    <div className="rounded-xl border border-[#D4AF37]/40 bg-[#070709] p-3 space-y-2">
                      <video
                        controls
                        playsInline
                        src={scene.generatedClipUrl}
                        className="w-full max-h-72 rounded-lg bg-black"
                      />
                      <a
                        href={scene.generatedClipUrl}
                        download={`scene-${scene.sceneNumber}.mp4`}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 text-xs font-bold text-[#070709]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download Clip (.mp4)</span>
                      </a>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={Boolean(renderingSceneId)}
                      onClick={() => void handleRenderSceneVideo(scene)}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5C451] px-4 text-xs font-extrabold text-[#070709] disabled:opacity-50"
                    >
                      <Video className="h-4 w-4" />
                      <span>
                        {isRendering ? `Rendering ${clipDuration} Clip...` : `Generate ${clipDuration} Clip`}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
