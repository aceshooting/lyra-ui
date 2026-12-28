import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-knowledge-base.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import type { LyraKnowledgeBase } from './knowledge-base.class.js';

it('shows and announces a failed row menu download, then clears the notice when the requested menu opens', async () => {
  let attempts = 0;
  let settle!: { resolve(): void; reject(error: Error): void };
  defineLazyChildren('knowledge-base', {
    badge: () => import('../../lr-badge.js'),
    stat: () => import('../../lr-stat.js'),
    button: () => import('../../lr-button.js'),
    dropdown: () => {
      attempts += 1;
      return new Promise<void>((resolve, reject) => { settle = { resolve, reject }; }).then(() => import('../../lr-dropdown.js'));
    },
  });
  await captureDevWarnings(async () => {
    const element = document.createElement('lr-knowledge-base') as LyraKnowledgeBase;
    element.sources = [{ id: 'a', name: 'Guide', syncStatus: 'synced' }, { id: 'b', name: 'Notes', syncStatus: 'synced' }] as LyraKnowledgeBase['sources'];
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    wrapper.append(element);
    const dropdowns = () => [...(element.shadowRoot?.querySelector('lr-table')?.shadowRoot
      ?.querySelectorAll<HTMLElement & { open?: boolean }>('lr-dropdown') ?? [])];
    await waitUntil(() => attempts === 1 && dropdowns().length === 2, 'the rows');
    const trigger = (row: number) => dropdowns()[row]!.querySelector<HTMLButtonElement>('[part="actions-trigger"]')!;

    trigger(0).click();
    settle.reject(new Error('offline'));
    await waitUntil(() => sinkTexts('assertive').some((text) => text !== ''), 'the announcement');
    expect(dropdowns()[0]!.matches(':defined')).to.equal(false);
    const notice = () => element.shadowRoot!.querySelector('[part="load-error"]')?.textContent;
    expect(notice()).to.equal(sinkTexts('assertive')[0]);

    trigger(0).click();
    trigger(1).click();
    await waitUntil(() => attempts === 2, 'the next click asks again');
    settle.resolve();
    await waitUntil(() => dropdowns()[1]!.open === true, 'the last clicked menu');
    expect(notice()).to.equal(undefined);
    expect(dropdowns()[0]!.open).to.equal(false);
    expect(dropdowns()[1]!.querySelectorAll('lr-menu-item').length).to.equal(3);
  });
});
