import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraCheckbox } from '../../lr-checkbox.js';
import '../../lr-checkbox.js';
import '../../lr-checkbox-group.js';

for (const attribute of ['error-text']) {
  it(`lr-checkbox safely removes ${attribute} with the empty default and later recovery`, async () => {
    const el = await fixture<LyraCheckbox>('<lr-checkbox></lr-checkbox>');
    const property = attribute === 'help-text' ? 'helpText' : attribute === 'error-text' ? 'errorText' : attribute;
    el.setAttribute(attribute, 'Guidance');
    await el.updateComplete;
    el.removeAttribute(attribute);
    await el.updateComplete;
    expect(Reflect.get(el, property)).to.equal('');
    expect(el.shadowRoot!.textContent?.includes('Guidance')).to.equal(false);
    el.setAttribute(attribute, '');
    await el.updateComplete;
    expect(Reflect.get(el, property)).to.equal('');
    el.setAttribute(attribute, 'Recovered');
    await el.updateComplete;
    expect(el.shadowRoot!.textContent?.includes('Recovered')).to.equal(true);
  });
}

it('exposes invalidity as soon as a toggle leaves a required checkbox unchecked', async () => {
  const el = await fixture<LyraCheckbox>('<lr-checkbox required>Agree</lr-checkbox>');
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  base.click();
  base.click();
  await el.updateComplete;
  expect(base.getAttribute('aria-invalid')).to.equal('true');
  expect(el.hasAttribute('data-invalid')).to.equal(true);
});

it('ignores click() from the blur the platform forces when a fieldset disables it', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>('<fieldset><lr-checkbox>Agree</lr-checkbox></fieldset>');
  const el = fieldset.querySelector<LyraCheckbox>('lr-checkbox')!;
  await el.updateComplete;
  el.focus();
  el.addEventListener('blur', () => el.click());
  fieldset.disabled = true;
  expect(el.checked).to.equal(false);
});

it('accepts with-hint as the presence hint before slot assignment is observable', async () => {
  const el = await fixture<LyraCheckbox>('<lr-checkbox with-hint aria-label="Choice"></lr-checkbox>');
  expect(el.withHint).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part~="hint"]')!.hasAttribute('hidden')).to.equal(false);
});

it('follows a host description element that is replaced under the same id', async () => {
  const wrapper = await fixture<HTMLElement>('<div><span id="d">Old</span><lr-checkbox aria-describedby="d">A</lr-checkbox></div>');
  const el = wrapper.querySelector<LyraCheckbox>('lr-checkbox')!;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector<HTMLElement & { ariaDescribedByElements: Element[] | null }>('[part~="base"]')!;
  const fresh = document.createElement('span');
  fresh.id = 'd';
  wrapper.querySelector('#d')!.replaceWith(fresh);
  await waitUntil(() => base.ariaDescribedByElements?.[0] === fresh, 'the replacement is described');
});

it('reveals the hint region for with-hint before any hint content exists', async () => {
  const el = await fixture<LyraCheckbox>('<lr-checkbox with-hint>Choice</lr-checkbox>');
  expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="hint"]')!.hidden).to.equal(false);
  const plain = await fixture<LyraCheckbox>('<lr-checkbox>Choice</lr-checkbox>');
  expect(plain.shadowRoot!.querySelector<HTMLElement>('[part~="hint"]')!.hidden).to.equal(true);
});

it('ignores click() the moment an ancestor fieldset disables it', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>('<fieldset><lr-checkbox>Choice</lr-checkbox></fieldset>');
  const el = fieldset.querySelector<LyraCheckbox>('lr-checkbox')!;
  await el.updateComplete;
  fieldset.disabled = true;
  el.click();
  expect(el.checked).to.equal(false);
  fieldset.disabled = false;
  el.click();
  expect(el.checked).to.equal(true);
});

describe('lr-checkbox owner-disabled, invalid and naming states', () => {
  const owner = (el: LyraCheckbox): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('.checkbox-owner')!;

  it('renders disabled chrome while an owning group disables it', async () => {
    const group = await fixture<HTMLElement>('<lr-checkbox-group label="Topics" disabled><lr-checkbox>Alpha</lr-checkbox></lr-checkbox-group>');
    const el = group.querySelector<LyraCheckbox>('lr-checkbox')!;
    await el.updateComplete;
    expect(el.matches(':state(disabled)'), 'precondition: group-disabled').to.equal(true);
    const layout = getComputedStyle(el.shadowRoot!.querySelector<HTMLElement>('.checkbox-layout')!);
    expect(Number(layout.opacity) < 1, 'dimmed').to.equal(true);
    expect(layout.cursor).to.equal('not-allowed');
  });

  it('stops reporting aria-invalid while disabled with a retained custom error', async () => {
    const el = await fixture<LyraCheckbox>('<lr-checkbox>Agree</lr-checkbox>');
    el.setCustomValidity('Rejected');
    el.reportValidity();
    await el.updateComplete;
    expect(owner(el).getAttribute('aria-invalid'), 'precondition').to.equal('true');
    el.disabled = true;
    await el.updateComplete;
    expect(owner(el).getAttribute('aria-invalid')).to.equal('false');
    expect(el.hasAttribute('data-invalid')).to.equal(false);
    el.disabled = false;
    await el.updateComplete;
    expect(owner(el).getAttribute('aria-invalid'), 'restored once enabled').to.equal('true');
  });

  it('names an externally labelled box from its label and a slotted one from its content', async () => {
    const wrapper = await fixture<HTMLElement>('<div><label for="external-only-checkbox">Accept terms</label><lr-checkbox id="external-only-checkbox"></lr-checkbox><lr-checkbox>Visible</lr-checkbox><lr-checkbox></lr-checkbox></div>');
    const [external, labelled, bare] = [...wrapper.querySelectorAll<LyraCheckbox>('lr-checkbox')] as [LyraCheckbox, LyraCheckbox, LyraCheckbox];
    await Promise.all([external.updateComplete, labelled.updateComplete, bare.updateComplete]);
    expect(owner(external).getAttribute('aria-label')).to.equal('Accept terms');
    expect(owner(external).hasAttribute('aria-labelledby'), 'external label is not shadowed by hidden empty slot label').to.equal(false);
    expect(owner(labelled).getAttribute('aria-labelledby')).to.equal('checkbox-label');
    expect(owner(bare).getAttribute('aria-labelledby'), 'bare checkbox retains slot label reference').to.equal('checkbox-label');
    const label = wrapper.querySelector('label')!;
    label.remove();
    await waitUntil(() => owner(external).getAttribute('aria-labelledby') === 'checkbox-label');
    expect(owner(external).hasAttribute('aria-label')).to.equal(false);
  });

  it('keeps checked and mixed boxes distinct under forced colors', async () => {
    const wrapper = await fixture<HTMLElement>('<div><lr-checkbox>Off</lr-checkbox><lr-checkbox checked>On</lr-checkbox><lr-checkbox indeterminate>Mixed</lr-checkbox></div>');
    const boxes = [...wrapper.querySelectorAll<LyraCheckbox>('lr-checkbox')];
    await Promise.all(boxes.map((box) => box.updateComplete));
    const fill = (el: LyraCheckbox): string => getComputedStyle(el.shadowRoot!.querySelector<HTMLElement>('[part~="box"]')!).backgroundColor;
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const [off, on, mixed] = boxes.map(fill);
      expect(on, 'checked').not.to.equal(off);
      expect(mixed, 'indeterminate').not.to.equal(off);
    } finally {
      await setForcedColors('none');
    }
  });
});

describe('lr-checkbox request listener mutations', () => {
  for (const mutation of ['detach', 'adopt'] as const) {
    it(`commits nothing when a toggle-request listener ${mutation}s the checkbox`, async () => {
      const wrapper = await fixture<HTMLElement>('<div><lr-checkbox>Agree</lr-checkbox></div>');
      const el = wrapper.querySelector<LyraCheckbox>('lr-checkbox')!;
      const events: string[] = [];
      for (const type of ['input', 'change', 'lr-input', 'lr-change']) el.addEventListener(type, () => events.push(type));
      const other = document.implementation.createHTMLDocument('other');
      el.addEventListener('lr-change-request', () => {
        if (mutation === 'detach') el.remove();
        else other.body.append(el);
      }, { once: true });
      el.shadowRoot!.querySelector<HTMLElement>('.checkbox-owner')!.click();
      expect(el.checked).to.equal(false);
      expect(events).to.deep.equal([]);
    });
  }
});

for (const checked of [false, true]) {
  it(`keeps the invalid edge of a ${checked ? 'checked' : 'unchecked'} checkbox under the pointer`, async () => {
    const el = await fixture<LyraCheckbox>(html`<lr-checkbox ?checked=${checked}
      style="--lr-transition-interactive: none; --lr-checkbox-hover-border-color: rgb(4, 5, 6); --lr-checkbox-active-border-color: rgb(4, 5, 6); --lr-checkbox-invalid-border-color: rgb(1, 2, 3)">Terms</lr-checkbox>`);
    const box = el.shadowRoot!.querySelector<HTMLElement>('[part~="box"]')!;
    const edge = (): string => getComputedStyle(box).borderTopColor;
    try {
      await hoverUntilMatched(box, 'the box was never hovered');
      expect(edge(), 'valid').to.equal('rgb(4, 5, 6)');
      el.toggleAttribute('data-invalid', true);
      expect(edge(), 'hover').to.equal('rgb(1, 2, 3)');
      await sendMouse({ type: 'down' });
      await waitUntil(() => box.matches(':active'), 'the box was never pressed');
      expect(edge(), 'press').to.equal('rgb(1, 2, 3)');
    } finally {
      await resetMouse();
    }
  });
}
