import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-knowledge-base.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { oncePerPage } from '../../../../test/once-per-page.js';
import type { LyraKnowledgeBase } from './knowledge-base.class.js';

type Dropdown = HTMLElement & { open?: boolean };

// Its own file: the badge and the menu register once per page, and here each waits for its release.
it('opens only the row menu that was clicked last, whichever inner element arrives first', async function () {
  oncePerPage(this);
  const release: Record<string, () => void> = {};
  const held = (name: string, load: () => Promise<unknown>) => (): Promise<unknown> =>
    new Promise<void>((resolve) => { release[name] = resolve; }).then(load);
  defineLazyChildren('knowledge-base', {
    badge: held('badge', () => import('../../lr-badge.js')),
    stat: () => import('../../lr-stat.js'),
    button: () => import('../../lr-button.js'),
    dropdown: held('dropdown', () => import('../../lr-dropdown.js')),
  });
  const wrapper = await fixture<HTMLElement>(html`<div></div>`);
  const element = document.createElement('lr-knowledge-base') as LyraKnowledgeBase;
  element.sources = ['a', 'b'].map((id) => ({ id, name: id, syncStatus: 'synced' })) as LyraKnowledgeBase['sources'];
  wrapper.append(element);
  const dropdowns = (): Dropdown[] => [...(element.shadowRoot?.querySelector('lr-table')?.shadowRoot?.querySelectorAll<Dropdown>('lr-dropdown') ?? [])];
  await waitUntil(() => release['badge'] && release['dropdown'] && dropdowns().length === 2, 'the rows');
  const click = (row: number): void => { dropdowns()[row]!.querySelector<HTMLButtonElement>('[part="actions-trigger"]')!.click(); };

  click(0);
  release['dropdown']!();
  await customElements.whenDefined('lr-dropdown');
  click(1);
  await waitUntil(() => dropdowns()[1]!.open === true, 'the menu clicked last, although the badge is still missing');
  release['badge']!();
  await element.updateComplete;
  // wait-reason: an unwanted menu would open late, after the badge.
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(dropdowns().map((dropdown) => dropdown.open === true)).to.deep.equal([false, true]);
});
