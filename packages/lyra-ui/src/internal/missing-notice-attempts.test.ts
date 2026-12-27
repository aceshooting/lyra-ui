import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../components/lr-entity-dossier.js';
import '../components/lr-prompt-input.js';
import '../components/lr-rag-answer.js';
import '../components/lr-table.js';
import type { LyraPromptInput } from '../components/conversation/prompt-input/prompt-input.class.js';
import type { LyraTable } from '../components/data/table/table.class.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from './announcer.js';
import { sharedBrowserRegistry } from './browser-registry.js';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';

type Loaders = Map<string, () => Promise<unknown>>;
const { owners } = sharedBrowserRegistry<{ owners: Map<string, { remaining: Loaders }> }>(
  Symbol.for('@aceshooting/lyra-ui.lazy-children.v1'), () => ({ owners: new Map() }),
);
const MESSAGE = 'This component could not be loaded.';
const notice = (host: Element): string | undefined => host.shadowRoot!.querySelector('[part="load-error"]')?.textContent?.trim();
const region = (): Element | null => document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`);
/** Every assertive message from now on; a region clears its text after a while. */
function listen(): { said: string[]; stop(): void } {
  const said: string[] = [];
  const observer = new MutationObserver((records) => {
    for (const { addedNodes, target } of records) for (const node of addedNodes) {
      const element = target.nodeType === 1 ? (target as Element) : target.parentElement;
      if (element?.closest(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`) && node.textContent?.trim() === MESSAGE) said.push(MESSAGE);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  return { said, stop: () => { observer.disconnect(); } };
}
const wait = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

// Its own file: every inner element must be missing at first, and what is announced once stays so.
describe('a missing inner element', () => {
  const asked = new Map<string, number>();
  before(() => {
    for (const owner of ['entity-dossier', 'prompt-input', 'rag-answer', 'table']) {
      const { remaining } = owners.get(owner)!;
      for (const name of [...remaining.keys()]) remaining.set(name, () => {
        asked.set(`${owner} ${name}`, (asked.get(`${owner} ${name}`) ?? 0) + 1);
        return Promise.reject(new Error('offline'));
      });
    }
  });

  it('leaves no empty live region when the host goes before the announcement', async () => {
    await captureConsoleWarnings(async () => {
      const el = await fixture(html`<lr-rag-answer answer="Hello"></lr-rag-answer>`);
      await waitUntil(() => region() !== null, 'the region is mounted', { interval: 5 });
      el.remove();
      // wait-reason: the announcement would come 100 ms after the region was mounted.
      await wait(200);
      expect(region() === null).to.equal(true);
    });
  });

  it('is announced again for another element of the same component after the first one was defined elsewhere', async () => {
    const heard = listen();
    try {
      await captureConsoleWarnings(async () => {
        const el = await fixture<LyraTable>(html`<lr-table aria-label="Cities" .columns=${[{ key: 'a', label: 'A' }]} .rows=${[]}></lr-table>`);
        await waitUntil(() => heard.said.length === 1, 'the first announcement');
        const away = await fixture<LyraTable>(html`<lr-table aria-label="Towns" .columns=${[{ key: 'a', label: 'A' }]} .rows=${[]}></lr-table>`);
        await waitUntil(() => notice(away) === MESSAGE, 'the second table');
        const { parentNode } = away;
        away.remove();
        customElements.define('lr-empty', class extends HTMLElement {});
        await waitUntil(() => notice(el) === undefined, 'the notice goes');
        parentNode!.appendChild(away);
        await waitUntil(() => notice(away) === undefined, 'the notice of the reconnected table goes');
        el.loading = true;
        await waitUntil(() => notice(el) === MESSAGE, 'the notice for the next element');
        await waitUntil(() => heard.said.length === 2, 'the next announcement');
      });
    } finally { heard.stop(); }
  });

  it('is requested once for one mount, and again with a later update', async () => {
    await captureConsoleWarnings(async () => {
      const el = await fixture<HTMLElement & { requestUpdate(): void }>(html`<lr-entity-dossier .entity=${{ id: 'e1', label: 'Harbor', type: 'place' }}></lr-entity-dossier>`);
      await waitUntil(() => notice(el) === MESSAGE, 'the notice');
      // wait-reason: a second request would come late, with the update that shows the notice.
      await wait(100);
      const counts = [...asked].filter(([key]) => key.startsWith('entity-dossier'));
      expect(counts.length).to.be.greaterThan(1);
      for (const [key, count] of counts) expect(count, key).to.equal(1);
      el.requestUpdate();
      await wait(50);
      for (const [key] of counts) expect(asked.get(key), key).to.equal(2);
    });
  });

  it('is announced although a closed section before it misses one too', async () => {
    const heard = listen();
    try {
      await captureConsoleWarnings(async () => {
        const el = await fixture<LyraPromptInput>(html`<lr-prompt-input
          .sources=${[{ id: 's1', label: 'Knowledge base' }]}
          .attachments=${[{ attachmentId: 'a1', id: 'a1', name: 'plan.pdf' }]}></lr-prompt-input>`);
        expect(el.shadowRoot!.querySelector<HTMLDetailsElement>('details')?.open).to.equal(false);
        await waitUntil(() => heard.said.length === 1, 'the announcement');
        expect(notice(el)).to.equal(MESSAGE);
        // Without anything missing the notice goes, and must not flash when content comes back.
        el.attachments = [];
        el.sources = [];
        await waitUntil(() => notice(el) === undefined, 'the notice goes');
        await wait(20);
        await import('../components/lr-model-select.js');
        let flashed = false;
        const observer = new MutationObserver(() => { flashed ||= notice(el) !== undefined; });
        observer.observe(el.shadowRoot!, { childList: true, subtree: true });
        el.modelCatalog = [{ id: 'm1', label: 'Model 1' }];
        await wait(50);
        observer.disconnect();
        expect(flashed).to.equal(false);
      });
    } finally { heard.stop(); }
  });
});
