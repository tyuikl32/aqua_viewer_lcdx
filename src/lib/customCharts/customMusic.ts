import type { SyntheticEvent } from 'react';
import { dbGetAll, dbGetByKey } from '@/lib/db/db';
import { isOk } from '@/lib/models';
import { createStore } from '@/lib/store';
import { assetsHost } from '@/lib/utils';
import type { Maimai2Music } from '@/features/mai2/models';
import { customChartsApi, resolveLcdxAssetUrl } from './api';
import { DEFAULT_CUSTOM_VERSIONS, type CustomMusicMeta, type CustomVersionOption } from './models';

export type SongListScope = 'all' | 'official' | 'custom';

export interface CustomMusicState {
  loaded: boolean;
  loading: boolean;
  version: string;
  versions: CustomVersionOption[];
  items: Maimai2Music[];
  byId: Map<number, Maimai2Music>;
  meta: Map<number, CustomMusicMeta>;
}

const INITIAL_STATE: CustomMusicState = {
  loaded: false,
  loading: false,
  version: '',
  versions: [...DEFAULT_CUSTOM_VERSIONS],
  items: [],
  byId: new Map(),
  meta: new Map(),
};

export const customMusicStore = createStore<CustomMusicState>(INITIAL_STATE);

let inflightPromise: Promise<CustomMusicState> | null = null;

function sanitizeMusic(song: Maimai2Music): Maimai2Music {
  return {
    ...song,
    name: typeof song.name === 'string' ? song.name : '',
    artistName: typeof song.artistName === 'string' ? song.artistName : '',
    details: Array.isArray(song.details) ? song.details : [],
  };
}

export async function ensureCustomMusicLoaded(force = false): Promise<CustomMusicState> {
  const current = customMusicStore.get();
  if (current.loaded && !force) {
    return current;
  }
  if (inflightPromise && !force) {
    return inflightPromise;
  }

  customMusicStore.set({ ...current, loading: true });
  inflightPromise = customChartsApi
    .getMusicList()
    .then((resp) => {
      if (!isOk(resp) || !resp.data) {
        const next: CustomMusicState = { ...customMusicStore.get(), loading: false };
        customMusicStore.set(next);
        return next;
      }

      const items = (resp.data.items ?? [])
        .filter((s) => s && Number.isFinite(s.musicId))
        .map(sanitizeMusic);
      const byId = new Map<number, Maimai2Music>();
      for (const item of items) {
        byId.set(item.musicId, item);
      }

      const meta = new Map<number, CustomMusicMeta>();
      for (const [key, value] of Object.entries(resp.data.meta ?? {})) {
        const id = Number(key);
        if (Number.isFinite(id) && value) {
          meta.set(id, value);
        }
      }

      const next: CustomMusicState = {
        loaded: true,
        loading: false,
        version: resp.data.version ?? '',
        versions: resp.data.versions?.length ? resp.data.versions : [...DEFAULT_CUSTOM_VERSIONS],
        items,
        byId,
        meta,
      };
      customMusicStore.set(next);
      return next;
    })
    .catch(() => {
      const next: CustomMusicState = { ...customMusicStore.get(), loading: false };
      customMusicStore.set(next);
      return next;
    })
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}

export function clearCustomMusic(): void {
  inflightPromise = null;
  customMusicStore.set(INITIAL_STATE);
}

export async function getMaimai2MusicById(musicId: number): Promise<Maimai2Music | undefined> {
  if (!Number.isFinite(musicId) || musicId <= 0) return undefined;
  const official = await dbGetByKey<Maimai2Music>('maimai2Music', musicId);
  if (official) return sanitizeMusic(official);

  const customState = await ensureCustomMusicLoaded();
  return customState.byId.get(musicId);
}

export async function getAllMaimai2Music(scope: SongListScope = 'all'): Promise<Maimai2Music[]> {
  const officialPromise =
    scope === 'custom'
      ? Promise.resolve<Maimai2Music[]>([])
      : dbGetAll<Maimai2Music>('maimai2Music').then((items) =>
          items.filter((song) => song && Number.isFinite(song.musicId)).map(sanitizeMusic),
        );

  const customPromise =
    scope === 'official'
      ? Promise.resolve<Maimai2Music[]>([])
      : ensureCustomMusicLoaded().then((state) => state.items);

  const [official, custom] = await Promise.all([officialPromise, customPromise]);
  if (scope === 'official') return official;
  if (scope === 'custom') return custom;

  const merged = new Map<number, Maimai2Music>();
  for (const song of official) merged.set(song.musicId, song);
  for (const song of custom) {
    if (!merged.has(song.musicId)) merged.set(song.musicId, song);
  }
  return Array.from(merged.values());
}

export function getCustomChartMetaByMusicId(musicId: number): CustomMusicMeta | undefined {
  return customMusicStore.get().meta.get(musicId);
}

function jacketId(input: number): string {
  return input.toString().slice(-4).padStart(6, '0');
}

const DEFAULT_JACKET = `${assetsHost}assets/mai2/jacket/UI_Jacket_000000.webp`;

export function resolveMai2Jacket(musicId: number): string {
  return `${assetsHost}assets/mai2/jacket/UI_Jacket_${jacketId(musicId)}.webp`;
}

export function resolveCustomJacketFallback(musicId: number): string | null {
  const meta = customMusicStore.get().meta.get(musicId);
  return meta?.coverUrl ? resolveLcdxAssetUrl(meta.coverUrl) : null;
}

export function handleMai2JacketError(
  event: SyntheticEvent<HTMLImageElement>,
  musicId: number,
  explicitFallbackUrl?: string | null,
): void {
  const img = event.currentTarget;
  const apiKey = `${musicId}:api`;
  const defaultKey = `${musicId}:default`;
  const loadingKey = `${musicId}:loading`;
  const state = customMusicStore.get();

  if (img.dataset.jacketFallbackKey === defaultKey) {
    return;
  }

  const directFallback = explicitFallbackUrl ?? (state.meta.get(musicId)?.coverUrl ? resolveLcdxAssetUrl(state.meta.get(musicId)!.coverUrl) : null);
  if (directFallback && img.dataset.jacketFallbackKey !== apiKey) {
    img.dataset.jacketFallbackKey = apiKey;
    if (img.src !== directFallback) {
      img.src = directFallback;
      return;
    }
  }

  if (!explicitFallbackUrl && !state.loaded && img.dataset.jacketFallbackKey !== apiKey && img.dataset.jacketFallbackKey !== loadingKey) {
    img.dataset.jacketFallbackKey = loadingKey;
    void ensureCustomMusicLoaded().then((next) => {
      if (!img.isConnected) return;
      const asyncFallback = next.meta.get(musicId)?.coverUrl
        ? resolveLcdxAssetUrl(next.meta.get(musicId)!.coverUrl)
        : null;
      if (asyncFallback) {
        img.dataset.jacketFallbackKey = apiKey;
        if (img.src !== asyncFallback) img.src = asyncFallback;
      } else {
        img.dataset.jacketFallbackKey = defaultKey;
        if (img.src !== DEFAULT_JACKET) img.src = DEFAULT_JACKET;
      }
    });
    return;
  }

  img.dataset.jacketFallbackKey = defaultKey;
  if (img.src !== DEFAULT_JACKET) {
    img.src = DEFAULT_JACKET;
  }
}
