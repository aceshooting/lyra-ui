import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { SET_ANCHORED_VALIDITY, VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import {
  autocorrectConverter,
  blankNumberConverter,
  literalSetConverter,
  spellcheckConverter,
  trueDefaultBooleanConverter,
} from '../../../internal/converters.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { loadDompurify } from '../../../internal/dompurify-loader.js';
import { isActionableElement } from '../../../internal/focus-navigation.js';
import { FormAssociated, isBarredFromValidation, isLiveDisabled } from '../../../internal/form-associated.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { isFormatAction, parseFormatActions } from '../../../internal/format-actions.js';
import type { FormatShortcutWords } from '../../../internal/format-toolbar.js';
import { installInteractionOnInvalid } from '../../../internal/invalid-event-alias.js';
import { lengthLimitConverter, lengthValidityFlags, lengthValidityMessage } from '../../../internal/length-constraints.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { isHandledOrComposingKey, resolveListMove } from '../../../internal/list-navigation.js';
import { AutocorrectState } from '../../../internal/native-text-control.js';
import { dispatchNativeEvent, dispatchNativeInputEvent, relayNativeEvent } from '../../../internal/native-event-relay.js';
import { activateOverlay, type OverlayHandle } from '../../../internal/overlay-manager.js';
import { detectPlatform } from '../../../internal/platform.js';
import { loadProseMirror } from '../../../internal/prosemirror-loader.js';
import { richTextLinkSchemes, safeRichTextImageSrc } from '../../../internal/rich-text-sanitize.js';
import { safeLinkHrefWithin } from '../../../internal/safe-url.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { styleMap } from '../../../internal/style-map.js';
import { leaseTabIndex, observeStopChanges, type TabIndexLease } from '../../../internal/roving-toolbar.js';
import type { LyraToolbarAction } from '../../../internal/toolbar-actions.js';
import { labelDisplayConverter, type LyraLabelDisplay } from '../../../internal/variants.js';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';
import type { RichTextEngine } from './rich-text-engine.js';
import {
  collectSlottedToolbarStops,
  CONDITIONAL_ACTIONS,
  focusToolbarStop,
  INPUT_TYPES,
  isToolbarStopAvailable,
  RICH_TEXT_ACTIONS,
  richTextShortcutAction,
  richTextToolbarButtonMeta,
  slottedToolbarRoots,
  TOGGLE_ACTIONS,
  toolbarStopMatchesPath,
  type LyraRichTextTableOperation,
  type RichTextFormatOptions,
  type RichTextToolbarStop,
} from './rich-text-toolbar.js';
import { styles } from './rich-text-editor.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_markdownEditorBold, LYRA_DEFAULT_markdownEditorBulletedList, LYRA_DEFAULT_markdownEditorCode, LYRA_DEFAULT_markdownEditorFormatting, LYRA_DEFAULT_markdownEditorHeading, LYRA_DEFAULT_markdownEditorItalic, LYRA_DEFAULT_markdownEditorLink, LYRA_DEFAULT_markdownEditorNumberedList, LYRA_DEFAULT_markdownEditorQuote, LYRA_DEFAULT_richTextEditorClearFormatting, LYRA_DEFAULT_richTextEditorCodeBlock, LYRA_DEFAULT_richTextEditorContentFiltered, LYRA_DEFAULT_richTextEditorFormatOff, LYRA_DEFAULT_richTextEditorFormatOn, LYRA_DEFAULT_richTextEditorHorizontalRule, LYRA_DEFAULT_richTextEditorLabel, LYRA_DEFAULT_richTextEditorLinkApply, LYRA_DEFAULT_richTextEditorLinkInvalid, LYRA_DEFAULT_richTextEditorLinkRemove, LYRA_DEFAULT_richTextEditorLinkUrl, LYRA_DEFAULT_richTextEditorRedo, LYRA_DEFAULT_richTextEditorStrikethrough, LYRA_DEFAULT_richTextEditorToolbar, LYRA_DEFAULT_richTextEditorUnavailable, LYRA_DEFAULT_richTextEditorUnderline, LYRA_DEFAULT_richTextEditorUndo } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_inputTooLong, LYRA_DEFAULT_inputTooShort, LYRA_DEFAULT_kbdAltWord, LYRA_DEFAULT_kbdControlVisual, LYRA_DEFAULT_kbdShiftWord, LYRA_DEFAULT_markdownTableRegion, LYRA_DEFAULT_taskListLabel, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { LyraRichTextTableOperation };
export type LyraRichTextFormatOptions = RichTextFormatOptions;

/** A formatting action `<lr-rich-text-editor>` can apply: the Markdown editor's set plus its own. */
export type LyraRichTextAction =
  | 'heading'
  | 'bold'
  | 'italic'
  | 'code'
  | 'link'
  | 'quote'
  | 'bulleted-list'
  | 'numbered-list'
  | 'task-list'
  | 'table'
  | 'underline'
  | 'strikethrough'
  | 'code-block'
  | 'horizontal-rule'
  | 'clear-formatting'
  | 'undo'
  | 'redo';

/** How the editor grows: a fixed frame, a vertical resize handle, or growth with the content. */
export type LyraRichTextResize = 'none' | 'vertical' | 'auto';

/** Whether `<img>` content is kept: never, or with an absolute `https:` source. */
export type LyraRichTextImages = 'none' | 'remote';

/** Selection snapshot carried by `lr-selection-change`. */
export interface LyraRichTextSelectionDetail {
  text: string;
  empty: boolean;
  active: LyraRichTextAction[];
}

/** Where filtered content came from. */
export type LyraRichTextContentSource = 'paste' | 'drop' | 'value' | 'insert';

export interface LyraRichTextEditorEventMap {
  input: InputEvent;
  change: Event;
  blur: FocusEvent;
  focus: FocusEvent;
  'lr-input': CustomEvent<{ value: string }>;
  'lr-change': CustomEvent<{ value: string }>;
  'lr-invalid': CustomEvent<null>;
  'lr-selection-change': CustomEvent<LyraRichTextSelectionDetail>;
  'lr-paste': CustomEvent<{ text: string; html: string | null; files: number }>;
  'lr-content-filtered': CustomEvent<{ source: LyraRichTextContentSource; removed: number }>;
  'lr-editor-error': CustomEvent<{ error: unknown }>;
}
class LyraRichTextEditorBase extends LyraElement<LyraRichTextEditorEventMap> {}

const DEFAULT_ACTIONS = 'heading bold italic underline link quote bulleted-list numbered-list code clear-formatting undo redo';

const ACTION_LABELS = {
  heading: 'markdownEditorHeading',
  bold: 'markdownEditorBold',
  italic: 'markdownEditorItalic',
  code: 'markdownEditorCode',
  link: 'markdownEditorLink',
  quote: 'markdownEditorQuote',
  'bulleted-list': 'markdownEditorBulletedList',
  'numbered-list': 'markdownEditorNumberedList',
  'task-list': 'taskListLabel',
  table: 'markdownTableRegion',
  underline: 'richTextEditorUnderline',
  strikethrough: 'richTextEditorStrikethrough',
  'code-block': 'richTextEditorCodeBlock',
  'horizontal-rule': 'richTextEditorHorizontalRule',
  'clear-formatting': 'richTextEditorClearFormatting',
  undo: 'richTextEditorUndo',
  redo: 'richTextEditorRedo',
} as const satisfies Record<LyraRichTextAction, string>;

const RICH_TEXT_RESIZE = literalSetConverter<LyraRichTextResize>(['none', 'vertical', 'auto'], 'auto');
const RICH_TEXT_IMAGES = literalSetConverter<LyraRichTextImages>(['none', 'remote'], 'none');

/** Reactive keys whose changes only affect shadow UI/layout and never the ProseMirror view or its attributes. */
const ENGINE_SILENT_PROPS: ReadonlySet<PropertyKey> = new Set<PropertyKey>([
  'selectionVersion',
  'activeTool',
  'linkEditorOpen',
  'linkDraft',
  'linkInvalid',
  'rows',
  'resize',
  'actions',
  'shortcutIsMac',
  'labelDisplay',
  'withLabel',
]);

function isRichTextAction(value: unknown): value is LyraRichTextAction {
  return isFormatAction(value, RICH_TEXT_ACTIONS);
}

type EngineState = 'idle' | 'loading' | 'ready' | 'unavailable';

let engineModulePromise: Promise<typeof import('./rich-text-engine.js') | null> | undefined;
function loadRichTextEngineModule(): Promise<typeof import('./rich-text-engine.js') | null> {
  if (!engineModulePromise) {
    engineModulePromise = import('./rich-text-engine.js').catch(() => {
      engineModulePromise = undefined;
      return null;
    });
  }
  return engineModulePromise;
}

/**
 * `<lr-rich-text-editor>` — a form-associated WYSIWYG field whose value is a sanitized, semantic HTML
 * fragment: the rich counterpart of `<lr-textarea>` and `<lr-markdown-editor>` for comments,
 * descriptions and short documents. It is not a document editor: pages, colours, fonts, alignment,
 * tables and embeds are out of scope, and nothing it produces can carry a `style` attribute.
 *
 * Editing runs on ProseMirror, loaded on first connection from eight optional peers
 * (`prosemirror-model`, `-state`, `-view`, `-commands`, `-history`, `-keymap`, `-inputrules`,
 * `-schema-list`) together with the optional `dompurify` peer. Pages that never render the editor load
 * none of them. While they load the field shows its frame with `:state(loading)`; if any is missing it
 * fails closed: the value stays intact and still submits, the field shows it as plain text with a
 * localized notice, matches `:state(unavailable)`, fires `lr-editor-error` and announces once. There is
 * no unsanitized editing mode.
 *
 * Value: the canonical HTML the editor serializes, using only `p h1–h6 blockquote ul ol li pre code hr
 * br img strong em u s code a` and the attributes `href target rel start src alt`. An empty document
 * is `''`. Every write of `value` (and every paste, drop and `insertContent(..., { as: 'html' })`) is
 * sanitized with DOMPurify, parsed into the content model and serialized again, so
 * `editor.value = x; editor.value === x` does not always hold. A write that changes the content clears
 * undo history; writing the current value back keeps the caret, selection and history. Neither fires
 * `input`/`change`. The view gives every block `dir="auto"`; the value does not, so a
 * renderer should apply `dir="auto"` or `unicode-bidi: plaintext` per block. Links take `target` from
 * `link-target` and a `rel` merged from `link-rel` that always carries `noopener noreferrer` when a
 * target is set. Images are dropped unless `images="remote"`, which keeps absolute `https:` sources
 * only (never `data:` or `blob:`); file drops and pasted files are never inserted (handle `lr-paste`
 * and call `insertContent()`).
 *
 * Form participation (`name`, `value`, `required`, `disabled`, `minlength`/`maxlength`, reset,
 * `setCustomValidity()`) comes from the `FormAssociated` mixin. Length limits and `required` count the
 * plain text from `getText()`; an image alone satisfies `required`. `readonly` keeps the content
 * focusable, selectable and submitted, hides the toolbar and bars validation. `appearance`, `size`,
 * `pill`, `label-placement`, a character count and `debounce` are not offered, as for
 * `<lr-markdown-editor>`.
 *
 * Toolbar actions (`actions`) and shortcuts, where `Mod` is Ctrl, or Command on Apple platforms: heading
 * (cycles paragraph and each of `heading-levels`), bold `Mod+B`, italic `Mod+I`, underline `Mod+U`,
 * strikethrough `Mod+Shift+X`, code `Mod+E`, link `Mod+K`, quote `Mod+Shift+.`, bulleted list
 * `Mod+Shift+8`, numbered list `Mod+Shift+7`, code block `Mod+Alt+C`, horizontal rule, clear
 * formatting `Mod+\`, undo `Mod+Z` and redo `Mod+Shift+Z` (also `Ctrl+Y` outside Apple platforms).
 * Undo and redo always work from the keyboard; other chords act only for offered actions. `Enter`
 * splits, `Shift+Enter` inserts a line break, `Tab`/`Shift+Tab` indent and outdent inside a list item
 * and otherwise move focus as usual, and `Alt+F10` moves focus to the toolbar. With `input-rules`
 * (default on), typing `# `–`###### `, `> `, `- `, `1. ` or three backticks at the start of a
 * paragraph converts it. The toolbar is one tab stop; arrow keys (mirrored right-to-left), Home and End
 * move between its buttons and any buttons slotted into `toolbar-start`/`toolbar-end`. Disabling,
 * hiding or enabling a slotted item moves the tab stop with it. Pressing a
 * button with a pointer keeps focus in the content; activating one from the keyboard returns focus to
 * the content. The link button (and `Mod+K`) opens an inline link editor; Escape closes it and returns
 * focus to the content. Links in the content never navigate on click; `Mod+click` opens one in a new
 * tab without an opener.
 *
 * Composition: listen to `lr-selection-change`, position `<lr-selection-toolbar>` with
 * `selectionRect()`, and call `applyFormat()`. For mentions, pass the editor itself to
 * `attachMentionTrigger(editor, popover, { trigger: '@' })`: it implements the
 * `LyraMentionTextSurface` protocol (`textBeforeCaret()`, `textAfterCaret()`, `caretRect()`,
 * `replaceBeforeCaret()`), so the popover opens at the caret, ArrowUp/ArrowDown move into its list,
 * Enter or Tab inserts the chosen label as plain text after the trigger, and Escape closes it, all
 * without the editor's own keys acting on the consumed keystroke.
 *
 * Server rendering emits the label, hint, error and frame at `rows` with a busy, non-editable content
 * region; the value is rendered once the editor mounts on the client, because sanitizing needs a DOM.
 *
 * @customElement lr-rich-text-editor
 * @event input - Native-style composed `InputEvent` fired after every edit, including toolbar actions.
 * @event change - Native-style composed event fired when the content loses focus with a changed value.
 * @event lr-input - Compatibility alias for `input`; `detail: { value }`.
 * @event lr-change - Compatibility alias for `change`; `detail: { value }`.
 * @event lr-invalid - The editor failed a validity check. Cancelable: `preventDefault()` forwards to
 *   the native `invalid` event.
 * @event lr-selection-change - The selection changed after a user or editing interaction.
 *   `detail: { text, empty, active }`, where `active` lists the actions on at the selection; repeated
 *   identical selections fire once.
 * @event lr-paste - Clipboard content is about to be inserted. `detail: { text, html, files }` carries
 *   the raw clipboard text, HTML (or `null`) and file count. Cancelable: `preventDefault()` hands the
 *   insertion to the application (call `insertContent()`).
 * @event lr-content-filtered - Content was dropped on its way in. `detail: { source, removed }`, where
 *   `source` is `'paste'`, `'drop'`, `'value'` or `'insert'` and `removed` counts dropped elements and
 *   unsafe attributes or URLs (presentational attributes and layout wrappers are not counted). For
 *   a paste, drop or insertion it fires before that edit's `input`.
 * @event lr-editor-error - The editing engine or sanitizer could not load; the field now shows its
 *   plain-text fallback. `detail: { error }`.
 * @event blur - Re-dispatched from the content's own `blur`, bubbling and composed.
 * @event focus - Re-dispatched from the content's own `focus`, bubbling and composed.
 * @slot label - Custom label content.
 * @slot hint - Custom hint content.
 * @slot error - Custom error content.
 * @slot toolbar-start - Application buttons before the formatting buttons; they join the toolbar's
 *   arrow-key navigation.
 * @slot toolbar-end - Application buttons after the formatting buttons; they join the toolbar's
 *   arrow-key navigation.
 * @csspart form-control - The outer wrapper around label, editor, error and hint.
 * @csspart form-control-label - The label element.
 * @csspart label - Wrapper around the visible label content.
 * @csspart base - The bordered editor frame around the header and body.
 * @csspart header - The row holding the toolbar and the link editor.
 * @csspart toolbar - The `role="toolbar"` element.
 * @csspart formatting - The group of formatting buttons.
 * @csspart toolbar-button - Every formatting button; each also carries `toolbar-button-<action>`,
 *   and a pressed toggle also carries `toolbar-button-pressed`.
 * @csspart toolbar-icon - The glyph wrapper inside each formatting button; it mirrors under RTL for
 *   undo, redo, quote and bulleted list.
 * @csspart body - The container of the content.
 * @csspart content - The editable content element.
 * @csspart link-editor - The inline link editor.
 * @csspart link-input - The link address field.
 * @csspart link-apply - The button applying the link.
 * @csspart link-remove - The button removing the link.
 * @csspart fallback - The plain-text view of the value shown while the editor is unavailable.
 * @csspart fallback-notice - The localized notice shown while the editor is unavailable.
 * @csspart hint - The hint message.
 * @csspart error - The error message.
 * @cssprop [--lr-rich-text-editor-fill=var(--lr-color-surface)] - Background of the editor frame.
 * @cssprop [--lr-rich-text-editor-border-color=var(--lr-color-border)] - Border colour of the frame.
 * @cssprop [--lr-rich-text-editor-hover-border-color=var(--lr-color-brand)] - Frame border while the
 *   content is hovered and unfocused.
 * @cssprop [--lr-rich-text-editor-focus-border-color=var(--lr-color-brand)] - Frame border while focus
 *   is inside the editor.
 * @cssprop [--lr-rich-text-editor-radius=var(--lr-form-control-radius)] - Corner radius of the frame.
 * @cssprop [--lr-rich-text-editor-padding=var(--lr-form-control-padding-inline)] - Padding of the content.
 * @cssprop [--lr-rich-text-editor-font-family=inherit] - Font family of the content.
 * @cssprop [--lr-rich-text-editor-font-size=var(--lr-form-control-font-size)] - Font size of the content.
 * @cssprop [--lr-rich-text-editor-line-height=var(--lr-line-height-normal)] - Line height of the content.
 * @cssprop [--lr-rich-text-editor-max-block-size=none] - Maximum block size the content grows to before
 *   it scrolls.
 * @cssprop [--lr-rich-text-editor-placeholder-color=var(--lr-color-text-quiet)] - Placeholder colour.
 * @cssprop [--lr-rich-text-editor-toolbar-fill=transparent] - Background of the header row.
 * @cssprop [--lr-rich-text-editor-toolbar-gap=var(--lr-space-2xs)] - Space between toolbar buttons.
 * @cssprop [--lr-rich-text-editor-button-pressed-bg=var(--lr-color-brand-quiet)] - Background of a
 *   pressed formatting button.
 * @cssprop [--lr-rich-text-editor-button-pressed-color=var(--lr-color-brand)] - Foreground of a pressed
 *   formatting button.
 * @cssprop [--lr-rich-text-editor-link-color=var(--lr-color-brand)] - Colour of links
 *   in the content.
 * @cssprop [--lr-rich-text-editor-code-fill=var(--lr-color-surface-raised)] - Background of inline code and
 *   code blocks.
 * @cssprop [--lr-rich-text-editor-quote-border-color=var(--lr-color-border)] - Leading border of quotes.
 * @cssprop [--lr-form-control-label-gap=var(--lr-space-xs)] - Space between the label and the editor.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=inherit] - Text color of the field label.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @cssprop [--lr-form-control-invalid-border-color=var(--lr-color-danger)] - Resting border while the
 *   field matches `:state(user-invalid)`.
 * @cssprop [--lr-form-control-touch-font-size-min=16px] - Font-size floor of the content under a coarse
 *   or hover-less pointer, which stops mobile Safari zooming on focus. `0px` disables it.
 * @cssprop [--lr-icon-button-bg=transparent] - Formatting button background in the resting state.
 * @cssprop [--lr-icon-button-hover-bg=color-mix(in oklab, var(--lr-color-surface), var(--lr-color-mix-partner) var(--lr-color-mix-hover))] - Formatting button background in the hover state.
 * @cssprop [--lr-icon-button-active-bg=color-mix(in oklab, var(--lr-color-surface), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Formatting button background in the pressed state.
 * @cssprop [--lr-icon-button-color=inherit] - Formatting button foreground in the resting state.
 * @cssprop [--lr-icon-button-hover-color=var(--lr-icon-button-color, inherit)] - Formatting button foreground in the hover state.
 * @cssprop [--lr-icon-button-active-color=var(--lr-icon-button-hover-color, var(--lr-icon-button-color, inherit))] - Formatting button foreground in the pressed state.
 * @cssprop [--lr-icon-button-border=0] - Formatting button border in the resting state.
 * @cssprop [--lr-icon-button-hover-border=var(--lr-icon-button-border, 0)] - Formatting button border in the hover state.
 * @cssprop [--lr-icon-button-active-border=var(--lr-icon-button-hover-border, var(--lr-icon-button-border, 0))] - Formatting button border in the pressed state.
 * @cssprop [--lr-icon-button-radius=var(--lr-radius)] - Corner radius of the formatting buttons.
 * @cssprop [--lr-form-control-required-content=' *'] - The required-field marker after the label.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Colour of that marker.
 * @cssprop [--lr-form-control-required-offset=0] - Space between the label and the marker.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate blank - The value is empty.
 * @cssstate required - Matches while `required` is set.
 * @cssstate optional - Matches while `required` is not set.
 * @cssstate valid - The editor satisfies its constraints. Never matches while disabled or readonly.
 * @cssstate invalid - The editor does not satisfy its constraints. Never matches while disabled or readonly.
 * @cssstate user-valid - `valid` after the user has interacted.
 * @cssstate user-invalid - `invalid` after the user has interacted.
 * @cssstate readonly - Matches while `readonly` is set.
 * @cssstate loading - The editing engine is loading.
 * @cssstate unavailable - The editing engine could not load; the plain-text fallback is shown.
 * @status experimental
 * @since 37.0.0
 */
export class LyraRichTextEditor extends FormAssociated(LyraRichTextEditorBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    inputTooLong: LYRA_DEFAULT_inputTooLong,
    inputTooShort: LYRA_DEFAULT_inputTooShort,
    kbdAltWord: LYRA_DEFAULT_kbdAltWord,
    kbdControlVisual: LYRA_DEFAULT_kbdControlVisual,
    kbdShiftWord: LYRA_DEFAULT_kbdShiftWord,
    markdownEditorBold: LYRA_DEFAULT_markdownEditorBold,
    markdownEditorBulletedList: LYRA_DEFAULT_markdownEditorBulletedList,
    markdownEditorCode: LYRA_DEFAULT_markdownEditorCode,
    markdownEditorFormatting: LYRA_DEFAULT_markdownEditorFormatting,
    markdownEditorHeading: LYRA_DEFAULT_markdownEditorHeading,
    markdownEditorItalic: LYRA_DEFAULT_markdownEditorItalic,
    markdownEditorLink: LYRA_DEFAULT_markdownEditorLink,
    markdownEditorNumberedList: LYRA_DEFAULT_markdownEditorNumberedList,
    markdownEditorQuote: LYRA_DEFAULT_markdownEditorQuote,
    markdownTableRegion: LYRA_DEFAULT_markdownTableRegion,
    richTextEditorClearFormatting: LYRA_DEFAULT_richTextEditorClearFormatting,
    richTextEditorCodeBlock: LYRA_DEFAULT_richTextEditorCodeBlock,
    richTextEditorContentFiltered: LYRA_DEFAULT_richTextEditorContentFiltered,
    richTextEditorFormatOff: LYRA_DEFAULT_richTextEditorFormatOff,
    richTextEditorFormatOn: LYRA_DEFAULT_richTextEditorFormatOn,
    richTextEditorHorizontalRule: LYRA_DEFAULT_richTextEditorHorizontalRule,
    richTextEditorLabel: LYRA_DEFAULT_richTextEditorLabel,
    richTextEditorLinkApply: LYRA_DEFAULT_richTextEditorLinkApply,
    richTextEditorLinkInvalid: LYRA_DEFAULT_richTextEditorLinkInvalid,
    richTextEditorLinkRemove: LYRA_DEFAULT_richTextEditorLinkRemove,
    richTextEditorLinkUrl: LYRA_DEFAULT_richTextEditorLinkUrl,
    richTextEditorRedo: LYRA_DEFAULT_richTextEditorRedo,
    richTextEditorStrikethrough: LYRA_DEFAULT_richTextEditorStrikethrough,
    richTextEditorToolbar: LYRA_DEFAULT_richTextEditorToolbar,
    richTextEditorUnavailable: LYRA_DEFAULT_richTextEditorUnavailable,
    richTextEditorUnderline: LYRA_DEFAULT_richTextEditorUnderline,
    richTextEditorUndo: LYRA_DEFAULT_richTextEditorUndo,
    taskListLabel: LYRA_DEFAULT_taskListLabel,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Intrinsic validator catalog, matching `<lr-textarea>`. */
  static get validators(): LyraFormValidator<LyraRichTextEditor>[] {
    return [currentValidityValidator('required', 'disabled', 'readonly', 'value', 'minlength', 'maxlength')];
  }

  static override styles = [LyraElement.styles, styles];
  protected static override collectionSupport = collectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze(['lr-selection-change']);

  /** Minimum block size of the content, in lines. */
  // numeric-guard-exempt: only multiplied inside a CSS calc() through a custom property; an invalid
  // number is dropped by the CSS parser and the frame keeps its default size.
  @property({ converter: blankNumberConverter(6), useDefault: true }) rows = 6;
  private _resize: LyraRichTextResize = 'auto';
  /** `'none'`, `'vertical'` (a resize handle) or `'auto'` (grow with the content up to
   *  `--lr-rich-text-editor-max-block-size`). An invalid value behaves as `'auto'`. */
  @property({ reflect: true, useDefault: true, converter: RICH_TEXT_RESIZE })
  get resize(): LyraRichTextResize {
    return this._resize;
  }
  set resize(next: LyraRichTextResize) {
    const previous = this._resize;
    const normalized = RICH_TEXT_RESIZE.normalizeReflected(this, 'resize', next);
    if (previous === normalized) return;
    this._resize = normalized;
    this.requestUpdate('resize', previous);
  }
  /** Space-separated toolbar actions in display order. Unknown tokens are ignored and duplicates keep
   *  their first position; an empty list hides the toolbar. */
  @property({ useDefault: true }) actions = DEFAULT_ACTIONS;
  /** Space-separated heading levels (`1`–`6`) the heading action cycles through. Parsed headings at
   *  other levels move to the nearest offered level. */
  @property({ attribute: 'heading-levels', useDefault: true }) headingLevels = '2 3';
  /** Shown while the content is empty; also the accessible-name fallback when there is no label. */
  @property() placeholder = '';
  /** Keeps the content focusable, selectable and submitted while barring edits and validation. Hides
   *  the toolbar. */
  @property({ type: Boolean, reflect: true }) readonly = false;
  @property() label = '';
  private _labelDisplay: LyraLabelDisplay = 'visible';
  /** `hidden` keeps the label as the accessible name but removes it visually. */
  @property({ attribute: 'label-display', reflect: true, useDefault: true, converter: labelDisplayConverter })
  get labelDisplay(): LyraLabelDisplay {
    return this._labelDisplay;
  }
  set labelDisplay(next: LyraLabelDisplay) {
    const previous = this._labelDisplay;
    const normalized = labelDisplayConverter.normalizeReflected(this, 'label-display', next);
    if (previous === normalized) return;
    this._labelDisplay = normalized;
    this.requestUpdate('labelDisplay', previous);
  }
  @property() hint = '';
  @property({ attribute: 'error-text' }) errorText = '';
  /** SSR slot-presence hints for declarative shadow DOM and hydration. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;
  /** Accessible name of the content. An empty value is preserved; whitespace alone falls back to the
   *  label, placeholder or localized name. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  /** Forwarded to the content's `spellcheck`. */
  @property({ converter: spellcheckConverter }) override spellcheck = true;
  /** Focuses the content once the editor has mounted. */
  @property({ type: Boolean }) override autofocus = false;
  /** Forwarded to the content's `autocapitalize`; empty omits it. */
  @property() override autocapitalize = '';
  private readonly autocorrectState = new AutocorrectState(this, true);
  /** Native `autocorrect` hint, forwarded to the content as `on`/`off`.
   * @default true */
  @property({ converter: autocorrectConverter })
  override get autocorrect(): boolean {
    return this.autocorrectState.value;
  }
  override set autocorrect(next: boolean | string) {
    this.autocorrectState.set(next);
  }
  /** Minimum length of `getText()`, reported as `tooShort`. An empty value never violates it. */
  // numeric-guard-exempt: only read by lengthValidityFlags(), which normalizes both limits before comparing.
  @property({ converter: lengthLimitConverter }) minlength?: number;
  /** Maximum length of `getText()`, reported as `tooLong`. */
  // numeric-guard-exempt: only read by lengthValidityFlags(), as for minlength above.
  @property({ converter: lengthLimitConverter }) maxlength?: number;
  private _images: LyraRichTextImages = 'none';
  /** `'remote'` keeps images whose source is an absolute `https:` URL; `'none'` drops every image. */
  @property({ reflect: true, useDefault: true, converter: RICH_TEXT_IMAGES })
  get images(): LyraRichTextImages {
    return this._images;
  }
  set images(next: LyraRichTextImages) {
    const previous = this._images;
    const normalized = RICH_TEXT_IMAGES.normalizeReflected(this, 'images', next);
    if (previous === normalized) return;
    this._images = normalized;
    this.requestUpdate('images', previous);
  }
  /** Enables opt-in semantic task lists (`<ul data-type="task-list">` / `<li data-checked>`),
   *  checkbox toggling, `[ ] ` / `[x] ` input rules, and the `task-list` toolbar action. */
  @property({ attribute: 'task-list', type: Boolean, reflect: true }) taskList = false;
  /** Enables opt-in semantic table editing (`<table>`, `<tr>`, `<th>`, `<td>`), cell `Tab`/`Shift+Tab`
   *  navigation, and the `table` action (`insert`, row/column/header/delete operations). */
  @property({ type: Boolean, reflect: true }) table = false;
  /** `'_blank'` gives every link in the value `target="_blank"`; empty keeps links in the same tab. */
  @property({ attribute: 'link-target' }) linkTarget: '' | '_blank' = '';
  /** Author `rel` tokens for links; merged with `noopener noreferrer` whenever a target is set. */
  @property({ attribute: 'link-rel' }) linkRel = '';
  /** Space- or comma-separated link schemes to admit (`https`, `http`, `mailto`, `relative`). Unset
   *  admits all four; tokens outside that set are ignored. */
  @property({ attribute: 'link-schemes' }) linkSchemes: string | null = null;
  /** Typing Markdown-style prefixes converts the paragraph (`## `, `- `, `1. `, `> `, three backticks). */
  @property({ attribute: 'input-rules', converter: trueDefaultBooleanConverter, useDefault: true }) inputRules = true;

  @state() private engineState: EngineState = 'idle';
  @state() private touched = false;
  @state() private activeTool = 0;
  @state() private linkEditorOpen = false;
  @state() private linkDraft = '';
  @state() private linkInvalid = false;

  private readonly slotPresence = new SlotPresenceController(this);
  private readonly announcer = new AnnouncementSinkController(this);
  private readonly hostDescription = new HostDescriptionController(this, () => this.surfaceEl);
  private engine: RichTextEngine | undefined;
  private engineGeneration = 0;
  private engineStarting = false;
  private skipNextEngineRefresh = false;
  private enginePending: Promise<boolean> | undefined;
  private settleEnginePending: ((ready: boolean) => void) | undefined;
  private readyPromise: Promise<boolean>;
  private resolveReady: (ready: boolean) => void = () => {};
  private syncingFromEngine = false;
  private valueAtFocus: string | null = null;
  private valueWriteGeneration = 0;
  private lastSelection = '';
  private lastToolbarStateKey = '';
  private cachedActionsKey = '';
  private cachedActionsList: LyraRichTextAction[] = [];
  private cachedRowsValue = -1;
  private cachedRowsStyle: Readonly<Record<string, string>> = {};
  private unavailableAnnounced = false;
  private autofocusApplied = false;
  private linkOverlay: OverlayHandle | undefined;
  private readonly slottedLeases = new WeakMap<HTMLElement, TabIndexLease>();
  private readonly managedSlottedElements = new Set<HTMLElement>();
  private managedProviderStops: Array<{ readonly owner: Element; readonly action: LyraToolbarAction }> = [];
  private toolbarSyncGeneration = 0;
  /** Follows slotted items that become unavailable or available again, so the tab stop moves with them. */
  private toolbarStopObserver?: MutationObserver;
  /** Whether shortcuts read as macOS ones. Detected on connect, after hydration has adopted the
   *  server's platform-neutral markup. */
  @state() private shortcutIsMac = false;

  @query('[part="content"]') private contentEl?: HTMLElement;
  @query('[part="fallback"]') private fallbackEl?: HTMLElement;
  @query('[part="link-input"]') private linkInputEl?: HTMLInputElement;

  private get surfaceEl(): HTMLElement | null {
    return this.contentEl ?? this.fallbackEl ?? null;
  }

  constructor() {
    super();
    installInteractionOnInvalid(this, () => { this.touched = true; });
    this.readyPromise = this.freshReadyPromise();
  }

  private freshReadyPromise(): Promise<boolean> {
    return new Promise<boolean>((resolve) => { this.resolveReady = resolve; });
  }

  override get value(): string {
    return super.value;
  }

  override set value(next: string | null) {
    const engine = this.engine;
    if (!engine || this.syncingFromEngine) {
      super.value = next;
      if (this.valueAtFocus !== null && !this.syncingFromEngine) this.valueAtFocus = super.value;
      return;
    }
    const write = ++this.valueWriteGeneration;
    // Like a native text control, writing back the content already shown keeps the caret, the
    // selection, undo history and the pending `change`.
    const { html: canonical, removed, changed } = engine.setContent(next ?? '', { onlyIfChanged: true });
    super.value = canonical;
    if (changed) {
      if (this.valueAtFocus !== null) this.valueAtFocus = canonical;
      this.onSelectionChanged();
    }
    if (!this.isConnected || this.engine !== engine || this.valueWriteGeneration !== write) return;
    if (removed > 0) this.emit('lr-content-filtered', { source: 'value', removed });
  }

  /** Resolves `true` once the editor is editable, or `false` when it failed closed or was
   *  disconnected first. Reconnecting starts over with a new promise. */
  get editorReady(): Promise<boolean> {
    return this.readyPromise;
  }

  /**
   * Applies a formatting action to the selection, exactly as its toolbar button does, and returns
   * whether an edit was made. Returns `false` while disabled, read-only or not yet editable, for an
   * unknown or inapplicable action, or when a listener cancels the `beforeinput` dispatched first.
   * `link` needs `options.href` (checked against `link-schemes`); without it the link editor opens.
   * `heading` takes an optional `options.level` from `heading-levels`; without it the level cycles.
   */
  applyFormat(action: LyraRichTextAction, options: { href?: string; level?: number } | LyraRichTextFormatOptions = {}): boolean {
    const engine = this.engine;
    const content = this.contentEl;
    if (!engine || !content || !isRichTextAction(action) || isLiveDisabled(this) || this.readonly) return false;
    if (action === 'task-list' && !this.taskList) return false;
    if (action === 'table' && !this.table) return false;
    const formatInput: LyraRichTextFormatOptions = options;
    let href: string | undefined;
    if (action === 'link') {
      if (formatInput.href === undefined) {
        this.openLinkEditor();
        return false;
      }
      href = safeLinkHrefWithin(formatInput.href, richTextLinkSchemes(this.linkSchemes)) ?? undefined;
      if (href === undefined) return false;
    }
    const formatOptions: RichTextFormatOptions = {
      ...(formatInput.level === undefined ? {} : { level: formatInput.level }),
      ...(href === undefined ? {} : { href }),
      ...(formatInput.rows === undefined ? {} : { rows: formatInput.rows }),
      ...(formatInput.columns === undefined ? {} : { columns: formatInput.columns }),
      ...(formatInput.headerRow === undefined ? {} : { headerRow: formatInput.headerRow }),
      ...(formatInput.operation === undefined ? {} : { operation: formatInput.operation }),
    };
    if (!engine.canApply(action, formatOptions)) return false;
    const intent = dispatchNativeInputEvent(
      content, { inputType: INPUT_TYPES[action] ?? 'insertReplacementText', cancelable: true }, 'beforeinput');
    if (intent.defaultPrevented || !this.isConnected || isLiveDisabled(this) || this.readonly || this.engine !== engine) {
      return false;
    }
    engine.focus();
    return engine.apply(action, formatOptions);
  }

  /** Whether `action` is on at the selection (a mark, block type or wrapper). */
  isFormatActive(action: LyraRichTextAction): boolean {
    return Boolean(this.engine && isRichTextAction(action) && this.engine.isActive(action));
  }

  /** Whether `applyFormat(action)` would make an edit at the selection. */
  canApplyFormat(action: LyraRichTextAction, options?: LyraRichTextFormatOptions): boolean {
    if (!this.engine || !isRichTextAction(action) || isLiveDisabled(this) || this.readonly) return false;
    if (action === 'task-list' && !this.taskList) return false;
    if (action === 'table' && !this.table) return false;
    return this.engine.canApply(action, options);
  }

  /**
   * Replaces the selection with `content`: plain text by default, or HTML through the same sanitizing
   * pipeline as a paste with `{ as: 'html' }`. Fires `input`. Returns `false` when not editable.
   */
  insertContent(content: string, options: { as?: 'text' | 'html' } = {}): boolean {
    const engine = this.engine;
    if (!engine || typeof content !== 'string' || isLiveDisabled(this) || this.readonly) return false;
    return engine.insert(content, options.as === 'html' ? 'html' : 'text');
  }

  /** Block-separated plain text of the content (`\n` between blocks and at line breaks). */
  getText(): string {
    return this.engine ? this.engine.getText() : this.fallbackText().text;
  }

  /** Undoes the last edit. Returns whether there was one. */
  undo(): boolean {
    return this.applyFormat('undo');
  }

  /** Redoes the last undone edit. Returns whether there was one. */
  redo(): boolean {
    return this.applyFormat('redo');
  }

  /** Selects the whole content. */
  select(): void {
    this.engine?.selectAll();
  }

  /** The viewport rectangle around the selection, for positioning a selection toolbar. */
  selectionRect(): DOMRect | null {
    return this.engine?.selectionRect() ?? null;
  }

  /** Up to `max` characters of the current text block before a collapsed caret; `''` while a range
   *  is selected. Part of the `LyraMentionTextSurface` protocol `attachMentionTrigger()` uses. */
  textBeforeCaret(max: number): string {
    return this.engine?.textBeforeCaret(Number.isFinite(max) ? Math.trunc(max) : 0) ?? '';
  }

  /** The viewport rectangle of the caret; `<lr-mention-popover>` anchors to it. */
  caretRect(): DOMRect | null {
    return this.engine?.caretRect() ?? null;
  }

  /** Up to `max` characters of the current text block after a collapsed caret; `''` while a range
   *  is selected. */
  textAfterCaret(max: number): string {
    return this.engine?.textAfterCaret(Number.isFinite(max) ? Math.trunc(max) : 0) ?? '';
  }

  /** Replaces the `length` characters before a collapsed caret, and `lengthAfter` characters after
   *  it, with plain `text`; fires `input`. */
  replaceBeforeCaret(length: number, text: string, lengthAfter: number = 0): boolean {
    if (!this.engine || isLiveDisabled(this) || this.readonly) return false;
    if (!Number.isSafeInteger(length) || !Number.isSafeInteger(lengthAfter)) return false;
    return this.engine.replaceBeforeCaret(length, String(text), lengthAfter);
  }

  override click(): void {
    if (!isLiveDisabled(this)) this.surfaceEl?.click();
  }

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (isLiveDisabled(this)) return;
    // The engine restores its own selection into the content; a bare focus() can leave the DOM
    // selection elsewhere (after focus visited a toolbar or popup), which the engine would adopt.
    if (this.engine && !this.readonly) this.engine.focus();
    else this.surfaceEl?.focus(options);
  }

  override blur(): void {
    (this.shadowRoot?.activeElement as HTMLElement | null | undefined)?.blur?.();
  }

  private detectMac(): boolean {
    return detectPlatform(this.ownerDocument.defaultView?.navigator) === 'mac';
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.updateBrowserDerivedState(() => {
      this.shortcutIsMac = this.detectMac();
    });
    if (this.hasUpdated && !this.engine && !this.engineStarting && this.engineState === 'idle') {
      void this.startEngine();
    }
  }

  override disconnectedCallback(): void {
    this.toolbarSyncGeneration++;
    this.releaseSlottedToolbarStops();
    this.closeLinkEditor(false);
    this.stopEngine();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.toolbarSyncGeneration++;
    this.releaseSlottedToolbarStops();
    this.announcer.adopted();
    this.hostDescription.adopted();
  }

  override formResetCallback(): void {
    super.formResetCallback();
    this.touched = false;
  }

  protected override async getUpdateComplete(): Promise<boolean> {
    let result = await super.getUpdateComplete();
    for (let guard = 0; guard < 3 && (this.enginePending || this.isUpdatePending); guard++) {
      if (this.enginePending) await this.enginePending;
      result = await super.getUpdateComplete();
    }
    return result;
  }

  /** @internal The content anchors validation; the plain-text fallback while unavailable. */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.surfaceEl;
  }

  private fallbackText(): { text: string; image: boolean } {
    if (!this.value || typeof document === 'undefined') return { text: '', image: false };
    // An inert template: the unsanitized value never loads or runs anything here.
    const template = this.ownerDocument.createElement('template');
    template.innerHTML = this.value;
    const image = this.images === 'remote' && [...template.content.querySelectorAll('img')]
      .some((img) => safeRichTextImageSrc(img.getAttribute('src')) !== null);
    return { text: template.content.textContent ?? '', image };
  }

  /** Bridges required and length constraints into `ElementInternals`, like `<lr-textarea>`. */
  protected override updateValidity(): void {
    if (isBarredFromValidation(this, this.internals)) {
      this[SET_ANCHORED_VALIDITY]({});
      return;
    }
    const hasLengthLimits = this.minlength !== undefined || this.maxlength !== undefined;
    if (!this.required && !hasLengthLimits) {
      this[SET_ANCHORED_VALIDITY]({});
      return;
    }
    const engine = this.engine;
    if (this.required && !hasLengthLimits && engine) {
      if (!engine.hasContent()) {
        this[SET_ANCHORED_VALIDITY]({ valueMissing: true }, () => this.localize('fieldRequired'));
      } else {
        this[SET_ANCHORED_VALIDITY]({});
      }
      return;
    }
    const fallback = engine ? undefined : this.fallbackText();
    const text = engine ? engine.getText() : fallback!.text;
    if (this.required && text.trim() === '') {
      const image = engine ? engine.hasImage() : fallback!.image;
      if (!image) {
        this[SET_ANCHORED_VALIDITY]({ valueMissing: true }, () => this.localize('fieldRequired'));
        return;
      }
    }
    const length = lengthValidityFlags(text, this.minlength, this.maxlength);
    this[SET_ANCHORED_VALIDITY](
      length ?? {},
      length
        ? () =>
            lengthValidityMessage(length, this.minlength, this.maxlength, (key, fallback, values) =>
              this.localize(key, fallback, values),
            )
        : '',
    );
  }

  private syncInvalidAttribute(): void {
    if (!this.hasUpdated) return;
    const next = !isBarredFromValidation(this, this.internals) && this.touched && !this.internals.validity.valid;
    if (this.hasAttribute('data-invalid') !== next) this.toggleAttribute('data-invalid', next);
  }

  protected override publishCustomStates(): void {
    super.publishCustomStates();
    this.syncInvalidAttribute();
  }

  protected override firstUpdated(changed: PropertyValues<this>): void {
    super.firstUpdated(changed);
    if (this.isConnected && !this.engineStarting && this.engineState === 'idle') {
      void this.startEngine();
    }
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (this.engine && this.hasUpdated) {
      if (['images', 'linkSchemes', 'headingLevels', 'taskList', 'table'].some((key) => changed.has(key as keyof LyraRichTextEditor))) {
        // The content model's parse rules read these; re-canonicalize the current value under them.
        const checkpoint = this.captureLiveValueCheckpoint();
        const { html: canonical, changed: docChanged } = this.engine.setContent(this.value, { onlyIfChanged: true });
        if (canonical !== this.value) {
          this.restoreLiveValueCheckpoint({ value: canonical, dirty: checkpoint.dirty });
          if (this.valueAtFocus !== null) this.valueAtFocus = canonical;
        }
        if (docChanged) this.onSelectionChanged();
      } else if (changed.has('linkTarget') || changed.has('linkRel')) {
        const next = this.engine.getHtml();
        if (next !== this.value) {
          const checkpoint = this.captureLiveValueCheckpoint();
          this.restoreLiveValueCheckpoint({ value: next, dirty: checkpoint.dirty });
          if (this.valueAtFocus !== null) this.valueAtFocus = next;
        }
      }
    }
    if ((this.readonly || this.effectiveDisabled) && this.linkEditorOpen) this.closeLinkEditor(false);
  }

  private hasSlottedToolbarParticipation(): boolean {
    return (
      this.slotPresence.has('toolbar-start') ||
      this.slotPresence.has('toolbar-end') ||
      this.managedSlottedElements.size > 0 ||
      this.managedProviderStops.length > 0
    );
  }

  private needsEngineRefresh(changed: PropertyValues<this>): boolean {
    if (changed.size === 0) return true;
    for (const key of changed.keys()) {
      if (!ENGINE_SILENT_PROPS.has(key)) return true;
    }
    return false;
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (changed.has('value')) setCustomState(this.internals, 'blank', this.value === '');
    if (changed.has('readonly') || !changed.size) setCustomState(this.internals, 'readonly', this.readonly);
    if (changed.has('engineState' as keyof LyraRichTextEditor) || !this.internals.states.has('loading') === (this.engineState === 'loading' || this.engineState === 'idle')) {
      setCustomState(this.internals, 'loading', this.engineState === 'loading' || this.engineState === 'idle');
    }
    if (changed.has('engineState' as keyof LyraRichTextEditor)) {
      setCustomState(this.internals, 'unavailable', this.engineState === 'unavailable');
    }
    if (
      changed.has('minlength') ||
      changed.has('maxlength') ||
      changed.has('images')
    ) {
      this.updateValidity();
    }
    this.syncInvalidAttribute();
    if (this.engine) {
      const onlyReadyTransition =
        this.skipNextEngineRefresh && changed.size === 1 && changed.has('engineState' as keyof LyraRichTextEditor);
      this.skipNextEngineRefresh = false;
      if (!onlyReadyTransition && this.needsEngineRefresh(changed)) this.engine.refresh();
    }
    if (this.hasSlottedToolbarParticipation()) this.scheduleToolbarStopSync();
  }

  private attachContentListeners(mount: HTMLElement): void {
    mount.addEventListener('input', this.stopNativeInput);
    mount.addEventListener('focus', this.onContentFocus);
    mount.addEventListener('blur', this.onContentBlur);
  }

  private detachContentListeners(mount: HTMLElement): void {
    mount.removeEventListener('input', this.stopNativeInput);
    mount.removeEventListener('focus', this.onContentFocus);
    mount.removeEventListener('blur', this.onContentBlur);
  }

  private async startEngine(): Promise<void> {
    if (typeof window === 'undefined') return;
    this.settleEnginePending?.(false);
    this.settleEnginePending = undefined;

    const generation = ++this.engineGeneration;
    this.engineStarting = true;
    let settled = false;
    let settle: (ready: boolean) => void = () => {};
    const pending = new Promise<boolean>((resolve) => {
      settle = (ready: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ready);
      };
    });
    this.enginePending = pending;
    this.settleEnginePending = settle;

    const finish = (ready: boolean): void => {
      if (generation === this.engineGeneration) this.engineStarting = false;
      if (this.enginePending === pending) this.enginePending = undefined;
      if (this.settleEnginePending === settle) this.settleEnginePending = undefined;
      if (generation === this.engineGeneration) this.resolveReady(ready);
      settle(ready);
    };

    let loaded: [Awaited<ReturnType<typeof loadProseMirror>>, Awaited<ReturnType<typeof loadDompurify>>, typeof import('./rich-text-engine.js') | null];
    try {
      loaded = await Promise.all([
        loadProseMirror(),
        loadDompurify(),
        loadRichTextEngineModule(),
      ]);
    } catch (error) {
      if (generation === this.engineGeneration && this.isConnected) this.failEngine(error);
      finish(false);
      return;
    }
    if (generation !== this.engineGeneration || !this.isConnected) {
      finish(false);
      return;
    }
    const [kit, purify, module] = loaded;
    if (!kit || !purify || !module) {
      this.failEngine(new Error('The rich text editor peers are unavailable.'));
      finish(false);
      return;
    }
    if (this.isUpdatePending) await super.getUpdateComplete();
    if (generation !== this.engineGeneration || !this.isConnected) {
      finish(false);
      return;
    }
    const mount = this.contentEl;
    if (!mount) {
      this.failEngine(new Error('The rich text editor content surface is unavailable.'));
      finish(false);
      return;
    }
    let mountedEngine: RichTextEngine | undefined;
    let listenersAttached = false;
    try {
      const engine = module.createRichTextEngine(kit, purify, mount, this.value, {
        images: () => (this.images === 'remote' ? 'remote' : 'none'),
        headingLevels: () => this.headingLevels,
        linkSchemes: () => this.linkSchemes,
        linkTarget: () => this.linkTarget,
        linkRel: () => this.linkRel,
        inputRules: () => this.inputRules !== false,
        editable: () => !this.readonly && !isLiveDisabled(this),
        disabled: () => isLiveDisabled(this),
        taskList: () => this.taskList,
        table: () => this.table,
        attributes: () => this.contentAttributes(),
      }, {
        documentChanged: (origin) => this.onDocumentChanged(origin),
        selectionChanged: () => this.onSelectionChanged(),
        filtered: (source, removed) => this.onFiltered(source, removed),
        keydown: (event) => this.onContentKeyDown(event),
        paste: (event) => this.onPaste(event),
      }, this.detectMac());
      mountedEngine = engine;
      this.engine = engine;
      this.attachContentListeners(mount);
      listenersAttached = true;
      const { html: canonical, removed } = engine.initial;
      if (canonical !== this.value) {
        const checkpoint = this.captureLiveValueCheckpoint();
        this.restoreLiveValueCheckpoint({ value: canonical, dirty: checkpoint.dirty });
        if (this.valueAtFocus !== null) this.valueAtFocus = canonical;
      }
      this.skipNextEngineRefresh = true;
      this.engineState = 'ready';
      this.updateValidity();
      if (removed > 0) this.emit('lr-content-filtered', { source: 'value', removed });
      if (generation !== this.engineGeneration || !this.isConnected || this.engine !== engine) {
        finish(false);
        return;
      }
      if (this.autofocus && !this.autofocusApplied && !isLiveDisabled(this)) {
        this.autofocusApplied = true;
        const active = deepActiveElementIn(this.ownerDocument);
        if (
          active === null ||
          active === this.ownerDocument.body ||
          active === this.ownerDocument.documentElement ||
          active === this
        ) {
          engine.focus();
        }
      }
      finish(true);
    } catch (error) {
      if (listenersAttached) this.detachContentListeners(mount);
      if (this.engine === mountedEngine) this.engine = undefined;
      mountedEngine?.destroy();
      if (generation === this.engineGeneration && this.isConnected) this.failEngine(error);
      finish(false);
    }
  }

  private stopEngine(): void {
    this.engineGeneration++;
    this.engineStarting = false;
    this.skipNextEngineRefresh = false;
    const engine = this.engine;
    this.engine = undefined;
    const settlePending = this.settleEnginePending;
    this.settleEnginePending = undefined;
    this.enginePending = undefined;
    // Also before the first start: a promise captured by then is replaced below and would never settle.
    this.resolveReady(false);
    settlePending?.(false);
    if (engine) {
      this.detachContentListeners(engine.dom);
      engine.destroy();
    }
    if (this.engineState !== 'unavailable') {
      this.engineState = 'idle';
      this.readyPromise = this.freshReadyPromise();
    }
  }

  private failEngine(error: unknown): void {
    this.engineState = 'unavailable';
    if (!this.unavailableAnnounced) {
      this.unavailableAnnounced = true;
      this.announcer.announceAssertive(this.localize('richTextEditorUnavailable'));
    }
    this.emit('lr-editor-error', { error });
  }

  private contentAttributes(): Record<string, string> {
    const supporting = formControlSupportingState(this.supportingOptions());
    const name = this.accessibleName();
    const disabled = this.effectiveDisabled;
    const invalid = supporting.hasError ||
      (!isBarredFromValidation(this, this.internals) && this.touched && !this.internals.validity.valid);
    const attributes: Record<string, string> = {
      role: 'textbox',
      'aria-multiline': 'true',
      'aria-required': this.required ? 'true' : 'false',
      'aria-invalid': invalid ? 'true' : 'false',
      'aria-readonly': this.readonly ? 'true' : 'false',
      'aria-disabled': disabled ? 'true' : 'false',
      spellcheck: this.spellcheck ? 'true' : 'false',
      autocorrect: this.autocorrect ? 'on' : 'off',
      translate: 'no',
    };
    if (name === null) attributes['aria-labelledby'] = 'label';
    else attributes['aria-label'] = name;
    if (supporting.describedBy) attributes['aria-describedby'] = supporting.describedBy;
    if (this.autocapitalize) attributes['autocapitalize'] = this.autocapitalize;
    // Also while editable: a focused content that turns read-only must not be unfocusable in between.
    if (!disabled) attributes['tabindex'] = '0';
    if (this.engine ? this.engine.isEmpty() : this.value === '') {
      attributes['data-empty'] = '';
      if (this.placeholder) attributes['data-placeholder'] = this.placeholder;
    }
    return attributes;
  }

  /** The explicit accessible name, or `null` when the visible label names the content. */
  private accessibleName(): string | null {
    const explicit = this.accessibleLabel === '' ? '' : normalizeLabel(this.accessibleLabel);
    if (explicit !== undefined && explicit !== null) return explicit;
    if (this.slotPresence.has('label') || normalizeLabel(this.label)) return null;
    return normalizeLabel(this.placeholder) ?? this.localize('richTextEditorLabel');
  }

  private supportingOptions() {
    return {
      presence: this.slotPresence, idPrefix: 'rich-text-editor', hint: this.hint, errorText: this.errorText,
      withHint: this.withHint, helpTextSlot: false,
    };
  }

  private syncValueFromEngine(notify: boolean): void {
    const engine = this.engine;
    if (!engine) return;
    const next = engine.getHtml();
    if (next === this.value && !notify) return;
    this.syncingFromEngine = true;
    try {
      this.value = next;
    } finally {
      this.syncingFromEngine = false;
    }
  }

  private onDocumentChanged(origin: 'user' | 'api'): void {
    const engine = this.engine;
    if (!engine) return;
    this.syncValueFromEngine(true);
    engine.syncAttributes();
    dispatchNativeInputEvent(this, { inputType: origin === 'api' ? 'insertReplacementText' : '' });
    if (!this.isConnected || this.engine !== engine) return;
    this.emit('lr-input', { value: this.value });
  }

  private computeToolbarStateKey(
    engine: RichTextEngine | undefined,
    actions: readonly LyraRichTextAction[],
  ): { key: string; active: LyraRichTextAction[] } {
    const active: LyraRichTextAction[] = [];
    if (!engine) return { key: '', active };
    let activeBits = 0;
    let enabledBits = 0;
    for (let i = 0; i < actions.length; i++) {
      const action = actions[i]!;
      if (TOGGLE_ACTIONS.has(action) && engine.isActive(action)) {
        active.push(action);
        activeBits |= 1 << i;
      }
      if (CONDITIONAL_ACTIONS.has(action) && engine.canApply(action)) {
        enabledBits |= 1 << i;
      }
    }
    const linkBit = this.linkEditorOpen && engine.isActive('link') ? 1 : 0;
    return { key: `${activeBits}:${enabledBits}:${linkBit}`, active };
  }

  private onSelectionChanged(): void {
    const engine = this.engine;
    const actions = this.parsedActions();
    const { key: toolbarKey, active } = this.computeToolbarStateKey(engine, actions);
    if (!this.readonly && toolbarKey !== this.lastToolbarStateKey) {
      this.lastToolbarStateKey = toolbarKey;
      this.requestUpdate('selectionVersion', null);
    }
    if (!engine || isLiveDisabled(this)) return;
    const [from, to] = engine.selectionRange();
    const key = `${from}:${to}:${this.value.length}:${active.join(' ')}`;
    if (key === this.lastSelection) return;
    this.lastSelection = key;
    this.emit('lr-selection-change', { text: engine.selectedText(), empty: engine.isSelectionEmpty(), active });
  }

  private onFiltered(source: LyraRichTextContentSource, removed: number): void {
    const engine = this.engine;
    this.emit('lr-content-filtered', { source, removed });
    if (!this.isConnected || this.engine !== engine) return;
    if (source === 'paste' || source === 'drop') this.announcer.announcePolite(this.localize('richTextEditorContentFiltered'));
  }

  private onPaste(event: ClipboardEvent): boolean {
    const data = event.clipboardData;
    const detail = {
      text: data?.getData('text/plain') ?? '',
      html: data?.getData('text/html') || null,
      files: data?.files.length ?? 0,
    };
    return this.emit('lr-paste', detail, { cancelable: true }).defaultPrevented;
  }

  private readonly stopNativeInput = (event: Event): void => {
    // The editor dispatches one `input` per committed edit itself.
    event.stopPropagation();
  };

  private readonly onContentFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    this.valueAtFocus = this.value;
    relayNativeEvent(this, event);
  };

  private readonly onContentBlur = (event: FocusEvent): void => {
    const engine = this.engine;
    if (!isLiveDisabled(this)) this.touched = true;
    const changed = this.valueAtFocus !== null && this.valueAtFocus !== this.value;
    this.valueAtFocus = null;
    relayNativeEvent(this, event);
    if (!changed || !this.isConnected || isLiveDisabled(this) || this.engine !== engine) return;
    dispatchNativeEvent(this, 'change');
    if (!this.isConnected || this.engine !== engine) return;
    this.emit('lr-change', { value: this.value });
  };

  private parsedActions(): LyraRichTextAction[] {
    const cacheKey = `${this.actions}\u0000${this.taskList ? '1' : '0'}\u0000${this.table ? '1' : '0'}`;
    if (cacheKey === this.cachedActionsKey) return this.cachedActionsList;
    const raw = parseFormatActions(this.actions, RICH_TEXT_ACTIONS);
    const filtered = raw.filter(
      (action) => (action !== 'task-list' || this.taskList) && (action !== 'table' || this.table),
    );
    if (this.actions === DEFAULT_ACTIONS && (this.taskList || this.table)) {
      const insertAfter = filtered.indexOf('numbered-list');
      const extras: LyraRichTextAction[] = [];
      if (this.taskList && !filtered.includes('task-list')) extras.push('task-list');
      if (this.table && !filtered.includes('table')) extras.push('table');
      if (extras.length > 0) {
        const at = insertAfter >= 0 ? insertAfter + 1 : filtered.length;
        filtered.splice(at, 0, ...extras);
      }
    }
    this.cachedActionsKey = cacheKey;
    this.cachedActionsList = filtered;
    return filtered;
  }

  private get toolbarActions(): LyraRichTextAction[] {
    return this.readonly ? [] : this.parsedActions();
  }

  private onContentKeyDown(event: KeyboardEvent): boolean {
    if (isHandledOrComposingKey(event) || event.repeat) return false;
    if (event.key === 'F10' && event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      if (this.focusToolbar()) return true;
      return false;
    }
    if (this.readonly || isLiveDisabled(this)) return false;
    const engine = this.engine;
    if (!engine) return false;
    const offered = this.parsedActions().filter((action) => action !== 'undo' && action !== 'redo');
    const action = richTextShortcutAction(event, offered, this.shortcutIsMac);
    if (!action) return false;
    if (action === 'link') {
      this.openLinkEditor();
      return true;
    }
    const applied = this.applyFormat(action);
    if (applied && TOGGLE_ACTIONS.has(action) && this.isConnected && this.engine === engine) {
      const format = this.localize(ACTION_LABELS[action]);
      this.announcer.announcePolite(this.localize(
        engine.isActive(action) ? 'richTextEditorFormatOn' : 'richTextEditorFormatOff', undefined, { format }));
    }
    return true;
  }

  private shortcutWords = (): FormatShortcutWords => ({
    control: this.localize('kbdControlVisual'),
    shift: this.localize('kbdShiftWord'),
    alt: this.localize('kbdAltWord'),
  });

  private onFormLabelClick = (event: MouseEvent): void => {
    if (event.defaultPrevented || isLiveDisabled(this)) return;
    for (const target of event.composedPath()) {
      if (target === event.currentTarget) break;
      if (isElementNode(target) && (isActionableElement(target) || target.localName === 'label')) return;
    }
    this.focus();
  };

  private slottedRoots(name: string): Element[] {
    return slottedToolbarRoots(this.renderRoot, name);
  }

  private slottedStops(name: string): RichTextToolbarStop[] {
    return collectSlottedToolbarStops(this.renderRoot, name, this.slottedLeases);
  }

  /** Every roving stop: slotted start items, own buttons, slotted end items. */
  private toolbarStops(): RichTextToolbarStop[] {
    const own = [...this.renderRoot.querySelectorAll<HTMLElement>('[data-tool]')].map(
      (element): RichTextToolbarStop => ({ kind: 'own', element }),
    );
    return [
      ...this.slottedStops('toolbar-start'),
      ...own,
      ...this.slottedStops('toolbar-end'),
    ];
  }

  private currentStop(stops: readonly RichTextToolbarStop[]): number {
    const available = stops.map((stop) => isToolbarStopAvailable(stop));
    if (available[this.activeTool]) return this.activeTool;
    return available.indexOf(true);
  }

  private tabStopIndex(stops: readonly RichTextToolbarStop[]): number {
    const available = this.currentStop(stops);
    if (available >= 0) return available;
    return stops.length > 0 ? 0 : -1;
  }

  private releaseSlottedElement(element: HTMLElement): void {
    const lease = this.slottedLeases.get(element);
    if (lease) {
      lease.release();
      this.slottedLeases.delete(element);
    }
    this.managedSlottedElements.delete(element);
  }

  private releaseSlottedToolbarStops(): void {
    this.unobserveToolbarStops();
    for (const element of [...this.managedSlottedElements]) {
      this.releaseSlottedElement(element);
    }
    for (const stop of this.managedProviderStops) {
      try {
        stop.action.releaseTabIndex?.();
      } catch {
        // Provider may already be torn down; keep releasing the remaining stops.
      }
    }
    this.managedProviderStops = [];
  }

  private unobserveToolbarStops(): void {
    this.toolbarStopObserver?.disconnect();
    this.toolbarStopObserver = undefined;
  }

  private observeToolbarStops(): void {
    this.unobserveToolbarStops();
    const Observer = this.ownerDocument.defaultView?.MutationObserver;
    const roots = [...this.slottedRoots('toolbar-start'), ...this.slottedRoots('toolbar-end')];
    if (!Observer || !this.isConnected || roots.length === 0) return;
    const observer = new Observer((records) => this.scheduleToolbarStopSync(records.map((record) => record.target)));
    for (const root of roots) observer.observe(root, observeStopChanges());
    this.toolbarStopObserver = observer;
  }

  private syncSlottedToolbarStops(): void {
    // The tabindex writes below are this toolbar's own, not a change to follow.
    this.unobserveToolbarStops();
    const stops = this.toolbarStops();
    const nextSlotted = new Set<HTMLElement>();
    const nextProviders: Array<{ readonly owner: Element; readonly action: LyraToolbarAction }> = [];
    for (const stop of stops) {
      if (stop.kind === 'slotted-element') nextSlotted.add(stop.element);
      else if (stop.kind === 'provider') nextProviders.push({ owner: stop.owner, action: stop.action });
    }
    for (const previous of [...this.managedSlottedElements]) {
      if (!nextSlotted.has(previous)) this.releaseSlottedElement(previous);
    }
    for (const previous of this.managedProviderStops) {
      if (!nextProviders.some((next) => next.owner === previous.owner && next.action.id === previous.action.id)) {
        try {
          previous.action.releaseTabIndex?.();
        } catch {
          // Keep releasing other providers.
        }
      }
    }
    const current = this.tabStopIndex(stops);
    for (const [index, stop] of stops.entries()) {
      const tabIndex: 0 | -1 = index === current ? 0 : -1;
      if (stop.kind === 'own') {
        stop.element.tabIndex = tabIndex;
        continue;
      }
      if (stop.kind === 'provider') {
        try {
          stop.action.setTabIndex(tabIndex);
        } catch {
          // Keep updating remaining stops.
        }
        continue;
      }
      let lease = this.slottedLeases.get(stop.element);
      if (!lease) {
        lease = leaseTabIndex();
        this.slottedLeases.set(stop.element, lease);
      }
      lease.set(stop.element, tabIndex);
      this.managedSlottedElements.add(stop.element);
    }
    this.managedProviderStops = nextProviders;
    this.observeToolbarStops();
  }

  /** Re-resolves the stops now, then again once the slotted items (and any `changed` ones) have rendered. */
  private scheduleToolbarStopSync(changed: readonly Node[] = []): void {
    this.syncSlottedToolbarStops();
    const roots = new Set<Node>([...this.slottedRoots('toolbar-start'), ...this.slottedRoots('toolbar-end'), ...changed]);
    const pending: PromiseLike<unknown>[] = [];
    for (const root of roots) {
      try {
        const updateComplete = (root as Node & { updateComplete?: PromiseLike<unknown> }).updateComplete;
        if (updateComplete && typeof updateComplete.then === 'function') pending.push(updateComplete);
      } catch {
        // Ignore slotted elements whose getter throws.
      }
    }
    if (pending.length === 0) return;
    const generation = ++this.toolbarSyncGeneration;
    void Promise.allSettled(pending).then(() => {
      if (generation !== this.toolbarSyncGeneration || !this.isConnected) return;
      this.syncSlottedToolbarStops();
    });
  }

  private onToolbarSlotChange = (): void => {
    this.scheduleToolbarStopSync();
  };

  private focusToolbar(): boolean {
    const stops = this.toolbarStops();
    const index = this.currentStop(stops);
    if (index < 0) return false;
    this.activeTool = index;
    this.syncSlottedToolbarStops();
    focusToolbarStop(stops[index]);
    return true;
  }

  private onToolbarKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented) return;
    const stops = this.toolbarStops();
    const path = event.composedPath();
    const current = stops.findIndex((stop) => toolbarStopMatchesPath(stop, path));
    const next = resolveListMove(event, {
      count: stops.length,
      current,
      orientation: 'horizontal',
      direction: this.effectiveDirection,
      isAvailable: (index) => isToolbarStopAvailable(stops[index]),
    });
    if (next === null) return;
    event.preventDefault();
    this.activeTool = next;
    this.syncSlottedToolbarStops();
    focusToolbarStop(stops[next]);
  };

  private onToolbarFocusIn = (event: FocusEvent): void => {
    const path = event.composedPath();
    const index = this.toolbarStops().findIndex((stop) => toolbarStopMatchesPath(stop, path));
    if (index >= 0 && index !== this.activeTool) {
      this.activeTool = index;
      this.syncSlottedToolbarStops();
    }
  };

  private onFormattingClick = (event: MouseEvent): void => {
    const target = event.target;
    const button = isElementNode(target) ? target.closest<HTMLButtonElement>('[data-tool][data-action]') : null;
    if (!button || button.disabled) return;
    const engine = this.engine;
    const action = button.dataset['action'];
    if (!isRichTextAction(action)) return;
    if (action === 'link') {
      this.openLinkEditor();
      return;
    }
    this.applyFormat(action);
    // A keyboard activation (no pointer detail) returns focus to the content.
    if (event.detail === 0 && this.isConnected && this.engine === engine) engine?.focus();
  };

  /** A pointer press on a toolbar button keeps the selection highlighted in the content. */
  private onFormattingMouseDown = (event: MouseEvent): void => {
    if (event.button !== 0 || this.shadowRoot?.activeElement !== this.contentEl) return;
    const target = event.target;
    if (isElementNode(target) && target.closest('[data-tool][data-action]')) event.preventDefault();
  };

  private openLinkEditor(): void {
    const engine = this.engine;
    if (!engine || this.readonly || isLiveDisabled(this) || !engine.canApply('link')) return;
    this.linkDraft = engine.linkHref() ?? '';
    this.linkInvalid = false;
    this.linkEditorOpen = true;
    void this.updateComplete.then(() => {
      if (!this.linkEditorOpen || !this.isConnected || this.readonly || isLiveDisabled(this)) return;
      const panel = this.renderRoot.querySelector<HTMLElement>('[part="link-editor"]');
      if (!panel) {
        this.linkEditorOpen = false;
        return;
      }
      this.linkOverlay?.deactivate({ restoreFocus: false });
      this.linkOverlay = activateOverlay({
        host: this,
        panel: () => this.renderRoot.querySelector<HTMLElement>('[part="link-editor"]'),
        onEscape: () => this.closeLinkEditor(true),
        restoreFocusTo: () => this.contentEl ?? null,
        modal: false,
        trapFocus: false,
      });
      this.linkInputEl?.focus();
      this.linkInputEl?.select();
    });
  }

  private closeLinkEditor(returnFocus: boolean): void {
    if (!this.linkEditorOpen && !this.linkOverlay) return;
    this.linkEditorOpen = false;
    this.linkInvalid = false;
    const overlay = this.linkOverlay;
    this.linkOverlay = undefined;
    overlay?.deactivate({ restoreFocus: false });
    if (returnFocus) this.engine?.focus();
  }

  private onLinkInput = (event: Event): void => {
    event.stopPropagation();
    this.linkDraft = (event.target as HTMLInputElement).value;
    this.linkInvalid = false;
  };

  private onLinkKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Enter' && !isHandledOrComposingKey(event)) {
      event.preventDefault();
      this.applyLink();
    }
  };

  private applyLink = (): void => {
    const href = safeLinkHrefWithin(this.linkDraft.trim(), richTextLinkSchemes(this.linkSchemes));
    if (href === null) {
      this.linkInvalid = true;
      this.announcer.announceAssertive(this.localize('richTextEditorLinkInvalid'));
      this.linkInputEl?.focus();
      return;
    }
    this.closeLinkEditor(true);
    this.applyFormat('link', { href });
  };

  private removeLink = (): void => {
    const engine = this.engine;
    this.closeLinkEditor(true);
    if (engine && this.isConnected && this.engine === engine && !this.readonly && !isLiveDisabled(this)) {
      engine.removeLink();
    }
  };

  private stopLinkEvent = (event: Event): void => {
    event.stopPropagation();
  };

  private renderLinkEditor(): TemplateResult | typeof nothing {
    if (!this.linkEditorOpen) return nothing;
    const disabled = this.effectiveDisabled;
    const hasLink = Boolean(this.engine?.isActive('link'));
    return html`<div part="link-editor" role="group" aria-label=${this.localize('markdownEditorLink')}>
      <label class="link-label" for="link-input">${this.localize('richTextEditorLinkUrl')}</label>
      <input
        id="link-input"
        part="link-input"
        type="url"
        inputmode="url"
        autocomplete="off"
        spellcheck="false"
        .value=${live(this.linkDraft)}
        aria-invalid=${this.linkInvalid ? 'true' : 'false'}
        aria-describedby=${this.linkInvalid ? 'link-error' : nothing}
        ?disabled=${disabled}
        @beforeinput=${this.stopLinkEvent}
        @input=${this.onLinkInput}
        @change=${this.stopLinkEvent}
        @keydown=${this.onLinkKeyDown}
      />
      <button type="button" part="link-apply" ?disabled=${disabled} @click=${this.applyLink}
        >${this.localize('richTextEditorLinkApply')}</button>
      ${hasLink
        ? html`<button type="button" part="link-remove" ?disabled=${disabled} @click=${this.removeLink}
            >${this.localize('richTextEditorLinkRemove')}</button>`
        : nothing}
      ${this.linkInvalid ? html`<p id="link-error" class="link-error">${this.localize('richTextEditorLinkInvalid')}</p>` : nothing}
    </div>`;
  }

  private renderToolbarActionButton(
    action: LyraRichTextAction,
    tabStop: boolean,
    disabled: boolean,
    pressed: boolean | undefined,
  ): TemplateResult {
    const label = this.localize(ACTION_LABELS[action]);
    const meta = richTextToolbarButtonMeta(action, this.shortcutIsMac, this.shortcutWords);
    const pressedPart = pressed ? ' toolbar-button-pressed' : '';
    return html`<button
      type="button"
      part="toolbar-button toolbar-button-${action}${pressedPart}"
      data-tool
      data-action=${action}
      tabindex=${tabStop ? '0' : '-1'}
      aria-label=${label}
      aria-pressed=${pressed === undefined ? nothing : pressed ? 'true' : 'false'}
      aria-keyshortcuts=${meta.shortcut ?? nothing}
      title=${meta.title ?? nothing}
      ?disabled=${disabled}
    ><span part="toolbar-icon" aria-hidden="true"><svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d=${meta.path}></path></svg></span></button>`;
  }

  private renderToolbar(actions: LyraRichTextAction[]): TemplateResult | typeof nothing {
    if ((actions.length === 0 && !this.linkEditorOpen) || this.readonly || this.engineState === 'unavailable') {
      return nothing;
    }
    const engine = this.engine;
    const disabled = this.effectiveDisabled || !engine;
    let activeBits = 0;
    let enabledBits = 0;
    const buttonStates = actions.map((action, index) => {
      const canApply = !CONDITIONAL_ACTIONS.has(action) || Boolean(engine?.canApply(action));
      if (CONDITIONAL_ACTIONS.has(action) && canApply) enabledBits |= 1 << index;
      const pressed = TOGGLE_ACTIONS.has(action) ? Boolean(engine?.isActive(action)) : undefined;
      if (pressed) activeBits |= 1 << index;
      return {
        action,
        disabled: disabled || !canApply,
        pressed,
      };
    });
    const linkBit = this.linkEditorOpen && Boolean(engine?.isActive('link')) ? 1 : 0;
    this.lastToolbarStateKey = engine ? `${activeBits}:${enabledBits}:${linkBit}` : '';
    const startStops = this.hasUpdated && this.slotPresence.has('toolbar-start')
      ? this.slottedStops('toolbar-start')
      : [];
    const desiredOwn = this.activeTool - startStops.length;
    const hasAvailableStart = startStops.some((stop) => isToolbarStopAvailable(stop));
    let ownTabStop = -1;
    if (desiredOwn >= 0 && desiredOwn < buttonStates.length && !buttonStates[desiredOwn]!.disabled) {
      ownTabStop = desiredOwn;
    } else if (!hasAvailableStart) {
      const firstEnabled = buttonStates.findIndex((entry) => !entry.disabled);
      ownTabStop = firstEnabled >= 0 ? firstEnabled : (actions.length > 0 ? 0 : -1);
    }
    return html`<div part="header">
      ${actions.length > 0
        ? html`<div part="toolbar" role="toolbar" aria-label=${this.localize('richTextEditorToolbar')} aria-controls="content"
            @keydown=${this.onToolbarKeyDown} @focusin=${this.onToolbarFocusIn}
            @slotchange=${this.onToolbarSlotChange}
            @lr-toolbar-actions-change=${this.onToolbarSlotChange}>
            <slot name="toolbar-start"></slot>
            <div part="formatting" role="group" aria-label=${this.localize('markdownEditorFormatting')}
              @mousedown=${this.onFormattingMouseDown} @click=${this.onFormattingClick}>
              ${buttonStates.map(({ action, disabled: actionDisabled, pressed }, index) =>
                this.renderToolbarActionButton(
                  action,
                  index === ownTabStop,
                  actionDisabled,
                  pressed,
                ),
              )}
            </div>
            <slot name="toolbar-end"></slot>
          </div>`
        : nothing}
      ${this.renderLinkEditor()}
    </div>`;
  }

  private renderBody(describedBy?: string): TemplateResult {
    if (this.engineState === 'unavailable') {
      const disabled = this.effectiveDisabled;
      const name = this.accessibleName();
      const fallbackDescribedBy = ['fallback-notice', describedBy].filter(Boolean).join(' ');
      return html`<div part="body">
        <p id="fallback-notice" part="fallback-notice">${this.localize('richTextEditorUnavailable')}</p>
        <div
          part="fallback"
          dir="auto"
          tabindex=${disabled ? nothing : '0'}
          aria-disabled=${disabled ? 'true' : 'false'}
          aria-label=${name ?? nothing}
          aria-labelledby=${name === null ? 'label' : nothing}
          aria-describedby=${fallbackDescribedBy}
        >${this.fallbackText().text}</div>
      </div>`;
    }
    return html`<div part="body">
      <div id="content" part="content" aria-busy=${this.engineState === 'ready' ? 'false' : 'true'}></div>
    </div>`;
  }

  override render(): TemplateResult {
    const supporting = this.supportingOptions();
    const { hasHint, hasError, describedBy } = formControlSupportingState(supporting);
    const hasLabel = this.slotPresence.has('label') || Boolean(normalizeLabel(this.label)) || this.withLabel;
    const resize = this.resize;
    const rows = Number.isFinite(this.rows) && this.rows > 0 ? Math.min(Math.trunc(this.rows), 1000) : 6;
    if (rows !== this.cachedRowsValue) {
      this.cachedRowsValue = rows;
      this.cachedRowsStyle = { '--_lr-rich-text-editor-rows': String(rows) };
    }
    return html`
      <div part="form-control">
        <label part="form-control-label" id="label" ?hidden=${!hasLabel} @click=${this.onFormLabelClick}>
          <span part="label">${this.label}<slot name="label"></slot></span>
        </label>
        <div part="base" data-resize=${resize} style=${styleMap(this.cachedRowsStyle)}>
          ${this.renderToolbar(this.toolbarActions)}
          ${this.renderBody(describedBy)}
        </div>
        ${renderFormControlHintError({ ...supporting, hasHint, hasError })}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-rich-text-editor': LyraRichTextEditor;
  }
}
