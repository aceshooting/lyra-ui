import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-accordion-item.js';
import type { LyraAccordionItem } from '../../lr-accordion-item.js';

const trigger = (item: LyraAccordionItem): HTMLElement => item.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
const describedIds = (item: LyraAccordionItem): string[] => [...(trigger(item).ariaDescribedByElements ?? [])].map((node) => node.id);

const labelText = (item: LyraAccordionItem): string =>
  item.shadowRoot!.querySelector('[part="label"]')?.textContent?.trim() ?? '';

describe('lr-accordion-item fallback name', () => {
  it('names a blank-labelled item with the English Details fallback until .strings overrides it', async () => {
    const item = await fixture<LyraAccordionItem>(html`<lr-accordion-item label="   ">Body</lr-accordion-item>`);
    expect(labelText(item)).to.equal('Details');
    item.strings = { details: 'Order details' };
    await item.updateComplete;
    expect(labelText(item)).to.equal('Order details');
    item.label = '  Shipping  ';
    await item.updateComplete;
    expect(labelText(item)).to.equal('Shipping');
  });
});

describe('lr-accordion-item host description', () => {
  it('stops describing the trigger once the host aria-describedby is removed, and resumes when it returns', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><p id="item-note">Help</p>
      <lr-accordion-item label="Shipping" aria-describedby="item-note">Body</lr-accordion-item></div>`);
    const item = wrapper.querySelector<LyraAccordionItem>('lr-accordion-item')!;
    await waitUntil(() => describedIds(item).join() === 'item-note', 'the trigger was never described');
    item.removeAttribute('aria-describedby');
    await item.updateComplete;
    await waitUntil(() => describedIds(item).length === 0, 'the removed description still describes the trigger');
    expect(item.hasAttribute('aria-describedby')).to.equal(false);
    item.setAttribute('aria-describedby', 'item-note');
    await waitUntil(() => describedIds(item).join() === 'item-note', 'the restored description never returned');
  });

  it('keeps describing the trigger after moving into another document with its note', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Moved content"></iframe>`);
    const wrapper = document.createElement('div');
    wrapper.innerHTML = '<p id="moved-note">Moved help</p>';
    const item = document.createElement('lr-accordion-item') as LyraAccordionItem;
    item.label = 'Returns';
    item.setAttribute('aria-describedby', 'moved-note');
    wrapper.append(item);
    document.body.append(wrapper);
    try {
      await item.updateComplete;
      await waitUntil(() => describedIds(item).join() === 'moved-note', 'the trigger was never described');
      const doc = frame.contentDocument!;
      doc.body.append(wrapper);
      expect(item.ownerDocument === doc).to.equal(true);
      await item.updateComplete;
      await waitUntil(() => {
        const described = trigger(item).ariaDescribedByElements ?? [];
        return described.length === 1 && described[0] === doc.getElementById('moved-note');
      }, 'the moved trigger lost its description');
    } finally {
      wrapper.remove();
    }
  });
});
