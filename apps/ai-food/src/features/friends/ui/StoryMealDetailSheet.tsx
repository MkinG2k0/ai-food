import { useState } from 'react';
import { Copy, Heart, Loader2, User } from 'lucide-react';
import { toast } from 'sonner';
import { MicronutrientsBadges } from '@/entities/nutrition';
import { BottomSheet, Button, MACRO_COLORS, RING_COLORS } from '@/shared/ui';
import type { FriendStoryGroup, FriendStoryMeal } from '../api/friendsApi';
import {
  copyFriendMealToDiary,
  normalizeMicronutrients,
} from '../model/copyFriendMeal';
import {
  formatStoryDateTime,
  resolveStoryFoodType,
} from './storyFoodTypeStyle';

type StoryMealDetailSheetProps = {
  open: boolean;
  onClose: () => void;
  meal: FriendStoryMeal | null;
  friend: FriendStoryGroup | null;
  onOpenFriendProfile: (userId: string) => void;
  onCopiedMealOpen: (mealId: string) => void;
};

function formatMetaLine(meal: FriendStoryMeal): string | null {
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

export function StoryMealDetailSheet({
  open,
  onClose,
  meal,
  friend,
  onOpenFriendProfile,
  onCopiedMealOpen,
}: StoryMealDetailSheetProps) {
  const [copying, setCopying] = useState(false);

  if (!meal || !friend) {
    return <BottomSheet open={open} onClose={onClose} containerClassName="z-[60]"><div /></BottomSheet>;
  }

  const foodType = resolveStoryFoodType(meal.foodType);
  const FoodTypeIcon = foodType.Icon;
  const dishName = meal.name?.trim() || 'Приём пищи';
  const metaLine = formatMetaLine(meal);
  const micronutrients = normalizeMicronutrients(meal.micronutrients);

  const proteinKcal = Math.max(0, meal.protein) * 4;
  const fatKcal = Math.max(0, meal.fat) * 9;
  const carbsKcal = Math.max(0, meal.carbs) * 4;
  const totalMacroKcal = proteinKcal + fatKcal + carbsKcal;

  const macroCards = [
    {
      key: 'protein',
      label: 'Белки',
      letter: 'Б',
      value: meal.protein,
      color: RING_COLORS.protein,
    },
    {
      key: 'fat',
      label: 'Жиры',
      letter: 'Ж',
      value: meal.fat,
      color: RING_COLORS.fat,
    },
    {
      key: 'carbs',
      label: 'Углеводы',
      letter: 'У',
      value: meal.carbs,
      color: RING_COLORS.carbs,
    },
    ...(meal.fiber > 0
      ? [
          {
            key: 'fiber',
            label: 'Клетчатка',
            letter: 'К',
            value: meal.fiber,
            color: MACRO_COLORS.fiber,
          },
        ]
      : []),
  ];

  async function handleCopy() {
    if (copying || !meal || !friend) return;
    setCopying(true);
    try {
      const photoFriendId = meal.photoIds?.length ? friend.userId : undefined;
      const copied = await copyFriendMealToDiary(meal, photoFriendId);
      toast.success('Блюдо скопировано в дневник', {
        action: {
          label: 'Открыть',
          onClick: () => onCopiedMealOpen(copied.id),
        },
      });
    } catch {
      toast.error('Не удалось скопировать блюдо');
    } finally {
      setCopying(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} containerClassName="z-[60]">
      <div
        className="flex max-h-[min(82dvh,38rem)] flex-col"
        data-testid="story-meal-detail-sheet"
      >
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-1 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${foodType.tileClass}`}
              aria-label={foodType.label}
              role="img"
            >
              <FoodTypeIcon className={`h-6 w-6 ${foodType.iconClass}`} aria-hidden />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold leading-snug">{dishName}</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {friend.displayName} · {formatStoryDateTime(meal.timestamp)}
              </p>
              {metaLine ? (
                <p className="mt-0.5 text-xs text-muted-foreground">{metaLine}</p>
              ) : null}
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-border/60 bg-card p-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium text-muted-foreground">
                Калорийность
              </span>
              <div className="flex items-baseline gap-1">
                <span
                  className="text-2xl font-bold tabular-nums leading-none"
                  style={{ color: RING_COLORS.kcal }}
                >
                  {Math.round(meal.totalCalories)}
                </span>
                <span className="text-xs font-medium text-muted-foreground">ккал</span>
              </div>
            </div>

            {totalMacroKcal > 0 ? (
              <div
                className="flex h-2 w-full overflow-hidden rounded-full bg-muted"
                aria-hidden
              >
                <div
                  style={{
                    width: `${(proteinKcal / totalMacroKcal) * 100}%`,
                    backgroundColor: RING_COLORS.protein,
                  }}
                />
                <div
                  style={{
                    width: `${(fatKcal / totalMacroKcal) * 100}%`,
                    backgroundColor: RING_COLORS.fat,
                  }}
                />
                <div
                  style={{
                    width: `${(carbsKcal / totalMacroKcal) * 100}%`,
                    backgroundColor: RING_COLORS.carbs,
                  }}
                />
              </div>
            ) : null}

            <div
              className={`grid gap-2 ${
                macroCards.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
              }`}
            >
              {macroCards.map((card) => (
                <div
                  key={card.key}
                  className="rounded-xl bg-muted/50 px-2.5 py-2 text-center"
                >
                  <div className="flex items-center justify-center gap-1">
                    <span
                      className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-white"
                      style={{ backgroundColor: card.color }}
                      aria-hidden
                    >
                      {card.letter}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {card.label}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold tabular-nums">
                    {Math.round(card.value)} г
                  </p>
                </div>
              ))}
            </div>
          </div>

          {meal.storyText ? (
            <div className="rounded-2xl border border-border/60 bg-card p-3.5">
              <p className="text-xs font-medium text-muted-foreground">
                Комментарий к сторис
              </p>
              <p className="mt-1 text-sm leading-relaxed text-foreground">
                {meal.storyText}
              </p>
            </div>
          ) : null}

          {typeof meal.healthiness === 'number' ? (
            <div className="space-y-1.5 rounded-2xl border border-border/60 bg-card p-3.5">
              <div className="flex items-center gap-2">
                <Heart className="h-4 w-4 text-primary" aria-hidden />
                <span className="text-sm font-medium">
                  Полезность {Math.round(meal.healthiness)}/10
                </span>
              </div>
              {meal.healthinessReason ? (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {meal.healthinessReason}
                </p>
              ) : null}
            </div>
          ) : null}

          {meal.items && meal.items.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-sm font-medium">Состав</h3>
              <ul className="space-y-1.5">
                {meal.items.map((item, idx) => (
                  <li
                    key={`${item.name}-${idx}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border/50 bg-card px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-foreground">
                        {item.name}
                      </p>
                      <p className="mt-0.5 text-muted-foreground tabular-nums">
                        {Math.round(item.grams)} г · Б {Math.round(item.protein)} · Ж{' '}
                        {Math.round(item.fat)} · У {Math.round(item.carbs)}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums text-foreground">
                      {Math.round(item.calories)} ккал
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {micronutrients ? (
            <MicronutrientsBadges micronutrients={micronutrients} />
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t border-border/60 bg-background px-1 pt-3">
          {friend.isOwn ? (
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => onCopiedMealOpen(meal.id)}
            >
              Открыть в дневнике
            </Button>
          ) : (
            <>
              <Button
                type="button"
                className="flex-1"
                disabled={copying}
                onClick={() => void handleCopy()}
              >
                {copying ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Copy className="mr-2 h-4 w-4" />
                )}
                Скопировать себе
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenFriendProfile(friend.userId)}
              >
                <User className="mr-2 h-4 w-4" />
                Профиль друга
              </Button>
            </>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}
