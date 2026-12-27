import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { setReducedMotion } from '../../../test/wtr-media.js';
import { resetMouse, sendMouse } from '../../../test/wtr-mouse.js';
import '../lr-dialog.js';
import '../lr-drawer.js';
import '../lr-popover.js';
import '../lr-sheet.js';

type Surface = HTMLElement & { show(): Promise<void>; open: boolean };

const SLOW = '--lr-duration-base: 60s; --lr-duration-fast: 60s';
const button = html`<button style="width:120px;height:40px">Save</button>`;

/** The side of the button that the slide moves away from a still pointer. */
const cases: [string, 'top' | 'left' | 'right', TemplateResult][] = [
  ['lr-dialog', 'top', html`<lr-dialog label="Edit" style=${SLOW}>${button}</lr-dialog>`],
  ['lr-drawer at the end', 'right', html`<lr-drawer label="Edit" placement="end" style=${SLOW}>${button}</lr-drawer>`],
  ['lr-drawer at the start', 'left', html`<lr-drawer label="Edit" placement="start" style=${SLOW}>${button}</lr-drawer>`],
  ['lr-popover', 'top', html`<lr-popover style=${SLOW}><button slot="trigger">Open</button>${button}</lr-popover>`],
];

const slides = (surface: Surface): Animation[] =>
  surface.shadowRoot!.querySelector('[part~="panel"], [part~="popup"]')?.getAnimations() ?? [];

const running = (surface: Surface): boolean =>
  slides(surface).some((slide) => slide.playState === 'running' && Number(slide.currentTime) > 0);

/** Ends the slide and the fade of the backdrop. */
const finishAll = (surface: Surface): void => {
  for (const element of surface.shadowRoot!.querySelectorAll('[part]')) {
    for (const animation of element.getAnimations()) animation.finish();
  }
};

/** What a slow press sees: the slide reaches its end, unless it waits for the release. */
async function letSlideEnd(surface: Surface): Promise<void> {
  await nextFrame();
  for (const slide of slides(surface)) if (slide.playState === 'running') slide.finish();
  await nextFrame();
}

describe('a press while an overlay slides in', () => {
  beforeEach(() => setReducedMotion('no-preference'));
  afterEach(() => resetMouse());

  for (const [name, side, template] of cases) {
    it(`counts for the pressed button in ${name}`, async () => {
      const surface = await fixture<Surface>(template);
      const target = surface.querySelector<HTMLButtonElement>('button:not([slot])')!;
      let clicks = 0;
      let shown = 0;
      target.addEventListener('click', () => { clicks += 1; });
      surface.addEventListener('lr-after-show', () => { shown += 1; });
      void surface.show();
      await waitUntil(() => running(surface), 'the slide runs');
      const box = target.getBoundingClientRect();
      const position: [number, number] = [box.x + box.width / 2, box.y + box.height / 2];
      if (side === 'top') position[1] = box.top + 2;
      if (side === 'left') position[0] = box.left + 2;
      if (side === 'right') position[0] = box.right - 2;
      await sendMouse({ type: 'move', position: position.map(Math.round) as [number, number] });
      await sendMouse({ type: 'down' });
      await letSlideEnd(surface);
      await sendMouse({ type: 'up' });
      expect(clicks).to.equal(1);
      await waitUntil(() => running(surface), 'the slide goes on after the release');
      finishAll(surface);
      await waitUntil(() => shown === 1, 'the overlay reports that it is open');
    });
  }

  it('does not hold the slide of lr-sheet for a drag of its handle', async () => {
    const sheet = await fixture<Surface>(html`<lr-sheet label="Edit" style="--lr-sheet-duration: 60s">Text</lr-sheet>`);
    void sheet.show();
    await waitUntil(() => running(sheet), 'the slide runs');
    const half = slides(sheet)[0]!;
    half.currentTime = 59_000;
    await nextFrame();
    const handle = sheet.shadowRoot!.querySelector<HTMLElement>('[part~="handle"]')!.getBoundingClientRect();
    await sendMouse({ type: 'move', position: [Math.round(handle.x + handle.width / 2), Math.round(handle.y + handle.height / 2)] });
    await sendMouse({ type: 'down' });
    expect(sheet.hasAttribute('data-dragging')).to.equal(true);
    expect(half.playState).to.equal('running');
    await sendMouse({ type: 'up' });
  });

  it('goes on without a release that is never reported', async () => {
    const dialog = await fixture<Surface>(html`<lr-dialog label="Edit" style=${SLOW}>${button}</lr-dialog>`);
    void dialog.show();
    await waitUntil(() => running(dialog), 'the slide runs');
    const box = dialog.querySelector('button')!.getBoundingClientRect();
    await sendMouse({ type: 'move', position: [Math.round(box.x + 20), Math.round(box.y + 20)] });
    await sendMouse({ type: 'down' });
    expect(slides(dialog).map((slide) => slide.playState)).to.deep.equal(['paused']);
    await waitUntil(() => running(dialog), 'the slide goes on', { timeout: 4000 });
    await sendMouse({ type: 'up' });
  });

  it('closes while the pointer is still down', async () => {
    const dialog = await fixture<Surface>(html`<lr-dialog label="Edit" style=${SLOW}>${button}</lr-dialog>`);
    void dialog.show();
    await waitUntil(() => running(dialog), 'the slide runs');
    const box = dialog.querySelector('button')!.getBoundingClientRect();
    await sendMouse({ type: 'move', position: [Math.round(box.x + 20), Math.round(box.y + 20)] });
    await sendMouse({ type: 'down' });
    let hidden = 0;
    dialog.addEventListener('lr-after-hide', () => { hidden += 1; });
    dialog.open = false;
    await waitUntil(() => running(dialog), 'the closing slide runs');
    finishAll(dialog);
    await waitUntil(() => hidden === 1, 'the dialog reports that it is closed');
    await sendMouse({ type: 'up' });
    expect(slides(dialog).length).to.equal(0);
  });
});
