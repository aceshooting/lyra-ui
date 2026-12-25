/** What the built-in server transport loads when; a page of its own, since each module loads once per page. */
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { gate, serverConfig, submit, waitFor } from './fake-transport.js';

const requested = (path: string): boolean => performance.getEntriesByType('resource').some(entry => entry.name.includes(path));
const DASHBOARD_MODULES = ['/lyra-gen/src/live-dashboard-catalog.ts', '/lyra-gen/src/dashboard-input.ts', '/lyra-gen/src/gen-view.ts'];

describe('lr-live-chat with an endpoint', () => {
  it('opens without the dashboard modules and loads them with the first question, before the server answers', async function () {
    // The dev server transforms every module on its first load.
    this.timeout(30_000);
    const answer = gate();
    const paths: string[] = [];
    const fetchFn = (async (input: RequestInfo | URL) => {
      const path = new URL(String(input), location.href).pathname;
      paths.push(path);
      if (path.endsWith('/config')) return Response.json({ ...serverConfig([{ id: 'model-a', label: 'A' }, { id: 'model-b', label: 'B' }]), dashboardValidation: 'client' });
      await answer.opened;
      return new Response(null, { status: 503 });
    }) as typeof fetch;
    // An endpoint replaced while the transport module still loads is never asked.
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const element = Object.assign(document.createElement('lr-live-chat') as LyraLiveChatElement, { mode: 'server', endpoint: '/api/old', fetch: fetchFn });
    host.append(element);
    await element.updateComplete;
    element.endpoint = '/api/assistant';
    await waitFor(element, '[part~="composer"] [data-control="model"]');
    expect(DASHBOARD_MODULES.filter(requested)).to.deep.equal([]);
    await submit(element, 'Weather');
    await waitUntil(() => DASHBOARD_MODULES.every(requested) && customElements.get('lr-details') !== undefined, 'dashboard modules loaded', { timeout: 20_000 });
    expect(requested('/lyra-gen/src/catalog.ts')).to.equal(false);
    expect(paths).to.deep.equal(['/api/assistant/config', '/api/assistant/chat']);
    answer.open();
    await waitFor(element, '[data-action="retry"]');
  });
});
