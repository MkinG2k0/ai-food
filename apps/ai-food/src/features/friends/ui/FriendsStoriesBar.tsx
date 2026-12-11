import { useEffect, useMemo, useState } from 'react';
import { useAuthStore } from '@/features/auth';
import { useSettingsStore } from '@/features/settings';
import { fetchFriendMealPhotoBlobApi } from '@/shared/lib';
import { Skeleton } from '@/shared/ui';
import type { FriendStoryGroup } from '../api/friendsApi';
import {
  firstUnseenSlideIndex,
  isStoryGroupAllSeen,
  sortStoryGroups,
  useSeenStoriesStore,
} from '../model/storiesSeenStore';
import { useFriendStories } from '../model/useFriendsQueries';
import { FriendStoriesViewer } from './FriendStoriesViewer';
import { StoryAvatar } from './StoryAvatar';

const previewPhotoUrlCache = new Map<string, string>();
const previewPhotoInflight = new Map<string, Promise<string | null>>();

function getGroupPreviewPhotoId(group: FriendStoryGroup): string | undefined {
  for (let i = group.meals.length - 1; i >= 0; i -= 1) {
    const photoId = group.meals[i]?.photoIds?.[0];
    if (photoId) return photoId;
  }
  return undefined;
}

function loadPreviewPhotoUrl(
  userId: string,
  photoId: string,
): Promise<string | null> {
  const key = `${userId}:${photoId}`;
  const cached = previewPhotoUrlCache.get(key);
  if (cached) return Promise.resolve(cached);

  const existing = previewPhotoInflight.get(key);
  if (existing) return existing;

  const promise = fetchFriendMealPhotoBlobApi(userId, photoId)
    .then((blob) => {
      if (!blob || blob.size === 0) return null;
      const url = URL.createObjectURL(blob);
      previewPhotoUrlCache.set(key, url);
      return url;
    })
    .catch(() => null)
    .finally(() => {
      previewPhotoInflight.delete(key);
    });

  previewPhotoInflight.set(key, promise);
  return promise;
}

function StoryGroupCircleAvatar({ group }: { group: FriendStoryGroup }) {
  const previewPhotoId = getGroupPreviewPhotoId(group);
  const cacheKey = previewPhotoId ? `${group.userId}:${previewPhotoId}` : null;
  const [foodPhotoUrl, setFoodPhotoUrl] = useState<string | undefined>(() =>
    cacheKey ? previewPhotoUrlCache.get(cacheKey) : undefined,
  );

  useEffect(() => {
    if (!previewPhotoId || !cacheKey) {
      setFoodPhotoUrl(undefined);
      return;
    }
    const cached = previewPhotoUrlCache.get(cacheKey);
    if (cached) {
      setFoodPhotoUrl(cached);
      return;
    }

    let cancelled = false;
    void loadPreviewPhotoUrl(group.userId, previewPhotoId).then((url) => {
      if (!cancelled && url) {
        setFoodPhotoUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [group.userId, previewPhotoId, cacheKey]);

  return (
    <StoryAvatar
      photoUrl={foodPhotoUrl ?? group.photoUrl}
      displayName={group.displayName}
      className="h-14 w-14"
      textClassName="text-base"
    />
  );
}

type FriendsStoriesBarProps = {
  className?: string;
  /** Ignore the home-screen `showFriendStories` setting (used on FriendsPage). */
  alwaysShow?: boolean;
};

type ViewerSession = {
  groups: FriendStoryGroup[];
  initialGroupIndex: number;
  initialSlideIndex: number;
};

export function FriendsStoriesBar({
  className,
  alwaysShow = false,
}: FriendsStoriesBarProps) {
  const userToken = useAuthStore((s) => s.userToken);
  const showFriendStories = useSettingsStore((s) => s.showFriendStories);
  const loggedIn = Boolean(userToken);
  const enabled = loggedIn && (alwaysShow || showFriendStories);
  const { data: stories = [], isPending } = useFriendStories(enabled);
  const seenByMealId = useSeenStoriesStore((s) => s.seenByMealId);
  const [viewerSession, setViewerSession] = useState<ViewerSession | null>(
    null,
  );

  const orderedGroups = useMemo(
    () => sortStoryGroups(stories, seenByMealId),
    [stories, seenByMealId],
  );

  if (!enabled) return null;

  if (isPending && orderedGroups.length === 0) {
    return <StoriesBarSkeleton className={className} />;
  }

  if (orderedGroups.length === 0) return null;

  return (
    <>
      <div
        role="region"
        aria-label="Истории друзей"
        className={className}
      >
        <div className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {orderedGroups.map((group, index) => {
            const allSeen = isStoryGroupAllSeen(group, seenByMealId);
            const label = group.isOwn ? 'Вы' : group.displayName;
            return (
              <button
                key={group.userId}
                type="button"
                data-seen={allSeen ? 'true' : 'false'}
                aria-label={
                  group.isOwn ? 'Ваши истории' : `История: ${group.displayName}`
                }
                onClick={() =>
                  setViewerSession({
                    groups: orderedGroups,
                    initialGroupIndex: index,
                    initialSlideIndex: firstUnseenSlideIndex(
                      group,
                      seenByMealId,
                    ),
                  })
                }
                className="flex w-16 shrink-0 flex-col items-center gap-1.5 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
              >
                <span
                  className={
                    allSeen
                      ? 'rounded-full bg-muted-foreground/30 p-[2.5px] transition-opacity'
                      : 'rounded-full bg-gradient-to-tr from-emerald-500 via-teal-400 to-amber-400 p-[2.5px]'
                  }
                >
                  <span className="block overflow-hidden rounded-full bg-background p-[2px]">
                    <StoryGroupCircleAvatar group={group} />
                  </span>
                </span>
                <span className="w-full truncate text-[11px] font-medium leading-tight text-foreground">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {viewerSession ? (
        <FriendStoriesViewer
          open
          groups={viewerSession.groups}
          initialGroupIndex={viewerSession.initialGroupIndex}
          initialSlideIndex={viewerSession.initialSlideIndex}
          onClose={() => setViewerSession(null)}
        />
      ) : null}
    </>
  );
}

function StoriesBarSkeleton({ className }: { className?: string }) {
  return (
    <div className={className} aria-busy="true" aria-label="Загрузка историй">
      <div className="flex gap-3 overflow-hidden pb-1">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="flex w-16 shrink-0 flex-col items-center gap-1.5"
          >
            <Skeleton className="h-[3.75rem] w-[3.75rem] rounded-full" />
            <Skeleton className="h-2.5 w-12" />
          </div>
        ))}
      </div>
    </div>
  );
}
