import { useEffect, useRef, useState } from 'react';
import { Check, Minus, Pencil, Plus, X } from 'lucide-react';
import type { Meal } from '@ai-food/shared-types';
import {
  formatItemGrams,
  formatPortions,
  MAX_PORTIONS,
  mealDisplayName,
  MIN_PORTIONS,
  parseNutrientInput,
  PORTION_STEP,
  recalculateNutrientsOnEdit,
  resolveMealPortions,
  resolveMealTotalGrams,
  useDiaryStore,
  type NutrientKey,
} from '@/entities/meal';
import { MicronutrientsBadges } from '@/entities/nutrition';
import { queueDiarySync } from '@/features/diary-sync';
import { useSettingsStore } from '@/features/settings';
import { BottomSheet, Button, Card, CardContent, CardHeader } from '@/shared/ui';
import { cn, formatDate } from '@/shared/lib';

const inputClassName = cn(
  'w-full rounded-md border border-input bg-background px-2 py-1 text-sm',
  'ring-offset-background placeholder:text-muted-foreground',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
);

function toDatetimeLocalValue(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function parseGrams(raw: string): number {
  const n = Number(raw.replace(',', '.'));
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, n);
}

function MacroBar({
  value,
  max = 100,
  thick = false,
}: {
  value: number;
  max?: number;
  thick?: boolean;
}) {
  const pct = Math.min((value / max) * 100, 100);
  return (
    <div
      className={cn(
        'bg-muted rounded-full overflow-hidden',
        thick ? 'h-2.5' : 'h-1.5',
      )}
    >
      <div
        className="h-full rounded-full bg-kbju-kcal"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export interface MealSummaryEditorProps {
  meal: Meal;
}

export function MealSummaryEditor({ meal }: MealSummaryEditorProps) {
  const updateMeal = useDiaryStore((s) => s.updateMeal);
  const updateMealNutrition = useDiaryStore((s) => s.updateMealNutrition);
  const setMealPortions = useDiaryStore((s) => s.setMealPortions);
  const setMealTotalGrams = useDiaryStore((s) => s.setMealTotalGrams);
  const setSelectedDate = useDiaryStore((s) => s.setSelectedDate);
  const featureHealthiness = useSettingsStore((s) => s.featureHealthiness);
  const featureVitamins = useSettingsStore((s) => s.featureVitamins);
  const statsMicronutrientIds = useSettingsStore((s) => s.statsMicronutrientIds);
  const [portionsDraft, setPortionsDraft] = useState<string | null>(null);
  const [gramsDraft, setGramsDraft] = useState<string | null>(null);
  const [nutrientDraft, setNutrientDraft] = useState<{
    field: NutrientKey;
    value: string;
  } | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [timestampPickerOpen, setTimestampPickerOpen] = useState(false);
  const [timestampDraft, setTimestampDraft] = useState('');
  const portionsInputRef = useRef<HTMLInputElement>(null);
  const datetimeInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const dishName = mealDisplayName(meal);
  const portions = resolveMealPortions(meal);
  const totalGrams = resolveMealTotalGrams(meal);
  const time = new Date(meal.timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  const totals = meal.items.reduce(
    (acc, item) => ({
      protein: acc.protein + item.protein,
      carbs: acc.carbs + item.carbs,
      fat: acc.fat + item.fat,
      fiber: acc.fiber + (item.fiber ?? 0),
    }),
    { protein: 0, carbs: 0, fat: 0, fiber: 0 },
  );

  function commitPortions() {
    if (portionsDraft === null) return;
    const parsed = Number(portionsDraft.replace(',', '.'));
    if (Number.isFinite(parsed)) {
      setMealPortions(meal.id, parsed);
    }
    setPortionsDraft(null);
  }

  function commitTotalGrams() {
    if (gramsDraft === null) return;
    const parsed = parseGrams(gramsDraft);
    if (Number.isFinite(parsed)) {
      setMealTotalGrams(meal.id, parsed);
    }
    setGramsDraft(null);
  }

  function applyNutrientEdit(field: NutrientKey, raw: string) {
    const next = recalculateNutrientsOnEdit(
      {
        calories: meal.totalCalories,
        protein: totals.protein,
        carbs: totals.carbs,
        fat: totals.fat,
        fiber: totals.fiber,
      },
      field,
      parseNutrientInput(raw),
    );
    updateMealNutrition(meal.id, next);
  }

  function commitNutrientDraft() {
    if (!nutrientDraft) return;
    applyNutrientEdit(nutrientDraft.field, nutrientDraft.value);
    setNutrientDraft(null);
  }

  function openTimestampPicker() {
    setTimestampDraft(toDatetimeLocalValue(meal.timestamp));
    setTimestampPickerOpen(true);
  }

  useEffect(() => {
    if (!timestampPickerOpen) return;
    const id = window.setTimeout(() => {
      const el = datetimeInputRef.current;
      if (!el) return;
      el.focus();
      if (typeof el.showPicker === 'function') {
        try {
          el.showPicker();
        } catch {
          /* WebView may reject showPicker; input remains usable */
        }
      }
    }, 50);
    return () => window.clearTimeout(id);
  }, [timestampPickerOpen]);

  useEffect(() => {
    if (!editingName) return;
    const id = window.setTimeout(() => {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }, 0);
    return () => window.clearTimeout(id);
  }, [editingName]);

  function startEditName() {
    setNameDraft(dishName);
    setEditingName(true);
  }

  function commitName() {
    const trimmed = nameDraft.trim();
    if (!trimmed) {
      setEditingName(false);
      return;
    }
    if (trimmed !== meal.name) {
      updateMeal(meal.id, { name: trimmed });
      queueDiarySync({ mode: 'upsert', mealIds: [meal.id] });
    }
    setEditingName(false);
  }

  function commitTimestamp() {
    if (!timestampDraft) return;
    const next = new Date(timestampDraft);
    if (!Number.isFinite(next.getTime())) return;
    updateMeal(meal.id, { timestamp: next.toISOString() });
    setSelectedDate(next);
    setTimestampPickerOpen(false);
  }

  return (
    <Card>
      <CardHeader className="space-y-4 p-4 pb-2">
        <div className="space-y-1.5">
          {editingName ? (
            <div className="flex items-center gap-1.5">
              <input
                ref={nameInputRef}
                type="text"
                maxLength={120}
                aria-label="Название блюда"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitName();
                  } else if (e.key === 'Escape') {
                    setEditingName(false);
                  }
                }}
                className={cn(inputClassName, 'flex-1 text-base font-semibold')}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0 text-emerald-600"
                aria-label="Сохранить название"
                onClick={commitName}
                disabled={!nameDraft.trim()}
              >
                <Check className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0 text-muted-foreground"
                aria-label="Отменить редактирование названия"
                onClick={() => setEditingName(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <div className="flex items-start gap-1">
              <h2 className="min-w-0 flex-1 text-base font-semibold text-foreground">
                {dishName}
              </h2>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0 text-muted-foreground"
                aria-label="Редактировать название"
                title="Редактировать название"
                onClick={startEditName}
              >
                <Pencil className="h-4 w-4" />
              </Button>
            </div>
          )}
          <div className="flex items-center gap-1">
            <p className="min-w-0 flex-1 text-sm text-muted-foreground">
              {formatDate(meal.timestamp)} в {time}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-muted-foreground"
              aria-label="Изменить дату и время"
              title="Изменить дату и время"
              onClick={openTimestampPicker}
            >
              <Pencil className="h-4 w-4" />
            </Button>
          </div>
        </div>
        {featureHealthiness && meal.healthiness !== undefined && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm text-muted-foreground">Полезность</span>
                <span className="text-sm tabular-nums font-medium text-foreground">
                  {meal.healthiness}/10
                </span>
              </div>
              <MacroBar value={meal.healthiness} max={10} thick />
            </div>
          </div>
        )}
        {featureVitamins && meal.micronutrients && meal.micronutrients.length > 0 && (
          <div>
            <MicronutrientsBadges
              micronutrients={meal.micronutrients}
              preferredIds={statsMicronutrientIds}
            />
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-5 p-4 pt-2">
        <div className="flex items-end gap-3">
          <label className="block min-w-0 flex-1 space-y-1.5">
            <span className="text-xs text-muted-foreground">Калории, ккал</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step={0.1}
              aria-label="Калории блюда"
              className={cn(
                inputClassName,
                'text-2xl font-semibold text-kbju-kcal',
              )}
              value={
                nutrientDraft?.field === 'calories'
                  ? nutrientDraft.value
                  : formatItemGrams(meal.totalCalories)
              }
              onFocus={() =>
                setNutrientDraft({
                  field: 'calories',
                  value: formatItemGrams(meal.totalCalories),
                })
              }
              onChange={(e) => {
                const raw = e.target.value;
                if (nutrientDraft?.field === 'calories') {
                  setNutrientDraft({ field: 'calories', value: raw });
                } else {
                  applyNutrientEdit('calories', raw);
                }
              }}
              onBlur={commitNutrientDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  (e.target as HTMLInputElement).blur();
                }
              }}
            />
          </label>
          <label className="block w-[4.5rem] shrink-0 space-y-1.5">
            <span className="block text-xs text-muted-foreground text-center">
              Вес, г
            </span>
            <input
              type="text"
              inputMode="decimal"
              aria-label="Граммовка всего блюда (масштабирует граммы и КБЖУ состава)"
              title="Меняет граммы всех ингредиентов по их долям и пересчитывает КБЖУ"
              className={cn(
                inputClassName,
                'h-9 text-center text-base font-semibold tabular-nums',
              )}
              value={gramsDraft ?? formatItemGrams(totalGrams)}
              onFocus={() => setGramsDraft(formatItemGrams(totalGrams))}
              onChange={(e) => setGramsDraft(e.target.value)}
              onBlur={commitTotalGrams}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  (e.target as HTMLInputElement).blur();
                }
              }}
            />
          </label>
          <div className="shrink-0 space-y-1.5">
            <span className="block text-xs text-muted-foreground text-center">
              Порции
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-9 w-9 shrink-0"
                aria-label="Уменьшить съеденные порции (меняет КБЖУ)"
                title="Уменьшить съеденное — пересчитать КБЖУ"
                disabled={portions <= MIN_PORTIONS}
                onClick={() => setMealPortions(meal.id, portions - PORTION_STEP)}
              >
                <Minus className="h-4 w-4" />
              </Button>
              <input
                ref={portionsInputRef}
                type="text"
                inputMode="decimal"
                aria-label="Съеденные порции (меняет КБЖУ)"
                title="Сколько съели — пересчитать калории и БЖУ"
                aria-live="polite"
                className={cn(
                  inputClassName,
                  'h-9 w-11 px-1 text-center text-base font-semibold tabular-nums',
                )}
                value={portionsDraft ?? formatPortions(portions)}
                onFocus={() => setPortionsDraft(formatPortions(portions))}
                onChange={(e) => setPortionsDraft(e.target.value)}
                onBlur={commitPortions}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    (e.target as HTMLInputElement).blur();
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-9 w-9 shrink-0"
                aria-label="Увеличить съеденные порции (меняет КБЖУ)"
                title="Увеличить съеденное — пересчитать КБЖУ"
                disabled={portions >= MAX_PORTIONS}
                onClick={() => setMealPortions(meal.id, portions + PORTION_STEP)}
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
      
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          {(
            [
              {
                label: 'Белки',
                ariaLabel: 'Белки блюда',
                value: totals.protein,
                field: 'protein' as const,
              },
              {
                label: 'Углеводы',
                ariaLabel: 'Углеводы блюда',
                value: totals.carbs,
                field: 'carbs' as const,
              },
              {
                label: 'Жиры',
                ariaLabel: 'Жиры блюда',
                value: totals.fat,
                field: 'fat' as const,
              },
              {
                label: 'Клетчатка',
                ariaLabel: 'Клетчатка блюда',
                value: totals.fiber,
                field: 'fiber' as const,
              },
            ] as const
          ).map((macro) => (
            <div key={macro.field} className="space-y-1.5 min-w-0">
              <span className="block text-xs text-muted-foreground truncate">
                {macro.label}, г
              </span>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step={0.1}
                aria-label={macro.ariaLabel}
                className={cn(inputClassName, 'text-center tabular-nums')}
                value={
                  nutrientDraft?.field === macro.field
                    ? nutrientDraft.value
                    : formatItemGrams(macro.value)
                }
                onFocus={() =>
                  setNutrientDraft({
                    field: macro.field,
                    value: formatItemGrams(macro.value),
                  })
                }
                onChange={(e) => {
                  const raw = e.target.value;
                  if (nutrientDraft?.field === macro.field) {
                    setNutrientDraft({ field: macro.field, value: raw });
                  } else {
                    applyNutrientEdit(macro.field, raw);
                  }
                }}
                onBlur={commitNutrientDraft}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    (e.target as HTMLInputElement).blur();
                  }
                }}
              />
              <MacroBar value={macro.value} />
            </div>
          ))}
        </div>
      </CardContent>

      <BottomSheet
        open={timestampPickerOpen}
        onClose={() => setTimestampPickerOpen(false)}
      >
        <div className="w-full space-y-4 px-2 py-2">
          <h2 className="text-lg font-semibold text-foreground">
            Дата и время
          </h2>
          <label className="block space-y-1.5">
            <span className="text-xs text-muted-foreground">
              Когда был приём пищи
            </span>
            <input
              ref={datetimeInputRef}
              type="datetime-local"
              aria-label="Дата и время приёма пищи"
              className={cn(inputClassName, 'h-11')}
              value={timestampDraft}
              onChange={(e) => setTimestampDraft(e.target.value)}
            />
          </label>
          <div className="flex gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => setTimestampPickerOpen(false)}
            >
              Отмена
            </Button>
            <Button
              type="button"
              className="flex-1"
              disabled={!timestampDraft}
              onClick={commitTimestamp}
            >
              Сохранить
            </Button>
          </div>
        </div>
      </BottomSheet>
    </Card>
  );
}
