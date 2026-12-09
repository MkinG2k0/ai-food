import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useSettingsStore } from '@/features/settings';
import type { FriendStoryGroup } from '../api/friendsApi';
import { useSeenStoriesStore } from '../model/storiesSeenStore';
import { FriendsStoriesBar } from './FriendsStoriesBar';

const mocks = vi.hoisted(() => ({
  userToken: 'tok-1' as string | null,
  stories: [] as FriendStoryGroup[],
}));

vi.mock('@/features/auth', () => ({
  useAuthStore: (selector: (s: { userToken: string | null }) => unknown) =>
    selector({ userToken: mocks.userToken }),
}));

vi.mock('../model/useFriendsQueries', () => ({
  useFriendStories: () => ({ data: mocks.stories }),
}));

vi.mock('@/features/diary-sync', () => ({
  queueDiarySync: vi.fn(),
}));

const storyGroups: FriendStoryGroup[] = [
  {
    userId: 'friend-seen',
    displayName: 'Иван',
    username: 'ivan',
    sharePhotosToFriends: false,
    latestMealAt: '2026-12-09T15:00:00.000Z',
    meals: [
      {
        id: 'meal-seen-1',
        timestamp: '2026-12-09T15:00:00.000Z',
        name: 'Борщ',
        totalCalories: 350,
        protein: 20,
        fat: 12,
        carbs: 36,
        fiber: 4,
        foodType: 'soup',
      },
    ],
  },
  {
    userId: 'friend-unseen',
    displayName: 'Анна',
    username: 'anna',
    sharePhotosToFriends: false,
    latestMealAt: '2026-12-09T12:00:00.000Z',
    meals: [
      {
        id: 'meal-unseen-1',
        timestamp: '2026-12-09T10:00:00.000Z',
        name: 'Сырники',
        totalCalories: 390,
        protein: 22,
        fat: 14,
        carbs: 42,
        fiber: 2,
        foodType: 'bakery',
      },
      {
        id: 'meal-unseen-2',
        timestamp: '2026-12-09T12:00:00.000Z',
        name: 'Салат с тунцом',
        totalCalories: 320,
        protein: 28,
        fat: 14,
        carbs: 16,
        fiber: 5,
        foodType: 'salad',
      },
    ],
  },
];

describe('FriendsStoriesBar', () => {
  beforeEach(() => {
    localStorage.clear();
    useSeenStoriesStore.getState().clearSeenStories();
    useSettingsStore.setState({ showFriendStories: true });
    mocks.userToken = 'tok-1';
    mocks.stories = storyGroups;
  });

  it('renders nothing when logged out, disabled in settings, or stories list is empty', () => {
    mocks.userToken = null;
    const { container, rerender } = render(
      <MemoryRouter>
        <FriendsStoriesBar />
      </MemoryRouter>,
    );
    expect(container.firstChild).toBeNull();

    mocks.userToken = 'tok-1';
    useSettingsStore.setState({ showFriendStories: false });
    rerender(
      <MemoryRouter>
        <FriendsStoriesBar />
      </MemoryRouter>,
    );
    expect(container.firstChild).toBeNull();

    rerender(
      <MemoryRouter>
        <FriendsStoriesBar alwaysShow />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole('region', { name: 'Истории друзей' }),
    ).toBeInTheDocument();

    useSettingsStore.setState({ showFriendStories: true });
    mocks.stories = [];
    rerender(
      <MemoryRouter>
        <FriendsStoriesBar />
      </MemoryRouter>,
    );
    expect(container.firstChild).toBeNull();
  });

  it('orders unseen friends before seen friends, opens at first unseen slide, and updates seen state', () => {
    useSeenStoriesStore.getState().markSeen('meal-seen-1');
    useSeenStoriesStore.getState().markSeen('meal-unseen-1');

    render(
      <MemoryRouter>
        <FriendsStoriesBar />
      </MemoryRouter>,
    );

    const buttons = screen.getAllByRole('button', { name: /^История:/ });
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'История: Анна',
      'История: Иван',
    ]);
    expect(buttons[0]).toHaveAttribute('data-seen', 'false');
    expect(buttons[1]).toHaveAttribute('data-seen', 'true');

    // Click Анна -> opens directly on meal-unseen-2 (first unseen slide)
    fireEvent.click(buttons[0]!);
    expect(screen.getByText('Салат с тунцом')).toBeInTheDocument();

    // Closing viewer shows Анна is now marked seen in the tray
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть истории' }));
    expect(
      screen.getByRole('button', { name: 'История: Анна' }),
    ).toHaveAttribute('data-seen', 'true');
  });
});
