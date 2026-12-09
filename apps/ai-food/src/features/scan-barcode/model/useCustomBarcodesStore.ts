import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { capacitorStorage } from '@/shared/lib';
import {
  normalizeBarcode,
  type OffProduct,
} from '../api/fetchProductByBarcode';

export interface CustomBarcodeProduct extends OffProduct {
  isLocal: true;
  updatedAt: string;
}

export type CustomBarcodeInput = Omit<
  CustomBarcodeProduct,
  'isLocal' | 'updatedAt'
>;

interface CustomBarcodesState {
  products: Record<string, CustomBarcodeProduct>;
  getByCode: (rawCode: string) => CustomBarcodeProduct | null;
  upsertProduct: (input: CustomBarcodeInput) => CustomBarcodeProduct;
  removeProduct: (rawCode: string) => void;
}

export const useCustomBarcodesStore = create<CustomBarcodesState>()(
  persist(
    (set, get) => ({
      products: {},
      getByCode: (rawCode) => {
        const code = normalizeBarcode(rawCode);
        if (!code) return null;
        return get().products[code] ?? null;
      },
      upsertProduct: (input) => {
        const code = normalizeBarcode(input.code);
        const saved: CustomBarcodeProduct = {
          ...input,
          code,
          name: input.name.trim(),
          brands: input.brands?.trim() || undefined,
          servingSize: input.servingSize?.trim() || undefined,
          isLocal: true,
          updatedAt: new Date().toISOString(),
        };
        set((state) => ({
          products: {
            ...state.products,
            [code]: saved,
          },
        }));
        return saved;
      },
      removeProduct: (rawCode) => {
        const code = normalizeBarcode(rawCode);
        if (!code) return;
        set((state) => {
          if (!(code in state.products)) return state;
          const next = { ...state.products };
          delete next[code];
          return { products: next };
        });
      },
    }),
    {
      name: 'ai-food-custom-barcodes',
      storage: createJSONStorage(() => capacitorStorage),
      partialize: (state) => ({ products: state.products }),
    },
  ),
);
