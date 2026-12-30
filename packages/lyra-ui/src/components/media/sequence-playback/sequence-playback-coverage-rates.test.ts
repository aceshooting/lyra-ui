import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sequencePlaybackAttachment } from '../../../internal/sequence-playback-binding.js';
import '../../lr-sequence-playback.js';
import type { LyraSequencePlayback } from '../../lr-sequence-playback.js';

function rateSelect(el: LyraSequencePlayback): HTMLSelectElement {
  return el.shadowRoot!.querySelector<HTMLSelectElement>('[part="rate"]')!;
}

function rateValues(el: LyraSequencePlayback): string[] {
  return [...rateSelect(el).options].map((option) => option.value);
}

describe('lr-sequence-playback rate choice edges', () => {
  it('falls back to the default rate choices when rates is not a list', async () => {
    const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback with-rate item-count="4"></lr-sequence-playback>`);
    el.rates = [0.25, 3];
    await el.updateComplete;
    expect(rateValues(el)).to.deep.equal(['0.25', '1', '3']);
    Reflect.set(el, 'rates', 'fast');
    await el.updateComplete;
    expect(el.rates).to.deep.equal([0.5, 1, 1.5, 2]);
    expect(rateValues(el)).to.deep.equal(['0.5', '1', '1.5', '2']);
  });

  it('announces a rate change only when the chosen rate differs from the current one', async () => {
    const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback with-rate item-count="4"></lr-sequence-playback>`);
    const rates: number[] = [];
    el.addEventListener('lr-sequence-rate', (event) => rates.push((event as CustomEvent<{ rate: number }>).detail.rate));
    const select = rateSelect(el);
    select.value = '1';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(rates).to.deep.equal([]);
    expect(el.playbackRate).to.equal(1);
    select.value = '2';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(rates).to.deep.equal([2]);
    expect(el.playbackRate).to.equal(2);
    select.value = '2';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(rates).to.deep.equal([2]);
  });

  it('ignores stale binding projections and duplicate releases without affecting a newer owner, and releases detached bindings on adopt', async () => {
    const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="4"></lr-sequence-playback>`);
    const noop = () => {};
    const commands = {
      play: noop, pause: noop, toggle: noop, next: noop, previous: noop,
      goTo: noop, seek: noop, setRate: noop,
    };
    const owner1 = sequencePlaybackAttachment(el)!.attach(commands, noop);
    owner1.project({ count: 4, index: 2, playing: true, timeMs: 0, durationMs: 0, rate: 1, seeked: false });
    expect([el.currentIndex, el.playing]).to.deep.equal([2, true]);
    owner1.release();
    expect([el.currentIndex, el.playing]).to.deep.equal([0, false]);

    // Install a fresh owner so stale calls from owner1 would visibly disturb live state if unguarded.
    let owner2Released = 0;
    const owner2 = sequencePlaybackAttachment(el)!.attach(commands, () => { owner2Released += 1; });
    owner2.project({ count: 4, index: 1, playing: true, timeMs: 0, durationMs: 0, rate: 1, seeked: false });
    expect([el.currentIndex, el.playing]).to.deep.equal([1, true]);

    let steps = 0;
    el.addEventListener('lr-sequence-step', () => { steps += 1; });
    owner1.project({ count: 4, index: 3, playing: false, timeMs: 0, durationMs: 0, rate: 1, seeked: false });
    expect([el.currentIndex, el.playing, steps]).to.deep.equal([1, true, 0]);
    owner1.release();
    expect([el.currentIndex, el.playing, owner2Released, owner2.current()]).to.deep.equal([1, true, 0, true]);
    owner2.release();

    // A detached element with an active binding releases it when adopted into another document.
    const detached = document.createElement('lr-sequence-playback') as LyraSequencePlayback;
    let released = 0;
    sequencePlaybackAttachment(detached)!.attach(commands, () => { released += 1; });
    const otherDoc = document.implementation.createHTMLDocument('other');
    otherDoc.adoptNode(detached);
    expect(released).to.equal(1);
  });

  it('removes its registered visibilitychange listener when paused while the document is hidden', async () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    const originalAddDescriptor = Object.getOwnPropertyDescriptor(document, 'addEventListener');
    const originalRemoveDescriptor = Object.getOwnPropertyDescriptor(document, 'removeEventListener');
    const originalAdd = document.addEventListener.bind(document);
    const originalRemove = document.removeEventListener.bind(document);
    const added: EventListenerOrEventListenerObject[] = [];
    const removed: EventListenerOrEventListenerObject[] = [];
    let visibility: DocumentVisibilityState = 'hidden';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    document.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
      if (type === 'visibilitychange') added.push(listener);
      originalAdd(type, listener, options);
    }) as typeof document.addEventListener;
    document.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => {
      if (type === 'visibilitychange') removed.push(listener);
      originalRemove(type, listener, options);
    }) as typeof document.removeEventListener;
    try {
      const el = await fixture<LyraSequencePlayback>(html`<lr-sequence-playback item-count="4" interval-ms="50"></lr-sequence-playback>`);
      el.play();
      await waitUntil(() => added.length === 1, 'hidden playback never registered visibilitychange resume');
      expect([el.playing, el.currentIndex, removed.length]).to.deep.equal([true, 0, 0]);
      el.pause();
      expect(removed.length).to.equal(1);
      expect(removed[0] === added[0]).to.equal(true);
      visibility = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
      expect([el.playing, el.currentIndex]).to.deep.equal([false, 0]);
    } finally {
      if (originalAddDescriptor) Object.defineProperty(document, 'addEventListener', originalAddDescriptor);
      else Reflect.deleteProperty(document, 'addEventListener');
      if (originalRemoveDescriptor) Object.defineProperty(document, 'removeEventListener', originalRemoveDescriptor);
      else Reflect.deleteProperty(document, 'removeEventListener');
      if (originalDescriptor) Object.defineProperty(document, 'visibilityState', originalDescriptor);
      else Reflect.deleteProperty(document, 'visibilityState');
    }
  });
});
