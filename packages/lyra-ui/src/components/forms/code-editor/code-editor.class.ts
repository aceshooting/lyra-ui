import { SERVER_TEXTAREA_TEXT } from '../../../internal/server-textarea.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { PUBLIC_COLLECTION_ENTRY_LIMIT } from '../../../internal/collection-policy.js';
import { getOwnDataDescriptor, projectFrozenRows } from '../../../internal/data-descriptors.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { isRuntimeArray, isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { isHandledOrComposingKey } from '../../../internal/key-guards.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { AutocorrectState, NativeTextSync, installNativeInputModeAliases, setNativeRangeText } from '../../../internal/native-text-control.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { html, nothing, svg, type TemplateResult, type PropertyValues, type SVGTemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import type { ShikiLanguageInput, ShikiLanguageLoader } from '../../../internal/shiki/core.js';
import type { CodeEditorHighlighter } from './code-editor-highlight.js';
import { property, query, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { isRtl } from '../../../internal/rtl.js';
import {
  FormAssociated,
  isBarredFromValidation,
  isLiveDisabled,
} from '../../../internal/form-associated.js';
import { SET_ANCHORED_VALIDITY } from '../../../internal/anchored-validity.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { OwnedResizeObserver, readInlineSize } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { countLines } from '../../../internal/text-lines.js';
import { finiteInteger, finiteNumber } from '../../../internal/numbers.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { styles } from './code-editor.styles.js';
import { sanitizeCssResize, type LyraTextResize } from '../../../internal/safe-css.js';
import {
  appearanceConverter,
  labelDisplayConverter,
  labelPlacementConverter,
  requiredSizeConverter,
  type LyraAppearance,
  type LyraLabelDisplay,
  type LyraSize,
  type LyraLabelPlacement,
} from '../../../internal/variants.js';
import type { LyraTextWrap } from '../../../internal/shared-unions.js';
import {
  autocorrectConverter,
  blankNumberConverter,
  literalSetConverter,
  normalizeAutocorrect,
  declaredDefaultConverter,
  viewAccessors,
} from '../../../internal/converters.js';
import {
  lengthLimitConverter,
  lengthValidityFlags,
  lengthValidityMessage,
  normalizeLengthLimit,
} from '../../../internal/length-constraints.js';
import {
  dispatchNativeInputEvent,
  relayNativeEvent,
} from '../../../internal/native-event-relay.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_codeEditorLabel } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_inputTooLong, LYRA_DEFAULT_inputTooShort, LYRA_DEFAULT_schemaViewerIssueInfo, LYRA_DEFAULT_schemaViewerIssueLimit, LYRA_DEFAULT_schemaViewerIssueWarning, LYRA_DEFAULT_statusError, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface LyraCodeEditorEventMap {
  input: InputEvent;
  change: Event;
  blur: FocusEvent;
  focus: FocusEvent;
  'lr-input': CustomEvent<{ value: string }>;
  'lr-change': CustomEvent<{ value: string }>;
  'lr-invalid': CustomEvent<null>;
}
export type LyraCodeEditorResize = LyraTextResize;
export type LyraCodeEditorWrap = LyraTextWrap;
/** Severity tier of an inline code-editor diagnostic. */
export type CodeEditorDiagnosticSeverity = 'error' | 'warning' | 'info';
/** One line-scoped diagnostic rendered in the gutter and accessible diagnostic list. */
export interface CodeEditorDiagnostic {
  /** 1-based line number the diagnostic annotates. */
  readonly line: number;
  /** Severity tier controlling visual and semantic treatment. */
  readonly severity: CodeEditorDiagnosticSeverity;
  /** Human-readable diagnostic explanation. */
  readonly message: string;
}
class LyraCodeEditorBase extends LyraElement<LyraCodeEditorEventMap> {}
type CodeEditorHighlightRuntime = typeof import('./code-editor-highlight.js');

const CODE_EDITOR_RESIZE = literalSetConverter<LyraCodeEditorResize>(
  ['none', 'vertical', 'horizontal', 'both', 'auto'],
  'both',
);
const CODE_EDITOR_APPEARANCE = appearanceConverter('outlined');
const EMPTY_DIAGNOSTICS: readonly CodeEditorDiagnostic[] = Object.freeze([]);
const MAX_RENDERED_DIAGNOSTICS = 50;
/** Edits ask again for highlighting code that failed to load, at most once per this time. */
const HIGHLIGHT_RETRY_MS = 2_000;
const SEVERITY_RANK: Readonly<Record<CodeEditorDiagnosticSeverity, number>> = {
  info: 1,
  warning: 2,
  error: 3,
};

function normalizeDiagnostic(entry: unknown): CodeEditorDiagnostic | undefined {
  if (!isSafeNonArrayObject(entry)) return undefined;
  const lineDesc = getOwnDataDescriptor(entry, 'line');
  const sevDesc = getOwnDataDescriptor(entry, 'severity');
  const msgDesc = getOwnDataDescriptor(entry, 'message');
  if (typeof lineDesc !== 'object' || typeof sevDesc !== 'object' || typeof msgDesc !== 'object') return undefined;
  const rawLine = lineDesc.value;
  if (typeof rawLine !== 'number' || !Number.isFinite(rawLine) || !Number.isInteger(rawLine) || rawLine < 1) {
    return undefined;
  }
  const severity = sevDesc.value;
  if (severity !== 'error' && severity !== 'warning' && severity !== 'info') return undefined;
  if (typeof msgDesc.value !== 'string') return undefined;
  const message = msgDesc.value.trim();
  if (!message) return undefined;
  return Object.freeze({ line: rawLine, severity, message });
}

interface LineDiagnosticSummary {
  readonly severity: CodeEditorDiagnosticSeverity;
  readonly tooltip: string;
}

function indexDiagnosticsByLine(
  diagnostics: readonly CodeEditorDiagnostic[],
): ReadonlyMap<number, LineDiagnosticSummary> {
  if (diagnostics.length === 0) return new Map();
  const grouped = new Map<number, { severity: CodeEditorDiagnosticSeverity; messages: string[] }>();
  for (const item of diagnostics) {
    const existing = grouped.get(item.line);
    if (!existing) {
      grouped.set(item.line, { severity: item.severity, messages: [item.message] });
    } else {
      if (SEVERITY_RANK[item.severity] > SEVERITY_RANK[existing.severity]) existing.severity = item.severity;
      existing.messages.push(item.message);
    }
  }
  const result = new Map<number, LineDiagnosticSummary>();
  for (const [line, entry] of grouped) {
    result.set(line, { severity: entry.severity, tooltip: entry.messages.join('\n') });
  }
  return result;
}

function diagnosticGlyph(severity: CodeEditorDiagnosticSeverity): SVGTemplateResult {
  if (severity === 'error') {
    return svg`<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><circle cx="8" cy="8" r="6"></circle><path d="M5.75 5.75l4.5 4.5M10.25 5.75l-4.5 4.5"></path></svg>`;
  }
  if (severity === 'warning') {
    return svg`<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="M8 2.25L14 13.25H2L8 2.25Z"></path><path d="M8 6.25v3.25"></path><circle cx="8" cy="11.5" r="0.6" fill="currentColor"></circle></svg>`;
  }
  return svg`<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><circle cx="8" cy="8" r="6"></circle><path d="M8 7v4"></path><circle cx="8" cy="4.75" r="0.6" fill="currentColor"></circle></svg>`;
}

/** Unwrapped block offset of a zero-based logical line in the gutter. */
const gutterLineOffset = (index: number): string =>
  `calc(var(--_lr-code-editor-line-height) * ${index}em)`;

/** `<lr-code-editor>` — dependency-free multiline code editing surface with optional line numbers.
 *
 * Keyboard contract (no keyboard trap, WCAG 2.1.2): Tab inserts one indent unit of spaces at the
 * caret or indents the selected lines in one native undo step. Shift+Tab is never captured, so it always performs native reverse focus traversal.
 * Pressing Escape releases the next Tab for native forward traversal instead of indenting; typing
 * any other key, or focus leaving the editor, re-arms Tab indentation.
 * In narrow allocations label/hint/error chrome wraps at the host boundary, while unbroken source
 * remains reachable through the editor's one internal scroll surface instead of widening the page.
 * When the host is given an explicit block size (for example `block-size: 100%` inside a
 * definite-height container), the form-control, editor, and textarea chain fills it; an unsized
 * host stays content-sized above its active `--lr-code-editor-min-block-size` floor, even inside
 * a stretched grid or flex item.
 * The native textarea receives `required` and explicit stateful `aria-invalid`: visible error
 * chrome wins immediately, while intrinsic/custom invalidity is exposed only after interaction (an
 * edit, a blur, `reportValidity()` or a submission attempt) and never while disabled or readonly.
 * Form reset restores the default and pristine interaction feedback while required and custom
 * validity constraints remain. Removed label/hint/error attributes render as absent chrome.
 * Host `aria-describedby` references resolve onto the native textarea before local error/hint
 * guidance and remain current across target replacement, reconnect, and adoption.
 *
 * Tab-width precedence, highest first: an explicitly assigned `tabSize` (property or `tab-size`
 * attribute) wins over everything; otherwise a host-level `--lr-code-editor-tab-size` override
 * wins; otherwise the stylesheet's `:host` default of `2` applies. The property therefore stays the
 * primary knob, but it no longer silently shadows the token while it sits at its default -- see
 * `indentWidth` for how the same order drives the Tab key, not just the rendered tab stops.
 * Native text and its private measurement use the same tab width. Soft/hard wrapping fits the
 * editor allocation; unwrapped text and wrapped lines share the editor frame's scroll surface.
 *
 * Syntax highlighting is opt-in: `syntax-highlighting` plus a `language` paints colored tokens
 * from the optional `shiki` peer on an `aria-hidden` layer behind the native textarea, whose own
 * text turns transparent while its caret and selected text stay visible. The textarea remains the
 * only editing, focus and accessibility surface, so caret movement, selection, input methods,
 * spellcheck and native undo are unchanged. Grammars come from `languages`/`languageLoaders` when
 * they hold the language, otherwise from the peer's bundled set (`sql`, `json`, `yaml`, ...),
 * all loaded lazily on first use. Highlighting stays off, and the plain textarea paints its own
 * text, when the peer cannot load, the language has no grammar, or the source exceeds 8,192
 * UTF-16 code units. Under `forced-colors` the layer is hidden and the textarea paints system
 * colors. Code is always laid out left to right. A consumer `::part(textarea)` color rule
 * outranks the transparent text and shows both layers; style token colors through the theme.
 * @customElement lr-code-editor
 * @slot label - Visible label content.
 * @slot hint - Supporting text.
 * @slot error - Validation message.
 * @event input - Realm-correct native `InputEvent` relayed once when the user edits the code.
 * @event change - Realm-correct native commit `Event`, relayed once.
 * @event lr-input - Lyra value alias; detail is `{ value }`.
 * @event lr-change - Lyra commit alias; detail is `{ value }`.
 * @event focus - Realm-correct native `FocusEvent` relayed from the textarea with `relatedTarget`.
 * @event blur - Realm-correct native `FocusEvent` relayed from the textarea with `relatedTarget`.
 * @event lr-invalid - The editor failed a validity check. Cancelable: `preventDefault()` forwards to
 * the native `invalid` event, suppressing the browser's own validation bubble and the focus/scroll
 * `reportValidity()` would otherwise perform.
 * @csspart form-control - Outer wrapper.
 * @cssprop --lr-form-control-height - Single-line field height; a start-placed label aligns to the first line of a taller field.
 * @cssprop [--lr-form-control-invalid-border-color] - Shared invalid border color, overridden by a component-specific invalid border.
 * @cssprop [--lr-form-control-label-font-size=inherit] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=var(--lr-color-text)] - Text color of the field label.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-gap] - Space between the label and the field: the label
 *   column gap while `label-placement="start"` (default `var(--lr-space-m)`), and the gap under a
 *   label above the field, in top placement or a collapsed start row (default `var(--lr-space-xs)`).
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the field.
 * @csspart form-control-label - Label. Also carries the `label` part token for compatibility.
 * @csspart label - Alias of `form-control-label`.
 * @csspart editor - Editor frame and the component's only scrollport.
 * @csspart gutter - Line-number gutter.
 * @csspart diagnostic-marker - Gutter severity marker on a line carrying diagnostics.
 * @csspart diagnostic-marker-error - Gutter severity marker when the line carries an error.
 * @csspart diagnostic-marker-warning - Gutter severity marker when the line's highest severity is warning.
 * @csspart diagnostic-marker-info - Gutter severity marker when the line's highest severity is info.
 * @csspart diagnostics - Accessible list of active line diagnostics rendered below the editor.
 * @csspart diagnostics-limit - Last row of the list when it leaves diagnostics out: it shows the first 50.
 * @csspart diagnostic - One diagnostic entry row.
 * @csspart diagnostic-error - Diagnostic entry row with severity `'error'`.
 * @csspart diagnostic-warning - Diagnostic entry row with severity `'warning'`.
 * @csspart diagnostic-info - Diagnostic entry row with severity `'info'`.
 * @csspart diagnostic-line - 1-based line number badge inside a diagnostic row.
 * @csspart diagnostic-message - Diagnostic message text inside a diagnostic row.
 * @csspart textarea - Native textarea.
 * @csspart hint - Supporting text.
 * @csspart error - Validation message.
 * @cssprop [--lr-code-editor-max-block-size=none] - Maximum block size of the editor scroll viewport. The minimum block size still applies.
 * @cssprop [--lr-code-editor-min-block-size=var(--lr-size-8rem)] - Minimum block size of the editor frame and its textarea. Comes from the active `size` tier by default; assign it directly to override that tier's value.
 * @cssprop [--lr-code-editor-padding=var(--lr-form-control-padding-inline)] - Scalar padding fallback for the code surfaces and the gutter's block edges, from the active `size` tier.
 * @cssprop --lr-code-editor-padding-block-start - Block-start inset of the textarea, measuring layer and line numbers. Falls back to `--lr-code-editor-padding`.
 * @cssprop --lr-code-editor-padding-block-end - Block-end inset of the textarea, measuring layer and line-number gutter. Falls back to `--lr-code-editor-padding`.
 * @cssprop --lr-code-editor-padding-inline-start - Inline-start inset of the left-to-right code surfaces. Falls back to `--lr-code-editor-padding`.
 * @cssprop --lr-code-editor-padding-inline-end - Inline-end inset of the left-to-right code surfaces. Falls back to `--lr-code-editor-padding`.
 * @cssprop [--lr-code-editor-font-family=var(--lr-font-mono)] - Font family of the gutter's line numbers, the
 * measuring layer and the textarea, so all three keep the same glyph metrics.
 * @cssprop [--lr-code-editor-font-size=var(--lr-form-control-font-size)] - Font size of the gutter's line numbers and the textarea, from the active `size` tier.
 * @cssprop [--lr-code-editor-line-height=1.5] - Line height shared by the gutter and the textarea, so line numbers stay aligned with their lines.
 * @cssprop [--lr-code-editor-tab-size=2] - The textarea's `tab-size`. The single channel for tab width — the class writes this token rather than setting `tab-size` directly.
 * @cssprop [--lr-code-editor-border=var(--lr-color-border)] - Resting editor-frame border color,
 * independent of the hover and invalid colors below.
 * @cssprop [--lr-code-editor-fill=var(--lr-color-surface)] - Background of the editor frame and line-number gutter.
 * @cssprop [--lr-code-editor-gutter-bg=var(--lr-code-editor-fill, var(--lr-color-surface))] - Background of the line-number gutter; follows `--lr-code-editor-fill` until set.
 * @cssprop [--lr-code-editor-gutter-color=var(--lr-color-text-quiet)] - Color of the gutter's line numbers.
 * @cssprop [--lr-code-editor-gutter-border-color=var(--lr-color-border)] - Color of the rule between the gutter and the text.
 * @cssprop [--lr-code-editor-hover-border-color=var(--lr-color-brand)] - Editor-frame border while the
 * enabled surface is hovered.
 * @cssprop [--lr-code-editor-invalid-border-color=var(--lr-color-danger)] - Editor-frame border while
 * invalid chrome is visible.
 * @cssprop [--lr-code-editor-radius=var(--lr-form-control-radius)] - Corner radius of the editor
 * frame, from the active `size` tier of the shared ladder. Retune it without a `::part(editor)` rule.
 * @cssprop [--lr-form-control-focus-shadow=none] - The shared field focus halo, painted as a
 * `box-shadow` on the editor frame once its textarea is focused. One name for every field-shaped
 * control in the library, so a halo is configured once rather than per component. Additive: the
 * focus outline is the accessibility answer to focus and is never replaced by it.
 * @cssprop [--lr-form-control-required-content=' *'] - The required-field marker rendered after the
 * label. Set it to `''` to suppress the marker, or to any other quoted string (`' (required)'`, a
 * localized word) to replace it. Caller-supplied content, so it is never localized here.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Color of that marker,
 * retunable without touching any other danger-coloured surface.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between the label text and the
 * marker.
 * @cssprop [--lr-theme-scrollbar-width=auto] - Opt-in theme-level scrollbar width honored by the
 * `editor` scroll frame; unset, renders identically to before. Set on `:root` or any ancestor to
 * retune every internal scroll container in the library at once.
 * @cssprop [--lr-theme-scrollbar-gutter=auto] - Opt-in theme-level scrollbar gutter honored by the
 * `editor` scroll frame; see `--lr-theme-scrollbar-width`.
 * @cssprop [--lr-theme-scrollbar-color=auto] - Opt-in theme-level `scrollbar-color` (thumb then
 * track) honored by the `editor` scroll frame; see `--lr-theme-scrollbar-width`.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate required - Matches while `required` is set. Style with `lr-code-editor:state(required)`.
 * @cssstate optional - Matches while `required` is not set — the complement of `required`.
 * @cssstate valid - Matches while the control satisfies its constraints, including any
 * `setCustomValidity()` error. Never matches while disabled or readonly.
 * @cssstate invalid - Matches while it does not — from the very first render, before the user has
 * touched anything. Never matches while disabled or readonly.
 * @cssstate user-valid - `valid`, but only after the user has interacted: an edit, a blur,
 * `reportValidity()`, or a submission attempt.
 * @cssstate user-invalid - `invalid` after that same interaction. Style validation errors with this
 * rather than `invalid`, so a pristine required field is not painted red before the user acts.
 * @status stable
 * @since 4.0.0
 */
export class LyraCodeEditor extends FormAssociated(LyraCodeEditorBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    codeEditorLabel: LYRA_DEFAULT_codeEditorLabel,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    inputTooLong: LYRA_DEFAULT_inputTooLong,
    inputTooShort: LYRA_DEFAULT_inputTooShort,
    schemaViewerIssueInfo: LYRA_DEFAULT_schemaViewerIssueInfo,
    schemaViewerIssueLimit: LYRA_DEFAULT_schemaViewerIssueLimit,
    schemaViewerIssueWarning: LYRA_DEFAULT_schemaViewerIssueWarning,
    statusError: LYRA_DEFAULT_statusError,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override properties = {
    ...viewAccessors('selectionStart', 'selectionEnd', 'selectionDirection'),
  };

  static override styles = [LyraElement.styles, sizes, srOnly, styles];
  /** Language identifier exposed as a reflected host styling hook; `null` or `undefined` means no language. */
  @property({ reflect: true, useDefault: true }) language = '';
  /** Paints `language` tokens through the optional `shiki` peer behind the native textarea.
   *  Unset (the default) renders and loads nothing extra. */
  @property({ type: Boolean, reflect: true, attribute: 'syntax-highlighting' })
  syntaxHighlighting = false;
  /** Pre-imported grammars by language id (for example `{ sql }` from `shiki/langs/sql.mjs`).
   *  When `language` matches a key, a fine-grained highlighter seeded with these grammars is used
   *  instead of the peer's full language table. Assign a new object after changing entries. */
  @property({ attribute: false }) languages?: Readonly<Record<string, ShikiLanguageInput>> | undefined;
  /** Lazy grammar loaders by language id, run only when their language is requested. Concrete
   *  `languages` entries win on duplicate keys. Assign a new object after changing entries. */
  @property({ attribute: false }) languageLoaders?: Readonly<Record<string, ShikiLanguageLoader>> | undefined;
  /** Omits the line-number gutter. */
  @property({ type: Boolean, reflect: true, attribute: 'without-line-numbers' })
  withoutLineNumbers = false;

  private _diagnostics: readonly CodeEditorDiagnostic[] = EMPTY_DIAGNOSTICS;
  private diagnosticsSource?: WeakRef<object>;
  private diagnosticsByLine: ReadonlyMap<number, LineDiagnosticSummary> = new Map();
  private hasMeasuredGutter = false;
  /** Line-scoped diagnostics rendered as gutter severity markers and an accessible diagnostic list
   *  associated with the textarea via `aria-describedby`. Entries whose line is not a whole number
   *  from 1 up, unsupported severities, or blank messages are ignored. An entry past the last line
   *  stays in the list and has no gutter marker.
   * @default [] */
  @property({ attribute: false })
  get diagnostics(): readonly CodeEditorDiagnostic[] {
    return this._diagnostics;
  }
  set diagnostics(next: readonly CodeEditorDiagnostic[] | null | undefined) {
    const old = this._diagnostics;
    if (next === old || (isRuntimeArray(next) && this.diagnosticsSource?.deref() === next)) return;
    this.diagnosticsSource = isRuntimeArray(next) ? new WeakRef(next) : undefined;
    const normalized = projectFrozenRows(next, normalizeDiagnostic, PUBLIC_COLLECTION_ENTRY_LIMIT, EMPTY_DIAGNOSTICS);
    this._diagnostics = normalized;
    this.diagnosticsByLine = indexDiagnosticsByLine(normalized);
    this.requestUpdate('diagnostics', old);
  }

  private _tabSize = 2;
  private tabSizeAssigned = false;
  /** Spaces inserted per Tab keypress, and the rendered `tab-size`. Assigning it (or setting the
   *  `tab-size` attribute) pins both, overriding any `--lr-code-editor-tab-size` the host set;
   *  leaving it alone lets that token drive them instead. Sanitized to a finite integer in `[1, 16]`
   *  at assignment time, so both the `repeat()` call and the emitted tab-width style always see a
   *  safe value.
   * @default 2 */
  @property({ attribute: 'tab-size', converter: blankNumberConverter(null) })
  get tabSize(): number {
    return this._tabSize;
  }
  set tabSize(value: number) {
    const old = this._tabSize;
    const wasAssigned = this.tabSizeAssigned;
    // Removing (or blanking) the `tab-size` attribute hands the setter a `null`: treat that as "back
    // to unset" so the token regains control rather than staying pinned to the sanitized fallback.
    this.tabSizeAssigned = (value as number | null) != null;
    this._tabSize = finiteInteger(value, 2, 1, 16);
    this.requestUpdate('tabSize', old);
    // Pinning or releasing the width at an unchanged number still changes the inline token.
    if (this.tabSizeAssigned !== wasAssigned) this.requestUpdate();
  }
  /** Spaces a Tab press inserts, resolved with the documented precedence: an explicitly assigned
   *  `tabSize`, else the rendered `--lr-code-editor-tab-size` when it is a plain number, else the
   *  default. A length-valued token (`40px`, `2ch`, ...) is a purely visual tab-stop metric for
   *  literal tab characters, so it is deliberately not reinterpreted as a count of spaces. */
  private indentWidth(textarea: HTMLTextAreaElement, view: Window): number {
    if (this.tabSizeAssigned) return this._tabSize;
    const resolved = view.getComputedStyle(textarea).tabSize.trim();
    if (!/^\d+(?:\.\d+)?$/.test(resolved)) return this._tabSize;
    return finiteInteger(Number(resolved), this._tabSize, 1, 16);
  }

  /** Visible label for the editor. */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /**
   * Whether the `label` renders on screen. `hidden` keeps the label as the accessible name but
   * removes it visually (compact toolbars, table cells); hint, error and required semantics are
   * unaffected. Reflected so styles and `[label-display]` selectors match.
   * @attr label-display
   */
  @property({ attribute: 'label-display', reflect: true, converter: labelDisplayConverter })
  labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Where the label sits: `top` (default) above the field, or `start` in an inline-start column
   * of `--lr-form-control-label-inline-size`, with hint and error aligned under the field. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the field. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * @attr label-placement
   */
  @property({ attribute: 'label-placement', reflect: true, converter: labelPlacementConverter })
  labelPlacement: LyraLabelPlacement = 'top';
  /** Supporting instructions shown below the editor. */
  @property({ converter: declaredDefaultConverter('') }) hint = '';
  /** Error shown below the editor and associated with its text field. */
  @property({ attribute: 'error-text', converter: declaredDefaultConverter('') }) errorText = '';
  /** Native placeholder shown when the editor is empty. */
  @property({ converter: declaredDefaultConverter('') }) placeholder = '';
  private _readonly = false;
  /** Native read-only state forwarded to the textarea. Bars constraint validation as soon as it is
   *  written, so validity and `aria-invalid` never trail the reflected attribute by a render.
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
    this.revalidateConstraints();
    this.requestUpdate('readonly', previous, { reflect: false });
  }
  private _rows = 4;

  /** Visible native row count.
   * @default 4 */
  @property({ converter: blankNumberConverter(4), useDefault: true })
  get rows(): number {
    return this._rows;
  }
  set rows(next: number) {
    const previous = this._rows;
    this._rows = finiteInteger(next, 4, 1);
    this.requestUpdate('rows', previous);
  }
  private _cols = 20;
  /** Visible native column count. It also supplies the platform's hard-wrap submission width.
   * @default 20 */
  @property({ converter: blankNumberConverter(20), useDefault: true })
  get cols(): number {
    return this._cols;
  }
  set cols(next: number) {
    const previous = this._cols;
    this._cols = finiteInteger(next, 20, 1, 1_000_000);
    if (this._cols !== previous) this.syncSubmissionValue();
    this.requestUpdate('cols', previous);
  }
  /** Native minimum and maximum code-unit length constraints. */
  private _minlength?: number;
  /** Minimum value length in UTF-16 code units, enforced by validation; unset or invalid means no minimum.
   * @default undefined */
  @property({ converter: lengthLimitConverter })
  get minlength(): number | undefined {
    return this._minlength;
  }
  set minlength(next: number | undefined) {
    const previous = this._minlength;
    this._minlength = normalizeLengthLimit(next);
    if (this._minlength !== previous) this.revalidateConstraints();
    this.requestUpdate('minlength', previous);
  }
  private _maxlength?: number;
  /** Maximum value length in UTF-16 code units, forwarded to the native textarea; unset or invalid means no maximum.
   * @default undefined */
  @property({ converter: lengthLimitConverter })
  get maxlength(): number | undefined {
    return this._maxlength;
  }
  set maxlength(next: number | undefined) {
    const previous = this._maxlength;
    this._maxlength = normalizeLengthLimit(next);
    if (this._maxlength !== previous) this.revalidateConstraints();
    this.requestUpdate('maxlength', previous);
  }
  /** Native CSS `resize` behavior. `auto` grows to content and scrolls at a consumer-supplied
   *  `max-block-size`; leaving `auto` clears that mode's inline size/overflow state. An invalid
   *  runtime value falls back to `'both'`. */
  @property({ reflect: true, useDefault: true, converter: CODE_EDITOR_RESIZE })
  resize: LyraCodeEditorResize = 'both';
  /** Visual size on the library's one control ladder, shared with `<lr-textarea>`/`<lr-input>`/
   *  `<lr-select>`. Accepts both the canonical `'2xs'`–`'xl'` steps and Web Awesome's/Shoelace's
   *  `'small'`/`'medium'`/`'large'` spellings of `s`/`m`/`l`; the two render identically. Governs
   *  the gutter's and textarea's padding and font size, plus the editor frame's minimum block
   *  size. */
  @property({ reflect: true, converter: requiredSizeConverter }) size: LyraSize = 'm';
  /** Visual treatment of the editor frame, from the library's shared vocabulary and with the same meanings as
   *  `<lr-input>`'s `appearance`. Each value only swaps the private fill/border pair behind the
   *  public fill and border hooks. */
  @property({ reflect: true, converter: CODE_EDITOR_APPEARANCE }) appearance: LyraAppearance = 'outlined';
  private wrapValue: LyraCodeEditorWrap = 'off';
  /** Native textarea `wrap` mode: `soft` or `hard` (hard also wraps the submitted value); any other value becomes `off`.
   * @default 'off' */
  @property({ attribute: 'wrap', useDefault: true })
  get wrap(): LyraCodeEditorWrap {
    return this.wrapValue;
  }
  // oxlint-disable-next-line typescript/no-redundant-type-constituents -- any string is accepted and normalized to 'off'; the literal union documents the supported values in the signature.
  set wrap(next: LyraCodeEditorWrap | string | null) {
    const old = this.wrapValue;
    this.wrapValue = next === 'soft' || next === 'hard' ? next : 'off';
    this.syncSubmissionValue();
    this.requestUpdate('wrap', old);
  }
  @property({
    converter: {
      // Enumerated attribute: ASCII case-insensitive, and an unrecognized keyword keeps the default.
      fromAttribute: (value: string | null) => value === '' || value?.replace(/[A-Z]+/g, (letters) => letters.toLowerCase()) === 'true',
    },
    useDefault: true,
  })
  override spellcheck = false;
  /** Focuses the editor's textarea when it is first rendered, like the native `autofocus` attribute. */
  @property({ type: Boolean }) override autofocus = false;
  /** Native `title` tooltip text forwarded to the textarea; empty omits it. */
  @property({ converter: declaredDefaultConverter('') }) override title = '';
  @property({ converter: declaredDefaultConverter('off') }) override autocapitalize = 'off';
  @property({ converter: declaredDefaultConverter('') }) autocomplete = '';
  @property({ attribute: 'inputmode', converter: declaredDefaultConverter('') }) override inputMode = '';
  @property({ attribute: 'enterkeyhint', converter: declaredDefaultConverter('') }) override enterKeyHint = '';
  private readonly autocorrectState = new AutocorrectState(this, false);
  /** Native `autocorrect` toggle forwarded to the textarea as `on`/`off`; the attribute accepts `on`/`off`.
   *  Removing the attribute or writing `null` restores the `false` default.
   * @default false */
  @property({
    converter: {
      // Absence restores this editor's own `false` default rather than the shared `on` default.
      fromAttribute: (value: string | null) => value !== null && normalizeAutocorrect(value),
      toAttribute: autocorrectConverter.toAttribute,
    },
    useDefault: true,
  })
  override get autocorrect(): boolean {
    return this.autocorrectState.value;
  }
  override set autocorrect(next: boolean | string | null) {
    this.autocorrectState.set(next ?? false);
  }
  /** Lowercase alias of `inputMode`: the native virtual-keyboard hint forwarded to the textarea; empty omits it. */
  declare inputmode: string;
  declare enterkeyhint: string;
  /** An empty aria-label attribute clears the name. Whitespace alone uses the visible label or localized editor name. */
  @property({ attribute: 'aria-label', converter: declaredDefaultConverter('') }) accessibleLabel = '';
  /** The shared interaction flag behind `:state(user-*)`: an edit, a blur, a report or a submission attempt. */
  private get touched(): boolean {
    return this.hasInteracted;
  }
  private readonly slotPresence = new SlotPresenceController(this);
  private get hasLabelSlot(): boolean { return this.slotPresence.has('label'); }
  @query('textarea') private textarea?: HTMLTextAreaElement;
  private readonly nativeText = new NativeTextSync();
  @query('[part="editor"]') private editor?: HTMLElement;
  @query('[part="gutter"]') private gutter?: HTMLElement;
  @query('.editor-caret-measure') private caretMeasure?: HTMLElement;
  @query('.editor-highlight') private highlightLayer?: HTMLElement;
  private themedHighlightLayer?: HTMLElement;
  private highlightRuntime?: CodeEditorHighlightRuntime;
  private highlighter: CodeEditorHighlighter | null = null;
  private highlightToken = 0;
  private highlightLoadFailed = false;
  private highlightFailedAt = 0;
  private loadHighlightRuntime = (): Promise<CodeEditorHighlightRuntime> => import('./code-editor-highlight.js');
  private highlightedMarkup: string | null = null;
  private highlightedFor?: { highlighter: CodeEditorHighlighter; value: string };
  private highlightThemeWatcher?: InstanceType<CodeEditorHighlightRuntime['ThemeWatcher']>;
  private highlightGeometryObserver?: OwnedResizeObserver;
  private readonly highlightGeometryFrame = new OwnedFrame(this);
  @state() private gutterWindowStart = 0;
  @state() private caretOffset = 0;
  private readonly description = new HostDescriptionController(this, () => this.textarea ?? null);
  /** Whether gutter rows carry measured wrapped positions the unwrapped template must replace. */
  private gutterRowsMeasured = false;
  private textGeometryObserver?: OwnedResizeObserver;
  private readonly textGeometryFrame = new OwnedFrame(this);
  private readonly scrollFrame = new OwnedFrame(this);
  private pendingAutoFit = false;
  private textareaStyle?: CSSStyleDeclaration;
  private logicalLineCount?: { value: string; count: number };
  private wrappedLineStarts?: { value: string; offsets: number[] };

  /** Declared so the element keeps its public zero-argument constructor; a native submit's
   *  `invalid` marks the field interacted through the shared form-associated base. */
  constructor() {
    super();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.observeTextGeometry();
    if (this.hasUpdated && !this.highlighter) this.requestHighlighter();
    // A shown layer re-arms its geometry observer, which disconnection released.
    else if (this.highlightedMarkup !== null) this.requestUpdate();
  }

  override disconnectedCallback(): void {
    this.textareaStyle = undefined;
    this.fittedInputValue = undefined;
    this.pendingAutoFit = false;
    this.textGeometryFrame.cancel();
    this.highlightGeometryFrame.cancel();
    this.scrollFrame.cancel();
    this.textGeometryObserver?.disconnect();
    this.textGeometryObserver = undefined;
    this.highlightGeometryObserver?.disconnect();
    this.highlightGeometryObserver = undefined;
    // A move or adoption can land under another palette; the layer re-resolves on reconnection.
    this.themedHighlightLayer = undefined;
    // Supersedes a pending grammar load; a resolved highlighter is kept for reconnection.
    this.highlightToken++;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    this.textareaStyle = undefined;
    this.pendingAutoFit = false;
    this.textGeometryFrame.cancel();
    this.highlightGeometryFrame.cancel();
    this.scrollFrame.cancel();
    super.adoptedCallback();
    this.description.adopted();
    this.textGeometryObserver?.disconnect();
    this.textGeometryObserver = undefined;
    if (this.isConnected && this.hasUpdated) this.observeTextGeometry();
  }

  protected override interactionChanged(): void {
    super.interactionChanged();
    this.requestUpdate();
  }

  /** Declared here (not only inherited) so the documented form-reset member stays on this element's
   *  public surface; the shared reset also clears the interaction flag behind `:state(user-*)`. */
  override formResetCallback(): void {
    this.nativeText.invalidate();
    super.formResetCallback();
  }

  /** The normalized live value. Native textarea line endings are always LF; the host, form state,
   * gutter and selection APIs use that same representation. */
  override get value(): string {
    return super.value;
  }
  override set value(next: string | null) {
    super.value = this.normalizeLineEndings(next);
  }
  override get defaultValue(): string {
    return super.defaultValue;
  }
  override set defaultValue(next: string | null) {
    // `null` is the removed-attribute signal; normalizing it to '' would re-add `value=""`.
    super.defaultValue = next == null ? null : this.normalizeLineEndings(next);
  }
  /** One form-value write per change: the submitted entry follows `wrap`, the restore state stays the live value. */
  protected override commitFormValue(value: string): void {
    this.internals.setFormValue(this.submissionValue(value), value);
  }
  private normalizeLineEndings(value: string | null | undefined): string {
    return String(value ?? '').replace(/\r\n?/g, '\n');
  }
  /** Uses the owner realm's native textarea serializer for `wrap="hard"`; the live value and
   * restoration state remain unwrapped, exactly like a native textarea's IDL value. The measuring
   * form sits in a shadow tree, so that its `formdata` event stays out of the page. */
  private submissionValue(value = this.value): string {
    if (this.wrap !== 'hard') return value;
    const view = this.ownerDocument?.defaultView;
    if (!view?.FormData) return value;
    const form = this.ownerDocument.createElement('form');
    const textarea = this.ownerDocument.createElement('textarea');
    textarea.name = 'value';
    textarea.wrap = 'hard';
    textarea.cols = this.cols;
    textarea.value = value;
    form.append(textarea);
    const host = this.ownerDocument.createElement('div');
    host.attachShadow({ mode: 'open' }).append(form);
    if (this.isConnected) this.ownerDocument.body?.append(host);
    try {
      const serialized = new view.FormData(form).get('value');
      return typeof serialized === 'string' ? serialized : value;
    } catch {
      return value;
    } finally {
      // Whoever still holds the host must not reach the text through its open shadow root.
      form.remove();
      host.remove();
    }
  }
  private syncSubmissionValue(): void {
    if (!this.internals) return;
    this.commitFormValue(this.value);
  }
  /** Direct access to the owned native textarea. */
  get input(): HTMLTextAreaElement | null {
    return this.textarea ?? null;
  }
  override click(): void {
    if (!isLiveDisabled(this) && !deferClick(this)) this.textarea?.click();
  }
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!isLiveDisabled(this)) this.textarea?.focus(options);
  }
  override blur(): void {
    this.textarea?.blur();
  }
  select(): void {
    this.textarea?.select();
    this.syncCaretOffset();
  }
  get selectionStart(): number | null {
    return this.textarea?.selectionStart ?? null;
  }
  set selectionStart(value: number | null) {
    if (this.textarea) {
      this.textarea.selectionStart = value ?? 0;
      this.syncCaretOffset();
    }
  }
  get selectionEnd(): number | null {
    return this.textarea?.selectionEnd ?? null;
  }
  set selectionEnd(value: number | null) {
    if (this.textarea) {
      this.textarea.selectionEnd = value ?? 0;
      this.syncCaretOffset();
    }
  }
  get selectionDirection(): 'forward' | 'backward' | 'none' | null {
    return this.textarea?.selectionDirection ?? null;
  }
  set selectionDirection(value: 'forward' | 'backward' | 'none' | null) {
    if (this.textarea) {
      this.textarea.selectionDirection = value ?? 'none';
      this.syncCaretOffset();
    }
  }
  setSelectionRange(
    start: number,
    end: number,
    direction?: 'forward' | 'backward' | 'none',
  ): void {
    this.textarea?.setSelectionRange(start, end, direction);
    this.syncCaretOffset();
  }
  setRangeText(
    replacement: string,
    start?: number,
    end?: number,
    selectionMode?: SelectionMode,
  ): void {
    const textarea = this.textarea;
    if (!textarea) return;
    setNativeRangeText(textarea, replacement, start, end, selectionMode);
    this.value = textarea.value;
    this.syncCaretOffset();
    this.fitToContent();
    this.fittedInputValue = this.value;
  }
  /** Reads or sets the editor frame's physical scroll offsets. The private native textarea is
   * deliberately sized to its matching text measurement layer, so it never owns a competing scroll
   * range that could desynchronize the line-number gutter or a programmatic scroll, unless a consumer
   * `max-block-size` on the `textarea` part caps `resize="auto"` growth: that range then scrolls
   * inside the textarea and this method does not reach it. */
  scrollPosition(position?: {
    top?: number | undefined;
    left?: number | undefined;
  }): { top: number; left: number } | undefined {
    const editor = this.editor;
    if (!editor) return undefined;
    if (position === undefined)
      return { top: editor.scrollTop, left: editor.scrollLeft };
    if (position.top !== undefined) {
      editor.scrollTop = finiteNumber(position.top, editor.scrollTop);
    }
    if (position.left !== undefined) {
      editor.scrollLeft = finiteNumber(position.left, editor.scrollLeft);
    }
    this.syncGutterInlinePosition();
    return undefined;
  }
  private fittedInputValue?: string;
  /** The native textarea turns read-only on the next render; an edit before that is undone. */
  private refusesEdit(event: Event): boolean {
    if (!isLiveDisabled(this) && !this.readonly) return false;
    event.stopPropagation();
    const textarea = event.target as HTMLTextAreaElement;
    if (textarea.value !== this.value) textarea.value = this.value;
    return true;
  }
  private onInput = (event: InputEvent): void => {
    if (this.refusesEdit(event)) return;
    this.value = (event.target as HTMLTextAreaElement).value;
    this.syncCaretOffset();
    this.fitToContent();
    this.fittedInputValue = this.value;
    // Snapshot before relaying, so a native listener's rewrite never reaches the library event.
    const value = this.value;
    relayNativeEvent(this, event);
    this.emit('lr-input', { value });
  };
  private onChange = (event: Event): void => {
    if (this.refusesEdit(event)) return;
    this.value = (event.target as HTMLTextAreaElement).value;
    const value = this.value;
    relayNativeEvent(this, event);
    this.emit('lr-change', { value });
  };
  private onFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    if (this.highlightLoadFailed) this.requestHighlighter();
    const textarea = event.target;
    // Native focus dispatch may restore the selection only after its listeners return.
    queueMicrotask(() => {
      if (this.isConnected && this.textarea === textarea && shadowFocusTarget(this) === textarea)
        this.syncCaretOffset();
    });
    relayNativeEvent(this, event);
  };
  // A native blur caused by disabling the field does not count as a user interaction.
  private onBlur = (event: FocusEvent): void => {
    if (!isLiveDisabled(this)) this.setInteracted(true);
    this.tabBypassArmed = false;
    relayNativeEvent(this, event);
  };
  private tabBypassArmed = false;
  private onKeyDown = (event: KeyboardEvent): void => {
    if (isLiveDisabled(this) || isHandledOrComposingKey(event)) return;
    // Alt/Ctrl/Meta chords (Ctrl+Tab, Alt+Tab, ...) belong to the browser or the system.
    const chord = event.altKey || event.ctrlKey || event.metaKey;
    if (event.key === 'Escape' && !chord) {
      this.tabBypassArmed = true;
      return;
    }
    if (event.key === 'Tab') {
      if (event.shiftKey || chord) return;
      if (this.tabBypassArmed) {
        this.tabBypassArmed = false;
        return;
      }
      const view = this.ownerDocument.defaultView;
      if (this.readonly || !view) return;
      event.preventDefault();
      this.indentSelection(event.target as HTMLTextAreaElement, view);
      return;
    }
    this.tabBypassArmed = false;
  };
  /** Tab inserts an indent at a caret or indents the selected lines and preserves the selection. */
  private indentSelection(target: HTMLTextAreaElement, view: Window): void {
    const indent = ' '.repeat(this.indentWidth(target, view));
    const { value, selectionStart: start, selectionEnd: end, selectionDirection } = target;
    const limit = this.maxlength;
    const room = limit === undefined ? Number.POSITIVE_INFINITY : Math.max(0, limit - value.length);
    let from = start;
    let replacement = indent.slice(0, room);
    let selectionAfter: [number, number] | undefined;
    if (start !== end) {
      from = start === 0 ? 0 : value.lastIndexOf('\n', start - 1) + 1;
      const selected = value.slice(from, end);
      const lines = selected.endsWith('\n') ? selected.slice(0, -1) : selected;
      replacement = indent + lines.replaceAll('\n', '\n' + indent) + selected.slice(lines.length);
      const growth = replacement.length - selected.length;
      if (growth > room) return;
      selectionAfter = [start === from ? start : start + indent.length, end + growth];
    }
    if (!replacement) return;
    target.setSelectionRange(from, end, selectionDirection);
    // Native editing commands participate in the textarea's undo history.
    if (shadowFocusTarget(this) !== target || !target.ownerDocument.execCommand?.('insertText', false, replacement)) {
      target.setRangeText(replacement, from, end, 'end');
      this.value = target.value;
      // Snapshot before relaying, so a native listener's rewrite never reaches the library event.
      const emitted = this.value;
      dispatchNativeInputEvent(this, { data: replacement, inputType: 'insertText' });
      this.emit('lr-input', { value: emitted });
    }
    if (selectionAfter) target.setSelectionRange(...selectionAfter, selectionDirection);
    this.syncCaretOffset();
  }
  private onCaretChange = (): void => {
    this.syncCaretOffset();
  };
  private syncCaretOffset(): void {
    const textarea = this.textarea;
    if (!textarea) return;
    const next = finiteInteger(textarea.selectionEnd, 0, 0, this.value.length);
    if (next === this.caretOffset) {
      this.scrollCaretIntoView();
      return;
    }
    this.caretOffset = next;
  }
  private readCaretScrollDelta(): { left: number; top: number } | null {
    const editor = this.editor;
    const marker = this.caretMeasure;
    if (!editor || !marker) return null;
    const frame = editor.getBoundingClientRect();
    let caret = marker.getBoundingClientRect();
    let text = marker.nextSibling;
    while (text && (text.nodeType !== 3 || !text.textContent)) text = text.nextSibling;
    if (text) {
      // Text ranges follow bidi caret placement and font metrics, unlike a neutral inline anchor.
      const range = this.ownerDocument.createRange();
      range.setStart(text, 0);
      // A selected line break has caret geometry even where its collapsed range has no box.
      if (text.textContent?.startsWith('\n')) range.setEnd(text, 1);
      else range.collapse(true);
      const measured = range.getBoundingClientRect();
      if (measured.height > 0) caret = measured;
    }
    const gutterWidth = this.gutter?.getBoundingClientRect().width ?? 0;
    const viewportLeft = frame.left + editor.clientLeft;
    const viewportTop = frame.top + editor.clientTop;
    const rtl = isRtl(editor);
    const textLeft = viewportLeft + (rtl ? 0 : gutterWidth);
    const textRight = viewportLeft + editor.clientWidth - (rtl ? gutterWidth : 0);
    const viewportBottom = viewportTop + editor.clientHeight;
    const left =
      caret.left < textLeft
        ? caret.left - textLeft
        : caret.right > textRight
        ? caret.right - textRight
        : 0;
    const top =
      caret.top < viewportTop
        ? caret.top - viewportTop
        : caret.bottom > viewportBottom
        ? caret.bottom - viewportBottom
        : 0;
    return left === 0 && top === 0 ? null : { left: finiteNumber(left, 0), top: finiteNumber(top, 0) };
  }
  private applyCaretScrollDelta(delta: { left: number; top: number }): void {
    this.editor?.scrollBy(delta);
    this.syncGutterInlinePosition();
  }
  private scrollCaretIntoView(): void {
    const delta = this.readCaretScrollDelta();
    if (delta) this.applyCaretScrollDelta(delta);
  }
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (
      !this.hasUpdated ||
      changed.has('syntaxHighlighting') ||
      changed.has('language') ||
      changed.has('languages') ||
      changed.has('languageLoaders') ||
      (this.highlightLoadFailed && changed.has('value') && performance.now() - this.highlightFailedAt >= HIGHLIGHT_RETRY_MS)
    ) {
      this.requestHighlighter();
    }
    // Tokenized in the same update as the edit, so the layer never trails the native text.
    const highlighter = this.syntaxHighlighting ? this.highlighter : null;
    const runtime = this.highlightRuntime;
    if (!highlighter || !runtime) {
      this.highlightedMarkup = null;
      this.highlightedFor = undefined;
    } else if (this.highlightedFor?.highlighter !== highlighter || this.highlightedFor.value !== this.value) {
      this.highlightedMarkup = runtime.highlightCodeEditorSource(highlighter, this.value, this.ownerDocument);
      this.highlightedFor = { highlighter, value: this.value };
    }
  }
  /** Resolves a highlighter for the current language, superseding any pending request. */
  private requestHighlighter(): void {
    const token = ++this.highlightToken;
    this.highlighter = null;
    this.highlightLoadFailed = false;
    const language = this.language;
    if (!this.syntaxHighlighting || typeof language !== 'string' || !language.trim() || !this.isConnected) return;
    const { languages, languageLoaders } = this;
    const current = (): boolean => token === this.highlightToken && this.isConnected;
    void this.loadHighlightRuntime()
      .then((runtime) => {
        this.highlightRuntime = runtime;
        return current() ? runtime.acquireCodeEditorHighlighter(languages, languageLoaders, language, current) : undefined;
      })
      .then(
        (highlighter) => highlighter,
        () => null,
      )
      .then((highlighter) => {
        if (!current()) return;
        if (highlighter) {
          this.highlighter = highlighter;
          this.requestUpdate();
          return;
        }
        // No code, no optional package or no grammar: the loaders keep no failure. Tried again on the
        // next focus or reconnect, and with later edits, but not on every keystroke.
        this.highlightLoadFailed = true;
        this.highlightFailedAt = performance.now();
      });
  }
  /** Places the highlight layer on the textarea's client box and scroll offset. The textarea can own
   *  a scroll range (capped auto-grow) or a user-resized box, so its geometry is read, not assumed. */
  private syncHighlightLayer(): void {
    const layer = this.highlightLayer;
    const textarea = this.textarea;
    if (!layer || !textarea) return;
    const geometry = {
      left: textarea.offsetLeft,
      top: textarea.offsetTop,
      width: textarea.clientWidth,
      height: textarea.clientHeight,
      scrollTop: textarea.scrollTop,
      scrollLeft: textarea.scrollLeft,
    };
    layer.style.left = `${finiteNumber(geometry.left, 0)}px`;
    layer.style.top = `${finiteNumber(geometry.top, 0)}px`;
    layer.style.width = `${finiteNumber(geometry.width, 0)}px`;
    layer.style.height = `${finiteNumber(geometry.height, 0)}px`;
    layer.scrollTop = geometry.scrollTop;
    layer.scrollLeft = geometry.scrollLeft;
  }
  private onTextareaScroll = (): void => {
    this.syncHighlightLayer();
  };
  /** Written on the layer rather than through a reactive property: the palette is read after
   *  render, and a token color switch needs no re-render. */
  private refreshHighlightTheme(): void {
    const runtime = this.highlightRuntime;
    const layer = this.highlightLayer;
    if (!runtime || !layer) return;
    if (runtime.resolveIsDarkTheme(this)) layer.setAttribute('data-dark-theme', 'true');
    else layer.removeAttribute('data-dark-theme');
  }
  private updateHighlightLayer(): void {
    const layer = this.highlightLayer;
    const textarea = this.textarea;
    if (!layer || !textarea) {
      this.themedHighlightLayer = undefined;
      this.highlightGeometryObserver?.disconnect();
      this.highlightGeometryObserver = undefined;
      const watcher = this.highlightThemeWatcher;
      if (watcher) {
        this.highlightThemeWatcher = undefined;
        watcher.hostDisconnected();
        this.removeController(watcher);
      }
      return;
    }
    // A detached update cannot arm observers or read a palette; reconnection repeats this step.
    if (!this.isConnected) return;
    const runtime = this.highlightRuntime;
    if (runtime && !this.highlightThemeWatcher) {
      this.highlightThemeWatcher = new runtime.ThemeWatcher(this, () => this.refreshHighlightTheme());
    }
    if (this.themedHighlightLayer !== layer) {
      this.themedHighlightLayer = layer;
      this.refreshHighlightTheme();
    }
    if (!this.highlightGeometryObserver) {
      const observer = new OwnedResizeObserver(this, () => {
        if (!this.highlightGeometryFrame.pending) {
          this.highlightGeometryFrame.schedule(() => this.syncHighlightLayer());
        }
      });
      this.highlightGeometryObserver = observer;
      observer.observe(textarea, { box: 'border-box' });
    }
    this.syncHighlightLayer();
  }
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.textarea && this.textarea.value !== this.value)
      this.textarea.value = this.value;
    this.nativeText.rendered(this.textarea, this.value);
    if (
      changed.has('required') ||
      changed.has('value') ||
      changed.has('minlength') ||
      changed.has('maxlength') ||
      changed.has('readonly')
    ) {
      this.updateValidity();
    }
    this.toggleAttribute(
      'data-invalid',
      !isBarredFromValidation(this, this.internals) && this.touched && !this.internals.validity.valid,
    );
    if (changed.has('wrap') || changed.has('cols')) this.syncSubmissionValue();
    const needsFit =
      changed.has('resize') ||
      changed.has('rows') ||
      changed.has('cols') ||
      (changed.has('value') && this.fittedInputValue !== this.value);
    this.fittedInputValue = undefined;
    if (needsFit) this.fitToContent();
    this.observeTextGeometry();
    // Batch all geometry reads ahead of style and scroll writes so one update causes one layout pass.
    // On an initial single-line empty mount, defer gutter height measurement to the already-attached
    // ResizeObserver instead of forcing synchronous layout on every mount.
    const skipInitialEmptyGutter = !this.hasMeasuredGutter && this.value === '' && !this.wrapsText;
    // A caret move changes no text and no size; the observers follow the sizes.
    const caretOnly = this.hasMeasuredGutter && changed.size === 1 && changed.has('caretOffset');
    const gutterPlan = skipInitialEmptyGutter || caretOnly ? null : this.readGutterGeometry();
    if (gutterPlan) this.hasMeasuredGutter = true;
    const isFocused = Boolean(this.textarea) && shadowFocusTarget(this) === this.textarea;
    const caretDelta = isFocused && (changed.has('caretOffset') || changed.has('value'))
      ? this.readCaretScrollDelta()
      : null;
    const scrollLeft = !caretDelta && this.editor ? finiteNumber(this.editor.scrollLeft, 0) : undefined;
    if (gutterPlan) this.applyGutterGeometry(gutterPlan);
    if (caretDelta) this.applyCaretScrollDelta(caretDelta);
    else if (scrollLeft !== undefined && this.gutter) {
      this.gutter.style.setProperty('--_lr-code-editor-gutter-scroll-translation', `${scrollLeft}px`);
    }
    this.updateHighlightLayer();
  }
  /** Recomputes validity and its custom states at the write, like a native constraint attribute. */
  private revalidateConstraints(): void {
    this.updateValidity();
    this.syncValidityStates();
  }
  protected override updateValidity(): void {
    // Every value write ends here, so a native read or edit later in the same task sees it.
    if (this.textarea) this.nativeText.write(this.textarea, this.value);
    if (isBarredFromValidation(this, this.internals)) {
      this[SET_ANCHORED_VALIDITY]({});
      return;
    }
    if (this.required && this.value === '') {
      this[SET_ANCHORED_VALIDITY](
        { valueMissing: true },
        () => this.localize('fieldRequired'),
      );
      return;
    }
    // The host's own limits, never the rendered textarea's: those attributes trail a limit write
    // by one render, while these flags already cover every value the native ones could report.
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
  private countLines(): number {
    if (this.withoutLineNumbers) return 0;
    if (this.wrapsText) return this.lineStarts().length;
    if (this.logicalLineCount?.value !== this.value) {
      this.logicalLineCount = { value: this.value, count: countLines(this.value) };
    }
    return this.logicalLineCount.count;
  }
  private syncGutterInlinePosition(): void {
    const editor = this.editor;
    const gutter = this.gutter;
    if (!editor || !gutter) return;
    gutter.style.setProperty(
      '--_lr-code-editor-gutter-scroll-translation',
      `${finiteNumber(editor.scrollLeft, 0)}px`,
    );
  }
  private get wrapsText(): boolean {
    return this.wrap === 'soft' || this.wrap === 'hard';
  }

  private lineStarts(): number[] {
    if (this.wrappedLineStarts?.value === this.value) return this.wrappedLineStarts.offsets;
    const offsets = [0];
    for (let index = 0; index < this.value.length; index++) {
      if (this.value.charCodeAt(index) === 10) offsets.push(index + 1);
    }
    this.wrappedLineStarts = { value: this.value, offsets };
    return offsets;
  }

  /** Measures logical line starts without creating one DOM node per source line. The text-node list,
   * the Range and the first row's top are read once, then reused for every offset of one pass. */
  private lineOffsetMeasurer(): (offset: number) => number {
    const measure = this.renderRoot.querySelector<HTMLElement>('.editor-measure');
    if (!measure) return () => 0;
    // Text nodes only, whose textContent is never null.
    const nodes = Array.from(measure.childNodes).filter((node) => node.nodeType === 3);
    const first = nodes.find((node) => node.textContent!.length > 0);
    if (!first) return () => 0;
    const range = this.ownerDocument.createRange();
    range.setStart(first, 0);
    range.setEnd(first, 1);
    const firstTop = range.getBoundingClientRect().top;
    return (offset) => {
      let remaining = offset;
      for (const node of nodes) {
        const length = node.textContent!.length;
        if (remaining < length) {
          range.setStart(node, remaining);
          range.setEnd(node, remaining + 1);
          return range.getBoundingClientRect().top - firstTop;
        }
        remaining -= length;
      }
      return 0;
    };
  }

  private readGutterGeometry(): {
    readonly lines: NodeListOf<HTMLElement>;
    readonly start: number;
    readonly positions: number[] | undefined;
    readonly height: number | undefined;
  } | null {
    if (this.withoutLineNumbers) return null;
    const lines = this.renderRoot.querySelectorAll<HTMLElement>('.gutter-line');
    const start = Math.min(this.gutterWindowStart, Math.max(0, this.countLines() - 1));
    const offsets = this.wrapsText ? this.lineStarts() : undefined;
    // Finish geometry reads before writing any row styles, keeping layout work in one phase.
    const measureOffset = offsets ? this.lineOffsetMeasurer() : undefined;
    const positions = offsets
      ? Array.from(lines, (_line, index) => measureOffset!(offsets[start + index] ?? 0))
      : undefined;
    const height = this.renderRoot.querySelector<HTMLElement>('.editor-measure')?.getBoundingClientRect().height;
    return { lines, start, positions, height };
  }

  private applyGutterGeometry(plan: {
    readonly lines: NodeListOf<HTMLElement>;
    readonly start: number;
    readonly positions: number[] | undefined;
    readonly height: number | undefined;
  }): void {
    if (plan.height !== undefined) this.gutter?.style.setProperty('block-size', `${plan.height}px`);
    // Unwrapped rows already carry their template position; rewrite them only to replace the
    // measured offsets a wrapped pass left behind, which the template's unchanged binding keeps.
    if (!plan.positions && !this.gutterRowsMeasured) return;
    this.gutterRowsMeasured = Boolean(plan.positions);
    plan.lines.forEach((line, index) => {
      line.style.insetBlockStart = plan.positions
        ? `${plan.positions[index]}px`
        : gutterLineOffset(plan.start + index);
    });
  }

  private observeTextGeometry(): void {
    if ((this.withoutLineNumbers && this.resize !== 'auto') || !this.isConnected) {
      this.pendingAutoFit = false;
      this.textGeometryFrame.cancel();
      this.textGeometryObserver?.disconnect();
      this.textGeometryObserver = undefined;
      return;
    }
    if (this.textGeometryObserver) return;
    const measure = this.renderRoot.querySelector<HTMLElement>('.editor-measure');
    if (!measure) return;
    let observedInlineSize: number | undefined;
    let observedBlockSize: number | undefined;
    const observer = new OwnedResizeObserver(this, entries => {
      const entry = entries.at(-1);
      const inlineSize = readInlineSize(entry);
      const blockSize = entry?.borderBoxSize?.[0]?.blockSize;
      if (inlineSize !== undefined && (inlineSize !== observedInlineSize || blockSize !== observedBlockSize)) {
        observedInlineSize = inlineSize;
        observedBlockSize = blockSize;
        if (this.resize === 'auto') this.pendingAutoFit = true;
      }
      if (!this.textGeometryFrame.pending) {
        this.textGeometryFrame.schedule(() => this.flushTextGeometryResize());
      }
    });
    this.textGeometryObserver = observer;
    // Padding changes can resize the text track without changing its content box.
    observer.observe(measure, { box: 'border-box' });
  }

  /** Runs coalesced resize geometry reads in one phase before writing gutter/textarea styles. */
  private flushTextGeometryResize(): void {
    const runAutoFit = this.pendingAutoFit && this.resize === 'auto';
    this.pendingAutoFit = false;
    if (runAutoFit && this.textarea && this.textarea.value !== '') {
      const textarea = this.textarea;
      const computed = this.ownerDocument.defaultView?.getComputedStyle(textarea);
      const border = computed
        ? Number.parseFloat(computed.borderBlockStartWidth) + Number.parseFloat(computed.borderBlockEndWidth)
        : 0;
      textarea.style.blockSize = 'auto';
      textarea.style.overflowY = 'hidden';
      // Read textarea height, scroll window, and gutter geometry together in one layout pass.
      const contentBlockSize = computed ? textarea.scrollHeight + (Number.isFinite(border) ? border : 0) : undefined;
      const scrollState = !this.withoutLineNumbers ? this.readEditorScrollState() : null;
      const gutterPlan = !this.withoutLineNumbers ? this.readGutterGeometry() : null;
      if (contentBlockSize !== undefined) {
        textarea.style.blockSize = `${contentBlockSize}px`;
        if (computed && computed.maxBlockSize !== 'none') {
          textarea.style.overflowY = textarea.scrollHeight > textarea.clientHeight ? 'auto' : 'hidden';
        }
      }
      if (scrollState) this.applyEditorScrollState(scrollState);
      if (gutterPlan) this.applyGutterGeometry(gutterPlan);
      return;
    }
    if (runAutoFit) this.fitToContent();
    if (this.withoutLineNumbers) return;
    const scrollState = this.readEditorScrollState();
    const gutterPlan = this.readGutterGeometry();
    if (scrollState) this.applyEditorScrollState(scrollState);
    if (gutterPlan) this.applyGutterGeometry(gutterPlan);
  }

  private readEditorScrollState(): { readonly scrollLeft: number; readonly nextWindowStart: number | undefined } | null {
    const editor = this.editor;
    if (!editor) return null;
    const scrollLeft = finiteNumber(editor.scrollLeft, 0);
    if (this.withoutLineNumbers || !this.textarea) {
      return { scrollLeft, nextWindowStart: undefined };
    }
    this.textareaStyle ??= this.ownerDocument.defaultView?.getComputedStyle(this.textarea);
    // The line offsets start at the text, after the block-start padding.
    const paddingStart = Number.parseFloat(this.textareaStyle?.paddingBlockStart ?? '');
    const scrollTop = Math.max(0, editor.scrollTop - finiteNumber(paddingStart, 0));
    let firstVisible: number;
    if (this.wrapsText) {
      const offsets = this.lineStarts();
      const measureOffset = this.lineOffsetMeasurer();
      let low = 0;
      let high = offsets.length - 1;
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (measureOffset(offsets[middle]!) <= scrollTop) low = middle;
        else high = middle - 1;
      }
      firstVisible = low;
    } else {
      const lineHeight = Number.parseFloat(this.textareaStyle?.lineHeight ?? '');
      if (!Number.isFinite(lineHeight) || lineHeight <= 0) {
        return { scrollLeft, nextWindowStart: undefined };
      }
      firstVisible = Math.floor(scrollTop / lineHeight);
    }
    return { scrollLeft, nextWindowStart: Math.max(0, firstVisible - 20) };
  }

  private applyEditorScrollState(state: { readonly scrollLeft: number; readonly nextWindowStart: number | undefined }): void {
    if (this.gutter) {
      const nextTranslation = `${state.scrollLeft}px`;
      if (this.gutter.style.getPropertyValue('--_lr-code-editor-gutter-scroll-translation') !== nextTranslation) {
        this.gutter.style.setProperty('--_lr-code-editor-gutter-scroll-translation', nextTranslation);
      }
    }
    if (state.nextWindowStart !== undefined && state.nextWindowStart !== this.gutterWindowStart) {
      this.gutterWindowStart = state.nextWindowStart;
    }
  }

  private onEditorScroll = (): void => {
    if (!this.scrollFrame.pending) {
      this.scrollFrame.schedule(() => {
        const state = this.readEditorScrollState();
        if (state) this.applyEditorScrollState(state);
      });
    }
  };
  private gutterRows(lineCount: number): TemplateResult {
    const start = Math.min(this.gutterWindowStart, Math.max(0, lineCount - 1));
    const end = Math.min(lineCount, start + 200);
    const hasDiagnostics = this.diagnosticsByLine.size > 0;
    const rows = Array.from({ length: end - start }, (_value, offset) => {
      const index = start + offset;
      const diag = hasDiagnostics ? this.diagnosticsByLine.get(index + 1) : undefined;
      return html`<span
        class="gutter-line"
        data-diagnostic=${diag?.severity ?? nothing}
        style=${styleMap({ insetBlockStart: gutterLineOffset(index) })}
        >${diag
          ? html`<span
              part=${diag.severity === 'error'
                ? 'diagnostic-marker diagnostic-marker-error'
                : diag.severity === 'warning'
                  ? 'diagnostic-marker diagnostic-marker-warning'
                  : 'diagnostic-marker diagnostic-marker-info'}
              data-severity=${diag.severity}
              title=${diag.tooltip}
              aria-hidden="true"
            ></span>`
          : nothing}${index + 1}</span
      >`;
    });
    return html`<span class="gutter-measure">${lineCount}</span
      ><span
        class="gutter-window"
        style=${styleMap({
          blockSize: `calc(var(--_lr-code-editor-line-height) * ${lineCount}em)`,
        })}
        >${rows}</span
      >`;
  }

  /** @internal */
  [SERVER_TEXTAREA_TEXT](): string {
    return this.value;
  }

  private renderDiagnostics(): TemplateResult | typeof nothing {
    if (this._diagnostics.length === 0) return nothing;
    const format = getNumberFormat(this.effectiveLocale);
    const visible = this._diagnostics.slice(0, MAX_RENDERED_DIAGNOSTICS);
    return html`<ul id="code-editor-diagnostics" part="diagnostics">
      ${visible.map(
        (entry) => html`<li
          part=${entry.severity === 'error'
            ? 'diagnostic diagnostic-error'
            : entry.severity === 'warning'
              ? 'diagnostic diagnostic-warning'
              : 'diagnostic diagnostic-info'}
          data-line=${entry.line}
          data-severity=${entry.severity}
        ><span class="diagnostic-icon" aria-hidden="true">${diagnosticGlyph(entry.severity)}</span><span
          part="diagnostic-line"
          >${format.format(entry.line)}</span
        ><span class="sr-only">${entry.severity === 'error'
          ? this.localize('statusError')
          : entry.severity === 'warning'
            ? this.localize('schemaViewerIssueWarning')
            : this.localize('schemaViewerIssueInfo')}</span><span part="diagnostic-message">${entry.message}</span></li>`,
      )}
      ${this._diagnostics.length > MAX_RENDERED_DIAGNOSTICS
        ? html`<li part="diagnostics-limit">${this.localize('schemaViewerIssueLimit', undefined, {
            count: format.format(MAX_RENDERED_DIAGNOSTICS),
          })}</li>`
        : nothing}
    </ul>`;
  }
  private fitToContent(): void {
    const textarea = this.textarea;
    if (!textarea) return;
    if (this.resize !== 'auto') {
      textarea.style.blockSize = '';
      textarea.style.overflowY = '';
      return;
    }
    textarea.style.blockSize = 'auto';
    textarea.style.overflowY = 'hidden';
    // An empty textarea's scrollHeight can include its wrapped placeholder; keep `rows` sizing.
    if (textarea.value === '') return;
    const computed = this.ownerDocument.defaultView?.getComputedStyle(textarea);
    if (!computed) return;
    const border =
      Number.parseFloat(computed.borderBlockStartWidth) +
      Number.parseFloat(computed.borderBlockEndWidth);
    const contentBlockSize =
      textarea.scrollHeight + (Number.isFinite(border) ? border : 0);
    // Keep max-block-size in CSS's hands: getComputedStyle() deliberately preserves percentages
    // (and may preserve calc expressions), so parsing its text would turn 50% into 50px. Writing
    // the desired size lets layout resolve every supported unit against the right containing block.
    textarea.style.blockSize = `${contentBlockSize}px`;
    if (computed.maxBlockSize !== 'none') {
      textarea.style.overflowY =
        textarea.scrollHeight > textarea.clientHeight ? 'auto' : 'hidden';
    }
  }
  override render(): TemplateResult {
    const lineCount = this.countLines();
    const highlightedMarkup = this.highlightedMarkup;
    // Write the token, not `tab-size` itself: the stylesheet resolves the public token before its
    // private default, so an untouched `tabSize` leaves an inherited or host-level override in
    // charge instead of being overwritten by an inline declaration on every update.
    const textareaStyle = {
      resize:
        this.resize === 'auto'
          ? 'none'
          : sanitizeCssResize(this.resize, 'both'),
    };
    const contentStyle = this.tabSizeAssigned
      ? { '--lr-code-editor-tab-size': String(this._tabSize) }
      : {};
    const hasLabel = this.hasLabelSlot || Boolean(normalizeLabel(this.label));
    const supporting = {
      presence: { has: (name: string) => name !== 'help-text' && this.slotPresence.has(name) },
      idPrefix: 'textarea',
      hint: this.hint,
      errorText: this.errorText,
    };
    const { hasHint, hasError, describedBy } = formControlSupportingState(supporting);
    const hasDiagnostics = this._diagnostics.length > 0;
    const textareaDescribedBy = [describedBy, hasDiagnostics ? 'code-editor-diagnostics' : ''].filter(Boolean).join(' ');
    const label = hostAriaLabel(this) ?? (hasLabel ? nothing : this.localize('codeEditorLabel'));
    const invalid =
      hasError ||
      // Read both live properties and ElementInternals.willValidate so platform barring agrees with data-invalid.
      (!isBarredFromValidation(this, this.internals) && this.touched && !this.internals.validity.valid);
    return html`<div part="form-control">
      <label part="label form-control-label" for="textarea" ?hidden=${!hasLabel}
        >${this.label}<slot
          name="label"
        ></slot
      ></label>
      <div
        part="editor"
        data-language=${this.language}
        @scroll=${this.onEditorScroll}
      >
        ${!this.withoutLineNumbers
          ? html`<div part="gutter" ?data-has-diagnostics=${hasDiagnostics} aria-hidden="true">${this.gutterRows(lineCount)}</div>`
          : nothing}
        <div
          class="editor-content"
          data-wrap=${this.wrap}
          ?data-highlighted=${highlightedMarkup !== null}
          style=${styleMap(contentStyle)}
        >
          <span class="editor-measure" data-wrap=${this.wrap} aria-hidden="true"
            >${this.value.slice(0, this.caretOffset)}<span
              class="editor-caret-measure"
            ></span
            >${this.value.slice(this.caretOffset)}​</span
          >${highlightedMarkup !== null
            ? html`<span
                class="editor-highlight"
                aria-hidden="true"
                data-wrap=${this.wrap}
                >${unsafeHTML(highlightedMarkup)}</span
              >`
            : nothing}
          <textarea
          id="textarea"
          part="textarea"
          .value=${live(this.value)}
          aria-label=${label}
          aria-describedby=${textareaDescribedBy || nothing}
          aria-invalid=${invalid ? 'true' : 'false'}
          placeholder=${this.placeholder}
          ?required=${this.required}
          ?readonly=${this.readonly}
          ?disabled=${this.effectiveDisabled}
          ?autofocus=${this.autofocus}
          title=${this.title || nothing}
          rows=${this.rows}
          cols=${this.cols}
          minlength=${this.minlength ?? nothing}
          maxlength=${this.maxlength ?? nothing}
          spellcheck=${this.spellcheck}
          autocapitalize=${this.autocapitalize}
          autocorrect=${this.autocorrect ? 'on' : 'off'}
          autocomplete=${this.autocomplete || nothing}
          inputmode=${this.inputMode || nothing}
          enterkeyhint=${this.enterKeyHint || nothing}
          wrap=${this.wrap}
          style=${styleMap(textareaStyle)}
          @scroll=${this.onTextareaScroll}
          @input=${this.onInput}
          @change=${this.onChange}
          @keydown=${this.onKeyDown}
          @keyup=${this.onCaretChange}
          @mouseup=${this.onCaretChange}
          @select=${this.onCaretChange}
          @focus=${this.onFocus}
          @blur=${this.onBlur}
          ></textarea>
        </div>
      </div>
      ${this.renderDiagnostics()}
      ${renderFormControlHintError({ ...supporting, hasHint, hasError })}
    </div>`;
  }
}

installNativeInputModeAliases(LyraCodeEditor.prototype);
declare global {
  interface HTMLElementTagNameMap {
    'lr-code-editor': LyraCodeEditor;
  }
}
