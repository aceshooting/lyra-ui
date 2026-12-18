import { expect, test, type ConsoleMessage, type Request } from '@playwright/test';

// Serve the built page with `vite preview --host 127.0.0.1 --strictPort` (playwright.config.ts does) and keep
// the installed @playwright/test and its browser download on the same version (`npx playwright install chromium`).

// A fake key: obviously not real. The test proves it only ever travels to the provider.
const FAKE_KEY = 'test-key-not-real';
const PROVIDER_ORIGIN = 'https://api.openai.com';
const APP_ORIGIN = 'http://127.0.0.1:4173';

const board = {
  id: 'board',
  type: 'board',
  children: [
    {
      id: 'kpis',
      type: 'metric-row',
      children: [
        { id: 's1', type: 'stat', props: { label: 'Paris', value: 8 } },
        { id: 's2', type: 'stat', props: { label: 'Lux', value: 4 } },
      ],
    },
    {
      id: 'p1',
      type: 'panel',
      props: { label: 'Highs', span: 'full' },
      children: [
        { id: 'c1', type: 'series-chart', props: { label: 'Daily high', type: 'line', labels: ['Mon', 'Tue'], datasets: [{ label: 'Paris', data: [9, 8] }] } },
      ],
    },
  ],
};

/** A recorded-shape OpenAI chat-completions SSE stream. */
const sse = (chunks: unknown[]): string => `${chunks.map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join('')}data: [DONE]\n\n`;
const toolTurn = sse([
  { id: 'c1', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { role: 'assistant', tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'render_dashboard', arguments: JSON.stringify({ title: 'Weather', board: JSON.stringify(board) }) } }] }, finish_reason: null }] },
  { id: 'c1', object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] },
]);
const textTurn = sse([
  { id: 'c2', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { role: 'assistant', content: 'Here is your dashboard.' }, finish_reason: null }] },
  { id: 'c2', object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
  { id: 'c2', object: 'chat.completion.chunk', choices: [], usage: { prompt_tokens: 5, completion_tokens: 7 } },
]);

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

test('a fake provider turn renders a dashboard, the key stays off other hosts and the policy is never violated', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (message: ConsoleMessage) => {
    if (/content security policy|refused to (?:load|connect|apply|execute)/iu.test(message.text())) violations.push(message.text());
  });
  page.on('pageerror', error => violations.push(error.message));
  const seen: { url: string; headers: Record<string, string>; body: string }[] = [];
  page.on('request', (request: Request) => {
    seen.push({ url: request.url(), headers: request.headers(), body: request.postData() ?? '' });
  });

  let chatCalls = 0;
  await page.route(`${PROVIDER_ORIGIN}/**`, async route => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (request.url().endsWith('/models')) return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ data: [{ id: 'model-a' }] }) });
    chatCalls += 1;
    return route.fulfill({ status: 200, headers: { ...cors, 'cache-control': 'no-store' }, contentType: 'text/event-stream', body: chatCalls === 1 ? toolTurn : textTurn });
  });
  // Anything else off-origin must not be reached.
  await page.route(url => url.origin !== APP_ORIGIN && url.origin !== PROVIDER_ORIGIN, route => route.abort());

  await page.goto('/');
  const chat = page.locator('lr-live-chat');
  await expect(chat).toBeVisible();

  // Select the provider through the real picker.
  const picker = page.locator('[data-control="provider"]');
  await picker.locator('[part="trigger"]').click();
  await picker.locator('[part="option"]', { hasText: 'OpenAI' }).first().click();
  await expect(page.locator('[data-notice="key"]')).toContainText('OpenAI');

  // Enter the key; the field empties and "forget key" replaces it.
  const keyField = page.locator('[data-control="key"] input');
  await keyField.fill(FAKE_KEY);
  await keyField.press('Enter');
  await expect(page.locator('[data-control="forget"]')).toBeVisible();
  await expect(page.locator('[data-control="model"]')).toBeVisible();

  // Ask for a dashboard.
  const composer = page.locator('lr-chat-composer textarea');
  await composer.fill('Show me the weather');
  await composer.press('Enter');
  await expect(page.locator('lr-gen-view')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Paris').first()).toBeVisible();
  await expect(page.getByText('Here is your dashboard.')).toBeVisible();

  // The key never appears in the rendered DOM (light and shadow trees).
  const markup = await page.evaluate(() => {
    let out = document.documentElement.outerHTML;
    const walk = (root: ParentNode): void => {
      for (const element of root.querySelectorAll('*')) {
        if (element.shadowRoot) {
          out += element.shadowRoot.innerHTML;
          walk(element.shadowRoot);
        }
      }
    };
    walk(document);
    return out;
  });
  expect(markup.includes(FAKE_KEY)).toBe(false);
  // Not remembered: nothing in localStorage.
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain(FAKE_KEY);

  // The key travelled to the provider (proving the interception ran) and nowhere else.
  const carrying = seen.filter(entry => JSON.stringify(entry).includes(FAKE_KEY));
  expect(carrying.length).toBeGreaterThan(0);
  expect([...new Set(carrying.map(entry => new URL(entry.url).origin))]).toEqual([PROVIDER_ORIGIN]);
  expect(seen.filter(entry => new URL(entry.url).origin !== PROVIDER_ORIGIN && JSON.stringify(entry).includes(FAKE_KEY))).toEqual([]);
  expect(chatCalls).toBe(2);
  expect(violations).toEqual([]);
});
