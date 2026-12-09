export interface RegisterSWOptions {
  immediate?: boolean;
  onNeedRefresh?: () => void;
  onNeedReload?: () => void;
  onOfflineReady?: () => void;
  onRegistered?: (registration: ServiceWorkerRegistration | undefined) => void;
  onRegisteredSW?: (
    swUrl: string,
    registration: ServiceWorkerRegistration | undefined,
  ) => void;
  onRegisterError?: (error: unknown) => void;
}

export function registerSW(
  _options: RegisterSWOptions = {},
): (reloadPage?: boolean) => Promise<void> {
  return async (_reloadPage = true) => undefined;
}
