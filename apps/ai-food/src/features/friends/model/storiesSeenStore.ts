import { create } from 'zustand';
import type { FriendStoryGroup } from '../api/friendsApi';

const SEEN_STORAGE_KEY = 'ai-food-friend-stories-seen';
export const SEEN_TTL_MS = 48 * 60 * 60 * 1000;

export function pruneSeenMap(
  raw: Record<string, number>,
  now = Date.now(),
): Record<string, number> {
  const cutoff = now - SEEN_TTL_MS;
  const next: Record<string, number> = {};
  for (const [mealId, seenAt] of Object.entries(raw)) {
    if (
      typeof seenAt === 'number' &&
      Number.isFinite(seenAt) &&
      seenAt >= cutoff
    ) {
      next[mealId] = seenAt;
    }
  }
  return next;
}

function readSeenFromStorage(now = Date.now()): Record<string, number> {
  try {
    const raw = localStorage.getItem(SEEN_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    return pruneSeenMap(parsed as Record<string, number>, now);
  } catch {
    return {};
  }
}

function writeSeenToStorage(seen: Record<string, number>): void {
  try {
    localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(seen));
  } catch {
    // ignore storage quota / private mode
  }
}

type SeenStoriesState = {
  seenByMealId: Record<string, number>;
  markSeen: (mealId: string, now?: number) => void;
  clearSeenStories: () => void;
};

export const useSeenStoriesStore = create<SeenStoriesState>((set) => ({
  seenByMealId: readSeenFromStorage(),
  markSeen: (mealId, now = Date.now()) => {
    set((state) => {
      const pruned = pruneSeenMap(state.seenByMealId, now);
      pruned[mealId] = now;
      writeSeenToStorage(pruned);
      return { seenByMealId: pruned };
    });
  },
  clearSeenStories: () => {
    try {
      localStorage.removeItem(SEEN_STORAGE_KEY);
    } catch {
      // ignore
    }
    set({ seenByMealId: {} });
  },
}));

export function isStoryGroupAllSeen(
  group: FriendStoryGroup,
  seenByMealId: Record<string, number>,
): boolean {
  return (
    group.meals.length > 0 &&
    group.meals.every((meal) => typeof seenByMealId[meal.id] === 'number')
  );
}

export function firstUnseenSlideIndex(
  group: FriendStoryGroup,
  seenByMealId: Record<string, number>,
): number {
  const idx = group.meals.findIndex(
    (meal) => typeof seenByMealId[meal.id] !== 'number',
  );
  return idx >= 0 ? idx : 0;
}

export function sortStoryGroups(
  groups: FriendStoryGroup[],
  seenByMealId: Record<string, number>,
): FriendStoryGroup[] {
  return [...groups].sort((a, b) => {
    if (a.isOwn && !b.isOwn) return -1;
    if (!a.isOwn && b.isOwn) return 1;
    const aSeen = isStoryGroupAllSeen(a, seenByMealId);
    const bSeen = isStoryGroupAllSeen(b, seenByMealId);
    if (aSeen !== bSeen) return aSeen ? 1 : -1;
    return b.latestMealAt.localeCompare(a.latestMealAt);
  });
}
