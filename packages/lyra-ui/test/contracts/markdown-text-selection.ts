import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { MarkdownRuntimeBase } from '../../src/components/conversation/markdown/markdown-base.class.js';
import { withSelectedRange } from '../shadow-selection.js';

export function assertMarkdownTextSelection(tag: 'lr-markdown' | 'lr-markdown-core'): void {
  async function mount(connection: 'initial' | 'interrupted' | 'reconnected'): Promise<MarkdownRuntimeBase> {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement(tag) as MarkdownRuntimeBase;
    el.content = 'The quick brown fox jumps over the lazy dog.';
    wrapper.appendChild(el);
    if (connection === 'interrupted') el.remove();
    await el.updateComplete;
    if (connection !== 'initial') {
      el.remove();
      wrapper.appendChild(el);
      await el.updateComplete;
    }
    return el;
  }

  for (const connection of ['initial', 'interrupted', 'reconnected'] as const) {
    it(`emits lr-text-select with a text-quote anchor after the ${connection} connection`, async () => {
      const el = await mount(connection);
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="paragraph"]') !== null
      );
      await el.updateComplete;
      const paragraph = el.shadowRoot!.querySelector('[part="content"] p')!;
      const textNode = paragraph.firstChild!;
      const range = document.createRange();
      range.setStart(textNode, 10);
      range.setEnd(textNode, 15);
      await withSelectedRange(window.getSelection()!, range, async () => {
        const events: Array<CustomEvent<{ text: string; anchor: { kind: string } }>> = [];
        el.addEventListener('lr-text-select', event => events.push(event as CustomEvent<{ text: string; anchor: { kind: string } }>));
        (paragraph as HTMLElement).dispatchEvent(
          new MouseEvent("pointerup", { bubbles: true, composed: true })
        );
        // The first selection of a page loads its code first.
        await waitUntil(() => events.length > 0, 'the selection is reported');
        expect(events.map(event => event.detail.text)).to.deep.equal(['brown']);
        expect(events[0]!.detail.anchor.kind).to.equal('text-quote');
      });
    });
  }
}
