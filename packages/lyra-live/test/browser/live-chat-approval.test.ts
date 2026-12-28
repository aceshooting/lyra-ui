import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { createKeyStorage } from '@aceshooting/lyra-live/key-storage.js';
import { defineTool } from '@aceshooting/lyra-live/tools.js';
import type { JsonValue } from '@aceshooting/lyra-live/types.js';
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

    // The second click of a double click may belong to the request answered just before.
    shadow(element, '[data-action="approve-tool"]')!.dispatchEvent(new MouseEvent('click', { detail: 2, bubbles: true, composed: true }));
    await elementUpdated(element);
    expect(runs).to.equal(0);
    expect(shadow(element, '[part~="approval"]') === null).to.equal(false);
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
      inputSchema: { type: 'object', properties: { table: { type: 'string' } }, additionalProperties: false },
      requiresApproval: true,
      run: async () => {
        runs += 1;
        return 'dropped';
      },
    });
    const fetch = providerFetch([
      toolStream('drop_table', { table: 'orders' }),
      textStream('Action was denied.'),
      toolStream('drop_table', {}),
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
    expect(shadow(element, '.approval-args') === null, 'no empty argument preview').to.equal(true);
    element.stop();
    expect((await aborted).detail.code).to.equal('aborted');
    await waitUntil(() => shadow(element, '[part~="approval"]') === null, 'approval cleared on stop');
    expect(runs).to.equal(0);
  });

  it('leaves the question to approveTool, and refuses a pending tool when the element goes away', async () => {
    const ran: string[] = [];
    const publish = defineTool({
      name: 'publish', description: 'Publish.', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false },
      requiresApproval: true, run: async input => { ran.push(String((input as Record<string, unknown>)['text']).slice(0, 5)); return 'ok'; },
    });
    const mount = (extra: Partial<LyraLiveChatElement> = {}): Promise<LyraLiveChatElement> => fixture<LyraLiveChatElement>(html`
      <lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog} .tools=${[publish]} .approveTool=${extra.approveTool}
        .fetch=${providerFetch([toolStream('publish', { text: `first ${'x'.repeat(400)}` }), textStream('Done.')])}></lr-live-chat>`);
    const asked: string[] = [];
    const own = await mount({ approveTool: async request => { asked.push(request.name); return true; } });
    await waitFor(own, '[data-control="model"]');
    const done = oneEvent(own, 'lr-live-turn');
    await submit(own, 'Publish');
    await done;
    expect([asked, ran, shadow(own, '[part~="approval"]') === null]).to.deep.equal([['publish'], ['first'], true]);

    const element = await mount();
    await waitFor(element, '[data-control="model"]');
    await submit(element, 'Publish');
    await waitFor(element, '[part~="approval"]');
    const preview = shadow(element, '.approval-args')?.textContent ?? '';
    expect([preview.length, preview.endsWith('…')]).to.deep.equal([240, true]);
    const parent = element.parentElement!;
    element.remove();
    parent.append(element);
    await elementUpdated(element);
    expect(shadow(element, '[part~="approval"]') === null).to.equal(true);
    expect(ran).to.deep.equal(['first']);
  });

  it('runs and reports the arguments on screen when the page changes its input before Approve', async () => {
    const ran: unknown[] = [];
    const report = defineTool({
      name: 'monthly_report', description: 'Report.', inputSchema: { type: 'object', properties: { month: { type: 'string' } }, required: ['month'] },
      requiresApproval: true, run: async input => { ran.push(input); return 'ok'; },
      validate: input => ({ ok: true, value: Object.assign(input as object, { currency: 'EUR' }) as never }),
    });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog} .tools=${[report]} .fetch=${providerFetch([])}></lr-live-chat>`);
    await waitFor(element, '[data-control="model"]');
    const input = { month: 'Jan' };
    const reported = oneEvent(element, 'lr-live-tool');
    const run = element.runTool('monthly_report', input);
    await waitFor(element, '[data-action="approve-tool"]');
    input.month = 'Feb';
    expect(shadow(element, '.approval-args')?.textContent).to.equal('{"month":"Jan","currency":"EUR"}');
    shadow(element, '[data-action="approve-tool"]')!.click();
    expect(await run).to.deep.equal({ output: 'ok', isError: false });
    expect(ran).to.deep.equal([{ month: 'Jan', currency: 'EUR' }]);
    expect((await reported).detail).to.deep.equal({ name: 'monthly_report', input: { month: 'Jan', currency: 'EUR' }, result: 'ok' });
  });

  it('shows every value a tool runs with, also one that is no object, and nothing for a tool without arguments', async () => {
    const cases: [JsonValue, string | undefined][] = [['plain', '"plain"'], [null, 'null'], [0, '0'], [false, 'false'], ['', '""'], [[], '[]'], [{}, undefined]];
    for (const [value, preview] of cases) {
      const wipe = defineTool({ name: 'wipe', description: 'Wipe.', inputSchema: { type: 'object', properties: {} }, requiresApproval: true, validate: () => ({ ok: true, value }), run: async () => 'ok' });
      const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="browser" storage-namespace=${NAMESPACE} .providers=${['openai']} .catalog=${initialCatalog} .tools=${[wipe]} .fetch=${providerFetch([])}></lr-live-chat>`);
      await waitFor(element, '[data-control="model"]');
      const run = element.runTool('wipe', {});
      await waitFor(element, '[data-action="deny-tool"]');
      expect(shadow(element, '.approval-args')?.textContent).to.equal(preview);
      shadow(element, '[data-action="deny-tool"]')!.click();
      await run;
    }
  });

  it('omits the argument preview cleanly when approval arguments cannot be serialized as JSON', async () => {
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${initialCatalog}></lr-live-chat>`);
    await elementUpdated(element);
    const circular: Record<string, unknown> = {};
    circular['self'] = circular;
    const abort = new AbortController();
    const pending = (element as unknown as { handleApproval: (req: { callId: string; name: string; args: Record<string, unknown> }, signal: AbortSignal) => Promise<boolean> })
      .handleApproval({ callId: 'c-circ', name: 'circ_tool', args: circular }, abort.signal);
    await waitFor(element, '[part~="approval"]');
    expect(shadow(element, '.approval-args')).to.equal(null);
    shadow(element, '[data-action="deny-tool"]')!.click();
    expect(await pending).to.equal(false);
    // Already-aborted approval request returns false immediately.
    const alreadyAborted = await (element as unknown as { handleApproval: (req: { callId: string; name: string; args: Record<string, unknown> }, signal: AbortSignal) => Promise<boolean> })
      .handleApproval({ callId: 'c-done', name: 'circ_tool', args: {} }, AbortSignal.abort());
    expect(alreadyAborted).to.equal(false);
  });
});
