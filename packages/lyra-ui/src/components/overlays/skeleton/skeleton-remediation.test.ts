import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-skeleton.js';
import type { LyraSkeleton } from '../../lr-skeleton.js';

const SINK = `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`;
const sink = (): HTMLElement | null => document.querySelector<HTMLElement>(SINK);
const indicator = (el: LyraSkeleton): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="indicator"]')!;

it('mounts no live region for a skeleton whose announce was switched off, even after a reconnect', async () => {
  const el = await fixture<LyraSkeleton>(html`<lr-skeleton announce></lr-skeleton>`);
  await waitUntil(() => sink()?.textContent === 'Loading…');
  el.announce = false;
  await el.updateComplete;
  const parent = el.parentNode!;
  el.remove();
  parent.appendChild(el);
  await el.updateComplete;
  await nextFrame();
  expect(sink() === null).to.equal(true);
});

it('mounts the live region a frame before writing when announce is switched back on', async () => {
  const el = await fixture<LyraSkeleton>(html`<lr-skeleton announce label="Loading chart"></lr-skeleton>`);
  await waitUntil(() => sink()?.textContent === 'Loading chart');
  el.announce = false;
  await el.updateComplete;
  expect(sink() === null).to.equal(true);

  const textWhenMounted: string[] = [];
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node instanceof Element && node.matches(SINK)) textWhenMounted.push(node.textContent ?? '');
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  try {
    el.announce = true;
    await waitUntil(() => sink()?.textContent === 'Loading chart');
    expect(textWhenMounted).to.deep.equal(['']);
  } finally {
    observer.disconnect();
  }
});

it('restores the declared effect when its attribute is removed', async () => {
  const el = await fixture<LyraSkeleton>(html`<lr-skeleton effect="pulse"></lr-skeleton>`);
  el.removeAttribute('effect');
  await el.updateComplete;
  expect(el.effect).to.equal('none');
  expect(indicator(el).dataset['effect']).to.equal('none');
});

it('drops the static sheen band under an application reduced-motion preference', async () => {
  // The reduced-motion preference arm sets this switch to none on the scope that opts in.
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="--_lr-motion-animation: none"><lr-skeleton effect="sheen"></lr-skeleton></div>
  `);
  const computed = getComputedStyle(indicator(wrapper.querySelector('lr-skeleton')!));
  expect(computed.animationName).to.equal('none');
  expect(computed.backgroundImage).to.equal('none');
});

it('keeps the placeholder outlined under forced colors', async () => {
  const el = await fixture<LyraSkeleton>(html`<lr-skeleton></lr-skeleton>`);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    expect(getComputedStyle(indicator(el)).outlineStyle).to.equal('solid');
  } finally {
    await setForcedColors('none');
  }
});

it('drops stale async announcements on disconnect and re-homes its sink on adoption', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Skeleton realm"></iframe>`);
  const frameDoc = frame.contentDocument!;
  const el = await fixture<LyraSkeleton>(html`<lr-skeleton label="First"></lr-skeleton>`);

  // Trigger scheduleAnnouncement, then immediately disconnect and reconnect with a new label
  // before the async import resolves: only one announcement should land.
  el.announce = true;
  await el.updateComplete;
  const parent = el.parentNode!;
  el.remove();
  el.label = 'Second';
  parent.appendChild(el);
  await waitUntil(() => sink()?.textContent === 'Second');
  expect(sink()!.childElementCount).to.equal(1);

  // Adopting while connected cancels any pending announcement and moves the sink to the new doc.
  el.label = 'Stale before adopt';
  await el.updateComplete;
  Object.defineProperty(el, 'ownerDocument', { value: frameDoc, configurable: true });
  try {
    el.adoptedCallback();
    expect(sink() === null).to.equal(true);
    expect(frameDoc.querySelector(SINK) !== null).to.equal(true);
    await nextFrame();
    await nextFrame();
    expect((frameDoc.querySelector(SINK)?.textContent ?? '').includes('Stale before adopt')).to.equal(false);
  } finally {
    Reflect.deleteProperty(el, 'ownerDocument');
    el.adoptedCallback();
  }
});
