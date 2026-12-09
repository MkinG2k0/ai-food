import {
  test,
  expect,
  waitForBootSplashGone,
  waitForNewsSheetSettled,
  dismissBlockingSheets,
  waitForHome,
} from './fixtures/test';

test.describe('local custom barcodes', () => {
  test('create local product on OFF 404, add to diary, reload, and reuse locally', async ({
    onboardedPage: page,
  }) => {
    let offRequests = 0;
    await page.route('https://world.openfoodfacts.org/**', async (route) => {
      offRequests += 1;
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({
          code: '4601234567890',
          status: 0,
          status_verbose: 'product not found',
        }),
      });
    });

    await page.goto('/scan?mode=barcode&barcodeOnly=1');
    await waitForBootSplashGone(page);
    await waitForNewsSheetSettled(page);
    await dismissBlockingSheets(page);

    await page.getByRole('button', { name: 'Ввести код' }).click();
    await page.getByRole('textbox', { name: 'Штрихкод' }).fill('4601234567890');
    await page.getByRole('button', { name: 'Найти' }).click();

    await expect(
      page.getByRole('heading', { name: 'Штрихкод отсутствует в базе' }),
    ).toBeVisible();
    expect(offRequests).toBe(1);

    await page.getByRole('button', { name: 'Создать продукт' }).click();
    await expect(
      page.getByRole('heading', { name: 'Новый продукт' }),
    ).toBeVisible();

    await page.getByLabel('Название').fill('Творог фермерский');
    await page.getByLabel('Порция, г').fill('200');
    await page.getByLabel('Калории, ккал').fill('120');
    await page.getByLabel('Белки, г').fill('18');
    await page.getByLabel('Жиры, г').fill('5');
    await page.getByLabel('Углеводы, г').fill('3');
    await page.getByRole('button', { name: 'Сохранить' }).click();

    // Opens confirmation with "Локальный продукт" and scaled macros for 200g (240 kcal)
    await expect(
      page.getByText(/\/ 100 г · Локальный продукт/),
    ).toBeVisible();
    await expect(page.getByText('240 ккал')).toBeVisible();

    await page.getByRole('button', { name: 'Добавить' }).click();
    await expect(page).toHaveURL('/', { timeout: 15_000 });
    await expect(page.getByText('Творог фермерский').first()).toBeVisible();

    // Reload and look up the same barcode again — must hit local store without calling OFF
    await page.reload();
    await waitForHome(page);

    await page.goto('/scan?mode=barcode&barcodeOnly=1');
    await page.getByRole('button', { name: 'Ввести код' }).click();
    await page.getByRole('textbox', { name: 'Штрихкод' }).fill('4601234567890');
    await page.getByRole('button', { name: 'Найти' }).click();

    await expect(
      page.getByText(/\/ 100 г · Локальный продукт/),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Творог фермерский' }),
    ).toBeVisible();
    expect(offRequests).toBe(1);

    // Edit the local product
    await page.getByRole('button', { name: 'Редактировать' }).click();
    await page.getByLabel('Название').fill('Творог фермерский 5%');
    await page.getByRole('button', { name: 'Сохранить' }).click();
    await expect(
      page.getByRole('heading', { name: 'Творог фермерский 5%' }),
    ).toBeVisible();
  });
});
