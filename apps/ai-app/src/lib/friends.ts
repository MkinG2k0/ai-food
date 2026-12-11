import type { PrismaClient } from '../generated/prisma/client.js';
import { extractMealPhotoIds } from './photoValidation.js';
import { settingsPayloadSchema } from './settingsSync.js';

export type FriendTarget = {
  id: string;
  username: string | null;
  firstName: string | null;
  photoUrl: string | null;
  telegramId: string;
};

export type FriendSummary = {
  userId: string;
  displayName: string;
  username: string | null;
  streak: number;
  calorieStreak: number;
  goalKg: number | null;
  weightKg: number | null;
  photoUrl?: string;
};

export type FriendRequestItem = {
  requestId: string;
  userId: string;
  displayName: string;
  username: string | null;
  createdAt: string;
};

export type FriendProfileMealItem = {
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  grams: number;
};

export type FriendProfileMeal = {
  id: string;
  timestamp: string;
  name: string | null;
  totalCalories: number;
  protein: number;
  fat: number;
  carbs: number;
  photoIds?: string[];
  items?: FriendProfileMealItem[];
  portions?: number;
  totalGrams?: number;
  foodType?: string;
  micronutrients?: unknown;
};

export type FriendProfile = {
  userId: string;
  displayName: string;
  streak: number;
  calorieStreak: number;
  goalKg: number | null;
  weightKg: number | null;
  weights: { date: string; kg: number }[];
  targets: {
    kcal: number;
    protein: number;
    fat: number;
    carbs: number;
    fiber?: number;
  } | null;
  meals: FriendProfileMeal[];
};

export type FriendStoryMeal = FriendProfileMeal & {
  fiber: number;
  healthiness?: number;
  healthinessReason?: string;
  storyPublishedAt?: string;
  storyText?: string;
  viewCount?: number;
};

export type FriendStoryGroup = {
  userId: string;
  displayName: string;
  username: string | null;
  photoUrl?: string;
  isOwn?: boolean;
  latestMealAt: string;
  meals: FriendStoryMeal[];
};

export const MAX_STORIES_PER_FRIEND = 20;

type MealItem = {
  name?: unknown;
  calories?: unknown;
  protein?: unknown;
  fat?: unknown;
  carbs?: unknown;
  fiber?: unknown;
  grams?: unknown;
};

function finiteNonNeg(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : fallback;
}

export function parseFriendMealItems(raw: unknown): FriendProfileMealItem[] {
  if (!Array.isArray(raw)) return [];
  const out: FriendProfileMealItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as MealItem;
    const rawName =
      typeof item.name === 'string' && item.name.trim().length > 0
        ? item.name.trim()
        : 'Ингредиент';
    out.push({
      name: rawName,
      calories: finiteNonNeg(item.calories, 0),
      protein: finiteNonNeg(item.protein, 0),
      carbs: finiteNonNeg(item.carbs, 0),
      fat: finiteNonNeg(item.fat, 0),
      fiber: finiteNonNeg(item.fiber, 0),
      grams: finiteNonNeg(item.grams, 100),
    });
  }
  return out;
}

export function displayName(user: {
  firstName: string | null;
  username: string | null;
}): string {
  const name = user.firstName?.trim();
  if (name) return name;
  const nick = user.username?.trim();
  if (nick) return `@${nick.replace(/^@/, '')}`;
  return 'Пользователь';
}

export function parseStreakLength(clientStreak: unknown): number {
  if (typeof clientStreak !== 'object' || clientStreak === null) return 0;
  const length = (clientStreak as { currentLength?: unknown }).currentLength;
  return typeof length === 'number' && Number.isFinite(length)
    ? Math.max(0, Math.floor(length))
    : 0;
}

export function parseCalorieStreakLength(clientStreak: unknown): number {
  if (typeof clientStreak !== 'object' || clientStreak === null) return 0;
  const nested = (clientStreak as { calorieStreak?: unknown }).calorieStreak;
  if (typeof nested !== 'object' || nested === null) return 0;
  const length = (nested as { currentLength?: unknown }).currentLength;
  return typeof length === 'number' && Number.isFinite(length)
    ? Math.max(0, Math.floor(length))
    : 0;
}

export function parseSharePhotosToFriends(clientSettings: unknown): boolean {
  const parsed = settingsPayloadSchema.safeParse(clientSettings ?? {});
  if (parsed.success) return parsed.data.sharePhotosToFriends;
  if (
    typeof clientSettings === 'object' &&
    clientSettings !== null &&
    'sharePhotosToFriends' in clientSettings
  ) {
    return Boolean(
      (clientSettings as { sharePhotosToFriends?: unknown }).sharePhotosToFriends,
    );
  }
  return false;
}

export function friendMealsWindowStart(now = new Date()): Date {
  const since = new Date(now);
  since.setUTCDate(since.getUTCDate() - 7);
  since.setUTCHours(0, 0, 0, 0);
  return since;
}

export function friendStoriesWindowStart(now = new Date()): Date {
  return new Date(now.getTime() - 24 * 60 * 60 * 1000);
}

export function sumMealMacros(items: unknown): {
  protein: number;
  fat: number;
  carbs: number;
} {
  if (!Array.isArray(items)) {
    return { protein: 0, fat: 0, carbs: 0 };
  }
  return items.reduce<{ protein: number; fat: number; carbs: number }>(
    (acc, raw) => {
      const item = raw as MealItem;
      return {
        protein: acc.protein + finiteNonNeg(item.protein, 0),
        fat: acc.fat + finiteNonNeg(item.fat, 0),
        carbs: acc.carbs + finiteNonNeg(item.carbs, 0),
      };
    },
    { protein: 0, fat: 0, carbs: 0 },
  );
}

export function sortFriendsByStreakDesc(
  friends: FriendSummary[],
): FriendSummary[] {
  return [...friends].sort((a, b) => b.streak - a.streak);
}

/** Local dev / demo: allow self friend-request to test the flow solo. */
export function allowsDevSelfFriendRequest(): boolean {
  return process.env.NODE_ENV !== 'production';
}

export async function resolveFriendTarget(
  prisma: PrismaClient,
  rawQuery: string,
): Promise<FriendTarget | null> {
  let query = rawQuery.trim();
  if (!query) return null;
  if (query.startsWith('@')) {
    query = query.slice(1).trim();
  }
  if (!query) return null;

  const select = {
    id: true,
    username: true,
    firstName: true,
    photoUrl: true,
    telegramId: true,
  } as const;

  if (/^\d+$/.test(query)) {
    return prisma.user.findUnique({
      where: { telegramId: query },
      select,
    });
  }

  return prisma.user.findFirst({
    where: {
      username: { equals: query, mode: 'insensitive' },
    },
    select,
  });
}

export async function assertFriendship(
  prisma: PrismaClient,
  userA: string,
  userB: string,
): Promise<boolean> {
  const row = await prisma.friendRequest.findFirst({
    where: {
      status: 'accepted',
      OR: [
        { fromUserId: userA, toUserId: userB },
        { fromUserId: userB, toUserId: userA },
      ],
    },
    select: { id: true },
  });
  return row !== null;
}

/** Mark accepted friendship as declined. Returns false if none found. */
export async function removeFriendship(
  prisma: PrismaClient,
  userA: string,
  userB: string,
): Promise<boolean> {
  const row = await prisma.friendRequest.findFirst({
    where: {
      status: 'accepted',
      OR: [
        { fromUserId: userA, toUserId: userB },
        { fromUserId: userB, toUserId: userA },
      ],
    },
    select: { id: true },
  });
  if (!row) return false;
  await prisma.friendRequest.update({
    where: { id: row.id },
    data: { status: 'declined' },
  });
  return true;
}

function parseNutritionTargets(
  nutritionProfile: unknown,
): FriendProfile['targets'] {
  if (typeof nutritionProfile !== 'object' || nutritionProfile === null) {
    return null;
  }
  const targets = (nutritionProfile as { targets?: unknown }).targets;
  if (typeof targets !== 'object' || targets === null) return null;
  const t = targets as Record<string, unknown>;
  const kcal = t.kcal;
  const protein = t.protein;
  const fat = t.fat;
  const carbs = t.carbs;
  if (
    typeof kcal !== 'number' ||
    typeof protein !== 'number' ||
    typeof fat !== 'number' ||
    typeof carbs !== 'number'
  ) {
    return null;
  }
  const fiber = t.fiber;
  return {
    kcal,
    protein,
    fat,
    carbs,
    ...(typeof fiber === 'number' ? { fiber } : {}),
  };
}

export function uniqueWeightsByDate(
  rows: { date: string; kg: number }[],
): { date: string; kg: number }[] {
  const byDate = new Map<string, number>();
  for (const row of rows) {
    byDate.set(row.date, row.kg);
  }
  return [...byDate.entries()].map(([date, kg]) => ({ date, kg }));
}

function ymdDaysAgo(days: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function buildFriendProfile(
  prisma: PrismaClient,
  friendUserId: string,
): Promise<FriendProfile | null> {
  const user = await prisma.user.findUnique({
    where: { id: friendUserId },
    select: {
      id: true,
      firstName: true,
      username: true,
      clientStreak: true,
      goalKg: true,
      nutritionProfile: true,
      clientSettings: true,
    },
  });
  if (!user) return null;

  const since = friendMealsWindowStart();

  const [meals, latestWeight, weightRows] = await Promise.all([
    prisma.meal.findMany({
      where: {
        userId: friendUserId,
        deletedAt: null,
        status: 'ready',
        timestamp: { gte: since },
      },
      orderBy: { timestamp: 'desc' },
      select: {
        id: true,
        timestamp: true,
        name: true,
        items: true,
        totalCalories: true,
        portions: true,
        totalGrams: true,
        foodType: true,
        micronutrients: true,
        imageUri: true,
        imageUris: true,
        storyPublishedAt: true,
      },
    }),
    prisma.weightEntry.findFirst({
      where: { userId: friendUserId, deletedAt: null },
      orderBy: [{ date: 'desc' }, { clientUpdatedAt: 'desc' }],
      select: { kg: true },
    }),
    prisma.weightEntry.findMany({
      where: {
        userId: friendUserId,
        deletedAt: null,
        date: { gte: ymdDaysAgo(90) },
      },
      orderBy: [{ date: 'asc' }, { clientUpdatedAt: 'asc' }],
      select: { date: true, kg: true },
    }),
  ]);

  let existingPhotoIds = new Set<string>();
  const candidatePhotoIdsByMeal = new Map<string, string[]>();
  const allIds = new Set<string>();
  for (const meal of meals) {
    if (!meal.storyPublishedAt) continue;
    const ids = extractMealPhotoIds(meal);
    if (ids.length > 0) {
      candidatePhotoIdsByMeal.set(meal.id, ids);
      for (const id of ids) allIds.add(id);
    }
  }
  if (allIds.size > 0) {
    const photoRows = await prisma.mealPhoto.findMany({
      where: {
        userId: friendUserId,
        id: { in: [...allIds] },
      },
      select: { id: true },
    });
    existingPhotoIds = new Set(photoRows.map((p) => p.id));
  }

  return {
    userId: user.id,
    displayName: displayName(user),
    streak: parseStreakLength(user.clientStreak),
    calorieStreak: parseCalorieStreakLength(user.clientStreak),
    goalKg: user.goalKg,
    weightKg: latestWeight?.kg ?? null,
    weights: uniqueWeightsByDate(weightRows),
    targets: parseNutritionTargets(user.nutritionProfile),
    meals: meals.map((meal) => {
      const macros = sumMealMacros(meal.items);
      const parsedItems = parseFriendMealItems(meal.items);
      const photoIds = meal.storyPublishedAt
        ? (candidatePhotoIdsByMeal.get(meal.id) ?? []).filter((id) =>
            existingPhotoIds.has(id),
          )
        : [];
      return {
        id: meal.id,
        timestamp: meal.timestamp.toISOString(),
        name: meal.name,
        totalCalories: meal.totalCalories,
        protein: macros.protein,
        fat: macros.fat,
        carbs: macros.carbs,
        ...(photoIds.length > 0 ? { photoIds } : {}),
        ...(parsedItems.length > 0 ? { items: parsedItems } : {}),
        ...(typeof meal.portions === 'number' ? { portions: meal.portions } : {}),
        ...(typeof meal.totalGrams === 'number'
          ? { totalGrams: meal.totalGrams }
          : {}),
        ...(typeof meal.foodType === 'string' && meal.foodType.length > 0
          ? { foodType: meal.foodType }
          : {}),
        ...(meal.micronutrients != null
          ? { micronutrients: meal.micronutrients }
          : {}),
      };
    }),
  };
}

const friendListUserSelect = {
  id: true,
  firstName: true,
  username: true,
  photoUrl: true,
  clientStreak: true,
  goalKg: true,
  weightEntries: {
    where: { deletedAt: null },
    orderBy: [{ date: 'desc' as const }, { clientUpdatedAt: 'desc' as const }],
    take: 1,
    select: { kg: true },
  },
} as const;

export async function listAcceptedFriends(
  prisma: PrismaClient,
  userId: string,
): Promise<FriendSummary[]> {
  const rows = await prisma.friendRequest.findMany({
    where: {
      status: 'accepted',
      OR: [{ fromUserId: userId }, { toUserId: userId }],
    },
    include: {
      fromUser: { select: friendListUserSelect },
      toUser: { select: friendListUserSelect },
    },
  });

  const friends = rows.map((row) => {
    const friend = row.fromUserId === userId ? row.toUser : row.fromUser;
    return {
      userId: friend.id,
      displayName: displayName(friend),
      username: friend.username,
      streak: parseStreakLength(friend.clientStreak),
      calorieStreak: parseCalorieStreakLength(friend.clientStreak),
      goalKg: friend.goalKg,
      weightKg: friend.weightEntries[0]?.kg ?? null,
      ...(friend.photoUrl ? { photoUrl: friend.photoUrl } : {}),
    } satisfies FriendSummary;
  });

  return sortFriendsByStreakDesc(friends);
}

type StoryFriendUser = {
  id: string;
  firstName: string | null;
  username: string | null;
  photoUrl: string | null;
};

const storyFriendUserSelect = {
  id: true,
  firstName: true,
  username: true,
  photoUrl: true,
} as const;

function effectiveStoryTime(meal: {
  timestamp: Date;
  storyPublishedAt: Date | null;
}): Date {
  if (meal.storyPublishedAt && meal.storyPublishedAt > meal.timestamp) {
    return meal.storyPublishedAt;
  }
  return meal.timestamp;
}

export async function buildFriendStories(
  prisma: PrismaClient,
  userId: string,
  now = new Date(),
): Promise<FriendStoryGroup[]> {
  const [selfUser, friendRows] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: storyFriendUserSelect,
    }),
    prisma.friendRequest.findMany({
      where: {
        status: 'accepted',
        OR: [{ fromUserId: userId }, { toUserId: userId }],
      },
      include: {
        fromUser: { select: storyFriendUserSelect },
        toUser: { select: storyFriendUserSelect },
      },
    }),
  ]);

  const usersById = new Map<string, StoryFriendUser>();
  if (selfUser) {
    usersById.set(selfUser.id, selfUser);
  }
  for (const row of friendRows) {
    const friend = row.fromUserId === userId ? row.toUser : row.fromUser;
    if (!usersById.has(friend.id)) {
      usersById.set(friend.id, friend);
    }
  }

  const targetUserIds = [...usersById.keys()];
  if (targetUserIds.length === 0) return [];

  const windowStart = friendStoriesWindowStart(now);
  const meals = await prisma.meal.findMany({
    where: {
      userId: { in: targetUserIds },
      deletedAt: null,
      status: 'ready',
      OR: [
        { timestamp: { gte: windowStart } },
        { storyPublishedAt: { gte: windowStart } },
      ],
    },
    orderBy: { timestamp: 'asc' },
    select: {
      id: true,
      userId: true,
      timestamp: true,
      name: true,
      items: true,
      totalCalories: true,
      portions: true,
      totalGrams: true,
      foodType: true,
      micronutrients: true,
      healthiness: true,
      healthinessReason: true,
      imageUri: true,
      imageUris: true,
      storyPublishedAt: true,
      storyText: true,
    },
  });

  if (meals.length === 0) return [];

  const candidatePhotoIdsByMeal = new Map<string, string[]>();
  const allCandidatePhotoIds = new Set<string>();
  const photoPublishingUserIds = new Set<string>();

  for (const meal of meals) {
    if (!meal.storyPublishedAt) continue;
    const ids = extractMealPhotoIds(meal);
    if (ids.length === 0) continue;
    candidatePhotoIdsByMeal.set(meal.id, ids);
    photoPublishingUserIds.add(meal.userId);
    for (const id of ids) allCandidatePhotoIds.add(id);
  }

  let validPhotoKeys = new Set<string>();
  if (allCandidatePhotoIds.size > 0 && photoPublishingUserIds.size > 0) {
    const photoRows = await prisma.mealPhoto.findMany({
      where: {
        userId: { in: [...photoPublishingUserIds] },
        id: { in: [...allCandidatePhotoIds] },
      },
      select: { id: true, userId: true },
    });
    validPhotoKeys = new Set(photoRows.map((p) => `${p.userId}:${p.id}`));
  }

  const ownMealIds = meals.filter((m) => m.userId === userId).map((m) => m.id);
  const viewCountByMealId = new Map<string, number>();
  if (ownMealIds.length > 0 && prisma.storyView?.groupBy) {
    const viewRows = await prisma.storyView.groupBy({
      by: ['mealId'],
      where: { mealId: { in: ownMealIds } },
      _count: { viewerId: true },
    });
    for (const row of viewRows) {
      viewCountByMealId.set(row.mealId, row._count.viewerId);
    }
  }

  const mealsByUser = new Map<string, typeof meals>();
  for (const meal of meals) {
    const bucket = mealsByUser.get(meal.userId);
    if (bucket) {
      bucket.push(meal);
    } else {
      mealsByUser.set(meal.userId, [meal]);
    }
  }

  const groups: FriendStoryGroup[] = [];

  for (const [memberId, memberMeals] of mealsByUser) {
    const member = usersById.get(memberId);
    if (!member || memberMeals.length === 0) continue;

    const sortedMeals = [...memberMeals].sort(
      (a, b) => effectiveStoryTime(a).getTime() - effectiveStoryTime(b).getTime(),
    );
    const cappedMeals = sortedMeals.slice(-MAX_STORIES_PER_FRIEND);

    const mappedMeals: FriendStoryMeal[] = cappedMeals.map((meal) => {
      const macros = sumMealMacros(meal.items);
      const parsedItems = parseFriendMealItems(meal.items);
      const fiber = parsedItems.reduce((sum, item) => sum + item.fiber, 0);
      const isPublished = meal.storyPublishedAt != null;
      const photoIds = isPublished
        ? (candidatePhotoIdsByMeal.get(meal.id) ?? []).filter((id) =>
            validPhotoKeys.has(`${memberId}:${id}`),
          )
        : [];
      const healthinessReason = meal.healthinessReason?.trim();
      const storyText = isPublished ? meal.storyText?.trim() : undefined;

      return {
        id: meal.id,
        timestamp: meal.timestamp.toISOString(),
        name: meal.name,
        totalCalories: meal.totalCalories,
        protein: macros.protein,
        fat: macros.fat,
        carbs: macros.carbs,
        fiber,
        ...(photoIds.length > 0 ? { photoIds } : {}),
        ...(parsedItems.length > 0 ? { items: parsedItems } : {}),
        ...(typeof meal.portions === 'number' ? { portions: meal.portions } : {}),
        ...(typeof meal.totalGrams === 'number'
          ? { totalGrams: meal.totalGrams }
          : {}),
        ...(typeof meal.foodType === 'string' && meal.foodType.length > 0
          ? { foodType: meal.foodType }
          : {}),
        ...(meal.micronutrients != null
          ? { micronutrients: meal.micronutrients }
          : {}),
        ...(typeof meal.healthiness === 'number' &&
        Number.isFinite(meal.healthiness)
          ? { healthiness: meal.healthiness }
          : {}),
        ...(healthinessReason ? { healthinessReason } : {}),
        ...(meal.storyPublishedAt
          ? { storyPublishedAt: meal.storyPublishedAt.toISOString() }
          : {}),
        ...(storyText ? { storyText } : {}),
        ...(memberId === userId
          ? { viewCount: viewCountByMealId.get(meal.id) ?? 0 }
          : {}),
      };
    });

    const latestMeal = cappedMeals[cappedMeals.length - 1]!;
    const latestMealAt = effectiveStoryTime(latestMeal).toISOString();
    const photoUrl = member.photoUrl?.trim();
    const isOwn = memberId === userId;

    groups.push({
      userId: member.id,
      displayName: displayName(member),
      username: member.username,
      ...(photoUrl ? { photoUrl } : {}),
      ...(isOwn ? { isOwn: true } : {}),
      latestMealAt,
      meals: mappedMeals,
    });
  }

  return groups.sort((a, b) => {
    if (a.isOwn && !b.isOwn) return -1;
    if (!a.isOwn && b.isOwn) return 1;
    return b.latestMealAt.localeCompare(a.latestMealAt);
  });
}
