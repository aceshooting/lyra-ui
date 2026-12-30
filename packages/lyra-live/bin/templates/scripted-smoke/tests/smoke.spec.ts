import { expect, test, type ConsoleMessage, type Request } from '@playwright/test';

// Serve the built page with `vite preview --host 127.0.0.1 --strictPort` (playwright.config.ts does) and keep
// the installed @playwright/test and its browser download on the same version (`npx playwright install chromium`).

const APP_ORIGIN = 'http://127.0.0.1:4173';
const isOffOrigin = (url: URL): boolean => (url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== APP_ORIGIN;

test('scripted mode renders the sales and costs dashboards offline with no off-origin requests or CSP violations', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (message: ConsoleMessage) => {
    if (/content security policy|refused to (?:load|connect|apply|execute)/iu.test(message.text())) violations.push(message.text());
  });
  page.on('pageerror', error => violations.push(error.message));

  const offOrigin: string[] = [];
  await page.route(url => isOffOrigin(url), route => {
    offOrigin.push(route.request().url());
    return route.abort();
  });
  page.on('request', (request: Request) => {
    if (isOffOrigin(new URL(request.url()))) offOrigin.push(request.url());
  });

  await page.goto('/');
  const chat = page.locator('lr-live-chat');
  await expect(chat).toBeVisible();

  const salesChip = page.locator('[part~="chip"]', { hasText: 'Show sales' });
  const costsChip = page.locator('[part~="chip"]', { hasText: 'Show costs' });
  await expect(salesChip).toBeVisible({ timeout: 30_000 });
  await expect(costsChip).toBeVisible();

  // Walk to the sales dashboard.
  await salesChip.click();
  const conversation = page.getByRole('region', { name: 'Conversation' });
  const dashboard = page.locator('lr-gen-view');
  await expect(dashboard).toBeVisible({ timeout: 30_000 });
  await expect(conversation.getByText('Sales reached €420,000 in Q4, up 12% from Q3.')).toBeVisible();
  await expect(dashboard.getByText('Monthly revenue').first()).toBeVisible();
  await expect(dashboard.getByText('North').first()).toBeVisible();

  // Go back and walk to the costs dashboard.
  await page.locator('[data-action="back"]').click();
  await expect(costsChip).toBeVisible();
  await costsChip.click();
  await expect(dashboard).toBeVisible({ timeout: 30_000 });
  await expect(conversation.getByText('Operating costs totaled €295,000 in Q4, down 4% from Q3.')).toBeVisible();
  await expect(dashboard.getByText('Monthly spend').first()).toBeVisible();
  await expect(dashboard.getByText('Engineering').first()).toBeVisible();

  // Start over returns to the initial choices.
  await page.locator('[data-action="restart"]').click();
  await expect(salesChip).toBeVisible();
  await expect(costsChip).toBeVisible();

  expect(offOrigin).toEqual([]);
  expect(violations).toEqual([]);
});
