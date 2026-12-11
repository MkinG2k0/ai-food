import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Send, Utensils } from 'lucide-react';
import { toast } from 'sonner';
import type { Meal } from '@ai-food/shared-types';
import { useAuthStore } from '@/features/auth';
import { syncDiaryMeals, syncMealPhotos } from '@/features/diary-sync';
import {
  mealDisplayName,
  mealFoodTypeUi,
  resolveMealImageUris,
  useDiaryStore,
  useMealImageState,
} from '@/entities/meal';
import { BottomSheet, Button } from '@/shared/ui';
import { fetchFriendStories } from '../api/friendsApi';
import { setCachedFriendStories } from '../model/friendsCache';
import { friendStoriesQueryKey } from '../model/useFriendsQueries';

const STORY_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_STORY_TEXT_LENGTH = 500;

export function isMealStoryActive(meal: Meal, now = Date.now()): boolean {
  if (!meal.storyPublishedAt) return false;
  const publishedMs = Date.parse(meal.storyPublishedAt);
  return Number.isFinite(publishedMs) && now - publishedMs < STORY_TTL_MS;
}

type PublishStorySheetProps = {
  open: boolean;
  onClose: () => void;
  meal: Meal;
};

export function PublishStorySheet({
  open,
  onClose,
  meal,
}: PublishStorySheetProps) {
  const queryClient = useQueryClient();
  const userToken = useAuthStore((s) => s.userToken);
  const publishMealToStory = useDiaryStore((s) => s.publishMealToStory);
  const unpublishMealFromStory = useDiaryStore((s) => s.unpublishMealFromStory);

  const [text, setText] = useState(meal.storyText ?? '');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setText(meal.storyText ?? '');
    }
  }, [open, meal.id, meal.storyText]);

  const imageUris = resolveMealImageUris(meal);
  const { src: imageSrc } = useMealImageState(imageUris[0]);
  const foodTypeUi = !imageSrc ? mealFoodTypeUi(meal.foodType) : undefined;
  const FoodTypeIcon = foodTypeUi?.Icon;
  const dishName = mealDisplayName(meal);
  const isActive = isMealStoryActive(meal);
  const hasPhoto = imageUris.length > 0;

  async function refreshStoriesCache() {
    try {
      const { stories } = await fetchFriendStories();
      setCachedFriendStories(stories);
      queryClient.setQueryData(friendStoriesQueryKey, stories);
    } catch {
      await queryClient.invalidateQueries({ queryKey: friendStoriesQueryKey });
    }
  }

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (!userToken) {
      toast.error('Войдите в аккаунт, чтобы публиковать сторис');
      return;
    }

    setSubmitting(true);
    try {
      publishMealToStory(meal.id, text);
      if (hasPhoto) {
        await syncMealPhotos().catch(() => undefined);
      }
      await syncDiaryMeals({ mode: 'upsert', mealIds: [meal.id] });
      await refreshStoriesCache();
      toast.success(
        isActive ? 'Сторис обновлён' : 'Опубликовано в сторис',
      );
      onClose();
    } catch {
      toast.error('Не удалось опубликовать сторис. Попробуйте ещё раз.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUnpublish() {
    if (submitting) return;
    setSubmitting(true);
    try {
      unpublishMealFromStory(meal.id);
      if (userToken) {
        await syncDiaryMeals({ mode: 'upsert', mealIds: [meal.id] });
        await refreshStoriesCache();
      }
      toast.success('Снято с публикации');
      onClose();
    } catch {
      toast.error('Не удалось снять с публикации');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose}>
      <h2 className="mb-3 text-base font-semibold text-foreground">
        Опубликовать в сторис
      </h2>
      <form onSubmit={(e) => void handlePublish(e)} className="space-y-4">
        <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-card p-2.5">
          <div
            className={`flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-kbju-kcal-soft ${
              foodTypeUi ? foodTypeUi.tileClass : ''
            }`}
          >
            {imageSrc ? (
              <img
                src={imageSrc}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : foodTypeUi && FoodTypeIcon ? (
              <FoodTypeIcon
                className={`h-6 w-6 ${foodTypeUi.iconClass}`}
                aria-hidden
              />
            ) : (
              <Utensils className="h-5 w-5 text-kbju-kcal" aria-hidden />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">
              {dishName}
            </p>
            <p className="text-xs text-muted-foreground">
              {Math.round(meal.totalCalories)} ккал
              {hasPhoto ? ' · Фото будет видно в сторис' : ' · Без фото'}
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="story-caption-input"
            className="block text-xs font-medium text-muted-foreground"
          >
            Текст к сторис (необязательно)
          </label>
          <textarea
            id="story-caption-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={MAX_STORY_TEXT_LENGTH}
            rows={3}
            placeholder="Добавьте подпись к сторис…"
            className="w-full resize-none rounded-xl border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            disabled={submitting}
          />
          <p className="text-right text-[11px] text-muted-foreground tabular-nums">
            {text.length}/{MAX_STORY_TEXT_LENGTH}
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Send className="mr-2 h-4 w-4" />
            )}
            {isActive ? 'Обновить сторис' : 'Опубликовать'}
          </Button>
          {meal.storyPublishedAt ? (
            <Button
              type="button"
              variant="ghost"
              className="w-full text-muted-foreground"
              disabled={submitting}
              onClick={() => void handleUnpublish()}
            >
              Снять с публикации
            </Button>
          ) : null}
        </div>
      </form>
    </BottomSheet>
  );
}
