import { fixture, expect, html, nextFrame, waitUntil } from '@open-wc/testing';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-option.js';
import '../../lr-combobox.js';
import '../../lr-select.js';
import type { LyraOption } from '../../lr-option.js';
import {
  RESET_OPTION_SELECTED_FROM_OWNER,
  SET_OPTION_SELECTED_FROM_OWNER,
} from '../../../internal/option-selection.js';
import { roundedCenterOf as centerOf } from '../../../../test/geometry.js';

const supportsCustomStates = (() => {
  try {
    return typeof CustomStateSet === 'function';
  } catch {
    return false;
  }
})();

const supportsStateSelector = (() => {
  try {
    document.createElement('div').matches(':state(probe)');
    return true;
  } catch {
    return false;
  }
})();

function part(el: LyraOption, name: string): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
}

it('establishes the shared --lr-* design tokens on its own host', async () => {
  const el = (await fixture(html`<lr-option value="a">A</lr-option>`)) as LyraOption;
  const text = getComputedStyle(el).getPropertyValue('--lr-color-text').trim();
  expect(text).to.not.equal('');
});

it('reflects the pinned Web Awesome value property', async () => {
  const el = (await fixture(html`<lr-option>Alpha</lr-option>`)) as LyraOption;
  el.value = 'alpha';
  await el.updateComplete;
  expect(el.getAttribute('value')).to.equal('alpha');
});

it('reflects the pinned Web Awesome disabled property in both directions', async () => {
  const el = (await fixture(html`<lr-option>Alpha</lr-option>`)) as LyraOption;
  el.disabled = true;
  await el.updateComplete;
  expect(el.getAttribute('disabled')).to.equal('');

  el.removeAttribute('disabled');
  await el.updateComplete;
  expect(el.disabled).to.equal(false);
});

it('keeps owner synchronization pristine and clears consumer selectedness dirtiness on reset', async () => {
  const el = (await fixture(html`<lr-option value="a">Alpha</lr-option>`)) as LyraOption;

  el[SET_OPTION_SELECTED_FROM_OWNER](false);
  el.defaultSelected = true;
  expect(el.selected, 'an owner sync does not block a later default from reaching live state').to.be.true;

  el.selected = false;
  el.defaultSelected = false;
  expect(el.selected, 'a consumer selected IDL write remains live when the default changes').to.be.false;

  el[RESET_OPTION_SELECTED_FROM_OWNER](false);
  el.defaultSelected = true;
  expect(el.selected, 'reset clears dirtiness so later defaults reach live state again').to.be.true;
});

it('resolves label from the label attribute when present', async () => {
  const el = (await fixture(html`<lr-option value="a" label="Alpha">A</lr-option>`)) as LyraOption;
  expect(el.label).to.equal('Alpha');
});

it('falls back to text content when the label attribute is absent', async () => {
  const el = (await fixture(html`<lr-option value="a">Alpha</lr-option>`)) as LyraOption;
  expect(el.label).to.equal('Alpha');
});

it('distinguishes hidden label sources from the picker’s own hidden option slot', async () => {
  const root = await fixture<HTMLElement>(html`<div>
    <span hidden><span id="external">Blue<i hidden>berry</i></span></span>
    <lr-select label="Choose"><lr-option value="a"><b aria-labelledby="local external"
      ><span id="local">Fresh<i hidden>extra</i></span></b></lr-option></lr-select>
  </div>`);
  const option = root.querySelector('lr-option')!;
  await option.updateComplete;
  expect(option.defaultLabel.replace(/\s+/g, '')).to.equal('FreshBlueberry');
});

it('falls back to text content when the label attribute is present but empty', async () => {
  const el = (await fixture(html`<lr-option value="a" label="">Alpha</lr-option>`)) as LyraOption;
  expect(el.label).to.equal('Alpha');
});

it('accepts label as a settable property and notifies an owning picker', async () => {
  const el = (await fixture(html`<lr-option value="a">Alpha</lr-option>`)) as LyraOption;
  let changes = 0;
  el.addEventListener('lr-option-change', () => changes++);

  el.label = 'Manual label';
  await el.updateComplete;

  expect(el.label).to.equal('Manual label');
  expect(el.getAttribute('label'), 'property writes stay property-only').to.equal(null);
  expect(changes).to.equal(1);
});

it('keeps content observation active without registering it again for explicit label updates', async () => {
  const el = await fixture<LyraOption>(html`<lr-option label="Manual"><span>Original</span></lr-option>`);
  await nextFrame();
  const observe = MutationObserver.prototype.observe;
  let registrations = 0;
  MutationObserver.prototype.observe = function (target, options) {
    if (target === el) registrations += 1;
    return observe.call(this, target, options);
  };
  try {
    el.label = 'Changed manual';
    await el.updateComplete;
    expect(el.label).to.equal('Changed manual');
    expect(registrations, 'metadata does not change the observed content tree').to.equal(0);
    el.querySelector('span')!.textContent = 'Changed content';
    await waitUntil(() => el.defaultLabel === 'Changed content');
    expect(el.getTextLabel()).to.equal('Changed content');
    expect(el.label).to.equal('Changed manual');
    el.label = '';
    await el.updateComplete;
    expect(el.label).to.equal('Changed content');
  } finally {
    MutationObserver.prototype.observe = observe;
  }
});

it('keeps newly assigned label descendants observed after a simultaneous explicit label update and synchronous read', async () => {
  const el = await fixture<LyraOption>(html`<lr-option label="Manual">Original</lr-option>`);
  await nextFrame();
  const nested = document.createElement('span');
  nested.attachShadow({ mode: 'open' }).innerHTML = '<span>Nested label</span>';
  el.replaceChildren(nested);
  el.label = 'Updated manual';
  expect(el.defaultLabel).to.equal('Nested label');
  await el.updateComplete;
  await nextFrame();
  nested.shadowRoot!.querySelector('span')!.textContent = 'Changed nested label';
  await waitUntil(() => el.defaultLabel === 'Changed nested label');
  expect(el.getTextLabel()).to.equal('Changed nested label');
  el.label = '';
  await el.updateComplete;
  expect(el.label).to.equal('Changed nested label');
  nested.hidden = true;
  await waitUntil(() => el.label === '');
  nested.hidden = false;
  await waitUntil(() => el.label === 'Changed nested label');
});

it('derives defaultLabel and getTextLabel() from plain default-slot text only', async () => {
  const el = (await fixture(html`
    <lr-option value="a">
      <span slot="start">Start adornment</span>
      <span slot="prefix">Prefix adornment</span>
      Alpha <strong>Beta</strong>
      <span slot="end">End adornment</span>
      <span slot="suffix">Suffix adornment</span>
    </lr-option>
  `)) as LyraOption;

  expect(el.defaultLabel).to.equal('Alpha Beta');
  expect(el.getTextLabel()).to.equal('Alpha Beta');
});

it('notifies and updates defaultLabel when a direct slotted descendant mutates in place', async () => {
  const el = (await fixture(html`<lr-option><span data-label></span></lr-option>`)) as LyraOption;
  const assigned = el.querySelector('[data-label]') as HTMLElement;
  let changes = 0;
  el.addEventListener('lr-option-change', () => changes++);
  expect(el.defaultLabel).to.equal('');

  assigned.textContent = 'Direct option label';
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;
  expect(el.defaultLabel).to.equal('Direct option label');
  expect(changes).to.be.greaterThan(0);
});

it('tracks flattened accessible defaultLabel content through a forwarding slot', async () => {
  const details = (await fixture(html`
    <details open>
      <summary>Forwarded option fixture</summary>
      <div><span data-label></span></div>
    </details>
  `)) as HTMLDetailsElement;
  const wrapper = details.querySelector('div')!;
  const root = wrapper.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      :host(.hide-forwarded-label) slot::slotted([data-label]) { display: none; }
      slot::slotted([data-label]) {
        visibility: var(--forwarded-label-visibility, visible);
      }
    </style>
    <lr-option>
      <slot><span>Forwarding fallback</span></slot>
    </lr-option>
  `;
  const el = root.querySelector('lr-option') as LyraOption;
  const assigned = wrapper.querySelector('[data-label]') as HTMLElement;
  const forwardingSlot = el.querySelector('slot')!;
  const settle = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
  };

  el.label = 'Explicit picker label';
  await settle();
  expect(el.defaultLabel, 'an empty assignment suppresses slot fallback').to.equal('');
  expect(el.label).to.equal('Explicit picker label');

  assigned.textContent = 'Forwarded option label';
  await settle();
  expect(el.defaultLabel).to.equal('Forwarded option label');

  assigned.textContent = '';
  await settle();
  expect(el.defaultLabel).to.equal('');

  assigned.setAttribute('aria-label', 'Forwarded accessible name');
  await settle();
  expect(el.defaultLabel).to.equal('Forwarded accessible name');

  assigned.setAttribute('aria-hidden', ' TRUE ');
  await settle();
  expect(el.defaultLabel).to.equal('');

  assigned.removeAttribute('aria-hidden');
  assigned.style.display = 'none';
  await settle();
  expect(el.defaultLabel).to.equal('');

  assigned.style.removeProperty('display');
  assigned.hidden = true;
  await settle();
  expect(el.defaultLabel).to.equal('');

  assigned.hidden = false;
  await settle();
  expect(el.defaultLabel).to.equal('Forwarded accessible name');
  expect(el.label, 'the explicit public label remains authoritative').to.equal(
    'Explicit picker label',
  );

  let cachedLabel = el.defaultLabel;
  const cacheLabel = (): void => {
    cachedLabel = el.defaultLabel;
  };
  el.addEventListener('lr-option-change', cacheLabel);

  wrapper.setAttribute('aria-hidden', ' TRUE ');
  await settle();
  expect(cachedLabel, 'a hard-hidden forwarding host prunes its assigned label').to.equal('');

  wrapper.removeAttribute('aria-hidden');
  await settle();
  expect(cachedLabel).to.equal('Forwarded accessible name');

  details.open = false;
  await settle();
  expect(cachedLabel, 'a closed details ancestor prunes non-summary forwarded content').to.equal('');

  details.open = true;
  await settle();
  expect(cachedLabel).to.equal('Forwarded accessible name');

  wrapper.classList.add('hide-forwarded-label');
  await settle();
  expect(cachedLabel, 'a forwarding-host class mutation invalidates an owner cache').to.equal('');

  wrapper.classList.remove('hide-forwarded-label');
  await settle();
  expect(cachedLabel).to.equal('Forwarded accessible name');

  wrapper.style.setProperty('--forwarded-label-visibility', 'hidden');
  await settle();
  expect(cachedLabel, 'a forwarding-host style mutation invalidates an owner cache').to.equal('');

  wrapper.style.removeProperty('--forwarded-label-visibility');
  await settle();
  expect(cachedLabel).to.equal('Forwarded accessible name');
  el.removeEventListener('lr-option-change', cacheLabel);

  forwardingSlot.setAttribute('aria-hidden', 'true');
  await settle();
  expect(el.defaultLabel, 'a hidden forwarding slot prunes its flattened assignment').to.equal('');

  forwardingSlot.removeAttribute('aria-hidden');
  forwardingSlot.style.display = 'none';
  await settle();
  expect(el.defaultLabel).to.equal('');

  forwardingSlot.style.removeProperty('display');
  await settle();
  expect(el.defaultLabel).to.equal('Forwarded accessible name');

  const reassigned = new Promise<void>((resolve) =>
    forwardingSlot.addEventListener('slotchange', () => resolve(), { once: true }),
  );
  assigned.remove();
  await reassigned;
  await settle();
  expect(el.defaultLabel).to.equal('Forwarding fallback');
});

it('tracks composed exposure for a forwarded root Text node', async () => {
  const details = (await fixture(html`
    <details open>
      <summary>Forwarded text fixture</summary>
      <div>Forwarded option text</div>
    </details>
  `)) as HTMLDetailsElement;
  const wrapper = details.querySelector('div')!;
  const root = wrapper.attachShadow({ mode: 'open' });
  root.innerHTML = '<lr-option><slot></slot></lr-option>';
  const el = root.querySelector('lr-option') as LyraOption;
  const settle = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
  };
  let cachedLabel = el.defaultLabel;
  el.addEventListener('lr-option-change', () => {
    cachedLabel = el.defaultLabel;
  });

  await settle();
  expect(cachedLabel).to.equal('Forwarded option text');

  wrapper.hidden = true;
  await settle();
  expect(cachedLabel, 'a hard-hidden composed parent prunes a forwarded root Text node').to.equal(
    '',
  );

  wrapper.hidden = false;
  await settle();
  expect(cachedLabel).to.equal('Forwarded option text');

  details.open = false;
  await settle();
  expect(cachedLabel, 'a closed details ancestor prunes a forwarded root Text node').to.equal('');

  details.open = true;
  await settle();
  expect(cachedLabel).to.equal('Forwarded option text');
});

for (const pickerTag of ['lr-select', 'lr-combobox'] as const) {
  it(`keeps a forwarded label readable through ${pickerTag}'s hidden data-source slot`, async () => {
    const details = (await fixture(html`
      <details open>
        <summary>Forwarded picker fixture</summary>
        <div><span data-label>Forwarded picker label</span></div>
      </details>
    `)) as HTMLDetailsElement;
    const wrapper = details.querySelector('div')!;
    const root = wrapper.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <${pickerTag}>
        <lr-option value="forwarded"><slot></slot></lr-option>
      </${pickerTag}>
    `;
    const picker = root.querySelector(pickerTag) as HTMLElement & {
      updateComplete: Promise<boolean>;
    };
    const el = root.querySelector('lr-option') as LyraOption;
    const assigned = wrapper.querySelector('[data-label]')!;
    const settle = async (): Promise<void> => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      await Promise.all([picker.updateComplete, el.updateComplete]);
    };
    let cachedLabel = el.defaultLabel;
    el.addEventListener('lr-option-change', () => {
      cachedLabel = el.defaultLabel;
    });

    await settle();
    expect(el.assignedSlot?.hidden, 'the picker really owns an intentionally hidden source slot').to
      .be.true;
    expect(el.defaultLabel).to.equal('Forwarded picker label');
    expect(cachedLabel).to.equal('Forwarded picker label');

    assigned.textContent = 'Updated picker label';
    await settle();
    expect(cachedLabel).to.equal('Updated picker label');

    wrapper.setAttribute('aria-hidden', 'true');
    await settle();
    expect(cachedLabel, 'consumer-owned source ancestry still prunes the forwarded label').to.equal(
      '',
    );

    wrapper.removeAttribute('aria-hidden');
    await settle();
    expect(cachedLabel).to.equal('Updated picker label');

    details.open = false;
    await settle();
    expect(cachedLabel, 'closed source-side details content remains pruned').to.equal('');

    details.open = true;
    await settle();
    expect(cachedLabel).to.equal('Updated picker label');
  });
}

it('constructs its label observer in the adopted owner realm', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameWindow = frame.contentWindow!;
  const frameDocument = frame.contentDocument!;
  const observerDescriptor = Object.getOwnPropertyDescriptor(frameWindow, 'MutationObserver');
  const NativeMutationObserver = frameWindow.MutationObserver;
  let constructions = 0;
  let adoptedTarget: LyraOption | undefined;
  let labelHostObservations = 0;
  class TrackingMutationObserver extends NativeMutationObserver {
    constructor(callback: MutationCallback) {
      super(callback);
      constructions += 1;
    }
    override observe(target: Node, options?: MutationObserverInit): void {
      if (
        target === adoptedTarget &&
        options?.childList &&
        options.characterData &&
        options.subtree
      ) labelHostObservations += 1;
      super.observe(target, options);
    }
  }
  Object.defineProperty(frameWindow, 'MutationObserver', {
    configurable: true,
    value: TrackingMutationObserver,
  });
  const el = (await fixture(html`<lr-option><span>Parent label</span></lr-option>`)) as LyraOption;
  adoptedTarget = el;
  el.remove();
  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    expect(constructions).to.be.greaterThan(0);
    expect(labelHostObservations).to.be.greaterThan(0);
    expect(el.defaultLabel).to.equal('Parent label');
    el.querySelector('span')!.textContent = 'Adopted label';
    await waitUntil(() => el.defaultLabel === 'Adopted label');
  } finally {
    el.remove();
    if (observerDescriptor) {
      Object.defineProperty(frameWindow, 'MutationObserver', observerDescriptor);
    } else {
      Reflect.deleteProperty(frameWindow, 'MutationObserver');
    }
    frame.remove();
  }
});

it('keeps the manual WA label distinct from the generated default label', async () => {
  const el = (await fixture(
    html`<lr-option value="a" label="Search label"><strong>Visible label</strong></lr-option>`,
  )) as LyraOption;

  expect(el.label).to.equal('Search label');
  expect(el.defaultLabel).to.equal('Visible label');
  expect(el.getTextLabel(), 'Shoelace method remains content-derived').to.equal('Visible label');
});

it('renders the complete WA and Shoelace slot and part anatomy', async () => {
  const el = (await fixture(html`<lr-option value="a">Alpha</lr-option>`)) as LyraOption;

  expect((part(el, 'base')) != null).to.equal(true);
  expect((part(el, 'checked-icon')) != null).to.equal(true);
  expect(part(el, 'label').querySelector('slot:not([name])')).to.exist;
  expect((part(el, 'start')) === (part(el, 'prefix'))).to.equal(true);
  expect(part(el, 'start').querySelector('slot[name="start"]')).to.exist;
  expect(part(el, 'start').querySelector('slot[name="prefix"]')).to.exist;
  expect((part(el, 'end')) === (part(el, 'suffix'))).to.equal(true);
  expect(part(el, 'end').querySelector('slot[name="end"]')).to.exist;
  expect(part(el, 'end').querySelector('slot[name="suffix"]')).to.exist;
});

it('projects both adornment vocabularies without leaving empty wrapper gaps', async () => {
  const el = (await fixture(html`
    <lr-option value="a">
      <span slot="prefix" id="prefix">Prefix</span>
      Alpha
      <span slot="end" id="end">End</span>
    </lr-option>
  `)) as LyraOption;
  await el.updateComplete;

  const start = part(el, 'start');
  const end = part(el, 'end');
  expect(start.hidden).to.equal(false);
  expect(end.hidden).to.equal(false);
  expect(start.querySelector<HTMLSlotElement>('slot[name="prefix"]')!.assignedElements()[0]?.id).to.equal(
    'prefix',
  );
  expect(end.querySelector<HTMLSlotElement>('slot[name="end"]')!.assignedElements()[0]?.id).to.equal('end');

  el.querySelector('#prefix')!.remove();
  el.querySelector('#end')!.remove();
  await new Promise<void>((resolve) => setTimeout(resolve));
  await el.updateComplete;
  expect(start.hidden).to.equal(true);
  expect(end.hidden).to.equal(true);
});

it('shows the checked icon only for a selected option', async () => {
  const el = (await fixture(html`<lr-option value="a">Alpha</lr-option>`)) as LyraOption;
  const checkedIcon = part(el, 'checked-icon');
  expect(checkedIcon.hidden).to.equal(true);

  el.selected = true;
  await el.updateComplete;
  expect(checkedIcon.hidden).to.equal(false);
  expect(checkedIcon.querySelector('svg')?.getAttribute('aria-hidden')).to.equal('true');
});

it('keeps adversarial interactive start/end adornments inside inert presentation wrappers', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <button id="outside" type="button">Outside</button>
      <lr-option value="a">
        <button id="start-action" slot="start" type="button">Start action</button>
        Alpha
        <a id="end-action" slot="end" href="#end">End action</a>
      </lr-option>
    </div>
  `);
  const el = wrapper.querySelector('lr-option') as LyraOption;
  const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
  const start = wrapper.querySelector<HTMLButtonElement>('#start-action')!;
  const end = wrapper.querySelector<HTMLAnchorElement>('#end-action')!;
  await el.updateComplete;
  const presentations = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[aria-hidden="true"][inert]')];
  expect(presentations.length).to.be.at.least(2);

  outside.focus();
  start.focus();
  end.focus();
  expect(wrapper.ownerDocument.activeElement?.id).to.equal('outside');
});

it('keeps defaultSelected attribute state separate from the live selected property', async () => {
  const el = (await fixture(html`<lr-option value="a" selected>Alpha</lr-option>`)) as LyraOption;

  expect(el.defaultSelected).to.equal(true);
  expect(el.selected).to.equal(true);
  expect(el.hasAttribute('selected')).to.equal(true);

  el.selected = false;
  await el.updateComplete;
  expect(el.defaultSelected, 'the reset default remains declared').to.equal(true);
  expect(el.selected, 'the live state can diverge').to.equal(false);
  expect(el.hasAttribute('selected'), 'live writes do not rewrite the default attribute').to.equal(true);

  el.defaultSelected = false;
  await el.updateComplete;
  expect(el.defaultSelected).to.equal(false);
  expect(el.selected, 'a dirty live state is not overwritten by a default write').to.equal(false);
  expect(el.hasAttribute('selected'), 'the pinned property is not reflected').to.equal(true);
});

it('publishes selected and disabled through states and ElementInternals ARIA', async function () {
  if (!supportsCustomStates || !supportsStateSelector) this.skip();
  const el = (await fixture(html`<lr-option value="a">Alpha</lr-option>`)) as LyraOption;
  const internals = (el as unknown as { optionInternals: ElementInternals }).optionInternals;

  expect(internals.role).to.equal('option');
  expect(internals.ariaSelected).to.equal('false');
  expect(internals.ariaDisabled).to.equal('false');
  expect(el.matches(':state(selected)')).to.equal(false);
  expect(el.matches(':state(disabled)')).to.equal(false);

  el.selected = true;
  el.disabled = true;
  await el.updateComplete;
  expect(internals.ariaSelected).to.equal('true');
  expect(internals.ariaDisabled).to.equal('true');
  expect(el.matches(':state(selected)')).to.equal(true);
  expect(el.matches(':state(disabled)')).to.equal(true);
});

it('publishes hover while the pointer is over the option', async function () {
  if (!supportsCustomStates || !supportsStateSelector) this.skip();
  const el = (await fixture(html`<lr-option value="a">Alpha</lr-option>`)) as LyraOption;

  el.dispatchEvent(new Event('pointerenter'));
  expect(el.matches(':state(hover)')).to.equal(true);
  el.dispatchEvent(new Event('pointerleave'));
  expect(el.matches(':state(hover)')).to.equal(false);
});

it('publishes current while the host is the roving-focus target', async function () {
  if (!supportsCustomStates || !supportsStateSelector) this.skip();
  const el = (await fixture(html`<lr-option value="a" tabindex="-1">Alpha</lr-option>`)) as LyraOption;

  el.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
  expect(el.matches(':state(current)')).to.equal(true);
  el.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
  expect(el.matches(':state(current)')).to.equal(false);
});

it('uses --current-text-color for the keyboard-current state', async function () {
  if (!supportsCustomStates || !supportsStateSelector) this.skip();
  const el = (await fixture(html`
    <lr-option value="a" style="--current-text-color: rgb(1, 2, 3)">Alpha</lr-option>
  `)) as LyraOption;

  el.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
  expect(getComputedStyle(part(el, 'base')).color).to.equal('rgb(1, 2, 3)');
});

it('lets a consumer retint current and selected option paint independently', async function () {
  if (!supportsCustomStates || !supportsStateSelector) this.skip();
  const el = (await fixture(html`
    <lr-option
      value="a"
      style="--lr-option-current-bg: rgb(1, 2, 3); --lr-option-current-color: rgb(4, 5, 6); --lr-option-selected-font-weight: 800; --lr-option-checked-icon-color: rgb(7, 8, 9)"
    >Alpha</lr-option>
  `)) as LyraOption;
  el.selected = true;
  el.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
  const base = part(el, 'base');
  const checkedIcon = part(el, 'checked-icon');
  expect(getComputedStyle(base).backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(base).color).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(base).fontWeight).to.equal('800');
  expect(getComputedStyle(checkedIcon).color).to.equal('rgb(7, 8, 9)');
});

it('resets transient current and hover states across disconnect/reconnect', async function () {
  if (!supportsCustomStates || !supportsStateSelector) this.skip();
  const el = (await fixture(html`<lr-option value="a">Alpha</lr-option>`)) as LyraOption;
  el.dispatchEvent(new Event('pointerenter'));
  el.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
  expect(el.matches(':state(hover)')).to.equal(true);
  expect(el.matches(':state(current)')).to.equal(true);

  el.remove();
  expect(el.matches(':state(hover)')).to.equal(false);
  expect(el.matches(':state(current)')).to.equal(false);
  document.body.append(el);
  await el.updateComplete;
  expect(el.matches(':state(hover)')).to.equal(false);
  expect(el.matches(':state(current)')).to.equal(false);
});

it('exposes sub and dotColor properties, empty by default', async () => {
  const el = (await fixture(html`<lr-option value="a">A</lr-option>`)) as LyraOption;
  expect(el.sub).to.equal('');
  expect(el.dotColor).to.equal('');
});

it('reflects sub and dot-color attributes onto their properties', async () => {
  const el = (await fixture(
    html`<lr-option value="a" sub="Running" dot-color="green">A</lr-option>`,
  )) as LyraOption;
  expect(el.sub).to.equal('Running');
  expect(el.dotColor).to.equal('green');
});

it('leaves data undefined by default', async () => {
  const el = (await fixture(html`<lr-option value="a">A</lr-option>`)) as LyraOption;
  expect(el.data).to.equal(undefined);
});

it('retains an assigned data payload by reference and notifies an owning picker', async () => {
  const el = (await fixture(html`<lr-option value="a">A</lr-option>`)) as LyraOption;
  const payload = { record: 'a' };
  let changes = 0;
  el.addEventListener('lr-option-change', () => changes++);

  el.data = payload;
  await el.updateComplete;

  expect(el.data).to.equal(payload);
  expect(changes).to.equal(1);
});

describe('pressed feedback under a real pointer press', () => {

  it('keeps the pressed background even though the press also makes the option current', async () => {
    const el = (await fixture(html`
      <lr-option data-lr-theme-scope
        value="a"
        tabindex="0"
        style="
          --lr-transition-fast: 0s;
          --lr-option-hover-bg: rgb(4, 5, 6);
          --lr-option-current-bg: rgb(7, 8, 9);
          --lr-option-active-bg: rgb(1, 2, 3);
        "
        >Alpha</lr-option
      >
    `)) as LyraOption;
    await el.updateComplete;
    const base = part(el, 'base');
    const resting = getComputedStyle(base).backgroundColor;
    let becameCurrent: boolean | null = null;
    try {
      await sendMouse({ type: 'move', position: centerOf(base) });
      await waitUntil(
        () => getComputedStyle(base).backgroundColor !== resting,
        'the option never picked up its hover tint',
      );
      await sendMouse({ type: 'down' });
      // The engine-dependent half of this test: a mousedown focuses a focusable element, and the
      // option turns `current` on focusin. Recorded rather than assumed, so a failure says which
      // state actually won.
      becameCurrent = supportsStateSelector ? el.matches(':state(current)') : null;
      await waitUntil(
        () => getComputedStyle(base).backgroundColor === 'rgb(1, 2, 3)',
        `pressed background never reached --lr-option-active-bg (became current: ${becameCurrent})`,
      );
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });
});

it('is accessible', async () => {
  const listbox = await fixture<HTMLElement>(html`
    <div role="listbox" aria-label="Letters">
      <!-- axe-core does not currently project ElementInternals.role into its DOM role walk, so
           repeat the same default role as a content attribute in this harness. -->
      <lr-option role="option" value="a">A</lr-option>
      <lr-option role="option" value="b" disabled>B</lr-option>
    </div>
  `);
  await expect(listbox).to.be.accessible();
  await expect(listbox.querySelector('lr-option')!).to.be.accessible();
});

it('contains unbroken labels and end adornments in a 320px LTR or RTL allocation', async () => {
  const unbroken = 'LocalizedOptionLabel'.repeat(48);
  const adornment = 'OptionMetadata'.repeat(48);
  for (const direction of ['ltr', 'rtl'] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${direction} style="inline-size: 320px; max-inline-size: 320px; overflow: auto">
        <lr-option value="narrow">${unbroken}<span slot="end">${adornment}</span></lr-option>
      </div>
    `);
    const el = wrapper.querySelector('lr-option') as LyraOption;
    const base = part(el, 'base');
    expect(wrapper.scrollWidth, `${direction} wrapper scroll width`).to.be.at.most(wrapper.clientWidth);
    expect(base.scrollWidth, `${direction} base scroll width`).to.be.at.most(base.clientWidth);
  }
});

it('sizes a small start adornment to its content instead of a percentage flex basis', async () => {
  const label = 'New workspace';
  const reference = (await fixture(html`
    <lr-option value="reference" style="inline-size: max-content">${label}</lr-option>
  `)) as LyraOption;
  const naturalLabelWidth = part(reference, 'label').scrollWidth;

  const el = (await fixture(html`
    <lr-option value="workspace" style="inline-size: ${Math.ceil(naturalLabelWidth) + 60}px">
      <svg slot="start" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <circle r="8" cx="8" cy="8"></circle>
      </svg>
      ${label}
    </lr-option>
  `)) as LyraOption;
  await el.updateComplete;

  const startBox = part(el, 'start').getBoundingClientRect();
  const labelPart = part(el, 'label');
  expect(
    startBox.width,
    'the wrapper follows the 16px glyph instead of reserving 40% of the row'
  ).to.be.lessThan(30);
  expect(
    labelPart.scrollWidth,
    'the small glyph does not starve an otherwise fitting label'
  ).to.be.at.most(labelPart.clientWidth + 1);
});

it('keeps a consumer hover retint visible on the option that is also current', async function () {
  if (!supportsCustomStates || !supportsStateSelector) this.skip();
  // :host(:state(hover)) [part~='base'] and :host(:state(current)) [part~='base'] are both
  // (0,3,0), and the current rule is written later, so before the current-qualified hover arm
  // existed the current option ignored --lr-option-hover-bg entirely. In a roving-tabindex
  // listbox the current option is exactly the one the pointer is most likely to be over, so a
  // consumer retinting only the hover token saw no hover response on the row that matters most.
  const el = (await fixture(html`
    <lr-option value="a" style="--lr-option-hover-bg: rgb(1, 2, 3); --lr-option-current-bg: rgb(9, 9, 9)"
      >Alpha</lr-option
    >
  `)) as LyraOption;
  el.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
  expect(el.matches(':state(current)'), 'sanity: option is current').to.equal(true);
  const base = part(el, 'base');
  expect(getComputedStyle(base).backgroundColor, 'current, not hovered').to.equal('rgb(9, 9, 9)');

  el.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false }));
  await el.updateComplete;
  expect(el.matches(':state(hover)'), 'sanity: option is hovered').to.equal(true);
  expect(getComputedStyle(base).backgroundColor, 'current and hovered').to.equal('rgb(1, 2, 3)');
});

/**
 * Regression: a label projected from slotted content must not depend on whether the component
 * currently sits inside a rendered container.
 */
describe('lr-option text label inside a hidden container', () => {
  it('projects bare and element-wrapped labels out of a visibility:hidden container', async () => {
    const el = await fixture<HTMLElement>(html`
      <div style="visibility: hidden">
        <lr-option value="a">Bare Option</lr-option>
        <lr-option value="b"><span>Wrapped Option</span></lr-option>
      </div>
    `);
    await nextFrame();
    await nextFrame();

    const labels = [...el.querySelectorAll('lr-option')].map((option) =>
      (option as unknown as { getTextLabel(): string }).getTextLabel()
    );
    expect(labels).to.deep.equal(['Bare Option', 'Wrapped Option']);
  });

  it('still excludes a display:none decoration from the text label', async () => {
    const el = await fixture<HTMLElement>(html`
      <div style="visibility: hidden">
        <lr-option value="a"
          >Kept<span style="display: none">Dropped</span></lr-option
        >
      </div>
    `);
    await nextFrame();
    await nextFrame();

    const option = el.querySelector('lr-option')!;
    expect(
      (option as unknown as { getTextLabel(): string }).getTextLabel()
    ).to.equal('Kept');
  });
});

// The start/end parts are centred inline-flex boxes, so a long slotted text adornment used to be
// clipped on both sides with an inert ellipsis. The slotted item now carries its own block.
describe('lr-option slotted adornment truncation', () => {
  const LONG = 'Adornment text that is far too long.';

  for (const slot of ['start', 'end'] as const) {
    it(`truncates a long slotted ${slot} text adornment with an ellipsis`, async () => {
      const el = (await fixture(html`
        <lr-option value="a" style="inline-size: 240px"
          >Label<span slot=${slot} id="adornment">${LONG}</span></lr-option
        >
      `)) as LyraOption;
      await el.updateComplete;
      const part = el.shadowRoot!.querySelector(`[part~="${slot}"]`) as HTMLElement;
      const adornment = el.querySelector('#adornment') as HTMLElement;
      const box = adornment.getBoundingClientRect();
      const partBox = part.getBoundingClientRect();
      expect(box.left, 'start edge stays inside the part').to.be.at.least(partBox.left - 0.5);
      expect(box.right, 'end edge stays inside the part').to.be.at.most(partBox.right + 0.5);
      expect(getComputedStyle(adornment).textOverflow).to.equal('ellipsis');
      expect(adornment.scrollWidth > adornment.clientWidth, 'text overflows its box').to.equal(true);
    });
  }
});

describe('lr-option label observation cost', () => {
  it('ignores ancestor attributes that cannot change a direct label but still reports ancestor inert', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-option value="a">Alpha</lr-option></div>`);
    const el = wrapper.querySelector('lr-option') as LyraOption;
    let updates = 0;
    let changes = 0;
    const requestUpdate = el.requestUpdate.bind(el);
    el.requestUpdate = (...args: Parameters<LyraOption['requestUpdate']>) => {
      updates += 1;
      return requestUpdate(...args);
    };
    el.addEventListener('lr-option-change', () => changes++);
    wrapper.classList.add('x');
    wrapper.style.color = 'red';
    wrapper.setAttribute('open', '');
    await new Promise<void>((resolve) => setTimeout(resolve));
    expect(updates, 'unrelated ancestor attributes do not re-render the option').to.equal(0);

    wrapper.inert = true;
    await waitUntil(() => changes > 0);
  });

  it('computes the accessible label once per content change, never per read', async () => {
    const el = (await fixture(html`<lr-option value="a">Alpha <strong>Beta</strong></lr-option>`)) as LyraOption;
    const childNodes = Object.getOwnPropertyDescriptor(Node.prototype, 'childNodes')!.get!;
    let walks = 0;
    Object.defineProperty(el, 'childNodes', {
      configurable: true,
      get(this: Node) {
        walks += 1;
        return childNodes.call(this);
      },
    });
    for (let read = 0; read < 5; read++) expect(el.label).to.equal('Alpha Beta');
    expect(walks, 'five reads of an unchanged label').to.equal(0);

    el.append(' Gamma');
    expect(el.label, 'a read right after a mutation is fresh').to.equal('Alpha Beta Gamma');
    expect(el.label).to.equal('Alpha Beta Gamma');
    expect(walks, 'one recomputation for the mutation').to.equal(1);
  });

  it('resolves non-IACVT sizing fallbacks when rendered standalone without ancestor form-control tokens', async () => {
    const option = await fixture<HTMLElement & { updateComplete: Promise<boolean> }>(
      html`<lr-option value="standalone">Standalone option</lr-option>`,
    );
    await option.updateComplete;
    const base = option.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const style = getComputedStyle(base);
    expect(parseFloat(style.minBlockSize)).to.be.at.least(36);
    expect(parseFloat(style.paddingBlockStart)).to.be.greaterThan(0);
    expect(parseFloat(style.paddingInlineStart)).to.be.greaterThan(0);
    expect(parseFloat(style.fontSize)).to.be.greaterThan(0);
    expect(base.getBoundingClientRect().height).to.be.at.least(36);
  });
});
