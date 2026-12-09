import { expect, test } from '@playwright/test';

for (const width of [320, 390, 768, 1024, 1280, 1440]) test(`simple subscription radius map at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 850 });
  await page.addInitScript(() => localStorage.setItem('deshchotreba-onboarding-v1', 'done'));
  let saved: Record<string, unknown> | null = null;
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/me') return route.fulfill({ json: { user: { id: 'viewer', username: 'QA' }, sessionId: 'test-session' } });
    if (path === '/api/categories') return route.fulfill({ json: { categories: [{ id: 'cat', name: 'Мед', code: 'honey', parentId: null }] } });
    if (path === '/api/profile/me') return route.fulfill({ json: { profile: { avatarUrl: null } } });
    if (path === '/api/demand-subscriptions' && route.request().method() === 'POST') { const payload = route.request().postDataJSON(); saved = { ...payload, id: 'test-subscription', category: { id: 'cat', name: 'Мед' }, region: null }; return route.fulfill({ json: { subscription: saved } }); }
    if (path === '/api/demand-subscriptions') return route.fulfill({ json: { subscriptions: saved ? [saved] : [] } });
    if (path === '/api/conversations') return route.fulfill({ json: { conversations: [] } });
    if (path === '/api/notifications') return route.fulfill({ json: { notifications: [], unreadCounts: { total: 0, buying: 0, selling: 0, legacy: 0 }, nextCursor: null } });
    if (path.startsWith('/api/products')) return route.fulfill({ json: { products: [], pagination: { page: 1, pages: 1 } } });
    return route.fulfill({ json: {} });
  });
  await page.goto('/settings/demand-subscriptions');
  await expect(page.getByRole('heading', { name: 'Підписки на запити' })).toBeVisible({ timeout: 90000 });
  await page.getByRole('button', { name: 'Додати підписку' }).click();
  await page.getByRole('combobox', { name: 'Пошук або вибір категорії' }).click();
  await page.getByRole('option', { name: 'Мед', exact: true }).first().click();
  await page.getByRole('button', { name: 'Поруч із точкою' }).click();
  await expect(page.locator('.profile-point-picker')).toBeVisible();
  await expect(page.getByText('Доступні способи передачі')).toHaveCount(0);
  await page.locator('.profile-point-picker').click({ position: { x: 100, y: 100 } });
  await expect(page.locator('.leaflet-interactive[stroke="#087f3e"]')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Точка на мапі', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Ввести адресу' }).click();
  await expect(page.getByRole('button', { name: 'Ввести адресу' })).toHaveAttribute('aria-pressed', 'true');
  const markerPosition = await page.locator('.profile-point-picker .profile-public-pin').evaluate(element => (element as HTMLElement).style.transform);
  await page.locator('.profile-point-picker').click({ position: { x: 140, y: 140 } });
  expect(await page.locator('.profile-point-picker .profile-public-pin').evaluate(element => (element as HTMLElement).style.transform)).toBe(markerPosition);
  await page.getByRole('button', { name: 'Точка на мапі', exact: true }).click();
  await expect(page.getByLabel('Радіус, км')).toHaveAttribute('type', 'range');
  await page.getByLabel('Радіус, км').fill('5');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Зберегти підписку' }).click();
  await expect(page.getByText('Радіус: 5 км від вибраної точки')).toBeVisible({ timeout: 60000 });
  expect(saved).toMatchObject({ criteriaMode: 'simple', countryCodes: [], regions: [], settlementCodes: [], radiusKm: 5, deliveryOptions: null });
  await page.reload();
  await expect(page.getByText('Радіус: 5 км від вибраної точки')).toBeVisible({ timeout: 60000 });
  await page.getByRole('button', { name: 'Редагувати' }).click();
  await expect(page.getByLabel('Радіус, км')).toHaveValue('5');
  await expect(page.locator('.leaflet-interactive[stroke="#087f3e"]')).toHaveCount(1);
});
