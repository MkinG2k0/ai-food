import { Directory, Filesystem } from '@capacitor/filesystem';
import { resolveMealImageUris, useDiaryStore } from '@/entities/meal';
import { useAuthStore } from '@/features/auth';
import { useFavoritesStore } from '@/features/favorites';
import {
  compressImageForAi,
  extractMealPhotoId,
  fetchMissingMealPhotoIdsApi,
  uploadMealPhotoApi,
} from '@/shared/lib';

const MISSING_CHUNK_SIZE = 500;
const UPLOAD_CONCURRENCY = 2;
const PHOTO_MAX_SIDE = 1024;
const PHOTO_QUALITY = 0.78;

let inFlightSync: Promise<void> | null = null;

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function readLocalPhotoFile(path: string): Promise<File | null> {
  try {
    const { data } = await Filesystem.readFile({
      path,
      directory: Directory.Data,
    });
    if (typeof data === 'string' && data.length > 0) {
      const bytes = base64ToUint8Array(data);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      return new File([copy.buffer], 'photo.jpg', { type: 'image/jpeg' });
    }
    if (data instanceof Blob && data.size > 0) {
      return new File([data], 'photo.jpg', {
        type: data.type || 'image/jpeg',
      });
    }
  } catch {
    // Photo does not exist locally — nothing to backfill.
  }
  return null;
}

function collectReferencedPhotos(): Map<string, string> {
  const map = new Map<string, string>();
  const addUris = (uris: string[]) => {
    for (const path of uris) {
      const id = extractMealPhotoId(path);
      if (id && !map.has(id)) {
        map.set(id, path);
      }
    }
  };
  for (const meal of useDiaryStore.getState().meals) {
    addUris(resolveMealImageUris(meal));
  }
  for (const fav of useFavoritesStore.getState().favorites) {
    addUris(resolveMealImageUris(fav));
  }
  return map;
}

async function runSyncMealPhotos(): Promise<void> {
  if (!useAuthStore.getState().userToken) return;

  const photoMap = collectReferencedPhotos();
  if (photoMap.size === 0) return;

  const allIds = [...photoMap.keys()];
  const missingIds: string[] = [];
  for (let i = 0; i < allIds.length; i += MISSING_CHUNK_SIZE) {
    const chunk = allIds.slice(i, i + MISSING_CHUNK_SIZE);
    const missing = await fetchMissingMealPhotoIdsApi(chunk);
    for (const id of missing) missingIds.push(id);
  }

  if (missingIds.length === 0) return;

  let cursor = 0;
  let stopped = false;

  const worker = async () => {
    while (!stopped) {
      const idx = cursor;
      cursor += 1;
      if (idx >= missingIds.length) return;

      const id = missingIds[idx];
      const path = photoMap.get(id);
      if (!path) continue;

      const localFile = await readLocalPhotoFile(path);
      if (!localFile) continue;

      const compressed = await compressImageForAi(localFile, {
        maxSide: PHOTO_MAX_SIDE,
        quality: PHOTO_QUALITY,
        forceReencode: true,
      });
      const result = await uploadMealPhotoApi(id, compressed);
      if (result === 'unavailable' || result === 'unauthenticated') {
        stopped = true;
        return;
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(UPLOAD_CONCURRENCY, missingIds.length) }, () =>
      worker(),
    ),
  );
}

/** Backfill locally cached meal/favorite photos to S3 for the signed-in user. */
export function syncMealPhotos(): Promise<void> {
  if (inFlightSync) return inFlightSync;
  inFlightSync = runSyncMealPhotos().finally(() => {
    inFlightSync = null;
  });
  return inFlightSync;
}
