import type {
  FriendProfile,
  FriendRequestsResponse,
  FriendStoryGroup,
  FriendSummary,
} from '../api/friendsApi';

export const LOCAL_DEMO_TOKEN = 'local-demo-token';

const DEMO_PHOTO_BOWL = '11111111-1111-4111-8111-111111111101';
const DEMO_PHOTO_SALAD = '11111111-1111-4111-8111-111111111102';

export function isDemoFriendId(userId: string): boolean {
  return userId.startsWith('demo-friend-');
}

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

function daysAgoYmd(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDemoFriends(): FriendSummary[] {
  return [
    {
      userId: 'demo-friend-dima',
      displayName: 'Дмитрий',
      username: 'dima_run',
      streak: 21,
      calorieStreak: 14,
      goalKg: 80,
      weightKg: 83.4,
    },
    {
      userId: 'demo-friend-alex',
      displayName: 'Алексей',
      username: 'alex_fit',
      streak: 12,
      calorieStreak: 9,
      goalKg: 74,
      weightKg: 77.2,
    },
    {
      userId: 'demo-friend-maria',
      displayName: 'Мария',
      username: 'maria_k',
      streak: 7,
      calorieStreak: 5,
      goalKg: 58,
      weightKg: 60.5,
    },
  ];
}

export function getDemoFriendRequests(): FriendRequestsResponse {
  return {
    incoming: [
      {
        requestId: 'demo-req-elena',
        userId: 'demo-friend-elena',
        displayName: 'Елена',
        username: 'elena_healthy',
        createdAt: hoursAgoIso(5),
      },
    ],
    outgoing: [],
  };
}

export function getDemoFriendStories(): FriendStoryGroup[] {
  const alexMeal1At = hoursAgoIso(3.5);
  const alexMeal2At = hoursAgoIso(1);
  const mariaMeal1At = hoursAgoIso(4);
  const mariaMeal2At = hoursAgoIso(0.5);
  const dimaMeal1At = hoursAgoIso(2);

  return [
    {
      userId: 'demo-friend-maria',
      displayName: 'Мария',
      username: 'maria_k',
      sharePhotosToFriends: false,
      latestMealAt: mariaMeal2At,
      meals: [
        {
          id: 'demo-story-maria-1',
          timestamp: mariaMeal1At,
          name: 'Пицца Маргарита',
          totalCalories: 720,
          protein: 28,
          fat: 30,
          carbs: 84,
          fiber: 4,
          totalGrams: 340,
          portions: 1,
          foodType: 'pizza',
          healthiness: 5,
          healthinessReason: 'Много быстрых углеводов и насыщенных жиров',
          items: [
            {
              name: 'Тесто пшеничное',
              calories: 410,
              protein: 12,
              fat: 8,
              carbs: 72,
              fiber: 3,
              grams: 190,
            },
            {
              name: 'Сыр моцарелла',
              calories: 250,
              protein: 15,
              fat: 19,
              carbs: 3,
              fiber: 0,
              grams: 90,
            },
            {
              name: 'Томатный соус и базилик',
              calories: 60,
              protein: 1,
              fat: 3,
              carbs: 9,
              fiber: 1,
              grams: 60,
            },
          ],
        },
        {
          id: 'demo-story-maria-2',
          timestamp: mariaMeal2At,
          name: 'Круассан и капучино',
          totalCalories: 410,
          protein: 10,
          fat: 19,
          carbs: 49,
          fiber: 2,
          totalGrams: 290,
          portions: 1,
          foodType: 'bakery',
          healthiness: 4,
          healthinessReason: 'Сладкая выпечка — лучше сочетать с белком',
          items: [
            {
              name: 'Круассан сливочный',
              calories: 290,
              protein: 6,
              fat: 15,
              carbs: 33,
              fiber: 2,
              grams: 70,
            },
            {
              name: 'Капучино на молоке',
              calories: 120,
              protein: 4,
              fat: 4,
              carbs: 16,
              fiber: 0,
              grams: 220,
            },
          ],
        },
      ],
    },
    {
      userId: 'demo-friend-alex',
      displayName: 'Алексей',
      username: 'alex_fit',
      sharePhotosToFriends: true,
      latestMealAt: alexMeal2At,
      meals: [
        {
          id: 'demo-story-alex-1',
          timestamp: alexMeal1At,
          name: 'Боул с лососем и авокадо',
          totalCalories: 560,
          protein: 36,
          fat: 24,
          carbs: 48,
          fiber: 7,
          totalGrams: 380,
          portions: 1,
          foodType: 'bowl',
          photoIds: [DEMO_PHOTO_BOWL],
          healthiness: 9,
          healthinessReason: 'Отличный баланс белка, омега-3 и клетчатки',
          micronutrients: [
            { id: 'vit_d', amount: 11, unit: 'µg' },
            { id: 'omega3', amount: 1800, unit: 'mg' },
            { id: 'potassium', amount: 720, unit: 'mg' },
          ],
          items: [
            {
              name: 'Лосось слабосолёный',
              calories: 230,
              protein: 24,
              fat: 14,
              carbs: 0,
              fiber: 0,
              grams: 120,
            },
            {
              name: 'Рис бурый отварной',
              calories: 185,
              protein: 4,
              fat: 2,
              carbs: 39,
              fiber: 3,
              grams: 150,
            },
            {
              name: 'Авокадо',
              calories: 115,
              protein: 2,
              fat: 8,
              carbs: 6,
              fiber: 3,
              grams: 70,
            },
            {
              name: 'Эдамаме и огурец',
              calories: 30,
              protein: 6,
              fat: 0,
              carbs: 3,
              fiber: 1,
              grams: 40,
            },
          ],
        },
        {
          id: 'demo-story-alex-2',
          timestamp: alexMeal2At,
          name: 'Греческий салат с курицей',
          totalCalories: 390,
          protein: 32,
          fat: 18,
          carbs: 22,
          fiber: 5,
          totalGrams: 320,
          portions: 1,
          foodType: 'salad',
          photoIds: [DEMO_PHOTO_SALAD],
          healthiness: 9,
          healthinessReason: 'Высокое содержание белка и свежих овощей',
          items: [
            {
              name: 'Куриная грудка гриль',
              calories: 195,
              protein: 28,
              fat: 5,
              carbs: 0,
              fiber: 0,
              grams: 130,
            },
            {
              name: 'Сыр фета и оливки',
              calories: 125,
              protein: 3,
              fat: 12,
              carbs: 4,
              fiber: 1,
              grams: 60,
            },
            {
              name: 'Томаты, огурцы и листья салата',
              calories: 70,
              protein: 1,
              fat: 1,
              carbs: 18,
              fiber: 4,
              grams: 130,
            },
          ],
        },
      ],
    },
    {
      userId: 'demo-friend-dima',
      displayName: 'Дмитрий',
      username: 'dima_run',
      sharePhotosToFriends: true,
      latestMealAt: dimaMeal1At,
      meals: [
        {
          id: 'demo-story-dima-1',
          timestamp: dimaMeal1At,
          name: 'Том Ям с креветками',
          totalCalories: 340,
          protein: 26,
          fat: 14,
          carbs: 28,
          fiber: 3,
          totalGrams: 400,
          portions: 1,
          foodType: 'soup',
          healthiness: 8,
          healthinessReason: 'Лёгкий белковый суп с невысокой калорийностью',
          items: [
            {
              name: 'Креветки тигровые',
              calories: 130,
              protein: 22,
              fat: 2,
              carbs: 1,
              fiber: 0,
              grams: 130,
            },
            {
              name: 'Бульон с кокосовым молоком и грибами',
              calories: 140,
              protein: 3,
              fat: 11,
              carbs: 9,
              fiber: 2,
              grams: 200,
            },
            {
              name: 'Рис жасмин',
              calories: 70,
              protein: 1,
              fat: 1,
              carbs: 18,
              fiber: 1,
              grams: 70,
            },
          ],
        },
      ],
    },
  ];
}

export function getDemoFriendProfile(userId: string): FriendProfile | null {
  const friend = getDemoFriends().find((f) => f.userId === userId);
  const storyGroup = getDemoFriendStories().find((g) => g.userId === userId);
  if (!friend || !storyGroup) return null;

  const baseWeight = friend.weightKg ?? 75;
  return {
    userId: friend.userId,
    displayName: friend.displayName,
    streak: friend.streak,
    calorieStreak: friend.calorieStreak,
    goalKg: friend.goalKg,
    weightKg: friend.weightKg,
    weights: [
      { date: daysAgoYmd(14), kg: Number((baseWeight + 1.1).toFixed(1)) },
      { date: daysAgoYmd(10), kg: Number((baseWeight + 0.8).toFixed(1)) },
      { date: daysAgoYmd(6), kg: Number((baseWeight + 0.4).toFixed(1)) },
      { date: daysAgoYmd(2), kg: Number((baseWeight + 0.1).toFixed(1)) },
      { date: daysAgoYmd(0), kg: baseWeight },
    ],
    targets: {
      kcal: 2200,
      protein: 145,
      fat: 70,
      carbs: 240,
      fiber: 30,
    },
    sharePhotosToFriends: storyGroup.sharePhotosToFriends,
    meals: storyGroup.meals,
  };
}

function buildFoodPhotoSvg(kind: 'bowl' | 'salad'): string {
  if (kind === 'bowl') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 960" width="720" height="960">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#1e293b"/>
          <stop offset="100%" stop-color="#0f172a"/>
        </linearGradient>
        <radialGradient id="plate" cx="50%" cy="48%" r="45%">
          <stop offset="0%" stop-color="#fefce8"/>
          <stop offset="85%" stop-color="#e2e8f0"/>
          <stop offset="100%" stop-color="#94a3b8"/>
        </radialGradient>
      </defs>
      <rect width="720" height="960" fill="url(#bg)"/>
      <circle cx="360" cy="460" r="265" fill="#020617" opacity="0.45"/>
      <circle cx="360" cy="450" r="250" fill="url(#plate)"/>
      <circle cx="360" cy="450" r="218" fill="#f8fafc"/>
      <!-- Rice base -->
      <path d="M160 450 A200 200 0 0 0 560 450 L360 450 Z" fill="#fef3c7"/>
      <!-- Salmon slices -->
      <ellipse cx="285" cy="365" rx="82" ry="42" transform="rotate(-18 285 365)" fill="#fb7185"/>
      <ellipse cx="305" cy="388" rx="76" ry="36" transform="rotate(-12 305 388)" fill="#f43f5e"/>
      <path d="M235 360 Q285 345 340 365" stroke="#ffe4e6" stroke-width="5" fill="none" opacity="0.7"/>
      <path d="M250 388 Q305 372 358 392" stroke="#ffe4e6" stroke-width="5" fill="none" opacity="0.7"/>
      <!-- Avocado slices -->
      <ellipse cx="455" cy="375" rx="68" ry="34" transform="rotate(24 455 375)" fill="#4ade80"/>
      <ellipse cx="445" cy="405" rx="66" ry="30" transform="rotate(15 445 405)" fill="#86efac"/>
      <ellipse cx="432" cy="432" rx="62" ry="26" transform="rotate(6 432 432)" fill="#22c55e"/>
      <!-- Edamame & greens -->
      <circle cx="265" cy="520" r="18" fill="#16a34a"/>
      <circle cx="305" cy="542" r="17" fill="#22c55e"/>
      <circle cx="348" cy="555" r="16" fill="#16a34a"/>
      <circle cx="242" cy="485" r="16" fill="#22c55e"/>
      <!-- Sesame seeds -->
      <circle cx="385" cy="510" r="4" fill="#1e293b"/>
      <circle cx="425" cy="525" r="4" fill="#1e293b"/>
      <circle cx="460" cy="495" r="4" fill="#1e293b"/>
      <circle cx="405" cy="480" r="4" fill="#1e293b"/>
    </svg>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 960" width="720" height="960">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#064e3b"/>
        <stop offset="100%" stop-color="#09090b"/>
      </linearGradient>
    </defs>
    <rect width="720" height="960" fill="url(#bg)"/>
    <circle cx="360" cy="462" r="260" fill="#000" opacity="0.4"/>
    <circle cx="360" cy="450" r="248" fill="#f1f5f9"/>
    <circle cx="360" cy="450" r="214" fill="#dcfce7"/>
    <!-- Lettuce leaves -->
    <circle cx="290" cy="410" r="95" fill="#22c55e" opacity="0.85"/>
    <circle cx="425" cy="420" r="92" fill="#16a34a" opacity="0.85"/>
    <circle cx="355" cy="515" r="96" fill="#4ade80" opacity="0.85"/>
    <!-- Grilled chicken strips -->
    <rect x="265" y="385" width="130" height="32" rx="16" transform="rotate(-14 265 385)" fill="#f59e0b"/>
    <rect x="285" y="430" width="145" height="34" rx="17" transform="rotate(-8 285 430)" fill="#d97706"/>
    <!-- Cherry tomatoes -->
    <circle cx="450" cy="390" r="26" fill="#ef4444"/>
    <circle cx="255" cy="500" r="24" fill="#dc2626"/>
    <circle cx="440" cy="525" r="25" fill="#ef4444"/>
    <!-- Feta cubes -->
    <rect x="380" y="455" width="42" height="38" rx="8" fill="#ffffff"/>
    <rect x="315" y="495" width="38" height="36" rx="8" fill="#f8fafc"/>
    <!-- Olives -->
    <ellipse cx="410" cy="360" rx="18" ry="12" fill="#18181b"/>
    <ellipse cx="330" cy="355" rx="18" ry="12" fill="#27272a"/>
    <ellipse cx="475" cy="465" rx="18" ry="12" fill="#18181b"/>
  </svg>`;
}

export async function getDemoFriendPhotoBlob(
  friendUserId: string,
  photoId: string,
): Promise<Blob | null> {
  if (!isDemoFriendId(friendUserId)) return null;
  if (photoId === DEMO_PHOTO_BOWL) {
    return new Blob([buildFoodPhotoSvg('bowl')], { type: 'image/svg+xml' });
  }
  if (photoId === DEMO_PHOTO_SALAD) {
    return new Blob([buildFoodPhotoSvg('salad')], { type: 'image/svg+xml' });
  }
  return null;
}
