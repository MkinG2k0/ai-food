import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { useSettingsStore } from '@/features/settings';
import { queueSettingsSync } from '@/features/settings-sync';
import { useSharePhotosPromptStore } from '@/features/friends';
import { NewsSharePhotosAction } from './NewsSharePhotosAction';

vi.mock('@/features/settings-sync', () => ({
  queueSettingsSync: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn() },
}));

const action = {
  id: 'share-photos-to-friends' as const,
  label: 'Дать доступ к фото друзьям',
};

describe('NewsSharePhotosAction', () => {
  beforeEach(() => {
    useSettingsStore.setState({ sharePhotosToFriends: false });
    useSharePhotosPromptStore.setState({ dismissed: false });
    vi.mocked(queueSettingsSync).mockClear();
    vi.mocked(toast.success).mockClear();
  });

  it('enables photo sharing for friends', async () => {
    const user = userEvent.setup();
    render(<NewsSharePhotosAction action={action} />);

    await user.click(
      await screen.findByRole('button', { name: 'Дать доступ к фото друзьям' }),
    );

    expect(useSettingsStore.getState().sharePhotosToFriends).toBe(true);
    expect(queueSettingsSync).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith(
      'Друзья увидят фото ваших приёмов за 7 дней',
    );
    expect(
      screen.getByRole('button', { name: 'Доступ к фото включён' }),
    ).toBeDisabled();
  });

  it('stays disabled when access is already on', async () => {
    useSettingsStore.setState({ sharePhotosToFriends: true });
    render(<NewsSharePhotosAction action={action} />);

    expect(
      await screen.findByRole('button', { name: 'Доступ к фото включён' }),
    ).toBeDisabled();
    expect(queueSettingsSync).not.toHaveBeenCalled();
  });

  it('hides the button when the close control is pressed', async () => {
    const user = userEvent.setup();
    render(<NewsSharePhotosAction action={action} />);

    await user.click(await screen.findByRole('button', { name: 'Убрать' }));

    expect(
      screen.queryByRole('button', { name: 'Дать доступ к фото друзьям' }),
    ).not.toBeInTheDocument();
    expect(useSharePhotosPromptStore.getState().dismissed).toBe(true);
  });
});
