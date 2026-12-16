import { isRuntimeArray } from '../../../internal/object-guards.js';
import { shouldIgnoreActivationKey } from '../../../internal/list-navigation.js';
import type { LyraMessageKey } from '../../../internal/localization-types.js';
import { emitValueEvents } from '../../../internal/value-events.js';
import { installFormControlLabelSupport } from '../../../internal/form-control-labels.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { formControlSupportingState } from '../../../internal/form-control-template.js';
import { formatFileSize } from '../../../internal/bytes.js';
import { FormControlController, reflectFormName } from '../../../internal/form-control-controller.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state, query } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { LyraFormControlElement } from '../../../internal/form-control-element.js';
import { srOnly } from '../../../internal/a11y.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { VALIDITY_ANCHOR, type IntrinsicValidityMessage } from '../../../internal/anchored-validity.js';
import { setCustomState, syncValidityStates } from '../../../internal/custom-states.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { containsNestedInteractive } from '../../../internal/nested-interactive.js';
import {
  getFormOwner,
  isBarredFromValidation,
  isLiveDisabled,
  setFormOwner,
  type FormOwnerValue,
} from '../../../internal/form-associated.js';
import { observeValidatorAttributes, runFormValidators } from '../../../internal/form-validator-runtime.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { DropSessionController, fileRelativePath, isFileLike, isFileValue, readFileList, type DropSessionState } from '../../../internal/drop-session-controller.js';
import { falseDefaultBooleanConverter, blankNumberConverter, literalSetConverter } from '../../../internal/converters.js';
import { LYRA_SIZE_VALUES } from '../../../internal/variant-values.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import type { LyraLabelPlacement, LyraSize } from '../../../internal/variants.js';
import { closeIcon, fileIcon } from '../../../internal/icons.js';
import { styles } from './file-input.styles.js';
import {
  classifyFiles, dragInstruction, EMPTY_MIME_TYPES, freezeDetail, handleDrop, mimeTypeFilter, rejectionMessages, selectionMessage, snapshotMimeTypes,
  type FileIntakeResult,
} from '../../../internal/file-intake.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_dropzoneRejectedType, LYRA_DEFAULT_dropzoneReleaseToAdd, LYRA_DEFAULT_fileInputAccepted, LYRA_DEFAULT_fileInputDefaultLabel, LYRA_DEFAULT_fileInputFolderRejected, LYRA_DEFAULT_fileInputRejected, LYRA_DEFAULT_fileInputRejectedCount, LYRA_DEFAULT_fileInputRejectedLimit, LYRA_DEFAULT_fileInputRejectedMaxFiles, LYRA_DEFAULT_fileInputRejectedMaxTotalSize, LYRA_DEFAULT_fileInputRejectedRead, LYRA_DEFAULT_fileInputRejectedSize, LYRA_DEFAULT_fileInputRejectedType, LYRA_DEFAULT_fileInputRejectionsMore } from '../../../internal/default-strings/media.generated.js';
import { LYRA_DEFAULT_collapse, LYRA_DEFAULT_copy, LYRA_DEFAULT_date, LYRA_DEFAULT_details, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_formatIecUnit, LYRA_DEFAULT_loading, LYRA_DEFAULT_map, LYRA_DEFAULT_open, LYRA_DEFAULT_progress, LYRA_DEFAULT_removeWithContext, LYRA_DEFAULT_restore, LYRA_DEFAULT_select, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

installFormControlLabelSupport();

export type LyraFileInputCapture = '' | 'user' | 'environment';

/** What a `validators` entry may return: nothing/`true` passes, a string is the message, `false` is
 *  a generic failure, and an object of {@linkcode ValidityStateFlags} names the flags to raise. */
export type LyraFileInputValidatorResult = void | boolean | string | ValidityStateFlags;
/** Result shape accepted from object validators used by the upstream form-control contract. */
export interface LyraFileInputObjectValidatorResult {
  message: string;
  isValid: boolean;
  invalidKeys: Exclude<keyof ValidityState, 'valid'>[];
}
/** Structural compatibility shape for an object validator. The `never` callback input is
 * intentional: it lets an array typed by another custom-element package remain assignable while
 * Lyra invokes the callback with this host at runtime. Author new Lyra validators with the
 * strongly typed function or `validate()` branches of {@linkcode LyraFileInputValidator}. */
export interface LyraFileInputObjectValidator {
  /** Host attributes that trigger a fresh validity check when they change. */
  observedAttributes?: string[];
  checkValidity: (input: never) => LyraFileInputObjectValidatorResult;
  message?: string | ((input: never) => string);
}
export type LyraFileInputValidator =
  | ((value: File[], input: LyraFileInput) => LyraFileInputValidatorResult)
  | { validate(value: File[], input: LyraFileInput): LyraFileInputValidatorResult }
  | LyraFileInputObjectValidator;

export {
  DEFAULT_MAX_FILE_SIZE_BYTES,
  DEFAULT_MAX_FILES,
  DEFAULT_MAX_TOTAL_SIZE_BYTES,
} from '../../../internal/file-intake.js';
const MAX_DROPPED_FOLDER_ENTRIES = 10_000;
const FILE_INPUT_SIZE = literalSetConverter<LyraSize>(LYRA_SIZE_VALUES, 'm');
const FILE_INPUT_LABEL_PLACEMENT = literalSetConverter<LyraLabelPlacement>(['top', 'start'], 'top');

/** Most entries a programmatic `files` write is read for; later entries are ignored. */
const MAX_ASSIGNED_FILES = 10_000;

/**
 * Copies the genuine files out of a caller-supplied `files` value, reading at most
 * {@link MAX_ASSIGNED_FILES} entries. A non-array yields no files; one whose length or entries
 * throw (a revoked or hostile proxy) yields `undefined` rather than an exception.
 */
function snapshotAssignedFiles(next: unknown, realm: Window | null): File[] | undefined {
  if (!isRuntimeArray(next)) return [];
  try {
    const length = Math.min(Number(next.length) || 0, MAX_ASSIGNED_FILES);
    const files: File[] = [];
    for (let index = 0; index < length; index++) {
      const file: unknown = next[index];
      if (isFileValue(file, realm)) files.push(file);
    }
    return files;
  } catch {
    return undefined;
  }
}
const MAX_THUMBNAIL_ROWS = 50;
/** Selected-file rows rendered at once; `[part="file-more"]` counts the held files past it. */
const MAX_RENDERED_FILE_ROWS = 200;

export interface LyraFileInputRejectedFile {
  readonly file: File;
  readonly reason: 'type' | 'count' | 'size' | 'directory' | 'read' | 'limit' | 'maxFiles' | 'maxTotalSize';
}

export interface LyraFileInputFilesDetail {
  readonly files: readonly File[];
  readonly rejected: readonly LyraFileInputRejectedFile[];
  /** Remaining allowance under `maxFiles` after this batch, at the control's running count
   *  (retained files, unless `nonRetaining`, plus `heldFileCount`) -- `null` while `maxFiles` is
   *  unset (no limit), never negative. */
  readonly remainingFiles: number | null;
  /** Remaining allowance under `maxTotalSize` after this batch, in bytes -- `null` while
   *  `maxTotalSize` is unset (no limit), never negative. */
  readonly remainingTotalSize: number | null;
}

/** `lr-files`' event type, narrowing `target`/`currentTarget` to `LyraFileInput` so a listener
 *  reads them without casting. */
export interface LyraFileInputFilesEvent extends CustomEvent<LyraFileInputFilesDetail> {
  readonly target: LyraFileInput;
  readonly currentTarget: LyraFileInput;
}

export interface LyraFileInputEventMap {
  blur: FocusEvent;
  focus: FocusEvent;
  'lr-input': CustomEvent<{ value: readonly File[] }>;
  'lr-change': CustomEvent<{ value: readonly File[] }>;
  input: Event;
  change: Event;
  'lr-invalid': CustomEvent<null>;
  'lr-files': LyraFileInputFilesEvent;
}
/**
 * `<lr-file-input>` — a drag-drop + click-to-browse file dropzone. Emits
 * raw `File[]`; parsing (CSV/XLSX/etc.) is left to the host, since that's
 * where files ultimately get uploaded and processed anyway.
 *
 * @customElement lr-file-input
 * @slot - Custom dropzone content; replaces the localized instruction (`fileInputDefaultLabel`).
 *   It does not name the control: the accessible name comes from a host
 *   `aria-label`, then the form label (`label` or the `label`
 *   slot), then the localized instruction -- so icon-only slot content still announces. Slotted
 *   text shown without a form label should carry a matching host `aria-label` so the name contains
 *   the visible text.
 * @slot dropzone - Named equivalent of the default dropzone-instruction slot.
 * @slot label - Custom form-control label content.
 * @slot hint - Custom form-control hint content.
 * @slot error - Custom validation error content. Use `with-error` when this slot is populated in
 * server-rendered declarative shadow DOM before light-DOM slot assignment is observable.
 * @event lr-input - Typed value edit notification; detail includes `value`.
 * @event lr-change - Typed value commit notification; detail includes `value`.
 * @event lr-files - Frozen `detail: { files, rejected, remainingFiles, remainingTotalSize }` with
 * detached readonly sequences and rejected-file records, fired on drop and manual selection.
 * `remainingFiles`/`remainingTotalSize` report the allowance still left under `maxFiles`/
 * `maxTotalSize` after this batch (`null` while that limit is unset). Immutable `File` items
 * retain identity. Typed as {@linkcode LyraFileInputFilesEvent}, so
 * `event.target`/`event.currentTarget` are `LyraFileInput` without a cast. Still fires while
 * `nonRetaining` is set, even though `files` itself is never written in that mode.
 * @event {Event} input - Native event fired before `change` when user interaction changes `files`;
 * bubbling, composed, and non-cancelable.
 * @event {Event} change - Native event fired after `input` when user interaction changes `files`;
 * bubbling, composed, and non-cancelable.
 * @event {FocusEvent} focus - Fired when the semantic dropzone receives focus; bubbling, composed,
 * and non-cancelable.
 * @event {FocusEvent} blur - Fired when the semantic dropzone loses focus; bubbling, composed, and
 * non-cancelable.
 * @event lr-invalid - The file input failed a validity check. Cancelable: calling
 * `preventDefault()` also cancels the native `invalid` event behind it, suppressing the browser's
 * own validation bubble so an app can present the failure its own way.
 * @csspart file-input - The interactive picker surface: the native dropzone button, visually backing
 *   the slotted content while remaining its sibling in the accessibility tree so arbitrary slotted
 *   controls are never nested in it.
 * @csspart form-control - The complete label, dropzone, selected-file, error, and hint frame.
 * @cssprop [--lr-form-control-font-size] - Size-tier font size for the field label and filenames.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-file-input-font-size, var(--lr-form-control-font-size))] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=inherit] - Text color of the field label.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @cssprop [--lr-form-control-label-gap=var(--lr-space-xs)] - Space between the label above the
 *   field and the field.
 * @csspart form-control-label - The form-control label.
 * @csspart hint - The form-control hint.
 * @csspart error - The visible validation message or authored error content.
 * @csspart dropzone - The drag/drop and paste target around the semantic button.
 * @csspart dropzone-icon - The default decorative file icon.
 * @csspart dropzone-text - Wrapper around dropzone slot/text content.
 * @csspart input - The visually-hidden native `<input type="file">`.
 * @csspart status - The visually-hidden, `aria-hidden` mirror of the drag accept/reject state and
 * accepted/rejected selection counts. The announcement itself lands in the shared light-DOM polite
 * region (`acquireAnnouncementSink()` in `internal/announcer.ts`) — a live region inside a shadow
 * root is not reliably announced — so this part is a styling/inspection surface only.
 * @csspart rejection - The visible region listing the first 20 rejected files alongside their
 * reason, rendered in addition to (never in place of) the sr-only `status` summary. Its text stays
 * in the accessibility tree as ordinary visible content; the interrupting announcement it used to
 * make as a shadow `role="alert"` now goes through the shared light-DOM assertive region instead.
 * @csspart file-list - The current selected-file list.
 * @csspart file - One selected-file row. At most the first 200 held files render as rows.
 * @csspart file-more - Localized count of held files past the first 200 rows, inside `file-list`.
 * @csspart file-thumbnail - One selected file's thumbnail/icon wrapper.
 * @csspart file-image - Image preview for an image in the first 50 selected file rows.
 * @csspart file-icon - Generic icon for a non-image file.
 * @csspart file-details - Filename and formatted-size wrapper.
 * @csspart file-name - Selected filename.
 * @csspart file-size - Localized selected-file size.
 * @csspart remove-button - Removes one selected file.
 * @csspart remove-button__button - Web Awesome-named alias on the same remove button.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate required - Matches while `required` is set. Style with `lr-file-input:state(required)`.
 * @cssstate optional - Matches while `required` is not set — the complement of `required`.
 * @cssstate valid - Matches while the control satisfies its constraints — `required`, every entry
 * in `validators`, and any `setCustomValidity()` error.
 * @cssstate invalid - Matches while it does not — from the very first render, before the user has
 * touched anything. Neither this nor `user-invalid` matches while the control is barred from
 * constraint validation (disabled, or inside a disabled fieldset).
 * @cssstate user-valid - `valid`, but only after the user has interacted: choosing or dropping
 * files, removing one, a blur, `reportValidity()`, or a submission attempt. Not after a silent
 * `checkValidity()` alone.
 * @cssstate user-invalid - `invalid` after that same interaction. Style validation errors with this
 * rather than `invalid`: a pristine required file input is genuinely invalid, but colouring it red
 * before the user has done anything is hostile.
 * @cssstate blank - Matches while no files are selected -- or, while `nonRetaining` is set,
 * while `valuePresent` is also unset.
 * @cssstate dragging - Matches during an active file drag session.
 * @cssprop [--lr-file-input-font-size=var(--lr-form-control-font-size)] - Label and selected-filename
 * text size; tracks the shared `size` ladder.
 * @cssprop [--lr-file-input-dropzone-font-size=var(--lr-font-size-md-sm)] - Instructional text size
 * inside the dropzone. Retuned per `size` tier; the documented default is the `m`/`medium` tier.
 * @cssprop [--lr-file-input-dropzone-icon-size=var(--lr-font-size-xl)] - `[part="dropzone-icon"]`
 * glyph size. Retuned per `size` tier.
 * @cssprop [--lr-file-input-dropzone-padding=var(--lr-space-l)] - Padding inside `[part~="file-input"]`
 * and the stacked dropzone content. Retuned per `size` tier.
 * @cssprop [--lr-file-input-detail-font-size=var(--lr-font-size-sm)] - Size of the secondary text:
 * the hint, the validation error, the rejection list, and each selected file's formatted size.
 * Retuned per `size` tier.
 * @cssprop [--lr-file-input-file-radius=var(--lr-radius)] - Corner radius of each `[part="file"]` row.
 * @cssprop [--lr-file-input-file-bg=var(--lr-color-surface-raised)] - Background of each
 *   `[part="file"]` row.
 * @cssprop [--lr-file-input-file-border-color=var(--lr-color-border-subtle)] - Border color of each
 *   `[part="file"]` row.
 * @cssprop [--lr-file-input-remove-hover-bg=var(--lr-color-brand-quiet)] - Background of a hovered
 *   `[part~="remove-button"]`.
 * @cssprop --lr-file-input-remove-active-bg - Background of a pressed remove button. Defaults to the
 *   hover background mixed by the press step.
 * @cssprop [--lr-file-input-thumbnail-size=var(--lr-icon-button-size)] - Size of each
 * `[part="file-thumbnail"]`, rethemeable independently of the remove button's hit area.
 * @cssprop [--lr-file-input-thumbnail-radius=var(--lr-radius-xs)] - Corner radius of each thumbnail.
 * @cssprop [--lr-file-input-gap=var(--lr-space-xs)] - Gap between the dropzone's slotted
 * children. At `size="s"` or `size="small"`, this is the fallback when
 * `--lr-file-input-compact-gap` is unset.
 * @cssprop [--lr-file-input-radius=var(--lr-radius)] - Corner radius of `[part~="file-input"]`.
 * @cssprop [--lr-file-input-compact-padding] - `[part~="file-input"]` padding while
 * `size="s"` or `size="small"` is set.
 * @cssprop [--lr-file-input-compact-gap] - Gap between the dropzone's slotted
 * children while `size="s"` or `size="small"` is set.
 * @cssprop [--lr-file-input-compact-font-size] - Dropzone instruction font
 * size while `size="s"` or `size="small"` is set.
 * @cssprop [--lr-file-input-accept-border-color=var(--lr-color-success)] - Border color of
 * `[part~="file-input"][data-drag-state="accept"]`.
 * @cssprop [--lr-file-input-accept-bg=color-mix(in srgb, var(--lr-color-success) 8%, transparent)] -
 * Background of `[part~="file-input"][data-drag-state="accept"]`.
 * @cssprop [--lr-file-input-reject-border-color=var(--lr-color-danger)] - Border color of
 * `[part~="file-input"][data-drag-state="reject"]`.
 * @cssprop [--lr-file-input-reject-bg=color-mix(in srgb, var(--lr-color-danger) 8%, transparent)] -
 * Background of `[part~="file-input"][data-drag-state="reject"]`.
 * @cssprop [--lr-file-input-dropzone-fill=var(--lr-color-surface)] - Resting dropzone background,
 * the state it spends most of its life in. The drag accept/reject tints have had their own hooks
 * since 12.0.0; this one completes the set.
 * @cssprop [--lr-file-input-dropzone-border-color=var(--lr-color-border)] - Resting dropzone border
 * color. The dashed border style is unchanged.
 * @cssprop [--lr-file-input-dropzone-hover-border-color=var(--lr-color-brand)] - Dropzone border
 * color while the pointer is over it, whether over the button or over the content stacked on it.
 * @cssprop [--lr-file-input-dropzone-active-border-color=var(--lr-file-input-dropzone-hover-border-color)] -
 * Dropzone border color while pressed.
 * @cssprop [--lr-file-input-dropzone-active-bg] - Dropzone background while pressed. Defaults to
 * `--lr-file-input-dropzone-fill` mixed toward `--lr-color-mix-partner`.
 * @cssprop [--lr-form-control-focus-shadow=none] - The shared field focus halo, painted as a
 * `box-shadow` while this control is focused. One name for every field-shaped control in the
 * library, so a halo is configured once rather than per component. Additive: the focus outline and
 * border cue are the accessibility answer to focus and are never replaced by it.
 * @cssprop [--lr-form-control-required-content=' *'] - The required marker appended to
 * `form-control-label` while `required` is set. Set it to `''` to suppress the marker, or to any
 * other quoted string (`' (required)'`, a localized word) to replace it.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Required-marker color,
 * themeable independently of error text and invalid borders.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between the label text and the
 * required marker.
 * @cssprop [--lr-form-control-invalid-border-color=var(--lr-color-danger)] - Resting dropzone border
 *   while the control matches `:state(user-invalid)` and no drag is in progress; shared by every
 *   field.
 * @cssprop --lr-form-control-height - Field height the `label-placement="start"` label aligns its first line with.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the field.
 * @status stable
 * @since 4.0.0
 */
export class LyraFileInput extends LyraFormControlElement<LyraFileInputEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    collapse: LYRA_DEFAULT_collapse,
    copy: LYRA_DEFAULT_copy,
    date: LYRA_DEFAULT_date,
    details: LYRA_DEFAULT_details,
    dropzoneRejectedType: LYRA_DEFAULT_dropzoneRejectedType,
    dropzoneReleaseToAdd: LYRA_DEFAULT_dropzoneReleaseToAdd,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    fileInputAccepted: LYRA_DEFAULT_fileInputAccepted,
    fileInputDefaultLabel: LYRA_DEFAULT_fileInputDefaultLabel,
    fileInputFolderRejected: LYRA_DEFAULT_fileInputFolderRejected,
    fileInputRejected: LYRA_DEFAULT_fileInputRejected,
    fileInputRejectedCount: LYRA_DEFAULT_fileInputRejectedCount,
    fileInputRejectedLimit: LYRA_DEFAULT_fileInputRejectedLimit,
    fileInputRejectedMaxFiles: LYRA_DEFAULT_fileInputRejectedMaxFiles,
    fileInputRejectedMaxTotalSize: LYRA_DEFAULT_fileInputRejectedMaxTotalSize,
    fileInputRejectedRead: LYRA_DEFAULT_fileInputRejectedRead,
    fileInputRejectedSize: LYRA_DEFAULT_fileInputRejectedSize,
    fileInputRejectedType: LYRA_DEFAULT_fileInputRejectedType,
    fileInputRejectionsMore: LYRA_DEFAULT_fileInputRejectionsMore,
    formatIecUnit: LYRA_DEFAULT_formatIecUnit,
    loading: LYRA_DEFAULT_loading,
    map: LYRA_DEFAULT_map,
    open: LYRA_DEFAULT_open,
    progress: LYRA_DEFAULT_progress,
    removeWithContext: LYRA_DEFAULT_removeWithContext,
    restore: LYRA_DEFAULT_restore,
    select: LYRA_DEFAULT_select,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = eventCollectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-files',
    'lr-input',
    'lr-change',
  ]);
  protected static override readonly identityEventDetailCollectionItems = Object.freeze({
    'lr-input': Object.freeze(['value']),
    'lr-change': Object.freeze(['value']),
  });

  static formAssociated = true;
  static override styles = [LyraElement.styles, sizes, styles, srOnly];

  static override properties = {
    customError: { attribute: 'custom-error', reflect: true, noAccessor: true },
    name: { reflect: true, noAccessor: true },
    files: { attribute: false, noAccessor: true },
    disabled: { type: Boolean, reflect: true, noAccessor: true },
    required: { type: Boolean, reflect: true, noAccessor: true },
  };

  /** Lets the user pick or drop more than one file. Forwarded to the hidden file input's `multiple` attribute and reflects to the `multiple` attribute. */
  @property({ type: Boolean, reflect: true, converter: falseDefaultBooleanConverter }) multiple = false;
  /** Comma-separated file types the picker offers and the intake accepts (extensions, MIME types or wildcards such as `image/*`), like the native `accept` attribute. Empty (default) accepts any type. */
  @property({ useDefault: true }) accept = '';
  /** Mobile capture hint forwarded to the native file picker. */
  @property() capture: LyraFileInputCapture = '';
  private readonly inputs: { files?: unknown; allowed?: unknown; forbidden?: unknown } = {};
  private _allowedMimeTypes: readonly string[] = EMPTY_MIME_TYPES;
  /** Exact MIME allowlist. Assignment takes a bounded immutable snapshot. */
  @property({ attribute: false })
  get allowedMimeTypes(): readonly string[] {
    return this._allowedMimeTypes;
  }
  set allowedMimeTypes(next: readonly string[]) {
    if (next === this.inputs.allowed) return;
    this.inputs.allowed = next;
    const old = this._allowedMimeTypes;
    this._allowedMimeTypes = snapshotMimeTypes(next);
    this.requestUpdate('allowedMimeTypes', old);
  }

  private _forbiddenMimeTypes: readonly string[] = EMPTY_MIME_TYPES;
  /** Exact MIME denylist, evaluated before `allowedMimeTypes`. Assignment takes a bounded
   * immutable snapshot. */
  @property({ attribute: false })
  get forbiddenMimeTypes(): readonly string[] {
    return this._forbiddenMimeTypes;
  }
  set forbiddenMimeTypes(next: readonly string[]) {
    if (next === this.inputs.forbidden) return;
    this.inputs.forbidden = next;
    const old = this._forbiddenMimeTypes;
    this._forbiddenMimeTypes = snapshotMimeTypes(next);
    this.requestUpdate('forbiddenMimeTypes', old);
  }
  /** Largest accepted file size in bytes. `0` (the default) or `Infinity` disables the check; an
   *  invalid override (negative, `NaN`) falls back to 25 MiB instead of accepting any size. */
  // numeric-guard-exempt: normalized by classifyFiles() in file-intake.ts
  @property({ converter: blankNumberConverter(0), attribute: 'max-file-size' }) maxFileSize = 0;
  /** Largest total number of files accepted, counting retained files (unless `nonRetaining`; a
   *  single-file input replaces its file, so it retains none) plus `heldFileCount` plus the
   *  current batch. `0` (the default) disables the check. Same rejection-UI shape as
   *  `maxFileSize`: an excess file in the batch is rejected with reason `'maxFiles'` and appears
   *  in `[part="rejection"]` alongside any other rejection, rather than failing the whole
   *  selection. An invalid override (negative, `NaN`) falls back to 100 files. */
  // numeric-guard-exempt: normalized by classifyFiles() in file-intake.ts
  @property({ converter: blankNumberConverter(0), attribute: 'max-files' }) maxFiles = 0;
  /** Largest combined byte size accepted, summing retained files (unless `nonRetaining` or a
   *  single-file input) plus `heldTotalSize` plus the current batch. `0` (the default) disables
   *  the check. Same rejection-UI shape as `maxFileSize`; an invalid override falls back to
   *  250 MiB. */
  // numeric-guard-exempt: normalized by classifyFiles() in file-intake.ts
  @property({ converter: blankNumberConverter(0), attribute: 'max-total-size' }) maxTotalSize = 0;
  /** Externally held file count added to the running count `maxFiles` evaluates against, in both
   *  retaining and `nonRetaining` modes -- the numeric counterpart of `valuePresent`, for a
   *  cumulative cap that spans separate picker sessions (e.g. a server-backed upload limit) rather
   *  than resetting to what this control alone can see. `0` (the default) means "nothing held" and
   *  reproduces prior behavior exactly. A negative, `NaN`, or `Infinity` value is normalized to `0`
   *  via `finiteCount` -- an invalid baseline degrades to "nothing held" rather than corrupting
   *  every later comparison or permanently blocking every future file. */
  // numeric-guard-exempt: normalized by classifyFiles() in file-intake.ts
  @property({ converter: blankNumberConverter(0), attribute: 'held-file-count' }) heldFileCount = 0;
  /** Externally held byte total added to the running size `maxTotalSize` evaluates against, in
   *  both retaining and `nonRetaining` modes. Same contract, default, and invalid-input
   *  normalization as `heldFileCount`. */
  // numeric-guard-exempt: normalized by classifyFiles() in file-intake.ts
  @property({ converter: blankNumberConverter(0), attribute: 'held-total-size' }) heldTotalSize = 0;
  /** Opt-in mode where an accepted selection still fires `lr-files`/`input`/`change` but is never
   *  written to `files` or rendered as a built-in `[part="file"]` row -- for a host that persists
   *  files elsewhere and renders its own list, so assigning `files` (even to reset it) never fights
   *  that host-owned rendering. `required` validity and the `blank` state read `valuePresent`
   *  instead of `files.length` while this is set. Does not affect `formStateRestoreCallback()` or a
   *  direct `files` assignment, both of which still retain. */
  @property({ type: Boolean, reflect: true, attribute: 'non-retaining' }) nonRetaining = false;
  /** External "a value is present" signal for a `nonRetaining` host to set once it has taken
   *  ownership of the selected files, so `required` validity and the `blank` state reflect
   *  externally-held files instead of the always-empty internal list. Ignored while `nonRetaining`
   *  is `false`. */
  @property({ type: Boolean, reflect: true, attribute: 'value-present' }) valuePresent = false;
  /** Enables directory selection through the browser's native picker. */
  @property({ type: Boolean, reflect: true }) directory = false;
  /** Ignores files pasted from the clipboard into the dropzone, which are otherwise accepted. */
  @property({ type: Boolean, reflect: true, attribute: 'without-paste' }) withoutPaste = false;
  /** Form-control label, rendered in `form-control-label` and naming the dropzone button (unless
   *  a host `aria-label` is set). It never replaces the dropzone instruction --
   *  customize that with the `dropzone` slot or the `fileInputDefaultLabel` string. Omitted, `''`
   *  and whitespace-only values render identically: no visible label, and the button is named by
   *  the instruction. */
  @property() label?: string | null;
  /** Optional hint copy. Removing the attribute removes its text and description association. */
  @property() hint: string | null = '';
  /**
   * Where the label sits: `top` (default) above the field, or `start` in an inline-start column
   * of `--lr-form-control-label-inline-size`, with hint and error aligned under the field. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the field. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match. An unsupported
   * value or a removed attribute reads back as `top`, and a foreign reflected token is repaired.
   * @attr label-placement
   */
  @property({ attribute: 'label-placement', reflect: true, converter: FILE_INPUT_LABEL_PLACEMENT })
  get labelPlacement(): LyraLabelPlacement {
    return this._labelPlacement;
  }
  set labelPlacement(next: LyraLabelPlacement) {
    const normalized = FILE_INPUT_LABEL_PLACEMENT.normalizeReflected(this, 'label-placement', next);
    const old = this._labelPlacement;
    if (old === normalized) return;
    this._labelPlacement = normalized;
    this.requestUpdate('labelPlacement', old);
  }
  private _labelPlacement: LyraLabelPlacement = 'top';
  /** Plain-text validation error. A custom-validity message is shown when this is empty. */
  @property({ attribute: 'error-text' }) errorText = '';
  /** SSR slot-presence hint for label content. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;
  /** SSR slot-presence hint for hint content. */
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;
  /** SSR slot-presence hint for rich error content. */
  @property({ type: Boolean, attribute: 'with-error' }) withError = false;
  /** Control size tier on the shared size ladder (default `m`); reflects to the `size` attribute.
   *  An unsupported value or a removed attribute reads back as `m`, and a foreign reflected token
   *  is repaired; a supported spelling (`s` or `small`) is kept as written. */
  @property({ reflect: true, converter: FILE_INPUT_SIZE })
  get size(): LyraSize {
    return this._size;
  }
  set size(next: LyraSize) {
    const normalized = FILE_INPUT_SIZE.normalizeReflected(this, 'size', next);
    const old = this._size;
    if (old === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', old);
  }
  private _size: LyraSize = 'm';
  /** Additional JavaScript validators run after the intrinsic `required` constraint — the same
   * contract `lr-date-input` and `lr-combobox` implement. Accepts a function, an object with
   * `validate(value, input)`, or the mapped object-validator shape with `checkValidity(input)` and
   * `{ isValid, message, invalidKeys }` results. The value handed to a function/`validate()`
   * validator is the current `files` array. Object validators can list host `observedAttributes`
   * that should trigger live revalidation. A validator that throws fails closed with the generic
   * localized message. Barred (own or fieldset-cascaded `disabled`) exactly like the intrinsic
   * constraint. */
  @property({ attribute: false }) validators: LyraFileInputValidator[] = [];
  /** The host `aria-label`: names the dropzone ahead of every other source. An empty value is
   *  ignored, so the dropzone is never left unnamed. */
  @property({ attribute: 'aria-label' }) private hostAccessibleLabel: string | null = null;
  /** Message announced after an accepted selection; `{count}` is replaced by the number of
   * accepted files. `undefined` uses the localized singular/plural default; every supplied
   * string, including `''` and the former English default, is caller-owned. */
  @property({ attribute: 'accepted-message' }) acceptedMessage?: string;
  /** Message announced after rejected files; `{count}` is replaced by the number of rejected
   * files. `undefined` uses the localized singular/plural default; every supplied string,
   * including `''` and the former English default, is caller-owned. */
  @property({ attribute: 'rejected-message' }) rejectedMessage?: string;
  /** Suppresses both selection-outcome announcements -- the polite accepted/rejected summary and
   *  the assertive rejection reasons -- for an application that validates further and announces
   *  the outcome itself. Defaults to `false`. The `lr-files` detail, the selected files, the
   *  `[part="status"]` mirror and the visible rejection list are unchanged, and the drag
   *  instruction is still announced. */
  @property({ type: Boolean, reflect: true, attribute: 'without-announcements' }) withoutAnnouncements = false;

  @state() private dragState: DropSessionState = 'default';
  @state() private resultStatus = '';
  /** Files rejected by the most recent drop/paste/selection, each paired with its reason.
   *  Populated in `emitFiles()` (never on mount -- it starts empty and every write is a direct
   *  consequence of a user action), so the visible `[part="rejection"]` alert naturally never
   *  fires on connect and needs no `isMounting` guard. Cleared back to `[]` whenever a
  *  subsequent classification rejects nothing. */
  @state() private rejectedFiles: readonly LyraFileInputRejectedFile[] = Object.freeze([]);
  @state() private touched = false;
  private truncatedSelection = false;
  /** Bumped whenever an out-of-band revalidation (a validator's `observedAttributes` firing)
   *  changes published validity, so the rendered `[part="error"]` text refreshes without any
   *  reactive property of this host having changed. */
  // oxlint-disable-next-line no-unused-private-class-members -- each bump schedules a render; tests read the count to prove revalidation ran.
  @state() private validityRevision = 0;
  // Server renderers do not necessarily expose Element.children. The shared controller treats
  // missing DOM surfaces as empty and seeds real light-DOM slot presence after browser hydration.
  private readonly slotPresence = new SlotPresenceController(this);
  @query('[part~="file-input"]') private baseEl?: HTMLElement;
  @query('input[type="file"]') private inputEl?: HTMLInputElement;

  private internals: ElementInternals;
  private validityController: FormControlController;
  /** Consumer-supplied validation message reflected through `custom-error`. */
  declare customError: string | null;
  /** Owns the drag-session state machine and folder traversal -- shared with `lr-drop-zone`. */
  private readonly dropSession: DropSessionController;
  /** Shared light-DOM live regions this element announces through. A region rendered inside this
   *  shadow root is not reliably announced (JAWS with Firefox ignores one outright), so
   *  `[part="status"]` is only an `aria-hidden` mirror and `[part="rejection"]` is plain visible
   *  text. */
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite', 'assertive'] });
  /** Projects a host `aria-describedby` onto the dropzone button, the sole semantic owner, ahead of
   *  its own hint and error, since idrefs never cross the shadow boundary on their own. */
  private readonly hostDescription = new HostDescriptionController(this, () => this.baseEl ?? null);
  /** False until the first render has committed, so mounting never announces a resting state. */
  private announcementsArmed = false;
  private _name: string | null = null;
  private _files: File[] = [];
  private _fileCount = 0;
  private _disabled = false;
  private _required = false;
  private validationTargetOverride?: HTMLElement;
  private disposeValidatorObserver?: () => void;
  private _fieldsetDisabled = false;
  private thumbnailUrls = new Map<File, { url: string; owner: typeof URL; revoke: () => void }>();

  constructor() {
    super();
    // Reflect the initial tiers, as the former field declarations did.
    this.requestUpdate('labelPlacement', undefined);
    this.requestUpdate('size', undefined);
    this.validityController = new FormControlController(this, {
      invalid: (init) => this.emit('lr-invalid', null, init),
      interacted: this.markInteracted,
      customError: () => this.validityController.customValidityMessage,
    });
    this.internals = this.validityController.formInternals;
    this.internals.setFormValue(null);
    this.dropSession = new DropSessionController(this, {
      isDisabled: () => isLiveDisabled(this),
      previewRejects: (items) => this.classify(items as unknown as File[], true).rejected.length > 0,
      onStateChange: () => {
        this.dragState = this.dropSession.state;
        this.publishCustomStates();
      },
    });
  }

  get form(): HTMLFormElement | null {
    return getFormOwner(this.internals);
  }
  set form(owner: FormOwnerValue) {
    setFormOwner(this, owner);
  }

  /** Submitted field name.
   * @default null */
  get name(): string | null {
    return this._name;
  }
  set name(next: string | null) {
    const old = this._name;
    this._name = next == null || next === '' ? null : String(next);
    reflectFormName(this, this._name);
    this.syncFormValue();
    this.requestUpdate('name', old);
  }

  /** Selected files. Programmatic writes are silent but immediately synchronize rendering/forms.
   * Only genuine `File` entries among the first 10,000 are kept; a value that is not an array, or
   * whose entries cannot be read, selects no files.
   * @default [] */
  get files(): File[] {
    return [...this._files];
  }
  set files(next: readonly File[]) {
    if (next === this.inputs.files) return;
    const snapshot = snapshotAssignedFiles(next, this.ownerDocument.defaultView);
    // An unreadable value selects nothing and is not remembered, so a later retry is read again.
    if (snapshot) this.inputs.files = next;
    else this.inputs.files = undefined;
    const valid = snapshot ?? [];
    const old = this._files;
    // Truncation to a single file when `!effectiveMultiple` is NOT applied here: `multiple`/
    // `directory` may still be about to change within the same synchronous property-assignment
    // batch (e.g. a Lit template binding `.files` before `.multiple`), and `effectiveMultiple`
    // read at this instant could be stale. `willUpdate()` re-derives the truncation once every
    // property in the batch has landed, which is order-independent.
    this._files = [...valid];
    const oldCount = this._fileCount;
    this._fileCount = this._files.length;
    this.syncThumbnailUrls();
    this.syncFormValue();
    this.updateValidity();
    this.requestUpdate('files', old);
    if (oldCount !== this._fileCount) this.requestUpdate('fileCount', oldCount);
  }

  /** Readonly selected-file count derived from `files`.
   * @default 0 */
  get fileCount(): number {
    return this._fileCount;
  }

  /** Readonly state derived from the current drag session.
   * @default false */
  get dragging(): boolean {
    return this.dragState !== 'default';
  }

  private get effectiveMultiple(): boolean {
    return this.multiple || this.directory;
  }

  /** Disables every interactive sub-control.
   * @default false */
  get disabled(): boolean {
    return this._disabled;
  }
  set disabled(next: boolean) {
    const old = this._disabled;
    this._disabled = Boolean(next);
    this.toggleAttribute('disabled', this._disabled);
    this._fieldsetDisabled =
      this.validityController?.fieldsetDisabled(this._fieldsetDisabled) ?? this._fieldsetDisabled;
    if (this._disabled) {
      this.dropSession.reset();
    }
    // Disabling bars constraint validation, so the intrinsic violation has to be dropped with it --
    // synchronously, for the same reason the attribute is reflected synchronously.
    this.updateValidity();
    this.requestUpdate('disabled', old);
  }

  /** Requires at least one selected file.
   * @default false */
  get required(): boolean {
    return this._required;
  }
  set required(next: boolean) {
    const old = this._required;
    this._required = Boolean(next);
    this.toggleAttribute('required', this._required);
    this.updateValidity();
    this.requestUpdate('required', old);
  }

  /** True when the control is disabled by its own `disabled` property or by an ancestor disabled `<fieldset>`. */
  get effectiveDisabled(): boolean {
    return this.disabled || this._fieldsetDisabled;
  }

  /** Constraint-validation popup anchor. The focusable base of the dropzone control is the
   * default after first render; assign another shadow descendant to override the anchor, or
   * `undefined` to restore the default. */
  get validationTarget(): HTMLElement | undefined {
    return this.validationTargetOverride ?? this.baseEl;
  }
  set validationTarget(next: HTMLElement | undefined) {
    this.validationTargetOverride = next ?? undefined;
    this.validityController.refreshAnchor();
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.validationTarget ?? null;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (changed.has('multiple') || changed.has('directory') || changed.has('files')) {
      if (!this.effectiveMultiple && this._files.length > 1) {
        // Only an option change that trims held files is reported; a programmatic `files` write or
        // a form-state restore stays silent, as every programmatic write is.
        const silent = changed.has('files');
        this.files = this._files.slice(0, 1);
        this.truncatedSelection = !silent;
      }
      else this.syncFormValue();
    }
    // Before render, so the error text and aria-invalid read the validity these inputs produce.
    // `valuePresent`/`nonRetaining` both feed `hasEffectiveValue`, which `required`/`blank` read.
    if (changed.has('validators') || changed.has('valuePresent') || changed.has('nonRetaining')) {
      this.updateValidity();
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.syncThumbnailUrls();
    this.updateValidity();
    // Rebuilt on every reconnect: `disconnectedCallback()` tears the observer down, and a
    // re-parent can also move this host into another document/window.
    if (this.hasUpdated) this.syncValidatorAttributeObserver();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
    this.hostDescription.adopted();
  }

  override disconnectedCallback(): void {
    this.disconnectValidatorAttributeObserver();
    this.dropSession.reset();
    for (const thumbnail of this.thumbnailUrls.values()) thumbnail.revoke();
    this.thumbnailUrls.clear();
    // Re-arm so a reconnect never replays the state it disconnected holding.
    this.announcementsArmed = false;
    super.disconnectedCallback();
  }

  // Untyped `PropertyValues` (not `PropertyValues<this>`): the announced transitions are tracked
  // on private `@state()` fields, which `keyof this` does not include.
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.truncatedSelection) {
      // Turning `multiple` off with several files held keeps the first; a controlled host learns of it.
      this.truncatedSelection = false;
      const value = Object.freeze([...this._files]);
      emitValueEvents(this, 'input', { value }, detail => this.emit('lr-input', detail));
      emitValueEvents(this, 'change', { value }, detail => this.emit('lr-change', detail));
    }
    if (changed.has('validators')) this.syncValidatorAttributeObserver();
    // The very first render is a mount, not a transition: a component appearing on the page must
    // not announce its resting state.
    if (this.announcementsArmed) {
      if (changed.has('dragState') && this.dragState !== 'default') {
        this.announcements.announcePolite(dragInstruction(this.dragState, this.intakeMessage));
      }
    }
    this.announcementsArmed = true;
  }

  private syncFormValue(): void {
    if (!this.name || this._files.length === 0) {
      const state = this.effectiveMultiple ? this.createRestorationFormData() : (this._files[0] ?? null);
      this.internals.setFormValue(null, state);
      return;
    }
    if (this.effectiveMultiple) {
      const submitted = this.createFormData();
      const state = this.createRestorationFormData();
      if (!submitted || !state) {
        this.internals.setFormValue(null);
        return;
      }
      for (const file of this._files) {
        submitted.append(this.name, file);
      }
      this.internals.setFormValue(submitted, state);
      return;
    }
    const file = this._files[0] ?? null;
    this.internals.setFormValue(file, file);
  }

  private createFormData(): FormData | null {
    const FormDataCtor = this.ownerDocument?.defaultView?.FormData;
    return FormDataCtor ? new FormDataCtor() : null;
  }

  private createRestorationFormData(): FormData | null {
    const state = this.createFormData();
    if (!state) return null;
    for (const file of this._files) state.append('file', file);
    return state;
  }

  /**
   * Shared with every other form control: own `disabled` and a `<fieldset disabled>` ancestor bar
   * constraint validation (this control has no `readonly` of its own — a file picker with nothing
   * to pick from is spelled `disabled`). A barred control matches neither `:valid` nor `:invalid`
   * natively, so leaving `valueMissing` raised on a disabled required dropzone is what painted it
   * red under the documented `:state(user-invalid)` rule.
   */
  private get barredFromValidation(): boolean {
    return isBarredFromValidation(this, this.internals);
  }

  private syncValidatorAttributeObserver(): void {
    this.disconnectValidatorAttributeObserver();
    this.disposeValidatorObserver = observeValidatorAttributes(this, this.validators, () => {
      this.updateValidity();
      this.validityRevision++;
    });
  }

  private disconnectValidatorAttributeObserver(): void {
    this.disposeValidatorObserver?.();
    this.disposeValidatorObserver = undefined;
  }

  private updateValidity(): void {
    if (this.barredFromValidation) {
      // A barred control reports no violation at all, exactly like a native disabled input.
      // Configured validators are barred with it, the same way the intrinsic constraint is.
      this.validityController.setValidity({});
      this.publishCustomStates();
      return;
    }
    const flags: ValidityStateFlags = {};
    let message: IntrinsicValidityMessage = '';
    if (this.required && !this.hasEffectiveValue) {
      flags.valueMissing = true;
      message = () => this.localize('fieldRequired');
    }
    const configured = runFormValidators(this.validators, this.files, this, () => this.localize('valueInvalid'));
    if (configured.flags) Object.assign(flags, configured.flags);
    if (configured.message) message = configured.message;
    this.validityController.setValidity(flags, message);
    this.publishCustomStates();
  }

  /** Whether the control has a value for `required`/`blank` purposes: real retained files, or --
   *  while `nonRetaining` is set -- the host's own `valuePresent` signal. */
  private get hasEffectiveValue(): boolean {
    return this._files.length > 0 || (this.nonRetaining && this.valuePresent);
  }

  private publishCustomStates(): void {
    syncValidityStates(this.internals, {
      required: this.required,
      hasInteracted: this.touched,
      barred: this.barredFromValidation,
    });
    setCustomState(this.internals, 'blank', !this.hasEffectiveValue);
    setCustomState(this.internals, 'dragging', this.dragging);
    this.toggleAttribute('dragging', this.dragging);
  }

  private markInteracted = (): void => {
    if (this.touched) return;
    this.touched = true;
    this.updateValidity();
  };

  checkValidity(): boolean {
    // Recomputed at call time, like a native control: `validators` is a plain JS array whose
    // entries can start failing without any property on this host changing, so a check that read
    // only the last published state would answer from a stale snapshot.
    return this.validityController.checkValidity(() => this.updateValidity());
  }

  reportValidity(): boolean {
    // Reporting is what a submit attempt does, and a failed submit is precisely when native
    // `:user-invalid` starts matching — so it counts as interaction. (A submission attempt itself
    // never calls this method -- it drives `ElementInternals` directly -- which is what
    // `installInteractionOnInvalid()` above covers.)
    return this.validityController.reportValidity(() => {
      this.touched = true;
      this.updateValidity();
    });
  }

  setCustomValidity(message: string): void {
    this.validityController.setCustomValidity(message ?? '');
    this.publishCustomStates();
    this.requestUpdate();
  }

  /** Clears any custom validity message set through `setCustomValidity()` and re-evaluates the built-in constraints. */
  resetValidity(): void {
    this.validityController.setCustomValidity('');
    this.updateValidity();
    this.requestUpdate();
  }

  formResetCallback(): void {
    this.dropSession.reset();
    this.touched = false;
    this.files = [];
    this.rejectedFiles = [];
    this.resultStatus = '';
  }

  formStateRestoreCallback(
    state: string | File | FormData | null,
    reason: 'autocomplete' | 'restore',
  ): void {
    void reason;
    this.dropSession.reset();
    if (isFileValue(state, this.ownerDocument.defaultView)) {
      this.files = [state];
      return;
    }
    const restored = this.readFormDataFiles(state);
    if (restored) {
      this.files = restored;
      return;
    }
    this.files = [];
  }

  private readFormDataFiles(value: unknown): File[] | undefined {
    if (value === null || typeof value !== 'object') return undefined;
    const FormDataCtor = this.ownerDocument.defaultView?.FormData ?? globalThis.FormData;
    try {
      // Brand-check with an intrinsic before consulting the instance. A plain object can borrow a
      // `values()` method, and a genuine FormData can still have a hostile/throwing instance
      // override; neither shape may escape this restore callback or be accepted as partial state.
      FormDataCtor.prototype.has.call(value, '__lyra_form_state_brand_probe__');
      const values = (value as FormData).values;
      const iterator = values.call(value);
      const files: File[] = [];
      let entries = 0;
      while (entries <= MAX_DROPPED_FOLDER_ENTRIES) {
        const next = iterator.next();
        if (next.done) return files;
        if (entries === MAX_DROPPED_FOLDER_ENTRIES) return undefined;
        entries += 1;
        if (isFileValue(next.value, this.ownerDocument.defaultView)) files.push(next.value);
      }
      return undefined;
    } catch {
      return undefined;
    }
  }

  formDisabledCallback(disabled: boolean): void {
    if (this.validityController?.reflectingDisabled) return;
    const wasDisabled = this.effectiveDisabled;
    this._fieldsetDisabled = disabled;
    if (wasDisabled === this.effectiveDisabled) return;
    if (disabled) {
      this.dropSession.reset();
    }
    // Cascaded disablement bars constraint validation exactly like the control's own `disabled`.
    this.updateValidity();
    this.requestUpdate();
  }

  private syncThumbnailUrls(): void {
    const urlApi = this.ownerDocument.defaultView?.URL ?? globalThis.URL;
    const canCreate = typeof urlApi.createObjectURL === 'function';
    const canRevoke = typeof urlApi.revokeObjectURL === 'function';
    const previewFiles = new Set(this._files.slice(0, MAX_THUMBNAIL_ROWS));
    let changed = false;
    for (const [file, thumbnail] of this.thumbnailUrls) {
      if (!previewFiles.has(file) || thumbnail.owner !== urlApi) {
        thumbnail.revoke();
        this.thumbnailUrls.delete(file);
        changed = true;
      }
    }
    // Blob URLs are live document resources. A detached property write may update owned file
    // state, but must not recreate resources that `disconnectedCallback()` just retired;
    // `connectedCallback()` deterministically rebuilds them in the current owner realm.
    if (!this.isConnected) {
      if (changed) this.requestUpdate();
      return;
    }
    if (canCreate) {
      for (const file of previewFiles) {
        if (!file.type.startsWith('image/') || this.thumbnailUrls.has(file)) continue;
        const url = urlApi.createObjectURL(file);
        this.thumbnailUrls.set(file, {
          url,
          owner: urlApi,
          revoke: canRevoke ? () => urlApi.revokeObjectURL(url) : () => undefined,
        });
        changed = true;
      }
    }
    // The map is not a reactive field. Reconnection and never-connected cross-document adoption
    // can replace a URL without changing `files`, so explicitly repaint the rendered `<img src>`.
    if (changed) this.requestUpdate();
  }

  /** A single-file input replaces its file with the next accepted one, so only `heldFileCount` and
   *  `heldTotalSize` count there; a retaining multiple input also counts its current files. */
  private classify(fileList: File[], isPreview = false): FileIntakeResult {
    const multiple = this.effectiveMultiple;
    return classifyFiles(
      this,
      fileList,
      multiple,
      this.nonRetaining || !multiple ? [] : this._files,
      isPreview,
      mimeTypeFilter(this.allowedMimeTypes, this.forbiddenMimeTypes),
    );
  }

  private readonly intakeMessage = (key: LyraMessageKey, values?: Record<string, number | string>): string =>
    this.localize(key, undefined, values);

  private emitFiles(fileList: File[], additionalRejected: readonly LyraFileInputRejectedFile[] = []): void {
    const detail = freezeDetail(this.classify(fileList), additionalRejected);
    const { files, rejected } = detail;
    this.rejectedFiles = rejected;
    this.resultStatus = selectionMessage(detail, this.effectiveLocale, this.intakeMessage, this.acceptedMessage, this.rejectedMessage);
    if (!this.withoutAnnouncements) {
      if (this.resultStatus) this.announcements.announcePolite(this.resultStatus);
      if (rejected.length > 0) this.announcements.announceAssertive(rejectionMessages(rejected, this.effectiveLocale, this.intakeMessage).join(' '));
    }
    if (files.length || rejected.length) this.touched = true;
    // Validity is computed once, against the files this selection leaves behind: the `files`
    // setter validates a retained selection itself, and every other outcome validates here.
    const retains = files.length > 0 && !this.nonRetaining;
    if (!retains && (files.length || rejected.length)) this.updateValidity();
    if (files.length) {
      // `nonRetaining`: the selection is announced (below) but never written to `files` -- the
      // host owns rendering and persistence, and reads `valuePresent` for required validity.
      if (retains) {
        this.files = this.effectiveMultiple ? [...this._files, ...files] : files;
      }
      const value = Object.freeze(this.nonRetaining ? [...files] : [...this._files]);
      emitValueEvents(this, 'input', { value }, detail => this.emit('lr-input', detail));
      emitValueEvents(this, 'change', { value }, detail => this.emit('lr-change', detail));
    }
    this.emit('lr-files', detail);
  }

  /**
   * The `/`-separated path of `file` relative to the root of the selection it came from, or `''`
   * for a loose file. A file read out of a dropped folder (traversed while `multiple`) reports the
   * path from the drop root, starting with the dropped folder's own name
   * (`photos/2024/beach.jpg`) -- the same shape a `directory` picker selection already carries in
   * `File.webkitRelativePath`, which is returned for any other file. Accepts any `File` from
   * `files`, the `lr-files` detail or the `lr-input`/`lr-change` value, and a test environment's
   * substitute `File` or other well-formed file-like object, whose metadata alone is read; the
   * `File` objects themselves, and so the submitted form value, are never modified.
   */
  relativePathOf(file: File): string {
    return isFileLike(file, this.ownerDocument.defaultView) ? fileRelativePath(file) : '';
  }

  /** Programmatically open the native file picker. */
  openPicker(): void {
    if (isLiveDisabled(this)) return;
    this.inputEl?.click();
  }

  /** Focuses the semantic dropzone unless the form control is effectively disabled. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!isLiveDisabled(this)) this.baseEl?.focus(options);
  }

  /** Removes focus from the semantic dropzone. */
  override blur(): void {
    this.baseEl?.blur();
  }

  /** Opens the native picker, matching a user click on the semantic dropzone. */
  override click(): void {
    this.openPicker();
  }

  // The nested-depth counter, accept/reject preview, and folder-walking mechanics below are
  // owned by `this.dropSession` (`internal/drop-session-controller.ts`), extracted from this
  // component's original implementation so `lr-drop-zone` shares the exact same mechanics rather
  // than reimplementing them. Only classification (`classify`, above) stays here, since it reads
  // this control's own `accept`/`maxFileSize`/`maxFiles`/`maxTotalSize`.
  private onDragEnter = (e: DragEvent): void => this.dropSession.onDragEnter(e);
  private onDragOver = (e: DragEvent): void => this.dropSession.onDragOver(e);
  private onDragLeave = (e: DragEvent): void => this.dropSession.onDragLeave(e);

  private onDrop = (e: DragEvent): void =>
    handleDrop(this, this.dropSession, e, this.effectiveMultiple, (files, rejected) =>
      this.emitFiles(files, rejected));

  private onPaste = (e: ClipboardEvent): void => {
    if (this.withoutPaste || isLiveDisabled(this)) return;
    const files = readFileList(e.clipboardData?.files, this.ownerDocument.defaultView);
    if (files.length) { e.preventDefault(); this.emitFiles(files); }
  };

  private onInputChange = (e: Event): void => {
    // The native picker's composed `change` is an implementation detail. Publish exactly one
    // host-owned `change` from `emitFiles()` after state/form validity have committed instead of
    // leaking this pre-commit event across the shadow boundary as a duplicate.
    e.stopPropagation();
    const input = e.target as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = '';
    if (!isLiveDisabled(this) && files.length) this.emitFiles(files);
  };
  // Bridged off [part~="file-input"] (the actual keyboard-focusable dropzone), not the visually-hidden,
  // tabindex="-1", aria-hidden native `<input type="file">` — that input is never focused by a
  // user, only `.click()`ed by `openPicker()`, so binding here is what makes a host-level
  // `addEventListener('focus' | 'blur', ...)` observe real focus/blur at all; native focus/blur
  // neither bubble nor cross the shadow boundary on their own.
  private onFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };
  private onBlur = (event: FocusEvent): void => {
    // The dropzone `[part~="file-input"]` button becoming disabled while it holds focus force-blurs it --
    // a platform reaction to the very `?disabled=${effectiveDisabled}` render that turned it on, not
    // a user interaction. That blur can land synchronously nested inside the update this handler is
    // itself part of (Lit committing the button's `disabled` attribute), before `effectiveDisabled`
    // could read anything but `true` here. Marking `touched` for it was, depending on timing, capable
    // of reentering that same in-flight update and tripping Lit's dev-mode "scheduled an update
    // after an update completed" warning for a state flip nothing observable needed -- a disabled
    // control is barred from validation regardless.
    if (!isLiveDisabled(this)) this.touched = true;
    this.publishCustomStates();
    relayNativeEvent(this, event);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (isLiveDisabled(this) || shouldIgnoreActivationKey(e)) return;
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
      // Prevent Space from scrolling the page, matching the `table.class.ts`
      // sortable-header/row convention for role-based clickable elements.
      e.preventDefault();
      this.openPicker();
    }
  };

  private onDropzoneClick = (event: MouseEvent): void => {
    // The native base button owns its own activation handler below. Any other interactive node
    // in arbitrary slotted content keeps its own click instead of also opening the file picker.
    // Only the path below the dropzone counts: an interactive ancestor of the whole control (a
    // focusable dialog or card) must not swallow the picker.
    if (containsNestedInteractive(event, event.currentTarget)) return;
    this.openPicker();
  };

  private onVisibleLabelClick = (event: MouseEvent): void => {
    // A native `for` association is inconsistent here: WebKit also activates the file input when
    // a button projected into the label is clicked. Own the association explicitly so ordinary
    // label text still opens the picker while rich controls retain exactly their own action.
    if (containsNestedInteractive(event, event.currentTarget)) return;
    this.openPicker();
  };

  private statusText(): string {
    return this.dragState === 'default' ? this.resultStatus : dragInstruction(this.dragState, this.intakeMessage);
  }

  /** The localized dropzone instruction: `[part="dropzone-text"]`'s fallback content, and the
   *  dropzone button's accessible name when neither a form label nor an explicit name exists.
   *  Deliberately independent of `label` -- the form-control label is a separate surface. */
  private get dropzoneInstruction(): string {
    return this.localize('fileInputDefaultLabel');
  }

  private removeFile(index: number, file: File): void {
    // The row was rendered for `file`; a host that replaced `files` since leaves the current record alone.
    if (isLiveDisabled(this) || index < 0 || this._files[index] !== file) return;
    this.touched = true;
    const retainsFocus = captureFocusContinuity(this);
    const hadFocus = shadowFocusTarget(this)?.matches('[part~="remove-button"]');
    this.files = this._files.filter((_, candidate) => candidate !== index);
    const value = Object.freeze([...this._files]);
    emitValueEvents(this, 'input', { value }, detail => this.emit('lr-input', detail));
    emitValueEvents(this, 'change', { value }, detail => this.emit('lr-change', detail));
    if (!hadFocus) return;
    void this.updateComplete.then(() => {
      if (!retainsFocus()) return;
      const buttons = this.renderRoot.querySelectorAll<HTMLElement>('[part~="remove-button"]');
      (buttons[Math.min(index, buttons.length - 1)] ?? this.baseEl)?.focus();
    });
  }

  private fileSize(file: File): string {
    return formatFileSize(file.size, this.effectiveLocale);
  }

  private renderFile(file: File, index: number): TemplateResult {
    const thumbnail = index < MAX_THUMBNAIL_ROWS ? this.thumbnailUrls.get(file)?.url : undefined;
    return html`<div part="file"
      ><span part="file-thumbnail" aria-hidden="true">${thumbnail
          ? html`<img part="file-image" src=${thumbnail} alt="" loading="lazy" decoding="async" />`
          : html`<span part="file-icon">${fileIcon()}</span>`}</span
      ><span part="file-details"
        ><span part="file-name" dir="auto" title=${file.name}>${file.name}</span
        ><span part="file-size">${this.fileSize(file)}</span></span
      ><button
        part="remove-button remove-button__button"
        type="button"
        ?disabled=${this.effectiveDisabled}
        aria-label=${this.localize('removeWithContext', undefined, { label: file.name })}
        @click=${() => this.removeFile(index, file)}
      >${closeIcon()}</button></div>`;
  }

  override render(): TemplateResult {
    const instruction = this.dropzoneInstruction;
    const hasLabel = this.withLabel || this.slotPresence.has('label') || (this.label ?? '').trim().length > 0;
    const accessibleLabel = normalizeLabel(this.hostAccessibleLabel);
    const labelledBy = accessibleLabel === undefined && hasLabel ? 'file-input-label' : undefined;
    const fallbackAriaLabel = accessibleLabel ?? (hasLabel ? undefined : instruction);
    // A barred control (disabled, in a disabled fieldset or read-only) is not validated, so only an
    // authored `error-text` shows; a retained custom error returns when it is editable again.
    const barred = this.barredFromValidation;
    const renderedError = this.errorText || (barred ? '' : this.customError || (this.touched ? this.validationMessage : ''));
    const { hasError, hasHint, describedBy } = formControlSupportingState({
      idPrefix: 'file-input', hint: this.hint, withHint: this.withHint, errorText: renderedError, helpTextSlot: false,
      presence: { has: name => (name === 'error' && this.withError) || this.slotPresence.has(name) },
    });
    const invalid = hasError || (!barred && this.touched && !this.internals.validity.valid);
    return html`<div part="form-control"
        ><label
          id="file-input-label"
          part="form-control-label"
          ?hidden=${!hasLabel}
          @click=${this.onVisibleLabelClick}
        ><span>${this.label}<slot name="label"></slot></span></label
        ><div
          part="dropzone"
          class="dropzone"
          @dragenter=${this.onDragEnter}
          @dragover=${this.onDragOver}
          @dragleave=${this.onDragLeave}
          @drop=${this.onDrop}
          @paste=${this.onPaste}
          @click=${this.onDropzoneClick}
        ><button
            part="file-input"
            type="button"
            role="button"
            tabindex=${this.effectiveDisabled ? '-1' : '0'}
            aria-disabled=${this.effectiveDisabled ? 'true' : 'false'}
            aria-label=${fallbackAriaLabel ?? nothing}
            aria-labelledby=${labelledBy ?? nothing}
            aria-describedby=${describedBy || nothing}
            aria-invalid=${invalid ? 'true' : 'false'}
            data-drag-state=${this.dragState}
            ?disabled=${this.effectiveDisabled}
            @click=${this.openPicker}
            @keydown=${this.onKeyDown}
            @focus=${this.onFocus}
            @blur=${this.onBlur}
          ></button
          ><div class="dropzone-content"
            ><span part="dropzone-icon" aria-hidden="true">${fileIcon()}</span
            ><span part="dropzone-text"><slot name="dropzone"><slot>${instruction}</slot></slot></span></div
          ></div
        >${this._files.length
          ? html`<div part="file-list" data-form-control-row>${this._files.slice(0, MAX_RENDERED_FILE_ROWS).map((file, index) => this.renderFile(file, index))}${this._files.length > MAX_RENDERED_FILE_ROWS
              ? html`<div part="file-more">${this.localize('fileInputRejectionsMore', undefined, {
                  count: this.formatLocaleNumber(this._files.length - MAX_RENDERED_FILE_ROWS),
                  pluralCount: this._files.length - MAX_RENDERED_FILE_ROWS,
                })}</div>`
              : nothing}</div>`
          : nothing}<div id="file-input-error" part="error" ?hidden=${!hasError}
          ><slot name="error">${renderedError}</slot></div
        ><div id="file-input-hint" part="hint" ?hidden=${!hasHint}
          >${this.hint}<slot name="hint"></slot></div
      ></div
      ><div part="status" class="sr-only" aria-hidden="true">${this.statusText()}</div
      >${this.rejectedFiles.length
        ? html`<div part="rejection"
            ><ul
              >${rejectionMessages(this.rejectedFiles, this.effectiveLocale, this.intakeMessage).map((message) => html`<li>${message}</li>`)}</ul
            ></div>`
        : nothing}<input
        part="input"
        class="sr-only"
        type="file"
        tabindex="-1"
        aria-hidden="true"
        id="file-input-native"
        aria-label=${fallbackAriaLabel ?? nothing}
        aria-labelledby=${labelledBy ?? nothing}
        accept=${this.accept}
        capture=${this.capture || nothing}
        ?multiple=${this.effectiveMultiple}
        ?webkitdirectory=${this.directory}
        ?disabled=${this.effectiveDisabled}
        @change=${this.onInputChange}
      />`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-file-input': LyraFileInput;
  }
}
