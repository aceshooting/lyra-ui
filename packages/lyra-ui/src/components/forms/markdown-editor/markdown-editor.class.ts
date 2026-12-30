import { SERVER_TEXTAREA_TEXT } from '../../../internal/server-textarea.js';
import { TextareaWidthObserver, clearTextareaFit, fitTextareaToContent } from '../../../internal/textarea-auto-size.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import {
  AutocorrectState,
  NativeTextSync,
  installNativeSelectionAccessors,
  nativeAutocorrectAttribute,
  setNativeRangeText,
} from '../../../internal/native-text-control.js';
import { installInteractionOnInvalid } from '../../../internal/invalid-event-alias.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { styleMap } from '../../../internal/style-map.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { FormAssociated, isBarredFromValidation, isLiveDisabled } from '../../../internal/form-associated.js';
import { SET_ANCHORED_VALIDITY, VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { lengthLimitConverter, lengthValidityFlags, lengthValidityMessage, normalizeLengthLimit, writeNativeLimit } from '../../../internal/length-constraints.js';
import { labelDisplayConverter, labelPlacementConverter, type LyraLabelDisplay, type LyraLabelPlacement } from '../../../internal/variants.js';
import type { LyraSelectionDirection, LyraTextWrap } from '../../../internal/shared-unions.js';
import { autocorrectConverter, blankNumberConverter, literalSetConverter, spellcheckConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { sanitizeCssResize, type LyraTextResize } from '../../../internal/safe-css.js';
import { relayNativeEvent, dispatchNativeInputEvent } from '../../../internal/native-event-relay.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { formatShortcutAction, renderFormatButton, type FormatShortcutWords } from '../../../internal/format-toolbar.js';
import { detectPlatform } from '../../../internal/platform.js';
import { isHandledOrComposingKey } from '../../../internal/key-guards.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { loadLazyChildren, trackLazyChildLoad, awaitLazyChildren } from '../../../internal/lazy-children.js';
import { caretClientRect } from '../../../internal/text-caret-rect.js';
import { tag } from '../../../internal/prefix.js';
import { isDefinedForRoot, registryForRoot } from '../../../internal/definition-registry.js';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';
import {
  formatMarkdown,
  isMarkdownEditorAction,
  parseMarkdownEditorActions,
  type LyraMarkdownEditorAction,
} from './markdown-editor-format.js';
import { styles } from './markdown-editor.styles.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_markdownEditorBold, LYRA_DEFAULT_markdownEditorBulletedList, LYRA_DEFAULT_markdownEditorCode, LYRA_DEFAULT_markdownEditorFormatting, LYRA_DEFAULT_markdownEditorHeading, LYRA_DEFAULT_markdownEditorItalic, LYRA_DEFAULT_markdownEditorLabel, LYRA_DEFAULT_markdownEditorLink, LYRA_DEFAULT_markdownEditorModes, LYRA_DEFAULT_markdownEditorNumberedList, LYRA_DEFAULT_markdownEditorPreview, LYRA_DEFAULT_markdownEditorPreviewUnavailable, LYRA_DEFAULT_markdownEditorQuote, LYRA_DEFAULT_markdownEditorSplit, LYRA_DEFAULT_markdownEditorToolbar, LYRA_DEFAULT_markdownEditorWrite } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_inputTooLong, LYRA_DEFAULT_inputTooShort, LYRA_DEFAULT_kbdControlVisual, LYRA_DEFAULT_kbdShiftWord, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { LyraMarkdownEditorAction } from './markdown-editor-format.js';

/** Which surfaces `<lr-markdown-editor>` shows: the source, the rendered preview, or both. */
export type LyraMarkdownEditorMode = 'write' | 'preview' | 'split';

const MODES: readonly LyraMarkdownEditorMode[] = ['write', 'preview', 'split'];
const MODE_CONVERTER = literalSetConverter<LyraMarkdownEditorMode>(MODES, 'write');
const RESIZE_CONVERTER = literalSetConverter<LyraTextResize>(['none', 'vertical', 'horizontal', 'both', 'auto'], 'vertical');

/** Selection snapshot carried by `lr-selection-change`. */
export interface LyraMarkdownEditorSelectionDetail {
  start: number;
  end: number;
  text: string;
}

export interface LyraMarkdownEditorEventMap {
  input: InputEvent;
  change: Event;
  blur: FocusEvent;
  focus: FocusEvent;
  'lr-input': CustomEvent<{ value: string }>;
  'lr-change': CustomEvent<{ value: string }>;
  'lr-invalid': CustomEvent<null>;
  'lr-mode-change': CustomEvent<{ mode: LyraMarkdownEditorMode }>;
  'lr-selection-change': CustomEvent<LyraMarkdownEditorSelectionDetail>;
  'lr-preview-error': CustomEvent<{ error: unknown }>;
}
class LyraMarkdownEditorBase extends LyraElement<LyraMarkdownEditorEventMap> {}

const ACTION_LABELS = {
  heading: 'markdownEditorHeading',
  bold: 'markdownEditorBold',
  italic: 'markdownEditorItalic',
  code: 'markdownEditorCode',
  link: 'markdownEditorLink',
  quote: 'markdownEditorQuote',
  'bulleted-list': 'markdownEditorBulletedList',
  'numbered-list': 'markdownEditorNumberedList',
} as const satisfies Record<LyraMarkdownEditorAction, string>;

const MODE_LABELS = {
  write: 'markdownEditorWrite',
  preview: 'markdownEditorPreview',
  split: 'markdownEditorSplit',
} as const;

function isMode(value: unknown): value is LyraMarkdownEditorMode {
  return typeof value === 'string' && (MODES as readonly string[]).includes(value);
}

/**
 * `<lr-markdown-editor>` — a lightweight, form-associated Markdown editor between `<lr-textarea>`
 * and a full document editor. The editing surface is a native `<textarea>`, so input methods,
 * native undo, spellcheck and autofill behave as in any text field; a formatting toolbar and
 * keyboard shortcuts write Markdown syntax into it, and write/preview/split modes show the result
 * through `<lr-markdown>`.
 *
 * Form participation (`name`, `value`, `required`, `disabled`, `minlength`/`maxlength`, reset,
 * `setCustomValidity()`) comes from the `FormAssociated` mixin and matches `<lr-textarea>`, as do
 * the `label`/`hint`/`errorText` chrome (props, slots and parts), host `aria-label` forwarding and
 * the native passthrough of `spellcheck`/`autocapitalize`/`autocorrect`/`wrap`/`autofocus`.
 * `appearance`, `size`, `pill`, the character count and `debounce` are not
 * offered; wrap the editor or listen to `lr-input` instead.
 *
 * Toolbar actions (`actions`) and their shortcuts, where `Mod` is Ctrl, or Command on Apple
 * platforms: heading (`## `, no shortcut), bold `Mod+B` (`**`), italic `Mod+I` (`_`), code
 * `Mod+E` (a backtick span, or a fenced block for a multi-line selection), link `Mod+K`
 * (`[text](https://)`; a selected URL becomes the destination), quote `Mod+Shift+.`, bulleted list
 * `Mod+Shift+8` and numbered list `Mod+Shift+7`. Inline actions toggle off a selection already
 * wrapped in their markers; line actions act on every selected line and toggle off when every
 * non-blank line already has the prefix. Edits go through the browser's own editing command where
 * available, so native undo (`Mod+Z`) reverts them; otherwise the text is replaced and a native
 * `input` event is dispatched. Each edit first dispatches a cancelable `beforeinput`
 * (`insertReplacementText`); `preventDefault()` vetoes it and `applyFormat()` returns `false`. Shortcuts are ignored during input-method composition, for a key
 * an earlier listener already handled (for example an open `<lr-mention-popover>`), and while the
 * editor is read-only or disabled. The toolbar is one tab stop; arrow keys (mirrored under
 * right-to-left), Home and End move between its buttons. It is hidden while `readonly` and in
 * preview mode.
 *
 * Preview: `<lr-markdown>` renders the value with `html-mode="sanitize"`, always — there is no
 * trusted mode. The default entry registers `<lr-markdown>` on the first preview; until it is
 * defined the preview shows the value as plain text. If it cannot be registered, or its own
 * `marked`/`dompurify` peers are missing (it then renders plain text itself), a localized
 * `preview-error` notice is shown, announced once through the shared live region, and
 * `lr-preview-error` fires. `split` places source and preview side by side and stacks them when the
 * editor is narrower than 36rem.
 *
 * Composition: `input` returns the internal textarea, so
 * `attachMentionTrigger(editor, popover, { trigger: '@' })` works as with `<lr-textarea>`. For
 * `<lr-selection-toolbar>`, listen to `lr-selection-change`, position the toolbar with
 * `selectionRect()`, and call `applyFormat()` from its slotted actions.
 *
 * `resize="auto"` sizes an empty editor from `rows` and grows with the value up to
 * `--lr-markdown-editor-max-block-size`.
 *
 * @customElement lr-markdown-editor
 * @event input - Native-style composed event fired on every edit, including toolbar actions.
 * @event change - Native-style composed event fired at the native `change` timing.
 * @event lr-input - Compatibility alias for `input`; `detail: { value }`.
 * @event lr-change - Compatibility alias for `change`; `detail: { value }`.
 * @event lr-invalid - The editor failed a validity check. Cancelable: `preventDefault()` forwards to
 *   the native `invalid` event.
 * @event lr-mode-change - The user switched mode. `detail: { mode }`. Programmatic `mode` writes do
 *   not fire it.
 * @event lr-selection-change - The textarea selection changed after a pointer, keyboard or edit
 *   interaction. `detail: { start, end, text }`; repeated identical selections fire once.
 * @event lr-preview-error - The preview fell back to plain text. `detail: { error }`.
 * @event blur - Re-dispatched from the internal textarea's own `blur`, bubbling and composed. Moving
 *   focus from the source to the toolbar by keyboard is a real blur (and commits `change` if the value
 *   was edited), as for any native field; pressing a formatting button with a pointer keeps focus in
 *   the source.
 * @event focus - Re-dispatched from the internal textarea's own `focus`, bubbling and composed.
 * @slot label - Custom label content.
 * @slot hint - Custom hint content.
 * @slot error - Custom error content.
 * @csspart form-control - The outer wrapper around label, editor, error and hint.
 * @csspart form-control-label - The `<label>` element.
 * @csspart label - Wrapper around the visible label content.
 * @csspart base - The bordered editor frame around the header and body.
 * @csspart header - The row holding the toolbar.
 * @csspart toolbar - The `role="toolbar"` element holding the formatting and mode controls.
 * @csspart formatting - The group of formatting buttons.
 * @csspart toolbar-button - Every formatting button; each also carries `toolbar-button-<action>`.
 * @csspart toolbar-icon - The glyph wrapper inside each formatting button; it mirrors under RTL for
 *   quote and bulleted list.
 * @csspart mode-switch - The group of mode buttons.
 * @csspart mode-button - Every mode button; each also carries `mode-button-<mode>`. The current
 *   mode also carries `mode-button-current`.
 * @csspart body - The container of the source and preview panes.
 * @csspart textarea - The native `<textarea>`.
 * @csspart preview - The preview pane: a named, scrollable region that is one tab stop.
 * @csspart preview-fallback - Plain-text preview shown while the renderer is unavailable.
 * @csspart preview-error - The localized notice shown when the preview fell back to plain text.
 * @csspart hint - The hint message.
 * @csspart error - The error message.
 * @cssprop [--lr-markdown-editor-fill=var(--lr-color-surface)] - Background of the editor frame.
 * @cssprop [--lr-markdown-editor-border-color=var(--lr-color-border)] - Border colour of the frame.
 * @cssprop [--lr-markdown-editor-hover-border-color=var(--lr-color-brand)] - Frame border while
 *   the source is hovered and unfocused.
 * @cssprop [--lr-markdown-editor-focus-border-color=var(--lr-color-brand)] - Frame border while
 *   focus is inside the editor.
 * @cssprop [--lr-markdown-editor-radius=var(--lr-form-control-radius)] - Corner radius of the frame.
 * @cssprop [--lr-markdown-editor-padding=var(--lr-form-control-padding-inline)] - Padding of the
 *   source and preview panes.
 * @cssprop [--lr-markdown-editor-font-family=inherit] - Font family of the source text, for
 *   example `var(--lr-font-mono)`.
 * @cssprop [--lr-markdown-editor-font-size=var(--lr-form-control-font-size)] - Font size of the
 *   source text.
 * @cssprop [--lr-markdown-editor-max-block-size=none] - Maximum auto-grown block size of the source
 *   and preview before they scroll.
 * @cssprop [--lr-markdown-editor-preview-hover-bg=var(--lr-markdown-editor-fill)] - Preview pane
 *   background under the pointer; unset, the pane keeps its resting fill.
 * @cssprop [--lr-markdown-editor-toolbar-fill=transparent] - Background of the header row.
 * @cssprop [--lr-markdown-editor-toolbar-gap=var(--lr-space-2xs)] - Space between toolbar buttons.
 * @cssprop [--lr-markdown-editor-mode-fill=transparent] - Resting background of the mode buttons;
 *   hover and press mix from the button's own fill.
 * @cssprop [--lr-markdown-editor-preview-padding=var(--lr-markdown-editor-padding)] - Padding of the
 *   preview pane.
 * @cssprop [--lr-markdown-editor-mode-current-bg=var(--lr-color-brand-quiet)] - Background of the
 *   current mode button.
 * @cssprop [--lr-markdown-editor-mode-current-color=var(--lr-color-brand)] - Text colour of the
 *   current mode button.
 * @cssprop [--lr-markdown-editor-split-gap=var(--lr-border-width-thin)] - Divider width between the
 *   split panes.
 * @cssprop [--lr-markdown-editor-placeholder-color=var(--lr-color-text-quiet)] - Placeholder colour.
 * @cssprop --lr-form-control-height - Single-line field height; a start-placed label aligns to the first line of the editor.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-gap] - Space between the label and the editor: the label
 *   column gap while `label-placement="start"` (default `var(--lr-space-m)`), and the gap under a
 *   label above the editor, in top placement or a collapsed start row (default `var(--lr-space-xs)`).
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the editor.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=inherit] - Text color of the field label.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @cssprop [--lr-form-control-invalid-border-color=var(--lr-color-danger)] - Resting border while the
 *   field matches `:state(user-invalid)`; shared by every field, overridden by a component-specific
 *   invalid border where one exists.
 * @cssprop [--lr-form-control-touch-font-size-min=16px] - Font-size floor of the editable text
 *   surface under a coarse or hover-less pointer, which stops mobile Safari zooming on focus. `0px`
 *   disables it.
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
 * @cssprop [--lr-form-control-radius=var(--lr-radius)] - Shared field corner radius, used as the
 *   fallback for `--lr-markdown-editor-radius`.
 * @cssprop [--lr-form-control-focus-shadow=none] - Shared field focus halo painted as a
 *   `box-shadow` while focus is inside the editor.
 * @cssprop [--lr-form-control-transition=border-color var(--lr-transition-fast)] - Opt-in
 *   `transition` for the editor frame's border and focus halo; reduced motion always disables it.
 * @cssprop [--lr-form-control-required-content=' *'] - The required-field marker after the label.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Colour of that marker.
 * @cssprop [--lr-form-control-required-offset=0] - Space between the label and the marker.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate blank - The value is empty.
 * @cssstate required - Matches while `required` is set.
 * @cssstate optional - Matches while `required` is not set.
 * @cssstate valid - The editor satisfies its constraints. Never matches while disabled or readonly.
 * @cssstate invalid - The editor does not satisfy its constraints. Never matches while disabled or
 *   readonly.
 * @cssstate user-valid - `valid` after the user has interacted.
 * @cssstate user-invalid - `invalid` after the user has interacted.
 * @status experimental
 * @since 36.2.0
 */
export class LyraMarkdownEditor extends FormAssociated(LyraMarkdownEditorBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    inputTooLong: LYRA_DEFAULT_inputTooLong,
    inputTooShort: LYRA_DEFAULT_inputTooShort,
    kbdControlVisual: LYRA_DEFAULT_kbdControlVisual,
    kbdShiftWord: LYRA_DEFAULT_kbdShiftWord,
    markdownEditorBold: LYRA_DEFAULT_markdownEditorBold,
    markdownEditorBulletedList: LYRA_DEFAULT_markdownEditorBulletedList,
    markdownEditorCode: LYRA_DEFAULT_markdownEditorCode,
    markdownEditorFormatting: LYRA_DEFAULT_markdownEditorFormatting,
    markdownEditorHeading: LYRA_DEFAULT_markdownEditorHeading,
    markdownEditorItalic: LYRA_DEFAULT_markdownEditorItalic,
    markdownEditorLabel: LYRA_DEFAULT_markdownEditorLabel,
    markdownEditorLink: LYRA_DEFAULT_markdownEditorLink,
    markdownEditorModes: LYRA_DEFAULT_markdownEditorModes,
    markdownEditorNumberedList: LYRA_DEFAULT_markdownEditorNumberedList,
    markdownEditorPreview: LYRA_DEFAULT_markdownEditorPreview,
    markdownEditorPreviewUnavailable: LYRA_DEFAULT_markdownEditorPreviewUnavailable,
    markdownEditorQuote: LYRA_DEFAULT_markdownEditorQuote,
    markdownEditorSplit: LYRA_DEFAULT_markdownEditorSplit,
    markdownEditorToolbar: LYRA_DEFAULT_markdownEditorToolbar,
    markdownEditorWrite: LYRA_DEFAULT_markdownEditorWrite,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installNativeSelectionAccessors(this.prototype, host => host.textareaEl, { methods: false });
  }

  /** Intrinsic validator catalog, matching `<lr-textarea>`. */
  static get validators(): LyraFormValidator<LyraMarkdownEditor>[] {
    return [currentValidityValidator('required', 'disabled', 'readonly', 'value', 'minlength', 'maxlength')];
  }

  static override styles = [LyraElement.styles, styles];

  /** Visible text rows of the source. */
  // numeric-guard-exempt: forwarded only to the native <textarea rows> attribute, whose own parsing
  // falls back to its default for an invalid value; no arithmetic is performed on it here.
  @property({ converter: blankNumberConverter(6), useDefault: true }) rows = 6;
  /** Native CSS `resize` of the source (`'none'`, `'vertical'`, `'horizontal'`, `'both'`), or
   *  `'auto'` to grow with the value. An invalid value falls back to `'vertical'`. */
  @property({ reflect: true, useDefault: true, converter: RESIZE_CONVERTER }) resize: LyraTextResize = 'vertical';
  /** Which surfaces are shown. An unknown value renders as `'write'`. */
  @property({ reflect: true, useDefault: true, converter: MODE_CONVERTER }) mode: LyraMarkdownEditorMode = 'write';
  /** Space-separated toolbar actions in display order. Unknown tokens are ignored and duplicates
   *  keep their first position; an empty list hides the formatting buttons. */
  @property({ useDefault: true }) actions = 'heading bold italic code link quote bulleted-list numbered-list';
  /** Space-separated modes offered by the mode switch, in display order. With fewer than two
   *  valid modes the switch is hidden. */
  @property({ useDefault: true }) modes = 'write preview split';
  /** Placeholder of the source; also the accessible-name fallback when there is no label. */
  @property({ converter: declaredDefaultConverter('') }) placeholder = '';
  private _readonly = false;
  /** Keeps the value focusable, selectable and submittable while barring edits and constraint
   *  validation. Hides the formatting buttons; the mode switch stays available. Validity and
   *  `aria-invalid` follow as soon as it is written, not one render later.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get readonly(): boolean {
    return this._readonly;
  }
  set readonly(next: boolean) {
    const previous = this._readonly;
    this._readonly = Boolean(next);
    // The platform answers `willValidate` from the attribute, so reflect before revalidating.
    this.toggleAttribute('readonly', this._readonly);
    this.updateValidity();
    this.syncValidityStates();
    this.requestUpdate('readonly', previous, { reflect: false });
  }
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /** `hidden` keeps the label as the accessible name but removes it visually. */
  @property({ attribute: 'label-display', reflect: true, useDefault: true, converter: labelDisplayConverter })
  labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Where the label sits: `top` (default) above the editor, or `start` in an inline-start column
   * of `--lr-form-control-label-inline-size`, with hint and error aligned under the editor. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the editor. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * @attr label-placement
   * @default 'top'
   */
  @property({ attribute: 'label-placement', reflect: true, useDefault: true, converter: labelPlacementConverter })
  labelPlacement: LyraLabelPlacement = 'top';
  @property({ converter: declaredDefaultConverter('') }) hint = '';
  @property({ attribute: 'error-text', converter: declaredDefaultConverter('') }) errorText = '';
  /** SSR slot-presence hints for declarative shadow DOM and hydration. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;
  /** Accessible name of the source. An empty value is preserved; whitespace alone falls back to the
   *  label, placeholder or localized name. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  /** Forwarded to the native textarea's `spellcheck`. */
  @property({ converter: spellcheckConverter }) override spellcheck = true;
  /** Forwarded to the internal native textarea. */
  @property({ type: Boolean }) override autofocus = false;
  /** Forwarded to the native textarea's `autocapitalize`; empty omits it. */
  @property({ converter: declaredDefaultConverter('') }) override autocapitalize = '';
  private readonly autocorrectState = new AutocorrectState(this, true);
  /** Forwarded to the native textarea's `wrap`. */
  @property({ useDefault: true }) wrap: LyraTextWrap = 'soft';
  /** Native `autocorrect` hint, forwarded as `on`/`off`.
   * @default true */
  @property({ converter: autocorrectConverter })
  override get autocorrect(): boolean {
    return this.autocorrectState.value;
  }
  override set autocorrect(next: boolean | string) {
    this.autocorrectState.set(next);
  }
  /** Minimum length, reported as `tooShort`. An empty value never violates it. */
  @property({ converter: lengthLimitConverter }) minlength?: number;
  /** Maximum length, forwarded to the native textarea and reported as `tooLong`. */
  @property({ converter: lengthLimitConverter }) maxlength?: number;

  @state() private touched = false;
  @state() private activeTool = 0;
  @state() private previewReady = false;
  @state() private previewFailed = false;
  @state() private previewRenderError = false;

  private readonly slotPresence = new SlotPresenceController(this);
  private readonly announcer = new AnnouncementSinkController(this);
  private readonly hostDescription = new HostDescriptionController(this, () => this.textareaEl ?? null);
  private readonly widthObserver = new TextareaWidthObserver(this, () => this.fitToContent());
  private previewLoadGeneration = 0;
  private previewLoading = false;
  private previewAnnounced = false;
  private lastSelection = '';
  /** Whether shortcuts read as macOS ones. Detected on connect, after hydration has adopted the
   *  server's platform-neutral markup. */
  @state() private shortcutIsMac = false;

  @query('textarea') private textareaEl?: HTMLTextAreaElement;
  private readonly nativeText = new NativeTextSync();

  private readonly focusRepair = repairControlFocusOnUpdate(this, (control) => {
    const views = [this.textareaEl, this.renderRoot.querySelector<HTMLElement>('[part="preview"]')];
    const stop = this.renderRoot.querySelector<HTMLElement>('[data-tool][tabindex="0"]');
    return control.hasAttribute('data-tool') ? [stop, ...views] : [...views, stop];
  }, { nearest: true });

  constructor() {
    super();
    installInteractionOnInvalid(this, () => { this.touched = true; });
  }

  /** The internal native `<textarea>`, for caret and selection work (and `attachMentionTrigger`). */
  get input(): HTMLTextAreaElement | null {
    return this.textareaEl ?? null;
  }

  declare selectionStart: number | null;
  declare selectionEnd: number | null;
  declare selectionDirection: LyraSelectionDirection | null;

  private get effectiveMode(): LyraMarkdownEditorMode {
    return isMode(this.mode) ? this.mode : 'write';
  }

  private get toolbarActions(): LyraMarkdownEditorAction[] {
    return this.readonly || this.effectiveMode === 'preview' ? [] : parseMarkdownEditorActions(this.actions);
  }

  private get offeredModes(): LyraMarkdownEditorMode[] {
    const result: LyraMarkdownEditorMode[] = [];
    for (const token of typeof this.modes === 'string' ? this.modes.split(/\s+/) : []) {
      if (isMode(token) && !result.includes(token)) result.push(token);
    }
    return result.length >= 2 ? result : [];
  }

  override click(): void {
    if (!isLiveDisabled(this) && !deferClick(this)) this.focusTarget()?.click();
  }

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!isLiveDisabled(this)) this.focusTarget()?.focus(options);
  }

  override blur(): void {
    (this.shadowRoot?.activeElement as HTMLElement | null | undefined)?.blur?.();
  }

  select(): void {
    this.textareaEl?.select();
  }

  setSelectionRange(start: number, end: number, direction: LyraSelectionDirection = 'none'): void {
    this.textareaEl?.setSelectionRange(start, end, direction);
  }

  /** Passthrough to the native textarea's `setRangeText()`; updates `value` without firing `input`. */
  setRangeText(
    replacement: string,
    start?: number,
    end?: number,
    selectMode: 'select' | 'start' | 'end' | 'preserve' = 'preserve',
  ): void {
    const ta = this.textareaEl;
    if (!ta) return;
    setNativeRangeText(ta, replacement, start, end, selectMode);
    this.value = ta.value;
    this.fitToContent();
  }

  /**
   * Applies a formatting action to the current selection, exactly as its toolbar button does, and
   * returns whether an edit was made. Does nothing while disabled, read-only, in preview mode, before
   * the first render, or for an unknown action. Focus moves to the source.
   */
  applyFormat(action: LyraMarkdownEditorAction): boolean {
    const ta = this.textareaEl;
    if (!ta || !isMarkdownEditorAction(action) || !this.acceptsFormat()) return false;
    const before = ta.value;
    const { selectionStart, selectionEnd } = ta;
    const edit = formatMarkdown(before, selectionStart, selectionEnd, action);
    // An edit that rewrites the range with the same text (a line action over blank lines) changes
    // nothing, so it announces nothing either.
    if (edit.text === before.slice(edit.from, edit.to)) return false;
    if (ta.maxLength >= 0 && before.length - (edit.to - edit.from) + edit.text.length > ta.maxLength) return false;
    // Script-driven editing commands do not fire beforeinput in every engine, so announce the edit
    // first and let a listener veto it.
    const intent = dispatchNativeInputEvent(
      ta, { data: edit.text, inputType: 'insertReplacementText', cancelable: true }, 'beforeinput');
    // A listener may have disabled, removed, locked or switched the editor to preview instead, or
    // written the value or selection itself. The edit was made for the old text, so theirs stays.
    if (intent.defaultPrevented || !this.isConnected || !this.acceptsFormat() || ta.value !== before ||
        ta.selectionStart !== selectionStart || ta.selectionEnd !== selectionEnd) return false;
    ta.focus({ preventScroll: true });
    if (!this.isConnected || !this.acceptsFormat() || ta.value !== before) return false;
    ta.setSelectionRange(edit.from, edit.to);
    const doc = ta.ownerDocument;
    // The command edits whatever has focus, which a focus listener can have moved elsewhere.
    const focused = this.shadowRoot?.activeElement === ta;
    const intents: Event[] = [];
    let sawInput = false;
    const watchIntent = (event: Event): void => { intents.push(event); };
    const watchInput = (): void => { sawInput = true; };
    ta.addEventListener('beforeinput', watchIntent);
    ta.addEventListener('input', watchInput);
    let applied = false;
    try {
      applied = focused && (edit.text === ''
        ? doc.execCommand('delete', false)
        : doc.execCommand('insertText', false, edit.text));
    } catch {
      applied = false;
    } finally {
      ta.removeEventListener('beforeinput', watchIntent);
      ta.removeEventListener('input', watchInput);
    }
    // Read once dispatch is over, so a veto by the host or an ancestor counts like one on the source.
    if (intents.some((event) => event.defaultPrevented)) return false;
    // Fall back only when the browser made no edit at all. Once the edit's `input` was dispatched,
    // a listener that rewrote the value, even back to what it was, keeps it.
    if (!sawInput && ta.value === before) {
      ta.setRangeText(edit.text, edit.from, edit.to, 'end');
      dispatchNativeInputEvent(ta, { data: edit.text, inputType: 'insertReplacementText' });
    } else if (!applied && !sawInput) {
      return false;
    }
    const expected = before.slice(0, edit.from) + edit.text + before.slice(edit.to);
    // An input listener may have rewritten, disabled or removed the editor; leave its state alone.
    if (this.isConnected && ta.value === expected) ta.setSelectionRange(edit.selectionStart, edit.selectionEnd);
    this.reportSelection();
    return true;
  }

  private acceptsFormat(): boolean {
    return !isLiveDisabled(this) && !this.readonly && this.effectiveMode !== 'preview';
  }

  /**
   * The viewport rectangle around the current selection's start and end carets in the source, for
   * positioning a selection toolbar. `null` while the source is hidden or not rendered.
   */
  selectionRect(): DOMRect | null {
    const ta = this.textareaEl;
    if (!ta || this.effectiveMode === 'preview') return null;
    const start = caretClientRect(ta, ta.selectionStart);
    if (!start) return null;
    const end = ta.selectionEnd === ta.selectionStart ? start : caretClientRect(ta, ta.selectionEnd) ?? start;
    const view = ta.ownerDocument.defaultView;
    if (!view) return null;
    const left = Math.min(start.left, end.left);
    const top = Math.min(start.top, end.top);
    return new view.DOMRect(left, top, Math.max(start.right, end.right) - left, Math.max(start.bottom, end.bottom) - top);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.updateBrowserDerivedState(() => {
      this.shortcutIsMac = detectPlatform(this.ownerDocument.defaultView?.navigator) === 'mac';
    });
    if (this.hasUpdated && this.effectiveMode !== 'write' && !this.previewReady) {
      // A load or late-registration watch retired by the disconnect starts again.
      this.previewFailed = false;
      this.requestUpdate();
    }
    if (this.resize === 'auto' && this.hasUpdated) {
      this.widthObserver.observe(this.textareaEl);
      this.fitToContent();
    }
  }

  override disconnectedCallback(): void {
    this.widthObserver.disconnect();
    this.previewLoadGeneration++;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcer.adopted();
    this.hostDescription.adopted();
  }

  override formResetCallback(): void {
    this.nativeText.invalidate();
    this.touched = false;
    super.formResetCallback();
  }

  protected override async getUpdateComplete(): Promise<boolean> {
    let result = await awaitLazyChildren(this, super.getUpdateComplete());
    // A settled preview load commits its state in one more update; include it.
    for (let guard = 0; this.isUpdatePending && guard < 3; guard++) {
      result = await awaitLazyChildren(this, super.getUpdateComplete());
    }
    return result;
  }

  /** @internal The source anchors validation while visible; otherwise the first mode button. */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.focusTarget() ?? null;
  }

  private focusTarget(): HTMLElement | null | undefined {
    if (this.effectiveMode !== 'preview') return this.textareaEl;
    return this.renderRoot?.querySelector<HTMLElement>('[part~="mode-button-current"]');
  }

  /** Bridges required and length constraints into `ElementInternals`, like `<lr-textarea>`. */
  protected override updateValidity(): void {
    // Every value write ends here, so a native read or edit later in the same task sees it.
    if (this.textareaEl) this.nativeText.write(this.textareaEl, this.value);
    if (isBarredFromValidation(this, this.internals)) {
      this[SET_ANCHORED_VALIDITY]({});
      return;
    }
    if (this.required && this.value === '') {
      this[SET_ANCHORED_VALIDITY]({ valueMissing: true }, () => this.localize('fieldRequired'));
      return;
    }
    // Computed from the properties alone: the textarea's own length flags trail its attributes by a
    // render, and only ever restate these same code-unit limits.
    const length = lengthValidityFlags(this.value, this.minlength, this.maxlength);
    this[SET_ANCHORED_VALIDITY](
      length ?? {},
      length
        ? () => lengthValidityMessage(
            length,
            this.minlength,
            this.maxlength,
            (key, fallback, values) => this.localize(key, fallback, values),
            this.effectiveLocale,
          )
        : '',
    );
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (changed.has('mode') && this.effectiveMode === 'write') {
      // Leaving the preview starts the next one with a fresh announcement and load attempt.
      this.previewAnnounced = false;
      this.previewRenderError = false;
      if (this.previewFailed) this.previewFailed = false;
    }
    if (changed.has('value')) this.previewRenderError = false;
    // Length limits are read from the properties, so this render already paints their validity.
    if (changed.has('minlength') || changed.has('maxlength')) this.updateValidity();
    // A scoped registry that lacks the renderer keeps it undefined, whatever the page has.
    if (!this.previewReady && this.effectiveMode !== 'write' &&
        this.renderRoot && isDefinedForRoot(this.renderRoot, tag('markdown'))) {
      this.previewFailed = false;
      this.previewReady = true;
    }
  }

  protected override publishCustomStates(): void {
    super.publishCustomStates();
    setCustomState(this.internals, 'blank', this.value === '');
  }

  protected override updated(changed: PropertyValues<this>): void {
    this.nativeText.rendered(this.textareaEl, this.value);
    if (this.hydratingServerShadow && this.textareaEl) {
      writeNativeLimit(this.textareaEl, 'minlength', normalizeLengthLimit(this.minlength));
      writeNativeLimit(this.textareaEl, 'maxlength', normalizeLengthLimit(this.maxlength));
    }
    super.updated(changed);
    // A mode change moves the validation anchor between the source and the mode switch.
    if (changed.has('mode')) this.updateValidity();
    this.toggleAttribute(
      'data-invalid',
      !isBarredFromValidation(this, this.internals) && this.touched && !this.internals.validity.valid,
    );
    if (changed.has('resize') && this.resize !== 'auto' && changed.get('resize') === 'auto') {
      this.widthObserver.disconnect();
      clearTextareaFit(this.textareaEl);
    }
    if (this.resize === 'auto') {
      this.widthObserver.observe(this.textareaEl);
      if (['value', 'rows', 'resize', 'wrap', 'mode'].some((key) => changed.has(key as keyof LyraMarkdownEditor))) this.fitToContent();
    }
    if (this.effectiveMode !== 'write') this.ensurePreviewRenderer();
  }

  private ensurePreviewRenderer(): void {
    const preview = this.renderRoot.querySelector('[data-preview-renderer]');
    if (!preview || this.previewReady || this.previewFailed || this.previewLoading) return;
    const generation = ++this.previewLoadGeneration;
    // State changes are committed after this update completes, never from inside it.
    const pending = preview.matches(':defined')
      ? Promise.resolve(true)
      : loadLazyChildren('markdown-editor', this.renderRoot);
    if (!pending) {
      // Nothing registers the renderer: a class-only import without `lr-markdown`. A later
      // registration by the application still upgrades the preview.
      const failed = Promise.resolve().then(() => {
        if (generation !== this.previewLoadGeneration || !this.isConnected) return;
        this.failPreview(new Error('lr-markdown is not registered'));
        this.recoverWhenDefined(preview);
      });
      trackLazyChildLoad(this, failed);
      return;
    }
    this.previewLoading = true;
    const settled = pending.then((ok) => {
      this.previewLoading = false;
      if (!this.isConnected) return;
      // A disconnect retired this load; the current connection re-evaluates the renderer.
      if (generation !== this.previewLoadGeneration) {
        this.requestUpdate();
        return;
      }
      // A mode change while loading replaced the renderer node, and the old one never upgrades once
      // detached; ask the current node, then the registry of this root. After adoption into another
      // document the node can be upgraded by the registry it was created in.
      const current = this.renderRoot.querySelector('[data-preview-renderer]');
      const defined = current?.matches(':defined') || isDefinedForRoot(this.renderRoot, preview.localName);
      if (ok && defined) this.previewReady = true;
      else this.failPreview(new Error('lr-markdown could not be registered'));
      if (!defined) this.recoverWhenDefined(preview);
    });
    trackLazyChildLoad(this, settled);
  }

  private recoverWhenDefined(preview: Element): void {
    const registry = registryForRoot(this.renderRoot);
    if (!registry) return;
    const generation = this.previewLoadGeneration;
    void registry.whenDefined(preview.localName).then(() => {
      if (generation !== this.previewLoadGeneration || !this.isConnected) return;
      this.previewFailed = false;
      this.previewRenderError = false;
      this.previewReady = true;
    });
  }

  private failPreview(error: unknown): void {
    if (this.effectiveMode === 'write') return; // the next preview tries again
    this.previewFailed = true;
    this.reportPreviewError(error);
  }

  private reportPreviewError(error: unknown): void {
    if (!this.previewAnnounced) {
      this.previewAnnounced = true;
      this.announcer.announceAssertive(this.localize('markdownEditorPreviewUnavailable'));
    }
    this.emit('lr-preview-error', { error });
  }

  private onPreviewEvent = (event: Event): void => {
    event.stopPropagation();
    if (event.type !== 'lr-render-error') return;
    this.previewRenderError = true;
    this.reportPreviewError((event as CustomEvent<{ error?: unknown }>).detail?.error);
  };

  private fitToContent(): void {
    const ta = this.textareaEl;
    if (!this.isConnected || !ta || this.resize !== 'auto' || this.effectiveMode === 'preview') return;
    fitTextareaToContent(ta);
  }

  private reportSelection = (): void => {
    const ta = this.textareaEl;
    if (!ta || isLiveDisabled(this)) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const text = ta.value.slice(start, end);
    const key = `${start}:${end}:${text}`;
    if (key === this.lastSelection) return;
    this.lastSelection = key;
    this.emit('lr-selection-change', { start, end, text });
  };

  /** The native textarea turns read-only on the next render; an edit before that is undone. */
  private refusesEdit(event: Event): boolean {
    if (!isLiveDisabled(this) && !this.readonly) return false;
    event.stopPropagation();
    const textarea = this.textareaEl!;
    if (textarea.value !== this.value) textarea.value = this.value;
    return true;
  }

  private onInput = (event: InputEvent): void => {
    if (this.refusesEdit(event)) return;
    // Fired by the rendered textarea.
    this.value = this.textareaEl!.value;
    const value = this.value;
    if (this.resize === 'auto') this.fitToContent();
    relayNativeEvent(this, event);
    this.emit('lr-input', { value });
    this.reportSelection();
  };

  private onChange = (event: Event): void => {
    if (this.refusesEdit(event)) return;
    // Fired by the rendered textarea.
    this.value = this.textareaEl!.value;
    const value = this.value;
    this.touched = true;
    relayNativeEvent(this, event);
    this.emit('lr-change', { value });
  };

  private onFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  private onBlur = (event: FocusEvent): void => {
    this.focusRepair.afterRender(() => { if (!isLiveDisabled(this)) this.touched = true; });
    relayNativeEvent(this, event);
  };

  private onTextareaKeyDown = (event: KeyboardEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    if (this.readonly || isHandledOrComposingKey(event) || event.repeat) return;
    const action = this.shortcutAction(event);
    if (!action) return;
    event.preventDefault();
    this.applyFormat(action);
  };

  private shortcutAction(event: KeyboardEvent): LyraMarkdownEditorAction | undefined {
    return formatShortcutAction(event, parseMarkdownEditorActions(this.actions), this.shortcutIsMac);
  }

  private shortcutWords = (): FormatShortcutWords => ({
    control: this.localize('kbdControlVisual'),
    shift: this.localize('kbdShiftWord'),
    alt: '',
  });

  private toolButtons(): HTMLButtonElement[] {
    return [...this.renderRoot.querySelectorAll<HTMLButtonElement>('[data-tool]')];
  }

  private onToolbarKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented) return;
    const buttons = this.toolButtons();
    const current = buttons.findIndex(button => button === this.shadowRoot?.activeElement);
    const next = resolveListMove(event, {
      count: buttons.length,
      current,
      orientation: 'horizontal',
      direction: this.effectiveDirection,
      isAvailable: (index) => !buttons[index]?.disabled,
    });
    if (next === null) return;
    event.preventDefault();
    this.activeTool = next;
    buttons[next]?.focus();
  };

  private onToolbarFocusIn = (event: FocusEvent): void => {
    const buttons = this.toolButtons();
    const index = buttons.findIndex(button => event.composedPath().includes(button));
    if (index >= 0 && index !== this.activeTool) this.activeTool = index;
  };

  private onActionClick = (event: MouseEvent): void => {
    const action = (event.currentTarget as HTMLElement).dataset['action'];
    if (isMarkdownEditorAction(action)) this.applyFormat(action);
  };

  private onModeClick = (event: MouseEvent): void => {
    const mode = (event.currentTarget as HTMLElement).dataset['mode'];
    if (!isMode(mode) || isLiveDisabled(this) || mode === this.effectiveMode) return;
    const button = event.currentTarget as HTMLElement;
    this.mode = mode;
    this.emit('lr-mode-change', { mode });
    // The pressed button stays the toolbar's tab stop even when the formatting buttons disappear.
    void this.updateComplete.then(() => {
      if (!this.isConnected) return;
      const buttons = this.toolButtons();
      const index = buttons.findIndex(candidate => candidate.dataset['mode'] === mode);
      if (index >= 0) this.activeTool = index;
      if (this.shadowRoot?.activeElement === button || !button.isConnected) buttons[index]?.focus({ preventScroll: true });
    });
  };

  private renderToolbar(actions: LyraMarkdownEditorAction[], modes: LyraMarkdownEditorMode[]): TemplateResult | typeof nothing {
    if (actions.length === 0 && modes.length === 0) return nothing;
    const disabled = this.effectiveDisabled;
    const count = actions.length + modes.length;
    const stop = Math.min(Math.max(this.activeTool, 0), count - 1);
    let index = -1;
    const mode = this.effectiveMode;
    const words = this.shortcutWords();
    return html`<div part="header">
      <div part="toolbar" role="toolbar" aria-label=${this.localize('markdownEditorToolbar')}
        @keydown=${this.onToolbarKeyDown} @focusin=${this.onToolbarFocusIn}>
        ${actions.length > 0
          ? html`<div part="formatting" role="group" aria-label=${this.localize('markdownEditorFormatting')}>
              ${actions.map((action) => {
                index++;
                return renderFormatButton({
                  action,
                  label: this.localize(ACTION_LABELS[action]),
                  tabStop: index === stop,
                  disabled,
                  isMac: this.shortcutIsMac,
                  words: () => words,
                  onMouseDown: this.keepSourceFocus,
                  onClick: this.onActionClick,
                });
              })}
            </div>`
          : nothing}
        ${modes.length > 0
          ? html`<div part="mode-switch" role="group" aria-label=${this.localize('markdownEditorModes')}>
              ${modes.map((candidate) => {
                index++;
                const current = candidate === mode;
                return html`<button
                  type="button"
                  part=${`mode-button mode-button-${candidate}${current ? ' mode-button-current' : ''}`}
                  data-tool
                  data-mode=${candidate}
                  tabindex=${index === stop ? '0' : '-1'}
                  aria-pressed=${current ? 'true' : 'false'}
                  ?disabled=${disabled}
                  @click=${this.onModeClick}
                >${this.localize(MODE_LABELS[candidate])}</button>`;
              })}
            </div>`
          : nothing}
      </div>
    </div>`;
  }

  /** A pointer press on a formatting button keeps the selection highlighted in the source. */
  private keepSourceFocus = (event: MouseEvent): void => {
    if (event.button === 0 && this.shadowRoot?.activeElement === this.textareaEl) event.preventDefault();
  };

  private renderPreview(): TemplateResult {
    const showFallback = !this.previewReady || this.previewFailed;
    const showError = this.previewFailed || this.previewRenderError;
    const renderer = unsafeStatic(tag('markdown'));
    return staticHtml`<div part="preview" role="region" tabindex="0" aria-label=${this.localize('markdownEditorPreview')}>
      ${showError ? html`<p part="preview-error">${this.localize('markdownEditorPreviewUnavailable')}</p>` : nothing}
      ${showFallback ? html`<div part="preview-fallback" dir="auto">${this.value}</div>` : nothing}
      <${renderer}
        data-preview-renderer
        ?hidden=${showFallback}
        html-mode="sanitize"
        .locale=${this.renderMessageLocale}
        .strings=${this.strings}
        .content=${this.value}
        @lr-render-error=${this.onPreviewEvent}
        @lr-link-activate=${this.onPreviewEvent}
        @lr-highlight-activate=${this.onPreviewEvent}
        @lr-text-select=${this.onPreviewEvent}
        @lr-anchor-result=${this.onPreviewEvent}
        @lr-content-settled=${this.onPreviewEvent}
        @lr-copy=${this.onPreviewEvent}
        @lr-copy-error=${this.onPreviewEvent}
        @lr-error=${this.onPreviewEvent}
      ></${renderer}>
    </div>`;
  }

  /** @internal */
  [SERVER_TEXTAREA_TEXT](): string {
    return this.value;
  }

  override render(): TemplateResult {
    const supporting = {
      presence: this.slotPresence, idPrefix: 'markdown-editor', hint: this.hint, errorText: this.errorText,
      withHint: this.withHint, helpTextSlot: false,
    };
    const { hasHint, hasError, hasResolvedError, describedBy } = formControlSupportingState(supporting);
    const hasNamedLabel = this.slotPresence.has('label') || Boolean(normalizeLabel(this.label));
    const hasLabel = hasNamedLabel || this.withLabel;
    const accessibleLabel = this.accessibleLabel === '' ? '' : normalizeLabel(this.accessibleLabel);
    const name = accessibleLabel ?? (hasNamedLabel
      ? nothing
      : normalizeLabel(this.placeholder) ?? this.localize('markdownEditorLabel'));
    const mode = this.effectiveMode;
    const cssResize = this.resize === 'auto' ? 'none' : sanitizeCssResize(this.resize, 'vertical');
    const invalid = hasResolvedError ||
      (!isBarredFromValidation(this, this.internals) && this.touched && !this.internals.validity.valid);
    return html`
      <div part="form-control">
        <label part="form-control-label" for="textarea" ?hidden=${!hasLabel}>
          <span part="label">${this.label}<slot name="label"></slot></span>
        </label>
        <div part="base" data-mode=${mode}>
          ${this.renderToolbar(this.toolbarActions, this.offeredModes)}
          <div part="body">
            <textarea
              id="textarea"
              part="textarea"
              ?hidden=${mode === 'preview'}
              dir=${this.value ? 'auto' : nothing}
              name=${this.name || nothing}
              rows=${this.rows}
              placeholder=${this.placeholder}
              style=${styleMap({ resize: cssResize })}
              ?data-auto-resize=${this.resize === 'auto'}
              aria-label=${name}
              aria-describedby=${describedBy || nothing}
              aria-required=${this.required ? 'true' : 'false'}
              aria-invalid=${invalid ? 'true' : 'false'}
              spellcheck=${this.spellcheck}
              autocapitalize=${this.autocapitalize || nothing}
              autocorrect=${nativeAutocorrectAttribute(this, this.autocorrect)}
              minlength=${normalizeLengthLimit(this.minlength) ?? nothing}
              maxlength=${normalizeLengthLimit(this.maxlength) ?? nothing}
              wrap=${this.wrap}
              .value=${live(this.value)}
              ?required=${this.required}
              ?disabled=${this.effectiveDisabled}
              ?readonly=${this.readonly}
              ?autofocus=${this.autofocus}
              @input=${this.onInput}
              @change=${this.onChange}
              @focus=${this.onFocus}
              @blur=${this.onBlur}
              @keydown=${this.onTextareaKeyDown}
              @keyup=${this.reportSelection}
              @pointerup=${this.reportSelection}
              @select=${this.reportSelection}
            ></textarea>
            ${mode === 'write' ? nothing : this.renderPreview()}
          </div>
        </div>
        ${renderFormControlHintError({ ...supporting, hasHint, hasError })}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-markdown-editor': LyraMarkdownEditor;
  }
}
