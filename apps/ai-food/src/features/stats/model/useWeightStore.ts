import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { capacitorStorage } from '@/shared/lib';

export interface WeightEntry {
  id: string;
  /** Local calendar day as YYYY-MM-DD */
  date: string;
  kg: number;
  clientUpdatedAt?: string;
}

export type WeightPendingDelete = { id: string; clientUpdatedAt: string };

interface WeightState {
  entries: WeightEntry[];
  /** Soft-delete clocks awaiting server sync (D-03). */
  pendingDeletes: WeightPendingDelete[];
  /** Target weight in kg; null until seeded from profile */
  goalKg: number | null;
  addEntry: (kg: number, date?: Date) => void;
  updateEntry: (id: string, kg: number, date: Date) => void;
  /** Record tombstone clock then remove locally (confirm-delete). */
  recordPendingDelete: (id: string, clientUpdatedAt?: string) => void;
  setGoalKg: (kg: number) => void;
  ensureGoalKg: (seed: number) => void;
  /** Write onboarding weight into the log for planStartDate and set goal. */
  seedFromOnboarding: (kg: number, dateYmd: string, goalKg: number) => void;
}

function nowClock(): string {
  return new Date().toISOString();
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function clampKg(kg: number): number {
  return Math.min(300, Math.max(20, Math.round(kg * 10) / 10));
}

export const useWeightStore = create<WeightState>()(
  persist(
    (set, get) => ({
      entries: [],
      pendingDeletes: [],
      goalKg: null,
      addEntry: (kg, date = new Date()) => {
        const dayKey = toLocalDateKey(date);
        const value = clampKg(kg);
        const id =
          typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `w-${Date.now()}`;
        const clientUpdatedAt = nowClock();

        set((state) => {
          const replaced = state.entries.filter((e) => e.date === dayKey);
          const nextDeletes = [...state.pendingDeletes];
          for (const old of replaced) {
            if (!nextDeletes.some((d) => d.id === old.id)) {
              nextDeletes.push({ id: old.id, clientUpdatedAt });
            } else {
              const idx = nextDeletes.findIndex((d) => d.id === old.id);
              nextDeletes[idx] = { id: old.id, clientUpdatedAt };
            }
          }
          const withoutSameDay = state.entries.filter((e) => e.date !== dayKey);
          const next = [
            ...withoutSameDay,
            { id, date: dayKey, kg: value, clientUpdatedAt },
          ].sort((a, b) => a.date.localeCompare(b.date));
          return { entries: next, pendingDeletes: nextDeletes };
        });
      },
      updateEntry: (id, kg, date) => {
        const dayKey = toLocalDateKey(date);
        const value = clampKg(kg);
        const clientUpdatedAt = nowClock();

        set((state) => {
          const target = state.entries.find((e) => e.id === id);
          if (!target) return state;

          const colliding = state.entries.filter(
            (e) => e.id !== id && e.date === dayKey,
          );
          const nextDeletes = [...state.pendingDeletes];
          for (const old of colliding) {
            const idx = nextDeletes.findIndex((d) => d.id === old.id);
            if (idx === -1) {
              nextDeletes.push({ id: old.id, clientUpdatedAt });
            } else {
              nextDeletes[idx] = { id: old.id, clientUpdatedAt };
            }
          }

          const next = state.entries
            .filter((e) => e.id === id || e.date !== dayKey)
            .map((e) =>
              e.id === id
                ? { ...e, date: dayKey, kg: value, clientUpdatedAt }
                : e,
            )
            .sort((a, b) => a.date.localeCompare(b.date));

          return { entries: next, pendingDeletes: nextDeletes };
        });
      },
      recordPendingDelete: (id, clientUpdatedAt) =>
        set((state) => {
          const clock = clientUpdatedAt ?? nowClock();
          const pendingDeletes = [
            ...state.pendingDeletes.filter((d) => d.id !== id),
            { id, clientUpdatedAt: clock },
          ];
          return {
            pendingDeletes,
            entries: state.entries.filter((e) => e.id !== id),
          };
        }),
      setGoalKg: (kg) => set({ goalKg: clampKg(kg) }),
      ensureGoalKg: (seed) => {
        if (get().goalKg != null) return;
        set({ goalKg: clampKg(seed) });
      },
      seedFromOnboarding: (kg, dateYmd, goalKg) => {
        const day = new Date(`${dateYmd}T12:00:00`);
        get().addEntry(kg, day);
        get().setGoalKg(goalKg);
      },
    }),
    {
      name: 'ai-food-weight',
      storage: createJSONStorage(() => capacitorStorage),
    },
  ),
);

export function latestWeightKg(
  entries: WeightEntry[],
  fallback?: number | null,
): number | null {
  if (entries.length === 0) return fallback ?? null;
  return entries[entries.length - 1].kg;
}
