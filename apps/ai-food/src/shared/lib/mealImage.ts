import { Filesystem, Directory } from '@capacitor/filesystem';
import { Capacitor } from '@capacitor/core';
import { appDebugLog } from './appDebugLog';
import { compressImageForAi } from './compressImage';
import { generateUuid } from './uuid';
import {
  extractMealPhotoId,
  fetchMealPhotoBlobApi,
  getMealPhotoAuthToken,
  uploadMealPhotoApi,
} from './mealPhotoApi';

const MEAL_IMAGES_DIR = 'meal-images';
const MAX_MEMORY_BLOBS = 60;
const PHOTO_CACHE_MAX_SIDE = 1024;
const PHOTO_CACHE_QUALITY = 0.78;

const memoryBlobCache = new Map<string, Blob>();
const inFlightRemoteFetches = new Map<string, Promise<Blob | null>>();

function rememberBlob(path: string, blob: Blob): void {
  if (memoryBlobCache.has(path)) {
    memoryBlobCache.delete(path);
  }
  memoryBlobCache.set(path, blob);
  while (memoryBlobCache.size > MAX_MEMORY_BLOBS) {
    const oldest = memoryBlobCache.keys().next().value;
    if (oldest === undefined) break;
    memoryBlobCache.delete(oldest);
  }
}

export function clearMealImageMemoryCache(): void {
  memoryBlobCache.clear();
  inFlightRemoteFetches.clear();
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () =>
      reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsArrayBuffer(blob);
  });
}

async function blobToRetryFile(blob: Blob): Promise<File> {
  const bytes = await blobToArrayBuffer(blob);
  return new File([bytes], 'retry.jpg', {
    type: blob.type || 'image/jpeg',
  });
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function fetchRemotePhotoBlobDeduped(path: string): Promise<Blob | null> {
  const photoId = extractMealPhotoId(path);
  if (!photoId || !getMealPhotoAuthToken()) return null;

  const existing = inFlightRemoteFetches.get(path);
  if (existing) return existing;

  const task = fetchMealPhotoBlobApi(photoId)
    .then((blob) => {
      if (blob) {
        rememberBlob(path, blob);
        void blobToBase64(blob)
          .then((data) =>
            Filesystem.writeFile({
              path,
              data,
              directory: Directory.Data,
              recursive: true,
            }),
          )
          .catch(() => undefined);
      }
      return blob;
    })
    .finally(() => {
      inFlightRemoteFetches.delete(path);
    });

  inFlightRemoteFetches.set(path, task);
  return task;
}

export async function saveMealImage(file: File): Promise<string> {
  const t0 = performance.now();
  const prepared = await compressImageForAi(file, {
    maxSide: PHOTO_CACHE_MAX_SIDE,
    quality: PHOTO_CACHE_QUALITY,
    forceReencode: true,
  });
  const data = await blobToBase64(prepared);
  const base64Ms = performance.now() - t0;
  const photoId = generateUuid();
  const path = `${MEAL_IMAGES_DIR}/${photoId}.jpg`;

  rememberBlob(path, prepared);

  const tWrite = performance.now();
  try {
    await Filesystem.writeFile({
      path,
      data,
      directory: Directory.Data,
      recursive: true,
    });
    const writeMs = performance.now() - tWrite;
    appDebugLog('photo', 'saveMealImage', performance.now() - t0, {
      base64Ms: Math.round(base64Ms),
      writeFileMs: Math.round(writeMs),
      bytes: prepared.size,
    });
    if (getMealPhotoAuthToken()) {
      void uploadMealPhotoApi(photoId, prepared);
    }
    return path;
  } catch (err) {
    if (getMealPhotoAuthToken()) {
      const uploaded = await uploadMealPhotoApi(photoId, prepared);
      if (uploaded === 'ok') {
        appDebugLog('photo', 'saveMealImage remote-only', performance.now() - t0, {
          bytes: prepared.size,
        });
        return path;
      }
    }
    throw err;
  }
}

/** Download a remote image (e.g. Open Food Facts) into local meal-images storage. */
export async function saveMealImageFromUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    const type = blob.type || 'image/jpeg';
    const ext = type.includes('png') ? 'png' : 'jpg';
    const file = new File([blob], `off.${ext}`, { type });
    return await saveMealImage(file);
  } catch {
    return null;
  }
}

export async function fetchRemoteMealImageSrc(
  path: string,
): Promise<string | null> {
  const cached = memoryBlobCache.get(path);
  if (cached) return URL.createObjectURL(cached);
  const remoteBlob = await fetchRemotePhotoBlobDeduped(path);
  return remoteBlob ? URL.createObjectURL(remoteBlob) : null;
}

export async function getMealImageSrc(path: string): Promise<string> {
  const cached = memoryBlobCache.get(path);
  if (cached) {
    return URL.createObjectURL(cached);
  }

  if (Capacitor.isNativePlatform()) {
    // Prefer getUri over stat — Cap 8 stat/metadata can false-negative and hide real photos.
    // Missing blobs: MealCard/FavoritesList fall back via <img onError>.
    const { uri } = await Filesystem.getUri({ path, directory: Directory.Data });
    return Capacitor.convertFileSrc(uri);
  }

  try {
    const { data } = await Filesystem.readFile({ path, directory: Directory.Data });
    if (typeof data === 'string') {
      return `data:image/jpeg;base64,${data}`;
    }
    rememberBlob(path, data);
    return URL.createObjectURL(data);
  } catch (localErr) {
    const remoteBlob = await fetchRemotePhotoBlobDeduped(path);
    if (remoteBlob) {
      return URL.createObjectURL(remoteBlob);
    }
    throw localErr;
  }
}

/** Load a persisted meal image as a File for re-analyze. Returns null on read failure. */
export async function loadMealImageAsFile(path: string): Promise<File | null> {
  try {
    const { data } = await Filesystem.readFile({ path, directory: Directory.Data });
    if (typeof data === 'string' && data.length > 0) {
      const bytes = base64ToUint8Array(data);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      return new File([copy.buffer], 'retry.jpg', { type: 'image/jpeg' });
    }
    if (data instanceof Blob) {
      return new File([data], 'retry.jpg', { type: 'image/jpeg' });
    }
  } catch {
    // Fall through to memory cache / remote S3 fallback
  }

  const cached = memoryBlobCache.get(path);
  if (cached) {
    return blobToRetryFile(cached);
  }

  const remoteBlob = await fetchRemotePhotoBlobDeduped(path);
  if (remoteBlob) {
    return blobToRetryFile(remoteBlob);
  }

  return null;
}
