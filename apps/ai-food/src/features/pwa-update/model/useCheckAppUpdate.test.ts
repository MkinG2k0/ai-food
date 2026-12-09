import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { toast } from 'sonner';
import { useCheckAppUpdate } from './useCheckAppUpdate';
import { applyAppUpdate, checkForAppUpdate } from './pwaUpdate';

vi.mock('./pwaUpdate', () => ({
  checkForAppUpdate: vi.fn(),
  applyAppUpdate: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    message: vi.fn(),
    error: vi.fn(),
  },
}));

describe('useCheckAppUpdate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(checkForAppUpdate).mockReset();
    vi.mocked(applyAppUpdate).mockReset();
    vi.mocked(toast.error).mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('recovers from applying state if page remains open after applyAppUpdate resolves', async () => {
    vi.mocked(checkForAppUpdate).mockResolvedValue('available');
    vi.mocked(applyAppUpdate).mockResolvedValue(undefined);

    const { result } = renderHook(() => useCheckAppUpdate());

    await act(async () => {
      await result.current.checkForUpdate();
    });
    expect(result.current.updateSheetOpen).toBe(true);

    await act(async () => {
      await result.current.applyUpdate();
    });
    expect(result.current.applying).toBe(true);

    // While applying, closing is blocked
    act(() => {
      result.current.closeUpdateSheet();
    });
    expect(result.current.updateSheetOpen).toBe(true);

    // If the page did not unload after the recovery window, unlock UI and inform user
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    expect(result.current.applying).toBe(false);
    expect(toast.error).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.closeUpdateSheet();
    });
    expect(result.current.updateSheetOpen).toBe(false);
  });

  it('resets applying and shows error toast if applyAppUpdate rejects', async () => {
    vi.mocked(checkForAppUpdate).mockResolvedValue('available');
    vi.mocked(applyAppUpdate).mockRejectedValue(new Error('boom'));

    const { result } = renderHook(() => useCheckAppUpdate());

    await act(async () => {
      await result.current.checkForUpdate();
    });

    await act(async () => {
      await result.current.applyUpdate();
    });

    expect(result.current.applying).toBe(false);
    expect(toast.error).toHaveBeenCalledTimes(1);
  });
});
