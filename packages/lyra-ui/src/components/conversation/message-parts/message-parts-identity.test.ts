import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { MessagePart } from '../../../ai/types.js';
import type { LyraWidgetRenderer } from '../widget-renderer/widget-renderer.class.js';
import type { LyraMessageParts } from './message-parts.class.js';
import '../../lr-message-parts.js';

describe('lr-message-parts identity', () => {
  it('replaces a widget document when its list of children grows', async () => {
    const part = (...ids: string[]): MessagePart[] => [{ id: 'form', type: 'data', widget: { type: 'row', children: ids.map(value => ({ type: 'text', props: { value } })) } }];
    const el = await fixture<LyraMessageParts>(html`<lr-message-parts .parts=${part('a')}></lr-message-parts>`);
    await waitUntil(() => el.shadowRoot!.querySelector('lr-widget-renderer') !== null, undefined, { timeout: 5000 });
    const renderer = el.shadowRoot!.querySelector<LyraWidgetRenderer>('lr-widget-renderer')!;
    const original = renderer.document;
    el.parts = part('a');
    await el.updateComplete;
    expect(renderer.document === original).to.equal(true);
    el.parts = part('a', 'b');
    await el.updateComplete;
    expect(renderer.document === original).to.equal(false);
  });

  it('shows results without a usable invocation id on their own, in both displays', async () => {
    for (const display of ['block', 'chip'] as const) {
      const parts = [
        { id: 'call', type: 'tool-call', invocation: { id: 'call-1', name: 'search', args: {}, status: 'running', redactedFields: ['result.token'] } },
        { id: 'blank', type: 'tool-result', invocationId: ' ', name: 'search', result: { token: 'blank' } },
        { id: 'number', type: 'tool-result', invocationId: 7, name: 'search', result: { token: 'number' } },
      ] as unknown as MessagePart[];
      const el = await fixture<LyraMessageParts>(html`<lr-message-parts tool-display=${display} .parts=${parts}></lr-message-parts>`);
      const views = () => [...el.shadowRoot!.querySelectorAll<HTMLElement & { result: unknown }>('lr-tool-result-view')];
      await waitUntil(() => views().length === 2, display, { timeout: 5000 });
      expect(views().map(view => view.result), display).to.deep.equal([{ token: 'blank' }, { token: 'number' }]);
    }
  });
});
