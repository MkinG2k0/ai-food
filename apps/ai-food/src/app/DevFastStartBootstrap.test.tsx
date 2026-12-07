import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  devFastStartEnabled: true,
  authHydrated: true,
  profileHydrated: true,
  authMockEnabled: true,
  signInWithDemo: vi.fn(),
  submitDataConsent: vi.fn(),
  queueFullUserDataSync: vi.fn(),
  reconcileNutritionProfileAfterLogin: vi.fn(),
  syncNutritionProfileToServer: vi.fn(),
  queueWeightSync: vi.fn(),
  seedFromOnboarding: vi.fn(),
  session: null as { id: string; name: string } | null,
  userToken: null as string | null,
  dataConsentAt: null as string | null,
  profileComplete: false,
  setProfile: vi.fn(),
  setMicronutrientTargets: vi.fn(),
}));

vi.mock('@/shared/lib', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/lib')>();
  return {
    ...actual,
    isDevFastStartEnabled: () => mocks.devFastStartEnabled,
  };
});

vi.mock('@/features/auth', () => {
  const useAuthStore = {
    getState: () => ({
      session: mocks.session,
      userToken: mocks.userToken,
      dataConsentAt: mocks.dataConsentAt,
    }),
  };
  return {
    isAuthMockEnabled: () => mocks.authMockEnabled,
    signInWithDemo: (...args: unknown[]) => mocks.signInWithDemo(...args),
    submitDataConsent: (...args: unknown[]) => mocks.submitDataConsent(...args),
    useAuthHydrated: () => mocks.authHydrated,
    useAuthStore,
  };
});

vi.mock('@/features/diary-sync', () => ({
  queueFullUserDataSync: (...args: unknown[]) => mocks.queueFullUserDataSync(...args),
}));

vi.mock('@/features/onboarding', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/onboarding')>();
  return {
    ...actual,
    reconcileNutritionProfileAfterLogin: (...args: unknown[]) =>
      mocks.reconcileNutritionProfileAfterLogin(...args),
    syncNutritionProfileToServer: (...args: unknown[]) =>
      mocks.syncNutritionProfileToServer(...args),
    useProfileHydrated: () => mocks.profileHydrated,
    useProfileStore: {
      getState: () => ({
        isComplete: () => mocks.profileComplete,
        setProfile: mocks.setProfile,
        setMicronutrientTargets: mocks.setMicronutrientTargets,
      }),
    },
  };
});

vi.mock('@/features/stats', () => ({
  useWeightStore: {
    getState: () => ({
      seedFromOnboarding: mocks.seedFromOnboarding,
    }),
  },
}));

vi.mock('@/features/weight-sync', () => ({
  queueWeightSync: (...args: unknown[]) => mocks.queueWeightSync(...args),
}));

import { useDevFastStartStore } from './devFastStartState';
import {
  DevFastStartBootstrap,
  runDevFastStart,
} from './DevFastStartBootstrap';

describe('DevFastStartBootstrap', () => {
  beforeEach(() => {
    mocks.devFastStartEnabled = true;
    mocks.authHydrated = true;
    mocks.profileHydrated = true;
    mocks.authMockEnabled = true;
    mocks.session = null;
    mocks.userToken = null;
    mocks.dataConsentAt = null;
    mocks.profileComplete = false;

    mocks.signInWithDemo.mockReset().mockResolvedValue({
      session: { id: 'demo-1', name: 'Демо пользователь' },
      nutritionProfile: null,
    });
    mocks.submitDataConsent.mockReset().mockResolvedValue(undefined);
    mocks.queueFullUserDataSync.mockReset();
    mocks.reconcileNutritionProfileAfterLogin
      .mockReset()
      .mockReturnValue('none');
    mocks.syncNutritionProfileToServer.mockReset();
    mocks.queueWeightSync.mockReset();
    mocks.seedFromOnboarding.mockReset();
    mocks.setProfile.mockReset();
    mocks.setMicronutrientTargets.mockReset();

    useDevFastStartStore.setState({ ready: false });
  });

  it('logs in via demo, reconciles remote profile, and skips default profile seeding when complete', async () => {
    mocks.signInWithDemo.mockImplementation(async () => {
      mocks.session = { id: 'demo-1', name: 'Демо пользователь' };
      mocks.userToken = 'jwt-demo';
      mocks.dataConsentAt = '2026-12-01T00:00:00.000Z';
      return {
        session: mocks.session,
        nutritionProfile: { profile: {}, targets: {} },
      };
    });
    mocks.reconcileNutritionProfileAfterLogin.mockImplementation(() => {
      mocks.profileComplete = true;
      return 'remote';
    });

    await runDevFastStart();

    expect(mocks.signInWithDemo).toHaveBeenCalledTimes(1);
    expect(mocks.reconcileNutritionProfileAfterLogin).toHaveBeenCalledTimes(1);
    expect(mocks.queueFullUserDataSync).toHaveBeenCalledWith('login');
    expect(mocks.submitDataConsent).not.toHaveBeenCalled();
    expect(mocks.setProfile).not.toHaveBeenCalled();
  });

  it('auto-submits consent when userToken exists without dataConsentAt', async () => {
    mocks.signInWithDemo.mockImplementation(async () => {
      mocks.session = { id: 'demo-1', name: 'Демо пользователь' };
      mocks.userToken = 'jwt-demo';
      mocks.dataConsentAt = null;
      return { session: mocks.session, nutritionProfile: null };
    });
    mocks.reconcileNutritionProfileAfterLogin.mockImplementation(() => {
      mocks.profileComplete = true;
      return 'remote';
    });

    await runDevFastStart();

    expect(mocks.submitDataConsent).toHaveBeenCalledTimes(1);
  });

  it('seeds default profile, micronutrient targets, and weight when demo user has no remote profile', async () => {
    mocks.signInWithDemo.mockImplementation(async () => {
      mocks.session = { id: 'demo-1', name: 'Демо пользователь' };
      mocks.userToken = 'jwt-demo';
      mocks.dataConsentAt = '2026-12-01T00:00:00.000Z';
      return { session: mocks.session, nutritionProfile: null };
    });

    await runDevFastStart();

    expect(mocks.setProfile).toHaveBeenCalledTimes(1);
    expect(mocks.setMicronutrientTargets).toHaveBeenCalledTimes(1);
    expect(mocks.seedFromOnboarding).toHaveBeenCalledTimes(1);
    expect(mocks.queueWeightSync).toHaveBeenCalledWith({ mode: 'full' });
    expect(mocks.syncNutritionProfileToServer).toHaveBeenCalledTimes(1);
  });

  it('falls back to seeding default profile when signInWithDemo fails', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mocks.signInWithDemo.mockRejectedValue(new Error('gateway offline'));

    await expect(runDevFastStart()).resolves.toBeUndefined();

    expect(mocks.setProfile).toHaveBeenCalledTimes(1);
    expect(mocks.seedFromOnboarding).toHaveBeenCalledTimes(1);
    warnSpy.mockRestore();
  });

  it('skips signInWithDemo when session already exists', async () => {
    mocks.session = { id: 'existing', name: 'Existing User' };
    mocks.userToken = 'jwt-existing';
    mocks.dataConsentAt = '2026-12-01T00:00:00.000Z';
    mocks.profileComplete = true;

    await runDevFastStart();

    expect(mocks.signInWithDemo).not.toHaveBeenCalled();
    expect(mocks.submitDataConsent).not.toHaveBeenCalled();
    expect(mocks.setProfile).not.toHaveBeenCalled();
  });

  it('sets ready to true after hydration completes in DevFastStartBootstrap', async () => {
    mocks.session = { id: 'existing', name: 'Existing User' };
    mocks.userToken = 'jwt-existing';
    mocks.dataConsentAt = '2026-12-01T00:00:00.000Z';
    mocks.profileComplete = true;

    render(<DevFastStartBootstrap />);

    await waitFor(() => {
      expect(useDevFastStartStore.getState().ready).toBe(true);
    });
  });
});
