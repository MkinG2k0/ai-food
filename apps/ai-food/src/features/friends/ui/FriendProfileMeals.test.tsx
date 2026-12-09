import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useDiaryStore } from '@/entities/meal';
import { localDateKey } from '@/entities/streak';
import * as sharedLib from '@/shared/lib';
import { FriendProfileMeals } from './FriendProfileMeals';
import type { FriendProfileMeal } from '../api/friendsApi';

vi.mock('@/features/diary-sync', () => ({
  queueDiarySync: vi.fn(),
}));

const mocks = vi.hoisted(() => ({
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => mocks.toastSuccess(...args),
    error: (...args: unknown[]) => mocks.toastError(...args),
  },
}));

const targets = {
  kcal: 2000,
  protein: 100,
  fat: 70,
  carbs: 250,
};

function at(hour: number, minute = 0): Date {
  return new Date(2026, 7, 18, hour, minute, 0);
}

function meal(
  overrides: Partial<FriendProfileMeal> &
    Pick<FriendProfileMeal, 'id' | 'timestamp'>,
): FriendProfileMeal {
  return {
    name: 'Овсянка',
    totalCalories: 400,
    protein: 20,
    fat: 10,
    carbs: 50,
    ...overrides,
  };
}

function renderWithRouter(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('FriendProfileMeals', () => {
  beforeEach(() => {
    mocks.toastSuccess.mockReset();
    mocks.toastError.mockReset();
    useDiaryStore.setState({ meals: [], pendingDeletes: [], selectedDate: new Date() });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows empty copy when there are no meals', () => {
    renderWithRouter(<FriendProfileMeals meals={[]} targets={targets} />);
    expect(
      screen.getByText('За последние 7 дней приёмов пищи нет.'),
    ).toBeInTheDocument();
  });

  it('renders two КБ rings for the day', () => {
    const timestamp = at(8, 30).toISOString();
    const dateKey = localDateKey(at(8, 30));
    renderWithRouter(
      <FriendProfileMeals
        meals={[
          meal({
            id: 'm1',
            timestamp,
            totalCalories: 2000,
            protein: 100,
            fat: 70,
            carbs: 250,
          }),
        ]}
        targets={targets}
      />,
    );

    const rings = screen.getByTestId(`friend-day-rings-${dateKey}`);
    expect(rings).toHaveAttribute('data-has-rings', 'true');
    expect(rings).toHaveAttribute('data-ring-count', '2');
    expect(rings.querySelectorAll('[data-ring]')).toHaveLength(2);
    expect(rings.querySelector('[data-ring="kcal"]')).toBeTruthy();
    expect(rings.querySelector('[data-ring="protein"]')).toBeTruthy();
    expect(screen.getByText('цель')).toBeInTheDocument();
  });

  it('opens a day goal sheet with КБЖУ on row click', () => {
    renderWithRouter(
      <FriendProfileMeals
        meals={[
          meal({
            id: 'm1',
            timestamp: at(8, 15).toISOString(),
            name: 'Омлет',
            totalCalories: 500,
            protein: 40,
            fat: 20,
            carbs: 30,
          }),
        ]}
        targets={targets}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Подробнее о цели/ }));

    expect(
      screen.getByRole('heading', { level: 2, name: /вторник/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Калории')).toBeInTheDocument();
    expect(screen.getByText('Белки')).toBeInTheDocument();
    expect(screen.getByText('Жиры')).toBeInTheDocument();
    expect(screen.getByText('Углеводы')).toBeInTheDocument();
    expect(screen.getByText('осталось 1500 ккал')).toBeInTheDocument();
  });

  it('uses a time-of-day tile instead of a photo placeholder', () => {
    renderWithRouter(
      <FriendProfileMeals
        meals={[
          meal({
            id: 'm1',
            timestamp: at(8, 15).toISOString(),
            name: 'Омлет',
          }),
        ]}
        targets={targets}
      />,
    );

    expect(screen.getByLabelText('Завтрак')).toBeInTheDocument();
    expect(screen.getByText('Омлет')).toBeInTheDocument();
    expect(screen.queryByText('цель')).not.toBeInTheDocument();
  });

  it('loads and renders friend meal photo when photoIds and friendUserId provided', async () => {
    const spy = vi
      .spyOn(sharedLib, 'fetchFriendMealPhotoBlobApi')
      .mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }));
    const photoId = '11111111-1111-4111-8111-111111111111';

    renderWithRouter(
      <FriendProfileMeals
        friendUserId="friend-1"
        meals={[
          meal({
            id: 'm1',
            timestamp: at(8, 15).toISOString(),
            name: 'Омлет',
            photoIds: [photoId],
          }),
        ]}
        targets={targets}
      />,
    );

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith('friend-1', photoId);
      expect(
        screen.getByRole('button', { name: 'Открыть фото блюда' }),
      ).toBeInTheDocument();
    });
  });

  it('copies friend meal to own diary when copy button clicked', async () => {
    renderWithRouter(
      <FriendProfileMeals
        friendUserId="friend-1"
        meals={[
          meal({
            id: 'm1',
            timestamp: at(13, 0).toISOString(),
            name: 'Борщ с говядиной',
            totalCalories: 460,
            protein: 28,
            fat: 18,
            carbs: 42,
            items: [
              {
                name: 'Борщ',
                calories: 460,
                protein: 28,
                fat: 18,
                carbs: 42,
                fiber: 4,
                grams: 350,
              },
            ],
          }),
        ]}
        targets={targets}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Скопировать блюдо Борщ с говядиной себе' }),
    );

    await waitFor(() => {
      expect(useDiaryStore.getState().meals).toHaveLength(1);
    });
    const copied = useDiaryStore.getState().meals[0];
    expect(copied.name).toBe('Борщ с говядиной');
    expect(copied.totalCalories).toBe(460);
    expect(copied.items[0].grams).toBe(350);
    expect(mocks.toastSuccess).toHaveBeenCalledWith(
      'Блюдо скопировано в дневник',
      expect.objectContaining({
        action: expect.objectContaining({ label: 'Открыть' }),
      }),
    );
  });
});
