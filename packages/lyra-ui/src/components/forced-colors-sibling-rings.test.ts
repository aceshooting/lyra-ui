import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LitElement } from 'lit';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { setForcedColors } from '../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../test/wtr-mouse.js';
import './lr-phone-input.js';
import './lr-video.js';

/** The part that shows the ring for a focused native control styled through a sibling selector. */
async function expectRingSurvivesPointer(control: HTMLElement, ring: HTMLElement): Promise<void> {
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    await focusByKeyboard(control);
    const read = () => [getComputedStyle(ring).outlineStyle, getComputedStyle(ring).outlineWidth];
    const focused = read();
    expect(focused[0]).to.equal('solid');
    await hoverUntilMatched(control, 'the pointer reaches the control');
    expect(read(), 'hovered').to.deep.equal(focused);
    await sendMouse({ type: 'down' });
    await waitUntil(() => control.matches(':active'), 'the control is pressed');
    if (control.matches(':focus-visible')) expect(read(), 'pressed').to.deep.equal(focused);
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
}

it('lr-phone-input keeps the country focus ring under forced-colors hover', async () => {
  const el = await fixture<LitElement>(html`<lr-phone-input label="Phone" default-country="LU" .adapter=${{
    countries: [{ code: 'LU', callingCode: '352' }, { code: 'FR', callingCode: '33' }],
    parse: (input: string) => ({ status: input ? 'invalid' : 'empty', formatted: input }),
  }}></lr-phone-input>`);
  await el.updateComplete;
  const select = el.shadowRoot!.querySelector<HTMLElement>('[part="country-select"]')!;
  await expectRingSurvivesPointer(select, el.shadowRoot!.querySelector<HTMLElement>('[part="country-trigger"]')!);
});

it('lr-video keeps the timeline focus ring under forced-colors hover', async () => {
  const el = await fixture<LitElement>(html`<lr-video style="inline-size: 30rem"></lr-video>`);
  const media = el.shadowRoot!.querySelector('video')!;
  Object.defineProperty(media, 'duration', { configurable: true, value: 100 });
  media.dispatchEvent(new Event('loadedmetadata'));
  await el.updateComplete;
  const progress = el.shadowRoot!.querySelector<HTMLElement>('[part="progress"]')!;
  await expectRingSurvivesPointer(progress, el.shadowRoot!.querySelector<HTMLElement>('[part="timeline-track"]')!);
});
