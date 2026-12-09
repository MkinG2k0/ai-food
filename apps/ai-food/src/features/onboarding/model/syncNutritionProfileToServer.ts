import { toast } from 'sonner';
import { putNutritionProfile, useAuthStore } from '@/features/auth';
import { normalizeProfileForSync } from './normalizeNutritionProfile';
import { useProfileStore } from './useProfileStore';

export interface SyncNutritionProfileOptions {
  silent?: boolean;
}

export function syncNutritionProfileToServer(
  options?: SyncNutritionProfileOptions,
): void {
  if (!useAuthStore.getState().userToken) return;

  const { profile, targets, micronutrientTargets, setProfile } =
    useProfileStore.getState();
  if (!profile || !targets) return;

  const payload = normalizeProfileForSync(
    profile,
    targets,
    micronutrientTargets,
  );
  if (
    JSON.stringify(payload.profile) !== JSON.stringify(profile) ||
    JSON.stringify(payload.targets) !== JSON.stringify(targets)
  ) {
    setProfile(payload.profile, payload.targets);
  }

  void putNutritionProfile(payload).catch((error: unknown) => {
    if (options?.silent) {
      console.warn('[profile] silent sync failed:', error);
      return;
    }
    toast.error(
      error instanceof Error
        ? error.message
        : 'Не удалось сохранить профиль на сервер',
    );
  });
}
