export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export function isValidPhotoId(id: string): boolean {
  return UUID_REGEX.test(id);
}

export function extractPhotoIdFromUri(
  uri: string | null | undefined,
): string | null {
  if (typeof uri !== 'string') return null;
  let trimmed = uri.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('meal-images/')) {
    trimmed = trimmed.slice('meal-images/'.length);
  }
  trimmed = trimmed.replace(/\.(jpg|jpeg|png|webp)$/i, '');
  return isValidPhotoId(trimmed) ? trimmed.toLowerCase() : null;
}

export function extractMealPhotoIds(meal: {
  imageUri?: string | null;
  imageUris?: unknown;
}): string[] {
  const candidates: unknown[] =
    Array.isArray(meal.imageUris) && meal.imageUris.length > 0
      ? meal.imageUris
      : [meal.imageUri];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const id = extractPhotoIdFromUri(raw);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function detectImageMime(buf: Buffer): AllowedImageMime | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}
