import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { capacitorStorage } from '@/shared/lib';

interface SharePhotosPromptState {
  dismissed: boolean;
  dismiss: () => void;
}

export const useSharePhotosPromptStore = create<SharePhotosPromptState>()(
  persist(
    (set) => ({
      dismissed: false,
      dismiss: () => set({ dismissed: true }),
    }),
    {
      name: 'ai-food-share-photos-prompt',
      storage: createJSONStorage(() => capacitorStorage),
      partialize: (state) => ({ dismissed: state.dismissed }),
    },
  ),
);
