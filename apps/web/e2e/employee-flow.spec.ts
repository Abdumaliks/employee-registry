/**
 * Сквозные сценарии в настоящем браузере: четыре функции задания глазами
 * пользователя и проверка, что интерфейс не обращается к внешним адресам.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { buildPinfl } from '@employee-registry/shared';

const USERS = {
  kadrovik: process.env['E2E_HR_PASSWORD'] ?? 'Otdel-Kadrov-2026',
  viewer: process.env['E2E_VIEWER_PASSWORD'] ?? 'Prosmotr-Demo-2026',
} as const;

async function login(page: Page, username: keyof typeof USERS): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Логин').fill(username);
  await page.getByLabel('Пароль').fill(USERS[username]);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/employees/);
}

/** Выбор значения в списке Ant Design: открыть, ввести текст, Enter. */
async function choose(page: Page, field: string, text: string): Promise<void> {
  const input = page.locator(`#field-${field}`);
  await input.click();
  await input.fill(text);
  // Точное совпадение названия: «Разработчик» не должен выбрать «Ведущего разработчика».
  await page
    .locator(`.ant-select-dropdown:visible .ant-select-item-option[title="${text}"]`)
    .click();
}

/**
 * Дата вводится посимвольно, как это делает человек. Вставка всего значения сразу (fill)
 * с последующим Enter роняет процесс WebKit в сборке Playwright; при вводе с клавиатуры
 * и выборе в календаре этого нет.
 */
async function date(page: Page, field: string, value: string): Promise<void> {
  const input = page.locator(`#field-${field}`);
  await input.click();
  await input.fill('');
  await input.pressSequentially(value);
  await input.press('Enter');
}

/** Уникальные значения для каждого запуска: тесты можно гонять повторно на той же БД. */
function uniqueRun() {
  const n = Date.now() % 1_000_000;
  const letters = 'бвгдклмнпрст';
  const suffix = [...String(n).padStart(6, '0')].map((d) => letters[Number(d)]).join('');
  return {
    lastName: `Проверкин${suffix}`,
    // Код региона и порядковый номер — 10⁶ вариантов: прогоны на одной базе не совпадают.
    pinfl: buildPinfl(
      '1994-05-20',
      'M',
      String(Math.floor(n / 1000) % 1000).padStart(3, '0'),
      String(n % 1000).padStart(3, '0'),
    ),
    docNumber: String(1_000_000 + (n % 9_000_000)).slice(0, 7),
    phone: `99${String(n).padStart(7, '0').slice(-7)}`,
    contract: `ТД-E2E/${n}`,
  };
}

/**
 * Один вход на набор тестов: лимит попыток входа (5 в минуту на логин) — часть
 * защиты, и тесты его не обходят. Тесты роли идут последовательно в одной вкладке.
 */
async function signedIn(browser: Browser, username: keyof typeof USERS): Promise<Page> {
  const page = await browser.newPage();
  await login(page, username);
  return page;
}

test.describe('Кадровик', () => {
  test.describe.configure({ mode: 'serial' });
  let page: Page;
  test.beforeAll(async ({ browser }) => {
    page = await signedIn(browser, 'kadrovik');
  });
  test.afterAll(async () => {
    await page?.close();
  });

  test('создаёт анкету, находит её, просматривает и изменяет', async ({ baseURL }) => {
    const external: string[] = [];
    const origin = new URL(baseURL ?? 'http://localhost:8080').origin;
    page.on('request', (req) => {
      const url = new URL(req.url());
      if (url.protocol.startsWith('http') && url.origin !== origin) external.push(req.url());
    });

    const run = uniqueRun();
    await page.goto('/employees');

    // ---------- Сохранение ----------
    // Главная кнопка списка (в боковом меню есть одноимённый пункт — ищем в области страницы).
    await page.getByRole('main').getByRole('link', { name: 'Новая анкета' }).click();
    await expect(page.getByRole('heading', { name: 'Новая анкета' })).toBeVisible();

    // ПИНФЛ подставляет дату рождения и пол.
    await page.locator('#field-pinfl').fill(run.pinfl);
    await page.locator('#field-pinfl').blur();
    await expect(page.locator('#field-birthDate')).toHaveValue('20.05.1994');

    await page.locator('#field-lastName').fill(run.lastName);
    await page.locator('#field-firstName').fill('Тимур');
    await page.locator('#field-middleName').fill('Рустамович');
    await page.locator('#field-birthPlace').fill('город Ташкент');
    await choose(page, 'maritalStatusId', 'Состоит в браке');

    await page.locator('#field-document-series').fill('AB');
    await page.locator('#field-document-number').fill(run.docNumber);
    await date(page, 'document-issueDate', '01.06.2022');
    await date(page, 'document-expiryDate', '31.05.2032');
    await page.locator('#field-document-issuedBy').fill('Юнусабадский РОВД');

    await page.locator('#field-mobilePhone').fill(run.phone);
    await choose(page, 'registrationAddress-regionId', 'город Ташкент');
    await choose(page, 'registrationAddress-districtId', 'Юнусабадский район');
    await page.locator('#field-registrationAddress-street').fill('улица Амира Темура');
    await page.locator('#field-registrationAddress-house').fill('5');

    await choose(page, 'departmentId', 'Отдел баз данных');
    await choose(page, 'positionId', 'Разработчик');
    await page.locator('#field-contractNumber').fill(run.contract);
    await date(page, 'contractDate', '01.12.2026');
    await date(page, 'hireDate', '01.12.2026');
    await page.locator('#field-salary').fill('12000000');

    await choose(page, 'education-0-levelId', 'Высшее (бакалавриат)');
    await page
      .locator('#field-education-0-institution')
      .fill('Национальный университет Узбекистана');
    await page.locator('#field-education-0-graduationYear').fill('2016');

    // Мужчина — гражданин РУз: воинский учёт обязателен (L24).
    await choose(page, 'military-statusId', 'Невоеннообязанный');

    await page.locator('#field-emergencyContacts-0-fullName').fill('Проверкина Нигора');
    await choose(page, 'emergencyContacts-0-relationTypeId', 'Супруг (супруга)');
    await page.locator('#field-emergencyContacts-0-phone').fill('935557788');

    await page.getByRole('button', { name: 'Сохранить анкету' }).click();

    // ---------- Просмотр ----------
    await expect(page).toHaveURL(/\/employees\/[0-9a-f-]{36}$/);
    await expect(
      page.getByRole('heading', { name: `${run.lastName} Тимур Рустамович` }),
    ).toBeVisible();
    // Оклад назван дважды — в шапке и в разделе «Работа»; сверяем по анкете.
    const card = page.getByRole('tabpanel');
    await expect(card.getByText('12 000 000,00 сум')).toBeVisible();
    const viewUrl = page.url();

    // ---------- Поиск ----------
    await page.getByRole('link', { name: 'Анкеты сотрудников' }).first().click();
    await page.getByLabel('Быстрый поиск').fill(run.lastName);
    await expect(page.getByRole('link', { name: new RegExp(run.lastName) })).toBeVisible();
    await expect(page.getByText('Показано 1–1 из 1')).toBeVisible();

    // ---------- Изменение ----------
    await page.getByRole('link', { name: new RegExp(run.lastName) }).click();
    await expect(page).toHaveURL(viewUrl);
    await page.getByRole('link', { name: 'Изменить' }).click();
    await page.locator('#field-salary').fill('13500000');
    await page.getByRole('button', { name: 'Сохранить изменения' }).click();
    await expect(page).toHaveURL(viewUrl);
    await expect(card.getByText('13 500 000,00 сум')).toBeVisible();

    // История изменений: было -> стало.
    await page.getByRole('tab', { name: 'История изменений' }).click();
    // Суммы форматируются с неразрывными пробелами: в выражении — \s.
    await expect(
      page.getByText(/Оклад:\s*12\s000\s000,00\sсум\s*→\s*13\s500\s000,00\sсум/),
    ).toBeVisible();

    // Закрытый контур: ни одного запроса за пределы своего сайта.
    expect(external).toEqual([]);
  });

  test('ошибки формы видны сразу: сводка, счётчики разделов, текст под полем', async () => {
    await page.goto('/employees/new');
    // Enter в поле не отправляет анкету — только кнопка.
    await page.locator('#field-lastName').fill('Иванов');
    await page.locator('#field-lastName').press('Enter');
    await expect(page.getByRole('alert').filter({ hasText: 'Исправьте ошибки' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Сохранить анкету' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Исправьте ошибки' })).toBeVisible();
    await expect(page.getByText('Заполните поле «Имя»').first()).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Разделы анкеты' }).getByText('А. Личные данные'),
    ).toBeVisible();
  });

  test('воронки колонок: статус — список значений, ФИО — условие «начинается с» и поиск, дата — период', async () => {
    await page.goto('/employees');
    const header = (name: RegExp) => page.getByRole('columnheader', { name });
    // Окно воронки закрывается с анимацией: следующее открываем, когда прежнее исчезло.
    const closed = () => expect(page.getByTestId('column-funnel')).toHaveCount(0);

    // Статус: снять «Уволен» → в адресе остальные статусы, на воронке — их число.
    await header(/Статус/)
      .getByTestId('col-filter')
      .click();
    await page.getByTestId('funnel-values').getByText('Уволен', { exact: true }).click();
    await page.getByTestId('funnel-ok').click();
    await expect(page).toHaveURL(/statusId=/);
    await closed();
    await expect(header(/Статус/).getByTestId('col-filter')).toHaveText('3');

    // ФИО: Текстовые фильтры › Начинается с… — условие уходит на сервер.
    await header(/ФИО/).getByTestId('col-filter').click();
    await page.getByTestId('funnel-cond-menu').click();
    await page.getByTestId('funnel-cond-begins').click();
    await page.getByLabel('Значение условия 1').fill('абд');
    await page.getByTestId('funnel-custom').getByRole('button', { name: 'OK' }).click();
    await expect(page).toHaveURL(/fullNameOp=begins/);
    await closed();
    await expect(page.getByText('ФИО: начинается с «абд»')).toBeVisible();
    for (const name of await page.locator('tbody td:nth-child(2) a').allInnerTexts()) {
      expect(name.toLowerCase().startsWith('абд')).toBe(true);
    }

    // ФИО: поле «Поиск» в воронке — «содержит», заменяет прежнее условие.
    await header(/ФИО/).getByTestId('col-filter').click();
    await page.getByTestId('funnel-search').fill('абд');
    await page.getByTestId('funnel-search').press('Enter');
    await expect(page).toHaveURL(/fullName=/);
    await expect(page).not.toHaveURL(/fullNameOp=/);
    await closed();
    await expect(page.getByText('ФИО: абд', { exact: true })).toBeVisible();

    // Дата рождения: Фильтры по дате › Между… → диапазон в адресе.
    await header(/Дата рождения/)
      .getByTestId('col-filter')
      .click();
    await page.getByTestId('funnel-cond-menu').click();
    await page.getByTestId('funnel-sub').waitFor();
    await page.getByTestId('funnel-period-thisYear').click();
    await closed();
    await expect(page).toHaveURL(/birthDateFrom=\d{4}-01-01&birthDateTo=\d{4}-12-31/);

    // «Удалить фильтр из столбца» снимает только эту колонку.
    await header(/Статус/)
      .getByTestId('col-filter')
      .click();
    await page.getByTestId('funnel-clear').click();
    await expect(page).not.toHaveURL(/statusId=/);
    await expect(page).toHaveURL(/fullName=/);
  });

  test('уход с несохранённой анкеты требует подтверждения', async () => {
    await page.goto('/employees/new');
    await page.locator('#field-lastName').fill('Черновиков');
    await page
      .getByRole('navigation', { name: 'Разделы' })
      .getByRole('link', { name: 'Анкеты сотрудников' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Уйти без сохранения?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Остаться' }).click();
    await expect(page).toHaveURL(/\/employees\/new$/);
    await expect(page.locator('#field-lastName')).toHaveValue('Черновиков');
  });
});

test.describe('Наблюдатель', () => {
  test('видит анкеты с маскированием и не может их изменять', async ({ page }) => {
    await login(page, 'viewer');
    await expect(page.getByRole('main').getByRole('link', { name: 'Новая анкета' })).toHaveCount(0);
    await page.locator('.ant-table-tbody a').first().click();
    await expect(page.getByText('Часть персональных данных скрыта')).toBeVisible();
    await expect(page.getByText(/^\d{4}•{6}\d{4}$/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Изменить' })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'История изменений' })).toHaveCount(0);

    // Прямой переход к изменению — страница «Недостаточно прав».
    await page.goto(`${page.url()}/edit`);
    await expect(page.getByText('Недостаточно прав')).toBeVisible();
  });
});
