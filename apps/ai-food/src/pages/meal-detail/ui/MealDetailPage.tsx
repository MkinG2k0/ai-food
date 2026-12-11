import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Camera, ImagePlus, Loader2, PenLine, Send, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { ApiError } from '@ai-food/shared-types';
import {
  MealPhotoSlider,
  mealFoodTypeUi,
  resolveMealImageUris,
  useDiaryStore,
  useMealImages,
} from '@/entities/meal';
import { MealCustomContentBlock } from '@/features/analyze-food';
import {
  useConfirmDeleteMeal,
  DeleteMealConfirmSheet,
} from '@/features/delete-meal';
import {
  useConfirmDeleteMealItem,
  DeleteItemConfirmSheet,
  EditMealPhotosSheet,
  FoodItemDisplayCard,
  MealSummaryEditor,
} from '@/features/edit-meal';
import { useAuthStore } from '@/features/auth';
import { PublishStorySheet, isMealStoryActive } from '@/features/friends';
import { useFavoritesStore } from '@/features/favorites';
import { queueFavoritesSync } from '@/features/favorites-sync';
import { RefineMealSheet, useRefineMeal } from '@/features/refine-meal';
import { handleQuotaExceeded } from '@/features/billing';
import { useSettingsStore } from '@/features/settings';
import { queueDiarySync, useSyncMealOnLeave } from '@/features/diary-sync';
import {
  SavedIngredientsPickerSheet,
  savedIngredientToFoodItem,
  type SavedIngredient,
} from '@/features/saved-ingredients';
import { Button, ImageLightbox, SubpageShell } from '@/shared/ui';
export function MealDetailPage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  useSyncMealOnLeave(id ?? '');
  const meals = useDiaryStore((s) => s.meals);
  const addMealItem = useDiaryStore((s) => s.addMealItem);
  const replaceMealItem = useDiaryStore((s) => s.replaceMealItem);
  const meal = meals.find((m) => m.id === id);
  const imageUris = meal ? resolveMealImageUris(meal) : [];
  const images = useMealImages(imageUris);
  const featureComposition = useSettingsStore((s) => s.featureComposition);
  const isFavorite = useFavoritesStore((s) =>
    meal ? s.isFavorite(meal.id) : false,
  );
  const toggleFavorite = useFavoritesStore((s) => s.toggleFavorite);
  const [refineOpen, setRefineOpen] = useState(false);
  const [photosOpen, setPhotosOpen] = useState(false);
  const [publishStoryOpen, setPublishStoryOpen] = useState(false);
  const userToken = useAuthStore((s) => s.userToken);
  const [ingredientPicker, setIngredientPicker] = useState<
    { mode: 'add' } | { mode: 'replace'; itemId: string } | null
  >(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [isRefining, setIsRefining] = useState(false);
  const refine = useRefineMeal();
  const {
    isOpen: isMealDeleteOpen,
    openConfirm: openMealDelete,
    closeConfirm: closeMealDelete,
    confirmDelete: confirmMealDelete,
  } = useConfirmDeleteMeal();
  const {
    isOpen: isItemDeleteOpen,
    openConfirm: openItemDelete,
    closeConfirm: closeItemDelete,
    confirmDelete: confirmItemDelete,
  } = useConfirmDeleteMealItem();

  useEffect(() => {
    if (!meal || meal.status === 'analyzing') {
      navigate('/', { replace: true });
    }
  }, [meal, navigate]);

  if (!meal || meal.status === 'analyzing') {
    return null;
  }

  const currentMeal = meal;
  const mealId = currentMeal.id;
  const lightboxSrcs = images.srcs.filter((s): s is string => Boolean(s));

  useEffect(() => {
    if (lightboxOpen && lightboxSrcs.length === 0) {
      setLightboxOpen(false);
    }
  }, [lightboxOpen, lightboxSrcs.length]);
  const foodTypeUi =
    imageUris.length === 0 || (images.settled && lightboxSrcs.length === 0)
      ? mealFoodTypeUi(currentMeal.foodType)
      : undefined;
  const FoodTypeIcon = foodTypeUi?.Icon;

  function handleConfirmMealDelete() {
    const deletedId = confirmMealDelete();
    if (deletedId) {
      toast.success('Приём пищи удалён');
      navigate('/', { replace: true });
    }
  }

  function handleConfirmItemDelete() {
    const deleted = confirmItemDelete();
    if (deleted) {
      toast.success('Ингредиент удалён');
    }
  }

  async function handleRefine(correction: string) {
    setIsRefining(true);
    try {
      await refine(mealId, correction);
      toast.success('Приём обновлён');
    } catch (error) {
      if (handleQuotaExceeded(error, navigate)) return;
      const apiError = error as Partial<ApiError>;
      toast.error(
        apiError.message ?? 'Не удалось обновить приём. Попробуйте ещё раз.',
      );
    } finally {
      setIsRefining(false);
    }
  }

  const canFavorite = currentMeal.status !== 'error';
  const canPublishStory = Boolean(userToken) && currentMeal.status !== 'error';
  const storyActive = isMealStoryActive(currentMeal);

  function handleToggleFavorite() {
    const before = useFavoritesStore
      .getState()
      .favorites.find((f) => f.sourceMealId === currentMeal.id);
    const result = toggleFavorite(currentMeal);
    if (result === 'added') {
      const added = useFavoritesStore
        .getState()
        .favorites.find((f) => f.sourceMealId === currentMeal.id);
      if (added) {
        queueFavoritesSync({ mode: 'upsert', favoriteIds: [added.id] });
      }
      toast.success('Добавлено в избранное');
    } else if (result === 'removed') {
      if (before) {
        queueFavoritesSync({ mode: 'delete', favoriteIds: [before.id] });
      }
      toast.success('Удалено из избранного');
    } else if (result === 'limit') {
      toast.error('Достигнут лимит избранного (50)');
    }
  }

  function handleOpenPhoto(index: number) {
    setLightboxIndex(index);
    setLightboxOpen(true);
  }

  function handleSelectSavedIngredient(saved: SavedIngredient) {
    if (!ingredientPicker) return;
    const nextItem = savedIngredientToFoodItem(saved);
    if (ingredientPicker.mode === 'add') {
      addMealItem(mealId, nextItem);
      queueDiarySync({ mode: 'upsert', mealIds: [mealId] });
      toast.success('Ингредиент добавлен');
    } else {
      replaceMealItem(mealId, ingredientPicker.itemId, nextItem);
      queueDiarySync({ mode: 'upsert', mealIds: [mealId] });
      toast.success('Ингредиент заменён');
    }
  }

  return (
    <>
      <SubpageShell
        title="Детали приёма"
        onBack={() => navigate('/')}
        mainClassName="space-y-5 pb-safe"
        actions={
          <>
            {canFavorite && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleToggleFavorite}
                aria-label={
                  isFavorite ? 'Убрать из избранного' : 'Добавить в избранное'
                }
              >
                <Star
                  className={
                    isFavorite
                      ? 'h-5 w-5 fill-current text-amber-500'
                      : 'h-5 w-5 text-muted-foreground'
                  }
                />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => openMealDelete(mealId)}
              aria-label="Удалить приём пищи"
            >
              <Trash2 className="h-5 w-5 text-destructive" />
            </Button>
          </>
        }
      >
        {imageUris.length > 0 && (
          <div className="space-y-2">
            <MealPhotoSlider
              imageUris={imageUris}
              images={images}
              onOpen={handleOpenPhoto}
            />
            {foodTypeUi && FoodTypeIcon ? (
              <div
                className={`flex h-16 w-16 items-center justify-center rounded-2xl ${foodTypeUi.tileClass}`}
                aria-label={foodTypeUi.label}
                role="img"
              >
                <FoodTypeIcon
                  className={`h-7 w-7 ${foodTypeUi.iconClass}`}
                  aria-hidden
                />
              </div>
            ) : null}
            {canPublishStory ? (
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => setPhotosOpen(true)}
                >
                  <Camera className="mr-1.5 h-4 w-4" />
                  Изменить фото
                </Button>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  className="w-full"
                  onClick={() => setPublishStoryOpen(true)}
                >
                  <Send className="mr-1.5 h-4 w-4" />
                  {storyActive ? 'В сторис' : 'Опубликовать'}
                </Button>
              </div>
            ) : (
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPhotosOpen(true)}
                >
                  <Camera className="mr-1.5 h-4 w-4" />
                  Изменить фото
                </Button>
              </div>
            )}
          </div>
        )}

        {imageUris.length === 0 && (
          <div className="space-y-3">
            {foodTypeUi && FoodTypeIcon ? (
              <div className="flex items-center justify-between gap-3">
                <div
                  className={`flex h-16 w-16 items-center justify-center rounded-2xl ${foodTypeUi.tileClass}`}
                  aria-label={foodTypeUi.label}
                  role="img"
                >
                  <FoodTypeIcon
                    className={`h-7 w-7 ${foodTypeUi.iconClass}`}
                    aria-hidden
                  />
                </div>
                {!canPublishStory ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPhotosOpen(true)}
                  >
                    <ImagePlus className="mr-1.5 h-4 w-4" />
                    Добавить фото
                  </Button>
                ) : null}
              </div>
            ) : !canPublishStory ? (
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPhotosOpen(true)}
                >
                  <ImagePlus className="mr-1.5 h-4 w-4" />
                  Добавить фото
                </Button>
              </div>
            ) : null}
            {canPublishStory ? (
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => setPhotosOpen(true)}
                >
                  <ImagePlus className="mr-1.5 h-4 w-4" />
                  Добавить фото
                </Button>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  className="w-full"
                  onClick={() => setPublishStoryOpen(true)}
                >
                  <Send className="mr-1.5 h-4 w-4" />
                  {storyActive ? 'В сторис' : 'Опубликовать'}
                </Button>
              </div>
            ) : null}
          </div>
        )}

        <MealSummaryEditor meal={currentMeal} />

        <MealCustomContentBlock mealId={mealId} />

        <Button
          variant="outline"
          className="w-full"
          disabled={isRefining}
          onClick={() => setRefineOpen(true)}
        >
          {isRefining ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <PenLine className="h-4 w-4 mr-2" />
          )}
          {isRefining ? 'Изменяем…' : 'Изменить'}
        </Button>

        {featureComposition && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold text-foreground">Состав</h2>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-9 w-9"
                aria-label="Добавить сохранённый ингредиент"
                title="Добавить сохранённый ингредиент"
                onClick={() => setIngredientPicker({ mode: 'add' })}
              >
                <Star className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
            {meal.items.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">
                Нет ингредиентов
              </p>
            ) : (
              meal.items.map((item) => (
                <FoodItemDisplayCard
                  key={item.id}
                  mealId={mealId}
                  item={item}
                  onRequestReplace={(itemId) =>
                    setIngredientPicker({ mode: 'replace', itemId })
                  }
                  onRequestDelete={(itemId) => openItemDelete(mealId, itemId)}
                />
              ))
            )}
          </div>
        )}
      </SubpageShell>

      <DeleteMealConfirmSheet
        open={isMealDeleteOpen}
        onClose={closeMealDelete}
        onConfirm={handleConfirmMealDelete}
      />
      <DeleteItemConfirmSheet
        open={isItemDeleteOpen}
        onClose={closeItemDelete}
        onConfirm={handleConfirmItemDelete}
      />
      <RefineMealSheet
        open={refineOpen}
        onClose={() => setRefineOpen(false)}
        onSubmit={(correction) => void handleRefine(correction)}
      />
      <EditMealPhotosSheet
        open={photosOpen}
        onClose={() => setPhotosOpen(false)}
        mealId={mealId}
        imageUris={imageUris}
        images={images}
      />
      <PublishStorySheet
        open={publishStoryOpen}
        onClose={() => setPublishStoryOpen(false)}
        meal={currentMeal}
      />
      <SavedIngredientsPickerSheet
        open={ingredientPicker !== null}
        mode={ingredientPicker?.mode ?? 'add'}
        onClose={() => setIngredientPicker(null)}
        onSelect={handleSelectSavedIngredient}
      />
      {lightboxSrcs.length > 0 && (
        <ImageLightbox
          open={lightboxOpen}
          srcs={lightboxSrcs}
          initialIndex={lightboxIndex}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </>
  );
}
