import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-alert.js';
import '../../lr-toast.js';
import type { LyraToast } from '../../lr-toast.js';
import type { LyraAlert } from './alert.class.js';

it('settles a toast removed before activation without announcing a stale show', async () => {
  const el = await fixture<LyraAlert>(html`<lr-alert data-lr-theme-scope style="--lr-transition-fast:0ms;--lr-transition-medium:0ms">Notice</lr-alert>`);
  let shows = 0;
  let settled = false;
  el.addEventListener('lr-show', () => { shows += 1; });
  const completion = el.toast().then(() => { settled = true; });
  el.remove();
  await waitUntil(() => settled, 'removed pending toast did not settle');
  await completion;
  // wait-reason: asserting that no stale lr-show is announced
  await aTimeout(30);
  expect(shows).to.equal(0);
  expect(el.open).to.equal(false);
});

it('retires a toast activation when the alert moves directly outside its owning region', async () => {
  const el = await fixture<LyraAlert>(html`<lr-alert data-lr-theme-scope style="--lr-transition-fast:0ms;--lr-transition-medium:0ms">Notice</lr-alert>`);
  const destination = await fixture<HTMLDivElement>(html`<div></div>`);
  let shows = 0;
  let settled = false;
  el.addEventListener('lr-show', () => { shows += 1; });
  const completion = el.toast().then(() => { settled = true; });
  destination.append(el);
  await waitUntil(() => settled, 'reparented pending toast did not settle');
  await completion;
  // wait-reason: asserting that no stale lr-show is announced
  await aTimeout(30);
  expect(el.parentElement === destination).to.equal(true);
  expect(shows).to.equal(0);
  expect(el.open).to.equal(false);
});

it('can toast the same alert after an early cancelled activation without losing hide completion', async () => {
  const el = await fixture<LyraAlert>(html`<lr-alert data-lr-theme-scope style="--lr-transition-fast:0ms;--lr-transition-medium:0ms">Notice</lr-alert>`);
  const first = el.toast();
  el.remove();
  await first;
  const shown = oneEvent(el, 'lr-after-show');
  const second = el.toast();
  await shown;
  expect(el.open).to.equal(true);
  const hidden = oneEvent(el, 'lr-after-hide');
  await el.hide();
  await hidden;
  await second;
  expect(el.open).to.equal(false);
  expect(el.isConnected).to.equal(false);
});

it('ignores descendant lr-after-hide events while toasted and settles on its own hide', async () => {
  const el = await fixture<LyraAlert>(
    html`<lr-alert data-lr-theme-scope style="--lr-duration-fast:0ms;--lr-transition-fast:0ms;--lr-transition-medium:0ms"><span id="child">Notice</span></lr-alert>`,
  );
  const child = el.querySelector<HTMLElement>('#child')!;
  let settled = false;
  try {
    const shown = oneEvent(el, 'lr-after-show');
    const completion = el.toast().then(() => { settled = true; });
    await shown;
    expect(el.open).to.equal(true);

    child.dispatchEvent(new CustomEvent('lr-after-hide', { bubbles: true, composed: true }));
    await Promise.resolve();
    await el.updateComplete;
    expect(settled, 'descendant lr-after-hide does not settle toast()').to.equal(false);
    expect(el.open).to.equal(true);
    expect(el.isConnected).to.equal(true);

    const hidden = oneEvent(el, 'lr-after-hide');
    await el.hide();
    await hidden;
    await completion;
    expect(settled).to.equal(true);
    expect(el.open).to.equal(false);
    expect(el.isConnected).to.equal(false);
  } finally {
    el.remove();
  }
});

describe('move to another toast region', () => {
  it('shows and settles an alert moved before its first activation', async () => {
    const region = await fixture<LyraToast>(html`<lr-toast placement="bottom-start"></lr-toast>`);
    const el = await fixture<LyraAlert>(html`<lr-alert data-lr-theme-scope style="--lr-transition-fast:0ms;--lr-transition-medium:0ms">Notice</lr-alert>`);
    let shows = 0;
    el.addEventListener('lr-show', () => { shows += 1; });
    const shown = oneEvent(el, 'lr-after-show');
    const completion = el.toast();
    expect(el.parentElement === region).to.equal(false);
    region.append(el);
    await shown;
    expect(el.parentElement === region).to.equal(true);
    expect(shows).to.equal(1);
    await el.hide();
    await completion;
    expect(el.isConnected).to.equal(false);
  });

  it('restarts the countdown of an open alert that waited in a full region', async () => {
    const region = await fixture<LyraToast>(html`<lr-toast placement="bottom-start"></lr-toast>`);
    const items = [];
    for (let index = 0; index < 3; index += 1) items.push(await region.create(`Item ${index}`, { duration: 0 }));
    const el = await fixture<LyraAlert>(html`<lr-alert duration="400" data-lr-theme-scope style="--lr-transition-fast:0ms;--lr-transition-medium:0ms">Notice</lr-alert>`);
    const shown = oneEvent(el, 'lr-after-show');
    let settled = false;
    const completion = el.toast().then(() => { settled = true; });
    await shown;
    region.append(el);
    expect(el.hasAttribute('data-toast-queued')).to.equal(true);
    // wait-reason: exceed the duration while the alert is queued
    await aTimeout(500);
    expect(settled).to.equal(false);
    items[0]!.remove();
    await waitUntil(() => settled, 'the promoted alert never timed out', { timeout: 3000 });
    await completion;
  });

  it('does not reopen a closing activated toast when moved to another region and defers hiding while queued behind a full region', async () => {
    // 1. Moving an already-activated closing alert into a second region resumes close without re-emitting lr-show (L608).
    const region1 = await fixture<LyraToast>(html`<lr-toast placement="bottom-start"></lr-toast>`);
    const closingAlert = await fixture<LyraAlert>(
      html`<lr-alert data-lr-theme-scope style="--lr-transition-fast:80ms;--lr-transition-medium:80ms">Notice</lr-alert>`,
    );
    let shows = 0;
    closingAlert.addEventListener('lr-show', () => { shows += 1; });
    const shown1 = oneEvent(closingAlert, 'lr-after-show');
    const done1 = closingAlert.toast();
    await shown1;
    const hiding = closingAlert.hide();
    region1.append(closingAlert);
    await hiding;
    await done1;
    expect(shows).to.equal(1);
    expect(closingAlert.open).to.equal(false);
    expect(closingAlert.isConnected).to.equal(false);

    // 2. Calling hide() on a toasted alert queued in a full region defers transition until promoted (L684).
    const fullRegion = await fixture<LyraToast>(html`<lr-toast placement="bottom-start"></lr-toast>`);
    const fillers = [];
    for (let index = 0; index < 3; index += 1) fillers.push(await fullRegion.create(`Filler ${index}`, { duration: 0 }));
    const queuedAlert = await fixture<LyraAlert>(
      html`<lr-alert data-lr-theme-scope style="--lr-transition-fast:40ms;--lr-transition-medium:40ms">Queued</lr-alert>`,
    );
    let afterHides = 0;
    queuedAlert.addEventListener('lr-after-hide', () => { afterHides += 1; });
    const shown2 = oneEvent(queuedAlert, 'lr-after-show');
    const done2 = queuedAlert.toast();
    await shown2;
    fullRegion.append(queuedAlert);
    expect(queuedAlert.hasAttribute('data-toast-queued')).to.equal(true);
    void queuedAlert.hide();
    await queuedAlert.updateComplete;
    await aTimeout(80);
    expect(afterHides).to.equal(0);
    expect(queuedAlert.hasAttribute('data-alert-hiding')).to.equal(false);
    expect(queuedAlert.isConnected).to.equal(true);
    fillers[0]!.remove();
    await done2;
    expect(afterHides).to.equal(1);
  });
});
