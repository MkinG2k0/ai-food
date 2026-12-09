import { getDeviceId } from '@/shared/lib';
import type { AuthLoginResult } from '../model/authLoginResult';
import { isAuthMockEnabled } from '../model/mockTelegramAuth';
import { parseNutritionProfile } from '../model/nutritionProfile';
import { useAuthStore } from '../model/useAuthStore';
import { mapTelegramUserToSession } from './signInWithTelegram';

const LOCAL_DEMO_TOKEN = 'local-demo-token';

function buildOfflineDemoUser(): DemoGatewayUser {
  const nowIso = new Date().toISOString();
  const targetDate = new Date(Date.now() + 90 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return {
    id: 'user-demo',
    telegramId: '100000001',
    username: 'demo_user',
    firstName: 'Демо',
    lastName: 'пользователь',
    photoUrl: null,
    name: 'Демо пользователь',
    dataConsentAt: nowIso,
    dataConsentVersion: '1',
    nutritionProfile: {
      profile: {
        gender: 'male',
        age: 29,
        height: 180,
        weight: 78,
        targetWeight: 74,
        targetWeightDate: targetDate,
        activity: 'moderate',
        goal: 'lose',
        dietType: 'none',
        planStartDate: nowIso.slice(0, 10),
        planStartWeight: 78,
      },
      targets: {
        kcal: 2200,
        protein: 150,
        fat: 70,
        carbs: 240,
        fiber: 30,
      },
    },
  };
}

type DemoGatewayUser = {
  id: string;
  telegramId: string;
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  photoUrl?: string | null;
  name?: string | null;
  dataConsentAt?: string | null;
  dataConsentVersion?: string | null;
  nutritionProfile?: unknown;
};

export async function signInWithDemo(opts?: {
  signal?: AbortSignal;
}): Promise<AuthLoginResult> {
  const gatewayUrl = import.meta.env.VITE_AI_GATEWAY_URL as string | undefined;
  if (!gatewayUrl?.trim()) {
    throw new Error('VITE_AI_GATEWAY_URL не задан');
  }

  const base = gatewayUrl.replace(/\/$/, '');
  const deviceId = await getDeviceId();

  let res: Response;
  try {
    res = await fetch(`${base}/auth/demo/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId }),
      signal: opts?.signal,
    });
  } catch (err) {
    if (!isAuthMockEnabled() || opts?.signal?.aborted) {
      throw err;
    }
    const offlineUser = buildOfflineDemoUser();
    const session = mapTelegramUserToSession(offlineUser);
    const nutritionProfile = parseNutritionProfile(offlineUser.nutritionProfile);
    useAuthStore.getState().signIn(session, LOCAL_DEMO_TOKEN, {
      dataConsentAt: offlineUser.dataConsentAt ?? null,
      dataConsentVersion: offlineUser.dataConsentVersion ?? null,
    });
    return { session, nutritionProfile };
  }

  const body = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: DemoGatewayUser;
    message?: string;
  };

  if (!res.ok || !body.token || !body.user) {
    throw new Error(
      body.message ?? `Демо-вход не удался (${res.status})`,
    );
  }

  const session = mapTelegramUserToSession(body.user);
  const nutritionProfile = parseNutritionProfile(body.user.nutritionProfile);
  useAuthStore.getState().signIn(session, body.token, {
    dataConsentAt: body.user.dataConsentAt ?? null,
    dataConsentVersion: body.user.dataConsentVersion ?? null,
  });
  return { session, nutritionProfile };
}
