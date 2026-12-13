import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const VALID_KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const VALID_SCALES = [
  'Chromatic',
  'Major',
  'Minor',
  'Dorian',
  'Phrygian',
  'Harmonic Minor',
  'Pentatonic Major',
  'Pentatonic Minor',
  'Blues',
] as const;

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function sanitizeRecommendedChain(raw: Record<string, unknown> | undefined) {
  const r = raw ?? {};
  return {
    pitchEnabled: typeof r.pitchEnabled === 'boolean' ? r.pitchEnabled : true,
    retuneSpeed: Math.round(clampNum(r.retuneSpeed, 0, 100, 72)),
    correctionStrength: Math.round(clampNum(r.correctionStrength, 0, 100, 82)),
    humanize: Math.round(clampNum(r.humanize, 0, 100, 28)),
    pitchShiftSemitones: Math.round(clampNum(r.pitchShiftSemitones, -12, 12, 0)),
    inputGain: Math.round(clampNum(r.inputGain, 0.4, 2.2, 1.05) * 100) / 100,
    highPassHz: Math.round(clampNum(r.highPassHz, 20, 250, 95)),
    lowPassHz: Math.round(clampNum(r.lowPassHz, 3500, 20000, 16500)),
    lowGainDb: Math.round(clampNum(r.lowGainDb, -12, 12, -1) * 2) / 2,
    midFreqHz: Math.round(clampNum(r.midFreqHz, 400, 5000, 2800)),
    midGainDb: Math.round(clampNum(r.midGainDb, -12, 12, 2.5) * 2) / 2,
    highGainDb: Math.round(clampNum(r.highGainDb, -12, 12, 3.5) * 2) / 2,
    compThresholdDb: Math.round(clampNum(r.compThresholdDb, -42, -2, -20)),
    compRatio: Math.round(clampNum(r.compRatio, 1, 14, 4.5) * 2) / 2,
    compAttackMs: Math.round(clampNum(r.compAttackMs, 1, 70, 9)),
    compReleaseMs: Math.round(clampNum(r.compReleaseMs, 35, 450, 150)),
    driveAmount: Math.round(clampNum(r.driveAmount, 0, 0.75, 0.08) * 100) / 100,
    chorusMix: Math.round(clampNum(r.chorusMix, 0, 0.65, 0.1) * 100) / 100,
    chorusRateHz: Math.round(clampNum(r.chorusRateHz, 0.3, 4.0, 1.1) * 100) / 100,
    chorusDepthMs: Math.round(clampNum(r.chorusDepthMs, 1, 12, 4.2) * 10) / 10,
    delayMix: Math.round(clampNum(r.delayMix, 0, 0.6, 0.14) * 100) / 100,
    delayTimeMs: Math.round(clampNum(r.delayTimeMs, 50, 650, 240)),
    delayFeedback: Math.round(clampNum(r.delayFeedback, 0, 0.7, 0.28) * 100) / 100,
    echoMix: Math.round(clampNum(r.echoMix, 0, 0.6, 0.1) * 100) / 100,
    echoTimeMs: Math.round(clampNum(r.echoTimeMs, 150, 950, 420)),
    echoFeedback: Math.round(clampNum(r.echoFeedback, 0, 0.7, 0.25) * 100) / 100,
    reverbMix: Math.round(clampNum(r.reverbMix, 0, 0.7, 0.22) * 100) / 100,
    reverbDecay: Math.round(clampNum(r.reverbDecay, 0.3, 4.8, 1.8) * 10) / 10,
  };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function classifyGeminiError(err: unknown, paidHint = false): { status: number; message: string; requiresPaidKey?: boolean } {
  const raw = err instanceof Error ? err.message : String(err || 'AI service request failed');
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 403,
      message:
        'Gemini API key was rejected or lacks permission. Check GEMINI_API_KEY in Settings > Secrets.',
      requiresPaidKey: paidHint,
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429') || raw.includes('quota')) {
    return {
      status: paidHint ? 402 : 429,
      message: paidHint
        ? 'Omni Flash video rendering requires a billing-enabled Gemini API key or exceeded quota in Settings > Secrets.'
        : 'Gemini API quota exceeded. Check your plan or billing key in Settings > Secrets.',
      requiresPaidKey: paidHint,
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 404,
      message: `Requested Gemini model was not found or unavailable: ${raw}`,
    };
  }
  return { status: 500, message: raw };
}

async function callWithRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isPermanent =
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('API_KEY_INVALID') ||
        msg.includes('INVALID_ARGUMENT') ||
        msg.includes('NOT_FOUND') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('400') ||
        msg.includes('403') ||
        msg.includes('404') ||
        msg.includes('429');
      if (isPermanent || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 450 * attempt));
    }
  }
  throw lastErr;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    res.json({
      ok: true,
      aiConfigured: Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY'),
      textModel: 'gemini-4-hydrogen',
      videoModel: 'gemini-omni-1.2-flash',
    });
  });

  app.post('/api/ai/producer', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured. Open Settings > Secrets to add your key for AI Vocal Mix & Preset generation.',
      });
      return;
    }

    const { goal, vibe, bpm, musicalKey, scale, currentPresetName, trackCount } = req.body ?? {};
    if (!goal || typeof goal !== 'string') {
      res.status(400).json({ error: 'Please describe the vocal sound or mix goal you want.' });
      return;
    }

    try {
      const prompt = [
        'You are the senior vocal mix engineer and preset sound designer at FINESSE KINGS RECORDS.',
        'The artist is recording on an iPhone Safari vocal studio with live Web Audio DSP (YIN Auto-Tune, Preamp, HPF/LPF, 3-band EQ, Compressor, Saturation Drive, Stereo Chorus, Stereo Delay, Tape Echo, Convolution Reverb).',
        `Session Context: BPM=${Number(bpm) || 130}, Current Key=${String(musicalKey || 'C')} ${String(scale || 'Minor')}, Active Preset=${String(currentPresetName || 'Custom')}, Tracks=${Number(trackCount) || 1}.`,
        `Target Style / Vibe: ${String(vibe || 'Modern Hip-Hop / Melodic')}.`,
        `Artist Sound Description / Goal: ${goal.slice(0, 700)}`,
        'Design a complete, custom-tailored vocal DSP chain, recommend the best musical key & scale for this vibe (or validate the current one), explain each major mixing decision clearly for the artist, and provide iPhone vocal recording technique improvements.',
      ].join('\n');

      const response = await callWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            systemInstruction:
              'You are a platinum vocal producer and mix engineer. Stay strictly inside these exact musical DSP ranges: retuneSpeed (0-100), correctionStrength (0-100), humanize (0-100), pitchShiftSemitones (-12 to 12 integer), inputGain (0.5-2.0), highPassHz (40-220), lowPassHz (5000-20000), lowGainDb (-12 to 12), midFreqHz (500-5000), midGainDb (-12 to 12), highGainDb (-12 to 12), compThresholdDb (-40 to -4), compRatio (1.5 to 12), compAttackMs (1 to 60), compReleaseMs (40 to 400), driveAmount (0 to 0.7), chorusMix (0 to 0.6), chorusRateHz (0.3 to 3.8), chorusDepthMs (1 to 10), delayMix (0 to 0.55), delayTimeMs (60 to 600), delayFeedback (0 to 0.65), echoMix (0 to 0.55), echoTimeMs (180 to 900), echoFeedback (0 to 0.65), reverbMix (0 to 0.65), reverbDecay (0.4 to 4.5). For recommendedKey pick one of C, C#, D, D#, E, F, F#, G, G#, A, A#, B. For recommendedScale pick one of Chromatic, Major, Minor, Dorian, Phrygian, Harmonic Minor, Pentatonic Major, Pentatonic Minor, Blues.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                headline: { type: Type.STRING },
                suggestedPresetName: { type: Type.STRING },
                presetCategory: { type: Type.STRING },
                explanation: { type: Type.STRING },
                recommendedKey: { type: Type.STRING },
                recommendedScale: { type: Type.STRING },
                keyScaleReason: { type: Type.STRING },
                recommendedChain: {
                  type: Type.OBJECT,
                  properties: {
                    pitchEnabled: { type: Type.BOOLEAN },
                    retuneSpeed: { type: Type.NUMBER },
                    correctionStrength: { type: Type.NUMBER },
                    humanize: { type: Type.NUMBER },
                    pitchShiftSemitones: { type: Type.INTEGER },
                    inputGain: { type: Type.NUMBER },
                    highPassHz: { type: Type.NUMBER },
                    lowPassHz: { type: Type.NUMBER },
                    lowGainDb: { type: Type.NUMBER },
                    midFreqHz: { type: Type.NUMBER },
                    midGainDb: { type: Type.NUMBER },
                    highGainDb: { type: Type.NUMBER },
                    compThresholdDb: { type: Type.NUMBER },
                    compRatio: { type: Type.NUMBER },
                    compAttackMs: { type: Type.NUMBER },
                    compReleaseMs: { type: Type.NUMBER },
                    driveAmount: { type: Type.NUMBER },
                    chorusMix: { type: Type.NUMBER },
                    chorusRateHz: { type: Type.NUMBER },
                    chorusDepthMs: { type: Type.NUMBER },
                    delayMix: { type: Type.NUMBER },
                    delayTimeMs: { type: Type.NUMBER },
                    delayFeedback: { type: Type.NUMBER },
                    echoMix: { type: Type.NUMBER },
                    echoTimeMs: { type: Type.NUMBER },
                    echoFeedback: { type: Type.NUMBER },
                    reverbMix: { type: Type.NUMBER },
                    reverbDecay: { type: Type.NUMBER },
                  },
                  required: [
                    'pitchEnabled',
                    'retuneSpeed',
                    'correctionStrength',
                    'humanize',
                    'pitchShiftSemitones',
                    'inputGain',
                    'highPassHz',
                    'lowPassHz',
                    'lowGainDb',
                    'midFreqHz',
                    'midGainDb',
                    'highGainDb',
                    'compThresholdDb',
                    'compRatio',
                    'compAttackMs',
                    'compReleaseMs',
                    'driveAmount',
                    'chorusMix',
                    'chorusRateHz',
                    'chorusDepthMs',
                    'delayMix',
                    'delayTimeMs',
                    'delayFeedback',
                    'echoMix',
                    'echoTimeMs',
                    'echoFeedback',
                    'reverbMix',
                    'reverbDecay',
                  ],
                },
                mixingBreakdown: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      stage: { type: Type.STRING },
                      setting: { type: Type.STRING },
                      reason: { type: Type.STRING },
                    },
                    required: ['stage', 'setting', 'reason'],
                  },
                },
                recordingImprovements: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                arrangementTips: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: [
                'headline',
                'suggestedPresetName',
                'presetCategory',
                'explanation',
                'recommendedKey',
                'recommendedScale',
                'keyScaleReason',
                'recommendedChain',
                'mixingBreakdown',
                'recordingImprovements',
                'arrangementTips',
              ],
            },
          },
        })
      );

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);

      const safeKey = VALID_KEYS.includes(parsed.recommendedKey)
        ? parsed.recommendedKey
        : VALID_KEYS.includes(musicalKey)
          ? musicalKey
          : 'C';
      const safeScale = VALID_SCALES.includes(parsed.recommendedScale)
        ? parsed.recommendedScale
        : VALID_SCALES.includes(scale)
          ? scale
          : 'Minor';

      res.json({
        ...parsed,
        recommendedKey: safeKey,
        recommendedScale: safeScale,
        recommendedChain: sanitizeRecommendedChain(parsed.recommendedChain),
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({ error: classified.message });
    }
  });

  app.post('/api/ai/lyrics', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured. Open Settings > Secrets to add your key for AI Song Assistant.',
      });
      return;
    }

    const { topic, subgenre, bpm, musicalKey, scale, mood } = req.body ?? {};
    if (!topic || typeof topic !== 'string') {
      res.status(400).json({ error: 'Please enter a song theme, title, or vibe prompt.' });
      return;
    }

    try {
      const prompt = [
        'Act as a hit songwriter, vocal producer, and recording booth coach at FINESSE KINGS RECORDS.',
        `Subgenre: ${String(subgenre || 'Melodic Rap')}`,
        `Tempo: ${Number(bpm) || 130} BPM, Key: ${String(musicalKey || 'C')} ${String(scale || 'Minor')}`,
        `Mood: ${String(mood || 'Confident and nocturnal')}`,
        `Topic / Prompt: ${topic.slice(0, 500)}`,
        'Return: (1) 3 distinct song title & concept ideas, (2) a catchy 4-line hook, (3) multisyllabic rhyme suggestions, (4) 8 rhythmic verse bars, (5) full song structure map with bar counts, (6) rhythmic flow & cadence pocket instructions tailored to this BPM, (7) ad-libs & delivery notes, and (8) practical vocal recording tips.',
      ].join('\n');

      const response = await callWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            systemInstruction:
              'You are a chart-topping songwriter and vocal coach. Write punchy, rhythmic, authentic lyrics with syllable timing suited to the specified BPM and subgenre.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                songIdeas: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      concept: { type: Type.STRING },
                      mood: { type: Type.STRING },
                    },
                    required: ['title', 'concept', 'mood'],
                  },
                },
                hook: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                rhymeSuggestions: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                verseBars: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                songStructure: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                flowAndCadence: { type: Type.STRING },
                adlibs: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                deliveryNotes: { type: Type.STRING },
                recordingAdvice: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: [
                'songIdeas',
                'hook',
                'rhymeSuggestions',
                'verseBars',
                'songStructure',
                'flowAndCadence',
                'adlibs',
                'deliveryNotes',
                'recordingAdvice',
              ],
            },
          },
        })
      );

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({ error: classified.message });
    }
  });

  app.post('/api/ai/video-concept', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured. Open Settings > Secrets to enable AI Music Video concept & storyboard generation.',
      });
      return;
    }

    const { songTitle, durationSec, genre, mood, visualDirection } = req.body ?? {};
    if (!songTitle || typeof songTitle !== 'string') {
      res.status(400).json({ error: 'Please enter a song title or upload a finished track.' });
      return;
    }

    try {
      const totalDur = Math.max(15, Math.min(300, Number(durationSec) || 90));
      const prompt = [
        'Create a cinematic music video treatment and shot-by-shot storyboard.',
        `Song Title: ${songTitle.slice(0, 120)}`,
        `Song Duration: ${Math.round(totalDur)} seconds`,
        `Genre: ${String(genre || 'Melodic Trap / Luxury Hip-Hop')}`,
        `Mood: ${String(mood || 'Nocturnal, gold and royal purple studio lighting')}`,
        `Artist Visual Notes: ${String(visualDirection || 'High-contrast urban nightscapes and intimate booth performance')}`,
        'Generate 4 distinct scenes timed cleanly across the song duration with camera angles, lighting, action notes, and rich visual prompts suitable for AI video generation.',
      ].join('\n');

      const response = await callWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            systemInstruction:
              'You are an award-winning music video director. Return a concise treatment and 4 chronological scenes with practical shot directions and rich visual prompts.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                logline: { type: Type.STRING },
                visualStyle: { type: Type.STRING },
                colorGrade: { type: Type.STRING },
                scenes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      sceneNumber: { type: Type.INTEGER },
                      timeRange: { type: Type.STRING },
                      location: { type: Type.STRING },
                      cameraShot: { type: Type.STRING },
                      lightingPalette: { type: Type.STRING },
                      actionNotes: { type: Type.STRING },
                      visualPrompt: { type: Type.STRING },
                    },
                    required: [
                      'sceneNumber',
                      'timeRange',
                      'location',
                      'cameraShot',
                      'lightingPalette',
                      'actionNotes',
                      'visualPrompt',
                    ],
                  },
                },
              },
              required: ['title', 'logline', 'visualStyle', 'colorGrade', 'scenes'],
            },
          },
        })
      );

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({ error: classified.message });
    }
  });

  app.post('/api/ai/video-render', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured. Open Settings > Secrets with a billing-enabled API key to render video clips.',
        requiresPaidKey: true,
      });
      return;
    }

    const { prompt, aspectRatio, duration } = req.body ?? {};
    if (!prompt || typeof prompt !== 'string') {
      res.status(400).json({ error: 'Scene visual prompt is required to render a video clip.' });
      return;
    }

    try {
      const ratio = aspectRatio === '9:16' ? '9:16' : '16:9';
      const clipDuration = duration === '10s' ? '10s' : '5s';
      const interaction = await ai.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          input: prompt.slice(0, 800),
          background: false,
          store: false,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: ratio,
            duration: clipDuration,
            resolution: '720p',
          },
        },
        { timeout: 300000 }
      );

      const videoPart = interaction.output_video;
      if (!videoPart || !videoPart.data) {
        res.status(502).json({
          error: 'Video service returned no video payload. Try refining your scene prompt.',
        });
        return;
      }

      const mime = videoPart.mime_type || 'video/mp4';
      res.json({
        videoDataUrl: `data:${mime};base64,${videoPart.data}`,
        mimeType: mime,
      });
    } catch (err) {
      const classified = classifyGeminiError(err, true);
      res.status(classified.status).json({
        error: classified.message,
        requiresPaidKey: Boolean(classified.requiresPaidKey),
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FINESSE KINGS RECORDS Studio running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
