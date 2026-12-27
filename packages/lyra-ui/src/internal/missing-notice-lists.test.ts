import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import '../components/lr-env-list.js';
import '../components/lr-message-feedback.js';
import '../components/lr-notification-list.js';
import '../components/lr-stream-status.js';
import '../components/lr-thread-list.js';
import '../components/lr-transfer-manager.js';
import type { LyraStreamStatus } from '../components/lr-stream-status.js';
import { sharedBrowserRegistry } from './browser-registry.js';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';

type Host = HTMLElement & { readonly updateComplete: Promise<unknown>; requestUpdate(): void };

interface Loaders { remaining: Map<string, () => Promise<unknown>> }
const { owners, classOwned } = sharedBrowserRegistry<{ owners: Map<string, Loaders>; classOwned: WeakMap<object, Loaders> }>(
  Symbol.for('@aceshooting/lyra-ui.lazy-children.v1'), () => ({ owners: new Map(), classOwned: new WeakMap() }),
);
const block = ({ remaining }: Loaders): void => {
  for (const [name, load] of remaining) remaining.set(name, () => (online ? load() : Promise.reject(new Error('offline'))));
};
let online = false;
const notice = (host: Element): string | undefined =>
  host.shadowRoot!.querySelector('[part="load-error"]')?.textContent?.trim();

const VIEWS: Record<string, TemplateResult> = {
  'env-list': html`<lr-env-list></lr-env-list>`,
  'message-feedback': html`<lr-message-feedback .detail=${{ reasons: [{ id: 'wrong', label: 'Wrong' }] }}></lr-message-feedback>`,
  'notification-list': html`<lr-notification-list label="Alerts" .items=${[{ id: 'n1', title: 'Report published', createdAt: '2025-01-02T03:04:05Z', read: false }]}></lr-notification-list>`,
  'stream-status': html`<lr-stream-status connection-state="interrupted" resumable></lr-stream-status>`,
  'thread-list': html`<lr-thread-list error .threads=${[{ id: 't1', title: 'Harbor' }]}></lr-thread-list>`,
  'transfer-manager': html`<lr-transfer-manager with-pagination page-size="2"
    .transfers=${['a', 'b', 'c'].map((id) => ({ id, name: `${id}.tif`, status: 'queued', bytesDone: 0, bytesTotal: 100 }))}></lr-transfer-manager>`,
};

// Its own file: a child registers once per page, and here every child must be missing at first.
describe('lists and controls with a missing control or content element', () => {
  let page: HTMLElement;
  const host = (name: string): Host => page.querySelector<Host>(`lr-${name}`)!;

  before(() => {
    for (const loaders of owners.values()) block(loaders);
    // A component that keeps its own loaders registers them at first use.
    classOwned.set = (owner, loaders) => {
      block(loaders);
      return WeakMap.prototype.set.call(classOwned, owner, loaders) as typeof classOwned;
    };
  });

  after(() => { delete (classOwned as { set?: unknown }).set; });

  it('show a visible message, only while the missing part is wanted, and drop it once the code arrives', async () => {
    await captureConsoleWarnings(async () => {
      page = await fixture<HTMLElement>(html`<div>${Object.values(VIEWS)}</div>`);
      host('message-feedback').shadowRoot!.querySelector<HTMLElement>('[part="down-button"]')!.click();
      for (const name of Object.keys(VIEWS)) {
        await waitUntil(() => notice(host(name)) === 'This component could not be loaded.', `${name} shows the message`);
        const shown = host(name).shadowRoot!.querySelector('[part="load-error"]')!;
        expect(shown.getBoundingClientRect().height, `${name} makes it visible`).to.be.greaterThan(0);
      }
      const status = host('stream-status') as unknown as LyraStreamStatus;
      status.connectionState = 'streaming';
      await waitUntil(() => notice(status) === undefined, 'no message for a part that is not shown');
      status.connectionState = 'interrupted';
      await waitUntil(() => notice(status) !== undefined, 'the message comes back with the part');
      for (const name of Object.keys(VIEWS)) {
        const element = host(name), next = element.nextSibling;
        element.remove();
        page.insertBefore(element, next);
        await waitUntil(() => notice(element) !== undefined, `${name} keeps the message after a move`);
      }
      // wait-reason: the last failed load and its announcement, 100 ms later, still belong to this part.
      await new Promise((resolve) => { setTimeout(resolve, 250); });
    });
    online = true;
    for (const name of Object.keys(VIEWS)) {
      host(name).requestUpdate();
      await waitUntil(() => notice(host(name)) === undefined, `${name} drops the message`, { timeout: 5000 });
    }
  });

  it('show no message when everything loads', async () => {
    const loaded = await fixture<HTMLElement>(html`<div>${Object.values(VIEWS)}</div>`);
    for (const element of loaded.querySelectorAll<Host>(':scope > *')) {
      await element.updateComplete;
      expect(notice(element), element.localName).to.equal(undefined);
    }
  });
});
