import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-attachment-trigger.js';
import type { LyraAttachmentTrigger } from './attachment-trigger.class.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { oncePerPage } from '../../../../test/once-per-page.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';

it('keeps a working trigger, says that the menu failed to load, and opens it with the next click', async function () {
  oncePerPage(this);
  let attempts = 0;
  const fail = (): Promise<never> => { attempts += 1; return Promise.reject(new Error('chunk unavailable')); };
  defineLazyChildren('attachment-trigger', { dropdown: fail, 'menu-item': () => import('../../lr-menu-item.js') });
  const el = await fixture<LyraAttachmentTrigger>(html`<lr-attachment-trigger .capabilities=${['files', 'camera']}></lr-attachment-trigger>`);
  const trigger = (): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="menu-trigger"]')!;
  const notice = (): string | undefined => el.shadowRoot!.querySelector('[part="error"]')?.textContent ?? undefined;
  await captureConsoleWarnings(async () => {
    trigger().click();
    // The menu asks for both elements and answers once both are settled.
    await import('../../lr-menu-item.js');
    await waitUntil(() => notice() !== undefined, 'the failure is shown');
    await waitUntil(() => sinkTexts('assertive').length === 1, 'the failure is announced');
    expect(el.shadowRoot!.querySelector('lr-dropdown') === null, 'the working trigger stays').to.equal(true);
    trigger().click();
    await waitUntil(() => sinkTexts('assertive').length === 2, 'a repeated failure is announced again');
  });
  expect(attempts).to.equal(2);

  defineLazyChildren('attachment-trigger', {
    dropdown: () => import('../../lr-dropdown.js'),
    'menu-item': () => import('../../lr-menu-item.js'),
  });
  trigger().focus();
  trigger().click();
  await import('../../lr-dropdown.js');
  await waitUntil(() => el.shadowRoot!.querySelector<HTMLElement & { open: boolean }>('lr-dropdown')?.open === true, 'the menu opens');
  await el.updateComplete;
  expect(notice()).to.equal(undefined);
  expect(document.activeElement === el, 'focus stays in the control').to.equal(true);
});
