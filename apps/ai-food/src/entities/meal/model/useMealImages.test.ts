import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/lib', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/lib')>();
  return {
    ...actual,
    getMealImageSrc: vi.fn(),
    fetchRemoteMealImageSrc: vi.fn(),
  };
});

import { fetchRemoteMealImageSrc, getMealImageSrc } from '@/shared/lib';
import { useMealImages } from './useMealImages';

const getSrc = vi.mocked(getMealImageSrc);
const fetchRemoteSrc = vi.mocked(fetchRemoteMealImageSrc);

describe('useMealImages', () => {
  beforeEach(() => {
    getSrc.mockReset();
    fetchRemoteSrc.mockReset();
  });

  it('is settled immediately when there are no URIs', () => {
    const { result } = renderHook(() => useMealImages([]));
    expect(result.current).toMatchObject({ srcs: [], settled: true });
    expect(typeof result.current.onImageError).toBe('function');
  });

  it('marks settled after lookups finish, including missing files', async () => {
    getSrc.mockRejectedValue(new Error('not found'));
    const { result } = renderHook(() =>
      useMealImages(['meal-images/gone.jpg']),
    );
    expect(result.current.settled).toBe(false);
    await waitFor(() => {
      expect(result.current).toMatchObject({ srcs: [null], settled: true });
    });
  });

  it('returns display URLs when files resolve', async () => {
    getSrc.mockResolvedValue('data:image/jpeg;base64,abc');
    const { result } = renderHook(() =>
      useMealImages(['meal-images/a.jpg']),
    );
    await waitFor(() => {
      expect(result.current).toMatchObject({
        srcs: ['data:image/jpeg;base64,abc'],
        settled: true,
      });
    });
  });

  it('retries native URLs via fetchRemoteMealImageSrc on error and replaces slot on hit or clears on miss', async () => {
    getSrc
      .mockResolvedValueOnce('https://localhost/_capacitor_file_/a.jpg')
      .mockResolvedValueOnce('capacitor://localhost/b.jpg');
    fetchRemoteSrc
      .mockResolvedValueOnce('blob:s3-a')
      .mockResolvedValueOnce(null);

    const { result } = renderHook(() =>
      useMealImages(['meal-images/a.jpg', 'meal-images/b.jpg']),
    );

    await waitFor(() => expect(result.current.settled).toBe(true));

    await act(async () => {
      result.current.onImageError(0);
      result.current.onImageError(1);
    });

    await waitFor(() => {
      expect(result.current.srcs).toEqual(['blob:s3-a', null]);
    });
    expect(fetchRemoteSrc).toHaveBeenCalledWith('meal-images/a.jpg');
    expect(fetchRemoteSrc).toHaveBeenCalledWith('meal-images/b.jpg');
  });

  it('immediately clears blob or data URL onImageError without calling S3', async () => {
    getSrc.mockResolvedValue('blob:broken');

    const { result } = renderHook(() =>
      useMealImages(['meal-images/a.jpg']),
    );

    await waitFor(() => expect(result.current.srcs).toEqual(['blob:broken']));

    await act(async () => {
      result.current.onImageError(0);
    });

    expect(result.current.srcs).toEqual([null]);
    expect(fetchRemoteSrc).not.toHaveBeenCalled();
  });
});
