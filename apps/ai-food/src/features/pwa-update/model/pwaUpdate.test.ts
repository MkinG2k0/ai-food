import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { registerSWMock } = vi.hoisted(() => ({
  registerSWMock: vi.fn(),
}));

vi.mock('virtual:pwa-register', () => ({
  registerSW: registerSWMock,
}));

type Listener = (event?: Event) => void;

function createEventTargetMock() {
  const listeners = new Map<string, Set<Listener>>();
  return {
    addEventListener(type: string, fn: Listener) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(fn);
    },
    removeEventListener(type: string, fn: Listener) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(type: string) {
      const event = new Event(type);
      for (const fn of listeners.get(type) ?? []) {
        fn(event);
      }
      return true;
    },
  };
}

function createFakeServiceWorker(initialState: ServiceWorkerState = 'installed') {
  const target = createEventTargetMock();
  return {
    state: initialState,
    postMessage: vi.fn(),
    addEventListener: target.addEventListener,
    removeEventListener: target.removeEventListener,
    setState(next: ServiceWorkerState) {
      this.state = next;
      target.dispatchEvent('statechange');
    },
  };
}

describe('pwaUpdate', () => {
  const originalServiceWorker = Object.getOwnPropertyDescriptor(
    navigator,
    'serviceWorker',
  );
  const originalLocation = window.location;
  let reloadMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    registerSWMock.mockReset();
    reloadMock = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, reload: reloadMock },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalServiceWorker) {
      Object.defineProperty(navigator, 'serviceWorker', originalServiceWorker);
    } else {
      delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker;
    }
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });

  function setupServiceWorkerEnv({
    waiting = null as ReturnType<typeof createFakeServiceWorker> | null,
    installing = null as ReturnType<typeof createFakeServiceWorker> | null,
    controller = {} as ServiceWorker | null,
  } = {}) {
    const swContainerTarget = createEventTargetMock();
    const regTarget = createEventTargetMock();
    const registration = {
      waiting,
      installing,
      update: vi.fn().mockResolvedValue(undefined),
      addEventListener: regTarget.addEventListener,
      removeEventListener: regTarget.removeEventListener,
      dispatchUpdateFound() {
        regTarget.dispatchEvent('updatefound');
      },
    };
    const container = {
      controller,
      getRegistration: vi.fn().mockResolvedValue(registration),
      addEventListener: swContainerTarget.addEventListener,
      removeEventListener: swContainerTarget.removeEventListener,
      dispatchControllerChange() {
        swContainerTarget.dispatchEvent('controllerchange');
      },
    };

    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: container,
    });

    return { registration, container };
  }

  it('posts SKIP_WAITING and reloads on controllerchange even when registerSW updateSW does not reload', async () => {
    // Simulates vite-plugin-pwa's registerSW resolving immediately without attaching
    // a controlling listener (e.g. 200ms waiting race or isUpdate=false).
    const updateSW = vi.fn().mockResolvedValue(undefined);
    registerSWMock.mockReturnValue(updateSW);

    const waiting = createFakeServiceWorker('installed');
    const { container } = setupServiceWorkerEnv({ waiting });

    const { startPwaUpdateRegistration, applyAppUpdate } = await import('./pwaUpdate');
    startPwaUpdateRegistration();

    let resolved = false;
    const promise = applyAppUpdate().then(() => {
      resolved = true;
    });

    await vi.waitFor(() => {
      expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    });
    expect(reloadMock).not.toHaveBeenCalled();
    expect(resolved).toBe(false);

    container.dispatchControllerChange();
    await promise;

    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('reloads when waiting worker becomes activated without controllerchange', async () => {
    registerSWMock.mockReturnValue(vi.fn().mockResolvedValue(undefined));

    const waiting = createFakeServiceWorker('installed');
    setupServiceWorkerEnv({ waiting, controller: null });

    const { startPwaUpdateRegistration, applyAppUpdate } = await import('./pwaUpdate');
    startPwaUpdateRegistration();

    const promise = applyAppUpdate();
    await vi.waitFor(() => {
      expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    });

    waiting.setState('activated');
    await promise;

    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to reload if controllerchange never fires', async () => {
    registerSWMock.mockReturnValue(vi.fn().mockResolvedValue(undefined));

    const waiting = createFakeServiceWorker('installed');
    setupServiceWorkerEnv({ waiting });

    const { startPwaUpdateRegistration, applyAppUpdate } = await import('./pwaUpdate');
    startPwaUpdateRegistration();

    const promise = applyAppUpdate();
    await vi.waitFor(() => {
      expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    });

    await vi.advanceTimersByTimeAsync(2000);
    await promise;

    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('reloads immediately when no waiting worker is present', async () => {
    registerSWMock.mockReturnValue(vi.fn().mockResolvedValue(undefined));
    setupServiceWorkerEnv({ waiting: null });

    const { startPwaUpdateRegistration, applyAppUpdate } = await import('./pwaUpdate');
    startPwaUpdateRegistration();

    await applyAppUpdate();

    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('checkForAppUpdate resolves available when an already-installing worker finishes', async () => {
    const installing = createFakeServiceWorker('installing');
    setupServiceWorkerEnv({ installing });

    const { checkForAppUpdate } = await import('./pwaUpdate');
    const checkPromise = checkForAppUpdate();

    await Promise.resolve();
    installing.setState('installed');

    await expect(checkPromise).resolves.toBe('available');
  });

  it('checkForAppUpdate resolves error immediately when installing worker becomes redundant', async () => {
    const installing = createFakeServiceWorker('installing');
    const { registration } = setupServiceWorkerEnv({ installing });

    const { checkForAppUpdate } = await import('./pwaUpdate');
    const checkPromise = checkForAppUpdate();

    await Promise.resolve();
    registration.installing = null;
    installing.setState('redundant');

    await expect(checkPromise).resolves.toBe('error');
  });

  it('reloads at most once even if registerSW onNeedReload and controllerchange both fire', async () => {
    let capturedOnNeedReload: (() => void) | undefined;
    registerSWMock.mockImplementation((opts: { onNeedReload?: () => void }) => {
      capturedOnNeedReload = opts.onNeedReload;
      return vi.fn().mockResolvedValue(undefined);
    });

    const waiting = createFakeServiceWorker('installed');
    const { container } = setupServiceWorkerEnv({ waiting });

    const { startPwaUpdateRegistration, applyAppUpdate } = await import('./pwaUpdate');
    startPwaUpdateRegistration();

    const promise = applyAppUpdate();
    await vi.waitFor(() => {
      expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    });

    capturedOnNeedReload?.();
    container.dispatchControllerChange();
    await promise;

    expect(reloadMock).toHaveBeenCalledTimes(1);
  });
});
