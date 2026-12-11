import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { errorHandler } from '../middleware/error.js';
import { setPhotoStorageForTest } from '../lib/s3Photos.js';

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  findFirst: vi.fn(),
  findMany: vi.fn(),
  mealFindMany: vi.fn(),
  mealPhotoFindUnique: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  verifyUserToken: vi.fn(),
  assertAuthConfigured: vi.fn(),
  isDatabaseConfigured: vi.fn(),
  getPrisma: vi.fn(),
  sendMessage: vi.fn(),
  resolveFriendTarget: vi.fn(),
  listAcceptedFriends: vi.fn(),
  assertFriendship: vi.fn(),
  buildFriendProfile: vi.fn(),
  buildFriendStories: vi.fn(),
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
vi.mock('../lib/telegramBotApi.js', () => ({
  sendMessage: mocks.sendMessage,
}));
vi.mock('../lib/friends.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/friends.js')>();
  return {
    ...actual,
    resolveFriendTarget: mocks.resolveFriendTarget,
    listAcceptedFriends: mocks.listAcceptedFriends,
    assertFriendship: mocks.assertFriendship,
    buildFriendProfile: mocks.buildFriendProfile,
    buildFriendStories: mocks.buildFriendStories,
  };
});

const { userFriendsRouter } = await import('./userFriends.js');

function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/user/friends', userFriendsRouter);
  app.use(errorHandler);
  return app;
}

const callerId = 'user-a';
const targetId = 'user-b';

describe('POST /user/friends/request', () => {
  beforeEach(() => {
    mocks.isDatabaseConfigured.mockReturnValue(true);
    mocks.getPrisma.mockReturnValue({
      friendRequest: {
        findFirst: mocks.findFirst,
        create: mocks.create,
        findUnique: mocks.findUnique,
        update: mocks.update,
        findMany: mocks.findMany,
      },
    });
    mocks.verifyUserToken.mockResolvedValue({ sub: callerId, telegramId: '1' });
    mocks.resolveFriendTarget.mockResolvedValue({
      id: targetId,
      username: 'bob',
      firstName: 'Bob',
      photoUrl: null,
      telegramId: '777',
    });
    mocks.findFirst.mockResolvedValue(null);
    mocks.create.mockResolvedValue({
      id: 'req-1',
      fromUser: { firstName: 'Alice', username: 'alice' },
    });
    mocks.sendMessage.mockResolvedValue(undefined);
  });

  afterEach(() => vi.clearAllMocks());

  it('401 without token', async () => {
    const res = await request(createApp())
      .post('/user/friends/request')
      .send({ query: '@bob' });
    expect(res.status).toBe(401);
  });

  it('400 SELF_REQUEST in production', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    mocks.resolveFriendTarget.mockResolvedValue({
      id: callerId,
      username: 'alice',
      firstName: 'Alice',
      photoUrl: null,
      telegramId: '1',
    });
    try {
      const res = await request(createApp())
        .post('/user/friends/request')
        .set('x-user-token', 'jwt')
        .send({ query: '@alice' });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('SELF_REQUEST');
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });

  it('201 allows self request in development without Telegram DM', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    mocks.resolveFriendTarget.mockResolvedValue({
      id: callerId,
      username: 'demo_user',
      firstName: 'Demo',
      photoUrl: null,
      telegramId: '1',
    });
    try {
      const res = await request(createApp())
        .post('/user/friends/request')
        .set('x-user-token', 'jwt')
        .send({ query: 'demo_user' });
      expect(res.status).toBe(201);
      expect(res.body.status).toBe('pending');
      expect(mocks.sendMessage).not.toHaveBeenCalled();
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });

  it('400 ALREADY_FRIENDS', async () => {
    mocks.findFirst.mockResolvedValue({ status: 'accepted' });
    const res = await request(createApp())
      .post('/user/friends/request')
      .set('x-user-token', 'jwt')
      .send({ query: '@bob' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('ALREADY_FRIENDS');
  });

  it('400 REQUEST_PENDING', async () => {
    mocks.findFirst.mockResolvedValue({ status: 'pending' });
    const res = await request(createApp())
      .post('/user/friends/request')
      .set('x-user-token', 'jwt')
      .send({ query: '@bob' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('REQUEST_PENDING');
  });

  it('201 creates pending request and sends Telegram DM', async () => {
    const res = await request(createApp())
      .post('/user/friends/request')
      .set('x-user-token', 'jwt')
      .send({ query: '@bob' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ requestId: 'req-1', status: 'pending' });
    expect(mocks.sendMessage).toHaveBeenCalledWith(
      777,
      expect.stringContaining('хочет добавить вас в друзья'),
    );
  });

  it('201 re-requests after declined by updating existing row', async () => {
    mocks.findFirst.mockResolvedValue({
      id: 'req-old',
      fromUserId: callerId,
      toUserId: targetId,
      status: 'declined',
    });
    mocks.update.mockResolvedValue({
      id: 'req-old',
      fromUser: { firstName: 'Alice', username: 'alice' },
    });

    const res = await request(createApp())
      .post('/user/friends/request')
      .set('x-user-token', 'jwt')
      .send({ query: '@bob' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ requestId: 'req-old', status: 'pending' });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'req-old' },
      data: {
        fromUserId: callerId,
        toUserId: targetId,
        status: 'pending',
      },
      include: {
        fromUser: {
          select: { firstName: true, username: true },
        },
      },
    });
  });

  it('201 re-requests opposite-direction declined row', async () => {
    mocks.findFirst.mockResolvedValue({
      id: 'req-opposite',
      fromUserId: targetId,
      toUserId: callerId,
      status: 'declined',
    });
    mocks.update.mockResolvedValue({
      id: 'req-opposite',
      fromUser: { firstName: 'Alice', username: 'alice' },
    });

    const res = await request(createApp())
      .post('/user/friends/request')
      .set('x-user-token', 'jwt')
      .send({ query: '@bob' });

    expect(res.status).toBe(201);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'req-opposite' },
      data: {
        fromUserId: callerId,
        toUserId: targetId,
        status: 'pending',
      },
      include: {
        fromUser: {
          select: { firstName: true, username: true },
        },
      },
    });
  });
});

describe('GET /user/friends', () => {
  beforeEach(() => {
    mocks.isDatabaseConfigured.mockReturnValue(true);
    mocks.getPrisma.mockReturnValue({});
    mocks.verifyUserToken.mockResolvedValue({ sub: callerId, telegramId: '1' });
    mocks.listAcceptedFriends.mockResolvedValue([
      { userId: 'b', displayName: 'B', username: 'b', streak: 5, calorieStreak: 2, goalKg: 70, weightKg: 75 },
      { userId: 'c', displayName: 'C', username: 'c', streak: 10, calorieStreak: 4, goalKg: null, weightKg: null },
    ]);
  });

  afterEach(() => vi.clearAllMocks());

  it('returns friends sorted by API helper', async () => {
    const res = await request(createApp())
      .get('/user/friends')
      .set('x-user-token', 'jwt');
    expect(res.status).toBe(200);
    expect(res.body.friends).toHaveLength(2);
  });
});

describe('GET /user/friends/requests', () => {
  beforeEach(() => {
    mocks.isDatabaseConfigured.mockReturnValue(true);
    mocks.getPrisma.mockReturnValue({
      friendRequest: {
        findMany: mocks.findMany,
      },
    });
    mocks.verifyUserToken.mockResolvedValue({ sub: callerId, telegramId: '1' });
    mocks.findMany.mockResolvedValue([
      {
        id: 'req-in',
        toUserId: callerId,
        fromUserId: targetId,
        createdAt: new Date('2026-08-18T10:00:00.000Z'),
        fromUser: { id: targetId, firstName: 'Bob', username: 'bob' },
        toUser: { id: callerId, firstName: 'Alice', username: 'alice' },
      },
      {
        id: 'req-out',
        toUserId: 'user-c',
        fromUserId: callerId,
        createdAt: new Date('2026-08-18T11:00:00.000Z'),
        fromUser: { id: callerId, firstName: 'Alice', username: 'alice' },
        toUser: { id: 'user-c', firstName: 'Carol', username: 'carol' },
      },
    ]);
  });

  afterEach(() => vi.clearAllMocks());

  it('splits incoming and outgoing pending requests', async () => {
    const res = await request(createApp())
      .get('/user/friends/requests')
      .set('x-user-token', 'jwt');
    expect(res.status).toBe(200);
    expect(res.body.incoming).toHaveLength(1);
    expect(res.body.outgoing).toHaveLength(1);
    expect(res.body.incoming[0].requestId).toBe('req-in');
    expect(res.body.outgoing[0].requestId).toBe('req-out');
  });
});

describe('POST /user/friends/requests/:id/accept', () => {
  beforeEach(() => {
    mocks.isDatabaseConfigured.mockReturnValue(true);
    mocks.getPrisma.mockReturnValue({
      friendRequest: {
        findUnique: mocks.findUnique,
        update: mocks.update,
      },
    });
    mocks.verifyUserToken.mockResolvedValue({ sub: callerId, telegramId: '1' });
    mocks.findUnique.mockResolvedValue({
      id: 'req-1',
      toUserId: callerId,
      status: 'pending',
    });
    mocks.update.mockResolvedValue({ status: 'accepted' });
  });

  afterEach(() => vi.clearAllMocks());

  it('404 when caller is not recipient', async () => {
    mocks.findUnique.mockResolvedValue({
      id: 'req-1',
      toUserId: 'other',
      status: 'pending',
    });
    const res = await request(createApp())
      .post('/user/friends/requests/req-1/accept')
      .set('x-user-token', 'jwt');
    expect(res.status).toBe(404);
  });

  it('accepts pending request for recipient', async () => {
    const res = await request(createApp())
      .post('/user/friends/requests/req-1/accept')
      .set('x-user-token', 'jwt');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('accepted');
  });
});

describe('DELETE /user/friends/:userId', () => {
  beforeEach(() => {
    mocks.isDatabaseConfigured.mockReturnValue(true);
    mocks.getPrisma.mockReturnValue({
      friendRequest: {
        findFirst: mocks.findFirst,
        update: mocks.update,
      },
    });
    mocks.verifyUserToken.mockResolvedValue({ sub: callerId, telegramId: '1' });
    mocks.findFirst.mockResolvedValue({
      id: 'friend-1',
      fromUserId: callerId,
      toUserId: targetId,
      status: 'accepted',
    });
    mocks.update.mockResolvedValue({ status: 'declined' });
  });

  afterEach(() => vi.clearAllMocks());

  it('removes accepted friendship', async () => {
    const res = await request(createApp())
      .delete(`/user/friends/${targetId}`)
      .set('x-user-token', 'jwt');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'removed' });
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'friend-1' },
      data: { status: 'declined' },
    });
  });

  it('404 when not friends', async () => {
    mocks.findFirst.mockResolvedValue(null);
    const res = await request(createApp())
      .delete(`/user/friends/${targetId}`)
      .set('x-user-token', 'jwt');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('clears friendship for profile and friends list', async () => {
    type StoredRow = {
      id: string;
      fromUserId: string;
      toUserId: string;
      status: string;
    };
    let row: StoredRow = {
      id: 'friend-1',
      fromUserId: callerId,
      toUserId: targetId,
      status: 'accepted',
    };

    mocks.findFirst.mockImplementation(
      (args: { where?: { status?: string; OR?: unknown } }) => {
        if (args?.where?.status === 'accepted') {
          return row.status === 'accepted' ? Promise.resolve({ id: row.id }) : Promise.resolve(null);
        }
        if (args?.where?.OR) {
          return Promise.resolve(row);
        }
        return Promise.resolve(null);
      },
    );
    mocks.update.mockImplementation(
      (args: { data: { status?: string } }) => {
        if (args.data.status === 'declined') {
          row = { ...row, status: 'declined' };
        }
        return Promise.resolve({ status: 'declined' });
      },
    );
    mocks.assertFriendship.mockImplementation(async () => row.status === 'accepted');
    mocks.listAcceptedFriends.mockImplementation(async () =>
      row.status === 'accepted'
        ? [
            {
              userId: targetId,
              displayName: 'Bob',
              username: 'bob',
              streak: 0,
              calorieStreak: 0,
              goalKg: null,
              weightKg: null,
            },
          ]
        : [],
    );

    const { assertFriendship } = await import('../lib/friends.js');
    const prisma = mocks.getPrisma();

    const removeRes = await request(createApp())
      .delete(`/user/friends/${targetId}`)
      .set('x-user-token', 'jwt');
    expect(removeRes.status).toBe(200);

    await expect(assertFriendship(prisma, callerId, targetId)).resolves.toBe(false);

    const listRes = await request(createApp())
      .get('/user/friends')
      .set('x-user-token', 'jwt');
    expect(listRes.status).toBe(200);
    expect(listRes.body.friends).toEqual([]);

    const profileRes = await request(createApp())
      .get(`/user/friends/${targetId}/profile`)
      .set('x-user-token', 'jwt');
    expect(profileRes.status).toBe(403);
    expect(profileRes.body.code).toBe('FRIENDS_ONLY');
  });

  it('DELETE then POST re-request succeeds', async () => {
    type StoredRow = {
      id: string;
      fromUserId: string;
      toUserId: string;
      status: string;
    };
    let row: StoredRow = {
      id: 'friend-1',
      fromUserId: callerId,
      toUserId: targetId,
      status: 'accepted',
    };

    mocks.findFirst.mockImplementation(
      (args: { where?: { status?: string; OR?: unknown } }) => {
        if (args?.where?.status === 'accepted') {
          return row.status === 'accepted' ? Promise.resolve({ id: row.id }) : Promise.resolve(null);
        }
        if (args?.where?.OR) {
          return Promise.resolve(row);
        }
        return Promise.resolve(null);
      },
    );
    mocks.update.mockImplementation(
      (args: {
        data: { status?: string; fromUserId?: string; toUserId?: string };
      }) => {
        if (args.data.status === 'declined') {
          row = { ...row, status: 'declined' };
        }
        if (args.data.status === 'pending') {
          row = {
            ...row,
            fromUserId: args.data.fromUserId ?? row.fromUserId,
            toUserId: args.data.toUserId ?? row.toUserId,
            status: 'pending',
          };
        }
        return Promise.resolve({
          id: row.id,
          fromUser: { firstName: 'Alice', username: 'alice' },
        });
      },
    );
    mocks.resolveFriendTarget.mockResolvedValue({
      id: targetId,
      username: 'bob',
      firstName: 'Bob',
      photoUrl: null,
      telegramId: '777',
    });

    const removeRes = await request(createApp())
      .delete(`/user/friends/${targetId}`)
      .set('x-user-token', 'jwt');
    expect(removeRes.status).toBe(200);

    const requestRes = await request(createApp())
      .post('/user/friends/request')
      .set('x-user-token', 'jwt')
      .send({ query: '@bob' });
    expect(requestRes.status).toBe(201);
    expect(requestRes.body).toEqual({ requestId: 'friend-1', status: 'pending' });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(row.status).toBe('pending');
  });
});

describe('GET /user/friends/:userId/profile', () => {
  beforeEach(() => {
    mocks.isDatabaseConfigured.mockReturnValue(true);
    mocks.getPrisma.mockReturnValue({});
    mocks.verifyUserToken.mockResolvedValue({ sub: callerId, telegramId: '1' });
    mocks.assertFriendship.mockResolvedValue(true);
    mocks.buildFriendProfile.mockResolvedValue({
      userId: targetId,
      displayName: 'Bob',
      streak: 3,
      calorieStreak: 1,
      goalKg: 70,
      weightKg: 75,
      targets: { kcal: 2000, protein: 150, fat: 70, carbs: 250 },
      sharePhotosToFriends: true,
      weights: [],
      meals: [
        {
          id: 'meal-1',
          timestamp: '2026-08-18T08:00:00.000Z',
          name: 'Breakfast',
          totalCalories: 400,
          protein: 20,
          fat: 10,
          carbs: 40,
        },
      ],
    });
  });

  afterEach(() => vi.clearAllMocks());

  it('403 when not friends', async () => {
    mocks.assertFriendship.mockResolvedValue(false);
    const res = await request(createApp())
      .get(`/user/friends/${targetId}/profile`)
      .set('x-user-token', 'jwt');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FRIENDS_ONLY');
  });

  it('returns profile without image fields', async () => {
    const res = await request(createApp())
      .get(`/user/friends/${targetId}/profile`)
      .set('x-user-token', 'jwt');
    expect(res.status).toBe(200);
    expect(res.body.meals[0]).not.toHaveProperty('imageUri');
  });
});

describe('GET /user/friends/:userId/photos/:photoId', () => {
  const validPhotoId = '11111111-1111-4111-8111-111111111111';
  const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const getObject = vi.fn();

  beforeEach(() => {
    mocks.isDatabaseConfigured.mockReturnValue(true);
    mocks.getPrisma.mockReturnValue({
      user: { findUnique: mocks.findUnique },
      meal: { findMany: mocks.mealFindMany },
      mealPhoto: { findUnique: mocks.mealPhotoFindUnique },
    });
    mocks.verifyUserToken.mockResolvedValue({ sub: callerId, telegramId: '1' });
    mocks.assertFriendship.mockResolvedValue(true);
    mocks.findUnique.mockResolvedValue({
      clientSettings: { sharePhotosToFriends: true },
    });
    mocks.mealPhotoFindUnique.mockResolvedValue({
      id: validPhotoId,
      userId: targetId,
      objectKey: `users/${targetId}/meals/${validPhotoId}`,
      mimeType: 'image/jpeg',
      sizeBytes: jpegBytes.length,
    });
    mocks.mealFindMany.mockResolvedValue([
      {
        imageUri: `meal-images/${validPhotoId}.jpg`,
        imageUris: [`meal-images/${validPhotoId}.jpg`],
      },
    ]);
    getObject.mockResolvedValue({ body: jpegBytes, contentType: 'image/jpeg' });
    setPhotoStorageForTest({
      putObject: vi.fn(),
      getObject,
      deleteObjects: vi.fn(),
    });
  });

  afterEach(() => {
    setPhotoStorageForTest(null);
    vi.clearAllMocks();
  });

  it('200 returns photo bytes with private no-store cache when allowed', async () => {
    const res = await request(createApp())
      .get(`/user/friends/${targetId}/photos/${validPhotoId}`)
      .set('x-user-token', 'jwt');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/image\/jpeg/);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(res.body, jpegBytes)).toBe(0);
  });

  it('403 when not friends', async () => {
    mocks.assertFriendship.mockResolvedValue(false);
    const res = await request(createApp())
      .get(`/user/friends/${targetId}/photos/${validPhotoId}`)
      .set('x-user-token', 'jwt');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FRIENDS_ONLY');
  });

  it('200 returns own photo without needing friendship', async () => {
    mocks.assertFriendship.mockResolvedValue(false);
    mocks.mealPhotoFindUnique.mockResolvedValue({
      id: validPhotoId,
      userId: callerId,
      objectKey: `users/${callerId}/meals/${validPhotoId}`,
      mimeType: 'image/jpeg',
      sizeBytes: jpegBytes.length,
    });
    const res = await request(createApp())
      .get(`/user/friends/${callerId}/photos/${validPhotoId}`)
      .set('x-user-token', 'jwt');
    expect(res.status).toBe(200);
  });

  it('404 when photo is not attached to a published meal', async () => {
    mocks.mealFindMany.mockResolvedValue([]);
    const res = await request(createApp())
      .get(`/user/friends/${targetId}/photos/${validPhotoId}`)
      .set('x-user-token', 'jwt');
    expect(res.status).toBe(404);
  });

  it('404 when photo belongs to another user', async () => {
    mocks.mealPhotoFindUnique.mockResolvedValue({
      id: validPhotoId,
      userId: 'other-user',
      objectKey: `users/other-user/meals/${validPhotoId}`,
      mimeType: 'image/jpeg',
      sizeBytes: 6,
    });
    const res = await request(createApp())
      .get(`/user/friends/${targetId}/photos/${validPhotoId}`)
      .set('x-user-token', 'jwt');
    expect(res.status).toBe(404);
  });
});

describe('GET /user/friends/stories', () => {
  beforeEach(() => {
    mocks.isDatabaseConfigured.mockReturnValue(true);
    mocks.getPrisma.mockReturnValue({});
    mocks.verifyUserToken.mockResolvedValue({ sub: callerId, telegramId: '1' });
  });

  afterEach(() => vi.clearAllMocks());

  it('401 without token', async () => {
    const res = await request(createApp()).get('/user/friends/stories');
    expect(res.status).toBe(401);
    expect(mocks.buildFriendStories).not.toHaveBeenCalled();
  });

  it('200 returns friend stories list', async () => {
    const storyGroups = [
      {
        userId: targetId,
        displayName: 'Bob',
        username: 'bob',
        sharePhotosToFriends: false,
        latestMealAt: '2026-12-09T12:00:00.000Z',
        meals: [
          {
            id: 'meal-1',
            timestamp: '2026-12-09T12:00:00.000Z',
            name: 'Пицца',
            totalCalories: 700,
            protein: 30,
            fat: 25,
            carbs: 80,
            fiber: 4,
            foodType: 'pizza',
          },
        ],
      },
    ];
    mocks.buildFriendStories.mockResolvedValue(storyGroups);

    const res = await request(createApp())
      .get('/user/friends/stories')
      .set('x-user-token', 'jwt');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ stories: storyGroups });
    expect(mocks.buildFriendStories).toHaveBeenCalledWith({}, callerId);
  });
});
