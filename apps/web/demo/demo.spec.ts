/// <reference lib="dom" />
/**
 * Сценарий демо-ролика: четыре функции задания и роли глазами пользователя.
 * Это не тест (проверки — в e2e/), а запись: курсор и подписи рисуются поверх страницы,
 * паузы — чтобы зритель успевал прочитать.
 */
import { test, type Locator, type Page } from '@playwright/test';
import { buildPinfl } from '@employee-registry/shared';

const PASSWORDS = {
  kadrovik: process.env['E2E_HR_PASSWORD'] ?? 'Otdel-Kadrov-2026',
  viewer: process.env['E2E_VIEWER_PASSWORD'] ?? 'Prosmotr-Demo-2026',
};

/** Курсор и подпись: в записи Playwright настоящего курсора не видно. */
const OVERLAY = `
(() => {
  const install = () => {
    if (document.getElementById('demo-cursor')) return;
    const cursor = document.createElement('div');
    cursor.id = 'demo-cursor';
    cursor.style.cssText = 'position:fixed;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(22,119,255,.35);border:2px solid #1677ff;z-index:2147483647;pointer-events:none;transition:transform .12s';
    document.body.appendChild(cursor);
    document.addEventListener('mousemove', (e) => { cursor.style.left = e.clientX + 'px'; cursor.style.top = e.clientY + 'px'; }, true);
    document.addEventListener('mousedown', () => { cursor.style.transform = 'scale(.6)'; }, true);
    document.addEventListener('mouseup', () => { cursor.style.transform = 'scale(1)'; }, true);
    const caption = document.createElement('div');
    caption.id = 'demo-caption';
    caption.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);max-width:80%;padding:10px 18px;border-radius:10px;background:rgba(15,23,42,.88);color:#fff;font:600 17px/1.35 system-ui,-apple-system,sans-serif;z-index:2147483646;pointer-events:none;opacity:0;transition:opacity .25s';
    document.body.appendChild(caption);
  };
  if (document.body) install(); else document.addEventListener('DOMContentLoaded', install);
})();`;

async function caption(page: Page, text: string): Promise<void> {
  await page.evaluate((t) => {
    const el = document.getElementById('demo-caption');
    if (!el) return;
    el.textContent = t;
    el.style.opacity = t ? '1' : '0';
  }, text);
}

/** Плавно подвести курсор к элементу и щёлкнуть. */
async function click(page: Page, target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error('Элемент не виден');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 18 });
  await page.waitForTimeout(150);
  await target.click();
}

async function type(page: Page, target: Locator, text: string): Promise<void> {
  await click(page, target);
  await target.fill('');
  await target.pressSequentially(text, { delay: 70 });
}

async function login(page: Page, username: keyof typeof PASSWORDS): Promise<void> {
  await page.goto('/login');
  await type(page, page.getByLabel('Логин'), username);
  await type(page, page.getByLabel('Пароль'), PASSWORDS[username]);
  await click(page, page.getByRole('button', { name: 'Войти' }));
  await page.getByText('Найдено').first().waitFor();
}

const header = (page: Page, name: RegExp) =>
  page.getByRole('columnheader', { name }).getByTestId('col-filter');

test('демо', async ({ page }) => {
  await page.addInitScript(OVERLAY);
  const pause = (ms: number) => page.waitForTimeout(ms);

  // ---------- Вход ----------
  await page.goto('/login');
  await caption(page, 'Кадровая программа · вход кадровика');
  await pause(900);
  await login(page, 'kadrovik');
  await caption(page, 'Список анкет: поиск по любому реквизиту, страницы по курсору');
  await pause(1800);

  // ---------- Поиск: воронки ----------
  await caption(page, 'Воронка колонки «Статус»: список значений, как в Excel');
  await click(page, header(page, /Статус/));
  await pause(900);
  await click(page, page.getByTestId('funnel-values').getByText('Уволен', { exact: true }));
  await pause(600);
  await click(page, page.getByTestId('funnel-ok'));
  await page.getByTestId('column-funnel').waitFor({ state: 'detached' });
  await pause(900);

  await caption(page, 'Воронка «ФИО»: Текстовые фильтры › Начинается с…');
  await click(page, header(page, /ФИО/));
  await pause(600);
  await click(page, page.getByTestId('funnel-cond-menu'));
  await pause(700);
  await click(page, page.getByTestId('funnel-cond-begins'));
  await type(page, page.getByLabel('Значение условия 1'), 'абд');
  await pause(400);
  await click(page, page.getByTestId('funnel-custom').getByRole('button', { name: 'OK' }));
  await page.getByTestId('column-funnel').waitFor({ state: 'detached' });
  await caption(page, 'Фильтры — в адресе страницы: поиском можно поделиться ссылкой');
  await pause(2000);

  // ---------- Просмотр и изменение ----------
  await caption(page, 'Карточка анкеты по разделам');
  await click(page, page.locator('tbody a').first());
  await page.getByRole('tablist', { name: 'Разделы карточки' }).waitFor();
  await pause(1500);
  await page.mouse.wheel(0, 500);
  await pause(1200);
  await page.mouse.wheel(0, -500);
  await pause(500);

  await caption(page, 'Изменение анкеты: проверка версии, полный контроль данных');
  await click(page, page.getByRole('link', { name: 'Изменить' }));
  const note = page.locator('#field-note');
  await note.waitFor();
  await pause(700);
  await type(page, note, `Переведён в новый офис ${new Date().toLocaleDateString('ru-RU')}`);
  await pause(500);
  await click(page, page.getByRole('button', { name: 'Сохранить изменения' }));
  await page.getByRole('tablist', { name: 'Разделы карточки' }).waitFor();
  await pause(900);
  await caption(page, 'История изменений: кто, когда, было → стало');
  await click(page, page.getByRole('tab', { name: 'История изменений' }));
  await pause(2200);

  // ---------- Сохранение: новая анкета ----------
  await caption(page, 'Новая анкета: 68 реквизитов, ошибки видны сразу');
  await click(page, page.getByRole('link', { name: 'Новая анкета' }));
  await page.getByRole('button', { name: 'Сохранить анкету' }).waitFor();
  await pause(700);
  await click(page, page.getByRole('button', { name: 'Сохранить анкету' }));
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await pause(2200);
  await caption(page, 'ПИНФЛ проверяется по контрольной цифре и подставляет дату рождения и пол');
  // Вымышленный ПИНФЛ с верной контрольной цифрой; сначала — тот же с ошибкой в последней цифре.
  const valid = buildPinfl('1991-03-14', 'F', '777', String(Date.now() % 1000).padStart(3, '0'));
  const wrong = valid.slice(0, -1) + String((Number(valid.at(-1)) + 1) % 10);
  const pinfl = page.locator('#field-pinfl');
  await pinfl.scrollIntoViewIfNeeded();
  await type(page, pinfl, wrong);
  await pinfl.blur();
  await pause(1600);
  await type(page, pinfl, valid);
  await pinfl.blur();
  await page.locator('#field-birthDate').scrollIntoViewIfNeeded();
  await pause(2200);

  // ---------- Роли ----------
  await caption(page, 'Наблюдатель: только просмотр, персональные данные скрыты');
  // Уход с заполненной формы — приложение спрашивает подтверждение.
  await click(
    page,
    page
      .getByRole('navigation', { name: 'Разделы' })
      .getByRole('link', { name: 'Анкеты сотрудников' }),
  );
  const leave = page.getByRole('dialog', { name: 'Уйти без сохранения?' });
  await leave.waitFor();
  await pause(1200);
  await click(page, leave.getByRole('button', { name: 'Уйти' }));
  await page.getByText('Найдено').first().waitFor();
  await click(page, page.getByRole('button', { name: /Специалист отдела кадров/ }));
  await pause(400);
  await click(page, page.getByRole('menuitem', { name: 'Выйти' }));
  await page.waitForURL(/login/);
  await login(page, 'viewer');
  await click(page, page.locator('tbody a').first());
  await page.getByRole('tablist', { name: 'Разделы карточки' }).waitFor();
  await page.getByText('ПИНФЛ').first().scrollIntoViewIfNeeded();
  await pause(2600);
  await caption(page, '');
  await pause(400);
});
