import { test, expect, waitForHome, dismissBlockingSheets } from './fixtures/test';
import { E2E_DEMO_TOKEN, mockAiGateway } from './fixtures/gateway-mock';
import { buildLoggedInStorage } from './fixtures/seed';

test.describe('copy meal from friend', () => {
  test('copy friend meal into own diary and persist across reload', async ({
    page,
  }) => {
    const storage = buildLoggedInStorage({
      settings: { featureComposition: true },
    });
    await page.addInitScript((data: Record<string, string>) => {
      if (window.sessionStorage.getItem('__e2e_seeded') === '1') return;
      window.sessionStorage.setItem('__e2e_seeded', '1');
      for (const [key, value] of Object.entries(data)) {
        window.localStorage.setItem(key, value);
      }
    }, storage);

    await mockAiGateway(page);

    const friendProfile = {
      userId: 'friend-alex',
      displayName: 'Алексей',
      streak: 5,
      calorieStreak: 3,
      goalKg: 72,
      weightKg: 76,
      weights: [{ date: '2026-12-01', kg: 76 }],
      targets: { kcal: 2200, protein: 140, fat: 70, carbs: 240, fiber: 30 },
      sharePhotosToFriends: false,
      meals: [
        {
          id: 'friend-meal-99',
          timestamp: new Date().toISOString(),
          name: 'Гречка с индейкой',
          totalCalories: 510,
          protein: 42,
          fat: 12,
          carbs: 56,
          portions: 1,
          totalGrams: 350,
          foodType: 'bowl',
          items: [
            {
              name: 'Индейка филе',
              calories: 270,
              protein: 36,
              carbs: 0,
              fat: 10,
              fiber: 0,
              grams: 180,
            },
            {
              name: 'Гречка отварная',
              calories: 240,
              protein: 6,
              carbs: 56,
              fat: 2,
              fiber: 3,
              grams: 170,
            },
          ],
        },
      ],
    };

    await page.route('**/user/friends', async (route) => {
      const token = route.request().headers()['x-user-token'];
      if (token !== E2E_DEMO_TOKEN) {
        await route.fulfill({ status: 401 });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          friends: [
            {
              userId: 'friend-alex',
              displayName: 'Алексей',
              username: 'alex_fit',
              streak: 5,
              calorieStreak: 3,
              goalKg: 72,
              weightKg: 76,
            },
          ],
        }),
      });
    });

    await page.route('**/user/friends/friend-alex/profile', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(friendProfile),
      });
    });

    await page.goto('/friends/friend-alex');
    await expect(
      page.getByRole('heading', { name: 'Алексей' }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Гречка с индейкой')).toBeVisible();

    await page
      .getByRole('button', { name: 'Скопировать блюдо Гречка с индейкой себе' })
      .click();

    await expect(page.getByText('Блюдо скопировано в дневник')).toBeVisible();
    await page.getByRole('button', { name: 'Открыть' }).click();

    await expect(page).toHaveURL(/\/meal\//);
    await expect(
      page.getByRole('heading', { name: 'Гречка с индейкой' }),
    ).toBeVisible();
    await expect(page.getByLabel('Калории блюда')).toHaveValue('510');
    await expect(page.getByText('Индейка филе')).toBeVisible();
    await expect(page.getByText('Гречка отварная')).toBeVisible();

    await page.goto('/');
    await waitForHome(page);
    await page.reload();
    await dismissBlockingSheets(page);
    await expect(page.getByText('Гречка с индейкой').first()).toBeVisible();
  });
});
