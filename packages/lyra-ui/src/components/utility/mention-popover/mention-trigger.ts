import { mentionBindings } from './mention-binding.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { dispatchNativeInputEvent } from '../../../internal/native-event-relay.js';
import type { LyraMentionItem, LyraMentionPopover } from './mention-popover.class.js';

type NativeField = HTMLInputElement | HTMLTextAreaElement;

/**
 * A rich text field without a native text control, such as `<lr-rich-text-editor>`: completion reads
 * and edits through its caret. Any element implementing these three methods and a `value` can be
 * connected; `<lr-mention-popover>` positions itself at `caretRect()` while the element is its anchor.
 */
export interface LyraMentionTextSurface {
  /** Up to `max` characters of the current text block before a collapsed caret; `''` for a range. */
  textBeforeCaret(max: number): string;
  /** The caret's viewport rectangle, or `null` when there is none to measure. */
  caretRect(): DOMRect | null;
  /** Replaces the `length` characters before the collapsed caret with plain `text`; returns whether it did. */
  replaceBeforeCaret(length: number, text: string): boolean;
}

export type LyraMentionField =
  | NativeField
  | (HTMLElement & { readonly input: NativeField | null; value: string })
  | (HTMLElement & LyraMentionTextSurface & { readonly value: string });

type NativeMentionField = NativeField | (HTMLElement & { readonly input: NativeField | null; value: string });
type SurfaceField = HTMLElement & LyraMentionTextSurface & { readonly value: string };

/** How far back a text surface is read for the trigger; a query longer than this never completes. */
const SURFACE_LOOKBEHIND = 512;

function isTextSurface(field: LyraMentionField): field is SurfaceField {
  if (field.localName === 'input' || field.localName === 'textarea' || 'input' in field) return false;
  const surface = field as Partial<LyraMentionTextSurface>;
  return typeof surface.textBeforeCaret === 'function' && typeof surface.caretRect === 'function' &&
    typeof surface.replaceBeforeCaret === 'function';
}

export interface LyraMentionTriggerOptions {
  /** Opening token, retained when the chosen label replaces the typed query. */
  trigger: string;
  /** Text appended after the chosen label. */
  closing?: string | undefined;
  /** Tokens that end a query. Defaults to a newline and the nonempty closing token. */
  terminators?: readonly string[] | undefined;
  /** Optional initial candidates. The popover's items and filter can also be updated directly. */
  items?: readonly LyraMentionItem[] | undefined;
}

/**
 * Connect a native or Lyra text field, or a {@link LyraMentionTextSurface} such as
 * `<lr-rich-text-editor>`, to a mention popover. Returns an idempotent disposer.
 * Completion edits the field at the caret, preserving the trigger and the text after the caret; a
 * text surface receives it as plain text through `replaceBeforeCaret()`.
 * Call preventDefault() on lr-mention-select to provide your own insertion.
 */
export function attachMentionTrigger(field: LyraMentionField, popover: LyraMentionPopover, options: LyraMentionTriggerOptions): () => void {
  const { trigger, closing = '' } = options;
  if (!trigger) throw new TypeError('A mention trigger must contain text.');
  const terminators = (options.terminators ?? ['\n', closing]).filter(Boolean);
  mentionBindings.get(popover)?.dispose();
  if (isTextSurface(field)) return attachSurfaceTrigger(field, popover, trigger, closing, terminators, options.items);
  return attachNativeTrigger(field as NativeMentionField, popover, trigger, closing, terminators, options.items);
}

/** The native route: the field's own text control carries the caret and the edit. */
function attachNativeTrigger(
  field: NativeMentionField,
  popover: LyraMentionPopover,
  trigger: string,
  closing: string,
  terminators: readonly string[],
  items: readonly LyraMentionItem[] | undefined,
): () => void {
  const Controller = field.ownerDocument.defaultView?.AbortController ?? AbortController;
  const controller = new Controller();
  const listeners = { signal: controller.signal };
  let composing = false;
  let inserting = false;
  let session: { control: NativeField; value: string; from: number; to: number } | undefined;
  const native = () => 'input' in field ? field.input : field;
  const ownsFocus = () => {
    const active = activeFocusFromHost(field);
    return active === native() || composedContains(popover, active);
  };
  const editable = (control: NativeField) => !control.readOnly && !control.matches(':disabled') && !field.matches(':disabled, [readonly]');
  const close = () => {
    if (session && popover.anchor === session.control) popover.open = false;
    session = undefined;
  };
  const sync = () => {
    const control = native();
    if (inserting) return;
    if (composing || !control || !field.isConnected || !popover.isConnected || !editable(control) ||
        activeFocusFromHost(field) !== control || control.selectionStart === null ||
        control.selectionStart !== control.selectionEnd) { close(); return; }
    const to = control.selectionStart;
    const prefix = control.value.slice(0, to);
    const start = prefix.lastIndexOf(trigger);
    const from = start + trigger.length;
    const query = prefix.slice(from);
    if (start < 0 || terminators.some(token => query.includes(token))) { close(); return; }
    session = { control, value: control.value, from, to };
    popover.anchor = control;
    popover.query = query;
    popover.open = true;
  };
  const sessionValid = () => {
    const control = native();
    return Boolean(
      session && control === session.control && field.isConnected && popover.isConnected &&
      popover.open && popover.anchor === control && editable(control) && !composing &&
      field.value === session.value && control.value === session.value && ownsFocus(),
    );
  };
  const current = () =>
    Boolean(
      session && sessionValid() &&
      session.control.selectionStart === session.to && session.control.selectionEnd === session.to,
    );
  const complete = (label: string) => {
    if (!session || !current()) return;
    const expected = session;
    const { control, from, to } = expected;
    const text = label + closing;
    if (control.maxLength >= 0 && control.value.length - (to - from) + text.length > control.maxLength) return;
    inserting = true;
    try {
      control.focus({ preventScroll: true });
      // Refocusing a single-line input can select all or move the caret in some engines; re-verify
      // session identity, connection, editability, value and focus before restoring the range.
      if (session !== expected || !sessionValid() || activeFocusFromHost(field) !== control) return;
      control.setSelectionRange(from, to);
      if (!control.ownerDocument.execCommand?.('insertText', false, text)) {
        control.setRangeText(text, from, to, 'end');
        dispatchNativeInputEvent(control, { data: text, inputType: 'insertReplacementText' });
      }
    } finally {
      inserting = false;
      session = undefined;
    }
  };
  const dispose = () => {
    if (controller.signal.aborted) return;
    controller.abort();
    close();
    mentionBindings.delete(popover);
  };
  mentionBindings.set(popover, {
    prepare() {
      if (!current()) return undefined;
      const expected = session;
      return label => { if (expected === session) complete(label); };
    },
    dispose,
  });
  if (items) popover.items = items;
  field.addEventListener('input', event => { if (!(event as InputEvent).isComposing) sync(); }, listeners);
  field.addEventListener('compositionstart', () => { composing = true; close(); }, listeners);
  field.addEventListener('compositionend', () => { composing = false; sync(); }, listeners);
  field.addEventListener('keydown', event => {
    const key = event as KeyboardEvent;
    if (!session || !popover.open || inserting || composing) return;
    if (!current()) { close(); return; }
    if (popover.handleKeyDown(key) && popover.open && (key.key === 'ArrowDown' || key.key === 'ArrowUp') &&
        (session.control.localName === 'textarea' || !popover.syncActiveDescendant(session.control))) {
      const expected = session;
      void popover.focusActiveOption({ ownsFocus: () => session === expected && ownsFocus() });
    }
  }, { ...listeners, capture: true });
  const leave = () => queueMicrotask(() => { if (!controller.signal.aborted && !ownsFocus()) close(); });
  field.addEventListener('focusout', leave, listeners);
  popover.addEventListener('focusout', leave, listeners);
  field.addEventListener('click', sync, listeners);
  field.addEventListener('keyup', event => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes((event as KeyboardEvent).key)) sync();
  }, listeners);
  sync();
  return dispose;
}

/** The text-surface route: the caret and the edit go through the surface's own methods. */
function attachSurfaceTrigger(
  field: SurfaceField,
  popover: LyraMentionPopover,
  trigger: string,
  closing: string,
  terminators: readonly string[],
  items: readonly LyraMentionItem[] | undefined,
): () => void {
  const Controller = field.ownerDocument.defaultView?.AbortController ?? AbortController;
  const controller = new Controller();
  const listeners = { signal: controller.signal };
  let composing = false;
  let inserting = false;
  let session: { prefix: string; query: string; value: string } | undefined;
  const focused = () => composedContains(field, activeFocusFromHost(field));
  const ownsFocus = () => {
    const active = activeFocusFromHost(field);
    return composedContains(field, active) || composedContains(popover, active);
  };
  const editable = () => !field.matches(':disabled, [readonly]');
  const close = () => {
    if (session && popover.anchor === field) popover.open = false;
    session = undefined;
  };
  const sync = () => {
    if (inserting) return;
    if (composing || !field.isConnected || !popover.isConnected || !editable() || !focused()) { close(); return; }
    const prefix = field.textBeforeCaret(SURFACE_LOOKBEHIND);
    const start = prefix.lastIndexOf(trigger);
    const query = prefix.slice(start + trigger.length);
    if (start < 0 || terminators.some(token => query.includes(token))) { close(); return; }
    session = { prefix, query, value: field.value };
    popover.anchor = field;
    popover.query = query;
    popover.open = true;
  };
  const current = () =>
    Boolean(
      session && field.isConnected && popover.isConnected && popover.open && popover.anchor === field &&
      editable() && !composing && field.value === session.value && ownsFocus() &&
      field.textBeforeCaret(SURFACE_LOOKBEHIND) === session.prefix,
    );
  const complete = (label: string) => {
    if (!session || !current()) return;
    const { query } = session;
    inserting = true;
    let replaced = false;
    try {
      replaced = field.replaceBeforeCaret(query.length, label + closing);
    } finally {
      inserting = false;
      session = undefined;
    }
    if (replaced) field.focus({ preventScroll: true });
  };
  const dispose = () => {
    if (controller.signal.aborted) return;
    controller.abort();
    close();
    mentionBindings.delete(popover);
  };
  mentionBindings.set(popover, {
    prepare() {
      if (!current()) return undefined;
      const expected = session;
      return label => { if (expected === session) complete(label); };
    },
    dispose,
  });
  if (items) popover.items = items;
  field.addEventListener('input', event => { if (!(event as InputEvent).isComposing) sync(); }, listeners);
  // The surface reports caret moves (arrow keys, pointer) as selection changes.
  field.addEventListener('lr-selection-change', sync, listeners);
  field.addEventListener('compositionstart', () => { composing = true; close(); }, listeners);
  field.addEventListener('compositionend', () => { composing = false; sync(); }, listeners);
  field.addEventListener('keydown', event => {
    const key = event as KeyboardEvent;
    if (!session || !popover.open || inserting || composing) return;
    if (!current()) { close(); return; }
    // Captured on the host, so a consumed key is default-prevented before the surface's own editing
    // handlers see it. Navigation moves real focus to the option, as for a textarea.
    if (popover.handleKeyDown(key) && popover.open && (key.key === 'ArrowDown' || key.key === 'ArrowUp')) {
      const expected = session;
      void popover.focusActiveOption({ ownsFocus: () => session === expected && ownsFocus() });
    }
  }, { ...listeners, capture: true });
  const leave = () => queueMicrotask(() => { if (!controller.signal.aborted && !ownsFocus()) close(); });
  field.addEventListener('focusout', leave, listeners);
  popover.addEventListener('focusout', leave, listeners);
  sync();
  return dispose;
}
