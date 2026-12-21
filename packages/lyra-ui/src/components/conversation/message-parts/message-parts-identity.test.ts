import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { MessagePart } from '../../../ai/types.js';
import { clearToolRenderers, registerToolRenderer } from '../../agent-tools/tool-result-view/registry.js';
import type { LyraToolCallBlock } from '../../agent-tools/tool-call-block/tool-call-block.class.js';
import type { LyraWidgetRenderer } from '../widget-renderer/widget-renderer.class.js';
import type { LyraMessageParts } from './message-parts.class.js';
import '../../lr-message-parts.js';

/** Every call builds new payload objects, as a host that parses each server message does. */
function finishedParts(deep: string, total: number): MessagePart[] {
  const call = (id: string, name: string): MessagePart => ({
    id: `call-${id}`, type: 'tool-call',
    invocation: { id, name, args: { query: { terms: ['a', 'b'] } }, status: 'success', redactedFields: ['result.secret'] },
  });
  return [
    call('unknown', 'no_renderer'),
    { id: 'result-unknown', type: 'tool-result', invocationId: 'unknown', name: 'no_renderer', result: { at: new Date(0), secret: 's', rows: [{ cells: [1, { deep }] }] } },
    call('known', 'counted'),
    { id: 'result-known', type: 'tool-result', invocationId: 'known', name: 'counted', result: { totals: [{ total }] } },
    { id: 'data', type: 'data', data: { list: [1, { nested: [true, null, deep] }] } },
  ];
}

/** Queries through every shadow root below `root`. */
function deepQueryAll<T extends Element>(root: Element | ShadowRoot, selector: string): T[] {
  const found: T[] = [];
  for (const element of root.querySelectorAll('*')) {
    if (element.matches(selector)) found.push(element as T);
    if (element.shadowRoot) found.push(...deepQueryAll<T>(element.shadowRoot, selector));
  }
  return found;
}

describe('lr-message-parts identity', () => {
  afterEach(() => clearToolRenderers());

  for (const display of ['chip', 'block'] as const) {
    it(`leaves finished parts alone while another part streams, in ${display} display`, async function () {
      this.timeout(30_000);
      const rendered: unknown[] = [];
      registerToolRenderer('counted', { render: (result) => {
        rendered.push(result);
        return html`<output>${(result as { totals: { total: number }[] }).totals[0]!.total}</output>`;
      } });
      const el = await fixture<LyraMessageParts>(html`<lr-message-parts tool-display=${display}></lr-message-parts>`);
      const counts = { 'lr-render-error': 0, 'lr-search-change': 0 };
      for (const name of ['lr-render-error', 'lr-search-change'] as const) el.addEventListener(name, () => { counts[name]++; });
      const text = (value: string): MessagePart => ({ id: 'answer', type: 'text', state: 'streaming', text: value });
      const viewers = () => deepQueryAll<HTMLElement & { data: unknown }>(el.shadowRoot!, 'lr-json-viewer');
      const shows = (value: string) => JSON.stringify(viewers().map(viewer => viewer.data)).split(`"${value}"`).length - 1;
      const settle = async () => { await el.updateComplete; await aTimeout(50); };

      el.parts = [...finishedParts('first', 3), text('')];
      await el.updateComplete;
      for (const block of deepQueryAll<LyraToolCallBlock>(el.shadowRoot!, 'lr-tool-call-block')) block.expanded = true;
      await waitUntil(() => counts['lr-render-error'] === 1 && rendered.length === 1 && shows('first') === 2, 'mounted', { timeout: 10_000 });
      await settle();
      const mounted = { ...counts };
      const before = viewers().map(viewer => viewer.data);

      for (let index = 1; index <= 100; index++) {
        el.parts = [...finishedParts('first', 3), text('word '.repeat(index))];
        await el.updateComplete;
      }
      await settle();
      expect(counts, 'events while only the text grows').to.deep.equal(mounted);
      expect(rendered.length, 'calls of the registered renderer').to.equal(1);
      expect(viewers().every((viewer, index) => viewer.data === before[index]), 'viewers keep their data').to.equal(true);

      el.parts = [...finishedParts('second', 4), text('done')];
      await waitUntil(() => counts['lr-render-error'] === 2 && rendered.length === 2 && shows('second') === 2, 'a deep change', { timeout: 10_000 });
      expect(shows('first')).to.equal(0);
      expect(deepQueryAll(el.shadowRoot!, 'output').map(output => output.textContent)).to.deep.equal(['4']);
      expect(JSON.stringify(viewers().map(viewer => viewer.data))).to.not.contain('"s"');
    });
  }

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
