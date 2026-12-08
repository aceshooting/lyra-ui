import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-popover.js';
import '../../lr-tooltip.js';
import '../../lr-dropdown.js';
import type { LyraPopover } from '../../lr-popover.js';
import type { LyraTooltip } from '../../lr-tooltip.js';

type AnchoredOverlay = LyraPopover | LyraTooltip;

it('safely removes tooltip content and recovers later text', async () => {
  const tooltip = await fixture<LyraTooltip>(html`<lr-tooltip content="Original"><button>Help</button></lr-tooltip>`);
  tooltip.removeAttribute('content');
  await tooltip.updateComplete;
  expect(tooltip.content === null).to.be.true;
  tooltip.content = '';
  await tooltip.updateComplete;
  expect(tooltip.content).to.equal('');
  tooltip.content = 'Restored';
  await tooltip.updateComplete;
  expect(tooltip.shadowRoot!.querySelector('[part~="body"]')!.textContent).to.include('Restored');
});

for (const tag of ['lr-popover', 'lr-tooltip', 'lr-dropdown']) {
  it(`defers the initial ${tag} direction lookup until it opens`, async () => {
    let directionReads = 0;
    const original = window.getComputedStyle;
    window.getComputedStyle = function (element, pseudo) {
      const style = original.call(this, element, pseudo);
      if (element.localName !== tag) return style;
      return new Proxy(style, {
        get(target, key) {
          if (key === 'direction') directionReads++;
          const value: unknown = Reflect.get(target, key, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    };
    let wrapper: HTMLDivElement;
    try {
      wrapper = await fixture<HTMLDivElement>(`<div>
        <${tag} ${tag === 'lr-tooltip' ? 'manual' : ''} placement="bottom-start" style="position: fixed; left: 240px; top: 180px; --lr-duration-base: 0ms">
          <button slot="trigger" style="inline-size: 160px">Trigger</button>
          <span style="display: block; inline-size: 64px">Details</span>
        </${tag}>
      </div>`);
    } finally {
      window.getComputedStyle = original;
    }
    expect(directionReads, 'closed overlay computed direction reads').to.equal(0);

    const overlay = wrapper.firstElementChild as AnchoredOverlay;
    const trigger = overlay.querySelector('button')!;
    const popup = overlay.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
    wrapper.style.direction = 'rtl';
    try {
      await overlay.show();
      await waitUntil(() => {
        const rect = popup.getBoundingClientRect();
        return rect.width > 0 && Math.abs(rect.right - trigger.getBoundingClientRect().right) < 2;
      }, 'the overlay opens aligned to the RTL start edge');
      wrapper.style.direction = 'ltr';
      await waitUntil(() => {
        const rect = popup.getBoundingClientRect();
        return rect.width > 0 && Math.abs(rect.left - trigger.getBoundingClientRect().left) < 2;
      }, 'the open overlay moves to the LTR start edge');
    } finally {
      await overlay.hide();
    }
  });

  for (const origin of ['host', 'ancestor']) {
    for (const alignment of ['start', 'end']) {
      it(`repositions an open ${tag} ${alignment} when ${origin} direction changes`, async () => {
        const wrapper = await fixture<HTMLDivElement>(`<div dir="ltr">
          <${tag} ${tag === 'lr-tooltip' ? 'manual' : ''} placement="bottom-${alignment}" style="position: fixed; left: 240px; top: 180px; --lr-duration-base: 0ms">
            <button slot="trigger" style="inline-size: 160px">Trigger</button>
            <span style="display: block; inline-size: 64px">Details</span>
          </${tag}>
        </div>`);
        const overlay = wrapper.firstElementChild as AnchoredOverlay;
        const trigger = overlay.querySelector('button')!;
        const popup = () => overlay.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
        const aligned = (rtl: boolean) => {
          const rect = popup().getBoundingClientRect();
          const anchor = trigger.getBoundingClientRect();
          const useRight = (alignment === 'start') === rtl;
          return !popup().hasAttribute('data-hidden') && rect.width > 0 && Math.abs((useRight ? rect.right - anchor.right : rect.left - anchor.left)) < 2;
        };
        try {
          await overlay.show();
          await waitUntil(() => aligned(false), 'the overlay initially follows LTR alignment');
          let transitions = 0;
          for (const event of ['lr-show', 'lr-hide', 'lr-after-show', 'lr-after-hide']) overlay.addEventListener(event, () => transitions++);
          const directionOwner = origin === 'host' ? overlay : wrapper;
          directionOwner.setAttribute('dir', 'rtl');
          await waitUntil(() => aligned(true), 'the open overlay follows the new RTL edge');
          directionOwner.setAttribute('dir', 'ltr');
          await waitUntil(() => aligned(false), 'the open overlay recovers its LTR edge');
          expect(overlay.open).to.be.true;
          expect(transitions).to.equal(0);
        } finally {
          await overlay.hide();
        }
      });
    }
  }
}

const popupOf = (el: Element): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
const arrowOf = (el: Element): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="arrow"]')!;
const placed = (el: Element): Promise<unknown> =>
  waitUntil(() => !popupOf(el).hasAttribute('data-hidden'), 'the popup was never placed');

describe('popover arrow geometry', () => {
  for (const placement of ['top', 'bottom', 'left', 'right'] as const) {
    it(`keeps the protruding arrow tip painted toward a ${placement} anchor`, async () => {
      const popover = await fixture<LyraPopover>(html`<lr-popover placement=${placement}
        style="position: fixed; left: 300px; top: 260px; --lr-duration-fast: 0ms">
        <button slot="trigger">Trigger</button><span>Details</span>
      </lr-popover>`);
      try {
        await popover.show();
        await placed(popover);
        await waitUntil(() => arrowOf(popover).getAttribute('part')!.split(' ').includes(`arrow-${placement}`));
        const box = popupOf(popover).getBoundingClientRect();
        const tip = arrowOf(popover).getBoundingClientRect();
        const x = tip.left + tip.width / 2;
        const y = tip.top + tip.height / 2;
        const outside: Record<typeof placement, readonly [number, number]> = {
          top: [x, box.bottom + 3],
          bottom: [x, box.top - 3],
          left: [box.right + 3, y],
          right: [box.left - 3, y],
        };
        const [px, py] = outside[placement];
        expect(popover.shadowRoot!.elementFromPoint(px, py) === arrowOf(popover), `arrow tip at ${placement}`).to.equal(true);
      } finally {
        await popover.hide();
      }
    });
  }

  it('returns a removed or unknown arrow-placement to the anchor-tracking default', async () => {
    const popover = await fixture<LyraPopover>(html`<lr-popover placement="bottom-start" arrow-placement="end"
      style="position: fixed; left: 40px; top: 40px; --lr-duration-fast: 0ms">
      <button slot="trigger" style="inline-size: 40px">i</button>
      <span style="display: block; inline-size: 240px">Details</span>
    </lr-popover>`);
    popover.removeAttribute('arrow-placement');
    expect(popover.arrowPlacement).to.equal('anchor');
    popover.arrowPlacement = 'bogus' as LyraPopover['arrowPlacement'];
    try {
      await popover.show();
      await placed(popover);
      const trigger = popover.querySelector('button')!.getBoundingClientRect();
      await waitUntil(() => {
        const tip = arrowOf(popover).getBoundingClientRect();
        return Math.abs(tip.left + tip.width / 2 - (trigger.left + trigger.width / 2)) < 2;
      }, 'the arrow did not track the anchor centre');
    } finally {
      await popover.hide();
    }
  });
});

describe('popover forElement and external anchors', () => {
  it('positions against forElement even beside a slotted trigger', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <button style="position: fixed; left: 480px; top: 300px">Far owner</button>
      <lr-popover placement="bottom" style="position: fixed; left: 20px; top: 20px; --lr-duration-fast: 0ms">
        <button slot="trigger">Trigger</button><span>Details</span>
      </lr-popover>
    </div>`);
    const far = wrapper.querySelector<HTMLButtonElement>(':scope > button')!;
    const popover = wrapper.querySelector('lr-popover')!;
    popover.forElement = far;
    await popover.updateComplete;
    try {
      await popover.show();
      await placed(popover);
      const box = popupOf(popover).getBoundingClientRect();
      const owner = far.getBoundingClientRect();
      expect(Math.abs(box.left + box.width / 2 - (owner.left + owner.width / 2))).to.be.below(2);
      expect(box.top).to.be.at.least(owner.bottom);
    } finally {
      await popover.hide();
    }
  });

  it('re-points an open popover at a new forElement in a single render', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <button id="first-owner">First</button><button id="second-owner">Second</button>
      <lr-popover style="--lr-duration-fast: 0ms"><span>Details</span></lr-popover>
    </div>`);
    const popover = wrapper.querySelector('lr-popover')!;
    popover.forElement = wrapper.querySelector<HTMLButtonElement>('#first-owner');
    await popover.updateComplete;
    try {
      await popover.show();
      await placed(popover);
      popover.forElement = wrapper.querySelector<HTMLButtonElement>('#second-owner');
      expect(await popover.updateComplete, 're-pointing scheduled a second render').to.equal(true);
      await placed(popover);
      expect(popover.open).to.equal(true);
    } finally {
      await popover.hide();
    }
  });

  it('releases a closed popover owner removed from the document', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <button>Owner</button><lr-popover><span>Details</span></lr-popover>
    </div>`);
    const owner = wrapper.querySelector('button')!;
    const popover = wrapper.querySelector('lr-popover')!;
    popover.forElement = owner;
    await popover.updateComplete;
    expect(owner.getAttribute('aria-expanded')).to.equal('false');
    owner.remove();
    await waitUntil(() => !owner.hasAttribute('aria-expanded'), 'the removed owner kept the popover ARIA');
  });

  it('leaves no host box when an anchor drives a popover without a slotted trigger', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="display: flex; gap: 12px">
      <button>Anchor</button><lr-popover trigger="manual"><span>Details</span></lr-popover>
    </div>`);
    const popover = wrapper.querySelector('lr-popover')!;
    expect(getComputedStyle(popover).display).to.not.equal('contents');
    popover.anchor = wrapper.querySelector('button');
    await popover.updateComplete;
    expect(getComputedStyle(popover).display).to.equal('contents');
    popover.anchor = null;
    await popover.updateComplete;
    expect(getComputedStyle(popover).display).to.not.equal('contents');
  });

  it('keeps a closing popover inert while it fades out', async () => {
    const popover = await fixture<LyraPopover>(html`<lr-popover style="--hide-duration: 2s; --lr-duration-fast: 2s">
      <button slot="trigger">Trigger</button><button id="inside">Inside</button>
    </lr-popover>`);
    await popover.show();
    await placed(popover);
    const closing = popover.hide({ focusTrigger: false });
    await popover.updateComplete;
    expect(popover.open).to.equal(false);
    expect(popupOf(popover).hasAttribute('hidden')).to.equal(false);
    const inside = popover.querySelector<HTMLButtonElement>('#inside')!;
    inside.focus();
    expect(document.activeElement === inside, 'a control in the fading popup took focus').to.equal(false);
    popover.remove();
    await closing;
  });

  it('tolerates throwing hover queries on popover triggers and popups', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <button id="first-hover">First</button>
      <button id="second-hover">Second</button>
      <lr-popover trigger="hover-card" style="--lr-duration-fast: 0ms"><span>Card</span></lr-popover>
    </div>`);
    const first = wrapper.querySelector<HTMLButtonElement>('#first-hover')!;
    const second = wrapper.querySelector<HTMLButtonElement>('#second-hover')!;
    const popover = wrapper.querySelector<LyraPopover>('lr-popover')!;
    const originalMatches = Element.prototype.matches;
    const throwHover = function (this: Element, selector: string): boolean {
      if (selector === ':hover') throw new DOMException('detached');
      return originalMatches.call(this, selector);
    } as Element['matches'];
    first.matches = throwHover;
    second.matches = throwHover;
    popupOf(popover).matches = throwHover;
    popover.forElement = first;
    await popover.updateComplete;
    popover.forElement = second;
    await popover.updateComplete;
    await popover.show();
    await placed(popover);
    expect(() =>
      popover.dispatchEvent(new FocusEvent('focusout', { relatedTarget: document.body, bubbles: true, composed: true })),
    ).to.not.throw();
    expect(popover.open).to.equal(false);
  });

  it('cancels pending transitions and positioning when adopted into another document', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Popover realm"></iframe>`);
    const frameDoc = frame.contentDocument!;
    const popover = await fixture<LyraPopover>(html`<lr-popover trigger="hover" show-delay="30" style="--lr-duration-fast: 0ms">
      <button slot="trigger">Trigger</button><span>Details</span>
    </lr-popover>`);
    const trigger = popover.querySelector<HTMLButtonElement>('button')!;
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    Object.defineProperty(popover, 'ownerDocument', { value: frameDoc, configurable: true });
    try {
      popover.adoptedCallback();
    } finally {
      Reflect.deleteProperty(popover, 'ownerDocument');
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 60));
    expect(popover.open, 'adoptedCallback cancelled the pending delayed show').to.equal(false);

    await popover.show();
    await placed(popover);
    const internal = popover as unknown as { cleanup?: unknown };
    expect(internal.cleanup !== undefined).to.equal(true);
    Object.defineProperty(popover, 'ownerDocument', { value: frameDoc, configurable: true });
    try {
      popover.adoptedCallback();
      expect(internal.cleanup === undefined, 'adoptedCallback invalidated active positioning').to.equal(true);
    } finally {
      Reflect.deleteProperty(popover, 'ownerDocument');
    }
    await popover.hide({ focusTrigger: false });
  });

  it('accepts null returnFocusTo in showAt to clear a previous per-call target', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <button id="target">Target</button>
      <lr-popover trigger="manual" style="--lr-duration-fast: 0ms"><button id="inside">Inside</button></lr-popover>
    </div>`);
    const target = wrapper.querySelector<HTMLButtonElement>('#target')!;
    const popover = wrapper.querySelector<LyraPopover>('lr-popover')!;
    const rect = { x: 100, y: 100, width: 10, height: 10 };
    popover.showAt(rect, { returnFocusTo: target });
    await placed(popover);
    // The published signature omits null; untyped callers still pass it to clear the target.
    popover.showAt(rect, { returnFocusTo: null as unknown as undefined });
    await placed(popover);
    await popover.hide();
    expect(document.activeElement === target).to.equal(false);
  });
});

describe('tooltip remediation', () => {
  it('keeps a Shoelace default-slot trigger visible when its content is cleared or authored empty', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-tooltip content="Save"><button>Save</button></lr-tooltip>
      <lr-tooltip content=""><button>Undo</button></lr-tooltip>
    </div>`);
    const [cleared, empty] = Array.from(wrapper.querySelectorAll('lr-tooltip'));
    const inTrigger = (tooltip: LyraTooltip): boolean =>
      tooltip.querySelector('button')!.assignedSlot?.parentElement?.getAttribute('part') === 'trigger';
    expect(inTrigger(cleared!)).to.equal(true);
    expect(inTrigger(empty!)).to.equal(true);
    cleared!.content = '';
    await cleared!.updateComplete;
    expect(inTrigger(cleared!)).to.equal(true);
    cleared!.removeAttribute('content');
    await cleared!.updateComplete;
    expect(inTrigger(cleared!)).to.equal(true);
  });

  it('keeps an actionable click tooltip open as the pointer leaves and closed as it re-enters', async () => {
    const tooltip = await fixture<LyraTooltip>(html`<lr-tooltip data-lr-theme-scope trigger="click" style="--lr-transition-fast: 0ms; --lr-duration-fast: 0ms">
      <button slot="trigger">Info</button><a href="#more">More</a>
    </lr-tooltip>`);
    await tooltip.show();
    await placed(tooltip);
    await waitUntil(() => popupOf(tooltip).getAttribute('role') === 'dialog', 'the popup never became actionable');
    popupOf(tooltip).dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: document.body }));
    await tooltip.updateComplete;
    expect(tooltip.open, 'leaving the popup closed a click tooltip').to.equal(true);
    const closing = tooltip.hide();
    popupOf(tooltip).dispatchEvent(new MouseEvent('mouseenter'));
    expect(tooltip.open, 'crossing the closing popup reopened a click tooltip').to.equal(false);
    await closing;
  });

  it('scrolls horizontally overflowing actionable content under the default arrow', async () => {
    const tooltip = await fixture<LyraTooltip>(html`<lr-tooltip data-lr-theme-scope open style="--lr-transition-fast: 0ms; --lr-duration-fast: 0ms">
      <button slot="trigger">Info</button>
      <div><a href="#more">More</a><pre style="margin: 0">${'wide '.repeat(80)}</pre></div>
    </lr-tooltip>`);
    await placed(tooltip);
    const body = tooltip.shadowRoot!.querySelector<HTMLElement>('[part~="body"]')!;
    await waitUntil(() => body.hasAttribute('data-overflowing'), 'wide content was clipped instead of scrolling');
    expect(getComputedStyle(body).overflowX).to.equal('auto');
  });

  it('draws the bubble edge under forced colors', async function () {
    try {
      await setForcedColors('active');
    } catch {
      this.skip();
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const tooltip = await fixture<LyraTooltip>(html`<lr-tooltip open placement="bottom" style="--lr-duration-fast: 0ms">
        <button slot="trigger">Info</button>Details
      </lr-tooltip>`);
      await placed(tooltip);
      expect(getComputedStyle(popupOf(tooltip)).borderTopStyle).to.equal('solid');
      expect(getComputedStyle(arrowOf(tooltip)).borderTopStyle).to.equal('solid');
    } finally {
      await setForcedColors('none');
    }
  });

  it('handles throwing hover queries and foreign relatedTarget safely when leaving an actionable tooltip', async () => {
    const tooltip = await fixture<LyraTooltip>(html`<lr-tooltip data-lr-theme-scope trigger="hover focus" hide-delay="0" style="--lr-transition-fast: 0ms; --lr-duration-fast: 0ms">
      <button slot="trigger">Info</button><a href="#more">More</a>
    </lr-tooltip>`);
    const trigger = tooltip.querySelector<HTMLButtonElement>('button')!;
    await tooltip.show();
    await placed(tooltip);
    await waitUntil(() => popupOf(tooltip).getAttribute('role') === 'dialog', 'the popup became actionable');
    const originalMatches = Element.prototype.matches;
    trigger.matches = function (this: Element, selector: string): boolean {
      if (selector === ':hover') throw new DOMException('detached');
      return originalMatches.call(this, selector);
    } as Element['matches'];
    const fakeEvent = new FocusEvent('focusout', { bubbles: true, composed: true });
    Object.defineProperty(fakeEvent, 'relatedTarget', { value: { nodeType: 1 } });
    expect(() => popupOf(tooltip).dispatchEvent(fakeEvent)).to.not.throw();
    await waitUntil(() => !tooltip.open, 'the tooltip closes cleanly without throwing');
  });
});
