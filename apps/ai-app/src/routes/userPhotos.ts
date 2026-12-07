import express, { Router } from 'express';
import { z } from 'zod';
import { ApiError } from '../../lib/errors.js';
import { asyncHandler } from '../middleware/error.js';
import { getPrisma, isDatabaseConfigured } from '../lib/prisma.js';
import { assertAuthConfigured, verifyUserToken } from '../lib/jwt.js';
import {
  detectImageMime,
  isValidPhotoId,
  MAX_PHOTO_BYTES,
} from '../lib/photoValidation.js';
import {
  getPhotoStorage,
  isS3Configured,
  photoObjectKey,
} from '../lib/s3Photos.js';

export const userPhotosRouter = Router();

const missingBodySchema = z.object({
  ids: z.array(z.string()).max(500),
});

function requireDb() {
  if (!isDatabaseConfigured()) {
    throw new ApiError(
      503,
      'DATABASE_UNAVAILABLE',
      'DATABASE_URL is not configured.',
    );
  }
  const prisma = getPrisma();
  if (!prisma) {
    throw new ApiError(
      503,
      'DATABASE_UNAVAILABLE',
      'Database client is not available.',
    );
  }
  return prisma;
}

async function requireUser(req: { header(name: string): string | undefined }) {
  assertAuthConfigured();
  const header = req.header('x-user-token')?.trim();
  if (!header) {
    throw new ApiError(401, 'INVALID_USER_TOKEN', 'X-User-Token required.');
  }
  return verifyUserToken(header);
}

function isUniqueViolation(err: unknown): boolean {
  return (
    err != null &&
    typeof err === 'object' &&
    'code' in err &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

userPhotosRouter.post(
  '/missing',
  asyncHandler(async (req, res) => {
    const payload = await requireUser(req);
    const parsed = missingBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid missing photos body.');
    }

    const validIds: string[] = [];
    const seen = new Set<string>();
    for (const raw of parsed.data.ids) {
      if (!isValidPhotoId(raw)) continue;
      const normalized = raw.toLowerCase();
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      validIds.push(normalized);
    }

    if (validIds.length === 0 || !isS3Configured()) {
      res.status(200).json({ missing: [] });
      return;
    }

    const prisma = requireDb();
    const rows = await prisma.mealPhoto.findMany({
      where: {
        userId: payload.sub,
        id: { in: validIds },
      },
      select: { id: true },
    });
    const foundSet = new Set(rows.map((r) => r.id));
    res.status(200).json({
      missing: validIds.filter((id) => !foundSet.has(id)),
    });
  }),
);

userPhotosRouter.put(
  '/:id',
  express.raw({
    type: ['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'],
    limit: MAX_PHOTO_BYTES,
  }),
  asyncHandler(async (req, res) => {
    const payload = await requireUser(req);
    const rawId = req.params.id ?? '';
    if (!isValidPhotoId(rawId)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid photo id.');
    }
    const photoId = rawId.toLowerCase();

    if (
      !Buffer.isBuffer(req.body) ||
      req.body.length === 0 ||
      req.body.length > MAX_PHOTO_BYTES
    ) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid photo payload.');
    }

    const mimeType = detectImageMime(req.body);
    if (!mimeType) {
      throw new ApiError(
        400,
        'INVALID_IMAGE',
        'Unsupported or invalid image format.',
      );
    }

    const prisma = requireDb();
    const storage = getPhotoStorage();
    const userId = payload.sub;

    const existing = await prisma.mealPhoto.findUnique({
      where: { id: photoId },
    });
    if (existing) {
      if (existing.userId !== userId) {
        throw new ApiError(403, 'FORBIDDEN', 'Photo belongs to another user.');
      }
      res.status(200).json({
        id: existing.id,
        sizeBytes: existing.sizeBytes,
        mimeType: existing.mimeType,
      });
      return;
    }

    const objectKey = photoObjectKey(userId, photoId);
    await storage.putObject(objectKey, req.body, mimeType);

    try {
      const created = await prisma.mealPhoto.create({
        data: {
          id: photoId,
          userId,
          objectKey,
          mimeType,
          sizeBytes: req.body.length,
        },
      });
      res.status(201).json({
        id: created.id,
        sizeBytes: created.sizeBytes,
        mimeType: created.mimeType,
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        const concurrent = await prisma.mealPhoto.findUnique({
          where: { id: photoId },
        });
        if (concurrent && concurrent.userId === userId) {
          res.status(200).json({
            id: concurrent.id,
            sizeBytes: concurrent.sizeBytes,
            mimeType: concurrent.mimeType,
          });
          return;
        }
      }
      await storage.deleteObjects([objectKey]).catch(() => undefined);
      throw err;
    }
  }),
);

userPhotosRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const payload = await requireUser(req);
    const rawId = req.params.id ?? '';
    if (!isValidPhotoId(rawId)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid photo id.');
    }
    const photoId = rawId.toLowerCase();

    const prisma = requireDb();
    const storage = getPhotoStorage();

    const photo = await prisma.mealPhoto.findUnique({
      where: { id: photoId },
    });
    if (!photo || photo.userId !== payload.sub) {
      throw new ApiError(404, 'NOT_FOUND', 'Photo not found.');
    }

    const obj = await storage.getObject(photo.objectKey);
    if (!obj) {
      throw new ApiError(404, 'NOT_FOUND', 'Photo not found.');
    }

    res.setHeader('Content-Type', photo.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.status(200).send(obj.body);
  }),
);
