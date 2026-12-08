import { expect, test } from '@playwright/test';
for (const width of [390, 1280]) test(`notification settings at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 850 });
  await page.addInitScript(() => localStorage.setItem('deshchotreba-onboarding-v1', 'done'));
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/me') return route.fulfill({ json: { user: { id: 'viewer', username: 'QA' }, sessionId: 'test-session' } });
    if (path === '/api/categories') return route.fulfill({ json: { categories: [] } });
    if (path === '/api/profile/me') return route.fulfill({ json: { profile: { id: 'viewer', username: 'QA', avatarUrl: null, privacy: { phoneVisibility: 'private', phoneDisclosureConsent: false }, sellerRating: { average: null, count: 0 }, buyerRating: { average: null, count: 0 }, statistics: { listingsCount: 0, completedDealsCount: 0, responseRate: null } } } });
    if (path === '/api/conversations') return route.fulfill({ json: { conversations: [] } });
    if (path === '/api/notifications') return route.fulfill({ json: { notifications: [], unreadCounts: { total: 0, buying: 0, selling: 0, legacy: 0 }, nextCursor: null } });
    if (path.startsWith('/api/products')) return route.fulfill({ json: { products: [], pagination: { page: 1, pages: 1 } } });
    return route.fulfill({ json: {} });
  });
  await page.goto('/notifications');
  const toggle = page.getByRole('button', { name: 'Сповіщення на пристрої', exact: true });
  await expect(toggle).toBeVisible({ timeout: 90000 });
  await toggle.click();
  await expect(page.locator('#device-notification-settings .push-settings')).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(page.locator('#device-notification-settings')).toBeHidden();
  await page.getByRole('button', { name: 'Підписки на запити', exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/demand-subscriptions/);
  await page.goto('/settings/profile');
  await expect(page.locator('.profile-view')).toBeVisible();
  await expect(page.locator('.profile-view').getByText('Підписки на запити')).toHaveCount(0);
  await expect(page.locator('.push-settings')).toHaveCount(0);
});
