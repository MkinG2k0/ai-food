import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UsageSnapshot } from '@/features/auth';

const mocks = vi.hoisted(() => ({
  submitFood: vi.fn(),
  usage: undefined as UsageSnapshot | undefined,
  toastMessage: vi.fn(),
  showPaywall: vi.fn(),
}));

vi.mock('@/features/save-meal', () => ({
  useSaveMeal: () => mocks.submitFood,
}));

vi.mock('@/features/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/auth')>();
  return {
    ...actual,
    useUsage: () => ({ data: mocks.usage }),
  };
});

vi.mock('@/features/billing', () => ({
  showGenerationQuotaPaywall: (...args: unknown[]) => mocks.showPaywall(...args),
}));

vi.mock('sonner', () => ({
  toast: {
    message: (...args: unknown[]) => mocks.toastMessage(...args),
    error: vi.fn(),
  },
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
      onClose: () => void;
      children: React.ReactNode;
    }) => (open ? <div data-testid="add-food-sheet">{children}</div> : null),
  };
});

import { AddFoodSheet } from './AddFoodSheet';

function fileList(n: number): File[] {
  return Array.from(
    { length: n },
    (_, i) => new File([`x${i}`], `meal-${i}.jpg`, { type: 'image/jpeg' }),
  );
}

function renderSheet(): void {
  render(
    <MemoryRouter>
      <AddFoodSheet open onClose={vi.fn()} />
    </MemoryRouter>,
  );
}

function pickFiles(files: File[]): void {
  const input = screen.getByLabelText(/Выбор из галереи/);
  fireEvent.change(input, { target: { files } });
}

describe('AddFoodSheet gallery preview and comments', () => {
  beforeEach(() => {
    mocks.submitFood.mockReset();
    mocks.toastMessage.mockReset();
    mocks.showPaywall.mockReset();
    mocks.usage = {
      used: 0,
      limit: 50,
      remaining: null,
      authenticated: false,
      hasActiveSubscription: true,
      freeGenerationLimit: 50,
      authLoginGenerationBonus: 0,
    };
  });

  it('submits one meal per photo without comment when user clicks submit', () => {
    renderSheet();
    const picked = fileList(3);
    pickFiles(picked);

    expect(mocks.submitFood).not.toHaveBeenCalled();
    expect(screen.getByText('Фото (1/3)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Отправить (3)' }));

    expect(mocks.submitFood).toHaveBeenCalledTimes(3);
    for (let i = 0; i < 3; i += 1) {
      expect(mocks.submitFood).toHaveBeenNthCalledWith(i + 1, {
        image: picked[i],
      });
    }
    expect(
      mocks.submitFood.mock.calls.some(
        (call) => call[0] && typeof call[0] === 'object' && 'images' in call[0],
      ),
    ).toBe(false);
  });

  it('submits single gallery photo with comment in a single request', () => {
    renderSheet();
    const [photo] = fileList(1);
    pickFiles([photo]);

    expect(screen.getByText('Фото из галереи')).toBeInTheDocument();
    const textarea = screen.getByPlaceholderText(/Комментарий к блюду/);
    fireEvent.change(textarea, {
      target: { value: '  гречка 200 г без масла  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(mocks.submitFood).toHaveBeenCalledTimes(1);
    expect(mocks.submitFood).toHaveBeenCalledWith({
      image: photo,
      description: 'гречка 200 г без масла',
    });
  });

  it('supports per-photo comments and removing a photo in multi-select preview', () => {
    renderSheet();
    const picked = fileList(2);
    pickFiles(picked);

    const firstBox = screen.getByPlaceholderText(/Комментарий к фото №1/);
    fireEvent.change(firstBox, { target: { value: 'первое блюдо' } });

    fireEvent.click(screen.getByRole('button', { name: 'Выбрать фото 2' }));
    const secondBox = screen.getByPlaceholderText(/Комментарий к фото №2/);
    fireEvent.change(secondBox, { target: { value: 'второе блюдо' } });

    fireEvent.click(screen.getByRole('button', { name: 'Удалить фото 1' }));
    expect(screen.getByText('Фото из галереи')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));
    expect(mocks.submitFood).toHaveBeenCalledTimes(1);
    expect(mocks.submitFood).toHaveBeenCalledWith({
      image: picked[1],
      description: 'второе блюдо',
    });
  });

  it('caps at 10 and toasts', () => {
    renderSheet();
    pickFiles(fileList(11));

    expect(mocks.toastMessage).toHaveBeenCalledWith(
      'Можно выбрать не больше 10 фото',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Отправить (10)' }));
    expect(mocks.submitFood).toHaveBeenCalledTimes(10);
  });

  it('truncates to remaining quota and toasts', () => {
    mocks.usage = {
      used: 47,
      limit: 50,
      remaining: 3,
      authenticated: false,
      hasActiveSubscription: false,
      freeGenerationLimit: 50,
      authLoginGenerationBonus: 0,
    };
    renderSheet();
    pickFiles(fileList(7));

    expect(mocks.toastMessage).toHaveBeenCalledWith('Хватило на 3 из 7');
    fireEvent.click(screen.getByRole('button', { name: 'Отправить (3)' }));
    expect(mocks.submitFood).toHaveBeenCalledTimes(3);
  });

  it('opens paywall when quota is exhausted', () => {
    mocks.usage = {
      used: 50,
      limit: 50,
      remaining: 0,
      authenticated: false,
      hasActiveSubscription: false,
      freeGenerationLimit: 50,
      authLoginGenerationBonus: 0,
    };
    renderSheet();
    pickFiles(fileList(2));

    expect(mocks.submitFood).not.toHaveBeenCalled();
    expect(mocks.showPaywall).toHaveBeenCalled();
  });
});
