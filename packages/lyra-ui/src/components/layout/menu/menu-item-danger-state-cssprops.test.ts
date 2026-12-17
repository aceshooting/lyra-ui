import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-menu-item.js';
import '../../lr-dropdown-item.js';
import type { LyraMenuItem } from '../../lr-menu-item.js';
import '../../lr-menu.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { fixtureInMenu, MenuItemLabelForwardWrapper } from '../../../../test/menu-item-fixtures.js';

if (!customElements.get('menu-item-label-forward-wrapper')) {
  customElements.define(
    'menu-item-label-forward-wrapper',
    MenuItemLabelForwardWrapper
  );
}

describe('row chrome cssprops', () => {
  const base = (el: LyraMenuItem): HTMLElement =>
    el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  it('preserves the pre-existing computed gap and corner-radius defaults', async () => {
    const el = (await fixture(
      html`<lr-menu-item>Rename</lr-menu-item>`
    )) as LyraMenuItem;
    const chrome = getComputedStyle(base(el));

    expect(chrome.gap).to.equal('4px');
    expect(chrome.borderRadius).to.equal('8px');
    expect(getComputedStyle(el).borderRadius).to.equal('8px');
  });

  it('inherits row gap and radius overrides from an ancestor without a ::part(base) rule', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-menu-item-gap: 12px; --lr-menu-item-radius: 3px;">
        <lr-menu-item>Rename</lr-menu-item>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-menu-item') as LyraMenuItem;
    const chrome = getComputedStyle(base(el));

    expect(chrome.gap).to.equal('12px');
    expect(chrome.borderRadius).to.equal('3px');
    expect(getComputedStyle(el).borderRadius).to.equal('3px');
  });

  it('declares a non-zero transition on the base paint so hover/press ease rather than snap', async () => {
    const el = (await fixture(html`<lr-menu-item>Rename</lr-menu-item>`)) as LyraMenuItem;
    const computed = getComputedStyle(base(el));
    expect(computed.transitionDuration).to.not.equal('0s');
    expect(computed.transitionProperty).to.include('background-color');
  });
});

describe('danger-state cssprops', () => {
  const base = (el: LyraMenuItem): HTMLElement =>
    el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  it('inherits variant="danger" foreground, hover, and pressed-fill hooks through both menu-item names without retinting ordinary rows', async function () {
    this.timeout(15_000);
    const wrapper = (await fixture(html`
      <div>
        <lr-menu-item variant="danger" value="delete">Delete</lr-menu-item>
        <lr-menu-item variant="danger" value="archive">Archive</lr-menu-item>
        <lr-dropdown-item variant="danger" value="remove"
          >Remove</lr-dropdown-item
        >
        <lr-menu-item value="rename">Rename</lr-menu-item>
      </div>
    `)) as HTMLElement;
    const [destructive, variant, dropdown, ordinary] = Array.from(
      wrapper.querySelectorAll<LyraMenuItem>('lr-menu-item, lr-dropdown-item')
    );
    const destructiveBase = base(destructive!);
    const variantBase = base(variant!);
    const dropdownBase = base(dropdown!);
    const ordinaryBase = base(ordinary!);
    // `sendMouse` resolves when the synthesized command completes, not when the engine has
    // processed the resulting native pointer event -- and a late layout settle can move a row out
    // from under an already-dispatched position. Every hover below therefore lands through
    // hoverUntilMatched(), which re-reads the rect and re-dispatches until `:hover` actually
    // matches, before the painted result is polled (docs/agents/testing.md).
    const centrePoint = (rect: DOMRect): [number, number] => {
      expect(
        rect.width,
        'each danger row needs rendered geometry for pointer-state coverage'
      ).to.be.greaterThan(0);
      return [
        Math.round(rect.left + rect.width / 2),
        Math.round(rect.top + rect.height / 2),
      ];
    };

    expect(getComputedStyle(destructiveBase).color).to.equal(
      resolvedInShadow(destructive!, 'color: var(--lr-color-danger)', 'color')
    );
    expect(getComputedStyle(variantBase).color).to.equal(
      getComputedStyle(destructiveBase).color
    );

    try {
      const defaultHover = resolvedInShadow(destructive!,
        'background: var(--lr-color-danger-quiet)',
        'background-color'
      );
      const defaultActive = resolvedInShadow(destructive!,
        'background: color-mix(in oklab, var(--lr-color-danger-quiet), var(--lr-color-mix-partner) var(--lr-color-mix-active))',
        'background-color'
      );
      await hoverUntilMatched(
        destructiveBase,
        'the destructive row never reported :hover',
        centrePoint
      );
      await waitUntil(
        () =>
          getComputedStyle(destructiveBase).backgroundColor === defaultHover,
        'destructive hover paint did not settle'
      );
      expect(getComputedStyle(destructiveBase).backgroundColor).to.equal(
        defaultHover
      );
      await sendMouse({ type: 'down' });
      await waitUntil(
        () =>
          getComputedStyle(destructiveBase).backgroundColor === defaultActive,
        'destructive pressed paint did not settle'
      );
      expect(getComputedStyle(destructiveBase).backgroundColor).to.equal(
        defaultActive
      );
      await sendMouse({ type: 'up' });

      wrapper.style.setProperty('--lr-menu-item-danger-color', 'rgb(1, 2, 3)');
      wrapper.style.setProperty(
        '--lr-menu-item-danger-hover-bg',
        'rgb(4, 5, 6)'
      );
      wrapper.style.setProperty(
        '--lr-menu-item-danger-active-bg',
        'rgb(7, 8, 9)'
      );
      await waitUntil(() => getComputedStyle(destructiveBase).color === 'rgb(1, 2, 3)' && getComputedStyle(variantBase).color === 'rgb(1, 2, 3)' && getComputedStyle(dropdownBase).color === 'rgb(1, 2, 3)', 'danger ink settles after the colour transition');
      expect(getComputedStyle(destructiveBase).color).to.equal('rgb(1, 2, 3)');
      expect(getComputedStyle(variantBase).color).to.equal('rgb(1, 2, 3)');
      expect(getComputedStyle(dropdownBase).color).to.equal('rgb(1, 2, 3)');
      expect(getComputedStyle(ordinaryBase).color).to.not.equal('rgb(1, 2, 3)');
      await hoverUntilMatched(
        destructiveBase,
        'the themed destructive row never reported :hover',
        centrePoint
      );
      await waitUntil(
        () =>
          getComputedStyle(destructiveBase).backgroundColor === 'rgb(4, 5, 6)',
        'themed variant="danger" hover paint did not settle'
      );
      expect(getComputedStyle(destructiveBase).backgroundColor).to.equal(
        'rgb(4, 5, 6)'
      );

      await sendMouse({ type: 'down' });
      await waitUntil(
        () =>
          getComputedStyle(destructiveBase).backgroundColor === 'rgb(7, 8, 9)',
        'themed variant="danger" pressed paint did not settle'
      );
      expect(getComputedStyle(destructiveBase).backgroundColor).to.equal(
        'rgb(7, 8, 9)'
      );
      await sendMouse({ type: 'up' });

      await hoverUntilMatched(
        dropdownBase,
        'the dropdown danger row never reported :hover',
        centrePoint
      );
      await waitUntil(
        () => getComputedStyle(dropdownBase).backgroundColor === 'rgb(4, 5, 6)',
        'dropdown danger hover paint did not settle'
      );
      expect(getComputedStyle(dropdownBase).backgroundColor).to.equal(
        'rgb(4, 5, 6)'
      );
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(dropdownBase).backgroundColor === 'rgb(7, 8, 9)',
        'dropdown danger pressed paint did not settle'
      );
      expect(getComputedStyle(dropdownBase).backgroundColor).to.equal(
        'rgb(7, 8, 9)'
      );
      await sendMouse({ type: 'up' });

      const ordinaryResting = getComputedStyle(ordinaryBase).backgroundColor;
      await hoverUntilMatched(
        ordinaryBase,
        'the ordinary row never reported :hover',
        centrePoint
      );
      await waitUntil(
        () =>
          getComputedStyle(ordinaryBase).backgroundColor !== ordinaryResting,
        'ordinary hover paint did not settle'
      );
      const ordinaryHover = getComputedStyle(ordinaryBase).backgroundColor;
      expect(ordinaryHover).to.not.equal('rgb(4, 5, 6)');
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(ordinaryBase).backgroundColor !== ordinaryHover,
        'ordinary pressed paint did not settle'
      );
      expect(getComputedStyle(ordinaryBase).backgroundColor).to.not.equal(
        'rgb(7, 8, 9)'
      );
    } finally {
      await resetMouse();
    }
  });

  it('does not repaint a disabled or loading danger row on hover or press', async function () {
    this.timeout(15_000);
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-menu-item variant="danger" disabled>Disabled delete</lr-menu-item>
      <lr-menu-item variant="danger" loading>Pending delete</lr-menu-item>
    </div>`);
    try {
      for (const item of [
        ...wrapper.querySelectorAll('lr-menu-item'),
      ] as LyraMenuItem[]) {
        const row = base(item);
        // A hover that must change nothing cannot be polled for, and `sendMouse` resolving is not
        // the engine having processed the pointer event -- so a straight read cannot tell "the row
        // is correctly inert" from "the hover never arrived". hoverUntilMatched() proves `:hover`
        // actually matched the row (the suppression rules keep it hit-testable), and
        // settlePointer() then gives style recalc two frames before the read.
        await hoverUntilMatched(
          row,
          `the ${item.disabled ? 'disabled' : 'loading'} danger row never reported :hover`
        );
        await settlePointer();
        expect(getComputedStyle(row).backgroundColor).to.equal(
          'rgba(0, 0, 0, 0)'
        );
        await sendMouse({ type: 'down' });
        // A press that must change nothing cannot be polled for; settle first so the read is real.
        await settlePointer();
        expect(getComputedStyle(row).backgroundColor).to.equal(
          'rgba(0, 0, 0, 0)'
        );
        await sendMouse({ type: 'up' });
      }
    } finally {
      await resetMouse();
    }
  });
});

describe('active-state cssprop', () => {
  const base = (el: LyraMenuItem): HTMLElement =>
    el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  // Point callback for hoverUntilMatched(): it re-reads the rect on every attempt, so the geometry
  // guard runs against the rect the pointer is actually aimed at rather than a stale one.
  const centrePoint = (rect: DOMRect): [number, number] => {
    expect(
      rect.width,
      'row needs rendered geometry for pointer-state coverage'
    ).to.be.greaterThan(0);
    return [
      Math.round(rect.left + rect.width / 2),
      Math.round(rect.top + rect.height / 2),
    ];
  };

  it('falls back to a color-mix of the hover fill while --lr-menu-item-active-bg is unset', async function () {
    this.timeout(15_000);
    const el = (await fixture(
      html`<lr-menu-item value="rename">Rename</lr-menu-item>`
    )) as LyraMenuItem;
    const row = base(el);
    const expectedPressed = resolvedInShadow(el,
      'background: color-mix(in oklab, var(--lr-color-brand-quiet), var(--lr-color-mix-partner) var(--lr-color-mix-active))',
      'background-color'
    );
    try {
      // Land the hover before pressing: `sendMouse` resolving is not the engine having processed
      // the move, so a press dispatched straight after one can miss a row that settled elsewhere.
      await hoverUntilMatched(
        row,
        'the row never reported :hover before the press',
        centrePoint
      );
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(row).backgroundColor === expectedPressed,
        'pressed row fill never resolved to the color-mix default'
      );
      expect(getComputedStyle(row).backgroundColor).to.equal(expectedPressed);
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  it('overrides the pressed row fill through --lr-menu-item-active-bg, independently of a retuned hover fill', async function () {
    this.timeout(15_000);
    const wrapper = (await fixture(html`
      <div
        style="--lr-menu-item-hover-bg: rgb(1, 2, 3); --lr-menu-item-active-bg: rgb(4, 5, 6);"
      >
        <lr-menu-item value="rename">Rename</lr-menu-item>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-menu-item') as LyraMenuItem;
    const row = base(el);
    try {
      await hoverUntilMatched(
        row,
        'the row never reported :hover',
        centrePoint
      );
      await waitUntil(
        () => getComputedStyle(row).backgroundColor === 'rgb(1, 2, 3)',
        'hover paint did not settle'
      );
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(row).backgroundColor === 'rgb(4, 5, 6)',
        'pressed row never adopted --lr-menu-item-active-bg'
      );
      expect(getComputedStyle(row).backgroundColor).to.equal('rgb(4, 5, 6)');
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });
});

describe('checked-state cssprops', () => {
  const base = (el: LyraMenuItem): HTMLElement =>
    el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  it('paints a checked type="checkbox" row identically to an unchecked one by default', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="View">
        <lr-menu-item type="checkbox" value="wrap">Wrap text</lr-menu-item>
        <lr-menu-item type="checkbox" checked value="minimap"
          >Minimap</lr-menu-item
        >
      </div>
    `)) as HTMLElement;
    const [unchecked, checked] = Array.from(
      wrapper.querySelectorAll<LyraMenuItem>('lr-menu-item')
    );
    const uncheckedBase = base(unchecked!);
    const checkedBase = base(checked!);

    expect(getComputedStyle(checkedBase).backgroundColor).to.equal(
      getComputedStyle(uncheckedBase).backgroundColor
    );
    expect(getComputedStyle(checkedBase).backgroundColor).to.equal(
      'rgba(0, 0, 0, 0)'
    );
    expect(getComputedStyle(checkedBase).color).to.equal(
      getComputedStyle(uncheckedBase).color
    );
    expect(getComputedStyle(checkedBase).fontWeight).to.equal(
      getComputedStyle(uncheckedBase).fontWeight
    );
  });

  it('themes a checked row background, color, and font weight independently of an unchecked sibling', async () => {
    const wrapper = (await fixture(html`
      <div
        role="menu"
        aria-label="View"
        style="--lr-menu-item-checked-bg: rgb(1, 2, 3); --lr-menu-item-checked-color: rgb(4, 5, 6); --lr-menu-item-checked-font-weight: 700;"
      >
        <lr-menu-item type="checkbox" value="wrap">Wrap text</lr-menu-item>
        <lr-menu-item type="checkbox" checked value="minimap"
          >Minimap</lr-menu-item
        >
      </div>
    `)) as HTMLElement;
    const [unchecked, checked] = Array.from(
      wrapper.querySelectorAll<LyraMenuItem>('lr-menu-item')
    );
    const uncheckedBase = base(unchecked!);
    const checkedBase = base(checked!);

    expect(getComputedStyle(checkedBase).backgroundColor).to.equal(
      'rgb(1, 2, 3)'
    );
    expect(getComputedStyle(checkedBase).color).to.equal('rgb(4, 5, 6)');
    expect(getComputedStyle(checkedBase).fontWeight).to.equal('700');
    expect(getComputedStyle(uncheckedBase).backgroundColor).to.equal(
      'rgba(0, 0, 0, 0)'
    );
    expect(getComputedStyle(uncheckedBase).backgroundColor).to.not.equal(
      'rgb(1, 2, 3)'
    );
  });

  it('reacts live when checked toggles at runtime', async () => {
    // [part='base'] now eases background-color on --lr-transition-fast (row chrome cssprops
    // above), so a synchronous read right after flipping `checked` would race the transition
    // instead of observing its resting value -- zero the token on the fixture, matching
    // button.test.ts's identical `style="--lr-transition-fast: 0ms"` pattern for the same
    // race, rather than polling three separate assertions with waitUntil.
    const el = (await fixture(html`<lr-menu-item data-lr-theme-scope
      type="checkbox"
      value="wrap"
      style="--lr-transition-fast: 0ms; --lr-menu-item-checked-bg: rgb(9, 9, 9);"
      >Wrap text</lr-menu-item
    >`)) as LyraMenuItem;
    const row = base(el);
    expect(getComputedStyle(row).backgroundColor).to.equal('rgba(0, 0, 0, 0)');

    el.checked = true;
    await el.updateComplete;
    expect(getComputedStyle(row).backgroundColor).to.equal('rgb(9, 9, 9)');

    el.checked = false;
    await el.updateComplete;
    expect(getComputedStyle(row).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  });

  // Regression: a naive `:host([checked]) [part='base']` selector reaches (0,3,0) specificity,
  // out of reach of `[part='base']:hover`/`:active` at (0,2,0) -- the same trap
  // lr-tree-item's selected-row rule documents -- which would let a checked row's resting
  // background permanently defeat its own hover/press paint. The real fix uses :where() to land
  // the checked rule at the hover/active rules' own specificity, ordered before them.
  it('still shows the ordinary hover fill on a checked row', async function () {
    this.timeout(15_000);
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="View">
        <lr-menu-item type="checkbox" checked value="minimap"
          >Minimap</lr-menu-item
        >
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('lr-menu-item') as LyraMenuItem;
    const row = base(item);
    const expectedHover = resolvedInShadow(item,
      'background: var(--lr-color-brand-quiet)',
      'background-color'
    );
    const rect = row.getBoundingClientRect();
    expect(rect.width, 'the checked row needs rendered geometry').to.be.greaterThan(0);
    try {
      // Re-reads the rect and re-dispatches until `:hover` matches: the position computed above is
      // stale the moment anything settles, and `sendMouse` resolving is not the engine having
      // processed the move (docs/agents/testing.md).
      await hoverUntilMatched(row, 'the checked row never reported :hover');
      await waitUntil(
        () => getComputedStyle(row).backgroundColor === expectedHover,
        'checked row hover paint did not settle'
      );
      expect(getComputedStyle(row).backgroundColor).to.equal(expectedHover);
    } finally {
      await resetMouse();
    }
  });
});

describe('size', () => {
  const rowHeight = (el: LyraMenuItem): number =>
    (
      el.shadowRoot!.querySelector('[part="base"]') as HTMLElement
    ).getBoundingClientRect().height;

  // Every assertion below measures the RENDERED row, never the stylesheet: the ladder reaches this
  // component through custom properties declared on :host by a shared sheet, so a wrong import
  // order or a shadowed knob shows up only in the resolved box.
  it('defaults to size="m", reflected, and renders identically to that tier restated', async () => {
    const implicit = (await fixture(
      html`<lr-menu-item>Rename</lr-menu-item>`
    )) as LyraMenuItem;
    const explicit = (await fixture(
      html`<lr-menu-item size="m">Rename</lr-menu-item>`
    )) as LyraMenuItem;
    expect(implicit.size).to.equal('m');
    expect(implicit.getAttribute('size')).to.equal('m');
    expect(rowHeight(implicit)).to.equal(rowHeight(explicit));
  });

  it('grows the rendered row measurably from size="s" through "m" to "l"', async () => {
    const small = (await fixture(
      html`<lr-menu-item size="s">Rename</lr-menu-item>`
    )) as LyraMenuItem;
    const medium = (await fixture(
      html`<lr-menu-item size="m">Rename</lr-menu-item>`
    )) as LyraMenuItem;
    const large = (await fixture(
      html`<lr-menu-item size="l">Rename</lr-menu-item>`
    )) as LyraMenuItem;
    expect(rowHeight(medium)).to.be.greaterThan(rowHeight(small));
    expect(rowHeight(large)).to.be.greaterThan(rowHeight(medium));
  });

  it('accepts the small/medium/large spellings at the same heights as s/m/l', async () => {
    for (const [alias, step] of [
      ['small', 's'],
      ['medium', 'm'],
      ['large', 'l'],
    ]) {
      const aliased = (await fixture(
        html`<lr-menu-item size=${alias}>Rename</lr-menu-item>`
      )) as LyraMenuItem;
      const stepped = (await fixture(
        html`<lr-menu-item size=${step}>Rename</lr-menu-item>`
      )) as LyraMenuItem;
      expect(rowHeight(aliased), alias).to.equal(rowHeight(stepped));
    }
  });

  // WCAG 2.2 SC 2.5.8 (Target Size (Minimum)). The bottom two tiers of the shared ladder resolve
  // below 24px on their own -- a menu row is a pointer target, so it floors there instead.
  it('keeps every tier at or above the 24px pointer-target floor', async () => {
    for (const size of ['2xs', 'xs', 's', 'm', 'l', 'xl']) {
      const el = (await fixture(
        html`<lr-menu-item size=${size}>Rename</lr-menu-item>`
      )) as LyraMenuItem;
      expect(rowHeight(el), size).to.be.at.least(24);
    }
  });

  it('leaves the submenu contract untouched at a non-default tier', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item size="s" value="share" id="sized-share">
          Share
          <lr-menu slot="submenu">
            <lr-menu-item value="email">Email</lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#sized-share') as LyraMenuItem;
    await item.updateComplete;
    expect(item.hasSubmenu).to.be.true;
    expect(item.getAttribute('aria-haspopup')).to.equal('menu');
    expect(item.getAttribute('aria-expanded')).to.equal('false');
    item.openSubmenu('first');
    await item.updateComplete;
    expect(item.submenuOpen).to.be.true;
    expect(item.getAttribute('aria-expanded')).to.equal('true');
  });

  it('is accessible at the smallest and largest tiers', async () => {
    const smallest = await fixtureInMenu(
      html`<lr-menu-item size="2xs" value="rename">Rename</lr-menu-item>`
    );
    await expect(smallest).to.be.accessible();
    const largest = await fixtureInMenu(
      html`<lr-menu-item size="xl" value="rename">Rename</lr-menu-item>`
    );
    await expect(largest).to.be.accessible();
  });
});
