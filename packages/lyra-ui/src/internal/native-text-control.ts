import { nothing, type LitElement } from 'lit';
import { normalizeAutocorrect, viewAccessors } from './converters.js';

/** Preserve the selected-range overload when callers omit either explicit endpoint. */
export function setNativeRangeText(
  target: Pick<HTMLInputElement, 'setRangeText'>,
  replacement: string,
  start?: number,
  end?: number,
  selectionMode?: SelectionMode,
): void {
  if (start === undefined || end === undefined) target.setRangeText(replacement);
  else target.setRangeText(replacement, start, end, selectionMode);
}

/** Keep the browser's autocorrect default until the author supplies a hint or disables it. */
export function nativeAutocorrectAttribute(host: Element, enabled: boolean): 'on' | 'off' | typeof nothing {
  return host.hasAttribute('autocorrect') || !enabled ? enabled ? 'on' : 'off' : nothing;
}

type NativeTextElement = HTMLInputElement | HTMLTextAreaElement;
type NativeSelectionDirection = 'forward' | 'backward' | 'none';

/**
 * Writes a host value into its native text control before the render that would, once per new value.
 * Text that differs without a newer host value stays: a password manager, an extension or a
 * composition can put it there ahead of its `input` event.
 */
export class NativeTextSync {
  private control: NativeTextElement | undefined;
  private text = '';

  /** Writes `text` unless `control` already received it, for a native read or edit in this task. */
  write(control: NativeTextElement, text: string): void {
    if (control === this.control && text === this.text) return;
    this.rendered(control, text);
    if (control.value !== text) control.value = text;
  }

  /** Records that a render wrote `text` into `control`. */
  rendered(control: NativeTextElement | null | undefined, text: string): void {
    this.control = control ?? undefined;
    this.text = text;
  }

  /** Lets the next {@link write} through even for the same text, as a form reset restores it. */
  invalidate(): void {
    this.control = undefined;
  }
}

/**
 * Property descriptors forwarding the native selection API (`selectionStart`, `selectionEnd`,
 * `selectionDirection`, and with `methods` also `setSelectionRange()` and `select()`) to the
 * control's inner field. Reads are `null` and writes are no-ops while no field is rendered. Install
 * with {@linkcode installNativeSelectionAccessors} and declare the members with `declare`.
 */
function nativeSelectionAccessors<T extends object>(
  getEl: (host: T) => NativeTextElement | null | undefined,
  methods: boolean,
): PropertyDescriptorMap & ThisType<T> {
  const accessors: PropertyDescriptorMap & ThisType<T> = {
    selectionStart: {
      configurable: true,
      get(this: T): number | null { return getEl(this)?.selectionStart ?? null; },
      set(this: T, value: number | null) { const el = getEl(this); if (el) el.selectionStart = value ?? 0; },
    },
    selectionEnd: {
      configurable: true,
      get(this: T): number | null { return getEl(this)?.selectionEnd ?? null; },
      set(this: T, value: number | null) { const el = getEl(this); if (el) el.selectionEnd = value ?? 0; },
    },
    selectionDirection: {
      configurable: true,
      get(this: T): NativeSelectionDirection | null {
        return (getEl(this)?.selectionDirection as NativeSelectionDirection | null | undefined) ?? null;
      },
      set(this: T, value: NativeSelectionDirection | null) {
        const el = getEl(this);
        if (el) el.selectionDirection = value ?? 'none';
      },
    },
  };
  if (!methods) return accessors;
  return {
    ...accessors,
    setSelectionRange: {
      configurable: true,
      writable: true,
      value(this: T, start: number | null, end: number | null, direction: NativeSelectionDirection = 'none'): void {
        getEl(this)?.setSelectionRange(start, end, direction);
      },
    },
    select: {
      configurable: true,
      writable: true,
      value(this: T): void { getEl(this)?.select(); },
    },
  };
}

/** Declares accessors installed on `proto` to its class. */
function declareViewAccessors(proto: object, ...names: string[]): void {
  const component = proto.constructor as Partial<Pick<typeof LitElement, 'createProperty'>>;
  for (const [name, options] of Object.entries(viewAccessors(...names))) component.createProperty?.(name, options);
}

/** Options for {@linkcode installNativeSelectionAccessors}. */
export interface NativeSelectionInstallOptions {
  /**
   * Also install `select()` and `setSelectionRange()` (default `true`). Pass `false` when the class
   * declares those methods itself: the manifest analyzer reads a `declare`d member as a field, so a
   * documented method must stay a real class method.
   */
  methods?: boolean;
}

/** Defines {@linkcode nativeSelectionAccessors} on `proto` (a component's `prototype`). */
export function installNativeSelectionAccessors<T extends object>(
  proto: T,
  getEl: (host: T) => NativeTextElement | null | undefined,
  options: NativeSelectionInstallOptions = {},
): void {
  Object.defineProperties(proto, nativeSelectionAccessors<T>(getEl, options.methods !== false));
  declareViewAccessors(proto, 'selectionStart', 'selectionEnd', 'selectionDirection');
}

/** Defines the lowercase `inputmode` / `enterkeyhint` IDL aliases over `inputMode` / `enterKeyHint`. */
export function installNativeInputModeAliases(
  proto: object & { inputMode: string; enterKeyHint: string },
): void {
  Object.defineProperties(proto, {
    inputmode: {
      configurable: true,
      get(this: { inputMode: string }): string { return this.inputMode; },
      set(this: { inputMode: string }, next: string) { this.inputMode = next ?? ''; },
    },
    enterkeyhint: {
      configurable: true,
      get(this: { enterKeyHint: string }): string { return this.enterKeyHint; },
      set(this: { enterKeyHint: string }, next: string) { this.enterKeyHint = next ?? ''; },
    },
  });
  declareViewAccessors(proto, 'inputmode', 'enterkeyhint');
}

/**
 * Backing state for a normalizing `autocorrect` accessor: the boolean the property reads, written
 * through {@linkcode normalizeAutocorrect}. A write that changes neither the boolean nor the
 * presence of the attribute requests no update; presence decides whether the native hint renders,
 * so removing an `on` attribute must re-render.
 */
export class AutocorrectState {
  private current: boolean;
  private present = false;

  constructor(
    private readonly host: Element & { requestUpdate(): void },
    initial: boolean,
    private readonly attribute = 'autocorrect',
  ) {
    this.current = initial;
  }

  get value(): boolean { return this.current; }

  set(next: boolean | string | null): void {
    const value = normalizeAutocorrect(next);
    const present = this.host.hasAttribute(this.attribute);
    if (value === this.current && present === this.present) return;
    this.current = value;
    this.present = present;
    this.host.requestUpdate();
  }
}
