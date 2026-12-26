import { expectLabelInName } from '../../../../test/reviewed-labels.js';
import { fixture, expect, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-menu-item.js';
import '../../lr-dropdown-item.js';
import type { LyraMenuItem } from '../../lr-menu-item.js';
import '../../lr-menu.js';
import type { LyraMenu } from '../../lr-menu.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { fixtureInMenu, fixtureInOwnedMenu, MenuItemLabelForwardWrapper } from '../../../../test/menu-item-fixtures.js';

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
    const suffix = item.shadowRoot!.querySelector<HTMLElement>('[part~="suffix"]')!;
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
    const part = item.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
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
  const iconPart = el.shadowRoot!.querySelector('[part~="icon"]') as HTMLElement;
  expect(iconPart.hidden).to.be.true;

  const el2 = (await fixture(html`
    <lr-menu-item><span slot="icon">✏️</span>Rename</lr-menu-item>
  `)) as LyraMenuItem;
  const iconPart2 = el2.shadowRoot!.querySelector(
    '[part~="icon"]'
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
