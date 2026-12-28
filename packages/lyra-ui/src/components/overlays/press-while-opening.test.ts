import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { setReducedMotion } from '../../../test/wtr-media.js';
import { resetMouse, sendMouse } from '../../../test/wtr-mouse.js';
import '../lr-action-bar.js';
import '../lr-alert.js';
import '../lr-dialog.js';
import '../lr-drawer.js';
import '../lr-navigation-menu.js';
import '../lr-navigation-menu-item.js';
import '../lr-popover.js';
import '../lr-sheet.js';
import '../lr-toast-item.js';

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
    const sheet = await fixture<Surface>(html`<lr-sheet label="Edit" style="--lr-sheet-duration: 600s">Text</lr-sheet>`);
    void sheet.show();
    await waitUntil(() => running(sheet), 'the slide runs');
    const half = slides(sheet)[0]!;
    half.currentTime = 590_000;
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

  /** Opens a dialog and presses on the start side of `selector` in it. */
  async function pressIn(dialog: Surface, selector: string): Promise<void> {
    void dialog.show();
    await waitUntil(() => running(dialog), 'the slide runs');
    const box = dialog.querySelector(selector)!.getBoundingClientRect();
    await sendMouse({ type: 'move', position: [Math.round(box.x + 10), Math.round(box.y + 10)] });
    await sendMouse({ type: 'down' });
  }

  it('stops the slide where the press found it', async () => {
    const dialog = await fixture<Surface>(html`<lr-dialog label="Edit" style=${SLOW}>${button}</lr-dialog>`);
    let pressedAt: unknown;
    dialog.querySelector('button')!.addEventListener('pointerdown', () => { pressedAt = slides(dialog)[0]!.currentTime; });
    await pressIn(dialog, 'button');
    for (let frame = 0; frame < 3; frame += 1) await nextFrame();
    expect(slides(dialog)[0]!.currentTime).to.equal(pressedAt);
    await sendMouse({ type: 'up' });
  });

  it('stays held for a second press that comes before the slide goes on', async () => {
    const dialog = await fixture<Surface>(html`<lr-dialog label="Edit" style=${SLOW}>${button}</lr-dialog>`);
    const { setTimeout: original } = window;
    // A busy page: what waits for the next task comes only after the second press.
    window.setTimeout = ((run: () => void, delay?: number) => original(run, delay ?? 400)) as typeof window.setTimeout;
    try {
      await pressIn(dialog, 'button');
      await sendMouse({ type: 'up' });
      await sendMouse({ type: 'down' });
      // wait-reason: the slide would go on with the timer of the first release.
      await new Promise((resolve) => { original(resolve, 500); });
      expect(slides(dialog)[0]!.playState).to.equal('paused');
    } finally { window.setTimeout = original; }
    await sendMouse({ type: 'up' });
    await waitUntil(() => running(dialog), 'the slide goes on');
  });

  for (const [name, start, to] of [
    ['in an embedded page', 'button', 'iframe'],
    ['after a link was dragged', 'a', 'button'],
    ['outside the window', 'button', undefined],
    ['outside the window that began on text', 'p', undefined],
    ['in an embedded page of an inner element', 'p', 'div'],
    ['in an embedded page of a closed inner element, once the pointer is back', 'p', 'section'],
  ] as const) {
    it(`goes on soon after a release ${name}`, async () => {
      const dialog = await fixture<Surface>(html`<lr-dialog label="Edit" style=${SLOW}>
        ${button}<a href="#there" style="display:block;height:40px">A link to drag</a>
        <iframe title="Page" srcdoc="<p>Page</p>" style="width:200px;height:100px"></iframe>
        <p style="height:20px;margin:0">Text to select</p>
        <div style="width:200px;height:60px"></div><section style="width:200px;height:60px"></section>
      </lr-dialog>`);
      for (const [host, mode] of [['div', 'open'], ['section', 'closed']] as const) {
        dialog.querySelector(host)!.attachShadow({ mode }).innerHTML =
          '<iframe title="Inner page" srcdoc="<p>Page</p>" style="width:200px;height:60px;border:0"></iframe>';
      }
      await pressIn(dialog, start);
      const box = to && dialog.querySelector(to)!.getBoundingClientRect();
      const [x, y] = box ? [Math.round(box.x + 50), Math.round(box.y + 20)] : [-50, -50];
      await sendMouse({ type: 'move', position: [x, y] });
      await sendMouse({ type: 'up' });
      if (to === 'section') {
        const text = dialog.querySelector('p')!.getBoundingClientRect();
        await sendMouse({ type: 'move', position: [Math.round(text.x + 30), Math.round(text.y + 10)] });
      }
      await waitUntil(() => running(dialog), 'the slide goes on', { timeout: 1000 });
    });
  }

  it('goes on when the window loses the focus, not when a control does', async () => {
    const dialog = await fixture<Surface>(html`<lr-dialog label="Edit" style=${SLOW}>
      <input aria-label="Name" />${button}<iframe title="Page" srcdoc="<input aria-label='Other' />"></iframe>
    </lr-dialog>`);
    await pressIn(dialog, 'button');
    const input = dialog.querySelector('input')!;
    input.focus();
    input.blur();
    // wait-reason: a release would let the slide go on in a later task.
    await new Promise((resolve) => { setTimeout(resolve, 100); });
    expect(slides(dialog)[0]!.playState).to.equal('paused');
    dialog.querySelector('iframe')!.contentDocument!.querySelector('input')!.focus();
    await waitUntil(() => running(dialog), 'the slide goes on', { timeout: 1000 });
    await sendMouse({ type: 'up' });
  });

  for (const end of ['closed', 'removed']) {
    it(`leaves nothing paused in a navigation menu that is ${end} under the pointer`, async () => {
      const menu = await fixture(html`<lr-navigation-menu>
        <lr-navigation-menu-item style="--lr-navigation-menu-show-duration: 60s; --lr-navigation-menu-hide-duration: 20ms"
          >Products<div slot="panel">${button}</div></lr-navigation-menu-item>
      </lr-navigation-menu>`);
      const item = menu.querySelector('lr-navigation-menu-item')!;
      item.open = true;
      const states = (): string[] =>
        item.shadowRoot!.querySelector('[part~="panel"]')!.getAnimations().map((animation) => animation.playState);
      await waitUntil(() => states().includes('running'), 'the slide runs');
      const [slide] = item.shadowRoot!.querySelector('[part~="panel"]')!.getAnimations();
      const box = item.querySelector('button')!.getBoundingClientRect();
      await sendMouse({ type: 'move', position: [Math.round(box.x + 20), Math.round(box.y + 20)] });
      await sendMouse({ type: 'down' });
      expect(slide!.playState).to.equal('paused');
      if (end === 'closed') item.open = false;
      else item.remove();
      await waitUntil(() => slide!.playState === 'idle', 'the slide is cancelled', { timeout: 1000 });
      await sendMouse({ type: 'up' });
    });
  }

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

  /** Surfaces that a stylesheet slides in: the edge of the button that moves away, and the moving element. */
  const styled: [string, 'top' | 'bottom', string, (root: HTMLElement) => Element | null | undefined][] = [
    ['lr-toast-item', 'top', '<lr-toast-item duration="0" style="--lr-toast-show-duration: 60s">Saved <button>Undo</button></lr-toast-item>',
      (root) => root.querySelector('lr-toast-item')!.shadowRoot!.querySelector('[part="toast-item"]')],
    ['lr-action-bar', 'bottom', `<lr-action-bar open count="2" style="${SLOW}"><button>Archive</button></lr-action-bar>`,
      (root) => root.querySelector('lr-action-bar')!.shadowRoot!.querySelector('[part="toolbar"]')],
    ['lr-alert', 'top', '<lr-alert data-lr-theme-scope style="--lr-transition-fast: 60s linear"><button>Retry</button></lr-alert>',
      (root) => root.querySelector('lr-alert')!.shadowRoot!.querySelector('[part="base"]')],
  ];
  for (const [name, side, markup, moving] of styled) {
    it(`counts for the pressed button in ${name}`, async () => {
      const root = await fixture<HTMLElement>(html`<div style="padding: 60px; inline-size: 400px"></div>`);
      root.innerHTML = markup;
      // An alert that is open from the start does not slide.
      const alert = root.querySelector('lr-alert');
      await alert?.updateComplete;
      void alert?.show();
      const target = root.querySelector<HTMLElement>('button')!;
      // The slide alone: a toast also fades in.
      const slide = (): Animation[] => (moving(root)?.getAnimations() ?? [])
        .filter((one) => (one as CSSTransition).transitionProperty !== 'opacity');
      const started = (): boolean => slide().length > 0 && slide().every((one) => one.playState === 'running' && Number(one.currentTime) > 0);
      await waitUntil(started, 'the slide runs');
      let clicks = 0;
      target.addEventListener('click', () => { clicks += 1; });
      const box = target.getBoundingClientRect();
      const y = side === 'top' ? Math.ceil(box.top) + 1 : Math.floor(box.bottom) - 1;
      await sendMouse({ type: 'move', position: [Math.round(box.x + box.width / 2), y] });
      await sendMouse({ type: 'down' });
      expect(slide().map((one) => one.playState).filter((state) => state !== 'paused')).to.deep.equal([]);
      await nextFrame();
      for (const one of slide()) if (one.playState === 'running') one.finish();
      await nextFrame();
      await sendMouse({ type: 'up' });
      expect(clicks).to.equal(1);
      await waitUntil(() => slide().every((one) => one.playState !== 'paused'), 'the slide goes on after the release');
    });
  }

  it('sends lr-after-show of a toast after a slide that a press held, and holds neither another motion nor the way out', async () => {
    const root = await fixture<HTMLElement>(html`<div style="padding: 60px; inline-size: 400px"></div>`);
    root.innerHTML = '<lr-toast-item duration="0" style="--lr-toast-show-duration: 300ms; --lr-toast-hide-duration: 60s">Saved <button>Undo</button></lr-toast-item>';
    const toast = root.querySelector('lr-toast-item')!;
    await toast.updateComplete;
    const surface = toast.shadowRoot!.querySelector<HTMLElement>('[part="toast-item"]')!;
    const slide = (): Animation | undefined =>
      surface.getAnimations().find((one) => (one as CSSTransition).transitionProperty === 'transform');
    let shown = 0;
    toast.addEventListener('lr-after-show', () => { shown += 1; });
    const box = root.getBoundingClientRect();
    await sendMouse({ type: 'move', position: [Math.round(box.x + 210), Math.round(box.y + 84)] });
    await waitUntil(() => slide()?.playState === 'running', 'the slide runs');
    const other = surface.animate([{ outlineOffset: '0px' }, { outlineOffset: '1px' }], 60_000);
    await sendMouse({ type: 'down' });
    expect(slide()?.playState).to.equal('paused');
    expect(other.playState).to.equal('running');
    // wait-reason: asserting no lr-after-show fires while the press holds the slide
    await aTimeout(500);
    expect(shown, 'while the slide is held').to.equal(0);
    await sendMouse({ type: 'up' });
    await waitUntil(() => shown === 1, 'the toast reports that it is shown');
    expect(slide() === undefined).to.equal(true);
    other.cancel();

    void toast.hide();
    await waitUntil(() => slide()?.playState === 'running', 'the way out runs');
    await sendMouse({ type: 'down' });
    expect(slide()?.playState).to.equal('running');
    await sendMouse({ type: 'up' });
  });
});
