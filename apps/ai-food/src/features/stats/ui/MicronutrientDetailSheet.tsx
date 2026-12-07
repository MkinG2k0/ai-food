import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronRight, Plus, Utensils } from 'lucide-react';
import type {
  Meal,
  MicronutrientEstimate,
  MicronutrientId,
} from '@ai-food/shared-types';
import { MICRONUTRIENT_UNITS } from '@ai-food/shared-types';
import {
  formatMicronutrientUnit,
  getMicronutrientInfo,
  getMicronutrientStatus,
  isVitaminMicronutrient,
  MICRONUTRIENT_LABELS,
} from '@/entities/nutrition';
import {
  mealDisplayName,
  mealFoodTypeUi,
  useMealImageState,
} from '@/entities/meal';
import { cn } from '@/shared/lib';
import { BottomSheet, Button } from '@/shared/ui';
import {
  parseMicronutrientAmountDraft,
} from '../model/buildMicronutrientMeal';
import { getRecentMealsWithMicronutrient } from '../model/getRecentMealsWithMicronutrient';
import {
  formatInputUnitLabel,
  inputUnitsFor,
  readStoredInputUnit,
  toCanonicalMicronutrientAmount,
  writeStoredInputUnit,
  type MicronutrientInputUnit,
} from '../model/micronutrientInputUnits';
import { useAddMicronutrientMeal } from '../model/useAddMicronutrientMeal';

/** Same scale as WeeklyMicronutrientsChart rows */
const PROGRESS_CAP = 1.5;
const NORM_MARKER_PCT = (1 / PROGRESS_CAP) * 100;

export interface MicronutrientDetailSheetProps {
  open: boolean;
  onClose: () => void;
  nutrientId: MicronutrientId | null;
  meals: Meal[];
  dailyAvg?: number | null;
  norm?: MicronutrientEstimate | null;
}

function formatAmount(amount: number): string {
  if (amount === 0) return '0';
  if (amount >= 100) return String(Math.round(amount));
  if (Number.isInteger(amount)) return String(amount);
  return amount < 10
    ? amount.toFixed(1).replace(/\.0$/, '')
    : String(Math.round(amount * 10) / 10);
}

function formatMealWhen(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusPillClass(band: ReturnType<typeof getMicronutrientStatus>['band']): string {
  switch (band) {
    case 'severe_deficit':
      return 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300';
    case 'below_norm':
      return 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300';
    case 'optimal':
      return 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300';
    case 'surplus':
      return 'bg-violet-50 text-violet-800 dark:bg-violet-950/50 dark:text-violet-300';
    default:
      return 'bg-muted text-muted-foreground';
  }
}

function progressWidthPct(dailyAvg: number, normAmount: number): number {
  if (normAmount <= 0) return 0;
  const ratio = Math.min(dailyAvg / normAmount, PROGRESS_CAP);
  return Math.max(0, (ratio / PROGRESS_CAP) * 100);
}

function RecentMealRow({
  meal,
  amountLabel,
  onOpen,
}: {
  meal: Meal;
  amountLabel: string;
  onOpen: () => void;
}) {
  const {
    src: imageSrc,
    loading: imageLoading,
    onError: handleImageError,
  } = useMealImageState(meal.imageUri);
  const showPhoto = Boolean(imageSrc);
  const foodTypeUi =
    !showPhoto && !imageLoading ? mealFoodTypeUi(meal.foodType) : undefined;
  const FoodTypeIcon = foodTypeUi?.Icon;
  const title = mealDisplayName(meal);

  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-3 rounded-xl px-1 py-2 text-left transition-colors hover:bg-muted/60 active:bg-muted"
      >
        <div
          className={cn(
            'flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted',
            foodTypeUi?.tileClass,
          )}
        >
          {showPhoto ? (
            <img
              src={imageSrc!}
              alt=""
              className="size-full object-cover"
              onError={handleImageError}
            />
          ) : imageLoading ? null : foodTypeUi && FoodTypeIcon ? (
            <FoodTypeIcon
              className={cn('size-5', foodTypeUi.iconClass)}
              aria-hidden
            />
          ) : (
            <Utensils className="size-4 text-muted-foreground" aria-hidden />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{title}</p>
          <p className="text-xs text-muted-foreground">
            {formatMealWhen(meal.timestamp)}
            <span className="mx-1.5 text-border">·</span>
            <span className="tabular-nums">{amountLabel}</span>
          </p>
        </div>
        <ChevronRight
          className="size-4 shrink-0 text-muted-foreground/70"
          aria-hidden
        />
      </button>
    </li>
  );
}

export function MicronutrientDetailSheet({
  open,
  onClose,
  nutrientId,
  meals,
  dailyAvg,
  norm,
}: MicronutrientDetailSheetProps) {
  const navigate = useNavigate();
  const addMicronutrientMeal = useAddMicronutrientMeal();
  const [amountText, setAmountText] = useState('');
  const [inputUnit, setInputUnit] = useState<MicronutrientInputUnit>(() =>
    nutrientId ? readStoredInputUnit(nutrientId) : 'µg',
  );

  useEffect(() => {
    if (!open) setAmountText('');
  }, [open]);

  useEffect(() => {
    setAmountText('');
    if (nutrientId) {
      setInputUnit(readStoredInputUnit(nutrientId));
    }
  }, [nutrientId]);

  if (!nutrientId) return null;

  const info = getMicronutrientInfo(nutrientId);
  const label = MICRONUTRIENT_LABELS[nutrientId];
  const unit = norm?.unit ?? MICRONUTRIENT_UNITS[nutrientId];
  const unitLabel = formatMicronutrientUnit(unit);
  const unitOptions = inputUnitsFor(nutrientId);
  const recent = getRecentMealsWithMicronutrient(meals, nutrientId, 3);
  const normAmount = norm?.amount ?? 0;
  const hasProgress = dailyAvg != null && dailyAvg > 0 && normAmount > 0;
  const ratio = hasProgress ? dailyAvg / normAmount : null;
  const status = getMicronutrientStatus(ratio);
  const widthPct = hasProgress ? progressWidthPct(dailyAvg, normAmount) : 0;
  const pctLabel = ratio != null ? Math.round(ratio * 100) : null;
  const parsedAmount = parseMicronutrientAmountDraft(amountText);
  const canonicalAmount =
    parsedAmount != null
      ? toCanonicalMicronutrientAmount(parsedAmount, inputUnit, nutrientId)
      : null;
  const addButtonLabel = isVitaminMicronutrient(nutrientId)
    ? 'Добавить витамины'
    : 'Добавить минерал';

  function openMeal(mealId: string) {
    onClose();
    navigate(`/meal/${mealId}`);
  }

  function handleInputUnitChange(next: MicronutrientInputUnit) {
    if (!nutrientId) return;
    setInputUnit(next);
    writeStoredInputUnit(nutrientId, next);
  }

  function handleSubmitAmount() {
    if (canonicalAmount == null || !nutrientId) return;
    const draft = parseMicronutrientAmountDraft(amountText);
    const displayName =
      draft != null && inputUnit !== unit
        ? `${label} ${formatAmount(draft)} ${formatInputUnitLabel(inputUnit)}`
        : undefined;
    const id = addMicronutrientMeal(nutrientId, canonicalAmount, {
      unit,
      displayName,
    });
    if (!id) return;
    setAmountText('');
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      className="max-h-[85dvh] pb-[max(2rem,calc(env(safe-area-inset-bottom)+1.25rem))]"
    >
      <div
        className="flex max-h-[calc(85dvh-3rem)] flex-col gap-5 overflow-y-auto overscroll-contain"
        data-testid="micronutrient-detail-sheet"
      >
        <header className="space-y-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <h2 className="truncate text-lg font-semibold text-foreground">
                  {label}
                </h2>
                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none ${statusPillClass(status.band)}`}
                >
                  {status.labelRu}
                </span>
              </div>
              <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                {pctLabel != null ? `${pctLabel}%` : '—'}
              </span>
            </div>

            <div className="relative h-2.5 overflow-hidden rounded-full bg-muted">
              {normAmount > 0 ? (
                <div
                  className="pointer-events-none absolute inset-y-0 bg-emerald-500/10"
                  style={{
                    left: `${(0.8 / PROGRESS_CAP) * 100}%`,
                    width: `${(0.4 / PROGRESS_CAP) * 100}%`,
                  }}
                  aria-hidden
                />
              ) : null}
              {widthPct > 0 ? (
                <div
                  className={`relative z-[1] h-full rounded-full ${status.barClass}`}
                  style={{ width: `${widthPct}%` }}
                />
              ) : null}
              {normAmount > 0 ? (
                <div
                  className="pointer-events-none absolute inset-y-0 z-[2] w-px bg-foreground/35"
                  style={{ left: `${NORM_MARKER_PCT}%` }}
                  aria-hidden
                  title="Дневная норма"
                />
              ) : null}
            </div>

            {hasProgress ? (
              <p className="text-[10px] tabular-nums text-muted-foreground">
                {formatAmount(dailyAvg)} / {formatAmount(normAmount)} {unitLabel}
              </p>
            ) : null}
          </div>

          <p className="text-sm leading-relaxed text-foreground/90">
            {info.summary}
          </p>
        </header>

        <section className="space-y-1.5">
          <h3 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            За что отвечает
          </h3>
          <p className="text-sm leading-relaxed text-foreground/90">
            {info.functions}
          </p>
        </section>

        <section className="space-y-1.5">
          <h3 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Где содержится
          </h3>
          <p className="text-sm leading-relaxed text-foreground/90">
            {info.sources}
          </p>
        </section>

        <section className="space-y-2">
          <h3 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Последние блюда
          </h3>

          <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2">
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmitAmount();
                }
              }}
              placeholder="0"
              aria-label={`Количество, ${formatInputUnitLabel(inputUnit)}`}
              className="min-w-0 flex-1 bg-transparent text-base font-semibold tabular-nums text-foreground outline-none placeholder:text-muted-foreground/50"
            />
            <div className="relative shrink-0">
              <select
                value={inputUnit}
                onChange={(e) =>
                  handleInputUnitChange(
                    e.target.value as MicronutrientInputUnit,
                  )
                }
                aria-label="Единица измерения"
                className="appearance-none rounded-md bg-transparent py-1 pl-1.5 pr-6 text-sm text-muted-foreground outline-none"
              >
                {unitOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {formatInputUnitLabel(opt)}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-0 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground/70"
                aria-hidden
              />
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            className="w-full justify-center gap-1.5"
            disabled={canonicalAmount == null}
            onClick={handleSubmitAmount}
          >
            <Plus className="size-4" aria-hidden />
            {addButtonLabel}
          </Button>

          {recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              За последний месяц нет приёмов с оценкой этого нутриента
            </p>
          ) : (
            <ul className="divide-y divide-border/60" role="list">
              {recent.map(({ meal, amount, unit: mealUnit }) => (
                <RecentMealRow
                  key={meal.id}
                  meal={meal}
                  amountLabel={`${formatAmount(amount)} ${formatMicronutrientUnit(mealUnit)}`}
                  onOpen={() => openMeal(meal.id)}
                />
              ))}
            </ul>
          )}
        </section>

        <p className="text-[11px] text-muted-foreground">
          Оценка по фото, не медицинская рекомендация
        </p>
      </div>
    </BottomSheet>
  );
}
