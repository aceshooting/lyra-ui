import { expect } from '@open-wc/testing';
import { attachInternalsSafely } from './element-internals.js';

function expectFallbackInternals(internals: ElementInternals): void {
  expect(internals.form === null).to.equal(true);
  expect(internals.willValidate).to.equal(false);
  expect(internals.checkValidity()).to.equal(true);
}

describe('attachInternalsSafely()', () => {
  for (const boundary of ['getOwnPropertyDescriptor', 'getPrototypeOf'] as const) {
    it(`retains usable fallback validity when a partial DOM rejects ${boundary}`, () => {
      let inspections = 0;
      const host = new Proxy(Object.create(null) as HTMLElement, {
        [boundary](): never {
          inspections++;
          throw new Error('DOM inspection unavailable');
        },
      });

      const internals = attachInternalsSafely(host);

      expect(inspections).to.equal(1);
      expectFallbackInternals(internals);
      internals.setValidity({ customError: true }, 'Invalid value');
      expect(internals.checkValidity()).to.equal(false);
      expect(internals.validationMessage).to.equal('Invalid value');
      internals.setValidity({});
      expect(internals.reportValidity()).to.equal(true);
      expect(internals.validationMessage).to.equal('');
    });
  }

  for (const result of [null, undefined]) {
    it(`uses independent fallback state when a partial attachment returns ${String(result)}`, () => {
      let calls = 0;
      const host = Object.create(null) as HTMLElement;
      Object.defineProperty(host, 'attachInternals', {
        value() { calls++; return result; },
      });

      const first = attachInternalsSafely(host);
      const second = attachInternalsSafely(host);

      expect(calls).to.equal(2);
      expectFallbackInternals(first);
      expectFallbackInternals(second);
      first.states.add('invalid');
      first.setValidity({ valueMissing: true }, 'Required');
      expect(first.validity.valueMissing).to.equal(true);
      expect(second.states.has('invalid')).to.equal(false);
      expect(second.validity.valid).to.equal(true);
    });
  }

  it('never evaluates an own attachInternals accessor, including one that throws', () => {
    const prototype = Object.create(null) as object;
    let accessorReads = 0;
    let inheritedCalls = 0;
    Object.defineProperty(prototype, 'attachInternals', {
      configurable: true,
      value(): ElementInternals {
        inheritedCalls += 1;
        return { states: new Set<string>() } as unknown as ElementInternals;
      },
    });
    const host = Object.create(prototype) as HTMLElement;
    Object.defineProperty(host, 'attachInternals', {
      configurable: true,
      get(): never {
        accessorReads += 1;
        throw new Error('hostile attachInternals accessor');
      },
    });

    const internals = attachInternalsSafely(host);

    expect(accessorReads).to.equal(0);
    expect(inheritedCalls).to.equal(0);
    expectFallbackInternals(internals);
  });

  it('does not skip a non-callable own data descriptor for an inherited callable', () => {
    const prototype = Object.create(null) as object;
    let inheritedCalls = 0;
    Object.defineProperty(prototype, 'attachInternals', {
      configurable: true,
      value(): ElementInternals {
        inheritedCalls += 1;
        return { states: new Set<string>() } as unknown as ElementInternals;
      },
    });
    const host = Object.create(prototype) as HTMLElement;
    Object.defineProperty(host, 'attachInternals', {
      configurable: true,
      value: { callable: false },
    });

    const internals = attachInternalsSafely(host);

    expect(inheritedCalls).to.equal(0);
    expectFallbackInternals(internals);
  });

  it('calls a throwing data-descriptor method exactly once and falls back', () => {
    const host = Object.create(null) as HTMLElement;
    let calls = 0;
    let receiverWasHost = false;
    Object.defineProperty(host, 'attachInternals', {
      configurable: true,
      value(this: HTMLElement): ElementInternals {
        calls += 1;
        receiverWasHost = this === host;
        throw new Error('partial DOM attachInternals failure');
      },
    });

    const internals = attachInternalsSafely(host);

    expect(calls).to.equal(1);
    expect(receiverWasHost).to.equal(true);
    expectFallbackInternals(internals);
  });

  it('resolves an inherited data-descriptor method and preserves its host receiver', () => {
    const prototype = Object.create(null) as object;
    const expected = { states: new Set<string>() } as unknown as ElementInternals;
    let calls = 0;
    let receiverWasHost = false;
    let host: HTMLElement;
    Object.defineProperty(prototype, 'attachInternals', {
      configurable: true,
      value(this: HTMLElement): ElementInternals {
        calls += 1;
        receiverWasHost = this === host;
        return expected;
      },
    });
    host = Object.create(prototype) as HTMLElement;

    const internals = attachInternalsSafely(host);

    expect(internals === expected).to.equal(true);
    expect(calls).to.equal(1);
    expect(receiverWasHost).to.equal(true);
  });

  it('falls back when no attachInternals descriptor exists', () => {
    const internals = attachInternalsSafely(Object.create(null) as HTMLElement);

    expectFallbackInternals(internals);
  });

  it('keeps state on attached non-form internals without reading their validity getter', () => {
    let reads = 0;
    const internals = {
      states: new Set<string>(),
      get validity(): never {
        reads++;
        throw new DOMException('Not a form control', 'NotSupportedError');
      },
    } as unknown as ElementInternals;
    const host = { attachInternals: () => internals } as unknown as HTMLElement;
    const attached = attachInternalsSafely(host);
    expect(attached === internals).to.equal(true);
    expect(reads).to.equal(0);
    attached.states.add('visible');
    expect(internals.states.has('visible')).to.equal(true);
  });

  it('leaves a partial read-only shim intact when its validity members cannot be replaced together', () => {
    const validity = {};
    const shim = { validity, setValidity(): void {} } as unknown as ElementInternals;
    Object.defineProperty(shim, 'validationMessage', { value: '', configurable: false });
    const host = { attachInternals: () => shim } as unknown as HTMLElement;
    const attached = attachInternalsSafely(host);
    expect(attached === shim).to.equal(true);
    expect(attached.validity === validity).to.equal(true);
  });

  it('preserves existing errors and does not invoke getters on a partial validity record', () => {
    for (const validity of [{ valid: false }, { customError: true }, { get valid(): never { throw new Error('Unreadable'); } }]) {
      const shim = { validity, validationMessage: 'Rejected' } as unknown as ElementInternals;
      const host = { attachInternals: () => shim } as unknown as HTMLElement;
      const attached = attachInternalsSafely(host);
      expect(attached === shim).to.equal(true);
      expect(Object.is(attached.validity, validity)).to.equal(true);
      expect(attached.validationMessage).to.equal('Rejected');
    }
  });

  it('keeps the original internals if the DOM refuses inspection after attachment', () => {
    const internals = new Proxy({} as ElementInternals, {
      getOwnPropertyDescriptor(): never { throw new Error('Inspection unavailable'); },
    });
    const host = { attachInternals: () => internals } as unknown as HTMLElement;
    expect(attachInternalsSafely(host) === internals).to.equal(true);
  });

  it('installs working validity on a server-like shim without replacing the internals object', () => {
    const shim = {
      ariaLabel: '',
      states: new Set<string>(),
      validity: {},
      validationMessage: '',
      setValidity(): void {},
      checkValidity(): boolean { return true; },
      reportValidity(): boolean { return true; },
    } as unknown as ElementInternals;
    const host = Object.create(null) as HTMLElement;
    Object.defineProperty(host, 'attachInternals', {
      configurable: true,
      value: () => shim,
    });

    const internals = attachInternalsSafely(host);

    expect(internals === shim).to.equal(true);
    internals.ariaLabel = 'Field';
    expect(shim.ariaLabel).to.equal('Field');
    const validity = internals.validity;
    expect(internals.validity.valid).to.equal(true);
    expect(internals.checkValidity()).to.equal(true);
    internals.setValidity({ valueMissing: true }, 'Required');
    expect(internals.validity.valid).to.equal(false);
    expect(validity.valueMissing).to.equal(true);
    expect(internals.validationMessage).to.equal('Required');
    expect(internals.checkValidity()).to.equal(false);
    expect(internals.reportValidity()).to.equal(false);
    internals.setValidity({});
    expect(internals.validity.valid).to.equal(true);
    expect(internals.validationMessage).to.equal('');
  });
});
