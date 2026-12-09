import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { sanitizeGrams, sanitizeNutrient } from '@/entities/meal';
import { Button } from '@/shared/ui';
import {
  defaultBarcodeGrams,
  normalizeBarcode,
} from '../api/fetchProductByBarcode';
import {
  useCustomBarcodesStore,
  type CustomBarcodeProduct,
} from '../model/useCustomBarcodesStore';

export interface CustomBarcodeFormProps {
  code: string;
  initialProduct?: CustomBarcodeProduct | null;
  onSaved: (product: CustomBarcodeProduct) => void;
  onCancel: () => void;
  onDeleted?: () => void;
}

function parseNonNeg(raw: string): number | null {
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed) return 0;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return null;
  return sanitizeNutrient(n);
}

function parseRequiredCalories(raw: string): number | null {
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed) return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return null;
  return sanitizeNutrient(n);
}

export function CustomBarcodeForm({
  code,
  initialProduct = null,
  onSaved,
  onCancel,
  onDeleted,
}: CustomBarcodeFormProps) {
  const queryClient = useQueryClient();
  const upsertProduct = useCustomBarcodesStore((s) => s.upsertProduct);
  const removeProduct = useCustomBarcodesStore((s) => s.removeProduct);
  const normalizedCode = normalizeBarcode(code);

  const [name, setName] = useState(initialProduct?.name ?? '');
  const [brands, setBrands] = useState(initialProduct?.brands ?? '');
  const [servingGrams, setServingGrams] = useState(() =>
    String(initialProduct ? defaultBarcodeGrams(initialProduct) : 100),
  );
  const [calories, setCalories] = useState(() =>
    initialProduct ? String(initialProduct.per100g.calories) : '',
  );
  const [protein, setProtein] = useState(() =>
    initialProduct ? String(initialProduct.per100g.protein) : '0',
  );
  const [fat, setFat] = useState(() =>
    initialProduct ? String(initialProduct.per100g.fat) : '0',
  );
  const [carbs, setCarbs] = useState(() =>
    initialProduct ? String(initialProduct.per100g.carbs) : '0',
  );
  const [fiber, setFiber] = useState(() =>
    initialProduct ? String(initialProduct.per100g.fiber) : '0',
  );

  const parsedCal = parseRequiredCalories(calories);
  const parsedProtein = parseNonNeg(protein);
  const parsedFat = parseNonNeg(fat);
  const parsedCarbs = parseNonNeg(carbs);
  const parsedFiber = parseNonNeg(fiber);
  const parsedServingRaw = Number(servingGrams.trim().replace(',', '.'));
  const parsedServing =
    Number.isFinite(parsedServingRaw) && parsedServingRaw > 0
      ? sanitizeGrams(parsedServingRaw)
      : 0;

  const canSubmit =
    name.trim().length > 0 &&
    parsedCal !== null &&
    parsedProtein !== null &&
    parsedFat !== null &&
    parsedCarbs !== null &&
    parsedFiber !== null &&
    parsedServing > 0;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit || parsedCal === null) return;

    const saved = upsertProduct({
      code: normalizedCode,
      name: name.trim(),
      brands: brands.trim() || undefined,
      servingSize: `${parsedServing} г`,
      per100g: {
        calories: parsedCal,
        protein: parsedProtein ?? 0,
        fat: parsedFat ?? 0,
        carbs: parsedCarbs ?? 0,
        fiber: parsedFiber ?? 0,
      },
    });
    queryClient.setQueryData(['openfoodfacts', 'product', normalizedCode], saved);
    onSaved(saved);
  }

  function handleDelete() {
    removeProduct(normalizedCode);
    queryClient.removeQueries({
      queryKey: ['openfoodfacts', 'product', normalizedCode],
    });
    onDeleted?.();
  }

  const inputClass =
    'w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <form onSubmit={handleSubmit} className="flex min-h-full flex-1 flex-col gap-4">
      <div className="flex items-center justify-between rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        <span>Штрихкод</span>
        <span className="font-mono font-medium text-foreground">
          {normalizedCode}
        </span>
      </div>

      <label className="block space-y-1">
        <span className="text-sm font-medium text-foreground">Название</span>
        <input
          type="text"
          required
          maxLength={120}
          placeholder="Напр.: Творог 5%"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
          autoFocus
        />
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className="text-sm font-medium text-foreground">
            Бренд (необяз.)
          </span>
          <input
            type="text"
            maxLength={80}
            placeholder="Напр.: Простоквашино"
            value={brands}
            onChange={(e) => setBrands(e.target.value)}
            className={inputClass}
          />
        </label>

        <label className="block space-y-1">
          <span className="text-sm font-medium text-foreground">
            Порция, г
          </span>
          <input
            type="number"
            inputMode="decimal"
            min={1}
            step={0.1}
            value={servingGrams}
            onChange={(e) => setServingGrams(e.target.value)}
            className={inputClass}
          />
        </label>
      </div>

      <div className="space-y-2 rounded-xl border border-border p-3">
        <p className="text-xs font-medium text-muted-foreground">
          КБЖУ на 100 г
        </p>
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">Калории, ккал</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step={0.1}
              required
              placeholder="0"
              value={calories}
              onChange={(e) => setCalories(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">Белки, г</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step={0.1}
              value={protein}
              onChange={(e) => setProtein(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">Жиры, г</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step={0.1}
              value={fat}
              onChange={(e) => setFat(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">Углеводы, г</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step={0.1}
              value={carbs}
              onChange={(e) => setCarbs(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="col-span-2 block space-y-1">
            <span className="text-xs text-muted-foreground">Клетчатка, г</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step={0.1}
              value={fiber}
              onChange={(e) => setFiber(e.target.value)}
              className={inputClass}
            />
          </label>
        </div>
      </div>

      {initialProduct && onDeleted && (
        <Button
          type="button"
          variant="destructive"
          className="w-full"
          onClick={handleDelete}
        >
          <Trash2 className="mr-2 h-4 w-4" />
          Удалить локальный продукт
        </Button>
      )}

      <div className="mt-auto flex gap-3 pt-2">
        <Button
          type="button"
          variant="outline"
          className="flex-1"
          onClick={onCancel}
        >
          Отмена
        </Button>
        <Button
          type="submit"
          disabled={!canSubmit}
          className="flex-1 bg-emerald-600 text-white hover:bg-emerald-700"
        >
          Сохранить
        </Button>
      </div>
    </form>
  );
}
