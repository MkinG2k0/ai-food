import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, waitForHome, dismissBlockingSheets } from './fixtures/test';
import { E2E_DEMO_TOKEN, mockAiGateway } from './fixtures/gateway-mock';
import { buildLoggedInStorage } from './fixtures/seed';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MEAL_JPG_BYTES = fs.readFileSync(
  path.join(__dirname, 'fixtures/assets/meal.jpg'),
);

test.describe('friends stories', () => {
  test('renders Instagram-style stories tray, photo + KBJU detail sheet, and food-type icon fallback when photos are disabled', async ({
    page,
  }) => {
    const storage = buildLoggedInStorage();
    await page.addInitScript((data: Record<string, string>) => {
      if (window.sessionStorage.getItem('__e2e_seeded') === '1') return;
      window.sessionStorage.setItem('__e2e_seeded', '1');
      for (const [key, value] of Object.entries(data)) {
        window.localStorage.setItem(key, value);
      }
    }, storage);

    await mockAiGateway(page);

    const friendAPhotoId = '11111111-1111-4111-8111-111111111111';
    const friendBPhotoId = '22222222-2222-4222-8222-222222222222';
    const nowIso = new Date().toISOString();
    const earlierIso = new Date(Date.now() - 2 * 3600_000).toISOString();

    const storiesPayload = [
      {
        userId: 'friend-a',
        displayName: 'Алексей',
        username: 'alex_fit',
        sharePhotosToFriends: true,
        latestMealAt: nowIso,
        meals: [
          {
            id: 'story-meal-a1',
            timestamp: earlierIso,
            name: 'Овсянка с ягодами',
            totalCalories: 380,
            protein: 14,
            fat: 9,
            carbs: 62,
            fiber: 7,
            totalGrams: 280,
            portions: 1,
            foodType: 'bowl',
            photoIds: [friendAPhotoId],
            healthiness: 9,
            healthinessReason: 'Сложные углеводы и антиоксиданты',
            items: [
              {
                name: 'Овсяные хлопья',
                calories: 260,
                protein: 10,
                fat: 6,
                carbs: 44,
                fiber: 5,
                grams: 200,
              },
              {
                name: 'Черника',
                calories: 120,
                protein: 4,
                fat: 3,
                carbs: 18,
                fiber: 2,
                grams: 80,
              },
            ],
          },
          {
            id: 'story-meal-a2',
            timestamp: nowIso,
            name: 'Греческий салат',
            totalCalories: 310,
            protein: 12,
            fat: 22,
            carbs: 14,
            fiber: 4,
            foodType: 'salad',
          },
        ],
      },
      {
        userId: 'friend-b',
        displayName: 'Мария',
        username: 'maria_k',
        sharePhotosToFriends: false,
        latestMealAt: earlierIso,
        meals: [
          {
            id: 'story-meal-b1',
            timestamp: earlierIso,
            name: 'Пицца Четыре сыра',
            totalCalories: 740,
            protein: 32,
            fat: 34,
            carbs: 76,
            fiber: 3,
            totalGrams: 340,
            foodType: 'pizza',
            healthiness: 5,
            items: [
              {
                name: 'Сырная основа',
                calories: 740,
                protein: 32,
                fat: 34,
                carbs: 76,
                fiber: 3,
                grams: 340,
              },
            ],
          },
        ],
      },
    ];

    const requestedFriendPhotoUrls: string[] = [];

    await page.route('**/user/friends/stories', async (route) => {
      const token = route.request().headers()['x-user-token'];
      if (token !== E2E_DEMO_TOKEN) {
        await route.fulfill({ status: 401 });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ stories: storiesPayload }),
      });
    });

    await page.route('**/user/friends/*/photos/*', async (route) => {
      const url = route.request().url();
      requestedFriendPhotoUrls.push(url);
      if (url.includes(`/friend-a/photos/${friendAPhotoId}`)) {
        await route.fulfill({
          status: 200,
          contentType: 'image/jpeg',
          body: MEAL_JPG_BYTES,
        });
        return;
      }
      await route.fulfill({ status: 403 });
    });

    await page.goto('/');
    await waitForHome(page);
    await dismissBlockingSheets(page);

    const storiesRegion = page.getByRole('region', { name: 'Истории друзей' });
    await expect(storiesRegion).toBeVisible();

    const alexStoryBtn = page.getByRole('button', { name: 'История: Алексей' });
    const mariaStoryBtn = page.getByRole('button', { name: 'История: Мария' });
    await expect(alexStoryBtn).toHaveAttribute('data-seen', 'false');
    await expect(mariaStoryBtn).toHaveAttribute('data-seen', 'false');

    // Open Алексей's story -> photo + bottom KBJU
    await alexStoryBtn.click();
    await expect(page.getByTestId('story-meal-photo')).toBeVisible();
    await expect(page.getByText('Овсянка с ягодами')).toBeVisible();
    const kbjuTrigger = page.getByTestId('story-kbju-trigger');
    await expect(kbjuTrigger).toContainText('380');

    // Click KBJU -> detailed meal sheet opens
    await kbjuTrigger.click();
    const detailSheet = page.getByTestId('story-meal-detail-sheet');
    await expect(detailSheet).toBeVisible();
    await expect(detailSheet).toContainText('Овсяные хлопья');
    await expect(detailSheet).toContainText('Черника');
    await expect(detailSheet).toContainText('Полезность 9/10');

    // Close detail sheet via Escape
    await page.keyboard.press('Escape');
    await expect(detailSheet).not.toBeVisible();

    // Advance to Алексей's second slide (salad without photo)
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('story-food-type-placeholder')).toContainText(
      'Салат',
    );
    await expect(page.getByText('Греческий салат')).toBeVisible();

    // Advance to Мария (sharePhotosToFriends: false -> food-type icon, no photo)
    await page.keyboard.press('ArrowRight');
    const mariaPlaceholder = page.getByTestId('story-food-type-placeholder');
    await expect(mariaPlaceholder).toContainText('Пицца');
    await expect(mariaPlaceholder).toContainText('Пицца Четыре сыра');
    await expect(page.getByTestId('story-meal-photo')).not.toBeVisible();

    // Advance past last slide -> viewer closes and both friends are marked seen
    await page.keyboard.press('ArrowRight');
    await expect(
      page.getByRole('dialog', { name: /История:/ }),
    ).not.toBeVisible();

    await expect(alexStoryBtn).toHaveAttribute('data-seen', 'true');
    await expect(mariaStoryBtn).toHaveAttribute('data-seen', 'true');

    // Privacy check: friend-b's photo endpoint was never requested
    expect(
      requestedFriendPhotoUrls.some((url) => url.includes('friend-b') || url.includes(friendBPhotoId)),
    ).toBe(false);
  });
});
