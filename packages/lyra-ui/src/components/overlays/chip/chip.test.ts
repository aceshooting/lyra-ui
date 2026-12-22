import { fixture, expect, html, nextFrame, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-chip.js';
import type { LyraChip } from '../../lr-chip.js';
import { ChipLabelForwardWrapper, resolved } from '../../../../test/chip-fixtures.js';
customElements.define('chip-label-forward-wrapper', ChipLabelForwardWrapper);

const SERVER_SHADOW = '<template shadowrootmode="open"></template>';

async function mountServerRenderedChip(markup: string): Promise<LyraChip> {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement & {
    setHTMLUnsafe(value: string): void;
  };
  container.setHTMLUnsafe(markup);
  return container.firstElementChild as LyraChip;
}

it('defaults to size="m", variant="neutral", removable=false, disabled=false, pill=false, and value=undefined', async () => {
  const el = (await fixture(html`<lr-chip>Tag</lr-chip>`)) as LyraChip;
  expect(el.size).to.equal('m');
  expect(el.getAttribute('size')).to.equal('m');
  expect(el.variant).to.equal('neutral');
  expect(el.getAttribute('variant')).to.equal('neutral');
  expect(el.removable).to.be.false;
  expect(el.disabled).to.be.false;
  expect(el.pill).to.be.false;
  expect(el.value).to.be.undefined;
});

it('normalizes unsupported closed-set attributes and untyped property writes', async () => {
  const el = (await fixture(
    html`<lr-chip size="huge" variant="loud">Tag</lr-chip>`,
  )) as LyraChip;
  expect(el.size).to.equal('m');
  expect(el.getAttribute('size')).to.equal('m');
  expect(el.variant).to.equal('neutral');
  expect(el.getAttribute('variant')).to.equal('neutral');

  el.size = 'xs';
  el.variant = 'success';
  await el.updateComplete;
  const foreign = el as unknown as Record<string, unknown>;
  foreign['size'] = 'huge';
  foreign['variant'] = 'loud';
  await el.updateComplete;
  expect(el.size).to.equal('m');
  expect(el.getAttribute('size')).to.equal('m');
  expect(el.variant).to.equal('neutral');
  expect(el.getAttribute('variant')).to.equal('neutral');
});

describe('disabled', () => {
  it('disables the native toggle control, blocks focus/click, and emits no selection request', async () => {
    const el = (await fixture(
      html`<lr-chip toggleable disabled value="filter">Filter</lr-chip>`,
    )) as LyraChip;
    const button = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLButtonElement;
    let changes = 0;
    el.addEventListener('lr-chip-toggle-request', () => changes++);

    expect(el.disabled).to.be.true;
    expect(el.hasAttribute('disabled')).to.be.true;
    expect(button.disabled).to.be.true;
    el.focus();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
    el.click();
    expect(changes).to.equal(0);
    expect(el.selected).to.be.false;
    await expect(el).to.be.accessible();
  });

  it('disables the native remove control and suppresses remove requests', async () => {
    const el = (await fixture(html`<lr-chip removable disabled>Filter</lr-chip>`)) as LyraChip;
    const button = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLButtonElement;
    let removals = 0;
    el.addEventListener('lr-remove', () => removals++);

    expect(button.disabled).to.be.true;
    button.click();
    el.click();
    expect(removals).to.equal(0);
  });

  it('reacts when disabled changes after mount and restores the existing interaction mode', async () => {
    const el = (await fixture(html`<lr-chip toggleable>Filter</lr-chip>`)) as LyraChip;
    const button = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLButtonElement;
    expect(button.disabled).to.be.false;

    el.disabled = true;
    await el.updateComplete;
    expect(button.disabled).to.be.true;

    el.disabled = false;
    await el.updateComplete;
    expect(button.disabled).to.be.false;
    button.click();
    expect(el.selected).to.be.true;
  });
});

// -- pill / corner radius ----------------------------------------------------

it('sets scoped border width and line height on a chip', async () => {
  const el = await fixture<HTMLElement>(html`<lr-chip style="--lr-chip-border-width: 0; --lr-chip-line-height: 23px">Review</lr-chip>`);
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(getComputedStyle(base).borderBlockStartWidth).to.equal('0px');
  expect(getComputedStyle(base).lineHeight).to.equal('23px');
  el.style.removeProperty('--lr-chip-border-width');
  expect(parseFloat(getComputedStyle(base).borderBlockStartWidth)).to.be.greaterThan(0);
});

describe('pill', () => {
  const radius = (el: LyraChip): string =>
    getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement).borderRadius;

  it('renders a rounded rectangle by default, visibly distinct from the pill treatment', async () => {
    const plain = (await fixture(html`<lr-chip>Tag</lr-chip>`)) as LyraChip;
    const pill = (await fixture(html`<lr-chip pill>Tag</lr-chip>`)) as LyraChip;
    expect(plain.pill, 'pill defaults to false').to.be.false;
    expect(plain.hasAttribute('pill')).to.be.false;
    expect(pill.pill).to.be.true;
    // The whole point of the property: the two must render differently. Before `pill` existed the
    // chip was unconditionally pill-shaped, so setting it was indistinguishable from omitting it.
    expect(radius(plain), 'default radius must differ from the pill radius').to.not.equal(radius(pill));
    expect(radius(pill)).to.equal(resolved(pill, 'border-radius', '--lr-radius-pill'));
    expect(radius(plain)).to.equal(resolved(plain, 'border-radius', '--lr-radius'));
    expect(Number.parseFloat(radius(plain)), 'default is still rounded, just not a pill').to.be.greaterThan(0);
  });

  it('toggles back to the rounded rectangle when pill is unset again', async () => {
    const el = (await fixture(html`<lr-chip pill>Tag</lr-chip>`)) as LyraChip;
    const pilled = radius(el);
    el.pill = false;
    await el.updateComplete;
    expect(el.hasAttribute('pill')).to.be.false;
    expect(radius(el)).to.not.equal(pilled);
  });

  it('carries the pill radius through to the remove button', async () => {
    const el = (await fixture(html`<lr-chip pill removable>Tag</lr-chip>`)) as LyraChip;
    const remove = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement;
    expect(getComputedStyle(remove).borderRadius).to.equal(resolved(el, 'border-radius', '--lr-radius-pill'));
  });
});

// -- wrap ---------------------------------------------------------------------

describe('wrap', () => {
  const label = (el: LyraChip): HTMLElement =>
    el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;

  it('defaults to false, single-line ellipsis-truncated exactly like before', async () => {
    const el = (await fixture(html`<lr-chip>A very long chip label that does not fit</lr-chip>`)) as LyraChip;
    expect(el.wrap).to.be.false;
    expect(el.hasAttribute('wrap')).to.be.false;
    const style = getComputedStyle(label(el));
    expect(style.whiteSpace).to.equal('nowrap');
    expect(style.textOverflow).to.equal('ellipsis');
  });

  it('wraps the label onto multiple lines when set', async () => {
    const el = (await fixture(html`<lr-chip wrap>A very long chip label that does not fit</lr-chip>`)) as LyraChip;
    expect(el.hasAttribute('wrap')).to.be.true;
    const style = getComputedStyle(label(el));
    expect(style.whiteSpace).to.equal('normal');
  });

  it('toggles back to single-line ellipsis truncation when wrap is unset again', async () => {
    const el = (await fixture(html`<lr-chip wrap>Tag</lr-chip>`)) as LyraChip;
    el.wrap = false;
    await el.updateComplete;
    expect(el.hasAttribute('wrap')).to.be.false;
    expect(getComputedStyle(label(el)).whiteSpace).to.equal('nowrap');
  });
});

it('reflects variant and removable changes onto host attributes', async () => {
  const el = (await fixture(html`<lr-chip>Tag</lr-chip>`)) as LyraChip;
  el.variant = 'danger';
  el.removable = true;
  await el.updateComplete;
  expect(el.getAttribute('variant')).to.equal('danger');
  expect(el.hasAttribute('removable')).to.be.true;
});

it('tints the pill from the shared semantic grid for every non-neutral variant', async () => {
  // The four per-variant blocks this component used to declare are gone; the tint now comes from
  // the shared `variants` sheet's generic slots. Assert the rendered result rather than the
  // stylesheet text: a slot that never resolves would leave the neutral surface in place.
  const neutral = (await fixture(html`<lr-chip>Tag</lr-chip>`)) as LyraChip;
  const neutralBg = getComputedStyle(neutral.shadowRoot!.querySelector('[part="base"]') as HTMLElement).backgroundColor;
  const seen = new Set<string>();
  for (const variant of ['brand', 'success', 'warning', 'danger'] as const) {
    const el = (await fixture(html`<lr-chip variant=${variant}>Tag</lr-chip>`)) as LyraChip;
    const style = getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement);
    expect(style.backgroundColor, `${variant} background must leave the neutral surface`).to.not.equal(neutralBg);
    // Every non-neutral variant drops the border in favour of the tint.
    expect(style.borderTopColor, `${variant} border`).to.equal('rgba(0, 0, 0, 0)');
    seen.add(`${style.backgroundColor}/${style.color}`);
  }
  expect(seen.size, 'all four variants must resolve to distinct tint/ink pairs').to.equal(4);
});

it('renders the default slot as the label', async () => {
  const el = (await fixture(html`<lr-chip>research</lr-chip>`)) as LyraChip;
  // [part="label"] only wraps a <slot> -- its own shadow-tree textContent
  // never includes the projected light-DOM content, only the slot's own
  // (unused) fallback text. Assert against the slot's assigned nodes instead.
  const slot = el.shadowRoot!.querySelector('[part="label"] slot') as HTMLSlotElement;
  const text = slot
    .assignedNodes({ flatten: true })
    .map((n) => n.textContent ?? '')
    .join('')
    .trim();
  expect(text).to.equal('research');
});

it('can render every public action-label branch before a browser render root exists', () => {
  for (const mode of ['removable', 'toggleable'] as const) {
    const el = document.createElement('lr-chip') as LyraChip;
    el.append('Research');
    el[mode] = true;
    expect(() => el.render(), mode).not.to.throw();
  }
});

it('keeps the server-first remove name during hydration, then adopts the declarative label', async () => {
  const el = await mountServerRenderedChip(
    `<lr-chip removable>${SERVER_SHADOW}Research</lr-chip>`,
  );
  await el.updateComplete;
  expect(
    el.shadowRoot?.querySelector('[part="remove-button"]')?.getAttribute('aria-label'),
  ).to.equal('Remove');

  await waitUntil(
    () =>
      el.shadowRoot?.querySelector('[part="remove-button"]')?.getAttribute('aria-label') ===
      'Remove Research',
    'the corrective hydration update must adopt the declarative label',
  );
  expect(
    el.shadowRoot?.querySelector('[part="remove-button"]')?.getAttribute('aria-label'),
  ).to.equal('Remove Research');
});

it('keeps the progressive server start adornment visible during hydration, then adopts its presence', async () => {
  const el = await mountServerRenderedChip(
    `<lr-chip removable>${SERVER_SHADOW}<span slot="start">●</span>Research</lr-chip>`,
  );
  await el.updateComplete;
  const icon = el.shadowRoot?.querySelector('[part="start"]');
  expect(icon?.hasAttribute('hidden')).to.be.false;

  await new Promise((resolve) => requestAnimationFrame(resolve));
  await el.updateComplete;
  expect(el.shadowRoot?.querySelector('[part="start"]') === icon).to.be.true;
  expect(icon?.hasAttribute('hidden')).to.be.false;

  el.querySelector('[slot="start"]')!.remove();
  await waitUntil(
    () => icon?.hasAttribute('hidden'),
    'the adopted presence must follow the declarative start adornment',
  );
});

it('derives the removable name before the first paint on a browser-only mount', async () => {
  const el = document.createElement('lr-chip') as LyraChip;
  el.removable = true;
  const icon = document.createElement('span');
  icon.slot = 'start';
  icon.textContent = '●';
  el.append(icon, 'Research');
  document.body.append(el);
  try {
    await el.updateComplete;
    expect(
      el.shadowRoot?.querySelector('[part="remove-button"]')?.getAttribute('aria-label'),
    ).to.equal('Remove Research');
    expect(el.shadowRoot?.querySelector('[part="start"]')?.hasAttribute('hidden')).to.be.false;
  } finally {
    el.remove();
  }
});

describe('start slot', () => {
  it('hides [part="start"] when nothing is slotted', async () => {
    const el = (await fixture(html`<lr-chip>Tag</lr-chip>`)) as LyraChip;
    const icon = el.shadowRoot!.querySelector('[part="start"]') as HTMLElement;
    expect(icon.hidden).to.be.true;
  });

  it('shows [part="start"] once an element is slotted with slot="start"', async () => {
    const el = (await fixture(html`<lr-chip><span slot="start">●</span>Tag</lr-chip>`)) as LyraChip;
    const icon = el.shadowRoot!.querySelector('[part="start"]') as HTMLElement;
    expect(icon.hidden).to.be.false;
  });

  it('does not retain the removed icon slot or part alias', async () => {
    const el = (await fixture(html`
      <lr-chip><span id="legacy" slot="icon">legacy</span><span id="canonical" slot="start">start</span>Tag</lr-chip>
    `)) as LyraChip;
    const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('[part="start"] slot')!;
    expect(slot.assignedElements().map((item) => item.id)).to.deep.equal(['canonical']);
    expect(el.shadowRoot!.querySelectorAll('[part="icon"]').length).to.equal(0);
  });

  it('reacts to the start slot being populated after first render', async () => {
    const el = (await fixture(html`<lr-chip>Tag</lr-chip>`)) as LyraChip;
    const icon = el.shadowRoot!.querySelector('[part="start"]') as HTMLElement;
    expect(icon.hidden).to.be.true;

    const dot = document.createElement('span');
    dot.setAttribute('slot', 'start');
    dot.textContent = '●';
    el.appendChild(dot);
    // slotchange fires asynchronously
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await el.updateComplete;
    expect(icon.hidden).to.be.false;
  });

  it('keeps arbitrary interactive start content visible but inert beside a real action', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <button id="before-chip-icon" type="button">Before</button>
      <lr-chip removable>
        <a id="nested-chip-icon" slot="start" href="#nested-chip-icon">I</a>
        Research
      </lr-chip>
    </div>`);
    const el = root.querySelector('lr-chip') as LyraChip;
    const before = root.querySelector<HTMLButtonElement>('#before-chip-icon')!;
    const nested = root.querySelector<HTMLAnchorElement>('#nested-chip-icon')!;
    const icon = el.shadowRoot!.querySelector<HTMLElement>('[part="start"]')!;
    const remove = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!;

    expect(icon.getAttribute('aria-hidden')).to.equal('true');
    expect(icon.hasAttribute('inert')).to.equal(true);
    expect(nested.getBoundingClientRect().width).to.be.greaterThan(0);
    before.focus();
    nested.focus();
    expect(el.ownerDocument.activeElement === before).to.equal(true);
    remove.focus();
    expect(el.shadowRoot!.activeElement === remove).to.equal(true);
    await expect(el).to.be.accessible();
  });
});

describe('end slot', () => {
  it('hides [part="end"] when nothing is slotted', async () => {
    const el = (await fixture(html`<lr-chip>Tag</lr-chip>`)) as LyraChip;
    const end = el.shadowRoot!.querySelector('[part="end"]') as HTMLElement;
    expect(end.hidden).to.be.true;
    expect(getComputedStyle(end).display).to.equal('none');
  });

  it('shows [part="end"] once an element is slotted with slot="end"', async () => {
    const el = (await fixture(html`<lr-chip>Tag<span slot="end">●</span></lr-chip>`)) as LyraChip;
    const end = el.shadowRoot!.querySelector('[part="end"]') as HTMLElement;
    expect(end.hidden).to.be.false;
    expect(getComputedStyle(end).display).to.not.equal('none');
  });

  it('reacts to the end slot being populated after first render', async () => {
    const el = (await fixture(html`<lr-chip>Tag</lr-chip>`)) as LyraChip;
    const end = el.shadowRoot!.querySelector('[part="end"]') as HTMLElement;
    expect(end.hidden).to.be.true;

    const dot = document.createElement('span');
    dot.setAttribute('slot', 'end');
    dot.textContent = '●';
    el.appendChild(dot);
    // slotchange fires asynchronously
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await el.updateComplete;
    expect(end.hidden).to.be.false;
  });

  it('keeps end content actionable in passive mode but presentation-only beneath a toggle', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <lr-chip id="passive-end-chip">
        Passive
        <a id="passive-chip-end" slot="end" href="#passive-chip-end">Details</a>
      </lr-chip>
      <button id="before-toggle-chip-end" type="button">Before</button>
      <lr-chip id="toggle-end-chip" toggleable>
        Toggle
        <button id="nested-toggle-chip-end" slot="end" type="button">E</button>
      </lr-chip>
    </div>`);
    const passive = root.querySelector('#passive-end-chip') as LyraChip;
    const toggle = root.querySelector('#toggle-end-chip') as LyraChip;
    const passiveEnd = passive.shadowRoot!.querySelector<HTMLElement>('[part="end"]')!;
    const toggleEnd = toggle.shadowRoot!.querySelector<HTMLElement>('[part="end"]')!;
    const passiveAction = root.querySelector<HTMLAnchorElement>('#passive-chip-end')!;
    const before = root.querySelector<HTMLButtonElement>('#before-toggle-chip-end')!;
    const nestedToggleAction = root.querySelector<HTMLButtonElement>('#nested-toggle-chip-end')!;
    const toggleButton = toggle.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle-button"]')!;

    expect(passiveEnd.hasAttribute('inert')).to.equal(false);
    expect(passiveEnd.hasAttribute('aria-hidden')).to.equal(false);
    passiveAction.focus();
    expect(passive.ownerDocument.activeElement === passiveAction).to.equal(true);

    expect(toggleEnd.getAttribute('aria-hidden')).to.equal('true');
    expect(toggleEnd.hasAttribute('inert')).to.equal(true);
    expect(nestedToggleAction.getBoundingClientRect().width).to.be.greaterThan(0);
    before.focus();
    nestedToggleAction.focus();
    expect(toggle.ownerDocument.activeElement === before).to.equal(true);
    toggleButton.focus();
    expect(toggle.shadowRoot!.activeElement === toggleButton).to.equal(true);
    await expect(toggle).to.be.accessible();
  });
});

it('is accessible in the default (non-removable, no start adornment) state', async () => {
  const el = (await fixture(html`<lr-chip>Filter: active</lr-chip>`)) as LyraChip;
  await expect(el).to.be.accessible();
});

it('is accessible in a populated removable state with a start adornment and a non-neutral variant', async () => {
  const el = (await fixture(html`
    <lr-chip variant="danger" removable value="scope-1"><span slot="start">●</span>Overdue</lr-chip>
  `)) as LyraChip;
  await expect(el).to.be.accessible();
});

describe('a slotted [hidden] adornment', () => {
  it('is removed from the rendered box in both adornment slots', async () => {
    const el = (await fixture(html`
      <lr-chip>
        <span id="gone-start" slot="start" hidden>*</span>
        <span id="shown-start" slot="start">+</span>
        Label
        <span id="gone-end" slot="end" hidden>!</span>
        <span id="shown-end" slot="end">?</span>
      </lr-chip>
    `)) as LyraChip;
    await el.updateComplete;
    for (const id of ['#gone-start', '#gone-end']) {
      const gone = el.querySelector<HTMLElement>(id)!;
      expect(getComputedStyle(gone).display, id).to.equal('none');
      expect(gone.getClientRects().length, id).to.equal(0);
    }
    // The companions prove the adornment rules are still live, so the assertions above cannot
    // pass merely because the chip failed to style its slotted adornments at all.
    for (const id of ['#shown-start', '#shown-end']) {
      const shown = el.querySelector<HTMLElement>(id)!;
      expect(getComputedStyle(shown).display, id).to.equal('block');
      expect(shown.getClientRects().length, id).to.equal(1);
    }
  });
});

describe('chip label-source resolution hardening', () => {
  it("climbs through a shadow-root boundary when resolving a slotted label's ancestor chain", async () => {
    const outerHost = document.createElement('div');
    document.body.append(outerHost);
    try {
      const outerRoot = outerHost.attachShadow({ mode: 'open' });
      const wrapper = document.createElement('chip-label-forward-wrapper') as ChipLabelForwardWrapper;
      outerRoot.append(wrapper);
      const label = document.createElement('span');
      label.textContent = 'Deep label';
      wrapper.append(label);
      const chip = wrapper.shadowRoot!.querySelector('lr-chip') as LyraChip;
      await chip.updateComplete;
      const remove = chip.shadowRoot!.querySelector<HTMLElement>('[part="remove-button"]')!;
      expect(remove.getAttribute('aria-label')).to.equal('Remove Deep label');
    } finally {
      outerHost.remove();
    }
  });

  it('mounts a removable chip without a MutationObserver, leaving action naming intact but unobserved', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'MutationObserver');
    try {
      // @ts-expect-error deliberately removing the global for this assertion
      delete window.MutationObserver;
      const el = (await fixture(html`<lr-chip removable>Research</lr-chip>`)) as LyraChip;
      const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement;
      expect(btn.getAttribute('aria-label')).to.equal('Remove Research');
    } finally {
      if (descriptor) Object.defineProperty(window, 'MutationObserver', descriptor);
    }
  });

  it('filters a slot-attributed light-DOM child out of the pre-render label sample, keeping bare text', () => {
    const el = document.createElement('lr-chip') as LyraChip;
    const icon = document.createElement('span');
    icon.setAttribute('slot', 'start');
    icon.textContent = '●';
    el.append(icon, 'Research');
    document.body.append(el);
    try {
      const text = (el as unknown as { computeLabelText(preferLightDom?: boolean): string }).computeLabelText(true);
      expect(text).to.equal('Research');
    } finally {
      el.remove();
    }
  });
});

describe('chip control-guard hardening', () => {
  it('no-ops the internal remove/toggle click handlers when called directly while disabled', async () => {
    const el = (await fixture(html`<lr-chip removable toggleable disabled value="v1">Tag</lr-chip>`)) as LyraChip;
    let removals = 0;
    let toggles = 0;
    el.addEventListener('lr-remove', () => removals++);
    el.addEventListener('lr-chip-toggle-request', () => toggles++);
    (el as unknown as { onRemoveClick(): void }).onRemoveClick();
    (el as unknown as { onToggleClick(): void }).onToggleClick();
    expect(removals).to.equal(0);
    expect(toggles).to.equal(0);
    expect(el.selected).to.be.false;
  });

  it('falls back to the native HTMLElement.click() for a passive chip with no active control', async () => {
    const el = (await fixture(html`<lr-chip>Tag</lr-chip>`)) as LyraChip;
    const native = HTMLElement.prototype.click;
    let calls = 0;
    HTMLElement.prototype.click = function (this: HTMLElement): void {
      if (this === el) calls += 1;
      native.call(this);
    };
    try {
      el.click();
      expect(calls, 'super.click() must still run for a passive chip').to.equal(1);
    } finally {
      HTMLElement.prototype.click = native;
    }
  });

  it('ignores a stale start/end slotchange delivered after the chip has disconnected', async () => {
    const el = (await fixture(html`<lr-chip><span slot="start">●</span>Tag<span slot="end">■</span></lr-chip>`)) as LyraChip;
    await el.updateComplete;
    const start = el.shadowRoot!.querySelector('[part="start"]') as HTMLElement;
    const end = el.shadowRoot!.querySelector('[part="end"]') as HTMLElement;
    expect(start.hidden).to.be.false;
    expect(end.hidden).to.be.false;

    el.querySelector('[slot="start"]')!.remove();
    el.querySelector('[slot="end"]')!.remove();
    el.remove();
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect(start.hidden, 'a stale start slotchange after disconnect must not flip the start wrapper').to.be.false;
    expect(end.hidden, 'a stale end slotchange after disconnect must not flip the end wrapper').to.be.false;
  });
});

for (const [transition, rebind] of [
  ['disables it', (chip: LyraChip) => { chip.disabled = true; }],
  ['rebinds its value', (chip: LyraChip) => { chip.value = 'replacement'; }],
] as const) {
  it(`retires a toggle when its request listener ${transition}`, async () => {
    const chip = await fixture<LyraChip>(html`<lr-chip toggleable value="original">Filter</lr-chip>`);
    let changes = 0;
    chip.addEventListener('lr-chip-change', () => { changes += 1; });
    chip.addEventListener('lr-chip-toggle-request', () => rebind(chip));

    chip.click();

    expect(chip.selected).to.equal(false);
    expect(changes).to.equal(0);
  });
}

it('keeps the start adornment at its natural width while a long label ellipsizes', async () => {
  const wrap = await fixture(html`<div style="inline-size: 90px">
    <lr-chip><svg slot="start" viewBox="0 0 10 10" style="inline-size: 16px; block-size: 16px"></svg>A very long chip label that cannot fit</lr-chip>
  </div>`);
  const chip = wrap.querySelector('lr-chip') as LyraChip;
  await chip.updateComplete;
  const start = chip.shadowRoot!.querySelector<HTMLElement>('[part="start"]')!;
  expect(start.getBoundingClientRect().width).to.be.at.least(16);
});

it('supports label-display="hidden" while keeping toggle/remove accessible names intact', async () => {
  const el = await fixture<LyraChip>(html`
    <lr-chip toggleable><span slot="start">●</span>Active filter</lr-chip>
  `);
  const label = el.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
  const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle-button"]')!;
  expect(el.labelDisplay).to.equal('visible');
  expect(label.getBoundingClientRect().width).to.be.greaterThan(10);

  el.setAttribute('label-display', 'hidden');
  await el.updateComplete;
  expect(el.labelDisplay).to.equal('hidden');
  expect(label.getBoundingClientRect().width).to.be.at.most(1);
  expect(toggle.getAttribute('aria-label')).to.equal('Active filter');

  el.setAttribute('label-display', 'bogus');
  await el.updateComplete;
  expect(el.labelDisplay).to.equal('visible');
  expect(label.getBoundingClientRect().width).to.be.greaterThan(10);
});

it('preserves forced-colors Highlight/HighlightText on selected toggleable chips during hover', async function () {
  try {
    await setForcedColors('active');
    await nextFrame();
    if (!matchMedia('(forced-colors: active)').matches) this.skip();
    const chip = await fixture<LyraChip>(html`<lr-chip toggleable selected>Active</lr-chip>`);
    const base = chip.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const restingBg = getComputedStyle(base).backgroundColor;
    const restingColor = getComputedStyle(base).color;
    expect(restingBg).to.not.equal(restingColor);
    await hoverUntilMatched(base, 'selected chip base never hovered');
    expect(getComputedStyle(base).backgroundColor, 'hover must keep Highlight fill').to.equal(restingBg);
    expect(getComputedStyle(base).color, 'hover must keep HighlightText foreground').to.equal(restingColor);
    expect(getComputedStyle(base).outlineStyle, 'hover shows distinct forced-colors outline').to.equal('solid');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});
