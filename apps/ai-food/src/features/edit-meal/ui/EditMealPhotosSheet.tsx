import { useRef, useState, type ChangeEvent } from 'react';
import { ImagePlus, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useDiaryStore, type MealImagesResult } from '@/entities/meal';
import { queueDiarySync } from '@/features/diary-sync';
import { saveMealImage } from '@/shared/lib';
import { BottomSheet, Button } from '@/shared/ui';

export const MAX_MEAL_PHOTOS = 5;

export interface EditMealPhotosSheetProps {
  open: boolean;
  onClose: () => void;
  mealId: string;
  imageUris: string[];
  images: MealImagesResult;
}

export function EditMealPhotosSheet({
  open,
  onClose,
  mealId,
  imageUris,
  images,
}: EditMealPhotosSheetProps) {
  const updateMeal = useDiaryStore((s) => s.updateMeal);
  const addInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceIndexRef = useRef<number | null>(null);
  const [saving, setSaving] = useState(false);

  function commitUris(nextUris: string[]) {
    updateMeal(mealId, {
      imageUri: nextUris[0],
      imageUris: nextUris.length > 0 ? nextUris : undefined,
    });
    queueDiarySync({ mode: 'upsert', mealIds: [mealId] });
  }

  async function handleAddFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.currentTarget.files ?? []);
    e.currentTarget.value = '';
    if (files.length === 0) return;

    const remaining = Math.max(0, MAX_MEAL_PHOTOS - imageUris.length);
    const slice = files.slice(0, remaining);
    if (files.length > remaining) {
      toast.message(`Максимум ${MAX_MEAL_PHOTOS} фото на приём пищи`);
    }
    if (slice.length === 0) return;

    setSaving(true);
    try {
      const added: string[] = [];
      for (const file of slice) {
        added.push(await saveMealImage(file));
      }
      commitUris([...imageUris, ...added]);
      toast.success(added.length > 1 ? 'Фото добавлены' : 'Фото добавлено');
    } catch {
      toast.error('Не удалось сохранить фото');
    } finally {
      setSaving(false);
    }
  }

  function startReplace(index: number) {
    replaceIndexRef.current = index;
    replaceInputRef.current?.click();
  }

  async function handleReplaceFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    const idx = replaceIndexRef.current;
    replaceIndexRef.current = null;
    if (!file || idx === null || idx < 0 || idx >= imageUris.length) return;

    setSaving(true);
    try {
      const nextPath = await saveMealImage(file);
      const nextUris = imageUris.map((uri, i) => (i === idx ? nextPath : uri));
      commitUris(nextUris);
      toast.success('Фото обновлено');
    } catch {
      toast.error('Не удалось заменить фото');
    } finally {
      setSaving(false);
    }
  }

  function handleDelete(index: number) {
    const nextUris = imageUris.filter((_, i) => i !== index);
    commitUris(nextUris);
    toast.success('Фото удалено');
  }

  const canAdd = imageUris.length < MAX_MEAL_PHOTOS;

  return (
    <BottomSheet open={open} onClose={onClose}>
      <div className="w-full space-y-4 px-2 py-2">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">Фото блюда</h2>
          <span className="text-xs text-muted-foreground">
            {imageUris.length}/{MAX_MEAL_PHOTOS}
          </span>
        </div>

        {imageUris.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            У этого блюда пока нет фото
          </p>
        ) : (
          <ul className="space-y-2.5">
            {imageUris.map((uri, index) => {
              const src = images.srcs[index];
              return (
                <li
                  key={`${uri}-${index}`}
                  className="flex items-center gap-3 rounded-xl border border-border p-2"
                >
                  {src ? (
                    <img
                      src={src}
                      alt={`Фото блюда ${index + 1}`}
                      className="h-14 w-14 shrink-0 rounded-lg object-cover bg-muted"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground">
                      #{index + 1}
                    </div>
                  )}
                  <span className="min-w-0 flex-1 text-sm font-medium">
                    Фото {index + 1}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={saving}
                    onClick={() => startReplace(index)}
                    aria-label={`Заменить фото ${index + 1}`}
                  >
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                    Заменить
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={saving}
                    className="h-8 w-8 text-destructive hover:bg-destructive/10"
                    onClick={() => handleDelete(index)}
                    aria-label={`Удалить фото ${index + 1}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex gap-3 pt-1">
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            onClick={onClose}
            disabled={saving}
          >
            Закрыть
          </Button>
          {canAdd && (
            <Button
              type="button"
              className="flex-1 bg-emerald-600 text-white hover:bg-emerald-700"
              disabled={saving}
              onClick={() => addInputRef.current?.click()}
            >
              <ImagePlus className="mr-2 h-4 w-4" />
              {saving ? 'Сохранение…' : 'Добавить фото'}
            </Button>
          )}
        </div>

        <input
          ref={addInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => void handleAddFiles(e)}
          className="hidden"
          aria-label="Выбрать фото для добавления"
        />
        <input
          ref={replaceInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleReplaceFile(e)}
          className="hidden"
          aria-label="Выбрать фото для замены"
        />
      </div>
    </BottomSheet>
  );
}
