import { expectLabelInName } from '../../../../test/reviewed-labels.js';
import {
  fixture,
  expect,
  html,
  nextFrame,
  oneEvent,
  waitUntil,
} from '@open-wc/testing';
import '../../lr-menu-item.js';
import '../../lr-dropdown-item.js';
import type { LyraMenuItem } from '../../lr-menu-item.js';
import '../../lr-menu.js';
import type { MenuFocusTarget } from '../../lr-menu.js';
import type { LyraMenu } from '../../lr-menu.js';
import {
  hoverUntilMatched,
  resetMouse,
  sendMouse,
  settlePointer,
} from '../../../../test/wtr-mouse.js';

// role="menuitem" requires a role="menu"/"menubar"/"group" ancestor to
// satisfy axe's aria-required-parent rule -- <lr-menu> normally supplies
// that; a plain wrapper stands in for it here since this file tests
// <lr-menu-item> in isolation, mirroring lr-conversation-item's
// identical fixtureInListbox helper for its own role="option".
async function fixtureInMenu(
  item: import('lit').TemplateResult
): Promise<LyraMenuItem> {
  const wrapper = (await fixture(
    html`<div role="menu" aria-label="Actions">${item}</div>`
  )) as HTMLElement;
  return wrapper.querySelector('lr-menu-item') as LyraMenuItem;
}

async function fixtureInOwnedMenu(
  item: import('lit').TemplateResult
): Promise<{ menu: LyraMenu; item: LyraMenuItem }> {
  const menu = await fixture<LyraMenu>(
    html`<lr-menu label="Actions">${item}</lr-menu>`
  );
  return { menu, item: menu.querySelector('lr-menu-item') as LyraMenuItem };
}

class MenuItemLabelForwardWrapper extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <div role="menu" aria-label="Actions">
        <lr-menu-item id="item" value="share">
          <slot>Forwarded fallback</slot>
          <lr-menu id="panel" slot="submenu">
            <lr-menu-item value="email">Email</lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </div>
    `;
  }
}
if (!customElements.get('menu-item-label-forward-wrapper')) {
  customElements.define(
    'menu-item-label-forward-wrapper',
    MenuItemLabelForwardWrapper
  );
}

it('updates live host and submenu names without rendering unchanged row content', async () => {
  const el = await fixtureInMenu(html`<lr-menu-item>
    <span id="live-label">Before</span>
    <lr-menu slot="submenu"><lr-menu-item>Child</lr-menu-item></lr-menu>
  </lr-menu-item>`);
  const panel = el.querySelector<LyraMenu>('lr-menu')!;
  const label = el.querySelector<HTMLSpanElement>('#live-label')!;
  await waitUntil(() => el.hasSubmenu && panel.getAttribute('aria-label') === 'Before');
  await nextFrame();
  const originalRender = el.render;
  let renders = 0;
  el.render = function () {
    renders++;
    return originalRender.call(this);
  };
  try {
    label.textContent = 'Renamed';
    await waitUntil(() => el.getAttribute('aria-label') === 'Renamed' &&
      panel.getAttribute('aria-label') === 'Renamed');
    await nextFrame();
    expect(el.getTextLabel()).to.equal('Renamed');
    expect(el.shadowRoot!.querySelector<HTMLSlotElement>('[part="label"] slot')?.assignedElements().includes(label)).to.equal(true);
    expect(renders, 'label observation updates names without a presentation update').to.equal(0);
  } finally {
    el.render = originalRender;
  }
});

it('keeps consumer-authored accessible names reactive and authoritative', async () => {
  const el = await fixtureInMenu(html`<lr-menu-item><span>Before</span></lr-menu-item>`);
  await nextFrame();
  const originalRender = el.render;
  let renders = 0;
  el.render = function () {
    renders++;
    return originalRender.call(this);
  };
  try {
    el.setAttribute('aria-label', 'Author name');
    await el.updateComplete;
    expect(renders, 'consumer ARIA changes keep the inherited update contract').to.equal(1);
    expect(el.getAttribute('aria-label')).to.equal('Author name');
    el.querySelector('span')!.textContent = 'Renamed';
    await waitUntil(() => el.getTextLabel() === 'Renamed');
    await nextFrame();
    expect(el.getAttribute('aria-label')).to.equal('Author name');
    expect(renders).to.equal(1);
  } finally {
    el.render = originalRender;
  }
});

it('defaults to value="", disabled=false, variant="default", type="normal", checked=false', async () => {
  const el = (await fixture(
    html`<lr-menu-item>Rename</lr-menu-item>`
  )) as LyraMenuItem;
  expect(el.value).to.equal('');
  expect(el.disabled).to.be.false;
  expect(el.variant).to.equal('default');
  expect(el.type).to.equal('normal');
  expect(el.checked).to.be.false;
});

it('contains a throwing owner activeElement getter while disabling the focused item', async () => {
  const el = (await fixture(html`<lr-menu-item>One</lr-menu-item>`)) as LyraMenuItem;
  const prior = Object.getOwnPropertyDescriptor(document, 'activeElement');
  let unavailable = true;
  Object.defineProperty(document, 'activeElement', {
    configurable: true,
    get(): Element {
      if (unavailable) throw new TypeError('active element unavailable');
      return {} as Element;
    },
  });
  try {
    el.disabled = true;
    await el.updateComplete;
    unavailable = false;
    el.loading = true;
    await el.updateComplete;
    expect(el.disabled).to.equal(true);
  } finally {
    if (prior) Object.defineProperty(document, 'activeElement', prior);
    else delete (document as unknown as { activeElement?: unknown }).activeElement;
  }
});

it('sets role="menuitem" on the host', async () => {
  const el = await fixtureInMenu(html`<lr-menu-item>Rename</lr-menu-item>`);
  expect(el.getAttribute('role')).to.equal('menuitem');
});

it('seeds its computed name synchronously before the visual label slot renders', () => {
  const wrapper = document.createElement('div');
  wrapper.setAttribute('role', 'menu');
  wrapper.setAttribute('aria-label', 'Actions');
  const item = document.createElement('lr-menu-item') as LyraMenuItem;
  item.textContent = 'Rename';
  wrapper.append(item);
  document.body.append(wrapper);
  try {
    expect(item.getAttribute('aria-label')).to.equal('Rename');
  } finally {
    wrapper.remove();
  }
});

it('reflects disabled and the danger variant to attributes', async () => {
  const el = (await fixture(
    html`<lr-menu-item disabled variant="danger">Delete</lr-menu-item>`
  )) as LyraMenuItem;
  expect(el.hasAttribute('disabled')).to.be.true;
  expect(el.getAttribute('variant')).to.equal('danger');
  expect(el.getAttribute('aria-disabled')).to.equal('true');
});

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
    const resolveInShadow = (declaration: string, property: string): string => {
      const probe = document.createElement('span');
      probe.setAttribute('style', declaration);
      destructive!.shadowRoot!.append(probe);
      const value = getComputedStyle(probe).getPropertyValue(property);
      probe.remove();
      return value;
    };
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
      resolveInShadow('color: var(--lr-color-danger)', 'color')
    );
    expect(getComputedStyle(variantBase).color).to.equal(
      getComputedStyle(destructiveBase).color
    );

    try {
      const defaultHover = resolveInShadow(
        'background: var(--lr-color-danger-quiet)',
        'background-color'
      );
      const defaultActive = resolveInShadow(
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
    const resolveInShadow = (declaration: string, property: string): string => {
      const probe = document.createElement('span');
      probe.setAttribute('style', declaration);
      el.shadowRoot!.append(probe);
      const value = getComputedStyle(probe).getPropertyValue(property);
      probe.remove();
      return value;
    };
    const expectedPressed = resolveInShadow(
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
    const resolveInShadow = (declaration: string, property: string): string => {
      const probe = document.createElement('span');
      probe.setAttribute('style', declaration);
      item.shadowRoot!.append(probe);
      const value = getComputedStyle(probe).getPropertyValue(property);
      probe.remove();
      return value;
    };
    const expectedHover = resolveInShadow(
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

it('renders WA details and Shoelace prefix/suffix compatibility slots through named parts', async () => {
  const el = (await fixture(html`
    <lr-menu-item>
      <span slot="prefix">P</span>
      Rename
      <span slot="details">⌘R</span>
      <span slot="suffix">S</span>
    </lr-menu-item>
  `)) as LyraMenuItem;
  expect(el.shadowRoot!.querySelector('[part~="icon"] slot[name="prefix"]')).to
    .exist;
  expect(el.shadowRoot!.querySelector('[part~="details"] slot[name="details"]'))
    .to.exist;
  expect(el.shadowRoot!.querySelector('[part~="suffix"] slot[name="suffix"]'))
    .to.exist;
});

it('contains long details and suffix content in narrow LTR and RTL rows', async () => {
  const long = 'UnbrokenTrailingMenuMetadataThatMustStayInsideTheAllocatedRow'.repeat(8);
  for (const direction of ['ltr', 'rtl'] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${direction} style="inline-size: 319px; max-inline-size: 319px">
        <lr-menu label="Actions">
          <lr-menu-item>
            Rename
            <span slot="details" style="display:block;white-space:nowrap">${long}</span>
            <span slot="suffix" style="display:block;white-space:nowrap">${long}</span>
          </lr-menu-item>
        </lr-menu>
      </div>
    `);
    const item = wrapper.querySelector('lr-menu-item') as LyraMenuItem;
    const row = item.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const details = item.shadowRoot!.querySelector<HTMLElement>('[part="details"]')!;
    const suffix = item.shadowRoot!.querySelector<HTMLElement>('[part="suffix"]')!;
    const rowRect = row.getBoundingClientRect();

    for (const trailing of [details, suffix]) {
      const rect = trailing.getBoundingClientRect();
      expect(rect.left, `${direction} trailing start`).to.be.at.least(rowRect.left - 1);
      expect(rect.right, `${direction} trailing end`).to.be.at.most(rowRect.right + 1);
      expect(getComputedStyle(trailing).overflow).to.equal('hidden');
    }
    expect(row.scrollWidth, `${direction} row scroll width`).to.be.at.most(row.clientWidth + 1);
  }
});

it('keeps short details and suffix hints whole beside an overflowing label', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="inline-size: 224px">
      <lr-menu label="Actions">
        <lr-menu-item>
          Export selection as comma-separated values
          <span slot="details">\u2318\u21e7E</span>
          <span slot="suffix">\u2318S</span>
        </lr-menu-item>
      </lr-menu>
    </div>
  `);
  const item = wrapper.querySelector('lr-menu-item') as LyraMenuItem;
  const label = item.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
  expect(label.scrollWidth, 'label overflows').to.be.greaterThan(label.clientWidth);
  for (const name of ['details', 'suffix']) {
    const part = item.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
    expect(part.scrollWidth, name).to.be.at.most(part.clientWidth);
  }
});

it("keeps a keyboard-shortcut hint's own glyph order fixed under an inherited RTL direction, while the row's icon/label mirroring still applies", async () => {
  const wrapper = await fixture(html`
    <div dir="rtl" role="menu" aria-label="Actions">
      <lr-menu-item value="duplicate">
        <span slot="icon">✏️</span>
        Duplicate
        <span slot="details">⌘D</span>
      </lr-menu-item>
    </div>
  `);
  const item = wrapper.querySelector('lr-menu-item') as LyraMenuItem;
  await item.updateComplete;

  const details = item.shadowRoot!.querySelector('[part="details"]') as HTMLElement;
  // The fixed-convention shortcut glyph resolves its own direction from its first strong
  // character instead of inheriting the ambient RTL embedding -- same mechanism as
  // toast-item.styles.ts/alert.styles.ts's identical [part="content"]/[part="message"] rules.
  expect(getComputedStyle(details).unicodeBidi).to.equal('plaintext');

  // Verify the actual rendered glyph order, not just the declared mode: '⌘' must still render
  // visually before 'D', matching the fixed OS shortcut convention, even inside an RTL row.
  const hint = wrapper.querySelector('span[slot="details"]')!;
  const text = hint.firstChild as Text;
  const rectFor = (index: number): DOMRect => {
    const range = document.createRange();
    range.setStart(text, index);
    range.setEnd(text, index + 1);
    return range.getBoundingClientRect();
  };
  const modRect = rectFor(0); // '⌘'
  const keyRect = rectFor(1); // 'D'
  expect(modRect.left, 'mod glyph renders to the start of the D glyph').to.be.lessThan(keyRect.left);

  // The row itself still mirrors under RTL: the leading icon (first in DOM) sits to the
  // physical right of the trailing details text (later in DOM), exactly like every other
  // menu item's icon/label mirroring -- only the hint's own internal order is frozen.
  const icon = item.shadowRoot!.querySelector('[part~="icon"]') as HTMLElement;
  expect(icon.getBoundingClientRect().left, 'icon still mirrors to the row start (right, under RTL)').to.be.greaterThan(
    details.getBoundingClientRect().left,
  );
});

it('keeps every display slot decorative while the host retains the sole menuitem action', async () => {
  const wrapper = (await fixture(html`
    <lr-menu label="Actions">
      <lr-menu-item id="rename" value="rename" tabindex="0">
        <button id="icon" slot="icon" type="button"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><path d="M3 8h10M8 3v10" /></svg></button>
        <button id="prefix" slot="prefix" type="button"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><path d="M3 8h10M8 3v10" /></svg></button>
        <button id="label" type="button">Rename</button>
        <button id="details" slot="details" type="button">
          Ctrl+R
        </button>
        <button id="suffix" slot="suffix" type="button"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><path d="M3 8h10M8 3v10" /></svg></button>
      </lr-menu-item>
    </lr-menu>
  `)) as LyraMenu;
  const item = wrapper.querySelector<LyraMenuItem>('#rename')!;
  const label = wrapper.querySelector<HTMLButtonElement>('#label')!;
  const displayControls = ['icon', 'prefix', 'label', 'details', 'suffix'].map(
    (id) => wrapper.querySelector<HTMLButtonElement>(`#${id}`)!
  );
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  await item.updateComplete;

  for (const control of displayControls) {
    control.focus();
    expect(
      item.ownerDocument.activeElement?.id,
      `${control.id} cannot become a second focus stop inside the menuitem`
    ).to.not.equal(control.id);
    expect(
      control.assignedSlot
        ?.closest<HTMLElement>('[inert]')
        ?.getAttribute('aria-hidden'),
      `${control.id} is visual-only item chrome`
    ).to.equal('true');
  }

  expect(item.getTextLabel()).to.equal('Rename');
  expect(item.getAttribute('aria-label')).to.equal('Rename');

  let slottedClicks = 0;
  let selections = 0;
  label.addEventListener('click', () => (slottedClicks += 1));
  wrapper.addEventListener('lr-select', () => (selections += 1));
  const centreOfLabel = (): [number, number] => {
    const rect = label.getBoundingClientRect();
    expect(
      rect.width,
      'the slotted label needs rendered geometry for the pointer to land on'
    ).to.be.greaterThan(0);
    return [
      Math.round(rect.left + rect.width / 2),
      Math.round(rect.top + rect.height / 2),
    ];
  };
  try {
    // `sendMouse` resolves when the synthesized command completes, not when the engine has
    // processed the resulting native pointer event, and the label's rect goes stale the moment the
    // row settles. Land the pointer over the label first -- `:hover` matches the menuitem host,
    // because the display slots sit in an inert wrapper that is not itself a hit-test target --
    // then poll the selection instead of reading the counters straight after the click.
    await hoverUntilMatched(
      item,
      'the menu item never took the pointer over its slotted label',
      centreOfLabel
    );
    await sendMouse({ type: 'click', position: centreOfLabel() });
    await waitUntil(
      () => selections === 1,
      'clicking the slotted label never selected the menu item'
    );
  } finally {
    await resetMouse();
  }

  expect(slottedClicks).to.equal(0);
  expect(selections).to.equal(1);
  await expect(wrapper).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(wrapper, [{ target: item, label: [label], reason: 'Shortcut and decorative display slots describe the action; Rename is its visible label.' }]);
});

it('treats loading as interaction-disabled and renders the spinner parts', async () => {
  const el = (await fixture(
    html`<lr-menu-item loading>Saving</lr-menu-item>`
  )) as LyraMenuItem;
  let selected = false;
  el.addEventListener('lr-menu-item-select', () => {
    selected = true;
  });
  el.select();
  expect(el.getAttribute('aria-disabled')).to.equal('true');
  expect(el.shadowRoot!.querySelector('[part~="spinner"]')).to.exist;
  expect(selected).to.equal(false);
});

it('keeps loading opt-in and exposes the visible text through getTextLabel()', async () => {
  const el = (await fixture(html`
    <lr-menu-item><span slot="prefix">P</span>Rename</lr-menu-item>
  `)) as LyraMenuItem;
  expect(el.loading).to.equal(false);
  expect(el.hasAttribute('loading')).to.equal(false);
  expect(el.getAttribute('aria-disabled')).to.equal('false');
  expect(el.shadowRoot!.querySelector('[part~="spinner"]') === null).to.equal(
    true
  );
  expect(el.getTextLabel()).to.equal('Rename');
});

it('constructs native-state and label observers in the adopted owner document realm', async () => {
  const frame = document.createElement('iframe');
  const loaded = new Promise<void>((resolve) =>
    frame.addEventListener('load', () => resolve(), { once: true })
  );
  document.body.append(frame);
  await loaded;
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const OriginalFrameObserver = frameWindow.MutationObserver;
  let frameObserverConstructions = 0;
  frameWindow.MutationObserver = function (
    callback: MutationCallback
  ): MutationObserver {
    frameObserverConstructions += 1;
    return new OriginalFrameObserver(callback);
  } as unknown as typeof MutationObserver;
  let el: LyraMenuItem | undefined;
  let mainMenu: HTMLElement | undefined;

  try {
    el = document.createElement('lr-menu-item') as LyraMenuItem;
    const label = document.createElement('span');
    label.textContent = 'Before adoption';
    el.append(label);
    mainMenu = document.createElement('div');
    mainMenu.setAttribute('role', 'menu');
    mainMenu.setAttribute('aria-label', 'Actions');
    mainMenu.append(el);
    document.body.append(mainMenu);
    await el.updateComplete;

    const menu = frameDocument.createElement('div');
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Actions');
    frameDocument.body.append(menu);
    menu.append(el);
    await el.updateComplete;
    await Promise.resolve();

    label.textContent = 'After adoption';
    await Promise.resolve();
    await el.updateComplete;

    expect(
      frameObserverConstructions,
      'both observers use the iframe constructor'
    ).to.be.at.least(2);
    expect(el.getTextLabel()).to.equal('After adoption');
  } finally {
    el?.remove();
    mainMenu?.remove();
    frameWindow.MutationObserver = OriginalFrameObserver;
    frame.remove();
  }
});

it('renders aria-disabled="false" when enabled', async () => {
  const el = (await fixture(
    html`<lr-menu-item>Rename</lr-menu-item>`
  )) as LyraMenuItem;
  expect(el.getAttribute('aria-disabled')).to.equal('false');
});

it('forwards host click() to the visual row and activates its owner exactly once', async () => {
  const { menu, item: el } = await fixtureInOwnedMenu(
    html`<lr-menu-item value="rename">Rename</lr-menu-item>`
  );
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  let baseClicks = 0;
  const selections: CustomEvent<{ item: LyraMenuItem }>[] = [];
  let legacy = 0;
  base.addEventListener('click', () => {
    baseClicks += 1;
  });
  menu.addEventListener('lr-select', (event) => {
    selections.push(event as CustomEvent<{ item: LyraMenuItem }>);
  });
  el.addEventListener('lr-menu-item-select', () => (legacy += 1));

  el.click();

  expect(baseClicks).to.equal(1);
  expect(selections).to.have.lengthOf(1);
  expect(selections[0]!.detail.item === el).to.equal(true);
  expect(legacy).to.equal(0);
});

it('select() activates the owning menu through private plumbing', async () => {
  const { menu, item: el } = await fixtureInOwnedMenu(
    html`<lr-menu-item value="rename">Rename</lr-menu-item>`
  );
  setTimeout(() => el.select());
  const event = await oneEvent(menu, 'lr-select');
  expect(event.detail.item === el).to.equal(true);
});

it('does not activate its owner on click or select() while disabled', async () => {
  const { menu, item: el } = await fixtureInOwnedMenu(
    html`<lr-menu-item disabled>Delete</lr-menu-item>`
  );
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  let fired = false;
  menu.addEventListener('lr-select', () => (fired = true));
  base.click();
  el.select();
  expect(fired).to.be.false;
});

it('leaves host click() inert while disabled or loading', async () => {
  for (const state of ['disabled', 'loading'] as const) {
    const el = (await fixture(
      state === 'disabled'
        ? html`<lr-menu-item type="checkbox" disabled value="wrap"
            >Wrap text</lr-menu-item
          >`
        : html`<lr-menu-item type="checkbox" loading value="wrap"
            >Wrap text</lr-menu-item
          >`
    )) as LyraMenuItem;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    let baseClicks = 0;
    let selections = 0;
    let changes = 0;
    base.addEventListener('click', () => {
      baseClicks += 1;
    });
    el.addEventListener('lr-menu-item-select', () => {
      selections += 1;
    });
    el.addEventListener('lr-menu-item-change-request', () => {
      changes += 1;
    });

    expect(el.interactionDisabled, state).to.equal(true);
    el.click();

    expect(baseClicks, state).to.equal(0);
    expect(selections, state).to.equal(0);
    expect(changes, state).to.equal(0);
    expect(el.checked, state).to.equal(false);
  }
});

it('starts with tabIndex -1 before any parent menu manages roving focus', async () => {
  const el = (await fixture(
    html`<lr-menu-item>Rename</lr-menu-item>`
  )) as LyraMenuItem;
  expect(el.tabIndex).to.equal(-1);
});

it('forces tabIndex to -1 and blurs itself the moment disabled flips true while it holds real focus', async () => {
  const el = await fixtureInMenu(
    html`<lr-menu-item tabindex="0">Rename</lr-menu-item>`
  );
  el.focus();
  expect(document.activeElement === el).to.equal(true);

  el.disabled = true;
  await el.updateComplete;
  expect(el.tabIndex).to.equal(-1);
  expect(document.activeElement !== el).to.equal(true);
});

it('hides the icon part when the icon slot is empty, shows it once populated', async () => {
  const el = (await fixture(
    html`<lr-menu-item>Rename</lr-menu-item>`
  )) as LyraMenuItem;
  const iconPart = el.shadowRoot!.querySelector('[part="icon"]') as HTMLElement;
  expect(iconPart.hidden).to.be.true;

  const el2 = (await fixture(html`
    <lr-menu-item><span slot="icon">✏️</span>Rename</lr-menu-item>
  `)) as LyraMenuItem;
  const iconPart2 = el2.shadowRoot!.querySelector(
    '[part="icon"]'
  ) as HTMLElement;
  expect(iconPart2.hidden).to.be.false;
});

it('type="checkbox" renders role="menuitemcheckbox" with aria-checked reflecting checked', async () => {
  const el = await fixtureInMenu(
    html`<lr-menu-item type="checkbox">Wrap text</lr-menu-item>`
  );
  expect(el.getAttribute('role')).to.equal('menuitemcheckbox');
  expect(el.getAttribute('aria-checked')).to.equal('false');

  el.checked = true;
  await el.updateComplete;
  expect(el.getAttribute('aria-checked')).to.equal('true');
});

it('host click() emits a checkbox change proposal before mutating checked, then selects', async () => {
  const { menu, item: el } = await fixtureInOwnedMenu(
    html`<lr-menu-item type="checkbox" value="wrap">Wrap text</lr-menu-item>`
  );
  const order: string[] = [];
  const changes: CustomEvent<{ value: string; checked: boolean }>[] = [];
  const checkedDuringChanges: boolean[] = [];
  const changeCancelable: boolean[] = [];
  el.addEventListener('lr-menu-item-change-request', (event) => {
    order.push('change');
    changes.push(event as CustomEvent<{ value: string; checked: boolean }>);
    checkedDuringChanges.push(el.checked);
    changeCancelable.push(event.cancelable);
  });
  menu.addEventListener('lr-select', () => {
    order.push('select');
  });

  el.click();

  expect(order).to.deep.equal(['change', 'select']);
  expect(changes[0]!.detail).to.deep.equal({ value: 'wrap', checked: true });
  expect(checkedDuringChanges).to.deep.equal([false]);
  expect(changeCancelable).to.deep.equal([true]);
  expect(el.checked).to.be.true;
  await el.updateComplete;
  expect(el.getAttribute('aria-checked')).to.equal('true');

  el.click();

  expect(order).to.deep.equal(['change', 'select', 'change', 'select']);
  expect(changes[1]!.detail).to.deep.equal({ value: 'wrap', checked: false });
  expect(checkedDuringChanges).to.deep.equal([false, true]);
  expect(changeCancelable).to.deep.equal([true, true]);
  expect(el.checked).to.be.false;
});

it('honors preventDefault on a checkbox change proposal without suppressing selection', async () => {
  const { menu, item: el } = await fixtureInOwnedMenu(
    html`<lr-menu-item type="checkbox" value="wrap">Wrap text</lr-menu-item>`
  );
  let checkedDuringChange = true;
  let selectionCount = 0;
  el.addEventListener('lr-menu-item-change-request', (event) => {
    checkedDuringChange = el.checked;
    event.preventDefault();
  });
  menu.addEventListener('lr-select', () => {
    selectionCount += 1;
  });

  el.select();

  expect(checkedDuringChange).to.be.false;
  expect(el.checked).to.be.false;
  expect(selectionCount).to.equal(1);
});

it('select() toggles checked and fires lr-menu-item-change-request for type="checkbox" (Enter/Space, via a parent menu\'s own keydown handling)', async () => {
  const el = (await fixture(
    html`<lr-menu-item type="checkbox" value="wrap">Wrap text</lr-menu-item>`
  )) as LyraMenuItem;

  setTimeout(() => el.select());
  const ev = await oneEvent(el, 'lr-menu-item-change-request');
  expect(ev.detail).to.deep.equal({ value: 'wrap', checked: true });

  setTimeout(() => el.select());
  const ev2 = await oneEvent(el, 'lr-menu-item-change-request');
  expect(ev2.detail).to.deep.equal({ value: 'wrap', checked: false });
});

it('does not toggle checked or fire lr-menu-item-change-request on click or select() while disabled', async () => {
  const el = (await fixture(
    html`<lr-menu-item type="checkbox" disabled value="wrap"
      >Wrap text</lr-menu-item
    >`
  )) as LyraMenuItem;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  let fired = false;
  el.addEventListener('lr-menu-item-change-request', () => (fired = true));
  base.click();
  el.select();
  expect(fired).to.be.false;
  expect(el.checked).to.be.false;
});

it('renders a checkmark glyph only when type="checkbox" and checked', async () => {
  const unchecked = (await fixture(
    html`<lr-menu-item type="checkbox" value="wrap">Wrap text</lr-menu-item>`
  )) as LyraMenuItem;
  expect(unchecked.shadowRoot!.querySelector('[part="checkmark"]') == null).to
    .be.true;

  const checked = (await fixture(
    html`<lr-menu-item type="checkbox" checked value="wrap"
      >Wrap text</lr-menu-item
    >`
  )) as LyraMenuItem;
  expect(checked.shadowRoot!.querySelector('[part="checkmark"]')).to.exist;
});

it('type="normal" (default, omitted) is completely unaffected -- same role, no aria-checked, no checkmark, no lr-menu-item-change-request event', async () => {
  const { menu, item: el } = await fixtureInOwnedMenu(
    html`<lr-menu-item value="rename">Rename</lr-menu-item>`
  );
  expect(el.getAttribute('role')).to.equal('menuitem');
  expect(el.hasAttribute('aria-checked')).to.be.false;
  expect(el.shadowRoot!.querySelector('[part="checkmark"]') == null).to.be.true;

  let changeFired = false;
  let selectFired = false;
  el.addEventListener('lr-menu-item-change-request', () => (changeFired = true));
  menu.addEventListener('lr-select', () => (selectFired = true));
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  base.click();
  expect(changeFired).to.be.false;
  expect(selectFired).to.be.true;
  expect(el.checked).to.be.false;
});

it('is accessible with type="checkbox", both unchecked and checked', async () => {
  const wrapper = (await fixture(html`
    <div role="menu" aria-label="View">
      <lr-menu-item type="checkbox" value="wrap">Wrap text</lr-menu-item>
      <lr-menu-item type="checkbox" checked value="minimap"
        >Minimap</lr-menu-item
      >
    </div>
  `)) as HTMLElement;
  await expect(wrapper).to.be.accessible();
});

it('type="radio" renders role="menuitemradio" with aria-checked reflecting checked', async () => {
  const el = await fixtureInMenu(
    html`<lr-menu-item type="radio">USD</lr-menu-item>`
  );
  expect(el.getAttribute('role')).to.equal('menuitemradio');
  expect(el.getAttribute('aria-checked')).to.equal('false');

  el.checked = true;
  await el.updateComplete;
  expect(el.getAttribute('aria-checked')).to.equal('true');
});

it('activating an unchecked radio proposes checked:true and, unless vetoed, unchecks the other radio rows the same menu owns', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Currency">
      <lr-menu-item type="radio" checked value="usd">USD</lr-menu-item>
      <lr-menu-item type="radio" value="eur">EUR</lr-menu-item>
    </lr-menu>
  `);
  const [usdItem, eurItem] = Array.from(
    menu.querySelectorAll('lr-menu-item')
  ) as LyraMenuItem[];
  let selectCount = 0;
  menu.addEventListener('lr-select', () => (selectCount += 1));
  const changes: { value: string; checked: boolean }[] = [];
  eurItem!.addEventListener('lr-menu-item-change-request', (event) => {
    changes.push(
      (event as CustomEvent<{ value: string; checked: boolean }>).detail
    );
  });

  eurItem!.select();

  expect(changes).to.deep.equal([{ value: 'eur', checked: true }]);
  expect(eurItem!.checked).to.be.true;
  expect(usdItem!.checked).to.be.false;
  expect(selectCount).to.equal(1);
});

it('activating an already-checked radio is a no-op: no change proposal, no state change', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Currency">
      <lr-menu-item type="radio" checked value="usd">USD</lr-menu-item>
      <lr-menu-item type="radio" value="eur">EUR</lr-menu-item>
    </lr-menu>
  `);
  const [usdItem] = Array.from(
    menu.querySelectorAll('lr-menu-item')
  ) as LyraMenuItem[];
  let changeFired = false;
  let selectCount = 0;
  usdItem!.addEventListener('lr-menu-item-change-request', () => (changeFired = true));
  menu.addEventListener('lr-select', () => (selectCount += 1));

  usdItem!.select();

  expect(changeFired).to.be.false;
  expect(usdItem!.checked).to.be.true;
  expect(selectCount).to.equal(1);
});

it('honors preventDefault on a radio change proposal, leaving checked state and siblings untouched', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Currency">
      <lr-menu-item type="radio" checked value="usd">USD</lr-menu-item>
      <lr-menu-item type="radio" value="eur">EUR</lr-menu-item>
    </lr-menu>
  `);
  const [usdItem, eurItem] = Array.from(
    menu.querySelectorAll('lr-menu-item')
  ) as LyraMenuItem[];
  let selectCount = 0;
  eurItem!.addEventListener('lr-menu-item-change-request', (event) =>
    event.preventDefault()
  );
  menu.addEventListener('lr-select', () => (selectCount += 1));

  eurItem!.select();

  expect(eurItem!.checked).to.be.false;
  expect(usdItem!.checked).to.be.true;
  expect(selectCount).to.equal(1);
});

it('narrows exclusive choice to the `group` attribute, leaving other groups untouched', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Preferences">
      <lr-menu-item type="radio" group="currency" checked value="usd"
        >USD</lr-menu-item
      >
      <lr-menu-item type="radio" group="currency" value="eur"
        >EUR</lr-menu-item
      >
      <lr-menu-item type="radio" group="units" checked value="metric"
        >Metric</lr-menu-item
      >
      <lr-menu-item type="radio" group="units" value="imperial"
        >Imperial</lr-menu-item
      >
    </lr-menu>
  `);
  const [usdItem, eurItem, metricItem, imperialItem] = Array.from(
    menu.querySelectorAll('lr-menu-item')
  ) as LyraMenuItem[];

  eurItem!.select();

  expect(eurItem!.checked).to.be.true;
  expect(usdItem!.checked).to.be.false;
  expect(metricItem!.checked).to.be.true;
  expect(imperialItem!.checked).to.be.false;
});

it('renders a checkmark glyph only when type="radio" and checked', async () => {
  const unchecked = (await fixture(
    html`<lr-menu-item type="radio" value="usd">USD</lr-menu-item>`
  )) as LyraMenuItem;
  expect(unchecked.shadowRoot!.querySelector('[part="checkmark"]') == null).to
    .be.true;

  const checked = (await fixture(
    html`<lr-menu-item type="radio" checked value="usd">USD</lr-menu-item>`
  )) as LyraMenuItem;
  expect(checked.shadowRoot!.querySelector('[part="checkmark"]')).to.exist;
});

it('is accessible in an open menu with type="radio" items, both unchecked and checked', async () => {
  const menu = await fixture<LyraMenu>(html`
    <lr-menu label="Currency">
      <lr-menu-item type="radio" checked value="usd">USD</lr-menu-item>
      <lr-menu-item type="radio" value="eur">EUR</lr-menu-item>
    </lr-menu>
  `);
  await expect(menu).to.be.accessible();
});

it('is accessible in the default state', async () => {
  const el = await fixtureInMenu(
    html`<lr-menu-item value="rename">Rename</lr-menu-item>`
  );
  await expect(el).to.be.accessible();
});

it('is accessible with an icon, disabled and variant="danger" states', async () => {
  const wrapper = (await fixture(html`
    <div role="menu" aria-label="Actions">
      <lr-menu-item value="rename"
        ><span slot="icon">✏️</span>Rename</lr-menu-item
      >
      <lr-menu-item value="archive" disabled>Archive</lr-menu-item>
      <lr-menu-item value="delete" variant="danger">Delete</lr-menu-item>
    </div>
  `)) as HTMLElement;
  await expect(wrapper).to.be.accessible();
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

describe('submenu parent', () => {
  const withSubmenu = () => html`
    <div role="menu" aria-label="Actions">
      <lr-menu-item value="share" id="share">
        Share
        <lr-menu slot="submenu" id="panel">
          <lr-menu-item value="email">Email</lr-menu-item>
        </lr-menu>
      </lr-menu-item>
    </div>
  `;

  const parentOf = async (): Promise<LyraMenuItem> => {
    const wrapper = (await fixture(withSubmenu())) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    await item.updateComplete;
    return item;
  };

  const panelOf = (item: LyraMenuItem): LyraMenu =>
    item.querySelector('#panel') as LyraMenu;

  const popupOf = (item: LyraMenuItem): HTMLElement =>
    panelOf(item).shadowRoot!.querySelector('.submenu-surface') as HTMLElement;

  const settleLabel = async (item: LyraMenuItem): Promise<void> => {
    await nextFrame();
    await item.updateComplete;
  };

  const waitForPlacedPopup = async (
    popup: HTMLElement
  ): Promise<HTMLElement> => {
    for (let frame = 0; frame < 120 && popup.style.left === ''; frame += 1) {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve())
      );
    }
    expect(popup.style.left).to.not.equal('');
    return popup;
  };

  it('normalizes a submenu parent to a plain menuitem without discarding its authored checkbox mode', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div role="menu">
      <lr-menu-item id="mode-parent" type="checkbox">
        More
        <lr-menu slot="submenu"
          ><lr-menu-item value="child">Child</lr-menu-item></lr-menu
        >
      </lr-menu-item>
    </div>`);
    const item = wrapper.querySelector<LyraMenuItem>('#mode-parent')!;
    await item.updateComplete;
    expect(item.type).to.equal('checkbox');
    expect(item.getAttribute('role')).to.equal('menuitem');
    expect(item.hasAttribute('aria-checked')).to.equal(false);
    expect(item.getAttribute('aria-haspopup')).to.equal('menu');

    item.querySelector('[slot="submenu"]')!.remove();
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    await item.updateComplete;
    expect(item.getAttribute('role')).to.equal('menuitemcheckbox');
    expect(item.getAttribute('aria-checked')).to.equal('false');
  });

  it('reports hasSubmenu and renders BOTH aria-expanded states, never omitting the attribute', async () => {
    const item = await parentOf();
    expect(item.hasSubmenu).to.equal(true);
    expect(item.getAttribute('aria-haspopup')).to.equal('menu');
    // Closed must render "false" -- a `?aria-expanded=` style omission is never
    // correct for a stateful role.
    expect(item.getAttribute('aria-expanded')).to.equal('false');

    await item.openSubmenu('none');
    expect(item.submenuOpen).to.equal(true);
    expect(item.getAttribute('aria-expanded')).to.equal('true');
    expect(getComputedStyle(popupOf(item)).visibility).to.equal('visible');

    item.closeSubmenu();
    await item.updateComplete;
    expect(item.submenuOpen).to.equal(false);
    expect(item.getAttribute('aria-expanded')).to.equal('false');
    expect(item.submenuOpen).to.equal(false);
  });

  it('returns promises from submenu methods and settles them after the reflected state', async () => {
    const item = await parentOf();
    const opening = item.openSubmenu('none');
    expect(opening).to.be.instanceOf(Promise);
    await opening;
    expect(item.submenuOpen).to.equal(true);
    expect(item.getAttribute('submenu-open')).to.equal('');

    const closing = item.closeSubmenu();
    expect(closing).to.be.instanceOf(Promise);
    await closing;
    expect(item.submenuOpen).to.equal(false);
    expect(item.hasAttribute('submenu-open')).to.equal(false);
  });

  it('routes direct submenuOpen writes through the async submenu lifecycle', async () => {
    const item = await parentOf();
    item.submenuOpen = true;
    await item.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(item.submenuOpen).to.equal(true);

    item.submenuOpen = false;
    await item.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(item.submenuOpen).to.equal(false);
  });

  it('retires an open replaced submenu and attaches the replacement closed', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item id="share" value="share">
          Share
          <lr-menu id="old-panel" slot="submenu"
            ><lr-menu-item value="old">Old</lr-menu-item></lr-menu
          >
          <lr-menu id="replacement-panel" slot="retired"
            ><lr-menu-item value="new">New</lr-menu-item></lr-menu
          >
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector<LyraMenuItem>('#share')!;
    const oldPanel = wrapper.querySelector<LyraMenu>('#old-panel')!;
    const replacement = wrapper.querySelector<LyraMenu>('#replacement-panel')!;
    await item.updateComplete;
    await item.openSubmenu('none');
    expect(item.submenuOpen).to.equal(true);
    oldPanel.slot = 'retired';
    replacement.slot = 'submenu';
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await item.updateComplete;

    expect(oldPanel.isConnected).to.equal(true);
    expect(
      oldPanel.shadowRoot!.querySelector('.submenu-surface') === null
    ).to.equal(true);
    expect(
      replacement.shadowRoot!.querySelector('.submenu-surface') !== null
    ).to.equal(true);
    expect(item.submenuOpen).to.equal(false);
    expect(item.getAttribute('aria-expanded')).to.equal('false');
  });

  it('does not let a stale close continuation overwrite an opened replacement', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item id="share" value="share">
          Share
          <lr-menu id="old-panel" slot="submenu"
            ><lr-menu-item value="old">Old</lr-menu-item></lr-menu
          >
          <lr-menu id="replacement-panel" slot="retired"
            ><lr-menu-item value="new">New</lr-menu-item></lr-menu
          >
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector<LyraMenuItem>('#share')!;
    const oldPanel = wrapper.querySelector<LyraMenu>('#old-panel')!;
    const replacement = wrapper.querySelector<LyraMenu>('#replacement-panel')!;
    await item.updateComplete;
    await item.openSubmenu('none');
    const closing = item.closeSubmenu();
    oldPanel.slot = 'retired';
    replacement.slot = 'submenu';
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await item.updateComplete;
    await item.openSubmenu('none');
    await closing;
    await item.updateComplete;

    expect(
      oldPanel.shadowRoot!.querySelector('.submenu-surface') === null
    ).to.equal(true);
    expect(
      replacement.shadowRoot!.querySelector('.submenu-surface.open') !== null
    ).to.equal(true);
    expect(item.submenuOpen).to.equal(true);
    expect(item.getAttribute('aria-expanded')).to.equal('true');
  });

  it('renders the mapped --submenu-offset default and responds live to an override', async () => {
    const wrapper = (await fixture(html`
      <div
        role="menu"
        aria-label="Actions"
        style="position: fixed; inset-block-start: 8rem; inset-inline-start: 15rem; inline-size: 8rem;"
      >
        <lr-menu-item value="share" id="share">
          Share
          <lr-menu slot="submenu" id="panel">
            <lr-menu-item value="email">Email</lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    await item.updateComplete;
    await item.openSubmenu('none');
    const popup = await waitForPlacedPopup(popupOf(item));
    const renderedOffset = (): number =>
      popup.getBoundingClientRect().left - item.getBoundingClientRect().right;

    expect(renderedOffset()).to.be.closeTo(-2, 1);

    item.style.setProperty('--submenu-offset', '12px');
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    expect(renderedOffset()).to.be.closeTo(12, 1);
  });

  it('mirrors --submenu-offset under RTL so negative values still overlap', async () => {
    const wrapper = (await fixture(html`
      <div
        dir="rtl"
        role="menu"
        aria-label="Actions"
        style="position: fixed; inset-block-start: 8rem; inset-inline-start: 15rem; inline-size: 8rem;"
      >
        <lr-menu-item value="share" id="share">
          Share
          <lr-menu slot="submenu" id="panel">
            <lr-menu-item value="email">Email</lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    await item.updateComplete;
    await item.openSubmenu('none');
    const popup = await waitForPlacedPopup(popupOf(item));
    const renderedOffset = (): number =>
      item.getBoundingClientRect().left - popup.getBoundingClientRect().right;

    expect(renderedOffset()).to.be.closeTo(-2, 1);

    item.style.setProperty('--submenu-offset', '12px');
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    expect(renderedOffset()).to.be.closeTo(12, 1);
  });

  it('accepts direct dropdown items in the submenu slot as well as a nested lr-menu', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item id="share">
          Share
          <lr-dropdown-item slot="submenu" value="email"
            >Email</lr-dropdown-item
          >
          <lr-dropdown-item slot="submenu" value="copy"
            >Copy link</lr-dropdown-item
          >
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    await item.updateComplete;
    expect(item.hasSubmenu).to.equal(true);
    await item.openSubmenu('first');
    expect(item.submenuOpen).to.equal(true);
    expect(
      (document.activeElement as HTMLElement).getAttribute('value')
    ).to.equal('email');
    expect(
      item.shadowRoot!.querySelector('[part~="submenu"]')?.localName
    ).to.equal('lr-menu');
  });

  it('applies --submenu-offset to the generated direct-item submenu too', async () => {
    const wrapper = (await fixture(html`
      <div
        role="menu"
        aria-label="Actions"
        style="position: fixed; inset-block-start: 8rem; inset-inline-start: 15rem; inline-size: 8rem;"
      >
        <lr-menu-item id="share">
          Share
          <lr-dropdown-item slot="submenu" value="email"
            >Email</lr-dropdown-item
          >
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    await item.updateComplete;
    await item.openSubmenu('none');
    const panel = item.shadowRoot!.querySelector(
      '[data-generated-submenu]'
    ) as HTMLElement;
    const popup = await waitForPlacedPopup(
      panel.shadowRoot!.querySelector('.submenu-surface') as HTMLElement
    );

    expect(
      popup.getBoundingClientRect().left - item.getBoundingClientRect().right
    ).to.be.closeTo(-2, 1);
  });

  it('leaves a plain item with no submenu ARIA at all', async () => {
    const el = (await fixture(
      html`<lr-menu-item value="rename">Rename</lr-menu-item>`
    )) as LyraMenuItem;
    expect(el.hasSubmenu).to.equal(false);
    expect(el.hasAttribute('aria-haspopup')).to.equal(false);
    expect(el.hasAttribute('aria-expanded')).to.equal(false);
    expect(
      el.shadowRoot!.querySelector('[part="submenu-icon"]') === null
    ).to.equal(true);
  });

  it('renders the submenu chevron part only for a submenu parent', async () => {
    const item = await parentOf();
    expect(
      item.shadowRoot!.querySelector('[part="submenu-icon"]') === null
    ).to.equal(false);
  });

  it('opens the submenu on activation without any public child selection event', async () => {
    const item = await parentOf();
    let selects = 0;
    item.addEventListener('lr-menu-item-select', () => {
      selects += 1;
    });
    item.click();
    await item.updateComplete;
    expect(selects).to.equal(0);
    expect(item.submenuOpen).to.equal(true);
  });

  it('names itself and its panel from its own label text, so an open submenu never leaks into the name', async () => {
    const item = await parentOf();
    // Without this, name-from-content walks into the (now visible) submenu and
    // the item announces "Share Email".
    expect(item.getAttribute('aria-label')).to.equal('Share');
    expect(panelOf(item).getAttribute('aria-label')).to.equal('Share');
  });

  it('keeps its typeahead, host name, and submenu name synchronized with an in-place label edit', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item value="share" id="share">
          <span id="label">Share</span>
          <lr-menu slot="submenu" id="panel">
            <lr-menu-item value="email">Email</lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    const panel = wrapper.querySelector('#panel') as HTMLElement;
    await item.updateComplete;

    wrapper.querySelector('#label')!.textContent = 'Distribute';
    await Promise.resolve();
    await item.updateComplete;

    expect(item.getTextLabel()).to.equal('Distribute');
    expect(item.getAttribute('aria-label')).to.equal('Distribute');
    expect(panel.getAttribute('aria-label')).to.equal('Distribute');
  });

  it('keeps a consumer name on a plain item while its visual label stays live', async () => {
    const item = (await fixture(html`
      <lr-menu-item value="rename" aria-label="Rename document">
        <span id="label">Rename</span>
      </lr-menu-item>
    `)) as LyraMenuItem;
    const label = item.querySelector<HTMLElement>('#label')!;
    await item.updateComplete;

    expect(item.getAttribute('aria-label')).to.equal('Rename document');
    label.textContent = 'Rename copy';
    await settleLabel(item);

    expect(item.getTextLabel()).to.equal('Rename copy');
    expect(item.getAttribute('aria-label')).to.equal('Rename document');
  });

  it('keeps an authored aria-labelledby authoritative on a plain item', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <span id="rename-document-name">Rename document</span>
        <lr-menu-item id="rename" value="rename"
          ><span id="label">Rename</span></lr-menu-item
        >
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector<LyraMenuItem>('#rename')!;
    const label = wrapper.querySelector<HTMLElement>('#label')!;
    await item.updateComplete;
    expect(item.getAttribute('aria-label')).to.equal('Rename');

    item.setAttribute('aria-labelledby', 'rename-document-name');
    await settleLabel(item);
    expect(item.hasAttribute('aria-label')).to.equal(false);
    expect(item.getTextLabel()).to.equal('Rename');

    label.textContent = 'Rename copy';
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('Rename copy');
    expect(item.hasAttribute('aria-label')).to.equal(false);

    item.removeAttribute('aria-labelledby');
    await settleLabel(item);
    expect(item.getAttribute('aria-label')).to.equal('Rename copy');
  });

  it('excludes accessibility-hidden label branches while retaining restored-visibility descendants', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions" id="wrapper">
        <lr-menu-item value="share" id="share">
          <span id="decorative" aria-hidden=" TRUE ">Decorative</span>
          <span id="hidden" hidden>Hidden</span>
          <span id="css-hidden" style="display: none">CSS hidden</span>
          <span style="visibility: hidden"
            >Invisible <span style="visibility: visible">Exposed</span></span
          >
          <span id="label">Share</span>
          <lr-menu slot="submenu" id="panel">
            <lr-menu-item value="email">Email</lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    const panel = wrapper.querySelector('#panel') as HTMLElement;
    await item.updateComplete;

    expect(item.getTextLabel()).to.equal('Exposed Share');
    expect(item.getAttribute('aria-label')).to.equal('Exposed Share');
    expect(panel.getAttribute('aria-label')).to.equal('Exposed Share');

    wrapper.querySelector('#label')!.setAttribute('aria-hidden', 'true');
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('Exposed');
    expect(item.getAttribute('aria-label')).to.equal('Exposed');
    expect(panel.getAttribute('aria-label')).to.equal('Exposed');

    wrapper.querySelector('#hidden')!.removeAttribute('hidden');
    wrapper
      .querySelector<HTMLElement>('#css-hidden')!
      .style.removeProperty('display');
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('Hidden CSS hidden Exposed');
    expect(item.getAttribute('aria-label')).to.equal(
      'Hidden CSS hidden Exposed'
    );
    expect(panel.getAttribute('aria-label')).to.equal(
      'Hidden CSS hidden Exposed'
    );

    wrapper.style.display = 'none';
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('');
    // No label text means no attribute at all: an empty `aria-label` is authoritative and would
    // suppress the row's own content-derived name instead of deferring to it.
    expect(item.getAttribute('aria-label')).to.equal(null);
    expect(panel.getAttribute('aria-label')).to.equal(null);

    wrapper.style.removeProperty('display');
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('Hidden CSS hidden Exposed');
    expect(item.getAttribute('aria-label')).to.equal(
      'Hidden CSS hidden Exposed'
    );
    expect(panel.getAttribute('aria-label')).to.equal(
      'Hidden CSS hidden Exposed'
    );
  });

  it('observes flattened label text projected through a forwarding slot', async () => {
    const wrapper = (await fixture(html`
      <menu-item-label-forward-wrapper>
        <span id="label">Share</span>
      </menu-item-label-forward-wrapper>
    `)) as MenuItemLabelForwardWrapper;
    const item = wrapper.shadowRoot!.querySelector('#item') as LyraMenuItem;
    const panel = wrapper.shadowRoot!.querySelector('#panel') as HTMLElement;
    await item.updateComplete;
    await Promise.resolve();

    expect(item.getTextLabel()).to.equal('Share');
    expect(item.getAttribute('aria-label')).to.equal('Share');
    expect(panel.getAttribute('aria-label')).to.equal('Share');

    wrapper.querySelector('#label')!.textContent = 'Send';
    await Promise.resolve();
    await item.updateComplete;

    expect(item.getTextLabel()).to.equal('Send');
    expect(item.getAttribute('aria-label')).to.equal('Send');
    expect(panel.getAttribute('aria-label')).to.equal('Send');

    const replacement = document.createElement('span');
    replacement.textContent = 'Distribute';
    wrapper.querySelector('#label')!.replaceWith(replacement);
    await Promise.resolve();
    await item.updateComplete;

    expect(item.getTextLabel()).to.equal('Distribute');
    expect(item.getAttribute('aria-label')).to.equal('Distribute');
    expect(panel.getAttribute('aria-label')).to.equal('Distribute');

    replacement.setAttribute('aria-hidden', ' TRUE ');
    await settleLabel(item);
    expect(
      item.getTextLabel(),
      'a hidden assignment does not expose the forwarding fallback'
    ).to.equal('');
    // Computed-empty is an absent attribute, not `aria-label=""` -- see the note above.
    expect(item.getAttribute('aria-label')).to.equal(null);
    expect(panel.getAttribute('aria-label')).to.equal(null);

    replacement.removeAttribute('aria-hidden');
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('Distribute');

    const forwardingSlot = item.querySelector('slot')!;
    forwardingSlot.setAttribute('aria-hidden', 'true');
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('');
    // No label text means no attribute at all: an empty `aria-label` is authoritative and would
    // suppress the row's own content-derived name instead of deferring to it.
    expect(item.getAttribute('aria-label')).to.equal(null);
    expect(panel.getAttribute('aria-label')).to.equal(null);

    forwardingSlot.removeAttribute('aria-hidden');
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('Distribute');

    wrapper.style.display = 'none';
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('');
    wrapper.style.removeProperty('display');
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('Distribute');

    wrapper.replaceChildren();
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('Forwarded fallback');
    expect(item.getAttribute('aria-label')).to.equal('Forwarded fallback');
    expect(panel.getAttribute('aria-label')).to.equal('Forwarded fallback');
  });

  it('lets a consumer-supplied aria-label win over the computed one', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item value="share" id="share" aria-label="Share with someone">
          Share
          <lr-menu slot="submenu" id="panel"
            ><lr-menu-item value="email">Email</lr-menu-item></lr-menu
          >
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    await item.updateComplete;
    expect(item.getAttribute('aria-label')).to.equal('Share with someone');
  });

  it('hands live computed-name ownership to later consumer item and panel labels', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item value="share" id="share">
          <span id="label">Share</span>
          <lr-menu slot="submenu" id="panel"
            ><lr-menu-item value="email">Email</lr-menu-item></lr-menu
          >
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    const panel = wrapper.querySelector('#panel') as HTMLElement;
    await item.updateComplete;

    item.setAttribute('aria-label', 'Share with someone');
    panel.setAttribute('aria-label', 'Sharing actions');
    await settleLabel(item);
    wrapper.querySelector('#label')!.textContent = 'Send';
    await settleLabel(item);

    expect(item.getTextLabel()).to.equal('Send');
    expect(item.getAttribute('aria-label')).to.equal('Share with someone');
    expect(panel.getAttribute('aria-label')).to.equal('Sharing actions');

    item.removeAttribute('aria-label');
    panel.removeAttribute('aria-label');
    await settleLabel(item);
    expect(item.getAttribute('aria-label')).to.equal('Send');
    expect(panel.getAttribute('aria-label')).to.equal('Send');

    panel.setAttribute('label', 'Nested sharing actions');
    await settleLabel(item);
    expect(panel.hasAttribute('aria-label')).to.equal(false);
    wrapper.querySelector('#label')!.textContent = 'Distribute';
    await settleLabel(item);
    expect(panel.hasAttribute('aria-label')).to.equal(false);

    panel.removeAttribute('label');
    await settleLabel(item);
    expect(panel.getAttribute('aria-label')).to.equal('Distribute');
  });

  it('preserves an explicitly empty consumer aria-label while the visible label changes', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item value="share" id="share" aria-label="">
          <span id="label">Share</span>
          <lr-menu slot="submenu" id="panel"
            ><lr-menu-item value="email">Email</lr-menu-item></lr-menu
          >
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    const panel = wrapper.querySelector('#panel') as HTMLElement;
    await item.updateComplete;
    expect(item.getAttribute('aria-label')).to.equal('');

    wrapper.querySelector('#label')!.textContent = 'Send';
    await Promise.resolve();
    await item.updateComplete;

    expect(item.getAttribute('aria-label')).to.equal('');
    expect(item.getTextLabel()).to.equal('Send');
    expect(panel.getAttribute('aria-label')).to.equal('Send');
  });

  it('preserves an explicitly empty consumer submenu aria-label while the visible label changes', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item value="share" id="share">
          <span id="label">Share</span>
          <lr-menu slot="submenu" id="panel" aria-label="">
            <lr-menu-item value="email">Email</lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    const panel = wrapper.querySelector('#panel') as HTMLElement;
    await item.updateComplete;

    wrapper.querySelector('#label')!.textContent = 'Send';
    await Promise.resolve();
    await item.updateComplete;

    expect(item.getTextLabel()).to.equal('Send');
    expect(item.getAttribute('aria-label')).to.equal('Send');
    expect(panel.getAttribute('aria-label')).to.equal('');
  });

  it("honours the menu's own focus vocabulary: 'none' opens without taking focus, 'first' takes it", async () => {
    const item = await parentOf();
    const targets: MenuFocusTarget[] = ['none', 'first'];
    const outside = document.createElement('button');
    outside.id = 'outside';
    document.body.append(outside);
    outside.focus();

    item.openSubmenu(targets[0]);
    await item.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect((document.activeElement as HTMLElement).id).to.equal('outside');

    item.openSubmenu(targets[1]);
    await item.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect((document.activeElement as HTMLElement).tagName).to.equal(
      'LR-MENU-ITEM'
    );
    outside.remove();
  });

  it('resets the transient submenu-open state on disconnect', async () => {
    const item = await parentOf();
    item.openSubmenu('none');
    await item.updateComplete;
    expect(item.submenuOpen).to.equal(true);
    item.remove();
    await item.updateComplete;
    expect(item.submenuOpen).to.equal(false);
  });

  it('reacquires an authored submenu after reconnect without restoring transient open state', async () => {
    const item = await parentOf();
    const owner = item.parentElement!;
    const panel = panelOf(item);
    await item.openSubmenu('none');
    expect(item.submenuOpen).to.equal(true);

    item.remove();
    expect(item.submenuOpen).to.equal(false);
    owner.append(item);
    await item.updateComplete;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );

    expect(item.submenuOpen).to.equal(false);
    await item.openSubmenu('none');
    expect(item.submenuOpen).to.equal(true);
    expect(
      panel.shadowRoot!.querySelector('.submenu-surface.open') !== null
    ).to.equal(true);
  });
});

it('contains a long menu-item label in exact 320px LTR and RTL allocations', async () => {
  for (const direction of ['ltr', 'rtl'] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div
        dir=${direction}
        role="menu"
        aria-label="Document actions"
        style="inline-size: 320px; max-inline-size: 100%;"
      >
        <lr-menu-item value=${direction}>
          <span slot="icon" aria-hidden="true">✎</span>
          InternationalizedMenuItemLabelWithoutAnyNaturalBreakOpportunity
          <span slot="details">⌘R</span>
        </lr-menu-item>
      </div>
    `);
    const el = wrapper.querySelector('lr-menu-item') as LyraMenuItem;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>("[part='base']")!;

    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth + 1);
    expect(el.scrollWidth).to.be.at.most(el.clientWidth + 1);
    expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
    expect(getComputedStyle(base).direction).to.equal(direction);
  }
});

/**
 * Regression: a row's accessible name is derived from its own visible label and must not depend on
 * whether the menu is currently displayed. An overlay popup is `visibility: hidden` while closed,
 * which previously zeroed the computed name and wrote it back as an authoritative `aria-label=""`
 * -- strictly worse than no attribute, because an empty one suppresses the native content-derived
 * name.
 */
describe('lr-menu-item name stability inside a hidden container', () => {
  const frames = async (count = 6): Promise<void> => {
    for (let index = 0; index < count; index += 1) await nextFrame();
  };

  it('names bare and element-wrapped rows inside a visibility:hidden container', async () => {
    const el = await fixture<HTMLElement>(html`
      <div style="visibility: hidden" role="menu" aria-label="Actions">
        <lr-menu-item id="bare">Alpha</lr-menu-item>
        <lr-menu-item id="wrapped"><span>Beta</span></lr-menu-item>
      </div>
    `);
    await frames();

    const items = [...el.querySelectorAll<LyraMenuItem>('lr-menu-item')];
    expect(items.map((item) => item.getAttribute('aria-label'))).to.deep.equal([
      'Alpha',
      'Beta',
    ]);
    expect(items.map((item) => item.getTextLabel())).to.deep.equal([
      'Alpha',
      'Beta',
    ]);
  });

  it('omits aria-label entirely when the row has no label text', async () => {
    const el = await fixture<HTMLElement>(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item id="empty"><span slot="icon">*</span></lr-menu-item>
      </div>
    `);
    await frames();

    const item = el.querySelector<LyraMenuItem>('#empty')!;
    expect(item.hasAttribute('aria-label')).to.equal(false);
  });

  it('keeps an authored aria-label authoritative', async () => {
    const el = await fixture<HTMLElement>(html`
      <div style="visibility: hidden" role="menu" aria-label="Actions">
        <lr-menu-item aria-label="Authored">Alpha</lr-menu-item>
      </div>
    `);
    await frames();

    expect(
      el.querySelector<LyraMenuItem>('lr-menu-item')!.getAttribute('aria-label')
    ).to.equal('Authored');
  });

  it('still excludes display:none, aria-hidden and inert decorations from the name', async () => {
    const el = await fixture<HTMLElement>(html`
      <div style="visibility: hidden" role="menu" aria-label="Actions">
        <lr-menu-item id="decorated"
          >Alpha<span style="display: none">Dropped</span
          ><span aria-hidden="true">Hidden</span><span inert>Inert</span></lr-menu-item
        >
      </div>
    `);
    await frames();

    expect(
      el.querySelector<LyraMenuItem>('#decorated')!.getAttribute('aria-label')
    ).to.equal('Alpha');
  });

  it('still excludes a genuinely display:none ancestor from the name', async () => {
    // A closed lr-menu submenu surface collapses to display: none the same way this wrapper
    // does (see the settled-closed regression below) -- so this stays a regression the other
    // direction: an author's own display:none ancestor is not one of Lyra's own closed-popup
    // markers and must keep suppressing the name, exactly like the visibility:hidden case above.
    const el = await fixture<HTMLElement>(html`
      <div style="display: none" role="menu" aria-label="Actions">
        <lr-menu-item id="wrapped"><span>Beta</span></lr-menu-item>
      </div>
    `);
    await frames();

    expect(
      el.querySelector<LyraMenuItem>('#wrapped')!.getAttribute('aria-label')
    ).to.equal(null);
  });

  it('names an element-wrapped row inside a settled-closed lr-menu submenu', async () => {
    // Regression: the closed-popup layout fix settles `<lr-menu>`'s private `.submenu-surface`
    // to `display: none` once fully closed (menu.styles.ts's `.submenu-surface[hidden]` rule).
    // Unlike `visibility: hidden` above, `display: none` also fails every descendant's native
    // `checkVisibility()` -- the render check `readSlottedLabel()` applies on every recompute
    // after the first -- so an element-wrapped label (a bare text label is unaffected; only an
    // element-wrapped one crosses that check) went from a real name to `null` the moment the
    // submenu actually settled closed, even though the row's own name does not depend on
    // whether its parent's submenu happens to be open right now.
    const el = await fixture<HTMLElement>(html`
      <lr-menu>
        <lr-menu-item id="parent">
          Parent
          <lr-menu data-lr-theme-scope slot="submenu" id="submenu" style="--lr-transition-fast: 0s">
            <lr-menu-item id="child"><span id="child-label">Child</span></lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </lr-menu>
    `);
    await frames();
    const parent = el.querySelector<LyraMenuItem>('#parent')!;
    const submenu = el.querySelector<LyraMenu>('#submenu')!;
    const surface = submenu.shadowRoot!.querySelector('.submenu-surface') as HTMLElement;
    const child = el.querySelector<LyraMenuItem>('#child')!;

    await parent.openSubmenu('none');
    await waitUntil(() => surface.style.left !== '', 'submenu was never positioned');
    await parent.closeSubmenu();
    await waitUntil(() => surface.hidden, 'submenu surface never settled closed');
    await frames();

    expect(child.getAttribute('aria-label')).to.equal('Child');

    // A later mutation re-triggers the same computation while still settled closed -- proving
    // the fix holds beyond the one sample taken right after closing, not just at that instant.
    el.querySelector<HTMLElement>('#child-label')!.textContent = 'Renamed';
    await frames();
    expect(child.getAttribute('aria-label')).to.equal('Renamed');
  });
});

/**
 * Regression: a migrated <lr-dropdown-item href="..."> (or a plain <lr-menu-item href="...">)
 * previously rendered as a plain non-navigating row -- href/target/rel/download were declared
 * nowhere in the class, so clicking or pressing Enter/Space never navigated. `[part="base"]` now
 * renders as a real anchor for a safe href, mirroring `wa-dropdown-item`'s link-item support and
 * `lr-button`'s resolvedRel guard.
 */
describe('lr-menu-item link support (href/target/rel/download)', () => {
  function base(item: LyraMenuItem): HTMLElement {
    return item.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  }

  it('renders [part="base"] as a real anchor for a safe href', async () => {
    const item = await fixtureInMenu(
      html`<lr-menu-item href="https://example.com/docs">Docs</lr-menu-item>`
    );
    const el = base(item);
    expect(el.tagName).to.equal('A');
    expect(el.getAttribute('href')).to.equal('https://example.com/docs');
    // The host stays the sole roving-tabindex target -- the inner anchor must not add a second
    // sequential-focus stop.
    expect(el.getAttribute('tabindex')).to.equal('-1');
  });

  it('falls back to a plain span for an unset href', async () => {
    const item = await fixtureInMenu(html`<lr-menu-item>Rename</lr-menu-item>`);
    expect(base(item).tagName).to.equal('SPAN');
    expect(item.isLinkItem).to.equal(false);
  });

  it('falls back to a plain span for an unsafe href', async () => {
    const item = await fixtureInMenu(
      html`<lr-menu-item href="javascript:alert(1)">Bad</lr-menu-item>`
    );
    expect(base(item).tagName).to.equal('SPAN');
    expect(item.isLinkItem).to.equal(false);
  });

  it('force-adds noopener noreferrer whenever target is set, merging author rel', async () => {
    const item = await fixtureInMenu(
      html`<lr-menu-item href="https://example.com" target="_blank" rel="me"
        >Profile</lr-menu-item
      >`
    );
    expect(base(item).getAttribute('rel')).to.equal('me noopener noreferrer');
  });

  it('strips an author-supplied opener token', async () => {
    const item = await fixtureInMenu(
      html`<lr-menu-item href="https://example.com" rel="opener">Profile</lr-menu-item>`
    );
    expect(base(item).hasAttribute('rel')).to.equal(false);
  });

  it('strips opener in any letter case and de-duplicates rel tokens, matching lr-button', async () => {
    const item = await fixtureInMenu(
      html`<lr-menu-item href="https://example.com" rel="OPENER me Opener me nofollow"
        >Profile</lr-menu-item
      >`
    );
    expect(base(item).getAttribute('rel')).to.equal('me nofollow');

    item.target = '_blank';
    item.rel = 'noopener me noopener';
    await item.updateComplete;
    expect(base(item).getAttribute('rel')).to.equal('noopener me noreferrer');
  });

  it('renders download on the anchor', async () => {
    const item = await fixtureInMenu(
      html`<lr-menu-item href="https://example.com/file.csv" download="data.csv"
        >Export</lr-menu-item
      >`
    );
    expect(base(item).getAttribute('download')).to.equal('data.csv');
  });

  it('reflects a bare download request and omits the anchor name without a label', async () => {
    const item = await fixtureInMenu(html`<lr-menu-item href="/file.csv" download></lr-menu-item>`);
    expect(base(item).tagName).to.equal('A');
    expect(base(item).getAttribute('download')).to.equal('');
    expect(base(item).hasAttribute('aria-label')).to.equal(false);

    item.textContent = 'Export records';
    await waitUntil(() => base(item).getAttribute('aria-label') === 'Export records');
    item.download = undefined;
    await item.updateComplete;
    expect(base(item).hasAttribute('download')).to.equal(false);
    expect(base(item).getAttribute('href')).to.equal('/file.csv');
    expect(base(item).getAttribute('aria-label')).to.equal('Export records');
  });

  it('stops downloading when the download attribute is removed', async () => {
    const item = await fixtureInMenu(html`<lr-menu-item href="mailto:hello@example.com" download>Email</lr-menu-item>`);
    expect(base(item).tagName).to.not.equal('A');
    item.removeAttribute('download');
    await item.updateComplete;
    expect(base(item).tagName).to.equal('A');
    expect(base(item).getAttribute('href')).to.equal('mailto:hello@example.com');
    expect(base(item).hasAttribute('download')).to.equal(false);
  });

  it('drops a mailto: href when download is set, narrowing the safe-scheme allowlist', async () => {
    const item = await fixtureInMenu(
      html`<lr-menu-item href="mailto:a@b.com" download="x">Email</lr-menu-item>`
    );
    expect(base(item).tagName).to.equal('SPAN');
  });

  it('forwards host click() to a real click on the anchor', async () => {
    const item = await fixtureInMenu(
      html`<lr-menu-item href="https://example.com/docs">Docs</lr-menu-item>`
    );
    const anchor = base(item) as HTMLAnchorElement;
    let clicked = false;
    anchor.addEventListener('click', (e) => {
      clicked = true;
      e.preventDefault();
    });
    item.click();
    expect(clicked).to.equal(true);
  });

  it("still fires the owning menu's lr-select for a link item", async () => {
    const { menu, item } = await fixtureInOwnedMenu(
      html`<lr-menu-item value="docs" href="https://example.com/docs">Docs</lr-menu-item>`
    );
    const anchor = base(item) as HTMLAnchorElement;
    anchor.addEventListener('click', (e) => e.preventDefault());
    const selectPromise = oneEvent(menu, 'lr-select');
    item.click();
    const event = (await selectPromise) as CustomEvent<{ item: LyraMenuItem }>;
    expect(event.detail.item === item).to.be.true;
  });

  it('lr-dropdown-item inherits href/target/rel/download link-item support', async () => {
    const wrapper = (await fixture(
      html`<div role="menu" aria-label="Actions">
        <lr-dropdown-item href="https://example.com/docs" target="_blank"
          >Docs</lr-dropdown-item
        >
      </div>`
    )) as HTMLElement;
    const item = wrapper.querySelector('lr-dropdown-item') as LyraMenuItem;
    const el = base(item);
    expect(el.tagName).to.equal('A');
    expect(el.getAttribute('href')).to.equal('https://example.com/docs');
    expect(el.getAttribute('rel')).to.equal('noopener noreferrer');
  });
});

describe('collecting already-slotted icon/details/suffix content without relying on the initial slotchange', () => {
  function buildItem(): LyraMenuItem {
    const el = document.createElement('lr-menu-item') as LyraMenuItem;
    const icon = document.createElement('span');
    icon.slot = 'icon';
    icon.textContent = '★';
    const details = document.createElement('span');
    details.slot = 'details';
    details.textContent = '⌘K';
    const suffix = document.createElement('span');
    suffix.slot = 'suffix';
    suffix.textContent = '›';
    el.append(icon, document.createTextNode('Duplicate'), details, suffix);
    return el;
  }

  it('shows the icon/details/suffix parts when the initial slotchange is suppressed (simulating happy-dom)', async () => {
    // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
    // assignment. This suite runs in a real browser, which DOES fire it -- so to reproduce the
    // happy-dom condition deterministically here, swallow every such event with a capture-phase
    // listener on the render root: capture-phase fires on the way down to each `<slot>` itself,
    // before that slot's own bubble-phase `@slotchange` binding ever sees it. Unlike the
    // single-slot select/combobox case this component renders several named slots (icon, prefix,
    // details, suffix, ...), each firing its own initial event, so this listener stays armed for
    // the whole window rather than using `{ once: true }`.
    const el = buildItem();
    document.body.append(el);
    let intercepted = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      (e) => {
        intercepted++;
        e.stopImmediatePropagation();
      },
      { capture: true }
    );
    try {
      await el.updateComplete;
      // Give every real initial slotchange (queued around slot assignment) time to arrive and be
      // swallowed, so the assertions below only see whatever `firstUpdated()` alone collected.
      await waitUntil(() => intercepted > 0, 'the initial slotchange never fired');
      expect(
        intercepted,
        "a real browser does fire each rendered slot's initial slotchange -- this test suppresses all of them to reproduce happy-dom, which fires none"
      ).to.be.greaterThan(0);
      const iconPart = el.shadowRoot!.querySelector('[part="icon"]') as HTMLElement;
      const detailsPart = el.shadowRoot!.querySelector('[part="details"]') as HTMLElement;
      const suffixPart = el.shadowRoot!.querySelector('[part="suffix"]') as HTMLElement;
      expect(
        iconPart.hasAttribute('hidden'),
        "firstUpdated() collected the already-slotted icon with no slotchange ever reaching the component's own listener"
      ).to.equal(false);
      expect(detailsPart.hasAttribute('hidden'), 'details part shown from firstUpdated() collection').to.equal(
        false
      );
      expect(suffixPart.hasAttribute('hidden'), 'suffix part shown from firstUpdated() collection').to.equal(
        false
      );
    } finally {
      el.remove();
    }
  });

  it('is idempotent: real initial slotchanges landing on top of the firstUpdated() collection do not flip any part back to hidden', async () => {
    // No interception here -- both `firstUpdated()`'s own collection and the real, un-suppressed
    // initial `slotchange` events fire for the same batch. The diagnostic listener below proves
    // the real firing actually happened, so this test exercises the double-invocation path it
    // claims to, rather than accidentally passing because the browser never fired the events (or
    // fixture timing let `firstUpdated()` win a race that never actually repeats).
    const el = buildItem();
    document.body.append(el);
    let realSlotchangeCount = 0;
    el.renderRoot!.addEventListener('slotchange', () => realSlotchangeCount++, { capture: true });
    try {
      await el.updateComplete;
      await waitUntil(() => realSlotchangeCount > 0, 'the initial slotchange never fired');
      expect(
        realSlotchangeCount,
        'the real initial slotchange(s) must actually have fired for this to prove anything about double-invocation'
      ).to.be.greaterThan(0);
      const iconPart = el.shadowRoot!.querySelector('[part="icon"]') as HTMLElement;
      const detailsPart = el.shadowRoot!.querySelector('[part="details"]') as HTMLElement;
      const suffixPart = el.shadowRoot!.querySelector('[part="suffix"]') as HTMLElement;
      expect(iconPart.hasAttribute('hidden')).to.equal(false);
      expect(detailsPart.hasAttribute('hidden')).to.equal(false);
      expect(suffixPart.hasAttribute('hidden')).to.equal(false);
    } finally {
      el.remove();
    }
  });
});

it('shows a shadow-rendered keyboard shortcut assigned to details', async () => {
  await import('../../lr-kbd.js');
  const el = await fixtureInMenu(html`<lr-menu-item>New tab<lr-kbd slot="details" keys="mod+t"></lr-kbd></lr-menu-item>`);
  const details = el.shadowRoot!.querySelector<HTMLElement>('[part="details"]')!;
  await waitUntil(() => !details.hidden);
  expect(details.offsetWidth).to.be.greaterThan(0);
});

it('keeps empty forwarding slots and whitespace-only details hidden', async () => {
  const wrapperTag = 'test-menu-details-forwarder';
  if (!customElements.get(wrapperTag)) customElements.define(wrapperTag, class extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' }).innerHTML = '<div role="menu" aria-label="Actions"><lr-menu-item>New<slot name="hint" slot="details"></slot></lr-menu-item></div>';
    }
  });
  const wrapper = await fixture(html`<test-menu-details-forwarder></test-menu-details-forwarder>`);
  const forwarded = wrapper.shadowRoot!.querySelector<LyraMenuItem>('lr-menu-item')!;
  await forwarded.updateComplete;
  expect(forwarded.shadowRoot!.querySelector<HTMLElement>('[part="details"]')!.hidden).to.equal(true);
  const el = await fixtureInMenu(html`<lr-menu-item>New<slot slot="details">   </slot></lr-menu-item>`);
  expect(el.shadowRoot!.querySelector<HTMLElement>('[part="details"]')!.hidden).to.equal(true);
});

describe('lr-menu-item-change-request and its retired lr-menu-item-change alias', () => {
  for (const tagName of ['lr-menu-item', 'lr-dropdown-item'] as const) {

    async function checkboxItem(): Promise<{ menu: LyraMenu; item: LyraMenuItem }> {
      const menu = document.createElement('lr-menu') as LyraMenu;
      menu.label = 'Actions';
      const item = document.createElement(tagName) as LyraMenuItem;
      item.type = 'checkbox';
      item.value = 'wrap';
      item.textContent = 'Wrap text';
      menu.append(item);
      await fixture(html`<div>${menu}</div>`);
      await item.updateComplete;
      return { menu, item };
    }

    it(`${tagName}: fires only the canonical request with its cancelable detail`, async () => {
      const { item } = await checkboxItem();
      const seen: CustomEvent<{ value: string; checked: boolean }>[] = [];
      const record = (event: Event) =>
        seen.push(event as CustomEvent<{ value: string; checked: boolean }>);
      item.addEventListener('lr-menu-item-change-request', record);
      item.addEventListener('lr-menu-item-change', record);
      item.select();
      expect(seen.map((event) => event.type)).to.deep.equal([
        'lr-menu-item-change-request',
      ]);
      expect(seen.map((event) => JSON.stringify(event.detail))).to.deep.equal([
        JSON.stringify({ value: 'wrap', checked: true }),
      ]);
      expect(seen.map((event) => [event.cancelable, event.bubbles, event.composed])).to.deep.equal([
        [true, true, true],
      ]);
      expect(item.checked).to.equal(true);
    });

    it(`${tagName}: vetoes through the canonical request`, async () => {
      const { item } = await checkboxItem();
      let aliasPrevented: boolean | undefined;
      item.addEventListener('lr-menu-item-change-request', (event) => event.preventDefault());
      item.addEventListener('lr-menu-item-change', (event) => {
        aliasPrevented = event.defaultPrevented;
      });
      item.select();
      expect(item.checked).to.equal(false);
      expect(aliasPrevented, 'the retired event is absent').to.equal(undefined);
    });

    it(`${tagName}: ignores the retired listener during a radio proposal`, async () => {
      const results: boolean[] = [];
      for (let index = 0; index < 2; index += 1) {
        const { item } = await checkboxItem();
        item.type = 'radio';
        await item.updateComplete;
        item.addEventListener('lr-menu-item-change', (event) => event.preventDefault());
        item.select();
        results.push(item.checked);
      }
      expect(results).to.deep.equal([true, true]);
    });

    it(`${tagName}: does not notify a retired event listener`, async () => {
      const { item } = await checkboxItem();
      let observed = 0;
      item.addEventListener('lr-menu-item-change', () => (observed += 1));
      item.select();
      expect(observed).to.equal(0);
      expect(item.checked).to.equal(true);
    });
  }
});

describe('lr-dropdown-item spinner part names', () => {
  it('names the loading spinner spinner-base without spinner__base', async () => {
    const el = (await fixture(
      html`<lr-dropdown-item loading>Saving</lr-dropdown-item>`
    )) as LyraMenuItem;
    const spinner = el.shadowRoot!.querySelector<HTMLElement>('[part~="spinner-base"]');
    expect(spinner).to.exist;
    expect(spinner!.getAttribute('part')!.split(' ')).to.include.members([
      'spinner',
      'spinner-base',
    ]);
    expect(spinner!.getAttribute('part')!.split(' ')).to.not.include('spinner__base');
  });

  it('keeps lr-menu-item on its mirrored spinner__base name only', async () => {
    const el = (await fixture(
      html`<lr-menu-item loading>Saving</lr-menu-item>`
    )) as LyraMenuItem;
    const spinner = el.shadowRoot!.querySelector<HTMLElement>('[part~="spinner"]');
    expect(spinner!.getAttribute('part')).to.equal('spinner spinner__base');
  });

  it('swallows direct [part="base"] clicks while disabled or loading for both button and link shapes', async () => {
    for (const mode of ['disabled', 'loading'] as const) {
      for (const href of ['', 'https://example.test/docs'] as const) {
        const wrapper = await fixture<HTMLElement>(html`<div role="menu" aria-label="Actions">
          <lr-menu-item ?disabled=${mode === 'disabled'} ?loading=${mode === 'loading'} href=${href}>Docs</lr-menu-item>
        </div>`);
        const item = wrapper.querySelector<LyraMenuItem>('lr-menu-item')!;
        const base = item.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
        let parentClicks = 0;
        wrapper.addEventListener('click', () => { parentClicks += 1; });
        const click = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true });
        base.dispatchEvent(click);
        expect(click.defaultPrevented, `${mode}/${href || 'span'} prevented`).to.equal(true);
        expect(parentClicks, `${mode}/${href || 'span'} did not bubble`).to.equal(0);
      }
    }
  });

  it('skips the firstUpdated slot-sync microtask when disconnected immediately', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const item = document.createElement('lr-menu-item') as LyraMenuItem;
    item.textContent = 'Transient';
    wrapper.append(item);
    await item.updateComplete;
    item.remove();
    await Promise.resolve();
    expect(item.isConnected).to.equal(false);
  });
});
