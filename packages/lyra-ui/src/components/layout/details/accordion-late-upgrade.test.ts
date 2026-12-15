import { expect, fixture, html, waitUntil } from '@open-wc/testing';
// Only the group is registered up front: its items upgrade later, the lazy-registration shape.
import '../../lr-accordion.js';
import type { LyraAccordion } from '../../lr-accordion.js';
import type { LyraAccordionItem } from '../../lr-accordion-item.js';

describe('lr-accordion upgraded before its items', () => {
  it('binds un-upgraded items without throwing and reconciles them once they upgrade', async () => {
    const errors: string[] = [];
    const onError = (event: ErrorEvent): void => {
      errors.push(event.message);
    };
    window.addEventListener('error', onError);
    try {
      const accordion = await fixture<LyraAccordion>(html`<lr-accordion mode="single">
        <lr-accordion-item id="one" label="One" expanded>One</lr-accordion-item>
        <lr-accordion-item id="two" label="Two" expanded>Two</lr-accordion-item>
        <lr-accordion-item id="three" label="Three" disabled>Three</lr-accordion-item>
      </lr-accordion>`);
      await new Promise((resolve) => setTimeout(resolve, 0));
      accordion.expandAll();
      accordion.collapseAll();
      expect(errors).to.deep.equal([]);
      await import('../../lr-accordion-item.js');
      const items = [...accordion.querySelectorAll<LyraAccordionItem>('lr-accordion-item')];
      await Promise.all(items.map((item) => item.updateComplete));
      await waitUntil(() => items.filter((item) => item.expanded).length === 1, 'single mode keeps one item expanded');
      await waitUntil(
        () => items.filter((item) => item.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!.tabIndex === 0).length === 1,
        'exactly one roving tab stop',
      );
      expect(errors).to.deep.equal([]);
    } finally {
      window.removeEventListener('error', onError);
    }
  });
});
