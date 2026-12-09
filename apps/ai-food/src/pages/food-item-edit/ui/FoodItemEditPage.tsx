import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeftRight, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  formatItemGrams,
  nutrientsFromPer100,
  nutrientsPer100FromPortion,
  parseNutrientInput,
  recalculateNutrientsOnEdit,
  resolveItemGrams,
  sanitizeGrams,
  useDiaryStore,
  type NutrientKey,
  type PortionNutrients,
} from '@/entities/meal';
import {
  useConfirmDeleteMealItem,
  DeleteItemConfirmSheet,
} from '@/features/edit-meal';
import { queueDiarySync, useSyncMealOnLeave } from '@/features/diary-sync';
import {
  SavedIngredientsPickerSheet,
  savedIngredientToFoodItem,
  useSavedIngredientsStore,
  type SavedIngredient,
} from '@/features/saved-ingredients';
import { Button, SubpageShell } from '@/shared/ui';
import { cn } from '@/shared/lib';

const inputClassName = cn(
  'w-full rounded-md border border-input bg-background px-2 py-1 text-sm',
  'ring-offset-background placeholder:text-muted-foreground',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
);

const ZERO_DENSITY: PortionNutrients = {
  calories: 0,
  protein: 0,
  carbs: 0,
  fat: 0,
  fiber: 0,
};

type NutrientMode = 'per100' | 'portion';

const MACRO_FIELDS = [
  {
    label: 'Ккал',
    ariaLabel: 'Калории',
    field: 'calories' as const,
  },
  {
    label: 'Б',
    ariaLabel: 'Белки',
    field: 'protein' as const,
  },
  {
    label: 'У',
    ariaLabel: 'Углеводы',
    field: 'carbs' as const,
  },
  {
    label: 'Ж',
    ariaLabel: 'Жиры',
    field: 'fat' as const,
  },
  {
    label: 'Кл',
    ariaLabel: 'Клетчатка',
    field: 'fiber' as const,
  },
] as const;

function densityFromItem(item: {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  grams?: number;
}): PortionNutrients {
  return nutrientsPer100FromPortion({
    calories: item.calories,
    protein: item.protein,
    carbs: item.carbs,
    fat: item.fat,
    fiber: item.fiber ?? 0,
    grams: resolveItemGrams(item),
  });
}

export function FoodItemEditPage() {
  const navigate = useNavigate();
  const { mealId, itemId } = useParams<{ mealId: string; itemId: string }>();
  useSyncMealOnLeave(mealId ?? '');
  const meals = useDiaryStore((s) => s.meals);
  const updateMealItem = useDiaryStore((s) => s.updateMealItem);
  const replaceMealItem = useDiaryStore((s) => s.replaceMealItem);
  const meal = meals.find((m) => m.id === mealId);
  const item = meal?.items.find((i) => i.id === itemId);
  const toggleSaveItem = useSavedIngredientsStore((s) => s.toggleSaveItem);
  const isItemSaved = useSavedIngredientsStore((s) =>
    item ? s.isItemSaved(item.name) : false,
  );
  const [replaceSheetOpen, setReplaceSheetOpen] = useState(false);
  const [nutrientMode, setNutrientMode] = useState<NutrientMode>('portion');
  /** Local draft while typing grams — avoid rescale on every keystroke. */
  const [gramsDraft, setGramsDraft] = useState<string | null>(null);
  /** Local draft while typing a KBJU field — avoid rescaling on intermediate keystrokes. */
  const [nutrientDraft, setNutrientDraft] = useState<{
    field: NutrientKey;
    value: string;
  } | null>(null);
  /**
   * Sticky KBJU density (per 100 g). Seeded on open / nutrient edits only —
   * never recomputed after gram rescales (integer rounding at 1g would wipe it).
   */
  const [rememberedDensity, setRememberedDensity] =
    useState<PortionNutrients | null>(null);
  const densityRef = useRef<PortionNutrients | null>(null);
  const {
    isOpen: isItemDeleteOpen,
    openConfirm: openItemDelete,
    closeConfirm: closeItemDelete,
    confirmDelete: confirmItemDelete,
  } = useConfirmDeleteMealItem();

  function rememberDensity(next: PortionNutrients | null) {
    densityRef.current = next;
    setRememberedDensity(next);
  }

  useEffect(() => {
    if (!mealId) {
      navigate('/', { replace: true });
      return;
    }
    if (!meal || meal.status === 'analyzing') {
      navigate('/', { replace: true });
      return;
    }
    if (!item) {
      navigate(`/meal/${mealId}`, { replace: true });
    }
  }, [meal, item, mealId, navigate]);

  // Seed density once when opening an ingredient.
  useEffect(() => {
    setGramsDraft(null);
    setNutrientDraft(null);
    if (!itemId || !mealId) {
      rememberDensity(null);
      return;
    }
    const current = useDiaryStore
      .getState()
      .meals.find((m) => m.id === mealId)
      ?.items.find((i) => i.id === itemId);
    if (!current) {
      rememberDensity(null);
      return;
    }
    const g = resolveItemGrams(current);
    rememberDensity(g > 0 ? densityFromItem(current) : null);
  }, [itemId, mealId]);

  if (!meal || meal.status === 'analyzing' || !item || !mealId || !itemId) {
    return null;
  }

  const grams = resolveItemGrams(item);
  const per100 = rememberedDensity ?? ZERO_DENSITY;

  function patchNumber(field: NutrientKey, raw: string) {
    const value = parseNutrientInput(raw);
    const current: PortionNutrients = {
      calories: item!.calories,
      protein: item!.protein,
      carbs: item!.carbs,
      fat: item!.fat,
      fiber: item!.fiber ?? 0,
    };
    const next = recalculateNutrientsOnEdit(current, field, value);
    updateMealItem(mealId!, itemId!, next);
    const g = resolveItemGrams(item!);
    if (g > 0) {
      rememberDensity(densityFromItem({ ...item!, ...next, grams: g }));
    }
  }

  function patchPer100(field: NutrientKey, raw: string) {
    const base = densityRef.current ?? ZERO_DENSITY;
    const nextPer100 = recalculateNutrientsOnEdit(
      base,
      field,
      parseNutrientInput(raw),
    );
    rememberDensity(nextPer100);
    const g = resolveItemGrams(item!);
    if (g > 0) {
      updateMealItem(mealId!, itemId!, nutrientsFromPer100(nextPer100, g));
    }
  }

  function commitNutrientDraft(isPer100: boolean) {
    if (!nutrientDraft) return;
    if (isPer100) {
      patchPer100(nutrientDraft.field, nutrientDraft.value);
    } else {
      patchNumber(nutrientDraft.field, nutrientDraft.value);
    }
    setNutrientDraft(null);
  }

  function applyGrams(raw: string) {
    const newGrams = sanitizeGrams(Number(raw.replace(',', '.')));
    const density = densityRef.current ?? ZERO_DENSITY;

    if (newGrams === 0) {
      updateMealItem(mealId!, itemId!, {
        grams: 0,
        calories: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        fiber: 0,
      });
      return;
    }

    updateMealItem(mealId!, itemId!, {
      grams: newGrams,
      ...nutrientsFromPer100(density, newGrams),
    });
  }

  function handleGramsChange(raw: string) {
    setGramsDraft(raw);
    applyGrams(raw);
  }

  function handleConfirmItemDelete() {
    const deleted = confirmItemDelete();
    if (deleted) {
      toast.success('Ингредиент удалён');
      navigate(-1);
    }
  }

  function handleBack() {
    navigate(-1);
  }

  function handleToggleSaved() {
    if (!item) return;
    const res = toggleSaveItem(item);
    if (res === 'added') {
      toast.success('Ингредиент сохранён');
    } else if (res === 'removed') {
      toast.success('Убрано из сохранённых');
    } else {
      toast.error('Достигнут лимит сохранённых ингредиентов (100)');
    }
  }

  function handleReplaceWithSaved(saved: SavedIngredient) {
    if (!mealId || !itemId) return;
    replaceMealItem(mealId, itemId, savedIngredientToFoodItem(saved));
    queueDiarySync({ mode: 'upsert', mealIds: [mealId] });
    rememberDensity(saved.per100g);
    setGramsDraft(null);
    toast.success('Ингредиент заменён');
  }

  return (
    <>
      <SubpageShell
        title="Ингредиент"
        onBack={handleBack}
        mainClassName="space-y-4"
        actions={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleToggleSaved}
            aria-label={
              isItemSaved ? 'Убрать из сохранённых' : 'Сохранить ингредиент'
            }
          >
            <Star
              className={
                isItemSaved
                  ? 'h-5 w-5 fill-current text-amber-500'
                  : 'h-5 w-5 text-muted-foreground'
              }
            />
          </Button>
        }
      >
        <div className="space-y-2">
          <p className="text-base font-semibold text-foreground">{item.name}</p>
          <label className="block space-y-1">
            <span className="block text-xs text-muted-foreground">Граммы</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              aria-label="Граммы"
              className={cn(inputClassName, 'text-center tabular-nums max-w-[8rem]')}
              value={gramsDraft ?? formatItemGrams(grams)}
              onFocus={() => setGramsDraft(formatItemGrams(grams))}
              onChange={(e) => handleGramsChange(e.target.value)}
              onBlur={() => setGramsDraft(null)}
            />
          </label>
        </div>

        <section className="space-y-3">
          <div
            role="tablist"
            aria-label="Режим ввода КБЖУ"
            className="grid grid-cols-2 rounded-lg border border-input bg-muted/40 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={nutrientMode === 'per100'}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                nutrientMode === 'per100'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={() => {
                setNutrientDraft(null);
                setNutrientMode('per100');
              }}
            >
              На 100 г
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={nutrientMode === 'portion'}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                nutrientMode === 'portion'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={() => {
                setNutrientDraft(null);
                setNutrientMode('portion');
              }}
            >
              На порцию
            </button>
          </div>

          <div
            role="tabpanel"
            className="grid grid-cols-2 gap-3"
            aria-label={
              nutrientMode === 'per100' ? 'КБЖУ на 100 г' : 'КБЖУ на порцию'
            }
          >
            {MACRO_FIELDS.map((macro) => {
              const isPer100 = nutrientMode === 'per100';
              const value = isPer100
                ? per100[macro.field]
                : macro.field === 'fiber'
                  ? (item.fiber ?? 0)
                  : item[macro.field];
              return (
                <label key={macro.field} className="min-w-0 space-y-1">
                  <span className="block text-xs text-muted-foreground">
                    {macro.label}
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step={0.1}
                    aria-label={
                      isPer100
                        ? `${macro.ariaLabel} на 100 г`
                        : macro.ariaLabel
                    }
                    className={cn(inputClassName, 'text-center tabular-nums')}
                    value={
                      nutrientDraft?.field === macro.field
                        ? nutrientDraft.value
                        : formatItemGrams(value)
                    }
                    onFocus={() =>
                      setNutrientDraft({
                        field: macro.field,
                        value: formatItemGrams(value),
                      })
                    }
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (nutrientDraft?.field === macro.field) {
                        setNutrientDraft({ field: macro.field, value: raw });
                      } else if (isPer100) {
                        patchPer100(macro.field, raw);
                      } else {
                        patchNumber(macro.field, raw);
                      }
                    }}
                    onBlur={() => commitNutrientDraft(isPer100)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                  />
                </label>
              );
            })}
          </div>
        </section>

        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={() => setReplaceSheetOpen(true)}
        >
          <ArrowLeftRight className="h-4 w-4 mr-2" />
          Заменить на сохранённый
        </Button>

        <Button
          variant="destructive"
          className="w-full"
          onClick={() => openItemDelete(mealId, itemId)}
        >
          <Trash2 className="h-4 w-4 mr-2" />
          Удалить ингредиент
        </Button>
      </SubpageShell>

      <SavedIngredientsPickerSheet
        open={replaceSheetOpen}
        mode="replace"
        onClose={() => setReplaceSheetOpen(false)}
        onSelect={handleReplaceWithSaved}
      />

      <DeleteItemConfirmSheet
        open={isItemDeleteOpen}
        onClose={closeItemDelete}
        onConfirm={handleConfirmItemDelete}
      />
    </>
  );
}
