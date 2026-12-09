import type { FoodType } from '@ai-food/shared-types';
import { mealFoodTypeUi } from '@/entities/meal';

export const STORY_BACKDROP_BY_FOOD_TYPE: Record<FoodType, string> = {
  salad: 'from-emerald-950 via-zinc-950 to-zinc-950',
  soup: 'from-amber-950 via-zinc-950 to-zinc-950',
  sandwich: 'from-orange-950 via-zinc-950 to-zinc-950',
  pizza: 'from-rose-950 via-zinc-950 to-zinc-950',
  sushi: 'from-teal-950 via-zinc-950 to-zinc-950',
  fish: 'from-cyan-950 via-zinc-950 to-zinc-950',
  burger: 'from-orange-950 via-zinc-950 to-zinc-950',
  bowl: 'from-violet-950 via-zinc-950 to-zinc-950',
  chicken: 'from-yellow-950 via-zinc-950 to-zinc-950',
  meat: 'from-red-950 via-zinc-950 to-zinc-950',
  pasta: 'from-stone-900 via-zinc-950 to-zinc-950',
  bakery: 'from-fuchsia-950 via-zinc-950 to-zinc-950',
  main: 'from-slate-900 via-zinc-950 to-zinc-950',
  snack: 'from-lime-950 via-zinc-950 to-zinc-950',
  dessert: 'from-pink-950 via-zinc-950 to-zinc-950',
  drink: 'from-sky-950 via-zinc-950 to-zinc-950',
};

const DEFAULT_BACKDROP = 'from-slate-900 via-zinc-950 to-zinc-950';

export function resolveStoryFoodType(foodType: string | undefined) {
  const ui = mealFoodTypeUi(foodType) ?? mealFoodTypeUi('main')!;
  const backdropClass =
    foodType && Object.prototype.hasOwnProperty.call(STORY_BACKDROP_BY_FOOD_TYPE, foodType)
      ? STORY_BACKDROP_BY_FOOD_TYPE[foodType as FoodType]
      : DEFAULT_BACKDROP;
  return {
    ...ui,
    backdropClass,
  };
}

export function friendInitials(displayName: string): string {
  const cleaned = displayName.trim().replace(/^@+/, '');
  if (!cleaned) return '?';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function formatStoryRelativeTime(iso: string, now = new Date()): string {
  const timestamp = new Date(iso).getTime();
  if (!Number.isFinite(timestamp)) return '';
  const diffMs = Math.max(0, now.getTime() - timestamp);
  const diffMinutes = Math.floor(diffMs / 60_000);
  if (diffMinutes < 1) return 'только что';
  if (diffMinutes < 60) return `${diffMinutes} мин`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} ч`;
  return 'вчера';
}

export function formatStoryDateTime(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';

  const time = date.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const targetDay = new Date(date);
  targetDay.setHours(0, 0, 0, 0);
  const diffDays = Math.round((today.getTime() - targetDay.getTime()) / 86_400_000);

  if (diffDays === 0) return `Сегодня в ${time}`;
  if (diffDays === 1) return `Вчера в ${time}`;

  const dayLabel = date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'short',
  });
  return `${dayLabel} в ${time}`;
}
