import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-attachment-trigger.js';
import type { LyraAttachmentTrigger } from './attachment-trigger.class.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';

it('keeps its trigger and says so when nobody registers the menu elements', async () => {
  defineLazyChildren('attachment-trigger', {});
  const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger .capabilities=${['files', 'camera']}></lr-attachment-trigger>`);
  await captureConsoleWarnings(async () => {
    el.shadowRoot!.querySelector<HTMLElement>('[part="menu-trigger"]')!.click();
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'the notice');
  });
  expect(el.shadowRoot!.querySelector('lr-dropdown') === null, 'no empty menu').to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="menu-trigger"]') !== null, 'the trigger stays').to.equal(true);
});
