import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-time-input.js';
import type { LyraTimeInput } from './time-input.class.js';

// `lr-time-input`'s picker popup defaults to `position: fixed`, so a bare `overflow: auto`
// ancestor does not by itself pick up the popup's stale layout box -- only an ancestor that also
// establishes a CSS containing block for fixed positioning (transform/filter/contain/
// will-change/backdrop-filter) does. `transform: translateZ(0)` is that ancestor here, mirroring
// `select-closed-layout.test.ts`'s `position: relative` for the absolute-default select/combobox.
for (const phase of ['initial', 'closed after resize'] as const) {
  it(`keeps a ${phase} time-input popup out of the scrollable layout`, async () => {
    const container = await fixture<HTMLDivElement>(html`
      <div style="transform: translateZ(0); width: 320px; height: 200px; overflow: auto; display: flex; justify-content: end; align-items: start">
        <lr-time-input style="width: 120px; --lr-duration-fast: 0s"></lr-time-input>
      </div>
    `);
    const el = container.querySelector<LyraTimeInput>('lr-time-input')!;
    await el.updateComplete;
    if (phase === 'closed after resize') {
      await el.show();
      const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
      expect(getComputedStyle(panel).visibility).to.equal('visible');
      await el.hide();
      container.style.width = '240px';
    }
    expect(container.scrollWidth).to.equal(container.clientWidth);
  });
}

it('preserves the time-input popup close transition while removing the settled closed layout', async () => {
  const el = await fixture<LyraTimeInput>(
    html`<lr-time-input style="--show-duration: 1s; --hide-duration: 1s"></lr-time-input>`
  );
  const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
  const shown = el.show();
  await waitUntil(() => panel.getAnimations().length > 0, 'opening transition starts');
  panel.getAnimations().forEach((animation) => animation.finish());
  await shown;
  expect(getComputedStyle(panel).visibility).to.equal('visible');
  const hidden = el.hide();
  await waitUntil(() => panel.getAnimations().length > 0, 'closing transition starts');
  expect(panel.getBoundingClientRect().width).to.be.greaterThan(0);
  panel.getAnimations().forEach((animation) => animation.finish());
  await hidden;
  expect(panel.getBoundingClientRect().width).to.equal(0);
  expect(panel.hasAttribute('hidden')).to.equal(true);
});

it('honors --lr-time-input-action-inline-size and --lr-time-input-expand-button-size on action buttons', async () => {
  const wrap = await fixture<HTMLDivElement>(html`<div>
    <lr-time-input label="Default" value="09:30" with-clear></lr-time-input>
    <lr-time-input label="Shared inline" value="09:30" with-clear
      style="--lr-time-input-action-inline-size: 46px"></lr-time-input>
    <lr-time-input label="Expand size" value="09:30" with-clear
      style="--lr-time-input-action-inline-size: 44px; --lr-time-input-expand-button-size: 52px"></lr-time-input>
  </div>`);
  const [defEl, sharedEl, expandEl] = Array.from(wrap.querySelectorAll<LyraTimeInput>('lr-time-input'));
  await Promise.all([defEl!.updateComplete, sharedEl!.updateComplete, expandEl!.updateComplete]);

  // Unset regression: both actions keep the shared --lr-icon-button-size floor.
  const defClear = defEl!.shadowRoot!.querySelector<HTMLElement>('[part="clear-button"]')!;
  const defExpand = defEl!.shadowRoot!.querySelector<HTMLElement>('[part="expand-button"]')!;
  expect(getComputedStyle(defClear).minInlineSize).to.equal(getComputedStyle(defClear).minBlockSize);
  expect(getComputedStyle(defExpand).minInlineSize).to.equal(getComputedStyle(defExpand).minBlockSize);

  // --lr-time-input-action-inline-size sets inline size on both clear and expand buttons.
  const sharedClear = sharedEl!.shadowRoot!.querySelector<HTMLElement>('[part="clear-button"]')!;
  const sharedExpand = sharedEl!.shadowRoot!.querySelector<HTMLElement>('[part="expand-button"]')!;
  expect(getComputedStyle(sharedClear).minInlineSize).to.equal('46px');
  expect(getComputedStyle(sharedExpand).minInlineSize).to.equal('46px');

  // --lr-time-input-expand-button-size overrides both axes of expand-button without altering clear-button.
  const customClear = expandEl!.shadowRoot!.querySelector<HTMLElement>('[part="clear-button"]')!;
  const customExpand = expandEl!.shadowRoot!.querySelector<HTMLElement>('[part="expand-button"]')!;
  expect(getComputedStyle(customClear).minInlineSize).to.equal('44px');
  expect(getComputedStyle(customExpand).minInlineSize).to.equal('52px');
  expect(getComputedStyle(customExpand).minBlockSize).to.equal('52px');
});
