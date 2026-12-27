import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-attachment-trigger.js';
import type { LyraAttachmentTrigger } from './attachment-trigger.class.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { oncePerPage } from '../../../../test/once-per-page.js';

it('leaves the focus in the field the user moved to while the menu was loading', async function () {
  oncePerPage(this);
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  defineLazyChildren('attachment-trigger', {
    dropdown: async () => { await held; await import('../../lr-dropdown.js'); },
    'menu-item': () => import('../../lr-menu-item.js'),
  });
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-attachment-trigger .capabilities=${['files', 'camera']}></lr-attachment-trigger><input></div>`);
  const el = wrapper.querySelector<LyraAttachmentTrigger>('lr-attachment-trigger')!;
  const input = wrapper.querySelector('input')!;
  const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="menu-trigger"]')!;
  trigger.focus();
  expect(document.activeElement === el).to.equal(true);
  trigger.click();
  input.focus();
  let taken = 0;
  el.addEventListener('focusin', () => { taken += 1; });
  release();
  await Promise.all([import('../../lr-dropdown.js'), import('../../lr-menu-item.js')]);
  await waitUntil(() => el.shadowRoot!.querySelector<HTMLElement & { open: boolean }>('lr-dropdown')?.open === true, 'the menu opens');
  await el.updateComplete;
  expect(taken).to.equal(0);
  expect(document.activeElement === input).to.equal(true);
});
