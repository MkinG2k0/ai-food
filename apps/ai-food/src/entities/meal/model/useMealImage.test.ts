import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/lib', () => ({
  getMealImageSrc: vi.fn(),
  fetchRemoteMealImageSrc: vi.fn(),
}));

import { fetchRemoteMealImageSrc, getMealImageSrc } from '@/shared/lib';
import { useMealImage, useMealImageState } from './useMealImage';

describe('useMealImage', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('returns null when imageUri is undefined', () => {
    const { result } = renderHook(() => useMealImage(undefined));
    expect(result.current).toBeNull();
    expect(getMealImageSrc).not.toHaveBeenCalled();
  });

  it('resolves src from getMealImageSrc', async () => {
    vi.mocked(getMealImageSrc).mockResolvedValue('blob:meal-1');

    const { result } = renderHook(() => useMealImage('meal-images/abc.jpg'));

    await waitFor(() => expect(result.current).toBe('blob:meal-1'));
    expect(getMealImageSrc).toHaveBeenCalledWith('meal-images/abc.jpg');
  });

  it('clears src when imageUri becomes empty', async () => {
    vi.mocked(getMealImageSrc).mockResolvedValue('blob:meal-1');

    const { result, rerender } = renderHook(
      ({ uri }: { uri?: string }) => useMealImage(uri),
      { initialProps: { uri: 'meal-images/a.jpg' as string | undefined } },
    );

    await waitFor(() => expect(result.current).toBe('blob:meal-1'));

    rerender({ uri: undefined });
    await waitFor(() => expect(result.current).toBeNull());
  });

  it('revokes blob object URL on unmount', async () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.mocked(getMealImageSrc).mockResolvedValue('blob:temp-url');

    const { unmount } = renderHook(() => useMealImage('meal-images/x.jpg'));
    await waitFor(() => expect(getMealImageSrc).toHaveBeenCalled());

    await act(async () => {
      unmount();
    });

    expect(revokeSpy).toHaveBeenCalledWith('blob:temp-url');
    revokeSpy.mockRestore();
  });

  it('returns null when getMealImageSrc rejects', async () => {
    vi.mocked(getMealImageSrc).mockRejectedValue(new Error('missing'));

    const { result } = renderHook(() => useMealImage('meal-images/gone.jpg'));

    await waitFor(() => expect(result.current).toBeNull());
  });
});

describe('useMealImageState', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('reports loading=true while lookup is pending and loading=false after resolve or reject', async () => {
    let resolveSrc!: (value: string) => void;
    vi.mocked(getMealImageSrc).mockReturnValueOnce(
      new Promise<string>((resolve) => {
        resolveSrc = resolve;
      }),
    );

    const { result, rerender } = renderHook(
      ({ uri }: { uri?: string }) => useMealImageState(uri),
      { initialProps: { uri: 'meal-images/a.jpg' as string | undefined } },
    );

    expect(result.current.loading).toBe(true);
    expect(result.current.src).toBeNull();

    await act(async () => {
      resolveSrc('data:image/jpeg;base64,ok');
    });

    expect(result.current.loading).toBe(false);
    expect(result.current.src).toBe('data:image/jpeg;base64,ok');

    vi.mocked(getMealImageSrc).mockRejectedValueOnce(new Error('missing'));
    rerender({ uri: 'meal-images/b.jpg' });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.src).toBeNull();
  });

  it('fetches remote S3 photo on native file error and revokes blob on unmount', async () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.mocked(getMealImageSrc).mockResolvedValue(
      'https://localhost/_capacitor_file_/missing.jpg',
    );
    vi.mocked(fetchRemoteMealImageSrc).mockResolvedValue('blob:remote-s3');

    const { result, unmount } = renderHook(() =>
      useMealImageState('meal-images/native.jpg'),
    );

    await waitFor(() =>
      expect(result.current.src).toBe(
        'https://localhost/_capacitor_file_/missing.jpg',
      ),
    );

    await act(async () => {
      result.current.onError();
    });

    await waitFor(() => {
      expect(result.current.src).toBe('blob:remote-s3');
      expect(result.current.loading).toBe(false);
    });
    expect(fetchRemoteMealImageSrc).toHaveBeenCalledWith(
      'meal-images/native.jpg',
    );

    await act(async () => {
      unmount();
    });

    expect(revokeSpy).toHaveBeenCalledWith('blob:remote-s3');
    revokeSpy.mockRestore();
  });

  it('clears src and stops retrying when fetchRemoteMealImageSrc returns null', async () => {
    vi.mocked(getMealImageSrc).mockResolvedValue(
      'https://localhost/_capacitor_file_/missing.jpg',
    );
    vi.mocked(fetchRemoteMealImageSrc).mockResolvedValue(null);

    const { result } = renderHook(() =>
      useMealImageState('meal-images/native-miss.jpg'),
    );

    await waitFor(() =>
      expect(result.current.src).toBe(
        'https://localhost/_capacitor_file_/missing.jpg',
      ),
    );

    await act(async () => {
      result.current.onError();
    });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.src).toBeNull();
    });

    await act(async () => {
      result.current.onError();
    });

    expect(fetchRemoteMealImageSrc).toHaveBeenCalledTimes(1);
  });

  it('immediately clears blob or data URL onError without calling fetchRemoteMealImageSrc', async () => {
    vi.mocked(getMealImageSrc).mockResolvedValue('blob:broken');

    const { result } = renderHook(() =>
      useMealImageState('meal-images/blob.jpg'),
    );

    await waitFor(() => expect(result.current.src).toBe('blob:broken'));

    await act(async () => {
      result.current.onError();
    });

    expect(result.current.src).toBeNull();
    expect(result.current.loading).toBe(false);
    expect(fetchRemoteMealImageSrc).not.toHaveBeenCalled();
  });
});
