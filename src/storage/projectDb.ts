import {
  getTrackClipWindow,
  normalizeMasterEffects,
  normalizeVocalChain,
} from '../audio/presets';
import type {
  BeatLibraryItem,
  StudioNotification,
  StudioProject,
  StudioProjectSummary,
  StudioSettings,
  StudioTrack,
  VocalPreset,
} from '../types/studio';

const DB_NAME = 'finesse_kings_studio_db';
const DB_VERSION = 2;
const STORE_PROJECTS = 'projects';
const STORE_BEATS = 'beats';
const STORE_PRESETS = 'customPresets';
const STORE_META = 'studioMeta';

export const DEFAULT_STUDIO_SETTINGS: StudioSettings = {
  artistName: 'Finesse Artist',
  studioTag: 'FINESSE KINGS RECORDS',
  avatarColor: 'gold',
  defaultBpm: 132,
  defaultKey: 'C',
  defaultScale: 'Minor',
  autoSaveEnabled: true,
  countdownSeconds: 3,
  studioRawMicDefault: true,
  defaultLatencyCompensationMs: -45,
  preferredExportFormat: 'wav',
  accentTheme: 'gold-purple',
  metronomeClickOnCountdown: true,
};

interface SerializedTrack extends Omit<StudioTrack, 'channelData'> {
  channelBuffers: ArrayBuffer[];
}

interface SerializedProject extends Omit<StudioProject, 'tracks'> {
  tracks: SerializedTrack[];
}

interface SerializedBeat extends Omit<BeatLibraryItem, 'channelData'> {
  channelBuffers: ArrayBuffer[];
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser context.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        const store = db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_BEATS)) {
        const beatStore = db.createObjectStore(STORE_BEATS, { keyPath: 'id' });
        beatStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_PRESETS)) {
        db.createObjectStore(STORE_PRESETS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error('Failed to open IndexedDB studio storage.'));
  });
}

function copyChannelsToBuffers(channels: Float32Array[]): ArrayBuffer[] {
  return channels.map((ch) => {
    const copy = new Float32Array(ch.length);
    copy.set(ch);
    return copy.buffer;
  });
}

function serializeProject(project: StudioProject): SerializedProject {
  return {
    ...project,
    tracks: project.tracks.map((track) => {
      const { channelData, ...rest } = track;
      return {
        ...rest,
        channelBuffers: copyChannelsToBuffers(channelData),
      };
    }),
  };
}

function deserializeProject(raw: SerializedProject): StudioProject {
  return {
    ...raw,
    timeSignature: raw.timeSignature ?? '4/4',
    snapMode: raw.snapMode ?? 'beat',
    loopEnabled: Boolean(raw.loopEnabled),
    loopStartSec: raw.loopStartSec ?? 0,
    loopEndSec: raw.loopEndSec ?? 8,
    masterEffects: normalizeMasterEffects(raw.masterEffects),
    tracks: (raw.tracks ?? []).map((t) => {
      const { channelBuffers, ...rest } = t;
      const win = getTrackClipWindow(rest);
      return {
        ...rest,
        trimStartSec: win.trimStartSec,
        trimEndSec: win.trimEndSec,
        armed: Boolean(rest.armed),
        effects: normalizeVocalChain(rest.effects),
        channelData: (channelBuffers ?? []).map((buf) => new Float32Array(buf)),
      };
    }),
  };
}

export async function saveProjectToDb(project: StudioProject): Promise<void> {
  const db = await openDatabase();
  const payload = serializeProject({
    ...project,
    updatedAt: Date.now(),
  });

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(payload);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save project to IndexedDB.'));
  });
}

export async function loadProjectFromDb(id: string): Promise<StudioProject | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).get(id);
    req.onsuccess = () => {
      if (!req.result) resolve(null);
      else resolve(deserializeProject(req.result as SerializedProject));
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to load project.'));
  });
}

export async function listProjectsFromDb(): Promise<StudioProjectSummary[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).getAll();
    req.onsuccess = () => {
      const rows = (req.result as SerializedProject[]) ?? [];
      const summaries: StudioProjectSummary[] = rows
        .map((p) => {
          const totalDurationSec = (p.tracks ?? []).reduce((mx, t) => {
            const win = getTrackClipWindow(t);
            return Math.max(mx, Math.max(0, t.offsetMs / 1000) + win.clipDurationSec);
          }, 0);
          const previewTrack =
            p.tracks?.find((t) => t.kind === 'vocal') ?? p.tracks?.[0];
          return {
            id: p.id,
            name: p.name,
            bpm: p.bpm,
            musicalKey: p.musicalKey,
            scale: p.scale,
            trackCount: p.tracks?.length ?? 0,
            totalDurationSec,
            thumbnailAccent: p.thumbnailAccent ?? 'gold',
            waveformPreview: previewTrack?.waveformPeaks?.slice(0, 36) ?? [],
            updatedAt: p.updatedAt,
          };
        })
        .sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(summaries);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to list projects.'));
  });
}

export async function deleteProjectFromDb(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete project.'));
  });
}

// Beat Library Persistence
export async function saveBeatToDb(beat: BeatLibraryItem): Promise<void> {
  const db = await openDatabase();
  const { channelData, ...rest } = beat;
  const payload: SerializedBeat = {
    ...rest,
    channelBuffers: copyChannelsToBuffers(channelData),
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BEATS, 'readwrite');
    tx.objectStore(STORE_BEATS).put(payload);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save beat to library.'));
  });
}

export async function listBeatsFromDb(): Promise<BeatLibraryItem[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BEATS, 'readonly');
    const req = tx.objectStore(STORE_BEATS).getAll();
    req.onsuccess = () => {
      const rows = (req.result as SerializedBeat[]) ?? [];
      const beats: BeatLibraryItem[] = rows
        .map((b) => {
          const { channelBuffers, ...rest } = b;
          return {
            ...rest,
            channelData: (channelBuffers ?? []).map((buf) => new Float32Array(buf)),
          };
        })
        .sort((a, b) => b.createdAt - a.createdAt);
      resolve(beats);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to load beats.'));
  });
}

export async function deleteBeatFromDb(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BEATS, 'readwrite');
    tx.objectStore(STORE_BEATS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete beat.'));
  });
}

// Custom Presets & Favorites
export async function saveCustomPresetToDb(preset: VocalPreset): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PRESETS, 'readwrite');
    tx.objectStore(STORE_PRESETS).put({ ...preset, isCustom: true });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save custom preset.'));
  });
}

export async function listCustomPresetsFromDb(): Promise<VocalPreset[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PRESETS, 'readonly');
    const req = tx.objectStore(STORE_PRESETS).getAll();
    req.onsuccess = () => {
      const rows = (req.result as VocalPreset[]) ?? [];
      resolve(rows.map((p) => ({ ...p, effects: normalizeVocalChain(p.effects) })));
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to load presets.'));
  });
}

export async function deleteCustomPresetFromDb(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PRESETS, 'readwrite');
    tx.objectStore(STORE_PRESETS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete preset.'));
  });
}

// Generic Meta Helpers (Favorites, Settings, Notifications)
async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).get(key);
    req.onsuccess = () => {
      if (req.result && 'value' in req.result) {
        resolve((req.result as { key: string; value: T }).value);
      } else {
        resolve(fallback);
      }
    };
    req.onerror = () => resolve(fallback);
  });
}

async function setMeta<T>(key: string, value: T): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put({ key, value });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save studio metadata.'));
  });
}

export async function loadFavoritePresetIds(): Promise<string[]> {
  return getMeta<string[]>('favoritePresetIds', ['melodic-rap', 'radio-ready']);
}

export async function saveFavoritePresetIds(ids: string[]): Promise<void> {
  return setMeta('favoritePresetIds', ids);
}

export async function loadPresetAliases(): Promise<Record<string, string>> {
  return getMeta<Record<string, string>>('presetAliases', {});
}

export async function savePresetAliases(aliases: Record<string, string>): Promise<void> {
  return setMeta('presetAliases', aliases);
}

export async function loadStudioSettings(): Promise<StudioSettings> {
  const saved = await getMeta<Partial<StudioSettings>>('settings', {});
  return { ...DEFAULT_STUDIO_SETTINGS, ...saved };
}

export async function saveStudioSettings(settings: StudioSettings): Promise<void> {
  return setMeta('settings', settings);
}

export async function loadNotifications(): Promise<StudioNotification[]> {
  return getMeta<StudioNotification[]>('notifications', []);
}

export async function saveNotifications(items: StudioNotification[]): Promise<void> {
  return setMeta('notifications', items.slice(0, 30));
}
