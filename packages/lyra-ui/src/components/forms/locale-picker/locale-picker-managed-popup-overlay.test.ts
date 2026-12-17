import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, aTimeout, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import '../../lr-locale-picker.js';
import '../../../translations/fa.js';
import '../../../translations/he.js';
import type { LyraLocalePicker } from '../../lr-locale-picker.js';
import { setFlagUrlResolver } from '../../media/flag/flag.class.js';
import { restoreLyraLocaleAfterEach } from '../../../../test/active-locale.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-locale-picker', 'show-flags');

// These selection/formatting fixtures intentionally omit a translated catalog. Declare only
// their expected English fallbacks; warnings for any other key or locale stay visible.
before(() => {
  expectLocaleFallback('fr', [
  'localePickerLabel',
  'loading',
  'localePickerRequired',
]);
  expectLocaleFallback('de', ['localePickerLabel', 'loading']);
  expectLocaleFallback('it', [
  'localePickerLabel',
  'loading',
  'localePickerRequired',
]);
  expectLocaleFallback('qaa-QA', ['loading']);
  expectLocaleFallback('x-lp-before-connect', ['loading']);
});

// Tests here switch the page locale; a failing one must not leave its locale for the next.
restoreLyraLocaleAfterEach();

const TEST_FLAG_SRC = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"%3E%3C/svg%3E';

setFlagUrlResolver(async () => TEST_FLAG_SRC);

function trigger(el: LyraLocalePicker): HTMLButtonElement {
  return el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
}

function rows(el: LyraLocalePicker): NodeListOf<HTMLElement> {
  return el.shadowRoot!.querySelectorAll('[part="option"]');
}

interface ManagedLocalePickerPopup {
  isActive(): boolean;
  isTopmost(): boolean;
}

function popupOverlay(el: LyraLocalePicker): ManagedLocalePickerPopup | undefined {
  return (el as unknown as { overlayHandle?: ManagedLocalePickerPopup }).overlayHandle;
}

function requiredItem<T>(items: ArrayLike<T>, index: number, description: string): T {
  const item = items[index];
  if (item === undefined) throw new Error(`Missing ${description} at index ${index}.`);
  return item;
}

// -- Attribute parsing, ElementInternals fallback/passthrough,
//    setter edge cases, form-state restoration, type-ahead edge cases, keyboard
//    edge cases, and aria/describedby wiring. -------------------------------

describe('retired show-flags alias', () => {
  const flagCount = async (el: LyraLocalePicker): Promise<number> => {
    el.open = true;
    await el.updateComplete;
    return el.shadowRoot!.querySelectorAll('lr-flag').length;
  };

  it('keeps the flags for a bare or true show-flags attribute', async () => {
    for (const el of [
      (await fixture(html`<lr-locale-picker show-flags value="fr" .locales=${['fr']}></lr-locale-picker>`)) as LyraLocalePicker,
      (await fixture(html`<lr-locale-picker show-flags="true" value="fr" .locales=${['fr']}></lr-locale-picker>`)) as LyraLocalePicker,
    ]) {
      expect(el.withoutFlags).to.equal(false);
      expect(await flagCount(el)).to.equal(2);
    }
  });

  it('renders the canonical without-flags and the default flags', async () => {
    const without = (await fixture(html`<lr-locale-picker without-flags value="fr" .locales=${['fr']}></lr-locale-picker>`)) as LyraLocalePicker;
    const plain = (await fixture(html`<lr-locale-picker value="fr" .locales=${['fr']}></lr-locale-picker>`)) as LyraLocalePicker;
    expect(without.withoutFlags).to.equal(true);
    expect(await flagCount(without)).to.equal(0);
    expect(await flagCount(plain)).to.equal(2);
  });

});

describe('managed popup overlay lifecycle', () => {
  it('uses one activation-ordered handle per open popup so Escape and outside pointer dismiss only the topmost picker', async () => {
    const root = await fixture<HTMLDivElement>(html`
      <div>
        <lr-locale-picker id="older" .locales=${['fr', 'de']}></lr-locale-picker>
        <lr-locale-picker id="newer" .locales=${['fr', 'de']}></lr-locale-picker>
        <button id="outside" type="button">Outside</button>
      </div>
    `);
    const older = root.querySelector('#older') as LyraLocalePicker;
    const newer = root.querySelector('#newer') as LyraLocalePicker;
    const outside = root.querySelector('#outside') as HTMLButtonElement;

    older.open = true;
    await older.updateComplete;
    newer.open = true;
    await newer.updateComplete;

    const olderHandle = popupOverlay(older);
    const newerHandle = popupOverlay(newer);
    expect(olderHandle?.isActive(), 'the older open picker has one live overlay handle').to.be.true;
    expect(olderHandle?.isTopmost(), 'the older picker is below the newest open picker').to.be.false;
    expect(newerHandle?.isActive(), 'the newer open picker has one live overlay handle').to.be.true;
    expect(newerHandle?.isTopmost(), 'activation order makes the newer picker topmost').to.be.true;

    newer.locales = ['fr'];
    await newer.updateComplete;
    expect(popupOverlay(newer), 'repositioning an open picker reuses its handle').to.equal(newerHandle);

    const escape = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    document.dispatchEvent(escape);
    await older.updateComplete;
    await newer.updateComplete;
    expect(escape.defaultPrevented, 'the owner-document overlay stack owns Escape').to.be.true;
    expect(newer.open, 'one Escape closes the newest picker').to.be.false;
    expect(older.open, 'one Escape leaves the older picker open').to.be.true;

    newer.open = true;
    await newer.updateComplete;
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await older.updateComplete;
    await newer.updateComplete;
    expect(newer.open, 'one outside pointer closes only the newest picker').to.be.false;
    expect(older.open, 'the older picker remains open after the same outside pointer').to.be.true;

    older.open = false;
    await older.updateComplete;
  });

  it('paints popup listboxes in activation order even when the later DOM picker opened first', async () => {
    const root = await fixture<HTMLDivElement>(html`
      <div>
        <lr-locale-picker id="earlier" .locales=${['fr', 'de']}></lr-locale-picker>
        <lr-locale-picker id="later" .locales=${['fr', 'de']}></lr-locale-picker>
      </div>
    `);
    const earlier = root.querySelector('#earlier') as LyraLocalePicker;
    const later = root.querySelector('#later') as LyraLocalePicker;

    later.open = true;
    await later.updateComplete;
    earlier.open = true;
    await earlier.updateComplete;

    const earlierListbox = earlier.shadowRoot!.querySelector('[part="listbox"]') as HTMLElement;
    const laterListbox = later.shadowRoot!.querySelector('[part="listbox"]') as HTMLElement;
    const earlierZIndex = Number.parseInt(getComputedStyle(earlierListbox).zIndex, 10);
    const laterZIndex = Number.parseInt(getComputedStyle(laterListbox).zIndex, 10);
    expect(Number.isFinite(earlierZIndex), 'the later activation has a rendered z-index').to.be.true;
    expect(Number.isFinite(laterZIndex), 'the first activation has a rendered z-index').to.be.true;
    expect(earlierZIndex, 'the later activation paints above the earlier activation').to.be.greaterThan(laterZIndex);

    earlier.open = false;
    later.open = false;
    await earlier.updateComplete;
    await later.updateComplete;
  });

  it('returns focus for manager-owned Escape while native Tab leaves the trigger without a focus rebound', async () => {
    const root = await fixture<HTMLDivElement>(html`
      <div>
        <lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>
        <button id="after" type="button">After</button>
      </div>
    `);
    const el = root.querySelector('lr-locale-picker') as LyraLocalePicker;
    const after = root.querySelector('#after') as HTMLButtonElement;

    el.focus();
    await waitUntil(
      () => el.shadowRoot!.activeElement === trigger(el),
      'the trigger never received initial focus',
    );
    el.open = true;
    await el.updateComplete;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.open, 'owner-document Escape closes the popup').to.be.false;
    expect(el.shadowRoot!.activeElement === trigger(el), 'Escape returns focus to the trigger').to.be.true;

    el.open = true;
    await el.updateComplete;
    const syntheticTab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, composed: true, cancelable: true });
    trigger(el).dispatchEvent(syntheticTab);
    expect(syntheticTab.defaultPrevented, 'a nonmodal picker never traps Tab').to.be.false;
    expect(el.open, 'synthetic Tab does not itself close the popup before focus moves').to.be.true;

    await sendKeys({ press: 'Tab' });
    await el.updateComplete;
    await aTimeout(0);
    expect(el.open, 'native Tab blur closes the popup').to.be.false;
    expect(document.activeElement?.id, 'Tab retains its native destination').to.equal(after.id);
  });

  it('releases the old owner-document overlay before adoption and creates a new one only after a destination reopen', async () => {
    const root = await fixture<HTMLDivElement>(html`
      <div>
        <lr-locale-picker open .locales=${['fr', 'de']}></lr-locale-picker>
        <iframe title="Locale picker adoption target"></iframe>
      </div>
    `);
    const el = root.querySelector('lr-locale-picker') as LyraLocalePicker;
    const frame = root.querySelector('iframe') as HTMLIFrameElement;
    await waitUntil(
      () => Boolean(frame.contentDocument?.body),
      'the adoption target document never became ready',
    );
    const oldHandle = popupOverlay(el);
    expect(oldHandle?.isActive(), 'the original owner document has a live handle').to.be.true;

    try {
      const frameDocument = frame.contentDocument!;
      frameDocument.adoptNode(el);
      expect(el.hasAttribute('open'), 'disconnect/adoption removes open attribute synchronously').to.be.false;
      await el.updateComplete;
      expect(el.ownerDocument === frameDocument).to.be.true;
      expect(el.open, 'adoption closes rather than leaving a half-open popup').to.be.false;
      expect(oldHandle?.isActive(), 'the original document no longer owns an overlay entry').to.be.false;

      // Adopting an already-detached element that has open set also closes and strips the open attribute.
      el.open = true;
      el.setAttribute('open', '');
      document.adoptNode(el);
      expect(el.open, 'adopting a detached open picker closes it').to.be.false;
      expect(el.hasAttribute('open'), 'adopting a detached open picker removes its open attribute').to.be.false;
      frameDocument.adoptNode(el);

      frameDocument.body.append(el);
      await el.updateComplete;
      el.open = true;
      await el.updateComplete;
      const destinationHandle = popupOverlay(el);
      expect(destinationHandle?.isActive(), 'the destination document receives a new handle').to.be.true;
      expect(destinationHandle === oldHandle, 'an adopted popup never reuses its former document handle').to.be.false;

      document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
      await el.updateComplete;
      expect(el.open, 'the former owner document cannot dismiss the adopted popup').to.be.true;
      frameDocument.dispatchEvent(new frame.contentWindow!.PointerEvent('pointerdown', { bubbles: true, composed: true }));
      await el.updateComplete;
      expect(el.open, 'the destination owner document dismisses the popup').to.be.false;
    } finally {
      if (el.ownerDocument !== document) document.adoptNode(el);
      if (!root.contains(el)) root.append(el);
      el.open = false;
      await el.updateComplete;
    }
  });

  it('deactivates a disconnected popup and makes a fresh handle only after a controlled reconnect reopen', async () => {
    const el = (await fixture(
      html`<lr-locale-picker open .locales=${['fr', 'de']}></lr-locale-picker>`,
    )) as LyraLocalePicker;
    const parent = el.parentElement!;
    const initialHandle = popupOverlay(el);
    expect(initialHandle?.isActive(), 'an open connected picker has a live handle').to.be.true;

    el.remove();
    await el.updateComplete;
    expect(el.open, 'disconnect closes the popup instead of retaining a stale handle').to.be.false;
    expect(initialHandle?.isActive(), 'disconnect deactivates the previous handle').to.be.false;

    parent.append(el);
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;
    const reopenedHandle = popupOverlay(el);
    expect(reopenedHandle?.isActive(), 'a controlled reopen creates a live replacement handle').to.be.true;
    expect(reopenedHandle === initialHandle, 'the reconnect uses a fresh handle').to.be.false;

    document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.open, 'the replacement handle still routes outside dismissal').to.be.false;
  });
});

// -- Degraded-DOM form-association fallback ---------------------------------

describe('ElementInternals fallback (lr-locale-picker)', () => {
  /** Mirrors a DOM implementation without form-association support (a consumer's happy-dom/Vitest
   *  suite). `attachInternals()` is browser-only, so the component swaps in inert no-op internals
   *  rather than throwing at construction -- every member has to answer, and value changes must
   *  still work with form participation simply unavailable. */
  const withoutAttachInternals = async (
    impl: undefined | (() => never),
    assertion: (el: LyraLocalePicker) => void | Promise<void>,
  ): Promise<void> => {
    const proto = HTMLElement.prototype as unknown as { attachInternals?: unknown;
    };
    const original = proto.attachInternals;
    if (impl === undefined) delete proto.attachInternals;
    else proto.attachInternals = impl;
    try {
      const el = (await fixture(html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`)) as LyraLocalePicker;
      await el.updateComplete;
      await assertion(el);
    } finally {
      proto.attachInternals = original;
    }
  };

  it('answers inertly when attachInternals is missing', async () => {
    await withoutAttachInternals(undefined, async (el) => {
      const internals = (el as unknown as { internals: ElementInternals }).internals;
      expect(internals.form === null).to.equal(true);
      expect(internals.willValidate).to.be.false;
      expect(internals.validationMessage).to.equal('');
      expect(internals.checkValidity()).to.be.true;
      expect(internals.reportValidity()).to.be.true;
      expect(() => internals.setFormValue('x')).to.not.throw();
      expect(() => internals.setValidity({}, '')).to.not.throw();
      el.value = 'de';
      await el.updateComplete;
    });
  });

  it('answers inertly when attachInternals throws', async () => {
    await withoutAttachInternals(
      () => {
        throw new DOMException('unsupported');
      },
      (el) => {
        const internals = (el as unknown as { internals: ElementInternals }).internals;
        expect(internals.willValidate).to.be.false;
        expect(internals.reportValidity()).to.be.true;
        expect(internals.checkValidity()).to.be.true;
      },
    );
  });
});

// `CustomStateSet` and the `:state()` selector ship separately from each other and from the rest
// of `ElementInternals` -- these two guards are why the same block passes on WebKit, where a
// missing `CustomStateSet` would otherwise throw on the very first assertion.
const supportsCustomStates = (() => {
  try {
    return typeof CustomStateSet === 'function';
  } catch {
    return false;
  }
})();

const supportsStateSelector = (() => {
  try {
    document.createElement('div').matches(':state(x)');
    return true;
  } catch {
    return false;
  }
})();

describe('validity custom states', () => {
  it('publishes required/optional and valid/invalid from the first update', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-locale-picker required name="locale" .locales=${['fr', 'de']}></lr-locale-picker>`,
    )) as LyraLocalePicker;
    await el.updateComplete;
    expect(el.matches(':state(required)'), 'required').to.be.true;
    expect(el.matches(':state(optional)'), 'optional').to.be.false;
    expect(el.matches(':state(invalid)'), 'invalid').to.be.true;
    expect(el.matches(':state(valid)'), 'valid').to.be.false;

    el.value = 'fr';
    await el.updateComplete;
    expect(el.matches(':state(valid)'), 'valid once committed').to.be.true;
    expect(el.matches(':state(invalid)'), 'invalid once committed').to.be.false;

    el.required = false;
    await el.updateComplete;
    expect(el.matches(':state(optional)'), 'optional after clearing required').to.be.true;
    expect(el.matches(':state(required)'), 'required after clearing required').to.be.false;
  });

  it('keeps user-valid/user-invalid off a pristine control and turns them on at first interaction', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-locale-picker required name="locale" .locales=${['fr', 'de']}></lr-locale-picker>`,
    )) as LyraLocalePicker;
    await el.updateComplete;
    expect(el.matches(':state(invalid)'), 'invalid while pristine').to.be.true;
    expect(el.matches(':state(user-invalid)'), 'user-invalid while pristine').to.be.false;
    expect(el.matches(':state(user-valid)'), 'user-valid while pristine').to.be.false;

    trigger(el).dispatchEvent(new FocusEvent('blur'));
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)'), 'user-invalid after the trigger blurs').to.be.true;

    el.value = 'de';
    await el.updateComplete;
    expect(el.matches(':state(user-valid)'), 'user-valid once satisfied').to.be.true;
    expect(el.matches(':state(user-invalid)'), 'user-invalid once satisfied').to.be.false;
  });

  it('counts a reportValidity() call as interaction, and a form reset as going pristine again', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const form = (await fixture(html`
      <form><lr-locale-picker required name="locale" .locales=${['fr']}></lr-locale-picker></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-locale-picker') as LyraLocalePicker;
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)'), 'user-invalid before reporting').to.be.false;
    el.reportValidity();
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)'), 'user-invalid after reporting').to.be.true;

    form.reset();
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)'), 'user-invalid after reset').to.be.false;
    expect(el.matches(':state(invalid)'), 'invalid after reset').to.be.true;
  });
});

describe('touched state', () => {
  it('a real trigger blur marks the field touched', async () => {
    const el = (await fixture(
      html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
    )) as LyraLocalePicker;
    await el.updateComplete;
    expect((el as unknown as { touched: boolean }).touched, 'touched before blur').to.be.false;
    trigger(el).dispatchEvent(new FocusEvent('blur'));
    expect((el as unknown as { touched: boolean }).touched, 'touched after a real blur').to.be.true;
  });

  // Regression coverage: a focused native control's own `disabled`
  // state becoming true force-blurs it as a platform reaction, not a user interaction -- that
  // blur must not mark the field touched.
  it('does not mark touched from a blur caused by the trigger itself becoming disabled', async () => {
    const el = (await fixture(
      html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
    )) as LyraLocalePicker;
    await el.updateComplete;
    el.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('part'), 'trigger holds focus before disabling').to.equal(
      'trigger',
    );

    el.disabled = true;
    await el.updateComplete;

    expect((el as unknown as { touched: boolean }).touched, 'touched after disable-forced blur').to.be.false;
  });
});

describe('lr-locale-picker setCustomValidity()', () => {
  it('normalizes a nullish custom validity message to an empty string', async () => {
    const el = (await fixture(html`<lr-locale-picker></lr-locale-picker>`)) as LyraLocalePicker;
    el.setCustomValidity(undefined as unknown as string);
    expect(el.validationMessage).to.equal('');
    expect(el.validity.customError).to.equal(false);
  });

  it('blocks form submission and becomes the validationMessage', async () => {
    const form = (await fixture(html`
      <form><lr-locale-picker name="locale"></lr-locale-picker></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-locale-picker') as LyraLocalePicker;
    let submits = 0;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submits += 1;
    });

    form.requestSubmit();
    expect(submits, 'an otherwise-valid picker submits').to.equal(1);

    el.setCustomValidity('That locale is not enabled for your account');
    expect(el.validationMessage).to.equal('That locale is not enabled for your account');
    expect(el.validity.customError, 'customError').to.be.true;
    expect(el.checkValidity()).to.be.false;

    form.requestSubmit();
    expect(submits, 'a custom error blocks submission').to.equal(1);
  });

  it('survives an intrinsic revalidation', async () => {
    const el = (await fixture(html`<lr-locale-picker required></lr-locale-picker>`)) as LyraLocalePicker;
    el.setCustomValidity('Server says no');
    el.value = 'en'; // clears valueMissing and re-runs the intrinsic recompute
    expect(el.validity.valueMissing, 'valueMissing cleared').to.be.false;
    expect(el.validity.customError, 'custom error survives the recompute').to.be.true;
    expect(el.validationMessage).to.equal('Server says no');
  });

  // Native `setCustomValidity()` is sticky: `form.reset()` restores values, never the custom
  // error, which only another `setCustomValidity('')` clears. Matching that here.
  it('keeps the custom error across a form reset', async () => {
    const form = (await fixture(html`
      <form><lr-locale-picker name="locale"></lr-locale-picker></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-locale-picker') as LyraLocalePicker;
    el.setCustomValidity('Server says no');
    form.reset();
    await el.updateComplete;
    expect(el.validity.customError).to.be.true;
    expect(el.validationMessage).to.equal('Server says no');
  });

  it('restores the computed validity when cleared, rather than forcing the control valid', async () => {
    const el = (await fixture(html`<lr-locale-picker required></lr-locale-picker>`)) as LyraLocalePicker;
    el.setCustomValidity('Server says no');
    el.setCustomValidity('');
    expect(el.validity.customError, 'custom error cleared').to.be.false;
    expect(
      el.validity.valueMissing,
      'an empty custom error must not force a still-uncommitted required picker valid',
    ).to.be.true;
    expect(el.checkValidity()).to.be.false;
    expect(el.validationMessage).to.not.equal('');
    el.value = 'en';
    expect(el.checkValidity()).to.be.true;
  });

  it('drives the valid/invalid custom states', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(html`<lr-locale-picker></lr-locale-picker>`)) as LyraLocalePicker;
    await el.updateComplete;
    expect(el.matches(':state(valid)'), 'valid before').to.be.true;
    el.setCustomValidity('Server says no');
    expect(el.matches(':state(invalid)'), 'invalid while a custom error is set').to.be.true;
    expect(el.matches(':state(valid)')).to.be.false;
    el.setCustomValidity('');
    expect(el.matches(':state(valid)'), 'valid again once cleared').to.be.true;
  });
});

// A control barred from constraint validation is neither :valid nor :invalid natively -- a real
// `<input required disabled>` matches neither -- so a barred picker must publish no violation at
// all. Before the shared `isBarredFromValidation()` guard reached this component, a disabled
// required picker kept `valueMissing` raised and painted itself with the documented
// `:state(user-invalid)` error styling.
describe('barred from constraint validation', () => {
  it('reports no violation while disabled, and restores it on re-enable', async () => {
    const el = (await fixture(
      html`<lr-locale-picker required disabled name="locale" .locales=${['fr']}></lr-locale-picker>`,
    )) as LyraLocalePicker;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'valueMissing while disabled').to.be.false;
    expect(el.validity.valid, 'valid while disabled').to.be.true;
    expect(el.validationMessage, 'no message while disabled').to.equal('');

    el.disabled = false;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'valueMissing once enabled').to.be.true;
    expect(el.validationMessage, 'a message once enabled').to.not.equal('');
  });

  it('keeps the invalid custom states off a disabled required picker', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = (await fixture(
      html`<lr-locale-picker required name="locale" .locales=${['fr']}></lr-locale-picker>`,
    )) as LyraLocalePicker;
    await el.updateComplete;
    el.reportValidity();
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)'), 'user-invalid while enabled').to.be.true;

    el.disabled = true;
    await el.updateComplete;
    expect(el.matches(':state(invalid)'), 'invalid while disabled').to.be.false;
    expect(el.matches(':state(user-invalid)'), 'user-invalid while disabled').to.be.false;
    expect(el.matches(':state(valid)'), 'a barred control is not valid either').to.be.false;
  });

  it('reports no violation inside a disabled fieldset', async () => {
    const form = (await fixture(html`
      <form>
        <fieldset disabled>
          <lr-locale-picker required name="locale" .locales=${['fr']}></lr-locale-picker>
        </fieldset>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-locale-picker') as LyraLocalePicker;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'valueMissing inside a disabled fieldset').to.be.false;
    expect(el.checkValidity(), 'checkValidity() inside a disabled fieldset').to.be.true;
  });
});

describe('explicitly empty host aria-label', () => {
  it('keeps the trigger explicitly unnamed instead of substituting the localized fallback', async () => {
    const explicit = (await fixture(
      html`<lr-locale-picker aria-label=""></lr-locale-picker>`,
    )) as LyraLocalePicker;
    await explicit.updateComplete;
    const explicitTrigger = trigger(explicit);
    expect(explicitTrigger.hasAttribute('aria-label')).to.equal(true);
    expect(explicitTrigger.getAttribute('aria-label')).to.equal('');

    const omitted = (await fixture(html`<lr-locale-picker></lr-locale-picker>`)) as LyraLocalePicker;
    await omitted.updateComplete;
    expect(trigger(omitted).getAttribute('aria-label')).to.equal('Language');
  });
});

/** Resolves what a `declaration` would compute to *inside this component's shadow root*, where the
 *  `--lr-*` design tokens actually live (declared on `:host`, so a light-DOM probe would see none
 *  of them). */
function resolvedInShadow(el: LyraLocalePicker, declaration: string, property: string): string {
  const probe = document.createElement('span');
  probe.setAttribute('style', declaration);
  el.shadowRoot!.appendChild(probe);
  const value = getComputedStyle(probe).getPropertyValue(property);
  probe.remove();
  return value;
}

describe('trigger/option hover-active paint transition', () => {
  it('declares a non-zero transition on background-color so the paint eases like lr-button', async () => {
    const el = await fixture<LyraLocalePicker>(
      html`<lr-locale-picker open value="fr" .locales=${['en', 'fr']}></lr-locale-picker>`,
    );
    el.open = true;
    await el.updateComplete;
    const triggerButton = trigger(el);
    const option = requiredItem(rows(el), 0, 'option');
    expect(getComputedStyle(triggerButton).transitionDuration).to.not.equal('0s');
    expect(getComputedStyle(triggerButton).transitionProperty).to.include('background-color');
    expect(getComputedStyle(option).transitionDuration).to.not.equal('0s');
    expect(getComputedStyle(option).transitionProperty).to.include('background-color');
  });

  it('leaves the resting trigger and option backgrounds unchanged (unset-regression)', async () => {
    const el = await fixture<LyraLocalePicker>(
      html`<lr-locale-picker open value="fr" .locales=${['en', 'fr']}></lr-locale-picker>`,
    );
    el.open = true;
    await el.updateComplete;
    const triggerButton = trigger(el);
    // Picks an option that is neither the current selection nor keyboard-active, so it is
    // genuinely at rest.
    const restingOption = [...rows(el)].find(
      (row) => row.getAttribute('aria-selected') !== 'true' && !row.hasAttribute('data-active'),
    )!;
    expect(getComputedStyle(triggerButton).backgroundColor).to.equal(
      resolvedInShadow(el, 'background-color: var(--lr-color-surface)', 'background-color'),
    );
    expect(getComputedStyle(restingOption).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  });
});

describe('popup lifecycle notifications', () => {
  const names = ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide'] as const;
  function track(el: LyraLocalePicker): string[] {
    const events: string[] = [];
    for (const name of names) el.addEventListener(name, () => events.push(name));
    return events;
  }

  it('announces direct open writes and settles both directions once', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker without-flags .locales=${['en', 'fr']}></lr-locale-picker>`);
    const events = track(el);
    el.open = true;
    await el.updateComplete;
    expect(events[0]).to.equal('lr-show');
    await waitUntil(() => events.includes('lr-after-show'));
    el.open = false;
    await waitUntil(() => events.includes('lr-after-hide'));
    expect(events).to.deep.equal([...names]);
  });

  it('lets ordinary show and hide requests be vetoed before rendering', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker without-flags .locales=${['en', 'fr']}></lr-locale-picker>`);
    const veto = (event: Event) => event.preventDefault();
    const events = track(el);
    el.addEventListener('lr-show', veto);
    el.open = true;
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
    expect(events).to.deep.equal(['lr-show']);
    el.removeEventListener('lr-show', veto);
    el.open = true;
    await waitUntil(() => events.includes('lr-after-show'));
    el.addEventListener('lr-hide', veto);
    el.open = false;
    await el.updateComplete;
    expect(el.open).to.equal(true);
    expect(el.hasAttribute('open')).to.equal(true);
    expect(events.filter(name => name === 'lr-after-hide')).to.have.length(0);
  });

  it('never emits a settled show superseded by a hide in its request listener', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker without-flags .locales=${['en', 'fr']}></lr-locale-picker>`);
    const events = track(el);
    el.addEventListener('lr-show', () => { el.open = false; }, { once: true });
    el.open = true;
    await el.updateComplete;
    expect(events[0]).to.equal('lr-show');
    expect(el.open).to.equal(false);
    await aTimeout(50);
    expect(events).to.deep.equal(['lr-show']);
  });

  it('announces a forced disabled close without allowing a hide veto', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker open without-flags .locales=${['en', 'fr']}></lr-locale-picker>`);
    const events = track(el);
    let cancelable: boolean | undefined;
    el.addEventListener('lr-hide', event => { cancelable = event.cancelable; event.preventDefault(); });
    el.disabled = true;
    await el.updateComplete;
    expect(cancelable).to.equal(false);
    expect(el.open).to.equal(false);
    await waitUntil(() => events.includes('lr-after-hide'));
    expect(events).to.deep.equal(['lr-hide', 'lr-after-hide']);
  });

  it('keeps initial markup and same-task net-zero writes silent', async () => {
    for (const initial of [false, true]) {
      const events: string[] = [];
      const record = (event: Event) => events.push(event.type);
      const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker ?open=${initial} without-flags .locales=${['en']}
        @lr-show=${record} @lr-hide=${record} @lr-after-show=${record} @lr-after-hide=${record}></lr-locale-picker>`);
      await aTimeout(30);
      expect(events).to.deep.equal([]);
      el.open = !initial;
      el.open = initial;
      await el.updateComplete;
      expect(events).to.deep.equal([]);
    }
  });

  it('cancels stale settled events on removal and reconnects closed', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker without-flags .locales=${['en']}></lr-locale-picker>`);
    const events = track(el);
    const parent = el.parentNode!;
    el.open = true;
    await el.updateComplete;
    expect(events[0]).to.equal('lr-show');
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;
    await aTimeout(50);
    expect(el.open).to.equal(false);
    expect(events).to.deep.equal(['lr-show', 'lr-hide']);
    el.open = true;
    await waitUntil(() => events.includes('lr-after-show'));
  });

  it('does not reopen when a show listener disables and cancels the request', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker without-flags .locales=${['en']}></lr-locale-picker>`);
    const events = track(el);
    el.addEventListener('lr-show', event => { el.disabled = true; event.preventDefault(); });
    el.open = true;
    await el.updateComplete;
    expect(events[0]).to.equal('lr-show');
    await aTimeout(50);
    expect(el.open).to.equal(false);
    expect(el.hasAttribute('open')).to.equal(false);
    expect(events.includes('lr-after-show')).to.equal(false);
  });

  it('keeps search text when an ordinary hide is cancelled', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker open searchable without-flags .locales=${['en', 'fr']}></lr-locale-picker>`);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    input.value = 'fr';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    el.addEventListener('lr-hide', event => event.preventDefault());
    el.open = false;
    await el.updateComplete;
    expect(el.open).to.equal(true);
    expect(input.value).to.equal('fr');
  });


  it('lets an in-flight opening settle after an intervening hide is vetoed', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker without-flags .locales=${['en', 'fr']}></lr-locale-picker>`);
    const events = track(el);
    el.addEventListener('lr-hide', event => event.preventDefault());
    el.open = true;
    await el.updateComplete;
    expect(events).to.deep.equal(['lr-show']);
    el.open = false;
    await el.updateComplete;
    expect(el.open).to.equal(true);
    await waitUntil(() => events.includes('lr-after-show'));
    expect(events).to.deep.equal(['lr-show', 'lr-hide', 'lr-after-show']);
  });


  it('retains Escape ownership when a close is vetoed', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker without-flags .locales=${['en', 'fr']}></lr-locale-picker>`);
    await focusByKeyboard(trigger(el));
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(el.open).to.equal(true);
    const veto = (event: Event) => event.preventDefault();
    el.addEventListener('lr-hide', veto);
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    expect(el.open).to.equal(true);
    expect(popupOverlay(el)?.isActive()).to.equal(true);
    expect(el.shadowRoot!.activeElement === trigger(el)).to.equal(true);
    el.removeEventListener('lr-hide', veto);
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(el.shadowRoot!.activeElement === trigger(el)).to.equal(true);
  });

  it('announces one forced hide when removal overtakes an unrendered close', async () => {
    const el = await fixture<LyraLocalePicker>(html`<lr-locale-picker open without-flags .locales=${['en']}></lr-locale-picker>`);
    const events = track(el);
    el.open = false;
    el.remove();
    await el.updateComplete;
    await aTimeout(30);
    expect(events).to.deep.equal(['lr-hide']);
  });

});
