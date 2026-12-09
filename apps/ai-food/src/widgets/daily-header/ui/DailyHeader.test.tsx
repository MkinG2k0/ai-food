import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  devFastStartEnabled: false,
  openStreakSheet: vi.fn(),
  closeStreakSheet: vi.fn(),
  markCelebrated: vi.fn(),
  hydrated: true,
  shouldCelebrate: true,
}));

vi.mock('@/shared/lib', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/lib')>();
  return {
    ...actual,
    isDevFastStartEnabled: () => mocks.devFastStartEnabled,
    useSearchParamSheet: () => ({
      isOpen: false,
      open: mocks.openStreakSheet,
      close: mocks.closeStreakSheet,
    }),
  };
});

vi.mock('@/entities/meal', () => ({
  useDiaryStore: (selector: (s: { meals: never[] }) => unknown) =>
    selector({ meals: [] }),
}));

vi.mock('@/features/onboarding', () => ({
  useProfileStore: (selector: (s: { targets: null }) => unknown) =>
    selector({ targets: null }),
}));

vi.mock('@/features/settings', () => ({
  useSettingsStore: (
    selector: (s: { calendarRings: Record<string, boolean> }) => unknown,
  ) => selector({ calendarRings: {} }),
}));

vi.mock('@/features/friends', () => ({
  FriendsBellButton: () => null,
  FriendsStoriesBar: () => null,
}));

vi.mock('@/features/streak', () => ({
  StreakSheet: () => null,
  useStreak: () => ({
    hydrated: mocks.hydrated,
    markCelebrated: mocks.markCelebrated,
    snapshot: {
      currentLength: 5,
      shouldCelebrate: mocks.shouldCelebrate,
    },
  }),
}));

vi.mock('./WeekStrip', () => ({
  WeekStrip: () => null,
}));

vi.mock('./NutritionSummaryCard', () => ({
  NutritionSummaryCard: () => null,
}));

vi.mock('./DailyBudgetSheet', () => ({
  DailyBudgetSheet: () => null,
}));

import { DailyHeader } from './DailyHeader';

function renderHeader() {
  return render(
    <MemoryRouter>
      <DailyHeader
        selectedDate={new Date('2026-12-07T12:00:00')}
        weekOffset={0}
        onDaySelect={vi.fn()}
        onWeekChange={vi.fn()}
      />
    </MemoryRouter>,
  );
}

describe('DailyHeader', () => {
  beforeEach(() => {
    mocks.devFastStartEnabled = false;
    mocks.hydrated = true;
    mocks.shouldCelebrate = true;
    mocks.openStreakSheet.mockReset();
    mocks.closeStreakSheet.mockReset();
    mocks.markCelebrated.mockReset();
  });

  it('auto-opens streak celebration when dev fast-start is disabled', () => {
    renderHeader();

    expect(mocks.openStreakSheet).toHaveBeenCalledTimes(1);
    expect(mocks.markCelebrated).toHaveBeenCalledTimes(1);
  });

  it('suppresses auto-opening streak celebration when dev fast-start is enabled', () => {
    mocks.devFastStartEnabled = true;

    renderHeader();

    expect(mocks.openStreakSheet).not.toHaveBeenCalled();
    expect(mocks.markCelebrated).not.toHaveBeenCalled();
  });
});
