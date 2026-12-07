import { beforeEach, describe, expect, it, vi } from 'vitest';

const readFile = vi.fn();
const fetchMissingMealPhotoIdsApi = vi.fn();
const uploadMealPhotoApi = vi.fn();
let mockUserToken: string | null = 'jwt';

vi.mock('@capacitor/filesystem', () => ({
  Directory: { Data: 'DATA' },
  Filesystem: {
    readFile: (...args: unknown[]) => readFile(...args),
  },
}));

vi.mock('@/features/auth', () => ({
  useAuthStore: {
    getState: () => ({ userToken: mockUserToken }),
  },
}));

vi.mock('@/shared/lib', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/lib')>();
  return {
    ...actual,
    compressImageForAi: vi.fn(async (file: File) => file),
    fetchMissingMealPhotoIdsApi: (...args: unknown[]) =>
      fetchMissingMealPhotoIdsApi(...args),
    uploadMealPhotoApi: (...args: unknown[]) => uploadMealPhotoApi(...args),
  };
});

import { useDiaryStore } from '@/entities/meal';
import { useFavoritesStore } from '@/features/favorites';
import { syncMealPhotos } from './syncMealPhotos';

const id1 = '11111111-1111-4111-8111-111111111111';
const id2 = '22222222-2222-4222-8222-222222222222';
const id3 = '33333333-3333-4333-8333-333333333333';

describe('syncMealPhotos', () => {
  beforeEach(() => {
    mockUserToken = 'jwt';
    readFile.mockReset();
    fetchMissingMealPhotoIdsApi.mockReset();
    uploadMealPhotoApi.mockReset();
    useDiaryStore.setState({
      meals: [
        {
          id: 'm1',
          timestamp: '2026-08-20T12:00:00.000Z',
          items: [],
          totalCalories: 200,
          imageUri: `meal-images/${id1}.jpg`,
          imageUris: [`meal-images/${id1}.jpg`, `meal-images/${id2}.jpg`],
        },
      ],
      pendingDeletes: [],
    });
    useFavoritesStore.setState({
      favorites: [
        {
          id: 'f1',
          sourceMealId: 'm2',
          name: 'Fav',
          items: [],
          totalCalories: 150,
          imageUri: `meal-images/${id3}.jpg`,
          createdAt: '2026-08-20T12:00:00.000Z',
        },
      ],
      pendingDeletes: [],
    });
  });

  it('no-ops when unauthenticated', async () => {
    mockUserToken = null;
    await syncMealPhotos();
    expect(fetchMissingMealPhotoIdsApi).not.toHaveBeenCalled();
  });

  it('queries /missing and uploads only missing photos present locally', async () => {
    fetchMissingMealPhotoIdsApi.mockResolvedValue([id1, id2]);
    readFile.mockImplementation(async ({ path }: { path: string }) => {
      if (path === `meal-images/${id1}.jpg`) {
        return { data: 'aGVsbG8=' };
      }
      throw new Error('missing locally');
    });
    uploadMealPhotoApi.mockResolvedValue('ok');

    await syncMealPhotos();

    expect(fetchMissingMealPhotoIdsApi).toHaveBeenCalledWith([id1, id2, id3]);
    expect(uploadMealPhotoApi).toHaveBeenCalledTimes(1);
    expect(uploadMealPhotoApi).toHaveBeenCalledWith(id1, expect.any(File));
  });

  it('stops early when photo storage returns 503 unavailable', async () => {
    fetchMissingMealPhotoIdsApi.mockResolvedValue([id1, id2, id3]);
    readFile.mockResolvedValue({ data: 'aGVsbG8=' });
    uploadMealPhotoApi.mockResolvedValue('unavailable');

    await syncMealPhotos();

    expect(uploadMealPhotoApi.mock.calls.length).toBeLessThanOrEqual(2);
    expect(uploadMealPhotoApi).not.toHaveBeenCalledWith(id3, expect.anything());
  });
});
