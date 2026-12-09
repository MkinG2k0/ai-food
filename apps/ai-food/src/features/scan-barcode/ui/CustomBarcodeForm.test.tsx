import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCustomBarcodesStore } from '../model/useCustomBarcodesStore';
import { CustomBarcodeForm } from './CustomBarcodeForm';

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn().mockResolvedValue({ value: null }),
    set: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('CustomBarcodeForm', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient();
    useCustomBarcodesStore.setState({ products: {} });
  });

  it('creates a local barcode product and updates query cache', () => {
    const onSaved = vi.fn();
    render(
      <QueryClientProvider client={queryClient}>
        <CustomBarcodeForm
          code="4601234567890"
          onSaved={onSaved}
          onCancel={vi.fn()}
        />
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByLabelText('Название'), {
      target: { value: 'Кефир 2.5%' },
    });
    fireEvent.change(screen.getByLabelText('Порция, г'), {
      target: { value: '250' },
    });
    fireEvent.change(screen.getByLabelText('Калории, ккал'), {
      target: { value: '50' },
    });
    fireEvent.change(screen.getByLabelText('Белки, г'), {
      target: { value: '3' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(onSaved).toHaveBeenCalledTimes(1);
    const saved = useCustomBarcodesStore
      .getState()
      .getByCode('4601234567890');
    expect(saved?.name).toBe('Кефир 2.5%');
    expect(saved?.servingSize).toBe('250 г');
    expect(saved?.per100g.calories).toBe(50);
    expect(saved?.per100g.protein).toBe(3);
    expect(
      queryClient.getQueryData(['openfoodfacts', 'product', '4601234567890']),
    ).toEqual(saved);
  });
});
