import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-confirm-bar.js';
import type { LyraConfirmBar } from '../../lr-confirm-bar.js';
import { nextHostUpdateOpportunity } from '../../../internal/focus-navigation.js';

it('never moves focus for a bar removed before its initial focus was due', async () => {
  const host = await fixture<HTMLElement>(html`<div><button>Outside</button></div>`);
  const outside = host.querySelector('button')!;
  outside.focus();
  const bar = document.createElement('lr-confirm-bar') as LyraConfirmBar;
  bar.setAttribute('autofocus', '');
  host.append(bar);
  bar.remove();
  await bar.updateComplete;
  await nextHostUpdateOpportunity(bar.ownerDocument);
  expect(document.activeElement === outside).to.equal(true);
});

it('keeps focus outside when a rejected decision settles after the bar was removed', async () => {
  const bar = await fixture<LyraConfirmBar>(html`<lr-confirm-bar></lr-confirm-bar>`);
  let reject!: (reason: Error) => void;
  bar.addEventListener('lr-deny-request', event => {
    event.detail.waitUntil(new Promise((_resolve, fail) => { reject = fail; }));
  });
  bar.shadowRoot!.querySelector<HTMLElement>('[part="deny-button"]')!.click();
  await bar.updateComplete;
  expect(bar.pendingAction).to.equal('deny');
  bar.remove();
  reject(new Error('offline'));
  await nextHostUpdateOpportunity(bar.ownerDocument);
  expect(bar.decision).to.equal(null);
  expect(bar.shadowRoot!.activeElement === null).to.equal(true);
});
