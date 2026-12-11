import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { ChevronUp, Eye, Loader2, X } from 'lucide-react';
import { MACRO_COLORS, RING_COLORS } from '@/shared/ui';
import {
  recordStoryView,
  type FriendStoryGroup,
  type FriendStoryMeal,
} from '../api/friendsApi';
import { useSeenStoriesStore } from '../model/storiesSeenStore';
import { useStoryPhotoLoader } from '../model/useStoryPhotoLoader';
import { StoryAvatar } from './StoryAvatar';
import {
  formatStoryRelativeTime,
  resolveStoryFoodType,
} from './storyFoodTypeStyle';
import { StoryMealDetailSheet } from './StoryMealDetailSheet';

export const STORY_DURATION_MS = 5000;
const HOLD_THRESHOLD_MS = 220;
const TAP_MOVE_MAX_PX = 12;
const SWIPE_X_THRESHOLD_PX = 55;
const SWIPE_Y_DISMISS_PX = 100;

type FriendStoriesViewerProps = {
  open: boolean;
  groups: FriendStoryGroup[];
  initialGroupIndex: number;
  initialSlideIndex?: number;
  onClose: () => void;
};

type PointerGesture = {
  pointerId: number;
  startX: number;
  startY: number;
  startTime: number;
  axis: 'x' | 'y' | null;
};

function clampIndex(value: number, max: number): number {
  if (max <= 0) return 0;
  return Math.min(Math.max(value, 0), max - 1);
}

function formatSubtitle(meal: FriendStoryMeal): string | null {
  const parts: string[] = [];
  if (typeof meal.totalGrams === 'number' && meal.totalGrams > 0) {
    parts.push(`${Math.round(meal.totalGrams)} г`);
  }
  if (typeof meal.portions === 'number' && meal.portions > 0) {
    const rounded = Number.isInteger(meal.portions)
      ? String(meal.portions)
      : meal.portions.toFixed(1).replace(/\.0$/, '');
    parts.push(`${rounded} порц.`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

function stopChromePropagation(
  e: React.PointerEvent | React.MouseEvent,
): void {
  e.stopPropagation();
}

export function FriendStoriesViewer({
  open,
  groups,
  initialGroupIndex,
  initialSlideIndex = 0,
  onClose,
}: FriendStoriesViewerProps) {
  const navigate = useNavigate();
  const markSeen = useSeenStoriesStore((s) => s.markSeen);

  const [groupIndex, setGroupIndex] = useState(() =>
    clampIndex(initialGroupIndex, groups.length),
  );
  const [slideIndex, setSlideIndex] = useState(() => {
    const group = groups[clampIndex(initialGroupIndex, groups.length)];
    return clampIndex(initialSlideIndex, group?.meals.length ?? 0);
  });

  const [progress, setProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [isPausedByKeyboard, setIsPausedByKeyboard] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });

  const elapsedMsRef = useRef(0);
  const gestureRef = useRef<PointerGesture | null>(null);
  const recordedViewsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    const safeGroup = clampIndex(initialGroupIndex, groups.length);
    const safeSlide = clampIndex(
      initialSlideIndex,
      groups[safeGroup]?.meals.length ?? 0,
    );
    setGroupIndex(safeGroup);
    setSlideIndex(safeSlide);
    setDetailOpen(false);
    setIsHolding(false);
    setIsPausedByKeyboard(false);
    setDragOffset({ x: 0, y: 0 });
    elapsedMsRef.current = 0;
    setProgress(0);
  }, [open, initialGroupIndex, initialSlideIndex, groups]);

  const currentGroup = groups[groupIndex];
  const currentMeal = currentGroup?.meals[slideIndex];

  const resetSlideTimer = useCallback(() => {
    elapsedMsRef.current = 0;
    setProgress(0);
    setIsPausedByKeyboard(false);
  }, []);

  const goNext = useCallback(() => {
    const group = groups[groupIndex];
    if (!group) {
      onClose();
      return;
    }
    if (slideIndex + 1 < group.meals.length) {
      setSlideIndex(slideIndex + 1);
      resetSlideTimer();
      return;
    }
    if (groupIndex + 1 < groups.length) {
      setGroupIndex(groupIndex + 1);
      setSlideIndex(0);
      resetSlideTimer();
      return;
    }
    onClose();
  }, [groups, groupIndex, slideIndex, onClose, resetSlideTimer]);

  const goPrev = useCallback(() => {
    if (slideIndex > 0) {
      setSlideIndex(slideIndex - 1);
      resetSlideTimer();
      return;
    }
    if (groupIndex > 0) {
      const prevGroup = groups[groupIndex - 1];
      setGroupIndex(groupIndex - 1);
      setSlideIndex(Math.max(0, (prevGroup?.meals.length ?? 1) - 1));
      resetSlideTimer();
      return;
    }
    resetSlideTimer();
  }, [groups, groupIndex, slideIndex, resetSlideTimer]);

  const goNextGroup = useCallback(() => {
    if (groupIndex + 1 < groups.length) {
      setGroupIndex(groupIndex + 1);
      setSlideIndex(0);
      resetSlideTimer();
      return;
    }
    onClose();
  }, [groupIndex, groups.length, onClose, resetSlideTimer]);

  const goPrevGroup = useCallback(() => {
    if (groupIndex > 0) {
      setGroupIndex(groupIndex - 1);
      setSlideIndex(0);
      resetSlideTimer();
      return;
    }
    resetSlideTimer();
  }, [groupIndex, resetSlideTimer]);

  const photoState = useStoryPhotoLoader(groups, groupIndex, slideIndex, open);
  const canShowPhoto = Boolean(currentMeal?.photoIds?.length);
  const isPhotoLoading = canShowPhoto && photoState.status === 'loading';
  const isPhotoShown =
    canShowPhoto && photoState.status === 'loaded' && Boolean(photoState.src);
  const isDragging = dragOffset.x !== 0 || dragOffset.y !== 0;

  useEffect(() => {
    if (!open || !currentMeal) return;
    markSeen(currentMeal.id);
    if (
      currentGroup &&
      !currentGroup.isOwn &&
      !recordedViewsRef.current.has(currentMeal.id)
    ) {
      recordedViewsRef.current.add(currentMeal.id);
      void recordStoryView(currentMeal.id);
    }
  }, [open, currentMeal, currentGroup, markSeen]);

  const isPaused =
    !open ||
    !currentMeal ||
    isHolding ||
    isPausedByKeyboard ||
    detailOpen ||
    isPhotoLoading ||
    isDragging;

  useEffect(() => {
    if (isPaused) return;

    let rafId = 0;
    let lastTick = Date.now();

    const tick = () => {
      const now = Date.now();
      const delta = Math.max(0, now - lastTick);
      lastTick = now;

      elapsedMsRef.current += delta;
      const ratio = Math.min(1, elapsedMsRef.current / STORY_DURATION_MS);
      setProgress(ratio);

      if (elapsedMsRef.current >= STORY_DURATION_MS) {
        goNext();
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPaused, goNext, groupIndex, slideIndex]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (detailOpen) {
          setDetailOpen(false);
        } else {
          onClose();
        }
        return;
      }

      if (detailOpen) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        setIsPausedByKeyboard((paused) => !paused);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, detailOpen, onClose, goNext, goPrev]);

  if (!open || !currentGroup || !currentMeal) {
    return null;
  }

  const dishName = currentMeal.name?.trim() || 'Приём пищи';
  const foodTypeStyle = resolveStoryFoodType(currentMeal.foodType);
  const FoodTypeIcon = foodTypeStyle.Icon;
  const subtitle = formatSubtitle(currentMeal);

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (detailOpen || e.button > 0) return;
    gestureRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      axis: null,
    };
    setIsHolding(true);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId) return;

    const dx = e.clientX - gesture.startX;
    const dy = e.clientY - gesture.startY;

    if (!gesture.axis) {
      if (Math.abs(dx) <= TAP_MOVE_MAX_PX && Math.abs(dy) <= TAP_MOVE_MAX_PX) {
        return;
      }
      gesture.axis = Math.abs(dy) > Math.abs(dx) ? 'y' : 'x';
    }

    if (gesture.axis === 'y') {
      setDragOffset({ x: 0, y: Math.max(0, dy) });
    } else {
      setDragOffset({ x: dx * 0.35, y: 0 });
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const gesture = gestureRef.current;
    gestureRef.current = null;
    setIsHolding(false);
    setDragOffset({ x: 0, y: 0 });

    if (!gesture || gesture.pointerId !== e.pointerId || detailOpen) return;

    const dx = e.clientX - gesture.startX;
    const dy = e.clientY - gesture.startY;
    const elapsed = Date.now() - gesture.startTime;

    if (dy > SWIPE_Y_DISMISS_PX) {
      onClose();
      return;
    }

    if (dx < -SWIPE_X_THRESHOLD_PX) {
      goNextGroup();
      return;
    }

    if (dx > SWIPE_X_THRESHOLD_PX) {
      goPrevGroup();
      return;
    }

    if (
      elapsed < HOLD_THRESHOLD_MS &&
      Math.abs(dx) < TAP_MOVE_MAX_PX &&
      Math.abs(dy) < TAP_MOVE_MAX_PX
    ) {
      const rect = e.currentTarget.getBoundingClientRect();
      const width =
        rect.width > 0
          ? rect.width
          : typeof window !== 'undefined'
            ? window.innerWidth
            : 390;
      const localX = e.clientX - rect.left;
      if (localX < width * 0.3) {
        goPrev();
      } else {
        goNext();
      }
    }
  }

  function handlePointerCancel() {
    gestureRef.current = null;
    setIsHolding(false);
    setDragOffset({ x: 0, y: 0 });
  }

  const macroPills = [
    {
      key: 'protein',
      letter: 'Б',
      value: currentMeal.protein,
      color: RING_COLORS.protein,
    },
    {
      key: 'fat',
      letter: 'Ж',
      value: currentMeal.fat,
      color: RING_COLORS.fat,
    },
    {
      key: 'carbs',
      letter: 'У',
      value: currentMeal.carbs,
      color: RING_COLORS.carbs,
    },
    ...(currentMeal.fiber > 0
      ? [
          {
            key: 'fiber',
            letter: 'К',
            value: currentMeal.fiber,
            color: MACRO_COLORS.fiber,
          },
        ]
      : []),
  ];

  const dragScale =
    dragOffset.y > 0 ? Math.max(0.92, 1 - dragOffset.y / 1200) : 1;

  const content = (
    <div
      className="dark fixed inset-0 z-50 flex items-center justify-center bg-black/95"
      role="dialog"
      aria-modal="true"
      aria-label={`История: ${currentGroup.displayName}`}
    >
      <div
        data-testid="story-viewer-stage"
        className="relative h-dvh w-full max-w-md overflow-hidden bg-zinc-950 text-white select-none touch-none sm:h-[calc(100dvh-2rem)] sm:rounded-2xl"
        style={{
          transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) scale(${dragScale})`,
          transition: isDragging ? 'none' : 'transform 0.18s ease-out',
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* Stage media or food-type fallback */}
        <div className="absolute inset-0">
          {isPhotoShown && photoState.src ? (
            <>
              <img
                src={photoState.src}
                alt=""
                aria-hidden
                className="absolute inset-0 h-full w-full scale-110 object-cover opacity-45 blur-2xl"
              />
              <img
                src={photoState.src}
                alt={dishName}
                data-testid="story-meal-photo"
                className="relative z-10 h-full w-full object-contain"
              />
            </>
          ) : isPhotoLoading ? (
            <div
              className={`flex h-full w-full flex-col items-center justify-center gap-4 bg-gradient-to-b ${foodTypeStyle.backdropClass}`}
              data-testid="story-photo-loading"
            >
              <div
                className={`flex h-24 w-24 items-center justify-center rounded-[1.75rem] ${foodTypeStyle.tileClass}`}
                aria-hidden
              >
                <FoodTypeIcon
                  className={`h-12 w-12 ${foodTypeStyle.iconClass}`}
                  aria-hidden
                />
              </div>
              <Loader2 className="h-6 w-6 animate-spin text-white/70" aria-label="Загрузка фото" />
            </div>
          ) : (
            <div
              className={`flex h-full w-full flex-col items-center justify-center gap-4 bg-gradient-to-b px-6 pb-24 pt-16 text-center ${foodTypeStyle.backdropClass}`}
              data-testid="story-food-type-placeholder"
            >
              <div
                className={`flex h-28 w-28 items-center justify-center rounded-[2rem] border border-white/10 shadow-2xl ${foodTypeStyle.tileClass}`}
                aria-hidden
              >
                <FoodTypeIcon
                  className={`h-14 w-14 ${foodTypeStyle.iconClass}`}
                  aria-hidden
                />
              </div>
              <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-white/90">
                {foodTypeStyle.label}
              </span>
              <h2 className="line-clamp-3 text-2xl font-semibold leading-tight text-white">
                {dishName}
              </h2>
              {subtitle ? (
                <p className="text-sm text-white/70">{subtitle}</p>
              ) : null}
              {currentMeal.storyText ? (
                <p
                  data-testid="story-meal-text"
                  className="mt-1 max-w-xs rounded-2xl border border-white/15 bg-black/40 px-4 py-2.5 text-sm leading-relaxed text-white/95 backdrop-blur-sm"
                >
                  {currentMeal.storyText}
                </p>
              ) : null}
            </div>
          )}
        </div>

        {/* Top scrim, segmented progress bars, and author header */}
        <div
          className="absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-black/75 via-black/35 to-transparent px-3 pb-6 pt-[max(0.75rem,env(safe-area-inset-top))]"
          onPointerDown={stopChromePropagation}
          onPointerUp={stopChromePropagation}
          onClick={stopChromePropagation}
        >
          <div
            className="flex items-center gap-1"
            data-testid="story-progress-bars"
          >
            {currentGroup.meals.map((meal, idx) => {
              const fill =
                idx < slideIndex ? 1 : idx === slideIndex ? progress : 0;
              return (
                <div
                  key={meal.id}
                  className="h-0.5 flex-1 overflow-hidden rounded-full bg-white/30"
                >
                  <div
                    className="h-full w-full origin-left rounded-full bg-white"
                    style={{ transform: `scaleX(${fill})` }}
                  />
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              className="flex min-w-0 items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded-full pr-2"
              onClick={() => {
                if (currentGroup.isOwn) {
                  onClose();
                  navigate('/');
                  return;
                }
                onClose();
                navigate(`/friends/${currentGroup.userId}`);
              }}
            >
              <StoryAvatar
                photoUrl={currentGroup.photoUrl}
                displayName={currentGroup.displayName}
                className="h-9 w-9 ring-1 ring-white/25"
                textClassName="text-xs bg-white/15 text-white"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold leading-tight text-white">
                  {currentGroup.isOwn ? 'Вы' : currentGroup.displayName}
                </p>
                <p className="text-xs leading-tight text-white/70">
                  {formatStoryRelativeTime(
                    currentMeal.storyPublishedAt ?? currentMeal.timestamp,
                  )}
                </p>
              </div>
            </button>

            <div className="flex shrink-0 items-center gap-2">
              {currentGroup.isOwn ? (
                <div
                  data-testid="story-view-count"
                  aria-label={`Просмотры: ${currentMeal.viewCount ?? 0}`}
                  className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden />
                  <span className="tabular-nums">
                    {currentMeal.viewCount ?? 0}
                  </span>
                </div>
              ) : null}
              <button
                type="button"
                aria-label="Закрыть истории"
                onClick={onClose}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/90 transition-colors hover:bg-white/15"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Bottom KBJU overlay */}
        <div
          className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pt-10 pb-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.75rem))]"
          onPointerDown={stopChromePropagation}
          onPointerUp={stopChromePropagation}
          onClick={stopChromePropagation}
        >
          {isPhotoShown || isPhotoLoading ? (
            <div className="mb-2.5 space-y-1">
              <p className="truncate text-base font-semibold text-white drop-shadow-sm">
                {dishName}
              </p>
              {currentMeal.storyText ? (
                <p
                  data-testid="story-meal-text"
                  className="line-clamp-3 text-sm leading-snug text-white/95 drop-shadow-sm"
                >
                  {currentMeal.storyText}
                </p>
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            data-testid="story-kbju-trigger"
            aria-label="Подробная информация о КБЖУ"
            onClick={() => setDetailOpen(true)}
            className="w-full rounded-2xl border border-white/15 bg-black/55 px-4 py-3 text-left backdrop-blur-md transition-colors hover:bg-black/70 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span
                  className="text-xl font-bold tabular-nums leading-none"
                  style={{ color: RING_COLORS.kcal }}
                >
                  {Math.round(currentMeal.totalCalories)}
                </span>
                <span className="text-xs font-medium text-white/75">ккал</span>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-white/80">
                Подробнее
                <ChevronUp className="h-3.5 w-3.5" aria-hidden />
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs font-medium tabular-nums text-white">
              {macroPills.map((pill) => (
                <span key={pill.key} className="inline-flex items-center gap-1">
                  <span
                    className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-white"
                    style={{ backgroundColor: pill.color }}
                    aria-hidden
                  >
                    {pill.letter}
                  </span>
                  <span>{Math.round(pill.value)} г</span>
                </span>
              ))}
            </div>
          </button>
        </div>
      </div>

      <StoryMealDetailSheet
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        meal={currentMeal}
        friend={currentGroup}
        onOpenFriendProfile={(userId) => {
          setDetailOpen(false);
          onClose();
          navigate(`/friends/${userId}`);
        }}
        onCopiedMealOpen={(mealId) => {
          setDetailOpen(false);
          onClose();
          navigate(`/meal/${mealId}`);
        }}
      />
    </div>
  );

  return createPortal(content, document.body);
}
