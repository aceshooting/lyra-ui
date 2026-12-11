import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-toast.js';
import type { LyraToast } from '../../lr-toast.js';

describe('lr-toast in a document without a browsing context', () => {
  it('releases its items once it leaves a viewless document', async () => {
    const region = await fixture<LyraToast>(html`<lr-toast></lr-toast>`);
    const first = await region.create({ message: 'First', duration: 0 });
    const second = await region.create({ message: 'Second', duration: 0 });
    await waitUntil(() => first.hasAttribute('data-visible') && second.hasAttribute('data-visible'), 'both visible');

    const inert = document.implementation.createHTMLDocument('inert');
    inert.body.append(region);
    expect(region.ownerDocument === inert).to.equal(true);
    expect(first.parentElement === region).to.equal(true);

    region.remove();
    await Promise.resolve();
    await Promise.resolve();

    expect(first.parentElement === null).to.equal(true);
    expect(second.parentElement === null).to.equal(true);
    expect(region.children.length).to.equal(0);
  });
});

it('coalesces a declarative burst in a document without a frame clock and retires a removed region', async () => {
  const inert = document.implementation.createHTMLDocument('notifications');
  const makeRegion = () => {
    const region = document.createElement('lr-toast');
    const items = Array.from({ length: 25 }, (_, index) => {
      const item = document.createElement('lr-toast-item');
      item.duration = 0;
      item.textContent = String(index);
      return item;
    });
    region.append(...items);
    return region;
  };
  const detached = makeRegion();
  const active = makeRegion();
  const dropped: number[] = [];
  const delivered: number[] = [];
  detached.addEventListener('lr-toast-overflow', event => dropped.push(event.detail.count));
  active.addEventListener('lr-toast-overflow', event => delivered.push(event.detail.count));
  try {
    inert.body.append(detached, active);
    detached.remove();
    await waitUntil(() => delivered.length > 0, 'active region reports its overflow');
    expect(delivered).to.deep.equal([2]);
    expect(dropped).to.deep.equal([]);
    expect(active.children.length).to.equal(23);
  } finally {
    active.remove();
    detached.remove();
  }
});

it('reports dropped notifications for a burst queued in a document without a window', async () => {
  const region = await fixture<LyraToast>(html`<lr-toast></lr-toast>`);
  const owner = document.implementation.createHTMLDocument('Notifications');
  owner.body.append(region);
  const items = Array.from({ length: 25 }, (_, index) => {
    const item = document.createElement('lr-toast-item');
    item.duration = 0;
    item.textContent = `Message ${index}`;
    return item;
  });
  const counts: number[] = [];
  region.addEventListener('lr-toast-overflow', event => counts.push(event.detail.count));
  try {
    region.append(...items);
    await waitUntil(() => counts.length > 0, 'queued overflow is reported without a paint');
    expect(counts).to.deep.equal([2]);
    expect([...region.children].slice(0, 4).map(item => item.textContent))
      .to.deep.equal(['Message 0', 'Message 1', 'Message 2', 'Message 5']);
    expect(region.querySelectorAll('[data-toast-queued]').length).to.equal(20);
  } finally { region.remove(); }
});

it('coalesces background overflow without waiting for the page to paint', async () => {
  const region = await fixture<LyraToast>(html`<lr-toast></lr-toast>`);
  const previous = Object.getOwnPropertyDescriptor(document, 'hidden');
  Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  const counts: number[] = [];
  region.addEventListener('lr-toast-overflow', event => counts.push(event.detail.count));
  try {
    const items = await Promise.all(Array.from({ length: 26 }, (_, index) =>
      region.create(`Background message ${index}`, { duration: 0 })));
    await waitUntil(() => counts.length > 0, 'background overflow reported');
    expect(counts).to.deep.equal([3]);
    expect(items.filter(item => item.isConnected).length).to.equal(23);
    expect(items[6]!.hasAttribute('data-toast-queued')).to.equal(true);
  } finally {
    if (previous) Object.defineProperty(document, 'hidden', previous);
    else Reflect.deleteProperty(document, 'hidden');
  }
});
