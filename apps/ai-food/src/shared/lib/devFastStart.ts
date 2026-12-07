export interface DevFastStartEnv {
  readonly DEV?: boolean;
  readonly MODE?: string;
  readonly VITE_DEV_FAST_START?: string;
}

export function isDevFastStartEnabled(
  env: DevFastStartEnv = import.meta.env,
): boolean {
  if (!env.DEV || env.MODE === 'test') return false;
  const raw = env.VITE_DEV_FAST_START?.trim().toLowerCase();
  return raw === 'true' || raw === '1';
}
