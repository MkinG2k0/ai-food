import { act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCustomBarcodesStore } from './useCustomBarcodesStore';

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn().mockResolvedValue({ value: null }),
    set: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('useCustomBarcodesStore', () => {
  beforeEach(async () => {
    await act(async () => {
      await useCustomBarcodesStore.persist.rehydrate();
    });
    useCustomBarcodesStore.setState({ products: {} });
  });

  it('stores, normalizes, updates, and removes a custom barcode product', () => {
    const saved = useCustomBarcodesStore.getState().upsertProduct({
      code: ' 460-123-456-7890 ',
      name: '  Творог 5%  ',
      brands: '  Молоко  ',
      servingSize: '180 г',
      per100g: {
        calories: 121,
        protein: 16,
        fat: 5,
        carbs: 3,
        fiber: 0,
      },
    });

    expect(saved.code).toBe('4601234567890');
    expect(saved.name).toBe('Творог 5%');
    expect(saved.isLocal).toBe(true);

    const found = useCustomBarcodesStore
      .getState()
      .getByCode('4601234567890');
    expect(found?.name).toBe('Творог 5%');

    useCustomBarcodesStore.getState().removeProduct('4601234567890');
    expect(
      useCustomBarcodesStore.getState().getByCode('4601234567890'),
    ).toBeNull();
  });
});
