import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-widget-renderer.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { oncePerPage } from '../../../../test/once-per-page.js';
import type { LyraWidgetRenderer } from './widget-renderer.class.js';
import { createWidgetDocument } from './resolve.js';

it('reports no action of a disabled button before the button element has loaded', async function () {
  oncePerPage(this);
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  defineLazyChildren('widget-renderer', { button: () => held.then(() => import('../../lr-button.js')) });
  const documentWith = (disabled: boolean) => createWidgetDocument({
    type: 'button', id: 'go', props: { disabled }, actionId: 'run', children: ['Go'],
  });
  let actions = 0;
  const wrapper = await fixture<HTMLElement>(html`<div></div>`);
  // Not through the fixture, which would wait for the held button.
  const el = document.createElement('lr-widget-renderer') as LyraWidgetRenderer;
  el.document = documentWith(true);
  el.addEventListener('lr-widget-action', () => { actions += 1; });
  wrapper.append(el);
  await waitUntil(() => el.shadowRoot?.querySelector('lr-button'), 'the button renders');
  const button = el.shadowRoot!.querySelector<HTMLElement>('lr-button')!;
  button.click();
  expect(actions, 'not loaded').to.equal(0);
  release();
  await waitUntil(() => button.matches(':defined'));
  await el.updateComplete;
  button.click();
  expect(actions, 'disabled').to.equal(0);
  el.document = documentWith(false);
  await el.updateComplete;
  button.click();
  expect(actions, 'enabled').to.equal(1);
});
