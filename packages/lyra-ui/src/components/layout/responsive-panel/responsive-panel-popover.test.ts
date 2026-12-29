import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys, setViewport } from '@web/test-runner-commands';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { pageOverflow } from '../../../../test/scroll-lock-state.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { __setAnchoredOverlayRuntimeLoaderForTesting } from '../../../internal/anchored-overlay-runtime.js';
import '../../lr-responsive-panel.js';
import type { LyraResponsivePanel } from '../../lr-responsive-panel.js';

const view = { width: window.innerWidth, height: window.innerHeight };
afterEach(async () => {
  __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
  await resetMouse();
  if (window.innerWidth !== view.width) await setViewport(view);
});

const part = (el: LyraResponsivePanel, name: string): HTMLElement | null =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`);
const placed = (el: LyraResponsivePanel): Promise<void> => waitUntil(
  () => part(el, 'panel')!.style.left !== '' && getComputedStyle(part(el, 'panel')!).visibility === 'visible',
  'the panel was placed',
);

async function setup(attributes = '', dir = 'ltr') {
  const box = await fixture<HTMLElement>(`<div dir=${dir} style="padding: 120px 240px 300px">
    <button id="toggle">Filters</button>
    <lr-responsive-panel ${attributes} mode="overlay" shape="popover" for="toggle" placement="bottom-start" label="Filters">
      <input aria-label="Name"><button>Inside</button>
    </lr-responsive-panel>
    <button id="other">Other</button>
  </div>`);
  const panel = box.querySelector('lr-responsive-panel')!;
  const [toggle, input, other] = ['#toggle', 'input', '#other'].map((s) => box.querySelector<HTMLElement>(s)!);
  await panel.updateComplete;
  return { box, panel, toggle: toggle!, input: input!, other: other! };
}

describe('<lr-responsive-panel shape="popover">', () => {
  it('changes nothing for the other shapes', async () => {
    const el = await fixture<LyraResponsivePanel>(html`<lr-responsive-panel mode="overlay" open label="Panel">Body</lr-responsive-panel>`);
    expect(el.anchor === null).to.equal(true);
    expect([el.for, el.placement, el.distance, el.narrowShape, el.narrowBreakpoint])
      .to.deep.equal(['', 'top', 8, undefined, '40rem']);
    expect(['for', 'placement', 'distance', 'narrow-shape', 'narrow-breakpoint'].filter((name) => el.hasAttribute(name))).to.deep.equal([]);
    expect(part(el, 'panel')!.getAttribute('aria-modal')).to.equal('true');
    expect(part(el, 'backdrop') !== null && pageOverflow() === 'hidden').to.equal(true);
  });

  for (const dir of ['ltr', 'rtl']) {
    it(`is anchored, non-modal and accessible in ${dir}`, async () => {
      const { box, panel, toggle, other } = await setup('', dir);
      expect(['aria-haspopup', 'aria-expanded'].map((name) => toggle.getAttribute(name))).to.deep.equal(['dialog', 'false']);
      panel.show();
      await panel.updateComplete;
      await placed(panel);
      const surface = part(panel, 'panel')!, at = surface.getBoundingClientRect(), from = toggle.getBoundingClientRect();
      expect(at.top - from.bottom).to.be.closeTo(8, 1);
      expect(dir === 'ltr' ? at.left - from.left : at.right - from.right).to.be.closeTo(0, 1);
      expect([surface.getAttribute('role'), surface.getAttribute('aria-modal'), surface.getAttribute('aria-label')])
        .to.deep.equal(['dialog', null, 'Filters']);
      expect(part(panel, 'backdrop') !== null || pageOverflow() === 'hidden' || other.matches('[inert], [inert] *')).to.equal(false);
      expect(toggle.getAttribute('aria-expanded')).to.equal('true');
      await expect(box).to.be.accessible();
      panel.hide();
      await panel.updateComplete;
      expect(toggle.getAttribute('aria-expanded')).to.equal('false');
    });
  }

  it('closes on Escape and gives the focus back, also from a control inside', async () => {
    const { panel, toggle, input } = await setup();
    const reasons: string[] = [];
    panel.addEventListener('lr-close', (event) => reasons.push(event.detail.reason));
    for (const start of [toggle, input]) {
      await focusByKeyboard(toggle);
      panel.show();
      await panel.updateComplete;
      await placed(panel);
      expect(document.activeElement === toggle, 'opening leaves the focus alone').to.equal(true);
      if (start === input) await focusByKeyboard(input);
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => document.activeElement === toggle);
      expect(panel.open).to.equal(false);
    }
    expect(reasons).to.deep.equal(['escape', 'escape']);
  });

  it('closes on a press outside, which also reaches its target, but not on one inside or on the anchor', async () => {
    const { panel, toggle, input, other } = await setup();
    const reasons: string[] = [];
    let clicks = 0;
    panel.addEventListener('lr-close', (event) => reasons.push(event.detail.reason));
    other.addEventListener('click', () => clicks++);
    panel.show();
    await panel.updateComplete;
    await placed(panel);
    // The panel covers the buttons below its anchor.
    other.style.cssText = 'position: fixed; top: 4px; left: 4px';
    const press = async (target: Element): Promise<void> => {
      const { x, y, width, height } = target.getBoundingClientRect();
      await sendMouse({ type: 'click', position: [Math.round(x + width / 2), Math.round(y + height / 2)] });
      await panel.updateComplete;
    };
    await press(input);
    await press(toggle);
    expect([panel.open, reasons.length]).to.deep.equal([true, 0]);
    await press(other);
    expect([panel.open, clicks]).to.deep.equal([false, 1]);
    expect(reasons).to.deep.equal(['backdrop']);
  });

  it('gives an autofocus control the focus', async () => {
    const { panel, input } = await setup();
    input.setAttribute('autofocus', '');
    panel.show();
    await waitUntil(() => document.activeElement === input);
  });

  it('keeps content, focus and a clean surface through every presentation', async () => {
    const { panel, input } = await setup('narrow-shape="bottom-sheet"');
    (input as HTMLInputElement).value = 'typed';
    panel.show();
    await panel.updateComplete;
    await placed(panel);
    await focusByKeyboard(input);
    const body = part(panel, 'body');
    const steps: [string, () => unknown, string, string | null][] = [
      ['narrow viewport', () => setViewport({ width: 320, height: 600 }), 'overlay bottom-sheet', 'true'],
      ['wide viewport', () => setViewport(view), 'overlay popover', null],
      ['docked', () => { panel.mode = 'inline'; }, 'inline', null],
      ['popover again', () => { panel.mode = 'overlay'; }, 'overlay popover', null],
    ];
    for (const [name, change, className, modal] of steps) {
      await change();
      await waitUntil(() => part(panel, 'base')!.className === className, name);
      await panel.updateComplete;
      const surface = part(panel, 'panel')!;
      expect(surface.getAttribute('aria-modal'), name).to.equal(modal);
      expect(document.activeElement === input, `${name}: focus`).to.equal(true);
      expect([part(panel, 'body') === body, (input as HTMLInputElement).value], name).to.deep.equal([true, 'typed']);
      if (className === 'overlay popover') await placed(panel);
      else expect([surface.style.left, surface.style.position, surface.matches(':popover-open')], name).to.deep.equal(['', '', false]);
      expect(pageOverflow() === 'hidden', name).to.equal(modal === 'true');
    }
    await setViewport({ width: 320, height: 600 });
    await waitUntil(() => part(panel, 'base')!.className === 'overlay bottom-sheet');
    await expect(panel).to.be.accessible();
    expect(part(panel, 'panel')!.getBoundingClientRect().width).to.equal(320);
  });

  it('fits a viewport of 320 px without a narrow shape', async () => {
    await setViewport({ width: 320, height: 600 });
    const { box, panel } = await setup();
    box.style.paddingInline = '8px';
    panel.style.setProperty('--lr-responsive-panel-popover-inline-size', '40rem');
    panel.show();
    await panel.updateComplete;
    await placed(panel);
    const { left, right } = part(panel, 'panel')!.getBoundingClientRect();
    expect(left).to.be.at.least(0);
    expect(right).to.be.at.most(320);
  });

  it('is modal without an anchor and follows one that appears or is assigned', async () => {
    expectDevWarning('lr-responsive-panel:popover-anchor');
    const { box, panel, other } = await setup('for="later" open');
    const shape = (): string => part(panel, 'base')!.className;
    expect([shape(), part(panel, 'panel')!.getAttribute('aria-modal')]).to.deep.equal(['overlay fullscreen', 'true']);
    const later = Object.assign(document.createElement('button'), { id: 'later', textContent: 'Later' });
    box.prepend(later);
    await waitUntil(() => shape() === 'overlay popover');
    await placed(panel);
    expect(later.getAttribute('aria-expanded')).to.equal('true');
    panel.anchor = other;
    await panel.updateComplete;
    await placed(panel);
    await waitUntil(() => Math.abs(part(panel, 'panel')!.getBoundingClientRect().top - other.getBoundingClientRect().bottom - 8) < 1.5);
    expect(other.hasAttribute('aria-expanded')).to.equal(false);
  });

  it('stays open and keeps the focus when the application refuses to close', async () => {
    const { panel, toggle, input, other } = await setup();
    const reasons: string[] = [];
    panel.addEventListener('lr-close-request', (event) => { reasons.push(event.detail.reason); event.preventDefault(); });
    panel.show();
    await panel.updateComplete;
    await placed(panel);
    await focusByKeyboard(input);
    await sendKeys({ press: 'Escape' });
    expect([panel.open, document.activeElement === input]).to.deep.equal([true, true]);
    other.style.cssText = 'position: fixed; top: 4px; left: 4px';
    const { x, y, width, height } = other.getBoundingClientRect();
    await sendMouse({ type: 'click', position: [Math.round(x + width / 2), Math.round(y + height / 2)] });
    await panel.updateComplete;
    expect([panel.open, toggle.getAttribute('aria-expanded'), part(panel, 'panel')!.matches(':popover-open')]).to.deep.equal([true, 'true', true]);
    expect(reasons).to.deep.equal(['escape', 'backdrop']);
  });

  for (const open of [true, false]) {
    it(`hands the relationship to a new \`for\` control beside an anchor while ${open ? 'open' : 'closed'}`, async () => {
      const { box, panel, toggle, other } = await setup(open ? 'open' : '');
      panel.anchor = other;
      await panel.updateComplete;
      if (open) await placed(panel);
      const states = (...controls: Element[]): (string | null)[] => controls.map((control) => control.getAttribute('aria-expanded'));
      expect(states(toggle, other)).to.deep.equal([String(open), null]);
      const fresh = Object.assign(document.createElement('button'), { id: 'toggle', textContent: 'Fresh' });
      toggle.replaceWith(fresh);
      await waitUntil(() => fresh.getAttribute('aria-expanded') === String(open), 'a replaced control');
      expect(states(toggle)).to.deep.equal([null]);
      const sibling = Object.assign(document.createElement('button'), { textContent: 'Sibling' });
      box.prepend(sibling);
      fresh.id = '';
      sibling.id = 'toggle';
      await waitUntil(() => sibling.getAttribute('aria-expanded') === String(open), 'a moved id');
      expect(['aria-haspopup', 'aria-expanded', 'aria-controls'].filter((name) => fresh.hasAttribute(name))).to.deep.equal([]);
      expect(panel.open).to.equal(open);
    });
  }

  it('gives the focus back to a control that is shown again after the close', async () => {
    const { panel, toggle, input } = await setup();
    await focusByKeyboard(toggle);
    panel.show();
    await panel.updateComplete;
    await placed(panel);
    await focusByKeyboard(input);
    toggle.style.visibility = 'hidden';
    panel.addEventListener('lr-close', () => requestAnimationFrame(() => { toggle.style.visibility = ''; }));
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => document.activeElement === toggle);
  });

  for (const [shape, change] of [
    ['overlay popover', () => undefined],
    ['overlay bottom-sheet', () => setViewport({ width: 320, height: 600 })],
    ['inline', (panel: LyraResponsivePanel) => { panel.mode = 'inline'; }],
  ] as const) {
    it(`gives the focus to the control when nothing had it on opening (${shape})`, async () => {
      const { panel, toggle, input } = await setup('narrow-shape="bottom-sheet"');
      (document.activeElement as HTMLElement | null)?.blur();
      panel.show();
      await panel.updateComplete;
      await placed(panel);
      await focusByKeyboard(input);
      await change(panel);
      await waitUntil(() => part(panel, 'base')!.className === shape);
      if (shape === 'inline') panel.close();
      else await sendKeys({ press: 'Escape' });
      await waitUntil(() => document.activeElement === toggle);
      expect(panel.open).to.equal(false);
    });
  }

  it('stays in sight when it cannot be placed and the application refuses to close', async () => {
    __setAnchoredOverlayRuntimeLoaderForTesting(() => Promise.reject(new Error('offline')));
    const { panel } = await setup();
    let requests = 0;
    panel.addEventListener('lr-close-request', (event) => { requests++; event.preventDefault(); });
    panel.show();
    await waitUntil(() => requests === 1);
    await panel.updateComplete;
    const surface = part(panel, 'panel')!, { top, left, width, height } = surface.getBoundingClientRect();
    expect([panel.open, getComputedStyle(surface).visibility, getComputedStyle(surface).position]).to.deep.equal([true, 'visible', 'fixed']);
    expect([top, left]).to.deep.equal([0, 0]);
    expect(Math.min(width, height)).to.be.greaterThan(0);
  });

  it('returns to its place after a move and gives up the control on removal', async () => {
    const { box, panel, toggle } = await setup('open');
    await placed(panel);
    box.prepend(panel);
    await panel.updateComplete;
    await placed(panel);
    expect(part(panel, 'panel')!.matches(':popover-open')).to.equal(true);
    await focusByKeyboard(toggle);
    await sendKeys({ press: 'Escape' });
    expect(panel.open).to.equal(false);
    panel.remove();
    expect(['aria-haspopup', 'aria-expanded', 'aria-controls'].filter((name) => toggle.hasAttribute(name))).to.deep.equal([]);
  });
});
