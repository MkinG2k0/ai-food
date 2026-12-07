import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { errorHandler } from '../middleware/error.js';
import { setPhotoStorageForTest } from '../lib/s3Photos.js';

const mocks = vi.hoisted(() => ({
  mealPhotoFindUnique: vi.fn(),
  mealPhotoFindMany: vi.fn(),
  mealPhotoCreate: vi.fn(),
  verifyUserToken: vi.fn(),
  assertAuthConfigured: vi.fn(),
  isDatabaseConfigured: vi.fn(),
  getPrisma: vi.fn(),
}));

vi.mock('../lib/prisma.js', () => ({
  isDatabaseConfigured: mocks.isDatabaseConfigured,
  getPrisma: mocks.getPrisma,
}));
vi.mock('../lib/jwt.js', () => ({
  verifyUserToken: mocks.verifyUserToken,
  assertAuthConfigured: mocks.assertAuthConfigured,
  signUserToken: vi.fn(),
}));

const { userPhotosRouter } = await import('./userPhotos.js');

function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/user/photos', userPhotosRouter);
  app.use(errorHandler);
  return app;
}

const userId = 'user-1';
const validId = '11111111-1111-4111-8111-111111111111';
const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const webpBytes = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'ascii');

describe('/user/photos', () => {
  const putObject = vi.fn();
  const getObject = vi.fn();
  const deleteObjects = vi.fn();

  beforeEach(() => {
    mocks.isDatabaseConfigured.mockReturnValue(true);
    mocks.getPrisma.mockReturnValue({
      mealPhoto: {
        findUnique: mocks.mealPhotoFindUnique,
        findMany: mocks.mealPhotoFindMany,
        create: mocks.mealPhotoCreate,
      },
    });
    mocks.verifyUserToken.mockResolvedValue({ sub: userId, telegramId: '1' });
    mocks.mealPhotoFindUnique.mockResolvedValue(null);
    mocks.mealPhotoFindMany.mockResolvedValue([]);
    mocks.mealPhotoCreate.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => data,
    );
    putObject.mockResolvedValue(undefined);
    getObject.mockResolvedValue({ body: jpegBytes, contentType: 'image/jpeg' });
    deleteObjects.mockResolvedValue(undefined);
    setPhotoStorageForTest({ putObject, getObject, deleteObjects });
  });

  afterEach(() => {
    setPhotoStorageForTest(null);
    vi.clearAllMocks();
  });

  it('PUT uploads valid JPEG/PNG/WebP to S3 and creates MealPhoto row', async () => {
    for (const [bytes, mime] of [
      [jpegBytes, 'image/jpeg'],
      [pngBytes, 'image/png'],
      [webpBytes, 'image/webp'],
    ] as const) {
      const res = await request(createApp())
        .put(`/user/photos/${validId}`)
        .set('x-user-token', 'jwt')
        .set('content-type', mime)
        .send(bytes);

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: validId,
        sizeBytes: bytes.length,
        mimeType: mime,
      });
    }
    expect(putObject).toHaveBeenCalledTimes(3);
  });

  it('PUT rejects invalid UUID, non-image payload (HTML/SVG), and oversized body', async () => {
    const badIdRes = await request(createApp())
      .put('/user/photos/not-a-uuid')
      .set('x-user-token', 'jwt')
      .set('content-type', 'image/jpeg')
      .send(jpegBytes);
    expect(badIdRes.status).toBe(400);

    const htmlRes = await request(createApp())
      .put(`/user/photos/${validId}`)
      .set('x-user-token', 'jwt')
      .set('content-type', 'image/jpeg')
      .send(Buffer.from('<svg onload=alert(1)>'));
    expect(htmlRes.status).toBe(400);
    expect(htmlRes.body.code).toBe('INVALID_IMAGE');

    const bigRes = await request(createApp())
      .put(`/user/photos/${validId}`)
      .set('x-user-token', 'jwt')
      .set('content-type', 'image/jpeg')
      .send(Buffer.alloc(2 * 1024 * 1024 + 10, 0xff));
    expect(bigRes.status).toBe(413);
  });

  it('PUT is idempotent for same owner and returns 403 for another user', async () => {
    mocks.mealPhotoFindUnique.mockResolvedValue({
      id: validId,
      userId,
      objectKey: `users/${userId}/meals/${validId}`,
      mimeType: 'image/jpeg',
      sizeBytes: 6,
    });
    const ownRes = await request(createApp())
      .put(`/user/photos/${validId}`)
      .set('x-user-token', 'jwt')
      .set('content-type', 'image/jpeg')
      .send(jpegBytes);
    expect(ownRes.status).toBe(200);
    expect(putObject).not.toHaveBeenCalled();

    mocks.mealPhotoFindUnique.mockResolvedValue({
      id: validId,
      userId: 'other-user',
      objectKey: `users/other-user/meals/${validId}`,
      mimeType: 'image/jpeg',
      sizeBytes: 6,
    });
    const otherRes = await request(createApp())
      .put(`/user/photos/${validId}`)
      .set('x-user-token', 'jwt')
      .set('content-type', 'image/jpeg')
      .send(jpegBytes);
    expect(otherRes.status).toBe(403);
  });

  it('PUT returns 503 when S3 is not configured', async () => {
    setPhotoStorageForTest(null);
    const prevEndpoint = process.env.S3_ENDPOINT;
    delete process.env.S3_ENDPOINT;
    try {
      const res = await request(createApp())
        .put(`/user/photos/${validId}`)
        .set('x-user-token', 'jwt')
        .set('content-type', 'image/jpeg')
        .send(jpegBytes);
      expect(res.status).toBe(503);
      expect(res.body.code).toBe('PHOTO_STORAGE_UNAVAILABLE');
    } finally {
      if (prevEndpoint !== undefined) process.env.S3_ENDPOINT = prevEndpoint;
    }
  });

  it('GET returns owner photo with immutable cache & nosniff, and 404 for another user', async () => {
    mocks.mealPhotoFindUnique.mockResolvedValue({
      id: validId,
      userId,
      objectKey: `users/${userId}/meals/${validId}`,
      mimeType: 'image/jpeg',
      sizeBytes: jpegBytes.length,
    });
    const res = await request(createApp())
      .get(`/user/photos/${validId}`)
      .set('x-user-token', 'jwt');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/jpeg/);
    expect(res.headers['cache-control']).toBe(
      'private, max-age=31536000, immutable',
    );
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(res.body, jpegBytes)).toBe(0);

    mocks.mealPhotoFindUnique.mockResolvedValue({
      id: validId,
      userId: 'other-user',
      objectKey: `users/other-user/meals/${validId}`,
      mimeType: 'image/jpeg',
      sizeBytes: jpegBytes.length,
    });
    const denied = await request(createApp())
      .get(`/user/photos/${validId}`)
      .set('x-user-token', 'jwt');
    expect(denied.status).toBe(404);
  });

  it('POST /missing returns only valid UUIDs absent from MealPhoto', async () => {
    const id2 = '22222222-2222-4222-8222-222222222222';
    mocks.mealPhotoFindMany.mockResolvedValue([{ id: validId }]);

    const res = await request(createApp())
      .post('/user/photos/missing')
      .set('x-user-token', 'jwt')
      .send({ ids: [validId.toUpperCase(), id2, 'bad-id', id2] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ missing: [id2] });
  });
});
