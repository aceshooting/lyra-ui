import { expect, fixture, html } from '@open-wc/testing';
import { afterFrameOrHidden, OwnerAnimationFrameWaiter, scheduleFrameOrHidden } from './owner-animation-frame.js';

describe('OwnerAnimationFrameWaiter', () => {
  it('resolves true after a frame while the host stays connected', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const waiter = new OwnerAnimationFrameWaiter(host);
    expect(await waiter.wait()).to.equal(true);
  });

  it('resolves false when the host is not connected or leaves before the frame', async () => {
    const waiter = new OwnerAnimationFrameWaiter(document.createElement('div'));
    expect(await waiter.wait()).to.equal(false);
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const pending = new OwnerAnimationFrameWaiter(host);
    const result = pending.wait();
    host.remove();
    expect(await result).to.equal(false);
  });

  it('settles every pending wait as false on cancel', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const waiter = new OwnerAnimationFrameWaiter(host);
    const results = [waiter.wait(), waiter.wait()];
    waiter.cancel();
    expect(await Promise.all(results)).to.deep.equal([false, false]);
    waiter.cancel();
  });
});


it('settles headless DOM work after queued writes and cancels work that lost its owner', async () => {
  const owner = document.implementation.createHTMLDocument('Detached content');
  const rendered = owner.createElement('p');
  owner.body.append(rendered);
  const retired = scheduleFrameOrHidden(owner, () => { rendered.textContent = 'Old'; });
  retired();
  queueMicrotask(() => { rendered.textContent = 'Replacement'; });
  await afterFrameOrHidden(owner);
  expect(rendered.textContent).to.equal('Replacement');
});

it('completes hidden-document work without a frame and can cancel the timer on disconnect', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Background content"></iframe>`);
  const owner = frame.contentDocument!;
  Object.defineProperty(owner, 'hidden', { value: true, configurable: true });
  try {
    const host = owner.createElement('p');
    owner.body.append(host);
    const waiter = new OwnerAnimationFrameWaiter(host);
    expect(await waiter.wait()).to.equal(true);
    const retiring = waiter.wait();
    host.remove();
    waiter.cancel();
    expect(await retiring).to.equal(false);
    let completed = false;
    const cancel = scheduleFrameOrHidden(owner, () => { completed = true; });
    cancel();
    await afterFrameOrHidden(owner);
    expect(completed).to.equal(false);
  } finally { Reflect.deleteProperty(owner, 'hidden'); }
});
