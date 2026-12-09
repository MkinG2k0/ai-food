import { useEffect, useMemo, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import {
  FoodMacrosBadges,
  formatItemGrams,
  nutrientsFromPer100,
} from '@/entities/meal';
import { BottomSheet, Button } from '@/shared/ui';
import type { SavedIngredient } from '../model/savedIngredient';
import { useSavedIngredientsStore } from '../model/useSavedIngredientsStore';

export interface SavedIngredientsPickerSheetProps {
  open: boolean;
  mode: 'replace' | 'add';
  onClose: () => void;
  onSelect: (ingredient: SavedIngredient) => void;
}

export function SavedIngredientsPickerSheet({
  open,
  mode,
  onClose,
  onSelect,
}: SavedIngredientsPickerSheetProps) {
  const ingredients = useSavedIngredientsStore((s) => s.ingredients);
  const removeIngredient = useSavedIngredientsStore((s) => s.removeIngredient);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ingredients;
    return ingredients.filter((ing) => ing.name.toLowerCase().includes(q));
  }, [ingredients, query]);

  return (
    <BottomSheet open={open} onClose={onClose}>
      <div className="w-full space-y-4 px-2 py-2">
        <h2 className="text-lg font-semibold text-foreground">
          {mode === 'replace'
            ? 'Заменить на сохранённый'
            : 'Добавить сохранённый'}
        </h2>

        {ingredients.length > 0 && (
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск ингредиента…"
              aria-label="Поиск сохранённого ингредиента"
              className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        )}

        {ingredients.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Пока нет сохранённых ингредиентов. Сохраните любой ингредиент на
            экране его редактирования, нажав звёздочку.
          </p>
        ) : filtered.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Ничего не найдено
          </p>
        ) : (
          <ul className="max-h-80 space-y-2 overflow-y-auto pr-0.5">
            {filtered.map((ing) => {
              const macros = nutrientsFromPer100(ing.per100g, ing.defaultGrams);
              return (
                <li key={ing.id}>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      onSelect(ing);
                      onClose();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelect(ing);
                        onClose();
                      }
                    }}
                    className="flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-card p-3 transition-colors hover:bg-muted/50"
                    aria-label={`Выбрать ${ing.name}`}
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-foreground">
                          {ing.name}
                        </span>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                          {formatItemGrams(ing.defaultGrams)} г
                        </span>
                      </div>
                      <FoodMacrosBadges
                        density="compact"
                        calories={macros.calories}
                        protein={macros.protein}
                        fat={macros.fat}
                        carbs={macros.carbs}
                        fiber={macros.fiber}
                      />
                    </div>
                    <button
                      type="button"
                      aria-label={`Удалить ${ing.name} из сохранённых`}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeIngredient(ing.id);
                      }}
                      className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <Button variant="outline" className="w-full" onClick={onClose}>
          Закрыть
        </Button>
      </div>
    </BottomSheet>
  );
}
