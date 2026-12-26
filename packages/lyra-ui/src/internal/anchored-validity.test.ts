import { expect, fixture, html } from '@open-wc/testing';
import type { ReactiveControllerHost } from 'lit';
import { AnchoredValidityController, resolveValidityAnchor, VALIDITY_ANCHOR } from './anchored-validity.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from './localization.js';
import { getLyraLocale, setLyraLocale } from './localization-runtime.js';
import '../components/lr-file-input.js';
import '../components/lr-date-time-input.js';
import '../components/lr-country-picker.js';
import type { LyraFileInput } from '../components/lr-file-input.js';
import type { LyraDateTimeInput } from '../components/lr-date-time-input.js';
import type { LyraCountryPicker } from '../components/lr-country-picker.js';

function controllerHost(): ReactiveControllerHost {
  return {
    addController: () => {},
    removeController: () => {},
    requestUpdate: () => {},
    updateComplete: Promise.resolve(true),
  };
}

it("accepts only object/function providers with a callable anchor resolver", () => {
  const anchor = document.createElement("input");
  const provider = { [VALIDITY_ANCHOR]: () => anchor };

  expect(resolveValidityAnchor(null) === undefined).to.equal(true);
  expect(resolveValidityAnchor("not a provider") === undefined).to.equal(true);
  expect(resolveValidityAnchor({}) === undefined).to.equal(true);
  expect(resolveValidityAnchor({ [VALIDITY_ANCHOR]: "not a function" }) === undefined).to.equal(true);
  expect(resolveValidityAnchor({ [VALIDITY_ANCHOR]: () => null }) === undefined).to.equal(true);
  expect(resolveValidityAnchor(provider) === anchor).to.equal(true);
});

it("falls back to host validity when the connected anchor is not a legal descendant", () => {
  const anchor = document.createElement("input");
  document.body.appendChild(anchor);
  const calls: unknown[][] = [];
  const host = controllerHost();
  const internals = {
    setValidity: (...args: unknown[]) => {
      calls.push(args);
      if (args.length === 3)
        throw new DOMException("Not a descendant", "NotFoundError");
    },
  };

  const controller = new AnchoredValidityController(
    host,
    internals as unknown as ElementInternals,
    () => anchor
  );
  controller.setValidity({ valueMissing: true }, "Required");

  expect(calls).to.have.length(2);
  expect(calls[1]?.slice(0, 2)).to.deep.equal([
    { valueMissing: true },
    "Required",
  ]);
  anchor.remove();
});

it("recognizes a foreign-realm NotFoundError without swallowing a lookalike", () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const anchor = document.createElement("input");
  document.body.append(anchor);
  try {
    const foreignError = new frame.contentWindow!.DOMException("Not a descendant", "NotFoundError");
    expect(foreignError instanceof DOMException, "not the ambient-realm brand").to.be.false;
    const calls: unknown[][] = [];
    const internals = {
      setValidity: (...args: unknown[]) => {
        calls.push(args);
        if (args.length === 3) throw foreignError;
      },
    };
    const controller = new AnchoredValidityController(
      controllerHost(),
      internals as unknown as ElementInternals,
      () => anchor,
    );

    expect(() => controller.setValidity({ valueMissing: true }, "Required")).not.to.throw();
    expect(calls).to.have.length(2);

    const lookalike = { name: "NotFoundError" };
    const spoofingInternals = {
      setValidity: (...args: unknown[]) => {
        if (args.length === 3) throw lookalike;
      },
    };
    const spoofingController = new AnchoredValidityController(
      controllerHost(),
      spoofingInternals as unknown as ElementInternals,
      () => anchor,
    );
    let thrown: unknown;
    try {
      spoofingController.setValidity({ valueMissing: true }, "Required");
    } catch (error) {
      thrown = error;
    }
    expect(thrown === lookalike, "the lookalike is rethrown unchanged").to.be.true;

    const runtime = globalThis as unknown as { DOMException?: typeof DOMException };
    const NativeDOMException = runtime.DOMException;
    try {
      runtime.DOMException = undefined;
      let partialDomThrown: unknown;
      try {
        controller.setValidity({ valueMissing: true }, "Required");
      } catch (error) {
        partialDomThrown = error;
      }
      expect(
        partialDomThrown === foreignError,
        "without a brand-checking intrinsic, the foreign error is rethrown unchanged",
      ).to.be.true;
    } finally {
      runtime.DOMException = NativeDOMException;
    }
  } finally {
    anchor.remove();
    frame.remove();
  }
});

it("uses a connected descendant anchor without a host fallback", () => {
  const host = document.createElement("div");
  const anchor = document.createElement("input");
  host.append(anchor);
  document.body.append(host);
  const calls: unknown[][] = [];
  const internals = {
    setValidity: (...args: unknown[]) => calls.push(args),
  };

  const controller = new AnchoredValidityController(
    controllerHost(),
    internals as unknown as ElementInternals,
    () => anchor,
  );
  controller.setValidity({ valueMissing: true }, "Required");

  expect(calls).to.have.length(1);
  expect(calls[0]?.[2] === anchor).to.equal(true);
  host.remove();
});

it("rethrows validity errors other than a stale-anchor NotFoundError", () => {
  const anchor = document.createElement("input");
  document.body.append(anchor);
  const error = new Error("unexpected validity failure");
  const internals = {
    setValidity: () => {
      throw error;
    },
  };
  const controller = new AnchoredValidityController(
    controllerHost(),
    internals as unknown as ElementInternals,
    () => anchor,
  );

  expect(() => controller.setValidity({ valueMissing: true }, "Required")).to.throw(error);
  anchor.remove();
});

it('falls back to a non-empty message instead of passing blank text to ElementInternals.setValidity()', () => {
  const calls: Array<{ flags: ValidityStateFlags; message: string }> = [];
  const internals = {
    setValidity(flags: ValidityStateFlags = {}, message = '') {
      if (Object.values(flags).some(Boolean) && message === '') {
        throw new TypeError('Validation message cannot be empty when invalid.');
      }
      calls.push({ flags, message });
    },
  };
  const controller = new AnchoredValidityController(
    controllerHost(),
    internals as unknown as ElementInternals,
    () => null,
  );
  expect(() => controller.setValidity({ valueMissing: true }, '')).to.not.throw();
  expect(() => controller.setValidity({ tooShort: true }, () => '   ')).to.not.throw();
  controller.setCustomValidity('Server error');
  expect(() => controller.setCustomValidity('')).to.not.throw();
  expect(calls.every((entry) => entry.message.trim().length > 0)).to.equal(true);
});

it('never hands the platform a blank message for an invalid state', () => {
  const messages: string[] = [];
  const internals = { setValidity: (_flags: unknown, message: string) => { messages.push(message); } };
  const report = (host: object): void => {
    const controller = new AnchoredValidityController(Object.assign(host, controllerHost()) as never, internals as unknown as ElementInternals, () => undefined);
    controller.setValidity({ valueMissing: true }, () => ' ');
    controller.setCustomValidity('Server says no');
    controller.setCustomValidity(undefined as never);
  };
  report({ localize: () => 'Translated' });
  report({ localize: () => ' ' });
  report(document.createElement('div'));
  report({});
  expect(messages.filter((_, index) => index % 3 === 0)).to.deep.equal(['Translated', 'The value is invalid.', 'The value is invalid.', 'The value is invalid.']);
  expect(messages[1]).to.equal('Server says no');
});

it('refreshes localized validity messages during hostUpdate() before render across anchor states', () => {
  const hostEl = document.createElement('div');
  const anchor = document.createElement('input');
  hostEl.append(anchor);
  document.body.append(hostEl);
  try {
    // 1. Valid state is a no-op; invalid state refreshes in hostUpdate() reusing connected anchor,
    //    skips redundant calls when unchanged, and falls back when the anchor disconnects.
    const calls: unknown[][] = [];
    const internals = {
      setValidity: (...args: unknown[]) => calls.push(args),
    };
    let label = 'First locale';
    let currentAnchor: HTMLElement | null = anchor;
    const controller = new AnchoredValidityController(
      controllerHost(),
      internals as unknown as ElementInternals,
      () => currentAnchor,
    );

    controller.hostUpdate();
    expect(calls).to.have.length(0);

    controller.setValidity({ valueMissing: true }, () => label);
    expect(calls).to.have.length(1);
    expect(calls[0]?.[1]).to.equal('First locale');
    expect(calls[0]?.[2] === anchor).to.equal(true);

    // Unchanged message during hostUpdate() does not reinstall.
    controller.hostUpdate();
    expect(calls).to.have.length(1);

    // Changed message reuses the still-connected anchor before render.
    label = 'Second locale';
    controller.hostUpdate();
    expect(calls).to.have.length(2);
    expect(calls[1]?.[1]).to.equal('Second locale');
    expect(calls[1]?.[2] === anchor).to.equal(true);

    // Disconnected anchor falls back through apply() to host validity.
    anchor.remove();
    currentAnchor = null;
    label = 'Third locale';
    controller.hostUpdate();
    expect(calls).to.have.length(3);
    expect(calls[2]).to.deep.equal([{ valueMissing: true }, 'Third locale']);

    // 2. Stale connected anchor raising NotFoundError during hostUpdate() falls back to host validity.
    const staleAnchor = document.createElement('input');
    document.body.append(staleAnchor);
    try {
      let failAnchored = false;
      const fallbackCalls: unknown[][] = [];
      const fallbackInternals = {
        setValidity: (...args: unknown[]) => {
          fallbackCalls.push(args);
          if (failAnchored && args.length === 3) {
            throw new DOMException('Not a descendant', 'NotFoundError');
          }
        },
      };
      let staleLabel = 'Initial';
      const fallbackController = new AnchoredValidityController(
        controllerHost(),
        fallbackInternals as unknown as ElementInternals,
        () => staleAnchor,
      );
      fallbackController.setValidity({ valueMissing: true }, () => staleLabel);
      failAnchored = true;
      staleLabel = 'Retranslated';
      fallbackController.hostUpdate();
      expect(fallbackCalls.at(-1)).to.deep.equal([{ valueMissing: true }, 'Retranslated']);

      // 3. Non-NotFoundError during hostUpdate() is rethrown.
      const boom = new Error('unexpected hostUpdate failure');
      let throwBoom = false;
      const throwingInternals = {
        setValidity: (...args: unknown[]) => {
          if (throwBoom && args.length === 3) throw boom;
        },
      };
      let boomLabel = 'Before boom';
      const throwingController = new AnchoredValidityController(
        controllerHost(),
        throwingInternals as unknown as ElementInternals,
        () => staleAnchor,
      );
      throwingController.setValidity({ valueMissing: true }, () => boomLabel);
      throwBoom = true;
      boomLabel = 'After boom';
      expect(() => throwingController.hostUpdate()).to.throw(boom);
    } finally {
      staleAnchor.remove();
    }
  } finally {
    hostEl.remove();
  }
});

it('updates visible validation errors immediately on setLyraLocale() and forwards locale in catalog pickers', async () => {
  const previousLocale = getLyraLocale();
  const localeA = 'x-av-en';
  const localeB = 'x-av-fr';
  registerLyraLocale(localeA, {
    ...LYRA_DEFAULT_STRINGS,
    fieldRequired: 'Required in locale A.',
    notInCatalog: 'Not in catalog A.',
    select: 'Select A',
  });
  registerLyraLocale(localeB, {
    ...LYRA_DEFAULT_STRINGS,
    fieldRequired: 'Requis en locale B.',
    notInCatalog: 'Hors catalogue B.',
    select: 'Choisir B',
  });
  setLyraLocale(localeA);
  try {
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <lr-file-input label="Files" required></lr-file-input>
        <lr-date-time-input label="Starts" required></lr-date-time-input>
        <lr-country-picker label="Country" value="ZZ"></lr-country-picker>
        <lr-country-picker id="searchable-picker" label="Search country" searchable></lr-country-picker>
      </div>
    `);
    const fileInput = wrap.querySelector<LyraFileInput>('lr-file-input')!;
    const dateTime = wrap.querySelector<LyraDateTimeInput>('lr-date-time-input')!;
    const picker = wrap.querySelector<LyraCountryPicker>('lr-country-picker')!;
    const searchablePicker = wrap.querySelector<LyraCountryPicker>('#searchable-picker')!;
    await Promise.all([
      fileInput.updateComplete,
      dateTime.updateComplete,
      picker.updateComplete,
      searchablePicker.updateComplete,
    ]);

    fileInput.reportValidity();
    dateTime.reportValidity();
    picker.reportValidity();
    await Promise.all([fileInput.updateComplete, dateTime.updateComplete, picker.updateComplete]);

    expect(fileInput.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim()).to.equal('Required in locale A.');
    expect(dateTime.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim()).to.equal('Required in locale A.');
    const innerSelect = picker.shadowRoot!.querySelector<HTMLElement & { locale?: string; customError?: string | null; updateComplete: Promise<unknown> }>('lr-select')!;
    const innerCombobox = searchablePicker.shadowRoot!.querySelector<HTMLElement & { locale?: string; updateComplete: Promise<unknown> }>('lr-combobox')!;
    await Promise.all([innerSelect.updateComplete, innerCombobox.updateComplete]);
    expect(innerSelect.customError).to.equal('Not in catalog A.');
    expect(innerSelect.locale).to.equal(localeA);
    expect(innerCombobox.locale).to.equal(localeA);

    // Switch global locale once with no other property mutations: visible error DOM updates on that render.
    setLyraLocale(localeB);
    await Promise.all([
      fileInput.updateComplete,
      dateTime.updateComplete,
      picker.updateComplete,
      searchablePicker.updateComplete,
    ]);
    await Promise.all([innerSelect.updateComplete, innerCombobox.updateComplete]);

    expect(fileInput.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim()).to.equal('Requis en locale B.');
    expect(dateTime.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim()).to.equal('Requis en locale B.');
    expect(innerSelect.customError).to.equal('Hors catalogue B.');
    expect(innerSelect.locale).to.equal(localeB);
    expect(innerCombobox.locale).to.equal(localeB);
  } finally {
    setLyraLocale(previousLocale);
  }
});
