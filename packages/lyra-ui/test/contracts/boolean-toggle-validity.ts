import { expect, fixture } from '@open-wc/testing';
import type { LyraElement } from '../../src/internal/lyra-element.js';
import { withUnavailableInternals } from './form-lifecycle.js';

export type BooleanToggleValidityControl = LyraElement & {
  checked: boolean;
  disabled: boolean;
  required: boolean;
  size: string;
  value: string | null;
  readonly form: HTMLFormElement | null;
  readonly validity: ValidityState;
  readonly validationMessage: string;
  checkValidity(): boolean;
  reportValidity(): boolean;
  setCustomValidity(message: string): void;
  resetValidity(): void;
  click(): void;
};

export const supportsCustomStates = (() => {
  try {
    return typeof CustomStateSet === 'function';
  } catch {
    return false;
  }
})();

export const supportsStateSelector = (() => {
  try {
    document.createElement('div').matches(':state(x)');
    return true;
  } catch {
    return false;
  }
})();

/**
 * Records every write reaching `checked`'s own setter on one instance, then restores the
 * prototype accessor. Distinguishes "never flipped" from "flipped and snapped back".
 */
export function recordCheckedWrites(control: { checked: boolean }): {
  writes: boolean[];
  release: () => void;
} {
  let owner = Object.getPrototypeOf(control) as object;
  while (!Object.prototype.hasOwnProperty.call(owner, 'checked')) {
    owner = Object.getPrototypeOf(owner) as object;
  }
  const descriptor = Object.getOwnPropertyDescriptor(owner, 'checked')!;
  const writes: boolean[] = [];
  Object.defineProperty(control, 'checked', {
    configurable: true,
    get: () => descriptor.get!.call(control) as boolean,
    set: (next: boolean) => {
      writes.push(Boolean(next));
      descriptor.set!.call(control, next);
    },
  });
  return {
    writes,
    release: () => {
      delete (control as unknown as Record<string, unknown>)['checked'];
    },
  };
}

export interface BooleanToggleValidityContractOptions {
  readonly tagName: 'lr-checkbox' | 'lr-switch';
  readonly geometryPart: 'box' | 'track';
  readonly customErrorMessage: string;
  readonly recheckAfterRefusedToggle: (el: BooleanToggleValidityControl) => void;
}

export function describeBooleanToggleValidityContracts(options: BooleanToggleValidityContractOptions): void {
  const {
    tagName,
    geometryPart,
    customErrorMessage,
    recheckAfterRefusedToggle,
  } = options;

  async function mount(
    attrs: Record<string, string | boolean> = {},
    config?: { text?: string },
  ): Promise<BooleanToggleValidityControl> {
    const el = document.createElement(tagName) as BooleanToggleValidityControl;
    for (const [key, val] of Object.entries(attrs)) {
      if (val === true) el.setAttribute(key, '');
      else if (typeof val === 'string') el.setAttribute(key, val);
    }
    el.textContent = config?.text ?? 'Label';
    return fixture<BooleanToggleValidityControl>(el);
  }

  async function mountInForm(attrs: Record<string, string | boolean>): Promise<{
    form: HTMLFormElement;
    el: BooleanToggleValidityControl;
  }> {
    const form = document.createElement('form');
    const el = document.createElement(tagName) as BooleanToggleValidityControl;
    for (const [key, val] of Object.entries(attrs)) {
      if (val === true) el.setAttribute(key, '');
      else if (typeof val === 'string') el.setAttribute(key, val);
    }
    el.textContent = 'Agree';
    form.append(el);
    const mounted = await fixture<HTMLFormElement>(form);
    const control = mounted.querySelector(tagName) as BooleanToggleValidityControl;
    await control.updateComplete;
    return { form: mounted, el: control };
  }

  describe('ElementInternals availability', () => {
    it('does not throw when constructed in an environment without a real ElementInternals implementation', () => {
      withUnavailableInternals(() => {
        let el: BooleanToggleValidityControl | undefined;
        expect(() => {
          el = document.createElement(tagName) as BooleanToggleValidityControl;
        }).to.not.throw();
        expect(el!.checkValidity()).to.be.true;
        expect(el!.form === null).to.equal(true);
      });
    });
  });

  describe(`ElementInternals fallback (${tagName})`, () => {
    const withoutAttachInternals = async (
      impl: undefined | (() => never),
      assertion: (el: BooleanToggleValidityControl) => void | Promise<void>,
    ): Promise<void> => {
      const proto = HTMLElement.prototype as unknown as { attachInternals?: unknown };
      const original = proto.attachInternals;
      if (impl === undefined) delete proto.attachInternals;
      else proto.attachInternals = impl;
      try {
        const el = await mount();
        await el.updateComplete;
        await assertion(el);
      } finally {
        proto.attachInternals = original;
      }
    };

    it('answers inertly when attachInternals is missing', async () => {
      await withoutAttachInternals(undefined, async el => {
        const internals = (el as unknown as { internals: ElementInternals }).internals;
        expect(internals.form === null).to.equal(true);
        expect(internals.willValidate).to.be.false;
        expect(internals.validationMessage).to.equal('');
        expect(internals.checkValidity()).to.be.true;
        expect(internals.reportValidity()).to.be.true;
        expect(() => internals.setFormValue('x')).to.not.throw();
        expect(() => internals.setValidity({}, '')).to.not.throw();
        el.checked = true;
        await el.updateComplete;
      });
    });

    it('answers inertly when attachInternals throws', async () => {
      await withoutAttachInternals(
        () => {
          throw new DOMException('unsupported');
        },
        el => {
          const internals = (el as unknown as { internals: ElementInternals }).internals;
          expect(internals.willValidate).to.be.false;
          expect(internals.reportValidity()).to.be.true;
          expect(internals.checkValidity()).to.be.true;
        },
      );
    });
  });

  describe(`${tagName} shared size tiers`, () => {
    async function partRect(size: string): Promise<DOMRect> {
      const el = await mount({ size });
      await el.updateComplete;
      return el.shadowRoot!.querySelector<HTMLElement>(`[part~="${geometryPart}"]`)!.getBoundingClientRect();
    }

    it('defaults to the "m" tier and reflects it', async () => {
      const el = await mount();
      await el.updateComplete;
      expect(el.size).to.equal('m');
      expect(el.getAttribute('size')).to.equal('m');
    });

    it(`grows the rendered ${geometryPart} from size="s" to size="l"`, async () => {
      const small = await partRect('s');
      const large = await partRect('l');
      expect(large.width).to.be.greaterThan(small.width);
      expect(large.height).to.be.greaterThan(small.height);
    });

    it('renders "small"/"large" at the same geometry as "s"/"l"', async () => {
      const s = await partRect('s');
      const small = await partRect('small');
      const l = await partRect('l');
      const large = await partRect('large');
      expect(small.width).to.be.closeTo(s.width, 0.5);
      expect(large.width).to.be.closeTo(l.width, 0.5);
    });

    it('is accessible at a non-default tier', async () => {
      const el = await mount({ size: 'l' });
      await el.updateComplete;
      await expect(el).to.be.accessible();
    });
  });

  describe(`${tagName} validity custom states`, () => {
    it('publishes required/optional and valid/invalid from the first render', async function () {
      if (!supportsCustomStates || !supportsStateSelector) this.skip();
      const el = await mount({ required: true });
      await el.updateComplete;
      expect(el.matches(':state(required)'), 'required').to.be.true;
      expect(el.matches(':state(optional)'), 'optional').to.be.false;
      expect(el.matches(':state(invalid)'), 'invalid').to.be.true;
      expect(el.matches(':state(valid)'), 'valid').to.be.false;

      const optional = await mount();
      await optional.updateComplete;
      expect(optional.matches(':state(optional)')).to.be.true;
      expect(optional.matches(':state(required)')).to.be.false;
      expect(optional.matches(':state(valid)')).to.be.true;
    });

    it('withholds user-valid/user-invalid until the user has actually interacted', async function () {
      if (!supportsCustomStates || !supportsStateSelector) this.skip();
      const el = await mount({ required: true });
      await el.updateComplete;
      expect(el.matches(':state(invalid)')).to.be.true;
      expect(el.matches(':state(user-invalid)'), 'pristine required must not read as an error').to.be.false;
      expect(el.matches(':state(user-valid)')).to.be.false;

      el.click();
      await el.updateComplete;
      expect(el.checked).to.be.true;
      expect(el.matches(':state(valid)')).to.be.true;
      expect(el.matches(':state(user-valid)'), 'user-valid after a real toggle').to.be.true;
      expect(el.matches(':state(user-invalid)')).to.be.false;
    });

    it('counts a reportValidity() call as interaction', async function () {
      if (!supportsCustomStates || !supportsStateSelector) this.skip();
      const el = await mount({ required: true });
      await el.updateComplete;
      expect(el.matches(':state(user-invalid)')).to.be.false;
      el.reportValidity();
      expect(el.matches(':state(user-invalid)')).to.be.true;
    });

    it('goes pristine again after a form reset', async function () {
      if (!supportsCustomStates || !supportsStateSelector) this.skip();
      const { form, el } = await mountInForm({ name: 'terms', required: true });
      el.reportValidity();
      expect(el.matches(':state(user-invalid)')).to.be.true;
      form.reset();
      await el.updateComplete;
      expect(el.matches(':state(user-invalid)'), 'reset returns the control to pristine').to.be.false;
      expect(el.matches(':state(invalid)'), 'still intrinsically invalid, just not user-invalid').to.be.true;
    });
  });

  describe(`${tagName} setCustomValidity()`, () => {
    it('blocks form submission and becomes the validationMessage', async () => {
      const { form, el } = await mountInForm({ name: 'terms', value: 'yes', checked: true });
      let submits = 0;
      form.addEventListener('submit', event => {
        event.preventDefault();
        submits += 1;
      });

      form.requestSubmit();
      expect(submits, 'an otherwise-valid control submits').to.equal(1);

      el.setCustomValidity(customErrorMessage);
      expect(el.validationMessage).to.equal(customErrorMessage);
      expect(el.validity.customError, 'customError').to.be.true;
      expect(el.checkValidity()).to.be.false;

      form.requestSubmit();
      expect(submits, 'a custom error blocks submission').to.equal(1);
    });

    it('survives an intrinsic revalidation', async () => {
      const el = await mount({ required: true });
      el.setCustomValidity('Server says no');
      el.checked = true;
      expect(el.validity.valueMissing, 'valueMissing cleared').to.be.false;
      expect(el.validity.customError, 'custom error survives the recompute').to.be.true;
      expect(el.validationMessage).to.equal('Server says no');
    });

    it('keeps the custom error across a form reset', async () => {
      const { form, el } = await mountInForm({ name: 'terms' });
      el.setCustomValidity('Server says no');
      form.reset();
      await el.updateComplete;
      expect(el.validity.customError).to.be.true;
      expect(el.validationMessage).to.equal('Server says no');
    });

    it('resetValidity() restores computed validity rather than forcing the control valid', async () => {
      const el = await mount({ required: true });
      el.setCustomValidity('Server says no');
      el.resetValidity();
      expect(el.validity.customError, 'custom error cleared').to.be.false;
      expect(el.validity.valueMissing, 'an empty custom error must not force a required control valid').to.be.true;
      expect(el.checkValidity()).to.be.false;
      expect(el.validationMessage).to.not.equal('');
      el.checked = true;
      expect(el.checkValidity()).to.be.true;
    });

    it('drives the valid/invalid custom states', async function () {
      if (!supportsCustomStates || !supportsStateSelector) this.skip();
      const el = await mount();
      await el.updateComplete;
      expect(el.matches(':state(valid)'), 'valid before').to.be.true;
      el.setCustomValidity('Server says no');
      expect(el.matches(':state(invalid)'), 'invalid while a custom error is set').to.be.true;
      expect(el.matches(':state(valid)')).to.be.false;
      el.setCustomValidity('');
      expect(el.matches(':state(valid)'), 'valid again once cleared').to.be.true;
    });
  });

  describe(`${tagName} shared lr-change-request`, () => {
    it('proposes the next checked state before anything is written, then commits in the shipped event order', async () => {
      const el = await mount();
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      const seen: Array<{ proposed: boolean; liveChecked: boolean; liveAria: string | null; cancelable: boolean }> = [];
      const order: string[] = [];
      el.addEventListener('lr-change-request', event => {
        seen.push({
          proposed: (event as CustomEvent<{ checked: boolean }>).detail.checked,
          liveChecked: el.checked,
          liveAria: base.getAttribute('aria-checked'),
          cancelable: event.cancelable,
        });
        order.push(event.type);
      });
      for (const name of ['input', 'change', 'lr-input', 'lr-change'] as const) {
        el.addEventListener(name, event => order.push(event.type));
      }

      base.click();
      expect(seen).to.deep.equal([{ proposed: true, liveChecked: false, liveAria: 'false', cancelable: true }]);
      expect(order).to.deep.equal(['lr-change-request', 'input', 'lr-input', 'change', 'lr-change']);
      expect(el.checked).to.be.true;
    });

    it('carries the current value in lr-change-request, lr-input and lr-change detail, including a custom value', async () => {
      const el = await mount({ value: 'custom-value' });
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      const seen: Record<string, string> = {};
      for (const name of ['lr-change-request', 'lr-input', 'lr-change'] as const) {
        el.addEventListener(name, event => {
          seen[name] = (event as CustomEvent<{ checked: boolean; value: string }>).detail.value;
        });
      }

      base.click();
      await el.updateComplete;
      expect(seen['lr-change-request']).to.equal('custom-value');
      expect(seen['lr-input']).to.equal('custom-value');
      expect(seen['lr-change']).to.equal('custom-value');
      expect(el.value).to.equal('custom-value');
    });

    it('never flips checked or aria-checked when a listener vetoes the request', async () => {
      const el = await mount({ checked: true });
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      const spy = recordCheckedWrites(el);
      let requests = 0;
      const changes: string[] = [];
      el.addEventListener('lr-change-request', event => {
        requests += 1;
        event.preventDefault();
      });
      for (const name of ['input', 'change', 'lr-input', 'lr-change'] as const) {
        el.addEventListener(name, event => changes.push(event.type));
      }

      try {
        base.click();
        await el.updateComplete;
        expect(requests, 'the veto point fired once').to.equal(1);
        expect(spy.writes, 'checked is never written at all').to.deep.equal([]);
        expect(el.checked).to.be.true;
        expect(base.getAttribute('aria-checked')).to.equal('true');
        expect(changes).to.deep.equal([]);
      } finally {
        spy.release();
      }
    });

    it('fires no toggle request at all while disabled', async () => {
      const el = await mount({ disabled: true });
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      let requests = 0;
      el.addEventListener('lr-change-request', () => (requests += 1));

      base.click();
      base.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
      el.click();

      expect(requests).to.equal(0);
      expect(el.checked).to.be.false;
    });

    it('does not mark a required control interacted when the toggle is refused', async function () {
      if (!supportsCustomStates || !supportsStateSelector) this.skip();
      const el = await mount({ required: true });
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      el.addEventListener('lr-change-request', event => event.preventDefault());
      await el.updateComplete;

      base.click();
      await el.updateComplete;
      recheckAfterRefusedToggle(el);
      await el.updateComplete;

      expect(el.checked, 'the refused toggle never happened').to.be.false;
      expect(el.matches(':state(invalid)')).to.be.true;
      expect(el.matches(':state(user-invalid)'), 'a refused toggle must not show user-invalid').to.be.false;
      expect(el.matches(':state(user-valid)')).to.be.false;
    });

    it('marks the control interacted as soon as an allowed toggle commits', async function () {
      if (!supportsCustomStates || !supportsStateSelector) this.skip();
      const el = await mount({ required: true });
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      let requests = 0;
      el.addEventListener('lr-change-request', () => (requests += 1));
      await el.updateComplete;

      base.click();
      await el.updateComplete;

      expect(requests, 'the request still fires on the allowed path').to.equal(1);
      expect(el.checked).to.be.true;
      expect(el.matches(':state(user-valid)'), 'an allowed toggle still reveals validity').to.be.true;
    });
  });
}
