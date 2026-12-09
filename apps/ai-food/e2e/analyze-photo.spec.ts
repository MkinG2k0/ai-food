import { test, expect, waitForHome, dismissBlockingSheets } from './fixtures/test';
import { getCapturedAnalyzeBodies, overrideAnalyzeRoute } from './fixtures/gateway-mock';
import {
  mockGetUserMedia,
  openScanPage,
  TEST_IMAGE_PATH,
  uploadFromAddFoodGallery,
} from './fixtures/photo';

async function prepareMockCamera(page: import('@playwright/test').Page) {
  await mockGetUserMedia(page);
  await page.reload();
  await waitForHome(page);
}

test.describe('analyze photo', () => {
  test('галерея 1 фото создаёт ready-приём', async ({ onboardedPage: page }) => {
    await uploadFromAddFoodGallery(page, [TEST_IMAGE_PATH]);
    await expect(
      page.getByText('Куриный салат с рисом').first(),
    ).toBeVisible({ timeout: 30_000 });
  });

  test('галерея 3 фото создаёт 3 отдельных приёма', async ({
    onboardedPage: page,
  }) => {
    await uploadFromAddFoodGallery(page, [
      TEST_IMAGE_PATH,
      TEST_IMAGE_PATH,
      TEST_IMAGE_PATH,
    ]);

    await expect
      .poll(() => getCapturedAnalyzeBodies().length, { timeout: 30_000 })
      .toBe(3);

    for (const body of getCapturedAnalyzeBodies().slice(-3)) {
      const payload = body as {
        images?: string[];
        image?: string;
      };
      const imageCount =
        payload.images?.length ?? (payload.image ? 1 : 0);
      expect(imageCount).toBe(1);
    }

    await dismissBlockingSheets(page);
    await expect(
      page.getByRole('button', { name: /Куриный салат с рисом/ }),
    ).toHaveCount(3, { timeout: 30_000 });
  });

  test('галерея 1 фото с комментарием отправляет image и description одним запросом', async ({
    onboardedPage: page,
  }) => {
    await uploadFromAddFoodGallery(page, [TEST_IMAGE_PATH], {
      comment: 'куриная грудка 200 г без соуса',
    });

    await expect(
      page.getByText('Куриный салат с рисом').first(),
    ).toBeVisible({ timeout: 30_000 });

    expect(getCapturedAnalyzeBodies()).toHaveLength(1);
    const body = getCapturedAnalyzeBodies()[0] as {
      description?: string;
      images?: string[];
      image?: string;
    };
    expect(body.description).toBe('куриная грудка 200 г без соуса');
    expect(body.images?.length ?? (body.image ? 1 : 0)).toBe(1);
  });

  test('scan: галерея позволяет добавить комментарий и возвращает на главную', async ({
    onboardedPage: page,
  }) => {
    await page.goto('/scan');
    await page.getByLabel('Выбор из галереи').setInputFiles(TEST_IMAGE_PATH);
    await expect(
      page.getByRole('heading', { name: 'Фото + Описание' }),
    ).toBeVisible();
    await page
      .getByPlaceholder(/Комментарий \(необязательно\)/)
      .fill('рис с курицей на пару');
    await page.getByRole('button', { name: 'Отправить' }).click();
    await expect(page).toHaveURL('/', { timeout: 30_000 });
    await expect(
      page.getByText('Куриный салат с рисом').first(),
    ).toBeVisible({ timeout: 30_000 });

    const body = getCapturedAnalyzeBodies().at(-1) as {
      description?: string;
      images?: string[];
    };
    expect(body.description).toBe('рис с курицей на пару');
    expect(body.images?.length).toBeGreaterThan(0);
  });

  test('scan: галерея без комментария отправляется сразу по кнопке Отправить', async ({
    onboardedPage: page,
  }) => {
    await page.goto('/scan');
    await page.getByLabel('Выбор из галереи').setInputFiles(TEST_IMAGE_PATH);
    await expect(
      page.getByRole('heading', { name: 'Фото + Описание' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Отправить' }).click();
    await expect(page).toHaveURL('/', { timeout: 30_000 });
    await expect(
      page.getByText('Куриный салат с рисом').first(),
    ).toBeVisible({ timeout: 30_000 });
  });

  test('scan: снимок без описания через mock камеру', async ({
    onboardedPage: page,
  }) => {
    await prepareMockCamera(page);
    await openScanPage(page);
    const shutter = page.getByRole('button', {
      name: 'Сфотографировать',
      exact: true,
    });
    await expect(shutter).toBeEnabled({ timeout: 15_000 });
    await shutter.click();
    await expect(page).toHaveURL('/', { timeout: 30_000 });
    await expect(
      page.getByText('Куриный салат с рисом').first(),
    ).toBeVisible({ timeout: 30_000 });
  });

  test('scan: фото + описание отправляет image и description', async ({
    onboardedPage: page,
  }) => {
    await prepareMockCamera(page);
    await openScanPage(page);
    await expect(
      page.getByLabel('Сфотографировать с описанием'),
    ).toBeEnabled({ timeout: 15_000 });
    await page.getByLabel('Сфотографировать с описанием').click();
    await expect(
      page.getByRole('heading', { name: 'Камера + Описание' }),
    ).toBeVisible();
    await page
      .getByPlaceholder('Напр.: куриный салат с рисом, без соуса')
      .fill('куриный салат с рисом');
    await page.getByRole('button', { name: 'Отправить' }).click();
    await expect(page).toHaveURL('/', { timeout: 30_000 });
    await expect.poll(() => getCapturedAnalyzeBodies().length).toBeGreaterThan(0);
    const body = getCapturedAnalyzeBodies().at(-1) as {
      description?: string;
      images?: string[];
    };
    expect(body.description).toBe('куриный салат с рисом');
    expect(body.images?.length).toBeGreaterThan(0);
  });

  test('analyze error показывает карточку с retry', async ({
    onboardedPage: page,
  }) => {
    await overrideAnalyzeRoute(page, 'invalidInput');
    await page.getByLabel('Добавить еду').click();
    await page.getByRole('button', { name: 'Описать' }).click();
    await page.getByPlaceholder('Напр.: куриный салат с рисом').fill('суп');
    await page.getByRole('button', { name: 'Отправить' }).click();
    await expect(page.getByRole('button', { name: 'Повторить' })).toBeVisible({
      timeout: 30_000,
    });
  });

  test('quota exceeded редиректит на subscribe', async ({
    loggedInPage: page,
  }) => {
    await overrideAnalyzeRoute(page, 'quota402');
    await page.getByLabel('Добавить еду').click();
    await page.getByRole('button', { name: 'Описать' }).click();
    await page.getByPlaceholder('Напр.: куриный салат с рисом').fill('суп');
    await page.getByRole('button', { name: 'Отправить' }).click();
    const subscribeCta = page.getByRole('button', { name: 'Оформить лицензию' });
    await expect(subscribeCta).toBeVisible({ timeout: 30_000 });
    await subscribeCta.click();
    await expect(page).toHaveURL(/\/subscribe/);
  });
});
