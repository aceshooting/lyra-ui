import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import '../components/lr-data-view.js';
import '../components/lr-document-library.js';
import '../components/lr-drilldown-panel.js';
import '../components/lr-entity-dossier.js';
import '../components/lr-filter-bar.js';
import '../components/lr-prompt-input.js';
import '../components/lr-rag-answer.js';
import '../components/lr-table.js';
import '../components/lr-widget-renderer.js';
import { createWidgetDocument } from './widget-document.js';
import { sharedBrowserRegistry } from './browser-registry.js';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';

type Host = HTMLElement & { readonly updateComplete: Promise<unknown>; strings: Record<string, string>; requestUpdate(): void };
type Loaders = Map<string, () => Promise<unknown>>;

const { owners } = sharedBrowserRegistry<{ owners: Map<string, { remaining: Loaders }> }>(
  Symbol.for('@aceshooting/lyra-ui.lazy-children.v1'), () => ({ owners: new Map() }),
);
let online = false;
const notice = (host: Element): string | undefined =>
  host.shadowRoot!.querySelector('[part="load-error"]')?.textContent?.trim();

const COLUMNS = [{ key: 'city', label: 'City' }];
const VIEWS: Record<string, TemplateResult> = {
  'filter-bar': html`<lr-filter-bar .filters=${[{ filterId: 'city', label: 'City', type: 'select', options: [{ value: 'a', label: 'A' }] }]}></lr-filter-bar>`,
  'entity-dossier': html`<lr-entity-dossier .entity=${{ id: 'e1', label: 'Harbor', type: 'place' }} .confidence=${{ label: 'Confidence', value: '90%' }}></lr-entity-dossier>`,
  'rag-answer': html`<lr-rag-answer answer="The harbor opened in 1920."></lr-rag-answer>`,
  'widget-renderer': html`<lr-widget-renderer .document=${createWidgetDocument({ type: 'stat', props: { label: 'Users', value: '3' } })}></lr-widget-renderer>`,
  'data-view': html`<lr-data-view .columns=${COLUMNS} .rows=${[{ city: 'Oslo' }]}></lr-data-view>`,
  table: html`<lr-table loading aria-label="Cities" .columns=${COLUMNS} .rows=${[]}></lr-table>`,
  'prompt-input': html`<lr-prompt-input .attachments=${[{ attachmentId: 'a1', id: 'a1', name: 'plan.txt' }]}></lr-prompt-input>`,
  'document-library': html`<lr-document-library .documents=${[{ documentId: 'd1', id: 'd1', name: 'Plan', tags: ['harbor'] }]}></lr-document-library>`,
  // Its cards have a second set of loaders, which succeeds: that must not take the notice away.
  'drilldown-panel': html`<lr-drilldown-panel .path=${[{ nodeId: 'n1', label: 'Harbor', evidence: [{ evidenceId: 's1', title: 'Report' }] }]}></lr-drilldown-panel>`,
};

// Its own file: a child registers once per page, and here every child must be missing at first.
describe('composites whose inner element cannot be loaded', () => {
  const hosts = new Map<string, Host>();

  before(() => {
    for (const owner of Object.keys(VIEWS)) {
      const { remaining } = owners.get(owner)!;
      for (const [name, load] of remaining) {
        remaining.set(name, () => (online ? load() : Promise.reject(new Error('offline'))));
      }
    }
  });

  it('show a message that stays while the code is missing, and drop it once a later update loads it', async () => {
    await captureConsoleWarnings(async () => {
      const page = await fixture<HTMLElement>(html`<div>${Object.values(VIEWS)}</div>`);
      for (const name of Object.keys(VIEWS)) hosts.set(name, page.querySelector<Host>(`lr-${name}`)!);
      for (const [name, host] of hosts) {
        await waitUntil(() => notice(host) === 'This component could not be loaded.', `${name} shows the message`);
      }
      for (const [name, host] of hosts) {
        host.strings = { agentQuestionFormLoadFailed: 'Part missing.' };
        await host.updateComplete;
        await host.updateComplete;
        expect(notice(host), `${name} keeps it after a failed attempt`).to.equal('Part missing.');
        expect(getComputedStyle(host.shadowRoot!.querySelector('[part="load-error"]')!).marginTop, name).to.equal('0px');
      }
    });
    online = true;
    for (const [name, host] of hosts) {
      host.requestUpdate();
      await waitUntil(() => notice(host) === undefined, `${name} drops the message`, { timeout: 5000 });
    }
  });

  it('show no message when everything loads', async () => {
    const page = await fixture<HTMLElement>(html`<div>${Object.values(VIEWS)}</div>`);
    for (const host of page.querySelectorAll<Host>(':scope > *')) {
      await host.updateComplete;
      expect(notice(host), host.localName).to.equal(undefined);
    }
  });
});
