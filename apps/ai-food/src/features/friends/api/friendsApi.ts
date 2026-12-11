import type { ApiError } from '@ai-food/shared-types';
import {
  getQuotaHeaders,
  isAuthMockEnabled,
  useAuthStore,
} from '@/features/auth';
import { registerFriendPhotoMockResolver } from '@/shared/lib';
import {
  getDemoFriendPhotoBlob,
  getDemoFriendProfile,
  getDemoFriendRequests,
  getDemoFriends,
  getDemoFriendStories,
  isDemoFriendId,
  LOCAL_DEMO_TOKEN,
} from '../model/demoFriendsMock';

registerFriendPhotoMockResolver?.((friendUserId, photoId) => {
  if (!isDemoSessionActive()) return Promise.resolve(null);
  return getDemoFriendPhotoBlob(friendUserId, photoId);
});

function isOfflineDemoToken(): boolean {
  const token = useAuthStore?.getState?.().userToken;
  return (
    typeof isAuthMockEnabled === 'function' &&
    isAuthMockEnabled() &&
    token === LOCAL_DEMO_TOKEN
  );
}

function isDemoSessionActive(): boolean {
  if (typeof isAuthMockEnabled !== 'function' || !isAuthMockEnabled()) {
    return false;
  }
  const state = useAuthStore?.getState?.();
  if (!state) return false;
  return (
    state.userToken === LOCAL_DEMO_TOKEN ||
    state.session?.username === 'demo_user'
  );
}

function gatewayBase(): string {
  const url = import.meta.env.VITE_AI_GATEWAY_URL as string | undefined;
  if (!url?.trim()) {
    throw new Error('VITE_AI_GATEWAY_URL не задан');
  }
  return url.replace(/\/$/, '');
}

async function parseError(res: Response): Promise<never> {
  const data = (await res.json().catch(() => ({}))) as {
    message?: string;
    code?: string;
    status?: number;
  };
  const err: ApiError = {
    message: data.message ?? `Friends error ${res.status}`,
    code: data.code ?? 'FRIENDS_ERROR',
    status: data.status ?? res.status,
  };
  throw err;
}

export type FriendSummary = {
  userId: string;
  displayName: string;
  username: string | null;
  streak: number;
  calorieStreak: number;
  goalKg: number | null;
  weightKg: number | null;
  photoUrl?: string;
};

export type FriendRequestItem = {
  requestId: string;
  userId: string;
  displayName: string;
  username: string | null;
  createdAt: string;
};

export type FriendRequestsResponse = {
  incoming: FriendRequestItem[];
  outgoing: FriendRequestItem[];
};

export type FriendProfileMealItem = {
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  grams: number;
};

export type FriendProfileMeal = {
  id: string;
  timestamp: string;
  name: string | null;
  totalCalories: number;
  protein: number;
  fat: number;
  carbs: number;
  photoIds?: string[];
  items?: FriendProfileMealItem[];
  portions?: number;
  totalGrams?: number;
  foodType?: string;
  micronutrients?: unknown;
};

export type FriendProfile = {
  userId: string;
  displayName: string;
  streak: number;
  calorieStreak: number;
  goalKg: number | null;
  weightKg: number | null;
  weights: { date: string; kg: number }[];
  targets: {
    kcal: number;
    protein: number;
    fat: number;
    carbs: number;
    fiber?: number;
  } | null;
  meals: FriendProfileMeal[];
};

export type FriendStoryMeal = FriendProfileMeal & {
  fiber: number;
  healthiness?: number;
  healthinessReason?: string;
  storyPublishedAt?: string;
  storyText?: string;
  viewCount?: number;
};

export type FriendStoryGroup = {
  userId: string;
  displayName: string;
  username: string | null;
  photoUrl?: string;
  isOwn?: boolean;
  latestMealAt: string;
  meals: FriendStoryMeal[];
};

export async function requestFriend(query: string): Promise<{
  requestId: string;
  status: 'pending';
}> {
  const headers = await getQuotaHeaders('other');
  const res = await fetch(`${gatewayBase()}/user/friends/request`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) await parseError(res);
  return (await res.json()) as { requestId: string; status: 'pending' };
}

export async function fetchFriends(): Promise<{ friends: FriendSummary[] }> {
  if (isOfflineDemoToken()) {
    return { friends: getDemoFriends() };
  }
  try {
    const headers = await getQuotaHeaders('other');
    const res = await fetch(`${gatewayBase()}/user/friends`, {
      method: 'GET',
      headers,
    });
    if (!res.ok) await parseError(res);
    const data = (await res.json()) as { friends: FriendSummary[] };
    if (isDemoSessionActive() && data.friends.length === 0) {
      return { friends: getDemoFriends() };
    }
    return data;
  } catch (err) {
    if (isDemoSessionActive()) {
      return { friends: getDemoFriends() };
    }
    throw err;
  }
}

export async function fetchFriendRequests(): Promise<FriendRequestsResponse> {
  if (isOfflineDemoToken()) {
    return getDemoFriendRequests();
  }
  try {
    const headers = await getQuotaHeaders('other');
    const res = await fetch(`${gatewayBase()}/user/friends/requests`, {
      method: 'GET',
      headers,
    });
    if (!res.ok) await parseError(res);
    const data = (await res.json()) as FriendRequestsResponse;
    if (
      isDemoSessionActive() &&
      data.incoming.length === 0 &&
      data.outgoing.length === 0
    ) {
      return getDemoFriendRequests();
    }
    return data;
  } catch (err) {
    if (isDemoSessionActive()) {
      return getDemoFriendRequests();
    }
    throw err;
  }
}

export async function acceptFriendRequest(requestId: string): Promise<void> {
  if (isOfflineDemoToken() || requestId.startsWith('demo-req-')) return;
  const headers = await getQuotaHeaders('other');
  const res = await fetch(
    `${gatewayBase()}/user/friends/requests/${encodeURIComponent(requestId)}/accept`,
    { method: 'POST', headers },
  );
  if (!res.ok) await parseError(res);
}

export async function declineFriendRequest(requestId: string): Promise<void> {
  if (isOfflineDemoToken() || requestId.startsWith('demo-req-')) return;
  const headers = await getQuotaHeaders('other');
  const res = await fetch(
    `${gatewayBase()}/user/friends/requests/${encodeURIComponent(requestId)}/decline`,
    { method: 'POST', headers },
  );
  if (!res.ok) await parseError(res);
}

export async function fetchFriendProfile(userId: string): Promise<FriendProfile> {
  if (isDemoSessionActive() && isDemoFriendId(userId)) {
    const demoProfile = getDemoFriendProfile(userId);
    if (demoProfile) return demoProfile;
  }
  const headers = await getQuotaHeaders('other');
  const res = await fetch(
    `${gatewayBase()}/user/friends/${encodeURIComponent(userId)}/profile`,
    { method: 'GET', headers },
  );
  if (!res.ok) await parseError(res);
  const data = (await res.json()) as FriendProfile;
  return {
    ...data,
    weights: Array.isArray(data.weights) ? data.weights : [],
  };
}

export async function fetchFriendStories(): Promise<{
  stories: FriendStoryGroup[];
}> {
  if (isOfflineDemoToken()) {
    return { stories: getDemoFriendStories() };
  }
  try {
    const headers = await getQuotaHeaders('other');
    const res = await fetch(`${gatewayBase()}/user/friends/stories`, {
      method: 'GET',
      headers,
    });
    if (!res.ok) await parseError(res);
    const data = (await res.json()) as { stories?: FriendStoryGroup[] };
    const stories = Array.isArray(data.stories) ? data.stories : [];
    if (isDemoSessionActive() && stories.length === 0) {
      return { stories: getDemoFriendStories() };
    }
    return { stories };
  } catch (err) {
    if (isDemoSessionActive()) {
      return { stories: getDemoFriendStories() };
    }
    throw err;
  }
}

export async function recordStoryView(mealId: string): Promise<void> {
  if (isOfflineDemoToken() || isDemoSessionActive()) return;
  try {
    const headers = await getQuotaHeaders('other');
    await fetch(
      `${gatewayBase()}/user/friends/stories/${encodeURIComponent(mealId)}/view`,
      { method: 'POST', headers },
    );
  } catch {
    // non-fatal telemetry
  }
}

export async function removeFriend(
  userId: string,
): Promise<{ status: 'removed' }> {
  if (isOfflineDemoToken() || isDemoFriendId(userId)) {
    return { status: 'removed' };
  }
  const headers = await getQuotaHeaders('other');
  const res = await fetch(
    `${gatewayBase()}/user/friends/${encodeURIComponent(userId)}`,
    { method: 'DELETE', headers },
  );
  if (!res.ok) await parseError(res);
  return (await res.json()) as { status: 'removed' };
}
