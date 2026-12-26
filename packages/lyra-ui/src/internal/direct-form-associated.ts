import type { LitElement } from 'lit';

/** A write to the public `form` IDL may name an owner by id while reads stay element-valued. */
export type FormOwnerValue = string | HTMLFormElement | null;

/** Reflects a form-owner ID without changing the element-valued read contract. */
export function setFormOwner(host: HTMLElement, owner: FormOwnerValue): void {
  const id = typeof owner === 'string' ? owner : owner?.id ?? '';
  if (id) host.setAttribute('form', id);
  else host.removeAttribute('form');
}

/** Returns the browser-resolved form owner for a form-associated custom element. */
export function getFormOwner(internals: ElementInternals): HTMLFormElement | null {
  return internals.form;
}

interface DirectCustomErrorHost extends LitElement {
  setCustomValidity(message: string): void;
  resetValidity?(): void;
}

interface CustomErrorInstanceState {
  readonly getCustomValidityMessage: () => string;
  committing: boolean;
  resetting: boolean;
}

const instanceStates = new WeakMap<HTMLElement, CustomErrorInstanceState>();
const installedPrototypes = new WeakSet<object>();
const wrappedCustomErrorMethods = new WeakSet<(...args: any[]) => unknown>();

function reflectCustomErrorAttribute(host: HTMLElement, message: string): void {
  if (message) {
    if (host.getAttribute('custom-error') !== message) host.setAttribute('custom-error', message);
  } else if (host.hasAttribute('custom-error')) {
    host.removeAttribute('custom-error');
  }
}

function readCustomError(this: DirectCustomErrorHost): string | null {
  return instanceStates.get(this)?.getCustomValidityMessage() || null;
}

function installCustomErrorDescriptors(target: DirectCustomErrorHost): void {
  const currentSet = target.setCustomValidity;
  if (typeof currentSet === 'function' && !wrappedCustomErrorMethods.has(currentSet)) {
    const commit = function commitCustomError(
      this: DirectCustomErrorHost,
      next: string | null | undefined,
    ): void {
      const state = instanceStates.get(this);
      const message = next ?? '';
      if (!state) {
        currentSet.call(this, message);
        return;
      }
      if (state.committing) {
        if (state.resetting) currentSet.call(this, message);
        return;
      }
      const old = state.getCustomValidityMessage() || null;
      state.committing = true;
      try {
        currentSet.call(this, message);
        reflectCustomErrorAttribute(this, state.getCustomValidityMessage() || '');
      } finally {
        state.committing = false;
      }
      this.requestUpdate('customError', old);
    };
    wrappedCustomErrorMethods.add(commit);
    Object.defineProperty(target, 'customError', {
      configurable: true,
      enumerable: true,
      get: readCustomError,
      set: commit,
    });
    Object.defineProperty(target, 'setCustomValidity', {
      configurable: true,
      writable: true,
      value: commit,
    });
  }
  const currentReset = target.resetValidity;
  if (typeof currentReset === 'function' && !wrappedCustomErrorMethods.has(currentReset)) {
    const reset = function resetCustomError(this: DirectCustomErrorHost): void {
      const state = instanceStates.get(this);
      if (!state) {
        currentReset.call(this);
        return;
      }
      if (state.committing) return;
      const old = state.getCustomValidityMessage() || null;
      state.committing = true;
      state.resetting = true;
      try {
        currentReset.call(this);
        reflectCustomErrorAttribute(this, state.getCustomValidityMessage() || '');
      } finally {
        state.resetting = false;
        state.committing = false;
      }
      this.requestUpdate('customError', old);
    };
    wrappedCustomErrorMethods.add(reset);
    Object.defineProperty(target, 'resetValidity', {
      configurable: true,
      writable: true,
      value: reset,
    });
  }
}

/**
 * Installs the reflected `customError` IDL on a control that manages `ElementInternals` directly.
 * Descriptors are installed once per custom-element prototype rather than per instance, preserving
 * shared hidden classes while keeping per-instance hook state in a `WeakMap`.
 */
export function installCustomErrorProperty(
  host: DirectCustomErrorHost,
  getCustomValidityMessage: () => string,
): void {
  if (instanceStates.has(host) || Object.prototype.hasOwnProperty.call(host, 'customError')) return;
  instanceStates.set(host, {
    getCustomValidityMessage,
    committing: false,
    resetting: false,
  });
  const proto = Object.getPrototypeOf(host) as DirectCustomErrorHost | null;
  const canWrapPrototype =
    proto !== null &&
    proto !== Object.prototype &&
    (typeof HTMLElement === 'undefined' || proto !== HTMLElement.prototype) &&
    (typeof Element === 'undefined' || proto !== Element.prototype) &&
    !Object.prototype.hasOwnProperty.call(host, 'setCustomValidity') &&
    !Object.prototype.hasOwnProperty.call(host, 'resetValidity');
  if (canWrapPrototype) {
    if (!installedPrototypes.has(proto)) {
      installCustomErrorDescriptors(proto);
      installedPrototypes.add(proto);
    }
    return;
  }
  installCustomErrorDescriptors(host);
}
