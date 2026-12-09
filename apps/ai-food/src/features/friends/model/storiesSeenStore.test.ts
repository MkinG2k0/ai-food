import { beforeEach, describe, expect, it } from 'vitest';
import type { FriendStoryGroup } from '../api/friendsApi';
import {
  firstUnseenSlideIndex,
  isStoryGroupAllSeen,
  pruneSeenMap,
  SEEN_TTL_MS,
  sortStoryGroups,
  useSeenStoriesStore,
} from './storiesSeenStore';

function makeGroup(
  userId: string,
  latestMealAt: string,
  mealIds: string[],
): FriendStoryGroup {
  return {
    userId,
    displayName: userId,
    username: userId,
    sharePhotosToFriends: false,
    latestMealAt,
    meals: mealIds.map((id) => ({
      id,
      timestamp: latestMealAt,
      name: `Meal ${id}`,
      totalCalories: 400,
      protein: 20,
      fat: 10,
      carbs: 50,
      fiber: 4,
    })),
  };
}

describe('storiesSeenStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useSeenStoriesStore.getState().clearSeenStories();
  });

  it('persists seen meal ids and prunes entries older than 48h', () => {
    const t0 = 1_700_000_000_000;
    useSeenStoriesStore.getState().markSeen('old-meal', t0);
    useSeenStoriesStore
      .getState()
      .markSeen('fresh-meal', t0 + SEEN_TTL_MS + 1000);

    const seen = useSeenStoriesStore.getState().seenByMealId;
    expect(seen['old-meal']).toBeUndefined();
    expect(seen['fresh-meal']).toBe(t0 + SEEN_TTL_MS + 1000);

    const stored = JSON.parse(
      localStorage.getItem('ai-food-friend-stories-seen') ?? '{}',
    ) as Record<string, number>;
    expect(stored['old-meal']).toBeUndefined();
    expect(stored['fresh-meal']).toBe(t0 + SEEN_TTL_MS + 1000);
  });

  it('pruneSeenMap filters out invalid or expired values', () => {
    const now = 1_700_000_000_000;
    expect(
      pruneSeenMap(
        {
          keep: now - SEEN_TTL_MS + 100,
          expired: now - SEEN_TTL_MS - 1,
        },
        now,
      ),
    ).toEqual({ keep: now - SEEN_TTL_MS + 100 });
  });

  it('clears seen stories on clearSeenStories', () => {
    useSeenStoriesStore.getState().markSeen('meal-1', 1_700_000_000_000);
    useSeenStoriesStore.getState().clearSeenStories();
    expect(useSeenStoriesStore.getState().seenByMealId).toEqual({});
    expect(localStorage.getItem('ai-food-friend-stories-seen')).toBeNull();
  });

  it('computes isStoryGroupAllSeen and firstUnseenSlideIndex', () => {
    const group = makeGroup('u1', '2026-12-09T12:00:00.000Z', ['m1', 'm2', 'm3']);
    expect(isStoryGroupAllSeen(group, {})).toBe(false);
    expect(firstUnseenSlideIndex(group, {})).toBe(0);

    expect(isStoryGroupAllSeen(group, { m1: 1 })).toBe(false);
    expect(firstUnseenSlideIndex(group, { m1: 1 })).toBe(1);

    expect(isStoryGroupAllSeen(group, { m1: 1, m2: 1, m3: 1 })).toBe(true);
    expect(firstUnseenSlideIndex(group, { m1: 1, m2: 1, m3: 1 })).toBe(0);
  });

  it('sortStoryGroups puts unseen groups first and sorts each bucket by latestMealAt desc', () => {
    const seenRecent = makeGroup('seen-recent', '2026-12-09T15:00:00.000Z', ['m1']);
    const unseenOlder = makeGroup('unseen-older', '2026-12-09T10:00:00.000Z', ['m2']);
    const unseenNewer = makeGroup('unseen-newer', '2026-12-09T14:00:00.000Z', ['m3']);
    const seenOlder = makeGroup('seen-older', '2026-12-09T09:00:00.000Z', ['m4']);

    const sorted = sortStoryGroups(
      [seenOlder, seenRecent, unseenOlder, unseenNewer],
      { m1: 1, m4: 1 },
    );

    expect(sorted.map((g) => g.userId)).toEqual([
      'unseen-newer',
      'unseen-older',
      'seen-recent',
      'seen-older',
    ]);
  });
});
