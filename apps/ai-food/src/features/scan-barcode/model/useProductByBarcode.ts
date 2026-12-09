import { useQuery } from '@tanstack/react-query';
import {
  fetchProductByBarcode,
  normalizeBarcode,
  type OffProduct,
} from '../api/fetchProductByBarcode';
import { useCustomBarcodesStore } from './useCustomBarcodesStore';

export type BarcodeLookupProduct = OffProduct & { isLocal?: boolean };

export function useProductByBarcode(rawCode: string | null) {
  const code = rawCode ? normalizeBarcode(rawCode) : '';
  return useQuery<BarcodeLookupProduct, Error>({
    queryKey: ['openfoodfacts', 'product', code],
    queryFn: async () => {
      const local = useCustomBarcodesStore.getState().getByCode(code);
      if (local) return local;
      return fetchProductByBarcode(code);
    },
    enabled: code.length >= 8,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
}
