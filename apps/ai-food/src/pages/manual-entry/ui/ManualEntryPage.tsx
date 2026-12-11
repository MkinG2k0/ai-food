import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ImagePlus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  formatItemGrams,
  parseNutrientInput,
  recalculateNutrientsOnEdit,
  type NutrientKey,
} from '@/entities/meal';
import {
  ManualCompositionDraft,
  useSaveManualMeal,
  type ManualCompositionDraftItem,
} from '@/features/manual-entry';
import { Button, SubpageShell } from '@/shared/ui';
import { cn } from '@/shared/lib';

const inputClassName = cn(
  'w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm',
  'ring-offset-background placeholder:text-muted-foreground',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
  'disabled:cursor-not-allowed disabled:opacity-60',
);

function parseGrams(raw: string): number {
  const n = Number(raw.replace(',', '.'));
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, n);
}

export function ManualEntryPage() {
  const navigate = useNavigate();
  const saveManualMeal = useSaveManualMeal();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [calories, setCalories] = useState(0);
  const [protein, setProtein] = useState(0);
  const [carbs, setCarbs] = useState(0);
  const [fat, setFat] = useState(0);
  const [fiber, setFiber] = useState(0);
  const [grams, setGrams] = useState(100);
  const [nutrientDraft, setNutrientDraft] = useState<{
    field: NutrientKey;
    value: string;
  } | null>(null);
  const [composition, setComposition] = useState<ManualCompositionDraftItem[]>([]);
  const [image, setImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const compositionTotals = useMemo(() => {
    return composition.reduce(
      (acc, item) => ({
        calories: acc.calories + (item.calories || 0),
        protein: acc.protein + (item.protein || 0),
        carbs: acc.carbs + (item.carbs || 0),
        fat: acc.fat + (item.fat || 0),
        fiber: acc.fiber + (item.fiber || 0),
        grams: acc.grams + (item.grams || 0),
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, grams: 0 },
    );
  }, [composition]);

  const compositionActive = composition.length > 0;
  const displayCalories = compositionActive ? compositionTotals.calories : calories;
  const displayProtein = compositionActive ? compositionTotals.protein : protein;
  const displayCarbs = compositionActive ? compositionTotals.carbs : carbs;
  const displayFat = compositionActive ? compositionTotals.fat : fat;
  const displayFiber = compositionActive ? compositionTotals.fiber : fiber;
  const displayGrams = compositionActive ? compositionTotals.grams : grams;

  const compositionValid =
    !compositionActive ||
    composition.every((item) => item.name.trim() && item.calories > 0);

  const canSave =
    name.trim().length > 0 &&
    compositionValid &&
    (compositionActive ? true : calories > 0) &&
    !saving;

  const handlePickPhoto = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    if (!file) return;
    setImage(file);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    e.currentTarget.value = '';
  };

  const handleRemovePhoto = () => {
    setImage(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  };

  const applyNutrient = (field: NutrientKey, raw: string) => {
    const next = recalculateNutrientsOnEdit(
      { calories, protein, carbs, fat, fiber },
      field,
      parseNutrientInput(raw),
    );
    setCalories(next.calories);
    setProtein(next.protein);
    setCarbs(next.carbs);
    setFat(next.fat);
    setFiber(next.fiber);
  };

  const commitNutrientDraft = () => {
    if (!nutrientDraft) return;
    applyNutrient(nutrientDraft.field, nutrientDraft.value);
    setNutrientDraft(null);
  };

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const mealId = await saveManualMeal({
        name,
        calories: compositionActive ? compositionTotals.calories : calories,
        protein: compositionActive ? compositionTotals.protein : protein,
        carbs: compositionActive ? compositionTotals.carbs : carbs,
        fat: compositionActive ? compositionTotals.fat : fat,
        fiber: compositionActive ? compositionTotals.fiber : fiber,
        grams: compositionActive ? compositionTotals.grams : grams,
        composition,
        image,
      });
      if (!mealId) return;
      navigate(`/meal/${mealId}`, { replace: true });
    } catch {
      toast.error(image ? 'Не удалось сохранить фото' : 'Не удалось сохранить приём');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SubpageShell
      title="Вручную"
      onBack={() => navigate(-1)}
      mainClassName="space-y-6 pb-28"
      footer={
        <div className="sticky bottom-0 border-t border-border/70 bg-background px-4 py-4">
          <Button
            type="button"
            className="w-full bg-emerald-600 text-white hover:bg-emerald-700"
            disabled={!canSave}
            onClick={() => void handleSave()}
          >
            {saving ? 'Сохранение…' : 'Сохранить'}
          </Button>
        </div>
      }
    >
      <section className="space-y-3">
          <h2 className="text-sm font-medium text-foreground">Фото</h2>
          {previewUrl ? (
            <div className="relative">
              <img
                src={previewUrl}
                alt="Фото блюда"
                className="h-48 w-full rounded-xl object-cover"
              />
              <div className="mt-2 flex gap-2">
                <Button type="button" variant="outline" onClick={handlePickPhoto}>
                  Заменить
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleRemovePhoto}
                  className="gap-1 text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                  Убрать
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="h-12 w-full justify-start gap-3"
              onClick={handlePickPhoto}
            >
              <ImagePlus className="h-5 w-5 text-emerald-600" />
              Добавить фото
            </Button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Выбор фото"
          />
        </section>

        <section className="space-y-2">
          <label className="text-sm font-medium text-foreground" htmlFor="manual-name">
            Название
          </label>
          <input
            id="manual-name"
            className={inputClassName}
            placeholder="Напр.: овсянка с ягодами"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-medium text-foreground">КБЖУ</h2>
          {compositionActive ? (
            <p className="text-xs text-muted-foreground">
              Считается из состава
            </p>
          ) : null}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {(
              [
                ['calories', 'Ккал', displayCalories],
                ['protein', 'Белки', displayProtein],
                ['carbs', 'Углеводы', displayCarbs],
                ['fat', 'Жиры', displayFat],
                ['fiber', 'Клетчатка', displayFiber],
              ] as const
            ).map(([key, label, value]) => (
              <label key={key} className="space-y-1">
                <span className="text-xs text-muted-foreground">{label}</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={0.1}
                  readOnly={compositionActive}
                  disabled={compositionActive}
                  className={inputClassName}
                  value={
                    !compositionActive && nutrientDraft?.field === key
                      ? nutrientDraft.value
                      : value || ''
                  }
                  onFocus={() => {
                    if (!compositionActive) {
                      setNutrientDraft({
                        field: key,
                        value: value ? formatItemGrams(value) : '',
                      });
                    }
                  }}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (nutrientDraft?.field === key) {
                      setNutrientDraft({ field: key, value: raw });
                    } else {
                      applyNutrient(key, raw);
                    }
                  }}
                  onBlur={commitNutrientDraft}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                  aria-label={label}
                />
              </label>
            ))}
            <label className="space-y-1">
              <span className="text-xs text-muted-foreground">Граммы</span>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step={0.1}
                readOnly={compositionActive}
                disabled={compositionActive}
                className={inputClassName}
                value={displayGrams || ''}
                onChange={(e) => setGrams(parseGrams(e.target.value))}
                aria-label="Граммы"
              />
            </label>
          </div>
        </section>

        <ManualCompositionDraft items={composition} onChange={setComposition} />
    </SubpageShell>
  );
}
