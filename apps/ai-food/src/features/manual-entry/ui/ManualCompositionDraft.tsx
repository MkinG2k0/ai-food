import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  formatItemGrams,
  parseNutrientInput,
  recalculateNutrientsOnEdit,
  type NutrientKey,
} from '@/entities/meal';
import { Button } from '@/shared/ui';
import { cn, generateUuid } from '@/shared/lib';
import type { ManualCompositionDraftItem } from '../model/buildManualMeal';

const inputClassName = cn(
  'w-full rounded-md border border-input bg-background px-2 py-1 text-sm',
  'ring-offset-background placeholder:text-muted-foreground',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
);

export interface ManualCompositionDraftProps {
  items: ManualCompositionDraftItem[];
  onChange: (items: ManualCompositionDraftItem[]) => void;
}

function emptyItem(): ManualCompositionDraftItem {
  return {
    id: generateUuid(),
    name: '',
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    fiber: 0,
    grams: 100,
  };
}

function patchItem(
  items: ManualCompositionDraftItem[],
  id: string,
  patch: Partial<ManualCompositionDraftItem>,
): ManualCompositionDraftItem[] {
  return items.map((item) => (item.id === id ? { ...item, ...patch } : item));
}

function parseNum(raw: string): number {
  const n = Number(raw.replace(',', '.'));
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, n);
}

export function ManualCompositionDraft({
  items,
  onChange,
}: ManualCompositionDraftProps) {
  const [nutrientDraft, setNutrientDraft] = useState<{
    itemId: string;
    field: NutrientKey;
    value: string;
  } | null>(null);

  const handleAdd = () => {
    onChange([...items, emptyItem()]);
  };

  const handleRemove = (id: string) => {
    if (nutrientDraft?.itemId === id) setNutrientDraft(null);
    onChange(items.filter((item) => item.id !== id));
  };

  const applyItemNutrient = (
    item: ManualCompositionDraftItem,
    field: NutrientKey,
    raw: string,
  ) => {
    const next = recalculateNutrientsOnEdit(
      {
        calories: item.calories,
        protein: item.protein,
        carbs: item.carbs,
        fat: item.fat,
        fiber: item.fiber,
      },
      field,
      parseNutrientInput(raw),
    );
    onChange(patchItem(items, item.id, next));
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-foreground">Состав</h2>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1"
          onClick={handleAdd}
        >
          <Plus className="h-4 w-4" />
          Добавить
        </Button>
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Можно сохранить без состава — или добавить ингредиенты. Итог КБЖУ
          тогда станет суммой позиций.
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li
              key={item.id}
              className="space-y-2 rounded-lg border border-border p-3"
            >
              <div className="flex items-start gap-2">
                <input
                  className={inputClassName}
                  placeholder="Название"
                  value={item.name}
                  onChange={(e) =>
                    onChange(patchItem(items, item.id, { name: e.target.value }))
                  }
                  aria-label="Название позиции состава"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => handleRemove(item.id)}
                  aria-label="Удалить позицию"
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {(
                  [
                    ['calories', 'Ккал'],
                    ['protein', 'Б'],
                    ['carbs', 'У'],
                    ['fat', 'Ж'],
                    ['grams', 'г'],
                  ] as const
                ).map(([field, label]) => (
                  <label key={field} className="space-y-1">
                    <span className="text-xs text-muted-foreground">{label}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step={0.1}
                      className={inputClassName}
                      value={
                        field !== 'grams' &&
                        nutrientDraft?.itemId === item.id &&
                        nutrientDraft.field === field
                          ? nutrientDraft.value
                          : item[field] || ''
                      }
                      onFocus={() => {
                        if (field !== 'grams') {
                          setNutrientDraft({
                            itemId: item.id,
                            field,
                            value: item[field] ? formatItemGrams(item[field]) : '',
                          });
                        }
                      }}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (field === 'grams') {
                          onChange(
                            patchItem(items, item.id, {
                              grams: parseNum(raw),
                            }),
                          );
                        } else if (
                          nutrientDraft?.itemId === item.id &&
                          nutrientDraft.field === field
                        ) {
                          setNutrientDraft({
                            itemId: item.id,
                            field,
                            value: raw,
                          });
                        } else {
                          applyItemNutrient(item, field, raw);
                        }
                      }}
                      onBlur={() => {
                        if (
                          field !== 'grams' &&
                          nutrientDraft?.itemId === item.id &&
                          nutrientDraft.field === field
                        ) {
                          applyItemNutrient(item, field, nutrientDraft.value);
                          setNutrientDraft(null);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && field !== 'grams') {
                          e.preventDefault();
                          (e.target as HTMLInputElement).blur();
                        }
                      }}
                      aria-label={`${label} позиции`}
                    />
                  </label>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
