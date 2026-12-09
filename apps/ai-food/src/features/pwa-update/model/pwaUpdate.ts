import { registerSW } from 'virtual:pwa-register';

export type CheckForUpdateResult =
  | 'available'
  | 'uptodate'
  | 'unsupported'
  | 'error';

type NeedRefreshListener = (needRefresh: boolean) => void;

const UPDATE_CHECK_TIMEOUT_MS = 12_000;
const PERIODIC_UPDATE_MS = 60 * 60 * 1000;
const APPLY_RELOAD_FALLBACK_MS = 1_500;

let registration: ServiceWorkerRegistration | undefined;
let needRefresh = false;
let reloadTriggered = false;
const listeners = new Set<NeedRefreshListener>();

function reloadPageOnce(): void {
  if (reloadTriggered || typeof window === 'undefined') return;
  reloadTriggered = true;
  window.location.reload();
}

function setNeedRefresh(next: boolean) {
  if (needRefresh === next) return;
  needRefresh = next;
  for (const listener of listeners) {
    listener(needRefresh);
  }
}

function bindRegistration(reg: ServiceWorkerRegistration | undefined) {
  if (!reg || registration === reg) return;
  registration = reg;
}

/** Register the PWA service worker (web only). Call once from main.tsx. */
export function startPwaUpdateRegistration(): void {
  registerSW({
    immediate: true,
    onNeedRefresh() {
      setNeedRefresh(true);
    },
    onNeedReload() {
      reloadPageOnce();
    },
    onRegisteredSW(_swUrl, reg) {
      bindRegistration(reg);
      if (!reg) return;
      // Keep checking in the background so a waiting worker can appear
      // before the user opens Settings.
      window.setInterval(() => {
        void reg.update().catch(() => undefined);
      }, PERIODIC_UPDATE_MS);
    },
    onRegisterError() {
      registration = undefined;
    },
  });
}

export function isAppUpdateAvailable(): boolean {
  return needRefresh || Boolean(registration?.waiting);
}

export function subscribeAppUpdateAvailable(
  listener: NeedRefreshListener
): () => void {
  listeners.add(listener);
  listener(isAppUpdateAvailable());
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Ask the service worker to check for a new version.
 * Resolves `available` when a waiting worker is present (or appears during the check).
 */
export async function checkForAppUpdate(): Promise<CheckForUpdateResult> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return 'unsupported';
  }

  if (isAppUpdateAvailable()) {
    return 'available';
  }

  let reg = registration;
  if (!reg) {
    try {
      reg = (await navigator.serviceWorker.getRegistration()) ?? undefined;
      bindRegistration(reg);
    } catch {
      return 'error';
    }
  }

  if (!reg) {
    return 'unsupported';
  }

  if (reg.waiting) {
    setNeedRefresh(true);
    return 'available';
  }

  return new Promise<CheckForUpdateResult>((resolve) => {
    let settled = false;
    const cleanups: Array<() => void> = [];

    const finish = (result: CheckForUpdateResult) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      reg.removeEventListener('updatefound', onUpdateFound);
      for (const cleanup of cleanups) {
        cleanup();
      }
      if (result === 'available') {
        setNeedRefresh(true);
      }
      resolve(result);
    };

    const onInstallingStateChange = (installing: ServiceWorker) => {
      if (installing.state === 'installed') {
        // A controller means this is an update, not the first install.
        if (navigator.serviceWorker.controller) {
          finish('available');
        } else {
          finish('uptodate');
        }
        return;
      }
      if (installing.state === 'redundant') {
        if (reg.waiting) {
          finish('available');
        } else if (!reg.installing) {
          finish('error');
        }
      }
    };

    const attachInstalling = (installing: ServiceWorker) => {
      const handler = () => {
        onInstallingStateChange(installing);
      };
      installing.addEventListener('statechange', handler);
      cleanups.push(() => {
        installing.removeEventListener('statechange', handler);
      });
      // Already installed by the time we attach (rare race).
      onInstallingStateChange(installing);
    };

    const onUpdateFound = () => {
      const installing = reg.installing;
      if (!installing) return;
      attachInstalling(installing);
    };

    const timeoutId = window.setTimeout(() => {
      if (reg.waiting || needRefresh) {
        finish('available');
      } else {
        finish('uptodate');
      }
    }, UPDATE_CHECK_TIMEOUT_MS);

    if (reg.installing) {
      attachInstalling(reg.installing);
    }

    reg.addEventListener('updatefound', onUpdateFound);

    void reg.update().catch(() => {
      finish('error');
    });
  });
}

/** Activate the waiting service worker and reload to the new site build. */
export async function applyAppUpdate(): Promise<void> {
  if (typeof window === 'undefined') return;

  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    reloadPageOnce();
    return;
  }

  let reg = registration;
  if (!reg) {
    try {
      reg = (await navigator.serviceWorker.getRegistration()) ?? undefined;
      bindRegistration(reg);
    } catch {
      reg = undefined;
    }
  }

  const waiting = reg?.waiting;
  if (!waiting) {
    reloadPageOnce();
    return;
  }

  // Handle SKIP_WAITING -> reload directly instead of relying on workbox-window's
  // internal `waiting` / `isUpdate` state, which misses reload on race or initial install.
  await new Promise<void>((resolve) => {
    let settled = false;

    const finishAndReload = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(fallbackTimer);
      navigator.serviceWorker.removeEventListener(
        'controllerchange',
        onControllerChange,
      );
      waiting.removeEventListener('statechange', onWaitingStateChange);
      reloadPageOnce();
      resolve();
    };

    const onControllerChange = () => {
      finishAndReload();
    };

    const onWaitingStateChange = () => {
      if (waiting.state === 'activated' || waiting.state === 'redundant') {
        finishAndReload();
      }
    };

    const fallbackTimer = window.setTimeout(() => {
      finishAndReload();
    }, APPLY_RELOAD_FALLBACK_MS);

    navigator.serviceWorker.addEventListener(
      'controllerchange',
      onControllerChange,
    );
    waiting.addEventListener('statechange', onWaitingStateChange);

    try {
      waiting.postMessage({ type: 'SKIP_WAITING' });
    } catch {
      finishAndReload();
      return;
    }

    onWaitingStateChange();
  });
}
