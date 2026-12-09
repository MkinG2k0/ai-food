let authTokenGetter: () => string | null = () => null;
let friendPhotoMockResolver:
  | ((friendUserId: string, photoId: string) => Promise<Blob | null>)
  | null = null;

export function registerMealPhotoAuthTokenGetter(
  getter: () => string | null,
): void {
  authTokenGetter = getter;
}

export function registerFriendPhotoMockResolver(
  resolver:
    | ((friendUserId: string, photoId: string) => Promise<Blob | null>)
    | null,
): void {
  friendPhotoMockResolver = resolver;
}

export function getMealPhotoAuthToken(): string | null {
  return authTokenGetter();
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type UploadMealPhotoResult =
  | 'ok'
  | 'unauthenticated'
  | 'unavailable'
  | 'error';

function gatewayBase(): string | null {
  const url = import.meta.env.VITE_AI_GATEWAY_URL as string | undefined;
  if (!url?.trim()) return null;
  return url.replace(/\/$/, '');
}

export function extractMealPhotoId(
  path: string | null | undefined,
): string | null {
  if (typeof path !== 'string') return null;
  let trimmed = path.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('meal-images/')) {
    trimmed = trimmed.slice('meal-images/'.length);
  }
  trimmed = trimmed.replace(/\.(jpg|jpeg|png|webp)$/i, '');
  return UUID_REGEX.test(trimmed) ? trimmed.toLowerCase() : null;
}

export async function uploadMealPhotoApi(
  photoId: string,
  blob: Blob,
): Promise<UploadMealPhotoResult> {
  const base = gatewayBase();
  const userToken = getMealPhotoAuthToken();
  if (!base || !userToken) return 'unauthenticated';

  try {
    const res = await fetch(
      `${base}/user/photos/${encodeURIComponent(photoId)}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': blob.type || 'image/jpeg',
          'X-User-Token': userToken,
        },
        body: blob,
      },
    );
    if (res.ok) return 'ok';
    if (res.status === 401) return 'unauthenticated';
    if (res.status === 503) return 'unavailable';
    return 'error';
  } catch {
    return 'error';
  }
}

export async function fetchMealPhotoBlobApi(
  photoId: string,
): Promise<Blob | null> {
  const base = gatewayBase();
  const userToken = getMealPhotoAuthToken();
  if (!base || !userToken) return null;

  try {
    const res = await fetch(
      `${base}/user/photos/${encodeURIComponent(photoId)}`,
      {
        method: 'GET',
        headers: {
          'X-User-Token': userToken,
        },
      },
    );
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}

export async function fetchMissingMealPhotoIdsApi(
  ids: string[],
): Promise<string[]> {
  const base = gatewayBase();
  const userToken = getMealPhotoAuthToken();
  if (!base || !userToken || ids.length === 0) return [];

  try {
    const res = await fetch(`${base}/user/photos/missing`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Token': userToken,
      },
      body: JSON.stringify({ ids }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { missing?: unknown };
    return Array.isArray(data.missing)
      ? data.missing.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

export async function fetchFriendMealPhotoBlobApi(
  friendUserId: string,
  photoId: string,
): Promise<Blob | null> {
  if (friendPhotoMockResolver) {
    const mocked = await friendPhotoMockResolver(friendUserId, photoId);
    if (mocked) return mocked;
  }

  const base = gatewayBase();
  const userToken = getMealPhotoAuthToken();
  if (!base || !userToken) return null;

  try {
    const res = await fetch(
      `${base}/user/friends/${encodeURIComponent(friendUserId)}/photos/${encodeURIComponent(photoId)}`,
      {
        method: 'GET',
        headers: {
          'X-User-Token': userToken,
        },
      },
    );
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}
