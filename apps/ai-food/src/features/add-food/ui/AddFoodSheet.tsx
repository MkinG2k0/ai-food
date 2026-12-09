import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ImageIcon,
  Camera,
  PenLine,
  ArrowLeft,
  Star,
  Keyboard,
  Lock,
  ScanBarcode,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { BottomSheet, Button, TextareaWithVoice } from '@/shared/ui';
import { cn } from '@/shared/lib';
import { useSaveMeal } from '@/features/save-meal';
import { isGenerationQuotaAvailable, useUsage } from '@/features/auth';
import { showGenerationQuotaPaywall } from '@/features/billing';
import { limitGalleryMealFiles } from '../lib';

/** Max photos per gallery pick — each photo becomes its own meal. */
export const MAX_FOOD_IMAGES = 10;

export type AddFoodAutoAction = 'gallery' | 'describe';

export interface AddFoodSheetProps {
  open: boolean;
  onClose: () => void;
  /** When sheet opens, run gallery picker or switch to describe once. */
  autoAction?: AddFoodAutoAction | null;
  onAutoActionConsumed?: () => void;
}

type SheetMode = 'menu' | 'describe' | 'gallery-preview';

interface GalleryPreviewItem {
  id: string;
  file: File;
  previewUrl: string;
  comment: string;
}

function safeCreateObjectUrl(file: File): string {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return URL.createObjectURL(file);
  }
  return '';
}

function safeRevokeObjectUrl(url: string): void {
  if (
    url &&
    typeof URL !== 'undefined' &&
    typeof URL.revokeObjectURL === 'function'
  ) {
    URL.revokeObjectURL(url);
  }
}

interface GenerationActionButtonProps {
  locked: boolean;
  onLocked: () => void;
  onClick: () => void;
  icon: typeof Camera;
  label: string;
}

function GenerationActionButton({
  locked,
  onLocked,
  onClick,
  icon: Icon,
  label,
}: GenerationActionButtonProps) {
  return (
    <Button
      variant="outline"
      className={cn(
        'h-12 w-full justify-start gap-3',
        locked && 'opacity-70',
      )}
      onClick={locked ? onLocked : onClick}
      aria-label={locked ? `${label} — лимит генераций исчерпан` : label}
    >
      <Icon
        className={cn(
          'h-5 w-5',
          locked ? 'text-muted-foreground' : 'text-emerald-600',
        )}
      />
      <span className="flex-1 text-left">{label}</span>
      {locked ? (
        <Lock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      ) : null}
    </Button>
  );
}

export function AddFoodSheet({
  open,
  onClose,
  autoAction = null,
  onAutoActionConsumed,
}: AddFoodSheetProps) {
  const navigate = useNavigate();
  const { data: usage } = useUsage();
  const generationLocked = !isGenerationQuotaAvailable(usage);
  const [mode, setMode] = useState<SheetMode>('menu');
  const [text, setText] = useState('');
  const [galleryItems, setGalleryItems] = useState<GalleryPreviewItem[]>([]);
  const [activeGalleryIndex, setActiveGalleryIndex] = useState(0);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const galleryItemsRef = useRef<GalleryPreviewItem[]>([]);
  galleryItemsRef.current = galleryItems;
  const submitFood = useSaveMeal();
  const autoActionRef = useRef(autoAction);
  autoActionRef.current = autoAction;
  const onAutoActionConsumedRef = useRef(onAutoActionConsumed);
  onAutoActionConsumedRef.current = onAutoActionConsumed;

  const clearGalleryItems = () => {
    setGalleryItems((prev) => {
      for (const item of prev) safeRevokeObjectUrl(item.previewUrl);
      return [];
    });
    setActiveGalleryIndex(0);
  };

  useEffect(() => {
    if (!open) {
      setMode('menu');
      setText('');
      clearGalleryItems();
    }
  }, [open]);

  useEffect(() => {
    return () => {
      for (const item of galleryItemsRef.current) {
        safeRevokeObjectUrl(item.previewUrl);
      }
    };
  }, []);

  useEffect(() => {
    if (!open || !autoAction) return;

    if (generationLocked) {
      onAutoActionConsumedRef.current?.();
      setMode('menu');
      setText('');
      onClose();
      showGenerationQuotaPaywall(navigate);
      return;
    }

    if (autoAction === 'gallery') {
      // Defer so the hidden input is mounted with the menu mode.
      const id = window.setTimeout(() => {
        galleryInputRef.current?.click();
        onAutoActionConsumedRef.current?.();
      }, 0);
      return () => window.clearTimeout(id);
    }

    if (autoAction === 'describe') {
      setMode('describe');
      onAutoActionConsumedRef.current?.();
    }
  }, [open, autoAction, generationLocked, navigate, onClose]);

  const resetSheetState = () => {
    setMode('menu');
    setText('');
    clearGalleryItems();
  };

  const handleClose = () => {
    resetSheetState();
    onClose();
  };

  const handleGenerationLocked = () => {
    handleClose();
    showGenerationQuotaPaywall(navigate);
  };

  const handleImagesSelect = (files: File[]) => {
    if (generationLocked) {
      handleGenerationLocked();
      return;
    }
    if (files.length === 0) return;

    const remaining =
      !usage ||
      usage.hasActiveSubscription ||
      usage.remaining === null
        ? null
        : usage.remaining;

    const {
      files: limited,
      truncatedByMax,
      truncatedByQuota,
      requestedCount,
    } = limitGalleryMealFiles(files, {
      max: MAX_FOOD_IMAGES,
      remaining,
    });

    if (truncatedByMax) {
      toast.message(`Можно выбрать не больше ${MAX_FOOD_IMAGES} фото`);
    }
    if (truncatedByQuota && limited.length > 0) {
      toast.message(`Хватило на ${limited.length} из ${requestedCount}`);
    }

    if (limited.length === 0) {
      handleGenerationLocked();
      return;
    }

    const nextItems: GalleryPreviewItem[] = limited.map((file, index) => ({
      id:
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `g-${Date.now()}-${index}`,
      file,
      previewUrl: safeCreateObjectUrl(file),
      comment: '',
    }));
    clearGalleryItems();
    setGalleryItems(nextItems);
    setActiveGalleryIndex(0);
    setMode('gallery-preview');
  };

  const handleGalleryClick = () => {
    galleryInputRef.current?.click();
  };

  const handleGalleryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.currentTarget.files ?? []);
    if (files.length > 0) {
      handleImagesSelect(files);
      e.currentTarget.value = '';
    }
  };

  const handleCameraClick = () => {
    if (generationLocked) return;
    handleClose();
    navigate('/scan');
  };

  const handleBarcodeClick = () => {
    handleClose();
    navigate('/scan?mode=barcode&barcodeOnly=1');
  };

  const handleDescribeClick = () => {
    if (generationLocked) return;
    setMode('describe');
  };

  const handleFavoritesClick = () => {
    handleClose();
    navigate('/favorites');
  };

  const handleManualClick = () => {
    handleClose();
    navigate('/manual-entry');
  };

  const handleBackClick = () => {
    resetSheetState();
  };

  const handleSubmitDescription = () => {
    if (generationLocked) {
      handleGenerationLocked();
      return;
    }
    if (text.trim()) {
      const description = text.trim();
      handleClose();
      void submitFood({ description });
    }
  };

  const handleDescriptionKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmitDescription();
    }
  };

  const activeGalleryItem =
    galleryItems[Math.min(activeGalleryIndex, Math.max(0, galleryItems.length - 1))];

  const handleGalleryCommentChange = (value: string) => {
    if (!activeGalleryItem) return;
    setGalleryItems((prev) =>
      prev.map((item) =>
        item.id === activeGalleryItem.id ? { ...item, comment: value } : item,
      ),
    );
  };

  const handleRemoveGalleryItem = (id: string) => {
    setGalleryItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) safeRevokeObjectUrl(target.previewUrl);
      const next = prev.filter((item) => item.id !== id);
      if (next.length === 0) {
        setMode('menu');
        setActiveGalleryIndex(0);
      } else {
        setActiveGalleryIndex((cur) => Math.min(cur, next.length - 1));
      }
      return next;
    });
  };

  const handleSubmitGallery = () => {
    if (generationLocked) {
      handleGenerationLocked();
      return;
    }
    if (galleryItems.length === 0) return;
    const toSubmit = galleryItems.map((item) => ({
      file: item.file,
      description: item.comment.trim(),
    }));
    handleClose();
    for (const entry of toSubmit) {
      void submitFood(
        entry.description
          ? { image: entry.file, description: entry.description }
          : { image: entry.file },
      );
    }
  };

  const handleGalleryKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if (e.key === 'Enter' && !e.shiftKey && galleryItems.length === 1) {
      e.preventDefault();
      handleSubmitGallery();
    }
  };

  return (
    <BottomSheet open={open} onClose={handleClose}>
      <div className="w-full space-y-4 px-4 py-6">
        {mode === 'menu' ? (
          <>
            <h2 className="text-lg font-semibold text-foreground">
              Добавить еду
            </h2>
            <div className="space-y-3">
              <GenerationActionButton
                locked={generationLocked}
                onLocked={handleGenerationLocked}
                onClick={handleCameraClick}
                icon={Camera}
                label="Камера / Штрихкод"
              />

              <GenerationActionButton
                locked={generationLocked}
                onLocked={handleGenerationLocked}
                onClick={handleGalleryClick}
                icon={ImageIcon}
                label="Галерея"
              />

              <GenerationActionButton
                locked={generationLocked}
                onLocked={handleGenerationLocked}
                onClick={handleDescribeClick}
                icon={PenLine}
                label="Описать"
              />

              {generationLocked ? (
                <Button
                  variant="outline"
                  className="h-12 w-full justify-start gap-3"
                  onClick={handleBarcodeClick}
                >
                  <ScanBarcode className="h-5 w-5 text-emerald-600" />
                  <span className="flex-1 text-left">Штрихкод</span>
                </Button>
              ) : null}

              <Button
                variant="outline"
                className="h-12 w-full justify-start gap-3"
                onClick={handleManualClick}
              >
                <Keyboard className="h-5 w-5 text-emerald-600" />
                <span>Вручную</span>
              </Button>

              <Button
                variant="outline"
                className="h-12 w-full justify-start gap-3"
                onClick={handleFavoritesClick}
              >
                <Star className="h-5 w-5 text-emerald-600" />
                <span>Избранное</span>
              </Button>
            </div>

            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleGalleryChange}
              className="hidden"
              aria-label="Выбор из галереи (до 10 фото, каждое — отдельное блюдо)"
            />
          </>
        ) : mode === 'describe' ? (
          <>
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleBackClick}
                className="px-0"
              >
                <ArrowLeft className="h-5 w-5" />
              </Button>
              <h2 className="text-lg font-semibold text-foreground">Описать</h2>
            </div>

            <div className="space-y-4">
              <TextareaWithVoice
                placeholder="Напр.: куриный салат с рисом"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={handleDescriptionKeyDown}
                className="min-h-32 resize-none"
              />

              <Button
                onClick={handleSubmitDescription}
                disabled={!text.trim() || generationLocked}
                className="w-full bg-emerald-600 text-white hover:bg-emerald-700"
              >
                {generationLocked ? (
                  <span className="inline-flex items-center gap-2">
                    <Lock className="h-4 w-4" aria-hidden />
                    Лимит исчерпан
                  </span>
                ) : (
                  'Отправить'
                )}
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleBackClick}
                className="px-0"
                aria-label="Назад"
              >
                <ArrowLeft className="h-5 w-5" />
              </Button>
              <h2 className="text-lg font-semibold text-foreground">
                {galleryItems.length > 1
                  ? `Фото (${activeGalleryIndex + 1}/${galleryItems.length})`
                  : 'Фото из галереи'}
              </h2>
            </div>

            {activeGalleryItem ? (
              <div className="space-y-4">
                {activeGalleryItem.previewUrl ? (
                  <img
                    src={activeGalleryItem.previewUrl}
                    alt={`Выбранное фото ${activeGalleryIndex + 1}`}
                    className="h-44 w-full rounded-xl bg-muted object-cover"
                  />
                ) : (
                  <div className="flex h-32 w-full items-center justify-center rounded-xl bg-muted text-xs text-muted-foreground">
                    {activeGalleryItem.file.name}
                  </div>
                )}

                {galleryItems.length > 1 && (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {galleryItems.map((item, idx) => {
                      const active = idx === activeGalleryIndex;
                      return (
                        <div key={item.id} className="relative shrink-0">
                          <button
                            type="button"
                            onClick={() => setActiveGalleryIndex(idx)}
                            aria-label={`Выбрать фото ${idx + 1}`}
                            className={cn(
                              'relative h-14 w-14 overflow-hidden rounded-lg border-2 transition-colors',
                              active
                                ? 'border-emerald-600'
                                : 'border-transparent opacity-70',
                            )}
                          >
                            {item.previewUrl ? (
                              <img
                                src={item.previewUrl}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="flex h-full w-full items-center justify-center bg-muted text-xs">
                                {idx + 1}
                              </span>
                            )}
                            {item.comment.trim() ? (
                              <span
                                className="absolute bottom-1 left-1 h-2 w-2 rounded-full bg-emerald-500 ring-1 ring-white"
                                aria-label="Есть комментарий"
                              />
                            ) : null}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveGalleryItem(item.id)}
                            aria-label={`Удалить фото ${idx + 1}`}
                            className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-foreground/80 text-background shadow-sm"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <TextareaWithVoice
                  placeholder={
                    galleryItems.length > 1
                      ? `Комментарий к фото №${activeGalleryIndex + 1} (необязательно)`
                      : 'Комментарий к блюду (необязательно), напр.: без соуса, 200 г'
                  }
                  value={activeGalleryItem.comment}
                  onChange={(e) => handleGalleryCommentChange(e.target.value)}
                  onKeyDown={handleGalleryKeyDown}
                  className="min-h-24 resize-none"
                />

                <Button
                  onClick={handleSubmitGallery}
                  disabled={generationLocked}
                  className="w-full bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  {galleryItems.length > 1
                    ? `Отправить (${galleryItems.length})`
                    : 'Отправить'}
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </BottomSheet>
  );
}
