/**
 * `ElementInternals` attachment helpers, deliberately in their own module rather than in
 * `form-associated.ts`.
 *
 * `form-associated.ts` calls `resolveLyraString(...)` for its validation messages, so the
 * default-string slice generator treats ANY import from it as pulling that message key into the
 * importing component's slice. `lr-toast` needs only `attachInternalsSafely()` and is not a form
 * control, so importing it from there would ship a `fieldRequired` string in a toast region --
 * exactly the incidental-key bloat 9.0.0 removed elsewhere. This module has no localization
 * dependency at all, so importing it costs nothing.
 *
 * `form-associated.ts` re-exports both symbols, so existing importers are unaffected.
 */

/** Local validity for an absent or incomplete form implementation. */
function fallbackValidity() {
  let flags: ValidityStateFlags = {};
  let message = '';
  const validity = {} as ValidityState;
  const validityKeys: (keyof ValidityStateFlags)[] = [
    'badInput',
    'customError',
    'patternMismatch',
    'rangeOverflow',
    'rangeUnderflow',
    'stepMismatch',
    'tooLong',
    'tooShort',
    'typeMismatch',
    'valueMissing',
  ];
  for (const key of validityKeys) {
    Object.defineProperty(validity, key, { enumerable: true, get: () => Boolean(flags[key]) });
  }
  Object.defineProperty(validity, 'valid', {
    enumerable: true,
    get: () => validityKeys.every((key) => !flags[key]),
  });
  return {
    validity,
    get validationMessage(): string { return message; },
    setValidity(next: ValidityStateFlags = {}, nextMessage = ''): void {
      flags = { ...next };
      message = nextMessage;
    },
    checkValidity(): boolean { return validity.valid; },
    reportValidity(): boolean { return validity.valid; },
  };
}

/**
 * Minimal ElementInternals substitute for DOM implementations that expose
 * form-associated custom elements but do not implement `attachInternals()` yet.
 * Keeping the shape here means components remain constructible in SSR/test DOMs;
 * native browsers still use their real internals and form participation.
 *
 * Form participation (`setFormValue`, `form`, `labels`) is inert, since there is nothing to
 * participate in, but `validity` and `states` are real: both are read back by components
 * (`internals.validity.valid`, `internals.states.has(...)`), so a stub that always answers
 * "empty" would report a *wrong* answer rather than a missing one. `states` can't drive CSS
 * `:state()` matching without a real `ElementInternals` behind it — it degrades to an
 * observable-but-unstyled record of the same state names a browser would expose.
 *
 * Used by shared form-control plumbing and non-form components that need internals. Native form
 * participation remains inert in environments without the platform API.
 */
export function createFallbackInternals(): ElementInternals {
  // A plain `Set<string>` already implements every member `CustomStateSet` exposes
  // (`add`/`delete`/`has`/`clear`/`size`/iteration); only the CSS side is missing here.
  const states = new Set<string>() as unknown as CustomStateSet;
  return Object.assign(fallbackValidity(), {
    form: null,
    labels: [] as unknown as NodeList,
    willValidate: false,
    states,
    setFormValue(): void {},
  }) as unknown as ElementInternals;
}

/**
 * `host.attachInternals()`, degrading to `createFallbackInternals()` rather than throwing when the
 * host environment either has no such method at all (a DOM shim that stops short of
 * `ElementInternals`) or has one that throws (already-attached internals, a partial polyfill).
 * Direct property access is deliberately avoided: a partial DOM can expose `attachInternals`
 * through an accessor that throws before a callable can be saved. Only an own or inherited data
 * descriptor is eligible, and the saved callable is invoked exactly once. Constructing a control
 * must never be the thing that breaks a downstream consumer's non-browser test suite.
 */
export function attachInternalsSafely(host: HTMLElement): ElementInternals {
  type AttachInternals = (this: HTMLElement) => ElementInternals;
  let current: object | null = host;
  let attachInternals: AttachInternals | undefined;
  try {
    while (current) {
      const descriptor = Object.getOwnPropertyDescriptor(current, 'attachInternals');
      if (descriptor) {
        if ('value' in descriptor && typeof descriptor.value === 'function') {
          attachInternals = descriptor.value as AttachInternals;
        }
        break;
      }
      current = Object.getPrototypeOf(current) as object | null;
    }
  } catch {
    return createFallbackInternals();
  }
  if (!attachInternals) return createFallbackInternals();
  let internals: ElementInternals;
  try {
    internals = Reflect.apply(attachInternals, host, []);
  } catch {
    return createFallbackInternals();
  }
  if (!internals) return createFallbackInternals();
  // Lit SSR supplies an empty validity object and no-op methods. Preserve the attached object
  // for ARIA reflection. Native getters can throw on non-form elements, so never invoke them.
  try {
    const state: unknown = Object.getOwnPropertyDescriptor(internals, 'validity')?.value;
    if (state && typeof state === 'object' && !('valid' in state) && !Reflect.ownKeys(state).length && Object.isExtensible(internals)) {
      const members = Object.getOwnPropertyDescriptors(fallbackValidity());
      // defineProperties can install earlier members before rejecting a read-only one.
      if (Object.keys(members).every(key => Object.getOwnPropertyDescriptor(internals, key)?.configurable !== false)) {
        Object.defineProperties(internals, members);
      }
    }
  } catch {
    // An attached host object may forbid inspection or extension. Keep its original capabilities.
  }
  return internals;
}
