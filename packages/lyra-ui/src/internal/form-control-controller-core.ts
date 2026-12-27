import type { LitElement } from 'lit';
import { AnchoredValidityController, resolveValidityAnchor } from './anchored-validity.js';
import { attachInternalsSafely } from './element-internals.js';
import { setCustomState } from './custom-states.js';
import { installCustomErrorProperty } from './direct-form-associated.js';
import { isStaticValidityCheckInProgress, withStaticValidityCheck } from './invalid-event-alias.js';

export interface FormControlHost extends LitElement {
  setCustomValidity(message: string): void;
  resetValidity?(): void;
}

export interface FormControlOptions {
  invalid?: (init: { cancelable: true }) => CustomEvent<unknown>;
  interacted?: () => void;
  customError?: () => string;
  /** What `:state(disabled)` reports; defaults to the host's `effectiveDisabled ?? disabled`, or a
   *  live `:disabled` match. */
  disabledState?: () => boolean;
}

const controllersByHost = /* @__PURE__ */ new WeakMap<HTMLElement, FormControlCoreController>();
const wrappedAttributeMethods = /* @__PURE__ */ new WeakSet<(...args: any[]) => unknown>();

function isDisabledAttributeName(name: unknown): boolean {
  if (typeof name === 'string') return name === 'disabled' || name.toLowerCase() === 'disabled';
  return String(name).toLowerCase() === 'disabled';
}

function wrapAttributeMethod(
  target: HTMLElement,
  method: 'setAttribute' | 'removeAttribute' | 'toggleAttribute',
): void {
  const original = target[method] as ((...args: any[]) => any) | undefined;
  if (typeof original !== 'function' || wrappedAttributeMethods.has(original)) return;
  let wrapped: (...args: any[]) => any;
  if (method === 'setAttribute') {
    wrapped = function setAttribute(this: HTMLElement, name: string, value: string): void {
      if (!isDisabledAttributeName(name)) {
        original.call(this, name, value);
        return;
      }
      const controller = controllersByHost.get(this);
      if (!controller) {
        original.call(this, name, value);
        return;
      }
      controller.runDisabledAttributeMutation(() => { original.call(this, name, value); });
    };
  } else if (method === 'removeAttribute') {
    wrapped = function removeAttribute(this: HTMLElement, name: string): void {
      if (!isDisabledAttributeName(name)) {
        original.call(this, name);
        return;
      }
      const controller = controllersByHost.get(this);
      if (!controller) {
        original.call(this, name);
        return;
      }
      controller.runDisabledAttributeMutation(() => { original.call(this, name); });
    };
  } else {
    wrapped = function toggleAttribute(this: HTMLElement, name: string, force?: boolean): boolean {
      const hasForce = arguments.length >= 2;
      if (!isDisabledAttributeName(name)) {
        return (hasForce ? original.call(this, name, force) : original.call(this, name)) as boolean;
      }
      const controller = controllersByHost.get(this);
      if (!controller) {
        return (hasForce ? original.call(this, name, force) : original.call(this, name)) as boolean;
      }
      return controller.runDisabledAttributeMutation(() =>
        (hasForce ? original.call(this, name, force) : original.call(this, name)) as boolean);
    };
  }
  wrappedAttributeMethods.add(wrapped);
  Object.defineProperty(target, method, {
    configurable: true,
    writable: true,
    value: wrapped,
  });
}

/**
 * Installs prototype-level `setAttribute`/`removeAttribute`/`toggleAttribute` guards once per
 * custom-element prototype (instead of assigning 3 fresh closures onto every instance), keeping
 * clean V8 hidden classes while preserving subclass overrides and exact `toggleAttribute` arity.
 */
function installDisabledAttributeGuards(host: HTMLElement): void {
  if (typeof HTMLElement === 'undefined' || typeof Element === 'undefined') return;
  const proto = Object.getPrototypeOf(host) as HTMLElement | null;
  const canWrapPrototype =
    proto !== null &&
    proto !== HTMLElement.prototype &&
    proto !== Element.prototype &&
    proto !== Object.prototype;
  for (const method of ['setAttribute', 'removeAttribute', 'toggleAttribute'] as const) {
    if (Object.prototype.hasOwnProperty.call(host, method) || !canWrapPrototype) {
      wrapAttributeMethod(host, method);
    } else {
      wrapAttributeMethod(proto, method);
    }
  }
}

/**
 * Shared FACE setup and validation without native server-control edit preservation, for controls
 * such as `<lr-button>` that never render native `<input>`, `<textarea>`, or `<select>` elements.
 */
export class FormControlCoreController extends AnchoredValidityController {
  readonly formInternals: ElementInternals;
  private disabledMutationDepth = 0;
  private readonly disabledState: () => boolean;

  constructor(private readonly host: FormControlHost, options: FormControlOptions = {}) {
    const internals = attachInternalsSafely(host);
    super(host, internals, () => resolveValidityAnchor(host));
    this.formInternals = internals;
    if (options.invalid || options.interacted) {
      const emitAlias = options.invalid;
      const markInteracted = options.interacted;
      host.addEventListener('invalid', (event) => {
        if (event.composedPath()[0] !== host) return;
        if (emitAlias) {
          const alias = emitAlias({ cancelable: true });
          if (alias?.defaultPrevented) event.preventDefault();
        }
        if (markInteracted && !isStaticValidityCheckInProgress(host)) {
          markInteracted();
        }
      });
    }
    if (options.customError) installCustomErrorProperty(host, options.customError);
    // The live `:disabled` match covers a disabled fieldset whose callback has not reached the
    // control yet, as when a control is re-enabled inside one in the same task.
    this.disabledState = options.disabledState ?? (() => {
      const state = host as unknown as { effectiveDisabled?: boolean; disabled?: boolean };
      return Boolean(state.effectiveDisabled ?? state.disabled) ||
        (typeof host.matches === 'function' && host.matches(':disabled'));
    });

    // Bracket native reactions regardless of whether disabled or attributeChanged fires first.
    controllersByHost.set(host, this);
    installDisabledAttributeGuards(host);
  }

  /** @internal */
  runDisabledAttributeMutation<T>(mutate: () => T): T {
    this.disabledMutationDepth++;
    try { return mutate(); }
    finally {
      this.disabledMutationDepth--;
      // A disabled setter reflects its attribute synchronously, so the state follows in the same task.
      if (this.disabledMutationDepth === 0) this.syncDisabledState();
    }
  }

  get reflectingDisabled(): boolean { return this.disabledMutationDepth > 0; }

  /** Publishes `:state(disabled)` now: from `disabledState` when given, else the host's effective
   *  disabled state (own, fieldset or owner). */
  syncDisabledState(): void {
    setCustomState(this.formInternals, 'disabled', this.disabledState());
  }

  /** Republishes `:state(disabled)` and refreshes localized validation messages before each render. */
  override hostUpdate(): void {
    super.hostUpdate();
    this.syncDisabledState();
  }

  /** Refresh the cascade after own disablement ends, including a fieldset's first legend. */
  fieldsetDisabled(previous: boolean): boolean {
    return this.host.hasAttribute('disabled') || typeof this.host.matches !== 'function'
      ? previous : this.host.matches(':disabled');
  }

  /** Flush only an existing render, so same-tick native constraints are current. */
  syncConstraints(): void {
    const host = this.host as unknown as { hasUpdated: boolean; performUpdate(): void };
    if (host.hasUpdated) host.performUpdate();
  }

  checkValidity(update?: () => void): boolean {
    this.syncConstraints();
    update?.();
    return withStaticValidityCheck(this.host, () => this.formInternals.checkValidity());
  }

  /**
   * Flushes a pending render, runs `prepare` (recompute validity, mark the control interacted,
   * reveal errors), then reports through ElementInternals -- the shape every control's
   * `reportValidity()` repeats. A submit attempt counts as interaction, so callers mark it in `prepare`.
   */
  reportValidity(prepare?: () => void): boolean {
    this.syncConstraints();
    prepare?.();
    return this.formInternals.reportValidity();
  }
}

/** Reflect the submission key synchronously; callers retain their own value synchronization. */
export function reflectFormName(host: HTMLElement, name: string | null): void {
  reflectAttribute(host, 'name', name || null);
}

/**
 * Writes `value` unless the attribute already has it. During an upgrade Chromium and Firefox deliver
 * a write made by an attribute reaction only after the connect, where it would count as a newer
 * assignment than the properties set before the definition.
 */
export function reflectAttribute(host: Element, name: string, value: string | null): void {
  if (value === null) host.removeAttribute(name);
  else if (host.getAttribute(name) !== value) host.setAttribute(name, value);
}
