import {
  test,
  expect,
  waitForBootSplashGone,
  waitForNewsSheetSettled,
  dismissBlockingSheets,
} from './fixtures/test';
import { mockAiGateway } from './fixtures/gateway-mock';
import {
  buildLoggedInStorage,
  DEFAULT_E2E_TARGETS,
  e2eTodayLocalDateKey,
  persistEnvelope,
} from './fixtures/seed';

test.describe('weight stats & nutrition profile sync', () => {
  test('legacy profile without targetWeightDate syncs cleanly without Invalid nutrition profile error', async ({
    page,
  }) => {
    const legacyProfile = {
      gender: 'male',
      age: 30,
      height: 178,
      weight: 80,
      activity: 'medium',
      goal: 'lose',
      targetWeight: 75,
      targetWeightDate: '',
      planStartDate: null,
      planStartWeight: null,
    };
    const storage = buildLoggedInStorage();
    const profileEnvelope = persistEnvelope({
      profile: legacyProfile,
      targets: DEFAULT_E2E_TARGETS,
      micronutrientTargets: null,
      suppressRemoteRestore: false,
    });
    storage['ai-food-profile'] = profileEnvelope;
    storage['CapacitorStorage.ai-food-profile'] = profileEnvelope;

    await page.addInitScript((data: Record<string, string>) => {
      for (const [key, value] of Object.entries(data)) {
        window.localStorage.setItem(key, value);
      }
    }, storage);

    const profilePutStatuses: number[] = [];
    await mockAiGateway(page);
    page.on('response', (res) => {
      if (res.url().includes('/auth/profile') && res.request().method() === 'PUT') {
        profilePutStatuses.push(res.status());
      }
    });

    await page.goto('/stats');
    await waitForBootSplashGone(page);
    await waitForNewsSheetSettled(page);
    await dismissBlockingSheets(page);

    await page.getByRole('button', { name: '+ Записать вес' }).click();
    const weightInput = page.locator('input[type="number"]');
    await weightInput.fill('79.4');
    await page.getByRole('button', { name: 'Сохранить' }).click();

    await expect(page.getByText('Invalid nutrition profile')).toHaveCount(0);
    await expect.poll(() => profilePutStatuses.length).toBeGreaterThan(0);
    expect(profilePutStatuses.every((s) => s === 200)).toBe(true);
    await expect(page.getByText('79.4').first()).toBeVisible();
  });

  test('tap chart point to inspect, edit weight & date, and delete entry', async ({
    onboardedPage: page,
  }) => {
    await page.goto('/stats');
    await expect(
      page.getByRole('heading', { name: 'Статистика' }),
    ).toBeVisible();

    const todayYmd = e2eTodayLocalDateKey();

    // Add today's weight
    await page.getByRole('button', { name: '+ Записать вес' }).click();
    await page.locator('input[type="number"]').fill('72.6');
    await page.getByRole('button', { name: 'Сохранить' }).click();

    // Tap point on chart
    const point = page.getByTestId(`weight-point-${todayYmd}`);
    await expect(point).toBeVisible();
    await point.click();

    await expect(
      page.getByRole('heading', { name: 'Запись веса' }),
    ).toBeVisible();
    await expect(page.getByText('72.6').last()).toBeVisible();

    // Edit weight & move to yesterday
    await page.getByRole('button', { name: 'Редактировать' }).click();
    await expect(
      page.getByRole('heading', { name: 'Редактировать вес' }),
    ).toBeVisible();

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayYmd = e2eTodayLocalDateKey(yesterday);

    await page.locator('input[type="date"]').fill(yesterdayYmd);
    await page.locator('input[type="number"]').fill('71.9');
    await page.getByRole('button', { name: 'Сохранить' }).click();

    // Old point gone, moved point visible with updated weight
    await expect(page.getByTestId(`weight-point-${todayYmd}`)).toHaveCount(0);
    const movedPoint = page.getByTestId(`weight-point-${yesterdayYmd}`);
    await expect(movedPoint).toBeVisible();
    await movedPoint.click();
    await expect(page.getByText('71.9').last()).toBeVisible();

    // Delete with confirmation
    await page.getByRole('button', { name: 'Удалить' }).click();
    await expect(
      page.getByRole('heading', { name: 'Удалить запись веса?' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Удалить' }).last().click();

    await expect(page.getByTestId(`weight-point-${yesterdayYmd}`)).toHaveCount(
      0,
    );
  });
});
