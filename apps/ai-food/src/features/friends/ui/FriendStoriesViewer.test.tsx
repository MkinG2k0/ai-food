import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import * as sharedLib from '@/shared/lib';
import type { FriendStoryGroup } from '../api/friendsApi';
import { useSeenStoriesStore } from '../model/storiesSeenStore';
import { FriendStoriesViewer, STORY_DURATION_MS } from './FriendStoriesViewer';

vi.mock('@/features/diary-sync', () => ({
  queueDiarySync: vi.fn(),
}));

vi.mock('@/shared/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/ui')>();
  return {
    ...actual,
    BottomSheet: ({
      open,
      children,
    }: {
      open: boolean;
      children: React.ReactNode;
    }) => (open ? <div data-testid="mock-bottom-sheet">{children}</div> : null),
  };
});

const photoId1 = '11111111-1111-4111-8111-111111111111';
const privatePhotoId = '22222222-2222-4222-8222-222222222222';

const groupsFixture: FriendStoryGroup[] = [
  {
    userId: 'friend-a',
    displayName: 'Алексей',
    username: 'alex',
    sharePhotosToFriends: true,
    latestMealAt: '2026-12-09T14:00:00.000Z',
    meals: [
      {
        id: 'meal-a-1',
        timestamp: '2026-12-09T10:00:00.000Z',
        name: 'Боул с лососем',
        totalCalories: 540,
        protein: 34,
        fat: 22,
        carbs: 48,
        fiber: 6,
        totalGrams: 350,
        portions: 1,
        foodType: 'bowl',
        photoIds: [photoId1],
        healthiness: 9,
        healthinessReason: 'Много омега-3 и клетчатки',
        items: [
          {
            name: 'Лосось',
            calories: 280,
            protein: 24,
            fat: 18,
            carbs: 0,
            fiber: 0,
            grams: 140,
          },
        ],
      },
      {
        id: 'meal-a-2',
        timestamp: '2026-12-09T14:00:00.000Z',
        name: 'Цезарь с курицей',
        totalCalories: 410,
        protein: 32,
        fat: 16,
        carbs: 28,
        fiber: 4,
        foodType: 'salad',
      },
    ],
  },
  {
    userId: 'friend-b',
    displayName: 'Мария',
    username: 'maria',
    sharePhotosToFriends: false,
    latestMealAt: '2026-12-09T15:00:00.000Z',
    meals: [
      {
        id: 'meal-b-1',
        timestamp: '2026-12-09T15:00:00.000Z',
        name: 'Пицца Пепперони',
        totalCalories: 820,
        protein: 36,
        fat: 34,
        carbs: 92,
        fiber: 3,
        foodType: 'pizza',
        photoIds: [privatePhotoId],
        healthiness: 4,
        items: [
          {
            name: 'Пицца тесто и пепперони',
            calories: 820,
            protein: 36,
            fat: 34,
            carbs: 92,
            fiber: 3,
            grams: 400,
          },
        ],
      },
    ],
  },
];

function fireStagePointer(
  target: HTMLElement,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  opts: { pointerId?: number; clientX?: number; clientY?: number } = {},
) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX: opts.clientX ?? 0,
    clientY: opts.clientY ?? 0,
  });
  Object.defineProperty(event, 'pointerId', {
    value: opts.pointerId ?? 1,
  });
  fireEvent(target, event);
}

function renderViewer(
  props?: Partial<React.ComponentProps<typeof FriendStoriesViewer>>,
) {
  const onClose = props?.onClose ?? vi.fn();
  return {
    onClose,
    ...render(
      <MemoryRouter>
        <FriendStoriesViewer
          open
          groups={groupsFixture}
          initialGroupIndex={0}
          initialSlideIndex={0}
          onClose={onClose}
          {...props}
        />
      </MemoryRouter>,
    ),
  };
}

describe('FriendStoriesViewer', () => {
  beforeEach(() => {
    localStorage.clear();
    useSeenStoriesStore.getState().clearSeenStories();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('loads and displays meal photo when sharePhotosToFriends is true and marks active meal seen', async () => {
    const fetchPhotoSpy = vi
      .spyOn(sharedLib, 'fetchFriendMealPhotoBlobApi')
      .mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }));

    renderViewer();

    await waitFor(() => {
      expect(screen.getByTestId('story-meal-photo')).toBeInTheDocument();
    });
    expect(fetchPhotoSpy).toHaveBeenCalledWith('friend-a', photoId1);
    expect(screen.getByText('Боул с лососем')).toBeInTheDocument();
    expect(screen.getByTestId('story-kbju-trigger')).toHaveTextContent('540');
    expect(useSeenStoriesStore.getState().seenByMealId['meal-a-1']).toBeTypeOf(
      'number',
    );
  });

  it('never fetches photos and renders food-type icon placeholder when sharePhotosToFriends is false', () => {
    const fetchPhotoSpy = vi
      .spyOn(sharedLib, 'fetchFriendMealPhotoBlobApi')
      .mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }));

    renderViewer({ initialGroupIndex: 1, initialSlideIndex: 0 });

    expect(fetchPhotoSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId('story-meal-photo')).not.toBeInTheDocument();
    const placeholder = screen.getByTestId('story-food-type-placeholder');
    expect(placeholder).toHaveTextContent('Пицца');
    expect(placeholder).toHaveTextContent('Пицца Пепперони');
  });

  it('opens detailed KBJU sheet on KBJU click and pauses/resumes timer', async () => {
    vi.useFakeTimers({
      toFake: [
        'Date',
        'setTimeout',
        'clearTimeout',
        'requestAnimationFrame',
        'cancelAnimationFrame',
      ],
    });
    vi.spyOn(sharedLib, 'fetchFriendMealPhotoBlobApi').mockResolvedValue(
      new Blob(['img'], { type: 'image/jpeg' }),
    );

    const onClose = vi.fn();
    renderViewer({ initialGroupIndex: 1, initialSlideIndex: 0, onClose });

    fireEvent.click(screen.getByTestId('story-kbju-trigger'));

    expect(screen.getByTestId('story-meal-detail-sheet')).toBeInTheDocument();
    expect(screen.getByText('Пицца тесто и пепперони')).toBeInTheDocument();
    expect(screen.getByText('Полезность 4/10')).toBeInTheDocument();

    // While detail sheet is open, advancing beyond STORY_DURATION_MS must NOT advance/close
    act(() => {
      vi.advanceTimersByTime(STORY_DURATION_MS + 1000);
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId('story-meal-detail-sheet')).toBeInTheDocument();

    // Close detail sheet via Escape, then timer resumes and closes after last slide
    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(
      screen.queryByTestId('story-meal-detail-sheet'),
    ).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(STORY_DURATION_MS + 200);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('navigates slides and friends with tap left/right and Arrow keys, and pauses on hold', () => {
    vi.useFakeTimers({
      toFake: [
        'Date',
        'setTimeout',
        'clearTimeout',
        'requestAnimationFrame',
        'cancelAnimationFrame',
      ],
    });
    vi.spyOn(sharedLib, 'fetchFriendMealPhotoBlobApi').mockResolvedValue(
      new Blob(['img'], { type: 'image/jpeg' }),
    );
    const onClose = vi.fn();
    renderViewer({ onClose });

    const stage = screen.getByTestId('story-viewer-stage');
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 390,
      height: 800,
      right: 390,
      bottom: 800,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // Quick tap on right (>30% of width) -> meal-a-2
    act(() => {
      fireStagePointer(stage, 'pointerdown', { pointerId: 1, clientX: 300, clientY: 200 });
      vi.advanceTimersByTime(50);
      fireStagePointer(stage, 'pointerup', { pointerId: 1, clientX: 300, clientY: 200 });
    });
    expect(screen.getByText('Цезарь с курицей')).toBeInTheDocument();

    // Quick tap on left (<30% of width) -> back to meal-a-1
    act(() => {
      fireStagePointer(stage, 'pointerdown', { pointerId: 2, clientX: 20, clientY: 200 });
      vi.advanceTimersByTime(50);
      fireStagePointer(stage, 'pointerup', { pointerId: 2, clientX: 20, clientY: 200 });
    });
    expect(screen.getByText('Боул с лососем')).toBeInTheDocument();

    // Hold >= 220ms does NOT advance on release
    act(() => {
      fireStagePointer(stage, 'pointerdown', { pointerId: 3, clientX: 300, clientY: 200 });
      vi.advanceTimersByTime(300);
      fireStagePointer(stage, 'pointerup', { pointerId: 3, clientX: 300, clientY: 200 });
    });
    expect(screen.getByText('Боул с лососем')).toBeInTheDocument();

    // ArrowRight -> meal-a-2 -> friend-b meal-b-1 -> close
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('Цезарь с курицей')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('Пицца Пепперони')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('auto-advances after STORY_DURATION_MS', () => {
    vi.useFakeTimers({
      toFake: [
        'Date',
        'setTimeout',
        'clearTimeout',
        'requestAnimationFrame',
        'cancelAnimationFrame',
      ],
    });
    vi.spyOn(sharedLib, 'fetchFriendMealPhotoBlobApi').mockResolvedValue(
      new Blob(['img'], { type: 'image/jpeg' }),
    );
    const onClose = vi.fn();
    renderViewer({ initialGroupIndex: 0, initialSlideIndex: 1, onClose });

    expect(screen.getByText('Цезарь с курицей')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(STORY_DURATION_MS + 200);
    });

    expect(screen.getByText('Пицца Пепперони')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(STORY_DURATION_MS + 200);
    });

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
