import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LitElement } from 'lit';
import { DisclosureMotionController } from './disclosure-motion.js';
import '../../lr-details.js';

class DisclosureMotionProbe extends LitElement {
  readonly internals = this.attachInternals();
}
customElements.define('disclosure-motion-probe', DisclosureMotionProbe);

it('waits for finite and unreadable animations, never for endless ones or a root without animations', async () => {
  const host = document.createElement('disclosure-motion-probe') as DisclosureMotionProbe;
  document.body.append(host);
  try {
    const waited: string[] = [];
    const animation = (name: string, timing: () => { iterations: number }): unknown => ({
      effect: { getComputedTiming: timing },
      get finished() { waited.push(name); return Promise.resolve(); },
    });
    const settle = (base: unknown): Promise<boolean> =>
      new DisclosureMotionController(host, host.internals, () => ({ querySelector: () => base }) as unknown as ParentNode, 'x').settle();
    expect(await settle({ getAnimations: () => [
      animation('finite', () => ({ iterations: 1 })), animation('endless', () => ({ iterations: Infinity })),
      animation('unreadable', () => { throw new Error('detached'); }),
    ] })).to.equal(true);
    expect(waited).to.deep.equal(['finite', 'unreadable']);
    expect(await settle({})).to.equal(true);
    expect(await settle(null)).to.equal(true);
    expect(waited.length).to.equal(2);
  } finally { host.remove(); }
});

it('finishes a disclosure while a decoration on its base is paused, stands still or is abandoned', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-details']>(html`<lr-details summary="Summary">Text</lr-details>`);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  const decorate = () => base.animate([{ opacity: 1 }, { opacity: 0.9 }], 60_000);
  let shown = 0;
  el.addEventListener('lr-after-show', () => { shown += 1; });
  for (const stop of [(animation: Animation) => animation.pause(), (animation: Animation) => { animation.playbackRate = 0; }]) {
    const animation = decorate();
    stop(animation);
    await el.show();
    await el.hide();
    animation.cancel();
  }
  expect(shown).to.equal(2);

  const endless = decorate();
  const pending = el.show();
  await waitUntil(() => el.open);
  await aTimeout(50);
  el.remove();
  await pending;
  expect(shown).to.equal(2);
  endless.cancel();
});
