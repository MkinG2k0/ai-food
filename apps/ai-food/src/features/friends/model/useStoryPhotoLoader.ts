import { useEffect, useRef, useState } from 'react';
import { fetchFriendMealPhotoBlobApi } from '@/shared/lib';
import type { FriendStoryGroup } from '../api/friendsApi';

export type StoryPhotoState = {
  status: 'none' | 'loading' | 'loaded' | 'error';
  src: string | null;
};

type CacheEntry = {
  status: 'loading' | 'loaded' | 'error';
  url: string | null;
};

function cacheKey(userId: string, photoId: string): string {
  return `${userId}:${photoId}`;
}

function getNextSlideTarget(
  groups: FriendStoryGroup[],
  groupIndex: number,
  slideIndex: number,
): { userId: string; photoId: string } | null {
  const currentGroup = groups[groupIndex];
  if (!currentGroup) return null;

  const sameGroupNext = currentGroup.meals[slideIndex + 1];
  if (sameGroupNext) {
    if (!currentGroup.sharePhotosToFriends) return null;
    const photoId = sameGroupNext.photoIds?.[0];
    return photoId ? { userId: currentGroup.userId, photoId } : null;
  }

  const nextGroup = groups[groupIndex + 1];
  if (!nextGroup || !nextGroup.sharePhotosToFriends) return null;
  const firstNextMeal = nextGroup.meals[0];
  const photoId = firstNextMeal?.photoIds?.[0];
  return photoId ? { userId: nextGroup.userId, photoId } : null;
}

export function useStoryPhotoLoader(
  groups: FriendStoryGroup[],
  groupIndex: number,
  slideIndex: number,
  open: boolean,
): StoryPhotoState {
  const cacheRef = useRef<Map<string, CacheEntry>>(new Map());
  const activeRef = useRef(false);
  const [, setRevision] = useState(0);

  const revokeAll = () => {
    for (const entry of cacheRef.current.values()) {
      if (entry.url?.startsWith('blob:')) {
        URL.revokeObjectURL(entry.url);
      }
    }
    cacheRef.current.clear();
  };

  useEffect(() => {
    activeRef.current = open;
    if (!open) {
      revokeAll();
    }
    return () => {
      activeRef.current = false;
      revokeAll();
    };
  }, [open]);

  const currentGroup = groups[groupIndex];
  const currentMeal = currentGroup?.meals[slideIndex];
  const currentPhotoId =
    open && currentGroup?.sharePhotosToFriends
      ? currentMeal?.photoIds?.[0]
      : undefined;

  useEffect(() => {
    if (!open) return;

    const ensureLoaded = (userId: string, photoId: string) => {
      const key = cacheKey(userId, photoId);
      if (cacheRef.current.has(key)) return;

      cacheRef.current.set(key, { status: 'loading', url: null });
      setRevision((r) => r + 1);

      void fetchFriendMealPhotoBlobApi(userId, photoId)
        .then((blob) => {
          if (!blob || blob.size === 0) {
            if (activeRef.current) {
              cacheRef.current.set(key, { status: 'error', url: null });
              setRevision((r) => r + 1);
            }
            return;
          }

          const url = URL.createObjectURL(blob);
          if (!activeRef.current) {
            if (url.startsWith('blob:')) URL.revokeObjectURL(url);
            return;
          }

          const prev = cacheRef.current.get(key);
          if (prev?.url?.startsWith('blob:') && prev.url !== url) {
            URL.revokeObjectURL(prev.url);
          }
          cacheRef.current.set(key, { status: 'loaded', url });
          setRevision((r) => r + 1);
        })
        .catch(() => {
          if (!activeRef.current) return;
          cacheRef.current.set(key, { status: 'error', url: null });
          setRevision((r) => r + 1);
        });
    };

    if (currentGroup && currentPhotoId) {
      ensureLoaded(currentGroup.userId, currentPhotoId);
    }

    const nextTarget = getNextSlideTarget(groups, groupIndex, slideIndex);
    if (nextTarget) {
      ensureLoaded(nextTarget.userId, nextTarget.photoId);
    }
  }, [open, groups, groupIndex, slideIndex, currentGroup, currentPhotoId]);

  if (!open || !currentGroup || !currentPhotoId) {
    return { status: 'none', src: null };
  }

  const entry = cacheRef.current.get(
    cacheKey(currentGroup.userId, currentPhotoId),
  );
  if (!entry) {
    return { status: 'loading', src: null };
  }
  return { status: entry.status, src: entry.url };
}
