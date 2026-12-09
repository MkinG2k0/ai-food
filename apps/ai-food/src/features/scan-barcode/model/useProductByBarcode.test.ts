import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCustomBarcodesStore } from './useCustomBarcodesStore';
import { useProductByBarcode } from './useProductByBarcode';

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn().mockResolvedValue({ value: null }),
    set: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  },
}));

const mocks = vi.hoisted(() => ({
  fetchProductByBarcode: vi.fn(),
}));

vi.mock('../api/fetchProductByBarcode', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../api/fetchProductByBarcode')>();
  return {
    ...actual,
    fetchProductByBarcode: (...args: unknown[]) =>
      mocks.fetchProductByBarcode(...args),
  };
});

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
}

describe('useProductByBarcode', () => {
  beforeEach(() => {
    mocks.fetchProductByBarcode.mockReset();
    useCustomBarcodesStore.setState({ products: {} });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('returns local custom barcode without calling Open Food Facts', async () => {
    useCustomBarcodesStore.getState().upsertProduct({
      code: '4601234567890',
      name: 'Локальный йогурт',
      servingSize: '150 г',
      per100g: { calories: 80, protein: 4, fat: 3, carbs: 9, fiber: 0 },
    });

    const { result } = renderHook(
      () => useProductByBarcode('4601234567890'),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.name).toBe('Локальный йогурт');
    expect(result.current.data?.isLocal).toBe(true);
    expect(mocks.fetchProductByBarcode).not.toHaveBeenCalled();
  });

  it('falls back to fetchProductByBarcode when not in local store', async () => {
    mocks.fetchProductByBarcode.mockResolvedValue({
      code: '4609999999999',
      name: 'Сырок',
      per100g: { calories: 350, protein: 8, fat: 25, carbs: 24, fiber: 0 },
    });

    const { result } = renderHook(
      () => useProductByBarcode('4609999999999'),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mocks.fetchProductByBarcode).toHaveBeenCalledWith('4609999999999');
    expect(result.current.data?.name).toBe('Сырок');
  });
});
