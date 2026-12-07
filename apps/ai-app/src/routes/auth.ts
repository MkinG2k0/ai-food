import { Router } from 'express';
import { z } from 'zod';
import { ApiError } from '../../lib/errors.js';
import { asyncHandler } from '../middleware/error.js';
import { getPrisma, isDatabaseConfigured } from '../lib/prisma.js';
import {
  assertAuthConfigured,
  signUserToken,
  verifyUserToken,
} from '../lib/jwt.js';
import { ensureDevice } from '../lib/quota.js';
import {
  consumeLoginChallenge,
  createLoginChallenge,
  getLoginChallengeById,
} from '../lib/telegramLoginChallenge.js';
import {
  buildBotDeepLink,
  getTelegramBotToken,
  getTelegramBotUsername,
} from '../lib/telegramBotApi.js';
import { subscriptionPublicFields } from '../lib/subscription.js';
import { ensureUserReferralCode } from '../lib/referralCode.js';
import { DATA_CONSENT_VERSION } from '../lib/consent.js';
import {
  nutritionProfileBodySchema,
  parseNutritionProfile,
  serializeNutritionProfile,
} from '../lib/nutritionProfile.js';
import { getPhotoStorage, isS3Configured } from '../lib/s3Photos.js';

const StartBodySchema = z.object({
  deviceId: z.string().min(1).optional(),
});

const DEMO_TELEGRAM_ID = '100000001';
const DEMO_PROFILE = {
  username: 'demo_user',
  firstName: 'Демо',
  lastName: 'пользователь',
  photoUrl: null as string | null,
};

const DemoLoginBodySchema = z.object({
  deviceId: z.string().min(1).optional(),
});

function assertDemoLoginEnabled() {
  if (process.env.AUTH_MOCK === 'false') {
    throw new ApiError(
      403,
      'DEMO_LOGIN_DISABLED',
      'Demo login is disabled (AUTH_MOCK=false).',
    );
  }
}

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

function requireTelegramConfigured() {
  if (!getTelegramBotToken() || !getTelegramBotUsername()) {
    throw new ApiError(
      503,
      'TELEGRAM_MISCONFIGURED',
      'TELEGRAM_BOT_TOKEN and TELEGRAM_BOT_USERNAME must be configured.',
    );
  }
}

function publicUser(user: {
  id: string;
  telegramId: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  photoUrl: string | null;
  subscriptionStatus: Parameters<typeof subscriptionPublicFields>[0]['subscriptionStatus'];
  subscriptionExpiresAt: Date | null;
  dataConsentAt: Date | null;
  dataConsentVersion: string | null;
  nutritionProfile?: unknown;
}) {
  return {
    id: user.id,
    telegramId: user.telegramId,
    username: user.username,
    firstName: user.firstName,
    lastName: user.lastName,
    photoUrl: user.photoUrl,
    ...subscriptionPublicFields(user),
    dataConsentAt: user.dataConsentAt?.toISOString() ?? null,
    dataConsentVersion: user.dataConsentVersion,
    nutritionProfile: parseNutritionProfile(user.nutritionProfile ?? null),
  };
}

export const authRouter = Router();

authRouter.post(
  '/telegram/start',
  asyncHandler(async (req, res) => {
    requireTelegramConfigured();
    requireDb();
    assertAuthConfigured();
    const parsed = StartBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid Telegram start payload.');
    }

    const created = createLoginChallenge({
      deviceId: parsed.data.deviceId,
    });
    const botDeepLink = buildBotDeepLink(created.nonce);

    res.json({
      challengeId: created.id,
      botDeepLink,
      expiresAt: created.expiresAt.toISOString(),
    });
  }),
);

authRouter.get(
  '/telegram/status',
  asyncHandler(async (req, res) => {
    const challengeId =
      typeof req.query.challengeId === 'string' ? req.query.challengeId : '';
    if (!challengeId) {
      res.json({ status: 'expired' });
      return;
    }

    const challenge = getLoginChallengeById(challengeId);
    if (!challenge) {
      res.json({ status: 'expired' });
      return;
    }
    if (challenge.status === 'pending') {
      res.json({ status: 'pending' });
      return;
    }

    let user;
    try {
      const prisma = requireDb();
      user = await prisma.user.findUnique({ where: { id: challenge.userId } });
    } catch {
      res.json({ status: 'pending' });
      return;
    }
    if (!user) {
      res.json({ status: 'pending' });
      return;
    }

    const consumed = consumeLoginChallenge(challengeId);
    if (!consumed) {
      res.json({ status: 'expired' });
      return;
    }

    res.json({
      status: 'ok',
      token: consumed.token,
      user: publicUser(user),
    });
  }),
);

authRouter.post(
  '/demo/login',
  asyncHandler(async (req, res) => {
    assertDemoLoginEnabled();
    const prisma = requireDb();
    assertAuthConfigured();

    const parsed = DemoLoginBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid demo login payload.');
    }

    const user = await prisma.user.upsert({
      where: { telegramId: DEMO_TELEGRAM_ID },
      create: { telegramId: DEMO_TELEGRAM_ID, ...DEMO_PROFILE },
      update: { ...DEMO_PROFILE },
    });
    await ensureUserReferralCode(prisma, user);

    if (parsed.data.deviceId) {
      await ensureDevice(prisma, parsed.data.deviceId, user.id);
    }

    const token = await signUserToken({
      sub: user.id,
      telegramId: user.telegramId,
    });

    res.json({ token, user: publicUser(user) });
  }),
);

authRouter.get(
  '/me',
  asyncHandler(async (req, res) => {
    const header = req.header('x-user-token')?.trim();
    if (!header) {
      throw new ApiError(401, 'INVALID_USER_TOKEN', 'X-User-Token required.');
    }

    const payload = await verifyUserToken(header);
    const prisma = requireDb();
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) {
      throw new ApiError(401, 'INVALID_USER_TOKEN', 'User not found.');
    }

    res.json(publicUser(user));
  }),
);

authRouter.delete(
  '/me',
  asyncHandler(async (req, res) => {
    assertAuthConfigured();
    const header = req.header('x-user-token')?.trim();
    if (!header) {
      throw new ApiError(401, 'INVALID_USER_TOKEN', 'X-User-Token required.');
    }

    const payload = await verifyUserToken(header);
    const prisma = requireDb();
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) {
      throw new ApiError(401, 'INVALID_USER_TOKEN', 'User not found.');
    }

    const userId = user.id;
    const photos = await prisma.mealPhoto.findMany({
      where: { userId },
      select: { objectKey: true },
    });

    await prisma.$transaction(async (tx) => {
      // Payment / Device / UsageEvent lack onDelete: Cascade
      await tx.payment.deleteMany({ where: { userId } });
      await tx.usageEvent.updateMany({
        where: { userId },
        data: { userId: null },
      });
      await tx.device.updateMany({
        where: { userId },
        data: { userId: null },
      });
      await tx.user.delete({ where: { id: userId } });
    });

    if (photos.length > 0 && isS3Configured()) {
      await getPhotoStorage()
        .deleteObjects(photos.map((p) => p.objectKey))
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          console.error('[auth] S3 cleanup failed:', message);
        });
    }

    res.status(204).send();
  }),
);

authRouter.put(
  '/profile',
  asyncHandler(async (req, res) => {
    assertAuthConfigured();
    const header = req.header('x-user-token')?.trim();
    if (!header) {
      throw new ApiError(401, 'INVALID_USER_TOKEN', 'X-User-Token required.');
    }

    const payload = await verifyUserToken(header);
    const parsed = nutritionProfileBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid nutrition profile.');
    }

    const prisma = requireDb();
    const existing = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!existing) {
      throw new ApiError(401, 'INVALID_USER_TOKEN', 'User not found.');
    }

    const nutritionProfile = serializeNutritionProfile(parsed.data);
    const user = await prisma.user.update({
      where: { id: existing.id },
      data: { nutritionProfile },
    });
    res.json(publicUser(user));
  }),
);

authRouter.post(
  '/consent',
  asyncHandler(async (req, res) => {
    const header = req.header('x-user-token')?.trim();
    if (!header) {
      throw new ApiError(401, 'INVALID_USER_TOKEN', 'X-User-Token required.');
    }

    const payload = await verifyUserToken(header);
    const version = req.body?.version;
    if (version !== DATA_CONSENT_VERSION) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid consent version.');
    }

    const prisma = requireDb();
    const existing = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!existing) {
      throw new ApiError(401, 'INVALID_USER_TOKEN', 'User not found.');
    }

    if (existing.dataConsentAt) {
      res.json(publicUser(existing));
      return;
    }

    const updated = await prisma.user.update({
      where: { id: existing.id },
      data: {
        dataConsentAt: new Date(),
        dataConsentVersion: DATA_CONSENT_VERSION,
      },
    });
    res.json(publicUser(updated));
  }),
);
