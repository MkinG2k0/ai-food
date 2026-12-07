import { useEffect, useRef } from 'react';
import {
  isAuthMockEnabled,
  signInWithDemo,
  submitDataConsent,
  useAuthHydrated,
  useAuthStore,
} from '@/features/auth';
import { queueFullUserDataSync } from '@/features/diary-sync';
import {
  calculateTargets,
  createDefaultProfile,
  defaultMicronutrientTargets,
  reconcileNutritionProfileAfterLogin,
  syncNutritionProfileToServer,
  todayLocalYmd,
  useProfileHydrated,
  useProfileStore,
} from '@/features/onboarding';
import { useWeightStore } from '@/features/stats';
import { queueWeightSync } from '@/features/weight-sync';
import { isDevFastStartEnabled } from '@/shared/lib';
import { useDevFastStartStore } from './devFastStartState';

const DEMO_LOGIN_TIMEOUT_MS = 5_000;

export async function runDevFastStart(): Promise<void> {
  if (!useAuthStore.getState().session && isAuthMockEnabled()) {
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => controller.abort(),
      DEMO_LOGIN_TIMEOUT_MS,
    );
    try {
      const result = await signInWithDemo({ signal: controller.signal });
      reconcileNutritionProfileAfterLogin(result);
      queueFullUserDataSync('login');
    } catch (err) {
      console.warn('[dev-fast-start] demo login failed:', err);
    } finally {
      window.clearTimeout(timer);
    }
  }

  if (useAuthStore.getState().userToken && !useAuthStore.getState().dataConsentAt) {
    try {
      await submitDataConsent();
    } catch (err) {
      console.warn('[dev-fast-start] consent submit failed:', err);
    }
  }

  if (!useProfileStore.getState().isComplete()) {
    const profile = createDefaultProfile();
    const { targets } = calculateTargets(profile);
    useProfileStore.getState().setProfile(profile, targets);
    useProfileStore
      .getState()
      .setMicronutrientTargets(defaultMicronutrientTargets(profile.gender));
    useWeightStore
      .getState()
      .seedFromOnboarding(
        profile.planStartWeight ?? profile.weight,
        profile.planStartDate ?? todayLocalYmd(),
        profile.targetWeight,
      );
    queueWeightSync({ mode: 'full' });
    syncNutritionProfileToServer();
  }
}

export function DevFastStartBootstrap() {
  const authHydrated = useAuthHydrated();
  const profileHydrated = useProfileHydrated();
  const ranRef = useRef(false);

  useEffect(() => {
    if (!isDevFastStartEnabled()) {
      if (!useDevFastStartStore.getState().ready) {
        useDevFastStartStore.getState().setReady(true);
      }
      return;
    }

    if (!authHydrated || !profileHydrated || ranRef.current) return;
    ranRef.current = true;

    void runDevFastStart().finally(() => {
      useDevFastStartStore.getState().setReady(true);
    });
  }, [authHydrated, profileHydrated]);

  return null;
}
