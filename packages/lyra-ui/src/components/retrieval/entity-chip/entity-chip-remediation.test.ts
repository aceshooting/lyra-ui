import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-entity-chip.js';
import type { LyraEntityChip } from '../../lr-entity-chip.js';

for (const attribute of ['text', 'type'] as const) {
  it(`treats removed ${attribute} as absent while retaining null and allowing recovery`, async () => {
    const el = await fixture<LyraEntityChip>(html`<lr-entity-chip text="Alpha" type="person"></lr-entity-chip>`);
    el.removeAttribute(attribute);
    await el.updateComplete;
    expect(el[attribute]).to.equal(null);
    const name = () => el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label');
    expect(name()).to.equal(attribute === 'text' ? 'Untitled entity, person' : 'Alpha');
    el.setAttribute(attribute, '');
    await el.updateComplete;
    expect(el[attribute]).to.equal('');
    expect(name()).to.equal(attribute === 'text' ? 'Untitled entity, person' : 'Alpha');
    el.setAttribute(attribute, 'Beta');
    await el.updateComplete;
    expect(name()).to.equal(attribute === 'text' ? 'Beta, person' : 'Alpha, Beta');
  });
}

it('closes a keyboard-opened preview once a blank entity id disables the focused chip', async () => {
  const el = await fixture<LyraEntityChip>(html`<lr-entity-chip entity-id="e1" text="Alpha">Preview</lr-entity-chip>`);
  const base = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!;
  const popover = el.shadowRoot!.querySelector<HTMLElement>('[part="popover"]')!;
  await focusByKeyboard(base);
  await el.updateComplete;
  expect(popover.hidden, 'precondition: keyboard focus opened the preview').to.equal(false);
  el.entityId = '';
  await el.updateComplete;
  await el.updateComplete;
  expect(popover.hidden).to.equal(true);
  const wrapper = el.shadowRoot!.querySelector('.wrapper')!;
  wrapper.dispatchEvent(new Event('pointerenter'));
  await el.updateComplete;
  expect(popover.hidden, 'hover still previews an entity-less chip').to.equal(false);
  wrapper.dispatchEvent(new Event('pointerleave'));
  await waitUntil(() => popover.hidden, 'pointer leave closes the preview after its delay', { timeout: 2000 });
});

it('leaves Space unclaimed on a chip without an entity id', async () => {
  const el = await fixture<LyraEntityChip>(html`<lr-entity-chip text="Alpha"></lr-entity-chip>`);
  const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true, composed: true, cancelable: true });
  el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(event);
  expect(event.defaultPrevented).to.equal(false);
});

it('wraps a long unbroken name inside a narrow container', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="inline-size: 120px"
    ><lr-entity-chip entity-id="e1" text=${'A'.repeat(200)}></lr-entity-chip
  ></div>`);
  const chip = wrapper.querySelector<LyraEntityChip>('lr-entity-chip')!;
  await chip.updateComplete;
  const base = chip.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getBoundingClientRect().width).to.be.at.most(wrapper.getBoundingClientRect().width + 0.5);
});

it('draws a system-colour edge and a hover cue under forced colors', async function () {
  // Emulate forced colors before mounting: WebKit does not re-evaluate media rules in
  // already-adopted shadow stylesheets when the emulated preference flips later.
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) this.skip();
    const el = await fixture<LyraEntityChip>(html`<lr-entity-chip entity-id="e1" text="Alpha"></lr-entity-chip>`);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(getComputedStyle(base).borderTopColor).to.not.equal('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(base).textDecorationLine).to.equal('none');
    await hoverUntilMatched(base, 'pointer reached the chip');
    await waitUntil(() => getComputedStyle(base).textDecorationLine === 'underline', 'hovered chip is underlined');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('adds no template whitespace to white-space preserving prose', async () => {
  const wrapper = await fixture<HTMLElement>(html`<p style="white-space: pre-wrap"
    >See <lr-entity-chip entity-id="e1" text="Alpha">Preview</lr-entity-chip> here</p
  >`);
  const chip = wrapper.querySelector<LyraEntityChip>('lr-entity-chip')!;
  chip.shadowRoot!.querySelector('.wrapper')!.dispatchEvent(new Event('pointerenter'));
  await chip.updateComplete;
  expect(chip.shadowRoot!.querySelector<HTMLElement>('[part="popover"]')!.hidden).to.equal(false);
  expect(renderedTemplateWhitespace(chip, { allow: (text) => text.getRootNode() !== chip.shadowRoot })).to.deep.equal([]);
});

it('keeps the focus ring while a keyboard-focused chip is pressed under forced colors', async function () {
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) this.skip();
    const el = await fixture<LyraEntityChip>(html`<lr-entity-chip entity-id="e1" text="Alpha"></lr-entity-chip>`);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await focusByKeyboard(base);
    const focusedWidth = getComputedStyle(base).outlineWidth;
    expect(parseFloat(focusedWidth)).to.be.greaterThan(0);
    // A keyboard press is claimed by the chip, so press with the pointer on the focused chip.
    await hoverUntilMatched(base, 'the pointer reaches the focused chip');
    expect(getComputedStyle(base).outlineWidth, 'hovered').to.equal(focusedWidth);
    await sendMouse({ type: 'down' });
    try {
      await waitUntil(() => base.matches(':active'), 'the chip is pressed');
      // Pressing may move focus modality; the ring is owed only while focus stays visible.
      if (base.matches(':focus-visible')) expect(getComputedStyle(base).outlineWidth, 'pressed').to.equal(focusedWidth);
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  } finally {
    await setForcedColors('none');
  }
});
