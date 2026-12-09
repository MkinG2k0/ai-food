import { useMemo, useState } from 'react';
import { useAuthStore } from '@/features/auth';
import { useSettingsStore } from '@/features/settings';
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

type FriendsStoriesBarProps = {
  className?: string;
};

type ViewerSession = {
  groups: FriendStoryGroup[];
  initialGroupIndex: number;
  initialSlideIndex: number;
};

export function FriendsStoriesBar({ className }: FriendsStoriesBarProps) {
  const userToken = useAuthStore((s) => s.userToken);
  const showFriendStories = useSettingsStore((s) => s.showFriendStories);
  const loggedIn = Boolean(userToken);
  const enabled = loggedIn && showFriendStories;
  const { data: stories = [] } = useFriendStories(enabled);
  const seenByMealId = useSeenStoriesStore((s) => s.seenByMealId);
  const [viewerSession, setViewerSession] = useState<ViewerSession | null>(
    null,
  );

  const orderedGroups = useMemo(
    () => sortStoryGroups(stories, seenByMealId),
    [stories, seenByMealId],
  );

  if (!enabled || orderedGroups.length === 0) {
    return null;
  }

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
            return (
              <button
                key={group.userId}
                type="button"
                data-seen={allSeen ? 'true' : 'false'}
                aria-label={`История: ${group.displayName}`}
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
                  <span className="block rounded-full bg-background p-[2px]">
                    <StoryAvatar
                      photoUrl={group.photoUrl}
                      displayName={group.displayName}
                      className="h-14 w-14"
                      textClassName="text-base"
                    />
                  </span>
                </span>
                <span className="w-full truncate text-[11px] font-medium leading-tight text-foreground">
                  {group.displayName}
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
