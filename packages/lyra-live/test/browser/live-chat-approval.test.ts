import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { createKeyStorage } from '@aceshooting/lyra-live/key-storage.js';
import { defineTool } from '@aceshooting/lyra-live/tools.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { loadDeferredParts, providerFetch, submit, textStream, toolStream, waitFor } from './fake-transport.js';

const NAMESPACE = 'lyra-live-approval';
const shadow = (element: LyraLiveChatElement, selector: string) => element.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;

describe('lr-live-chat tool approvals', () => {
  before(loadDeferredParts);
  beforeEach(() => createKeyStorage({ namespace: NAMESPACE }).set('openai', 'test-key-not-real', false));
  afterEach(() => createKeyStorage({ namespace: NAMESPACE }).forget('openai'));

  it('pauses a flagged browser tool until Approve is clicked, forwarding .strings to approval controls', async () => {
    let runs = 0;
    const danger = defineTool({
      name: 'publish_report',
      description: 'Publish report.',
      inputSchema: { type: 'object', properties: { target: { type: 'string' } }, required: ['target'], additionalProperties: false },
      requiresApproval: true,
      run: async (input) => {
        runs += 1;
        return `published:${String((input as Record<string, unknown>)['target'])}`;
      },
    });
    const fetch = providerFetch([
      toolStream('publish_report', { target: 'prod' }),
      textStream('Published cleanly.'),
    ]);
    const element = await fixture<LyraLiveChatElement>(html`
      <lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog} .tools=${[danger]} .fetch=${fetch}></lr-live-chat>
    `);
    element.strings = { liveApprove: 'Allow run', liveDeny: 'Block run', liveApprovalPrompt: 'Permit {tool}?' };
    await waitFor(element, '[data-control="model"]');

    const done = oneEvent(element, 'lr-live-turn');
    await submit(element, 'Publish to prod');
    await waitFor(element, '[part~="approval"]');
    expect(runs).to.equal(0);
    expect(shadow(element, '[part~="approval"]')?.textContent ?? '').to.include('Permit publish_report?');
    expect(shadow(element, '[part~="approval"]')?.textContent ?? '').to.include('"target":"prod"');
    expect(shadow(element, '[data-action="approve-tool"]')?.textContent?.trim()).to.equal('Allow run');
    expect(shadow(element, '[data-action="deny-tool"]')?.textContent?.trim()).to.equal('Block run');

    shadow(element, '[data-action="approve-tool"]')!.click();
    await done;
    await elementUpdated(element);
    expect(runs).to.equal(1);
    expect(shadow(element, '[part~="approval"]')).to.equal(null);
    expect(element.shadowRoot?.textContent ?? '').to.include('Published cleanly.');
  });

  it('skips tool execution when Deny is clicked and clears approval prompt on Stop', async () => {
    let runs = 0;
    const danger = defineTool({
      name: 'drop_table',
      description: 'Drop table.',
      inputSchema: { type: 'object', properties: { table: { type: 'string' } }, required: ['table'], additionalProperties: false },
      requiresApproval: true,
      run: async () => {
        runs += 1;
        return 'dropped';
      },
    });
    const fetch = providerFetch([
      toolStream('drop_table', { table: 'orders' }),
      textStream('Action was denied.'),
      toolStream('drop_table', { table: 'users' }),
      textStream('Never reached.'),
    ]);
    const element = await fixture<LyraLiveChatElement>(html`
      <lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog} .tools=${[danger]} .fetch=${fetch}></lr-live-chat>
    `);
    await waitFor(element, '[data-control="model"]');

    const done = oneEvent(element, 'lr-live-turn');
    await submit(element, 'Drop orders');
    await waitFor(element, '[data-action="deny-tool"]');
    shadow(element, '[data-action="deny-tool"]')!.click();
    await done;
    await elementUpdated(element);
    expect(runs).to.equal(0);
    expect(shadow(element, '[part~="approval"]')).to.equal(null);
    expect(element.shadowRoot?.textContent ?? '').to.include('Action was denied.');

    // Stop while approval prompt is open dismisses the prompt cleanly without running the tool.
    const aborted = oneEvent(element, 'lr-live-error');
    await submit(element, 'Drop users');
    await waitFor(element, '[part~="approval"]');
    element.stop();
    expect((await aborted).detail.code).to.equal('aborted');
    await waitUntil(() => shadow(element, '[part~="approval"]') === null, 'approval cleared on stop');
    expect(runs).to.equal(0);
  });
});
