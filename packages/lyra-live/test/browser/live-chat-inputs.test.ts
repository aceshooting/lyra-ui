/** What a host page or a tool can hand `<lr-live-chat>` that is not what it expects, and the reader's own edits. */
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { createCatalog, initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { defineTool } from '@aceshooting/lyra-live/tools.js';
import type { LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { doneEvent, fakeTransport, loadDeferredParts, sendAndWait, serverConfig, settle, transcript, waitFor } from './fake-transport.js';

const catalog = createCatalog({ id: 'inputs', version: '1', components: {
  field: { tag: 'input', properties: { value: { type: 'string', maxLength: 64 } }, fieldPurpose: 'general', bindings: { value: { event: 'input', property: 'value' } } },
} });
const board = { type: 'dashboard', title: 'Board', view: { version: '1', catalog: { id: 'inputs', version: '1' }, surfaceId: 'lyra-live', revision: 1, root: { id: 'name', type: 'field', props: { value: 'Before' }, bindings: { value: '/name' } } } } as unknown as LiveWireEvent;
const config = serverConfig([{ id: 'model-a', label: 'Model A' }]);
const shadow = (element: LyraLiveChatElement, selector: string) => element.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;

describe('lr-live-chat inputs', () => {
  before(loadDeferredParts);

  it('sends what the reader edited in the view with the next question, and nothing for an unedited view', async () => {
    const transport = fakeTransport({ config, turns: [[board, doneEvent('First', 'A')], [doneEvent('Second', 'B')]] });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${catalog} .transport=${transport}></lr-live-chat>`);
    await sendAndWait(element, 'First');
    await waitUntil(() => (element.liveView as (HTMLElement & { status?: string }) | null)?.status === 'ready', 'the view is ready', { timeout: 10_000 });
    await sendAndWait(element, 'Second');
    const control = element.liveView!.shadowRoot!.querySelector<HTMLInputElement>('[data-gen-id="name"]')!;
    control.value = 'After';
    const changed = oneEvent(element.liveView!, 'lr-gen-state-change');
    control.dispatchEvent(new Event('input'));
    await changed;
    await sendAndWait(element, 'Third');
    expect(transport.requests.map(request => request.viewContext !== undefined)).to.deep.equal([false, false, true]);
    expect(transport.requests[2]!.viewContext).to.include('After');
  });

  it('shows very small numbers and keeps working with options that are no objects or lists', async () => {
    const rates = defineTool({
      name: 'rates',
      description: 'Rates',
      inputSchema: { type: 'object', properties: {} },
      run: async () => ({ columns: ['rate'], rows: [[1e-7], [0.5]] }),
    });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="scripted" .catalog=${initialCatalog} .transport=${fakeTransport({ mode: 'scripted', config, turns: [] })} .tools=${[rates]}
      .viewOptions=${'none' as never} .examples=${'none' as never} .quickTools=${null as never}></lr-live-chat>`);
    await element.runTool('rates', {});
    await waitFor(element, '[part="data"] td');
    expect([...element.shadowRoot!.querySelectorAll('[part="data"] td')].map(cell => cell.textContent)).to.deep.equal(['0.00', '0.50']);
    expect(shadow(element, '.chips') === null && shadow(element, '.quick-tools') === null).to.equal(true);
  });

  it('writes no file for a canvas the host drew itself', async () => {
    const custom = defineTool({
      name: 'custom',
      description: 'Custom',
      inputSchema: { type: 'object', properties: {} },
      run: async () => 'ok',
    });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="scripted" .catalog=${initialCatalog} .transport=${fakeTransport({ mode: 'scripted', config, turns: [] })} .tools=${[custom]} .toolResultView=${() => html`<p id="own">Own content</p>`} .exportFormats=${['json']}></lr-live-chat>`);
    await element.runTool('custom', {});
    await waitFor(element, '#own');
    await waitFor(element, 'lr-export-button');
    let downloads = 0;
    const original = URL.createObjectURL;
    URL.createObjectURL = () => { downloads += 1; return 'blob:test'; };
    try {
      const asked = oneEvent(element, 'lr-live-export');
      shadow(element, 'lr-export-button')!.dispatchEvent(new CustomEvent('lr-export-request', { detail: { format: 'json' }, bubbles: true, composed: true, cancelable: true }));
      await asked;
      await settle(20);
      expect(downloads).to.equal(0);
    } finally { URL.createObjectURL = original; }
  });

  it('keeps the conversation when the mode switch names the mode it is in or none it knows', async () => {
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat .modes=${['server', 'browser']} mode="server" .catalog=${initialCatalog} .transport=${fakeTransport({ config, turns: [[{ type: 'text', text: 'Kept.' }, doneEvent('Q', 'Kept.')]] })}></lr-live-chat>`);
    await sendAndWait(element, 'Q');
    let changes = 0;
    element.addEventListener('lr-live-mode-change', () => { changes += 1; });
    await waitFor(element, '[data-control="mode"]');
    for (const value of ['server', 'other']) shadow(element, '[data-control="mode"]')!.dispatchEvent(new CustomEvent('lr-change', { detail: { value } }));
    await element.updateComplete;
    expect([changes, element.mode]).to.deep.equal([0, 'server']);
    expect(transcript(element).join(' ')).to.include('Kept.');
  });
});
