import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const writeFile = vi.fn();
const readFile = vi.fn();
const getUri = vi.fn();
const stat = vi.fn();
let isNativePlatform = false;
let mockUserToken: string | null = null;

vi.mock('@capacitor/filesystem', () => ({
  Filesystem: {
    writeFile: (...args: unknown[]) => writeFile(...args),
    readFile: (...args: unknown[]) => readFile(...args),
    getUri: (...args: unknown[]) => getUri(...args),
    stat: (...args: unknown[]) => stat(...args),
  },
  Directory: { Data: 'DATA' },
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => isNativePlatform,
    convertFileSrc: (uri: string) => `capacitor://${uri}`,
  },
  registerPlugin: vi.fn(() => ({})),
}));

import {
  clearMealImageMemoryCache,
  saveMealImage,
  getMealImageSrc,
  loadMealImageAsFile,
} from './mealImage';
import { registerMealPhotoAuthTokenGetter } from './mealPhotoApi';

describe('mealImage', () => {
  beforeEach(() => {
    isNativePlatform = false;
    mockUserToken = null;
    registerMealPhotoAuthTokenGetter(() => mockUserToken);
    clearMealImageMemoryCache();
    writeFile.mockReset();
    readFile.mockReset();
    getUri.mockReset();
    stat.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('loadMealImageAsFile returns a JPEG File from base64 storage data', async () => {
    // base64 for "hello"
    readFile.mockResolvedValue({ data: 'aGVsbG8=' });

    const file = await loadMealImageAsFile('meal-images/abc.jpg');

    expect(readFile).toHaveBeenCalledWith({
      path: 'meal-images/abc.jpg',
      directory: 'DATA',
    });
    expect(file).toBeInstanceOf(File);
    expect(file!.type).toBe('image/jpeg');
    expect(file!.name).toBe('retry.jpg');
  });

  it('loadMealImageAsFile returns null when Filesystem read fails', async () => {
    readFile.mockRejectedValue(new Error('not found'));

    const file = await loadMealImageAsFile('meal-images/missing.jpg');

    expect(file).toBeNull();
  });


  it('saves a file to the filesystem and returns its path', async () => {
    writeFile.mockResolvedValue({ uri: 'file:///meal-images/abc.jpg' });
    const file = new File(['data'], 'food.jpg', { type: 'image/jpeg' });

    const path = await saveMealImage(file);

    expect(writeFile).toHaveBeenCalledWith(
      expect.objectContaining({ directory: 'DATA', recursive: true })
    );
    expect(path).toMatch(/^meal-images\/.+\.jpg$/);
  });

  it('resolves a data URL from base64 string data on web', async () => {
    readFile.mockResolvedValue({ data: 'aGVsbG8=' });

    const src = await getMealImageSrc('meal-images/abc.jpg');

    expect(readFile).toHaveBeenCalledWith({ path: 'meal-images/abc.jpg', directory: 'DATA' });
    expect(src).toBe('data:image/jpeg;base64,aGVsbG8=');
  });

  it('resolves a display URL from Filesystem Blob data on web', async () => {
    const blob = new Blob(['data'], { type: 'image/jpeg' });
    readFile.mockResolvedValue({ data: blob });

    const src = await getMealImageSrc('meal-images/abc.jpg');

    expect(src).toMatch(/^blob:/);
  });

  it('resolves a converted file src on native platforms', async () => {
    isNativePlatform = true;
    getUri.mockResolvedValue({ uri: 'file:///var/mobile/meal-images/abc.jpg' });

    const src = await getMealImageSrc('meal-images/abc.jpg');

    expect(stat).not.toHaveBeenCalled();
    expect(getUri).toHaveBeenCalledWith({ path: 'meal-images/abc.jpg', directory: 'DATA' });
    expect(src).toBe('capacitor://file:///var/mobile/meal-images/abc.jpg');
  });

  it('still resolves a native src when the blob is missing (UI onError handles fallback)', async () => {
    isNativePlatform = true;
    getUri.mockResolvedValue({ uri: 'file:///var/mobile/meal-images/gone.jpg' });

    const src = await getMealImageSrc('meal-images/gone.jpg');

    expect(src).toBe('capacitor://file:///var/mobile/meal-images/gone.jpg');
    expect(stat).not.toHaveBeenCalled();
  });

  it('uploads saved photo to S3 gateway when authenticated', async () => {
    mockUserToken = 'jwt-token';
    vi.stubEnv('VITE_AI_GATEWAY_URL', 'https://gw.example');
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    writeFile.mockResolvedValue({ uri: 'file:///meal-images/abc.jpg' });

    const file = new File(['img'], 'food.jpg', { type: 'image/jpeg' });
    const path = await saveMealImage(file);
    const id = path.replace(/^meal-images\//, '').replace(/\.jpg$/, '');

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `https://gw.example/user/photos/${id}`,
        expect.objectContaining({
          method: 'PUT',
          headers: expect.objectContaining({ 'X-User-Token': 'jwt-token' }),
        }),
      );
    });
  });

  it('falls back to remote S3 photo on web when local file is missing', async () => {
    mockUserToken = 'jwt-token';
    vi.stubEnv('VITE_AI_GATEWAY_URL', 'https://gw.example');
    const uuid = '11111111-1111-4111-8111-111111111111';
    readFile.mockRejectedValue(new Error('File does not exist.'));
    writeFile.mockResolvedValue({ uri: `file:///meal-images/${uuid}.jpg` });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('jpeg-bytes', {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const src = await getMealImageSrc(`meal-images/${uuid}.jpg`);

    expect(fetchMock).toHaveBeenCalledWith(
      `https://gw.example/user/photos/${uuid}`,
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ 'X-User-Token': 'jwt-token' }),
      }),
    );
    expect(src).toMatch(/^blob:/);
  });

  it('loadMealImageAsFile falls back to remote S3 photo when local file is missing', async () => {
    mockUserToken = 'jwt-token';
    vi.stubEnv('VITE_AI_GATEWAY_URL', 'https://gw.example');
    const uuid = '22222222-2222-4222-8222-222222222222';
    readFile.mockRejectedValue(new Error('File does not exist.'));
    writeFile.mockResolvedValue({ uri: `file:///meal-images/${uuid}.jpg` });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('jpeg-bytes', {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg' },
        }),
      ),
    );

    const file = await loadMealImageAsFile(`meal-images/${uuid}.jpg`);

    expect(file).toBeInstanceOf(File);
    expect(file!.size).toBe(10);
  });

  it('loadMealImageAsFile falls back to FileReader when remote Blob lacks arrayBuffer()', async () => {
    mockUserToken = 'jwt-token';
    vi.stubEnv('VITE_AI_GATEWAY_URL', 'https://gw.example');
    const uuid = '33333333-3333-4333-8333-333333333333';
    readFile.mockRejectedValue(new Error('File does not exist.'));
    writeFile.mockResolvedValue({ uri: `file:///meal-images/${uuid}.jpg` });
    const blob = new Blob(['jpeg-bytes'], { type: 'image/jpeg' });
    Object.defineProperty(blob, 'arrayBuffer', { value: undefined });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => blob,
      }),
    );

    const file = await loadMealImageAsFile(`meal-images/${uuid}.jpg`);

    expect(file).toBeInstanceOf(File);
    expect(file!.size).toBe(10);
    expect(file!.type).toBe('image/jpeg');
  });
});
