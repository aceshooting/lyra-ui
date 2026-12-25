import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { fixture, expect, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-reorder-item.js';
import '../../lr-reorder-list.js';
import type { LyraReorderItem } from './reorder-item.class.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';

describe('<lr-reorder-item>', () => {
  it('renders slotted content with role="listitem"', async () => {
    const el = await fixture<LyraReorderItem>(html`<lr-reorder-item>Row A</lr-reorder-item>`);
    expect(el.getAttribute('role')).to.equal('listitem');
    expect(el.textContent?.trim()).to.equal('Row A');
  });

  it('defaults to an empty required value and readonly false owner state', async () => {
    const el = await fixture<LyraReorderItem>(html`<lr-reorder-item>Row</lr-reorder-item>`);
    expect(el.value).to.equal('');
    expect(el.disabled).to.be.false;
    expect(el.atStart).to.be.false;
    expect(el.atEnd).to.be.false;
    expect(el.listDisabled).to.be.false;
  });

  it('correlates localized move actions with the row label and honors explicit overrides', async () => {
    const el = await fixture<LyraReorderItem>(html`<lr-reorder-item value="row">Row</lr-reorder-item>`);
    const labelledText = (button: Element): string =>
      (button.getAttribute('aria-labelledby') ?? '')
        .split(/\s+/)
        .map((id) => el.shadowRoot!.getElementById(id)?.textContent ?? '')
        .join(' ')
        .trim();
    let up = el.shadowRoot!.querySelector('[part="move-up-button"]')!;
    let down = el.shadowRoot!.querySelector('[part="move-down-button"]')!;
    expect(labelledText(up)).to.equal('Move up Row');
    expect(labelledText(down)).to.equal('Move down Row');

    el.ariaLabel = 'Account name';
    el.strings = { moveUp: 'Déplacer vers le haut', moveDown: 'Déplacer vers le bas' };
    await el.updateComplete;
    up = el.shadowRoot!.querySelector('[part="move-up-button"]')!;
    down = el.shadowRoot!.querySelector('[part="move-down-button"]')!;
    expect(labelledText(up)).to.equal('Déplacer vers le haut Account name');
    expect(labelledText(down)).to.equal('Déplacer vers le bas Account name');
  });

  it('emits lr-move-request with the correct direction on click', async () => {
    const el = await fixture<LyraReorderItem>(html`<lr-reorder-item value="row">Row</lr-reorder-item>`);
    const up = el.shadowRoot!.querySelector('[part="move-up-button"]') as HTMLButtonElement;
    const down = el.shadowRoot!.querySelector('[part="move-down-button"]') as HTMLButtonElement;

    let listener = oneEvent(el, 'lr-move-request');
    up.click();
    let event = (await listener) as CustomEvent<{ direction: string }>;
    expect(event.detail.direction).to.equal('up');

    listener = oneEvent(el, 'lr-move-request');
    down.click();
    event = (await listener) as CustomEvent<{ direction: string }>;
    expect(event.detail.direction).to.equal('down');
  });

  it('disables both buttons and never emits lr-move-request when disabled', async () => {
    const el = await fixture<LyraReorderItem>(html`<lr-reorder-item disabled>Row</lr-reorder-item>`);
    const up = el.shadowRoot!.querySelector('[part="move-up-button"]') as HTMLButtonElement;
    const down = el.shadowRoot!.querySelector('[part="move-down-button"]') as HTMLButtonElement;
    expect(up.disabled).to.be.true;
    expect(down.disabled).to.be.true;

    let emitted = false;
    el.addEventListener('lr-move-request', () => {
      emitted = true;
    });
    up.click();
    down.click();
    expect(emitted).to.be.false;
  });

  it('keeps owner state readonly and disables both actions without a stable identity', async () => {
    const el = await fixture<LyraReorderItem>(html`<lr-reorder-item>Row</lr-reorder-item>`);
    const up = el.shadowRoot!.querySelector('[part="move-up-button"]') as HTMLButtonElement;
    const down = el.shadowRoot!.querySelector('[part="move-down-button"]') as HTMLButtonElement;
    expect(up.disabled).to.be.true;
    expect(down.disabled).to.be.true;
    const descriptor = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(el),
      'atStart',
    );
    expect(typeof descriptor?.get).to.equal('function');
    expect(descriptor?.set === undefined).to.equal(true);
  });

  // A `role="listitem"` host is only ARIA-valid nested inside a `role="list"` ancestor (the
  // WAI-ARIA required-parent rule) -- <lr-reorder-item> is never used standalone in practice (it's
  // always a child of <lr-reorder-list>, which renders role="list"), so this wraps it the same way
  // <lr-tree-item>'s own accessibility test wraps in role="tree", while still asserting
  // accessibility on the item's own instance.
  it('is accessible, including when disabled', async () => {
    const wrapper = await fixture<HTMLDivElement>(
      html`<div role="list"><lr-reorder-item value="row">Row</lr-reorder-item></div>`,
    );
    const el = wrapper.querySelector('lr-reorder-item') as LyraReorderItem;
    await expect(el).to.be.accessible();

    const disabledWrapper = await fixture<HTMLDivElement>(
      html`<div role="list"><lr-reorder-item value="row" disabled>Row</lr-reorder-item></div>`,
    );
    const disabledEl = disabledWrapper.querySelector('lr-reorder-item') as LyraReorderItem;
    await expect(disabledEl).to.be.accessible();
  });

  it('renders correctly under dir="rtl"', async () => {
    const wrapper = await fixture<HTMLDivElement>(
      html`<div dir="rtl" role="list"><lr-reorder-item value="row">Row</lr-reorder-item></div>`,
    );
    const el = wrapper.querySelector('lr-reorder-item') as LyraReorderItem;
    await expect(el).to.be.accessible();
  });
});

it('contains a long reorder-item label in exact 320px LTR and RTL allocations', async () => {
  for (const direction of ['ltr', 'rtl'] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${direction} role="list" style="inline-size: 320px; max-inline-size: 100%;">
        <lr-reorder-item value=${direction}>InternationalizedReorderItemLabelWithoutAnyNaturalBreakOpportunity</lr-reorder-item>
      </div>
    `);
    const el = wrapper.querySelector('lr-reorder-item') as LyraReorderItem;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>("[part='base']")!;
    const content = el.shadowRoot!.querySelector<HTMLElement>("[part='content']")!;

    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth + 1);
    expect(el.scrollWidth).to.be.at.most(el.clientWidth + 1);
    expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
    expect(content.scrollWidth).to.be.at.most(content.clientWidth + 1);
    expect(getComputedStyle(base).direction).to.equal(direction);
  }
});

describe('move-button state cssprops', () => {
  /** The node that actually PAINTS. `[part="move-*-button"]` is the composed `<lr-icon-button>`
   *  host, which owns placement, rotation and the tokens; the background, colour, focus ring and
   *  disabled dimming all live on the native control inside it. */
  function painted(host: HTMLElement): HTMLElement {
    return host.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
  }

  /** The composed control eases its paint over --lr-transition-fast, so a synchronous read right
   *  after the pointer lands catches an intermediate blend. Poll for the exact value. */
  async function settlesOn(
    host: HTMLElement,
    property: 'background-color' | 'color',
    expected: string,
    message: string,
  ): Promise<void> {
    await waitUntil(
      () => getComputedStyle(painted(host)).getPropertyValue(property) === expected,
      `${message} (expected ${expected})`,
    );
  }

  it('keeps the pre-cssprop hover and active paint when the props are unset', async () => {
    const wrapper = await fixture<HTMLElement>(
      html`<div role="list"><lr-reorder-item value="row">Row</lr-reorder-item></div>`,
    );
    const el = wrapper.querySelector('lr-reorder-item') as LyraReorderItem;
    const up = el.shadowRoot!.querySelector<HTMLElement>('[part="move-up-button"]')!;
    expect(up.getBoundingClientRect().width, 'the move button has pointer geometry').to.be.greaterThan(0);

    try {
      await hoverUntilMatched(painted(up), 'the move button is hovered');
      await settlesOn(
        up,
        'background-color',
        resolvedInShadow(el, 'background: var(--lr-color-brand-quiet)', 'background-color'),
        'the hovered move button paints the quiet brand fill',
      );
      await settlesOn(
        up,
        'color',
        resolvedInShadow(el, 'color: var(--lr-color-brand)', 'color'),
        'the hovered move button paints the brand glyph colour',
      );

      await sendMouse({ type: 'down' });
      await waitUntil(
        () => painted(up).matches(':active'),
        'the physical pointer activates the move button',
      );
      await settlesOn(
        up,
        'background-color',
        resolvedInShadow(
          el,
          'background: color-mix(in oklab, var(--lr-color-brand-quiet), var(--lr-color-mix-partner) var(--lr-color-mix-active))',
          'background-color',
        ),
        'the pressed move button paints the stronger mix',
      );
      await settlesOn(
        up,
        'color',
        resolvedInShadow(el, 'color: var(--lr-color-brand)', 'color'),
        'the pressed move button keeps the brand glyph colour',
      );
    } finally {
      await resetMouse();
    }
  });

  it('inherits independent move-button hover and active paint from an ancestor', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div
        role="list"
        style="
          --lr-reorder-item-move-button-hover-bg: rgb(0, 51, 102);
          --lr-reorder-item-move-button-hover-color: rgb(255, 255, 255);
          --lr-reorder-item-move-button-active-bg: rgb(0, 30, 60);
          --lr-reorder-item-move-button-active-color: rgb(255, 255, 0);
        "
      >
        <lr-reorder-item value="row">Row</lr-reorder-item>
      </div>
    `);
    const el = wrapper.querySelector('lr-reorder-item') as LyraReorderItem;
    const up = el.shadowRoot!.querySelector<HTMLElement>('[part="move-up-button"]')!;
    const down = el.shadowRoot!.querySelector<HTMLElement>('[part="move-down-button"]')!;
    const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
    const contentColor = getComputedStyle(content).color;

    try {
      await hoverUntilMatched(painted(up), 'the first move button is hovered');
      await settlesOn(up, 'background-color', 'rgb(0, 51, 102)', 'the inherited hover fill applies');
      await settlesOn(up, 'color', 'rgb(255, 255, 255)', 'the inherited hover colour applies');
      expect(getComputedStyle(content).color, 'the move-button props do not recolor row content').to.equal(
        contentColor,
      );

      await hoverUntilMatched(painted(down), 'the second move button is hovered');
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => painted(down).matches(':active'),
        'the physical pointer activates the second move button',
      );
      await settlesOn(down, 'background-color', 'rgb(0, 30, 60)', 'the inherited press fill applies');
      await settlesOn(down, 'color', 'rgb(255, 255, 0)', 'the inherited press colour applies');
    } finally {
      await resetMouse();
    }
  });

  it('keeps disabled move buttons flat despite inherited state paint props', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div
        role="list"
        style="
          --lr-reorder-item-move-button-hover-bg: rgb(0, 51, 102);
          --lr-reorder-item-move-button-active-bg: rgb(0, 30, 60);
        "
      >
        <lr-reorder-item value="row" disabled>Row</lr-reorder-item>
      </div>
    `);
    const el = wrapper.querySelector('lr-reorder-item') as LyraReorderItem;
    const up = el.shadowRoot!.querySelector<HTMLElement>('[part="move-up-button"]')!;

    expect(getComputedStyle(painted(up)).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(painted(up)).color).to.equal(
      resolvedInShadow(el, 'color: var(--lr-color-text-quiet)', 'color'),
    );
    await expect(el).to.be.accessible();
  });
});

describe('ElementInternals availability', () => {
  it('does not throw when constructed in an environment without a real ElementInternals implementation', async () => {
    const original = HTMLElement.prototype.attachInternals;
    // @ts-expect-error -- simulating an environment that lacks ElementInternals entirely
    delete HTMLElement.prototype.attachInternals;
    try {
      let el: LyraReorderItem | undefined;
      expect(() => {
        el = document.createElement('lr-reorder-item') as LyraReorderItem;
      }).to.not.throw();
      document.body.append(el!);
      // Mounting drives updated()'s setCustomState() calls against the fallback ElementInternals'
      // states Set (at-start/at-end/list-disabled/pending/busy/invalid-identity) -- the fallback
      // must keep that wiring usable rather than merely swallowing the constructor error. A
      // synchronous throw inside updated() would reject this promise.
      await el!.updateComplete;
      el!.remove();
    } finally {
      HTMLElement.prototype.attachInternals = original;
    }
  });

  it('falls back to noop internals when attachInternals() throws (e.g. called a second time)', async () => {
    const original = HTMLElement.prototype.attachInternals;
    HTMLElement.prototype.attachInternals = function () {
      throw new DOMException('attachInternals already called', 'InvalidStateError');
    };
    try {
      let el: LyraReorderItem | undefined;
      expect(() => {
        el = document.createElement('lr-reorder-item') as LyraReorderItem;
      }).to.not.throw();
      document.body.append(el!);
      await el!.updateComplete;
      el!.remove();
    } finally {
      HTMLElement.prototype.attachInternals = original;
    }
  });

});

describe('focusMoveButton()', () => {
  it('moves focus to the requested enabled control and reports success', async () => {
    const el = await fixture<LyraReorderItem>(html`<lr-reorder-item value="row">Row</lr-reorder-item>`);
    expect(el.focusMoveButton('down')).to.equal(true);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('move-down-button');

    expect(el.focusMoveButton('up')).to.equal(true);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('move-up-button');
  });

  it('no-ops and returns false for a disabled control, without moving focus', async () => {
    const el = await fixture<LyraReorderItem>(html`<lr-reorder-item disabled value="row">Row</lr-reorder-item>`);
    expect(el.focusMoveButton('up')).to.equal(false);
    expect(el.focusMoveButton('down')).to.equal(false);
    expect(el.shadowRoot!.activeElement === null, 'focus stays where it was').to.equal(true);
  });

  it('respects a standalone item\'s own boundary disablement without an owning list', async () => {
    // With no owning list, `atStart`/`atEnd` stay false, so a standalone item's only disabling
    // condition is a missing/invalid identity -- exercised here via an empty value.
    const el = await fixture<LyraReorderItem>(html`<lr-reorder-item>Row</lr-reorder-item>`);
    expect(el.focusMoveButton('up')).to.equal(false);
    expect(el.focusMoveButton('down')).to.equal(false);
  });
});

describe('<lr-reorder-item> role maintenance', () => {
  it('does not rewrite an already-correct role on update and restores a removed one', async () => {
    const el = await fixture<LyraReorderItem>(html`<lr-reorder-item value="a">Row</lr-reorder-item>`);
    const observer = new MutationObserver(() => undefined);
    observer.observe(el, { attributes: true, attributeFilter: ['role'] });
    el.value = 'b';
    await el.updateComplete;
    expect(observer.takeRecords().length).to.equal(0);
    el.removeAttribute('role');
    el.value = 'c';
    await el.updateComplete;
    observer.disconnect();
    expect(el.getAttribute('role')).to.equal('listitem');
  });
});

describe('<lr-reorder-item> owner projection and content naming', () => {
  type MoveControl = HTMLElement & { disabled?: boolean };
  const moveControl = (item: LyraReorderItem, part: string): MoveControl =>
    item.shadowRoot!.querySelector(`[part="${part}"]`) as MoveControl;
  const rowName = (item: LyraReorderItem): string => {
    const ids = (moveControl(item, 'move-up-button').getAttribute('aria-labelledby') ?? '').split(/\s+/);
    return (item.shadowRoot!.getElementById(ids[1] ?? '')?.textContent ?? '').replace(/\s+/g, ' ').trim();
  };
  const invalid = (item: LyraReorderItem): boolean => item.matches(':state(invalid-identity)');

  it('marks missing and duplicate identities in a list and clears the mark once released', async () => {
    const root = await fixture(html`<div>
      <lr-reorder-list>
        <lr-reorder-item value="a">A</lr-reorder-item>
        <lr-reorder-item value="a">Duplicate</lr-reorder-item>
        <lr-reorder-item>Missing</lr-reorder-item>
      </lr-reorder-list>
      <div id="outside"></div>
    </div>`);
    const [valid, duplicate, missing] = Array.from(root.querySelectorAll<LyraReorderItem>('lr-reorder-item'));
    await waitUntil(() => valid!.atStart, 'the list projected its state');
    await Promise.all([valid!, duplicate!, missing!].map((item) => item.updateComplete));
    expect([valid!, duplicate!, missing!].map(invalid)).to.deep.equal([false, true, true]);
    expect(moveControl(duplicate!, 'move-down-button').disabled).to.equal(true);

    root.querySelector('#outside')!.append(valid!);
    await waitUntil(() => !invalid(duplicate!), 'the duplicate became the valid owner of its value');
    await valid!.updateComplete;
    expect(invalid(valid!), 'a released standalone row has no list identity to violate').to.equal(false);
    expect(moveControl(valid!, 'move-up-button').disabled).to.equal(false);
  });

  it('disables a rendered standalone row that joins a list as a duplicate', async () => {
    const root = await fixture(html`<div>
      <lr-reorder-list>
        <lr-reorder-item value="a">A</lr-reorder-item>
        <lr-reorder-item value="b">B</lr-reorder-item>
      </lr-reorder-list>
      <lr-reorder-item id="late" value="a">Late</lr-reorder-item>
    </div>`);
    const late = root.querySelector<LyraReorderItem>('#late')!;
    await late.updateComplete;
    expect(moveControl(late, 'move-up-button').disabled, 'standalone baseline').to.equal(false);
    root.querySelector('lr-reorder-list')!.append(late);
    await nextFrame();
    await late.updateComplete;
    expect(invalid(late)).to.equal(true);
    expect(['move-up-button', 'move-down-button'].map((part) => moveControl(late, part).disabled))
      .to.deep.equal([true, true]);
  });

  it('refreshes the row name when slotted content toggles aria-hidden', async () => {
    const el = await fixture<LyraReorderItem>(html`<lr-reorder-item value="a">Row <span>extra</span></lr-reorder-item>`);
    expect(rowName(el)).to.equal('Row extra');
    el.querySelector('span')!.setAttribute('aria-hidden', 'true');
    await waitUntil(() => rowName(el) === 'Row', 'aria-hidden content left the row name');
  });

  it('skips content-driven updates while locked and names the current content once unlocked', async () => {
    const el = await fixture<LyraReorderItem>(html`<lr-reorder-item value="a" locked>Row</lr-reorder-item>`);
    let requests = 0;
    const original = el.requestUpdate;
    el.requestUpdate = function (this: LyraReorderItem, ...args: Parameters<LyraReorderItem['requestUpdate']>) {
      requests += 1;
      original.apply(this, args);
    };
    try {
      el.append(' more');
      await nextFrame();
      expect(requests, 'a locked row renders no move controls to rename').to.equal(0);
    } finally {
      delete (el as { requestUpdate?: unknown }).requestUpdate;
    }
    el.locked = false;
    await el.updateComplete;
    expect(rowName(el)).to.equal('Row more');
  });
});

it('requests no move from a button clicked right after the item was disabled', async () => {
  const el = await fixture<LyraReorderItem>(html`<lr-reorder-item value="a">Alpha</lr-reorder-item>`);
  const moves: string[] = [];
  el.addEventListener('lr-move-request', (event) => { moves.push((event as CustomEvent<{ direction: string }>).detail.direction); });
  const buttons = ['up', 'down'].map((name) => el.shadowRoot!.querySelector<HTMLElement>(`[part="move-${name}-button"]`)!);
  for (const button of buttons) button.click();
  expect(moves).to.deep.equal(['up', 'down']);
  el.disabled = true;
  for (const button of buttons) button.click();
  expect(moves).to.deep.equal(['up', 'down']);
});
