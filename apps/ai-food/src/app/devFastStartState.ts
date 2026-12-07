import { create } from 'zustand';
import { isDevFastStartEnabled } from '@/shared/lib';

interface DevFastStartState {
  ready: boolean;
  setReady: (ready: boolean) => void;
}

export const useDevFastStartStore = create<DevFastStartState>((set) => ({
  ready: !isDevFastStartEnabled(),
  setReady: (ready) => set({ ready }),
}));
