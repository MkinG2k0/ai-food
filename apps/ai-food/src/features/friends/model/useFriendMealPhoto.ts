import { useEffect, useState } from 'react';
import { fetchFriendMealPhotoBlobApi } from '@/shared/lib';

export function useFriendMealPhoto(
  friendUserId: string | undefined,
  photoId: string | undefined,
): string | null {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    setSrc(null);
    if (!friendUserId || !photoId) return;

    let cancelled = false;
    let objectUrl: string | null = null;

    void fetchFriendMealPhotoBlobApi(friendUserId, photoId)
      .then((blob) => {
        if (cancelled || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setSrc(null);
      });

    return () => {
      cancelled = true;
      if (objectUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [friendUserId, photoId]);

  return src;
}
