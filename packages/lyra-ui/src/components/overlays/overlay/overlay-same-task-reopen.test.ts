import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraPopover } from './popover.class.js';
import type { LyraTooltip } from './tooltip.class.js';
import '../../lr-popover.js';
import '../../lr-tooltip.js';

const NO_MOTION = '--show-duration: 0ms; --hide-duration: 0ms; --lr-transition-fast: 0ms; --lr-duration-fast: 0ms';
const activeId = (): string => document.activeElement?.id ?? '';

interface Scene<T> { root: HTMLElement; el: T; get(id: string): HTMLButtonElement }

async function scene<T extends LyraPopover | LyraTooltip>(tag: 'lr-popover' | 'lr-tooltip'): Promise<Scene<T>> {
  const parts = html`<button slot="trigger" id="trigger">Help</button><button id="inner">Learn more</button>`;
  const root = await fixture<HTMLElement>(html`<div style="position: fixed; inset-block-start: 20px; inset-inline-start: 20px">
    <button id="target">Target</button><button id="other">Other</button>
    ${tag === 'lr-popover'
      ? html`<lr-popover placement="bottom" style=${NO_MOTION}>${parts}</lr-popover>`
      : html`<lr-tooltip placement="bottom" trigger="manual" style=${NO_MOTION}>${parts}</lr-tooltip>`}
  </div>`);
  const el = root.querySelector<T>(tag)!;
  await el.updateComplete;
  return { root, el, get: (id) => root.querySelector<HTMLButtonElement>(`#${id}`)! };
}

const placed = (el: Element): HTMLElement | null =>
  el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]:not([data-hidden])');

for (const tag of ['lr-popover', 'lr-tooltip'] as const) {
  describe(`${tag} closed and opened again in one task`, () => {
    it('opens at its trigger after showAt(), and returns the focus of both openings', async () => {
      const { root, el, get } = await scene(tag);
      el.showAt({ x: 300, y: 300 }, { returnFocusTo: get('target') });
      await waitUntil(() => placed(el), 'placed at the point');
      await focusByKeyboard(get('inner'), root);
      void el.hide();
      const opened = el.show();
      expect(activeId(), 'the closed opening returns its focus').to.equal('target');
      await opened;
      expect(el.open).to.equal(true);
      const box = placed(el)!.getBoundingClientRect();
      expect(box.top, 'below the trigger').to.be.lessThan(200);
      expect(get('trigger').hasAttribute(tag === 'lr-popover' ? 'aria-expanded' : 'aria-describedby')).to.equal(true);

      await focusByKeyboard(get('inner'), root);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await el.updateComplete;
      expect(activeId(), 'the target was for one opening only').to.equal('trigger');
    });

    it('uses the target of the second showAt()', async () => {
      const { root, el, get } = await scene(tag);
      get('trigger').remove();
      await el.updateComplete;
      el.showAt({ x: 300, y: 300 }, { returnFocusTo: get('target') });
      await waitUntil(() => placed(el), 'placed at the first point');
      void el.hide();
      el.showAt({ x: 200, y: 200 }, { returnFocusTo: get('other') });
      await waitUntil(() => (placed(el)?.getBoundingClientRect().top ?? 999) < 290, 'placed at the second point');
      await focusByKeyboard(get('inner'), root);
      await el.hide();
      expect(activeId()).to.equal('other');
    });
  });
}

describe('lr-popover', () => {
  it('forgets the point also when the close leaves the focus alone or the next opening is refused', async () => {
    const { el, get } = await scene<LyraPopover>('lr-popover');
    el.showAt({ x: 300, y: 300 });
    await waitUntil(() => placed(el), 'placed at the point');
    void el.hide({ focusTrigger: false });
    el.addEventListener('lr-show', (event) => event.preventDefault(), { once: true });
    void el.show();
    expect(el.open).to.equal(false);
    await el.updateComplete;
    get('trigger').click();
    await waitUntil(() => placed(el), 'placed at the trigger');
    expect(placed(el)!.getBoundingClientRect().top).to.be.lessThan(200);
  });

  it('stays closed when a listener of a closing peer opens another popover', async () => {
    const root = await fixture<HTMLElement>(html`<div>${['a', 'b', 'c'].map((id) => html`
      <lr-popover id=${id} style=${NO_MOTION}><button slot="trigger">${id}</button>Details</lr-popover>`)}</div>`);
    const [a, b, c] = [...root.querySelectorAll<LyraPopover>('lr-popover')] as [LyraPopover, LyraPopover, LyraPopover];
    await a.show();
    a.addEventListener('lr-hide', () => {
      a.group = 'retiring';
      void c.show();
    }, { once: true });
    await b.show();
    await a.updateComplete;
    expect([a.open, b.open, c.open]).to.deep.equal([false, false, true]);
  });

  it('closes when its virtual element turns invalid before the first placement', async () => {
    const el = await fixture<LyraPopover>(html`<lr-popover style=${NO_MOTION}><p>Details</p></lr-popover>`);
    let reads = 0;
    el.virtualElement = { getBoundingClientRect: () => new DOMRect(reads++ === 0 ? 20 : NaN, 20, 10, 10) };
    await el.updateComplete;
    await el.show();
    await waitUntil(() => !el.open, 'closes instead of waiting');
    expect(reads).to.be.greaterThan(1);
  });
});

describe('lr-tooltip', () => {
  for (const [name, close, expected] of [
    ['hide()', (el) => el.hide(), 'target'],
    ['open = false', (el) => { el.open = false; }, 'target'],
    ['hide({ restoreFocus: false })', (el) => el.hide({ restoreFocus: false }), ''],
  ] as readonly [string, (el: LyraTooltip) => unknown, string][]) {
    it(`${name} on a showAt() tooltip ${expected ? 'returns the focus to the given target' : 'leaves the target alone'}`, async () => {
      const { root, el, get } = await scene<LyraTooltip>('lr-tooltip');
      el.showAt({ x: 300, y: 300 }, { returnFocusTo: get('target') });
      await waitUntil(() => placed(el), 'placed');
      await focusByKeyboard(get('inner'), root);
      void close(el);
      await el.updateComplete;
      expect(activeId() === 'target').to.equal(expected === 'target');
    });
  }

  it('keeps focus that has moved elsewhere when a showAt() tooltip closes', async () => {
    const { root, el, get } = await scene<LyraTooltip>('lr-tooltip');
    el.showAt({ x: 300, y: 300 }, { returnFocusTo: get('target') });
    await waitUntil(() => placed(el), 'placed');
    await focusByKeyboard(get('other'), root);
    await el.hide();
    expect(activeId()).to.equal('other');
  });

  it('drops a queued hover when hover no longer opens it, and keeps a queued focus that still does', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <lr-tooltip trigger="hover" show-delay="60" content="Help"><button slot="trigger">One</button></lr-tooltip>
      <lr-tooltip trigger="hover focus" show-delay="60" content="Help"><button slot="trigger">Two</button></lr-tooltip>
    </div>`);
    const [hovered, focused] = [...root.querySelectorAll<LyraTooltip>('lr-tooltip')] as [LyraTooltip, LyraTooltip];
    await focused.updateComplete;
    hovered.querySelector('button')!.dispatchEvent(new MouseEvent('mouseenter'));
    hovered.trigger = 'click';
    await focusByKeyboard(focused.querySelector('button')!, root);
    focused.trigger = 'focus';
    await waitUntil(() => focused.open, 'the focus still opens it');
    // wait-reason: pass the 60ms delay of the dropped reveal
    await aTimeout(120);
    expect(hovered.open).to.equal(false);
  });
});
