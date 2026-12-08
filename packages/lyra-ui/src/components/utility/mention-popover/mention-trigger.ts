import { mentionBindings } from './mention-binding.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { dispatchNativeInputEvent } from '../../../internal/native-event-relay.js';
import type { LyraMentionItem, LyraMentionPopover } from './mention-popover.class.js';

type NativeField = HTMLInputElement | HTMLTextAreaElement;
export type LyraMentionField = NativeField | (HTMLElement & { readonly input: NativeField | null; value: string });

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
 * Connect a native or Lyra text field to a mention popover. Returns an idempotent disposer.
 * Completion edits the native selection, preserving the trigger and the text after the caret.
 * Call preventDefault() on lr-mention-select to provide your own insertion.
 */
export function attachMentionTrigger(field: LyraMentionField, popover: LyraMentionPopover, options: LyraMentionTriggerOptions): () => void {
  const { trigger, closing = '' } = options;
  if (!trigger) throw new TypeError('A mention trigger must contain text.');
  const terminators = (options.terminators ?? ['\n', closing]).filter(Boolean);
  mentionBindings.get(popover)?.dispose();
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
  if (options.items) popover.items = options.items;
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
