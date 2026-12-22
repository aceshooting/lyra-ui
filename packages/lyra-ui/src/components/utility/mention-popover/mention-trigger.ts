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
  /**
   * Opens only where the trigger starts a word: at the start of the text, or after a space, an
   * opening bracket or quote, or text in a script written without spaces. `/` and `@` then stay
   * plain text inside links, paths and addresses.
   */
  wordStart?: boolean | undefined;
  /**
   * Optional candidates, or a function asked for them each time this trigger opens the list. The
   * popover's items and filter can also be updated directly, for example once a request ends.
   */
  items?: readonly LyraMentionItem[] | (() => readonly LyraMentionItem[]) | undefined;
}

/** One trigger with its defaults resolved. */
interface TriggerRule {
  readonly trigger: string;
  readonly closing: string;
  readonly terminators: readonly string[];
  readonly wordStart: boolean;
  readonly items: LyraMentionTriggerOptions['items'];
}

interface TriggerMatch {
  readonly rule: TriggerRule;
  /** Where the query starts, right after the trigger. */
  readonly from: number;
  readonly query: string;
}

const isList = (
  options: LyraMentionTriggerOptions | readonly LyraMentionTriggerOptions[],
): options is readonly LyraMentionTriggerOptions[] => Array.isArray(options);

function triggerRules(options: LyraMentionTriggerOptions | readonly LyraMentionTriggerOptions[]): readonly TriggerRule[] {
  return (isList(options) ? options : [options]).map((entry) => {
    const { trigger, closing, terminators, wordStart, items } = entry ?? ({} as LyraMentionTriggerOptions);
    if (typeof trigger !== 'string' || trigger.length === 0) throw new TypeError('A mention trigger must contain text.');
    const safeClosing = typeof closing === 'string' ? closing : '';
    const rawTerminators = terminators === undefined
      ? ['\n', safeClosing]
      : Array.isArray(terminators)
        ? terminators
        : [];
    const safeTerminators = rawTerminators.filter(
      (token): token is string => typeof token === 'string' && token.length > 0,
    );
    return {
      trigger,
      closing: safeClosing,
      terminators: safeTerminators,
      wordStart: Boolean(wordStart),
      items,
    };
  });
}

/** What can stand right before a word: a space, an opening bracket or quote, or text and
 *  punctuation of a script written without spaces (Chinese, Japanese, Thai, Lao, Khmer, Burmese). */
const BEFORE_WORD = /[\s\p{Ps}\p{Pi}"'\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\u3001-\u303f\u30fc\uff01\uff0c\uff1a\uff1b\uff1f]$/u;

/** The trigger that owns the text before the caret: the nearest one, or the longer of two ending together. */
function matchTrigger(prefix: string, rules: readonly TriggerRule[], minStart = 0): TriggerMatch | undefined {
  let best: TriggerMatch | undefined;
  for (const rule of rules) {
    const start = prefix.lastIndexOf(rule.trigger);
    if (start < minStart) continue;
    const from = start + rule.trigger.length;
    if (best && (from < best.from || (from === best.from && rule.trigger.length <= best.rule.trigger.length))) continue;
    // Two code units cover any character, so a long text is never scanned for its last one.
    if (rule.wordStart && start > 0 && !BEFORE_WORD.test(prefix.slice(Math.max(0, start - 2), start))) continue;
    const query = prefix.slice(from);
    if (!rule.terminators.some(token => query.includes(token))) best = { rule, from, query };
  }
  return best;
}

/** Gives the popover the candidates of the trigger that opened it. A list is assigned when its
 *  trigger takes over, so later direct updates stay; a function is asked at every opening. */
function candidateSource(popover: LyraMentionPopover): (rule: TriggerRule, opening: boolean) => void {
  let current: TriggerRule | undefined;
  return (rule, opening) => {
    const { items } = rule;
    if (typeof items === 'function') {
      if (opening) popover.items = items();
    } else if (items && rule !== current) popover.items = items;
    current = rule;
  };
}

/**
 * Connect a native or Lyra text field, or a {@link LyraMentionTextSurface} such as
 * `<lr-rich-text-editor>`, to a mention popover. Returns an idempotent disposer.
 * Pass a list of options to share one popover between several triggers, each with its own
 * candidates and closing text; the trigger nearest before the caret opens the list.
 * Completion edits the field at the caret, preserving the trigger and the text after the caret; a
 * text surface receives it as plain text through `replaceBeforeCaret()`.
 * Call preventDefault() on lr-mention-select to provide your own insertion.
 */
export function attachMentionTrigger(
  field: LyraMentionField,
  popover: LyraMentionPopover,
  options: LyraMentionTriggerOptions | readonly LyraMentionTriggerOptions[],
): () => void {
  const rules = triggerRules(options);
  mentionBindings.get(popover)?.dispose();
  return isTextSurface(field)
    ? attachSurfaceTrigger(field, popover, rules)
    : attachNativeTrigger(field as NativeMentionField, popover, rules);
}

/** The native route: the field's own text control carries the caret and the edit. */
function attachNativeTrigger(
  field: NativeMentionField,
  popover: LyraMentionPopover,
  rules: readonly TriggerRule[],
): () => void {
  const Controller = field.ownerDocument.defaultView?.AbortController ?? AbortController;
  const controller = new Controller();
  const listeners = { signal: controller.signal };
  let composing = false;
  let inserting = false;
  let session: { control: NativeField; value: string; from: number; to: number; rule: TriggerRule } | undefined;
  const offer = candidateSource(popover);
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
    const match = matchTrigger(control.value.slice(0, to), rules);
    if (!match) { close(); return; }
    const { rule, from, query } = match;
    const opening = !popover.open || session?.rule !== rule;
    popover.anchor = control;
    popover.query = query;
    try {
      offer(rule, opening);
    } catch {
      close();
      return;
    }
    session = { control, value: control.value, from, to, rule };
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
    const { control, from, to, rule } = expected;
    const text = label + rule.closing;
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
  if (rules.length === 1) offer(rules[0]!, false);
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
    // policy-allow(rtl-arrow-keys): symmetric keyup resync after the native text control moves the caret in its own bidi direction.
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes((event as KeyboardEvent).key)) sync();
  }, listeners);
  sync();
  return dispose;
}

/** The text-surface route: the caret and the edit go through the surface's own methods. */
function attachSurfaceTrigger(
  field: SurfaceField,
  popover: LyraMentionPopover,
  rules: readonly TriggerRule[],
): () => void {
  const Controller = field.ownerDocument.defaultView?.AbortController ?? AbortController;
  const controller = new Controller();
  const listeners = { signal: controller.signal };
  let composing = false;
  let inserting = false;
  let session: { prefix: string; query: string; value: string; rule: TriggerRule } | undefined;
  const offer = candidateSource(popover);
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
    // Read two extra leading code units so wordStart checks at the lookbehind boundary see the real preceding character.
    const prefix = field.textBeforeCaret(SURFACE_LOOKBEHIND + 2);
    const minStart = Math.max(0, prefix.length - SURFACE_LOOKBEHIND);
    const match = matchTrigger(prefix, rules, minStart);
    if (!match) { close(); return; }
    const { rule, query } = match;
    const opening = !popover.open || session?.rule !== rule;
    popover.anchor = field;
    popover.query = query;
    try {
      offer(rule, opening);
    } catch {
      close();
      return;
    }
    session = { prefix, query, value: field.value, rule };
    popover.open = true;
  };
  const current = () =>
    Boolean(
      session && field.isConnected && popover.isConnected && popover.open && popover.anchor === field &&
      editable() && !composing && field.value === session.value && ownsFocus() &&
      field.textBeforeCaret(SURFACE_LOOKBEHIND + 2) === session.prefix,
    );
  const complete = (label: string) => {
    if (!session || !current()) return;
    const { query, rule } = session;
    inserting = true;
    let replaced = false;
    try {
      replaced = field.replaceBeforeCaret(query.length, label + rule.closing);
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
  if (rules.length === 1) offer(rules[0]!, false);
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
