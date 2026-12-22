import { expect, fixture, html } from '@open-wc/testing';
import './all.js';
import { ROOT_BARREL_TAGS } from './internal/root-registration-allowlist.js';
import { prepareDefaultElement } from '../test/element-contracts.js';
import { focusByKeyboard } from '../test/wtr-focus.js';
import { expectDevWarning } from '../test/expected-dev-warnings.js';

expectDevWarning('lyra-data-grid-missing-accessible-name');
expectDevWarning('lyra-tree-missing-accessible-name');

interface FormAssociatedElement extends HTMLElement {
  updateComplete?: Promise<boolean>;
  readonly willValidate?: boolean;
  checkValidity?: () => boolean;
  setCustomValidity?: (message: string) => void;
  checked?: boolean;
  open?: boolean;
  pressed?: boolean;
}

const FORM_ASSOCIATED_TAGS: readonly string[] = ROOT_BARREL_TAGS.filter((tag) => {
  const ctor = customElements.get(tag) as (CustomElementConstructor & { formAssociated?: boolean }) | undefined;
  return Boolean(ctor?.formAssociated);
});

describe('fieldset disabled same-task contracts', () => {
  it('auto-discovers form-associated custom elements from the root barrel', () => {
    expect(FORM_ASSOCIATED_TAGS.length).to.be.greaterThan(10);
  });

  for (const tag of FORM_ASSOCIATED_TAGS) {
    it(`<${tag}> suppresses :disabled, willValidate, focus(), and click() synchronously under <fieldset disabled>`, async () => {
      const container = await fixture<HTMLDivElement>(html`
        <div>
          <button type="button" id="outside-focus-anchor">Outside</button>
          <form id="contract-form">
            <fieldset id="contract-fieldset"></fieldset>
          </form>
        </div>
      `);
      const outside = container.querySelector<HTMLButtonElement>('#outside-focus-anchor')!;
      const form = container.querySelector<HTMLFormElement>('#contract-form')!;
      const fieldset = container.querySelector<HTMLFieldSetElement>('#contract-fieldset')!;

      const el = document.createElement(tag) as FormAssociatedElement;
      prepareDefaultElement(tag, el);
      fieldset.appendChild(el);
      if (el.updateComplete) await el.updateComplete;

      await focusByKeyboard(outside);
      expect(document.activeElement === outside).to.equal(true, 'precondition: outside anchor holds focus');

      const supportsValidity =
        'willValidate' in el &&
        typeof el.checkValidity === 'function' &&
        typeof el.setCustomValidity === 'function';
      if (supportsValidity) {
        el.setCustomValidity!('Must be valid');
      }

      const checkedBefore = typeof el.checked === 'boolean' ? el.checked : undefined;
      const pressedBefore = typeof el.pressed === 'boolean' ? el.pressed : undefined;
      const openBefore = typeof el.open === 'boolean' ? el.open : undefined;

      const observedEvents: string[] = [];
      const record = (event: Event) => {
        if (event.type === 'submit' || event.type === 'reset') event.preventDefault();
        observedEvents.push(event.type);
      };
      for (const name of ['input', 'change', 'lr-input', 'lr-change', 'lr-show', 'lr-click']) {
        el.addEventListener(name, record);
      }
      form.addEventListener('submit', record);
      form.addEventListener('reset', record);

      const shadowClicks: string[] = [];
      el.shadowRoot?.addEventListener(
        'click',
        (event) => {
          const target = event.target as Element | null;
          shadowClicks.push(target?.tagName.toLowerCase() ?? 'unknown');
        },
        { capture: true },
      );

      // Disable the ancestor fieldset and probe synchronously in the same task — before Lit's
      // async updateComplete has propagated disabled attributes to shadow children.
      fieldset.disabled = true;

      expect(el.matches(':disabled')).to.equal(true, `<${tag}> should match :disabled synchronously`);

      if ('willValidate' in el) {
        expect(el.willValidate).to.equal(false, `<${tag}> willValidate should be false synchronously`);
      }
      if (supportsValidity) {
        expect(el.checkValidity!()).to.equal(
          true,
          `<${tag}> checkValidity() should return true while barred from validation under <fieldset disabled>`,
        );
      }

      el.focus({ preventScroll: true });
      const activeInsideShadow = el.shadowRoot?.activeElement ?? null;
      expect(document.activeElement === outside).to.equal(
        true,
        `<${tag}> focus() moved document.activeElement while disabled by <fieldset disabled>`,
      );
      expect(activeInsideShadow === null).to.equal(
        true,
        `<${tag}> focus() moved shadowRoot.activeElement while disabled by <fieldset disabled>`,
      );

      el.click();
      expect(shadowClicks).to.deep.equal(
        [],
        `<${tag}> click() forwarded into shadow DOM while disabled by <fieldset disabled>: ${shadowClicks.join(', ')}`,
      );
      expect(observedEvents).to.deep.equal(
        [],
        `<${tag}> click() emitted interactive or form events while disabled by <fieldset disabled>: ${observedEvents.join(', ')}`,
      );
      if (checkedBefore !== undefined) {
        expect(el.checked).to.equal(checkedBefore, `<${tag}> click() toggled checked while fieldset-disabled`);
      }
      if (pressedBefore !== undefined) {
        expect(el.pressed).to.equal(pressedBefore, `<${tag}> click() toggled pressed while fieldset-disabled`);
      }
      if (openBefore !== undefined) {
        expect(el.open).to.equal(openBefore, `<${tag}> click() toggled open while fieldset-disabled`);
      }

      // Clean up custom validity and verify re-enabling restores the enabled host state.
      if (supportsValidity) el.setCustomValidity!('');
      fieldset.disabled = false;
      if (el.updateComplete) await el.updateComplete;
      expect(el.matches(':disabled')).to.equal(false, `<${tag}> should clear :disabled after fieldset re-enables`);
    });
  }

  it('<lr-button type="submit"> and <lr-button type="reset"> suppress form actions synchronously under <fieldset disabled>', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form id="btn-form">
        <fieldset id="btn-fieldset">
          <lr-button id="submit-btn" type="submit">Submit</lr-button>
          <lr-button id="reset-btn" type="reset">Reset</lr-button>
        </fieldset>
      </form>
    `);
    const fieldset = form.querySelector<HTMLFieldSetElement>('#btn-fieldset')!;
    const submitBtn = form.querySelector<FormAssociatedElement>('#submit-btn')!;
    const resetBtn = form.querySelector<FormAssociatedElement>('#reset-btn')!;
    await Promise.all([submitBtn.updateComplete, resetBtn.updateComplete]);

    const actions: string[] = [];
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      actions.push('submit');
    });
    form.addEventListener('reset', (event) => {
      event.preventDefault();
      actions.push('reset');
    });

    fieldset.disabled = true;
    submitBtn.click();
    resetBtn.click();
    expect(actions).to.deep.equal([]);
  });
});
