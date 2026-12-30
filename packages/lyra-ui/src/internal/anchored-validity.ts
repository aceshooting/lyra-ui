import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { LYRA_DEFAULT_valueInvalid } from './default-strings/shared.generated.js';
import { resolveLyraString } from './localization-runtime.js';

// The shared default is a plain string, not a plural table.
const DEFAULT_INVALID_MESSAGE = LYRA_DEFAULT_valueInvalid as string;
const DEFAULT_INVALID_STRINGS = Object.freeze({ valueInvalid: LYRA_DEFAULT_valueInvalid });

/**
 * Guarantees a non-empty validation message whenever `ElementInternals.setValidity()` has any
 * failing flag, so a blank `.strings` override or empty catalog entry can never trigger a
 * synchronous `TypeError`.
 */
function resolveValidationMessage(host: ReactiveControllerHost): string {
  const localize = (host as { localize?: (key: string) => string }).localize;
  if (typeof localize === 'function') {
    const hostFallback = localize.call(host, 'valueInvalid');
    if (typeof hostFallback === 'string' && hostFallback.trim()) return hostFallback;
  }
  if ((host as Partial<Node>).nodeType === 1) {
    const registered = resolveLyraString(
      host as unknown as Element,
      'valueInvalid',
      undefined,
      undefined,
      undefined,
      DEFAULT_INVALID_STRINGS,
    );
    if (registered.trim()) return registered;
  }
  return DEFAULT_INVALID_MESSAGE;
}

/** @internal */
export const VALIDITY_ANCHOR = Symbol('lr-validity-anchor');

/** @internal */
export const SET_ANCHORED_VALIDITY = Symbol('lr-set-anchored-validity');

/** A translated intrinsic message can be resolved again when the host updates its locale. */
export type IntrinsicValidityMessage = string | (() => string);

/** @internal */
interface ValidityAnchorProvider {
  [VALIDITY_ANCHOR](): HTMLElement | null | undefined;
}

/** @internal */
export function resolveValidityAnchor(provider: unknown): HTMLElement | undefined {
  if (!provider || (typeof provider !== 'object' && typeof provider !== 'function')) return undefined;
  const resolver = (provider as Partial<ValidityAnchorProvider>)[VALIDITY_ANCHOR];
  if (typeof resolver !== 'function') return undefined;
  return resolver.call(provider) ?? undefined;
}

/** Realm-neutral DOMException brand/name check that rejects `{ name: 'NotFoundError' }` lookalikes. */
function isNotFoundDomException(error: unknown): boolean {
  if (typeof DOMException !== 'function') return false;
  const nameGetter = Object.getOwnPropertyDescriptor(DOMException.prototype, 'name')?.get;
  if (typeof nameGetter !== 'function') return false;
  try {
    return nameGetter.call(error) === 'NotFoundError';
  } catch {
    return false;
  }
}

function sameFlags(a: ValidityStateFlags, b: ValidityStateFlags): boolean {
  if (a === b) return true;
  for (const key in a) {
    if (Boolean(a[key as keyof ValidityStateFlags]) !== Boolean(b[key as keyof ValidityStateFlags])) return false;
  }
  for (const key in b) {
    if (!(key in a) && Boolean(b[key as keyof ValidityStateFlags])) return false;
  }
  return true;
}

/**
 * Keeps ElementInternals validity synchronous while refreshing its focus
 * anchor after every render. The refresh is required because validity can be
 * computed before the first shadow render and because conditional templates
 * can replace a previously registered anchor.
 *
 * It also owns the two-layer validity model every control needs to support
 * `setCustomValidity()`: the *intrinsic* state a control recomputes from its
 * own constraints on every change (`setValidity()`), and the *custom* error a
 * consumer sets out of band (`setCustomValidity()`, typically a server-side
 * rejection). Keeping both layers here is what makes the custom error survive
 * the constant `setValidity()` traffic — a control calls `setValidity()` many
 * times per interaction, and every one of those calls would otherwise wipe the
 * consumer's error out.
 *
 * @internal
 */
export class AnchoredValidityController implements ReactiveController {
  /** Effective state actually handed to `internals.setValidity()`: intrinsic + custom overlay. */
  private flags: ValidityStateFlags = {};
  /** Last state the control computed from its own constraints. */
  private intrinsicFlags: ValidityStateFlags = {};
  private intrinsicMessage: IntrinsicValidityMessage = '';
  /** Consumer-supplied error; empty means "no custom error". */
  private customMessage = '';
  private revision = 0;
  private refreshToken = 0;
  /** What the browser holds now, so an unchanged state is not handed over again. It starts valid. */
  private installed: { flags: ValidityStateFlags; message: string; anchor: HTMLElement | undefined } =
    { flags: {}, message: '', anchor: undefined };

  constructor(
    private readonly validityHost: ReactiveControllerHost,
    private readonly internals: ElementInternals,
    private readonly getAnchor: () => HTMLElement | null | undefined,
  ) {
    validityHost.addController(this);
  }

  /** The control's own constraint state. Never clears a custom error — see `commit()`. */
  setValidity(flags: ValidityStateFlags = {}, message: IntrinsicValidityMessage = ''): void {
    this.intrinsicFlags = { ...flags };
    this.intrinsicMessage = message;
    this.commit();
  }

  /**
   * Consumer-supplied validation error, layered on top of the intrinsic state. A non-empty
   * `message` raises `customError` and takes over `validationMessage` (native precedence);
   * `''` clears it and republishes whatever the control's own constraints last computed — a
   * cleared custom error must never be able to mark an intrinsically invalid control valid.
   */
  setCustomValidity(message: string): void {
    this.customMessage = message ?? '';
    this.commit();
  }

  /** The current custom error message, or `''` when none is set. */
  get customValidityMessage(): string {
    return this.customMessage;
  }

  /** Recomputes the effective state from both layers and pushes it to `ElementInternals`. */
  private commit(): void {
    // Spread the intrinsic flags through untouched when there is no custom error, so behavior is
    // byte-for-byte what it was before custom validity existed.
    this.flags = this.customMessage
      ? { ...this.intrinsicFlags, customError: true }
      : { ...this.intrinsicFlags };
    this.revision += 1;
    this.apply();
  }

  refreshAnchor(): void {
    if (this.isInvalid()) this.apply();
  }

  hostUpdate(): void {
    if (!this.isInvalid()) return;
    const message = this.message();
    const last = this.installed;
    if (last.message === message && sameFlags(last.flags, this.flags)) return;
    const anchor = last.anchor?.isConnected ? last.anchor : undefined;
    if (anchor) {
      try {
        this.install(message, anchor);
        return;
      } catch (error) {
        if (!isNotFoundDomException(error)) throw error;
      }
    }
    this.apply(message);
  }

  hostUpdated(): void {
    if (!this.isInvalid()) return;
    const revision = this.revision;
    const token = ++this.refreshToken;
    // Rebind just after the host's update so focus side effects from an
    // already-visible validation UI cannot schedule a new Lit update from
    // inside hostUpdated(). This microtask runs before updateComplete settles.
    queueMicrotask(() => {
      if (token !== this.refreshToken || revision !== this.revision) return;
      const message = this.message();
      if (this.apply(message)) return;
      // Nested custom controls may render one microtask after their parent.
      // Retry once so an outer form can anchor inside that nested shadow tree.
      queueMicrotask(() => {
        if (token === this.refreshToken && revision === this.revision) this.apply(message);
      });
    });
  }

  private isInvalid(): boolean {
    const flags = this.flags;
    for (const key in flags) {
      if (flags[key as keyof ValidityStateFlags]) return true;
    }
    return false;
  }

  /** The text for the current state, in the host's current language. A valid state has none. */
  private message(): string {
    if (this.customMessage) return this.customMessage;
    if (!this.isInvalid()) return '';
    const message = typeof this.intrinsicMessage === 'function' ? this.intrinsicMessage() : this.intrinsicMessage;
    return message.trim() ? message : resolveValidationMessage(this.validityHost);
  }

  /** Returns true when an invalid state was installed with a real anchor. */
  private apply(message = this.message()): boolean {
    const invalid = this.isInvalid();
    const anchor = invalid ? this.getAnchor() : undefined;
    if (anchor?.isConnected) {
      try {
        this.install(message, anchor);
        return true;
      } catch (error) {
        // A stale or incorrectly provided non-descendant anchor must not
        // break the host's update. Preserve validity and fall back to the
        // host until the next fresh render resolves a legal descendant.
        if (!isNotFoundDomException(error)) throw error;
      }
    }
    this.install(message);
    return false;
  }

  private install(message: string, anchor?: HTMLElement): void {
    const last = this.installed;
    if (last.message === message && last.anchor === anchor && sameFlags(last.flags, this.flags)) return;
    if (anchor) this.internals.setValidity(this.flags, message, anchor);
    else this.internals.setValidity(this.flags, message);
    this.installed = { flags: this.flags, message, anchor };
  }
}
