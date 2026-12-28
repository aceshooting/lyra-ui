import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraImageEditor } from './image-editor.class.js';
import '../../lr-image-editor.js';

function sampleDataUrl(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 12;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#3b82f6';
  ctx.fillRect(0, 0, 16, 12);
  return canvas.toDataURL();
}

function maxTransitionSeconds(element: Element): number {
  return Math.max(
    ...getComputedStyle(element)
      .transitionDuration.split(',')
      .map((entry) => {
        const value = parseFloat(entry);
        return entry.trim().endsWith('ms') ? value / 1000 : value;
      }),
  );
}

describe('<lr-image-editor> reduced motion qualification', () => {
  afterEach(async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
  });

  it('transitions action buttons by default and disables transitions under prefers-reduced-motion: reduce', async () => {
    await setReducedMotion('no-preference');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(false);

    const el = await fixture<LyraImageEditor>(
      html`<lr-image-editor .src=${sampleDataUrl()}></lr-image-editor>`,
    );
    await waitUntil(() => el.shadowRoot!.querySelector('[part="controls"] button') !== null, 'editor controls ready');
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="controls"] button')!;
    expect(maxTransitionSeconds(button)).to.be.greaterThan(0);

    await setReducedMotion('reduce');
    await nextFrame();
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
    expect(maxTransitionSeconds(button)).to.be.below(0.001);
  });
});

it('replaces the hover outline by the press outline under forced colors', async () => {
  if (!(await enterForcedColors())) return;
  try {
    const el = await fixture<LyraImageEditor>(html`<lr-image-editor .src=${sampleDataUrl()}></lr-image-editor>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="controls"] button:not(:disabled)') !== null, 'editor controls ready');
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="controls"] button:not(:disabled)')!;
    await hoverUntilMatched(button, 'the button was never hovered');
    await waitUntil(() => getComputedStyle(button).outlineStyle === 'solid', 'hover outline');
    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(button).outlineStyle === 'double', 'press outline');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});
