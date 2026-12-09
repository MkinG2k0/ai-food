import { test, expect, dismissBlockingSheets } from './fixtures/test';
import { TEST_IMAGE_PATH } from './fixtures/photo';



test.describe('meal edit', () => {

  test.beforeEach(async ({ editableMealPage: page }) => {
    await dismissBlockingSheets(page);
    await page.getByRole('button', { name: /Бургер с салатом/ }).click();

    await expect(page).toHaveURL(/\/meal\/e2e-edit-meal/);

  });



  test('изменение калорий обновляет totals', async ({ editableMealPage: page }) => {

    const kcalInput = page.getByLabel('Калории блюда');

    await kcalInput.fill('600');

    await kcalInput.blur();

    await expect(kcalInput).toHaveValue('600');

  });



  test('изменение граммовки масштабирует состав', async ({

    editableMealPage: page,

  }) => {

    const gramsInput = page.getByLabel(

      'Граммовка всего блюда (масштабирует граммы и КБЖУ состава)',

    );
    const kcalInput = page.getByLabel('Калории блюда');
    const portionsInput = page.getByRole('textbox', {
      name: 'Съеденные порции (меняет КБЖУ)',
    });

    // Seed: items 200+100g / 420 kcal; stored totalGrams 350. Scale from composition.
    await expect(kcalInput).toHaveValue('420');
    await expect(portionsInput).toHaveValue('2');

    await gramsInput.click();
    await gramsInput.fill('600');
    await gramsInput.blur();

    await expect(gramsInput).toHaveValue('600');
    // Composition sum is 300g → scale 600/300; meal kcal 420→840; portions stay 2
    await expect(kcalInput).toHaveValue('840');
    await expect(page.getByLabel('Белки блюда')).toHaveValue('28');
    await expect(page.getByLabel('Углеводы блюда')).toHaveValue('156');
    await expect(page.getByLabel('Жиры блюда')).toHaveValue('14');
    await expect(page.getByLabel('Клетчатка блюда')).toHaveValue('28');
    await expect(portionsInput).toHaveValue('2');
    await expect(page.getByText('400 г').first()).toBeVisible();
    await expect(page.getByText('200 г').first()).toBeVisible();

  });



  test('порции увеличивают КБЖУ', async ({ editableMealPage: page }) => {

    const kcalBefore = await page.getByLabel('Калории блюда').inputValue();

    await page.getByLabel('Увеличить съеденные порции (меняет КБЖУ)').click();

    const kcalAfter = await page.getByLabel('Калории блюда').inputValue();

    expect(Number(kcalAfter)).toBeGreaterThan(Number(kcalBefore));

  });



  test('ввод числа порций пересчитывает КБЖУ', async ({

    editableMealPage: page,

  }) => {

    const kcalBefore = Number(
      await page.getByLabel('Калории блюда').inputValue(),
    );

    // exact: +/- buttons also include this phrase in their aria-labels
    const portionsInput = page.getByRole('textbox', {
      name: 'Съеденные порции (меняет КБЖУ)',
    });

    await portionsInput.click();

    await portionsInput.fill('3');

    await portionsInput.blur();

    const kcalAfter = Number(
      await page.getByLabel('Калории блюда').inputValue(),
    );

    expect(kcalAfter).toBeGreaterThan(kcalBefore);

  });



  test('редактирование макросов', async ({ editableMealPage: page }) => {

    await page.getByLabel('Белки блюда').fill('50');

    await page.getByLabel('Углеводы блюда').fill('60');

    await page.getByLabel('Жиры блюда').fill('25');

    await page.getByLabel('Клетчатка блюда').fill('12');

    await expect(page.getByLabel('Белки блюда')).toHaveValue('50');

  });



  test('удаление приёма возвращает на главную', async ({

    editableMealPage: page,

  }) => {

    await page.getByLabel('Удалить приём пищи').click();

    await expect(

      page.getByRole('heading', { name: 'Удалить приём пищи?' }),

    ).toBeVisible();

    await page
      .getByRole('heading', { name: 'Удалить приём пищи?' })
      .locator('..')
      .getByRole('button', { name: 'Удалить', exact: true })
      .click();

    await expect(page).toHaveURL('/');

    await expect(page.getByText('Бургер с салатом')).toHaveCount(0);

  });



  test('редактирование ингредиента: граммы и режим на 100 г', async ({

    editableMealPage: page,

  }) => {

    await page.getByLabel('Редактировать Овсянка').click();

    await expect(page).toHaveURL(/\/item\//);



    const gramsInput = page.getByLabel('Граммы');

    await gramsInput.fill('250');

    await gramsInput.blur();



    await page.getByRole('tab', { name: 'На 100 г' }).click();

    const kcalPer100 = page.getByLabel('Калории на 100 г');

    await expect(kcalPer100).toBeVisible();

    await kcalPer100.fill('150');

    await kcalPer100.blur();



    await page.getByLabel('Назад').click();

    await expect(page).toHaveURL(/\/meal\/e2e-edit-meal/);

  });



  test('удаление ингредиента', async ({ editableMealPage: page }) => {

    await page.getByLabel('Редактировать Овсянка').click();

    await page.getByRole('button', { name: 'Удалить ингредиент' }).click();

    await page
      .getByRole('heading', { name: 'Удалить ингредиент?' })
      .locator('..')
      .getByRole('button', { name: 'Удалить', exact: true })
      .click();

    await expect(page.getByText('Ингредиент удалён')).toBeVisible();
    await expect(page).toHaveURL(/\/meal\/e2e-edit-meal/);

    await expect(page.getByText('Овсянка', { exact: true })).toHaveCount(0);

  });



  test('refine через AI показывает toast обновления', async ({

    editableMealPage: page,

  }) => {

    await page.getByRole('button', { name: 'Изменить', exact: true }).click();

    await expect(

      page.getByRole('heading', { name: 'Уточнить блюдо' }),

    ).toBeVisible();

    await page

      .getByPlaceholder(/съел половину/)

      .fill('съел половину порции');

    await page.getByRole('button', { name: 'Пересчитать' }).click();

    await expect(page.getByText('Приём обновлён')).toBeVisible({
      timeout: 15_000,
    });
  });

  test('редактирование названия блюда сохраняется после перезагрузки', async ({
    editableMealPage: page,
  }) => {
    await page.getByRole('button', { name: 'Редактировать название' }).click();
    const input = page.getByLabel('Название блюда');
    await input.fill('Домашний боул с рыбой');
    await page.getByRole('button', { name: 'Сохранить название' }).click();

    await expect(
      page.getByRole('heading', { name: 'Домашний боул с рыбой' }),
    ).toBeVisible();

    await page.getByLabel('Назад').click();
    await expect(page).toHaveURL('/');
    await expect(page.getByText('Домашний боул с рыбой')).toBeVisible();

    await page.reload();
    await dismissBlockingSheets(page);
    await expect(page.getByText('Домашний боул с рыбой')).toBeVisible();
  });

  test('добавление, замена и удаление фото блюда', async ({
    editableMealPage: page,
  }) => {
    await page.getByRole('button', { name: 'Добавить фото' }).click();
    await expect(
      page.getByRole('heading', { name: 'Фото блюда' }),
    ).toBeVisible();

    await page
      .getByLabel('Выбрать фото для добавления')
      .setInputFiles(TEST_IMAGE_PATH);

    await expect(page.getByText('Фото 1')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Закрыть' }).click();
    await expect(
      page.getByRole('heading', { name: 'Фото блюда' }),
    ).toBeHidden();

    await expect(
      page.getByRole('button', { name: 'Изменить фото' }),
    ).toBeVisible();

    // Replace photo
    await page.getByRole('button', { name: 'Изменить фото' }).click();
    await page.getByRole('button', { name: 'Заменить фото 1' }).click();
    await page
      .getByLabel('Выбрать фото для замены')
      .setInputFiles(TEST_IMAGE_PATH);
    await expect(page.getByText('Фото обновлено')).toBeVisible({
      timeout: 15_000,
    });

    // Delete photo
    await page.getByRole('button', { name: 'Удалить фото 1' }).click();
    await expect(
      page.getByText('У этого блюда пока нет фото'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Закрыть' }).click();
    await expect(
      page.getByRole('heading', { name: 'Фото блюда' }),
    ).toBeHidden();
    await expect(
      page.locator('#root').getByRole('button', { name: 'Добавить фото' }),
    ).toBeVisible();
  });
});


