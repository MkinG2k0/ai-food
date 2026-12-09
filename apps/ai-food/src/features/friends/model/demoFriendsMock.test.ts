import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signInWithDemo, useAuthStore } from '@/features/auth';
import { fetchFriendMealPhotoBlobApi } from '@/shared/lib';
import {
  fetchFriendProfile,
  fetchFriendRequests,
  fetchFriends,
  fetchFriendStories,
} from '../api/friendsApi';

describe('demoFriendsMock integration', () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.setState({
      session: null,
      userToken: null,
      dataConsentAt: null,
      dataConsentVersion: null,
    });
    vi.stubEnv('VITE_AI_GATEWAY_URL', 'http://127.0.0.1:3000');
    vi.stubEnv('VITE_AUTH_MOCK', 'true');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(
      new TypeError('Failed to fetch'),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('signs in offline demo user and serves mock friends, requests, stories, profiles, and photos', async () => {
    const result = await signInWithDemo();
    expect(result.session.username).toBe('demo_user');
    expect(useAuthStore.getState().userToken).toBe('local-demo-token');

    const { friends } = await fetchFriends();
    expect(friends.length).toBe(3);

    const requests = await fetchFriendRequests();
    expect(requests.incoming.length).toBe(1);

    const { stories } = await fetchFriendStories();
    expect(stories.length).toBe(3);
    const maria = stories.find((s) => s.userId === 'demo-friend-maria');
    const alex = stories.find((s) => s.userId === 'demo-friend-alex');
    expect(maria?.sharePhotosToFriends).toBe(false);
    expect(alex?.sharePhotosToFriends).toBe(true);
    expect(alex?.meals[0]?.photoIds?.length).toBe(1);

    const photo = await fetchFriendMealPhotoBlobApi(
      'demo-friend-alex',
      alex!.meals[0]!.photoIds![0]!,
    );
    expect(photo).toBeInstanceOf(Blob);
    expect(photo!.size).toBeGreaterThan(100);

    const profile = await fetchFriendProfile('demo-friend-alex');
    expect(profile.displayName).toBe('Алексей');
    expect(profile.meals.length).toBe(2);
  });
});
