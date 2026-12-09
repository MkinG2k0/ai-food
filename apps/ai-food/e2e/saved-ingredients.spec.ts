import { test, expect, dismissBlockingSheets } from './fixtures/test';

test.describe('saved ingredients', () => {
  test('save ingredient, replace another item in meal, add saved item, and persist across reload', async ({
    editableMealPage: page,
  }) => {
    await dismissBlockingSheets(page);
    await page.getByRole('button', { name: /Бургер с салатом/ }).click();
    await expect(page).toHaveURL(/\/meal\/e2e-edit-meal/);

    // 1. Open "Овсянка" and save it to saved ingredients
    await page.getByLabel('Редактировать Овсянка').click();
    await expect(page).toHaveURL(/\/item\//);
    await page.getByRole('button', { name: 'Сохранить ингредиент' }).click();
    await expect(page.getByText('Ингредиент сохранён')).toBeVisible();

    await page.getByLabel('Назад').click();
    await expect(page).toHaveURL(/\/meal\/e2e-edit-meal/);

    // 2. Replace "Ягоды" with saved "Овсянка"
    await page.getByRole('button', { name: 'Заменить Ягоды' }).click();
    await expect(
      page.getByRole('heading', { name: 'Заменить на сохранённый' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Выбрать Овсянка' }).click();

    await expect(page.getByText('Ингредиент заменён')).toBeVisible();
    // Both items are now 280 kcal -> meal total 560 kcal, 400 g
    await expect(page.getByLabel('Калории блюда')).toHaveValue('560');
    await expect(
      page.getByLabel('Граммовка всего блюда (масштабирует граммы и КБЖУ состава)'),
    ).toHaveValue('400');

    // 3. Add saved ingredient again via saved ingredients star button
    await page
      .getByRole('button', { name: 'Добавить сохранённый ингредиент' })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Добавить сохранённый' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Выбрать Овсянка' }).click();
    await expect(page.getByText('Ингредиент добавлен')).toBeVisible();
    await expect(page.getByLabel('Калории блюда')).toHaveValue('840');

    // 4. Reload and verify persistence
    await page.reload();
    await dismissBlockingSheets(page);
    await expect(page.getByLabel('Калории блюда')).toHaveValue('840');
    await expect(page.getByText('Овсянка')).toHaveCount(3);
  });
});
