import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { tag } from '../../../internal/prefix.js';
import { isDefinedForRoot, missingInScope } from '../../../internal/definition-registry.js';
import { awaitLazyChildren, ensureLazyChildren, trackLazyChildLoad } from '../../../internal/lazy-children.js';
import { LazyPartFailures } from '../../../internal/lazy-part-failures.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, svg, type PropertyValues, type TemplateResult, type SVGTemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { HostDescription } from '../../../internal/host-description.js';
import { mayRestoreHostFocus } from '../../../internal/active-element.js';
import { preventHeldPress, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { chevronIcon, iconFrame } from '../../../internal/icons.js';
import { relayFocusEvent } from '../../../internal/focus-relay.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { appearanceConverter, requiredSizeConverter, type LyraAppearance, type LyraSize } from '../../../internal/variants.js';
import type { LyraIconButton } from '../../forms/icon-button/icon-button.class.js';
import { styles } from './attachment-trigger.styles.js';
import type { LyraMenu, MenuItemSelectDetail } from '../../layout/menu/menu.class.js';
import type { LyraDropdown } from '../../overlays/overlay/dropdown.class.js';
import { falseDefaultBooleanConverter, blankNumberConverter, optionalStringConverter } from '../../../internal/converters.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { classifyFiles, EMPTY_MIME_TYPES, mimeTypeFilter, snapshotMimeTypes } from '../../../internal/file-accept.js';
import type { LyraFileInputRejectedFile } from '../file-input/file-input.class.js';
import type { LyraMessageKey } from '../../../internal/localization-types.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_attachmentAdd, LYRA_DEFAULT_attachmentMenuAudio, LYRA_DEFAULT_attachmentMenuCamera, LYRA_DEFAULT_attachmentMenuFiles, LYRA_DEFAULT_attachmentMenuImage, LYRA_DEFAULT_attachmentTriggerAudio, LYRA_DEFAULT_attachmentTriggerCamera, LYRA_DEFAULT_attachmentTriggerFiles, LYRA_DEFAULT_attachmentTriggerImage } from '../../../internal/default-strings/media.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type LyraAttachmentCapability = 'files' | 'image' | 'camera' | 'audio';

/** The capabilities that resolve to a real file selection (as opposed to `camera`/`audio`, which
 *  never touch the hidden file input -- see the class doc). */
export type LyraFileBackedCapability = Exclude<LyraAttachmentCapability, 'camera' | 'audio'>;

/** The native `capture` values `camera-capture` accepts: which camera a capture-capable (touch)
 *  device opens. */
export type LyraAttachmentCameraCapture = 'user' | 'environment';

/** The capabilities an `lr-files` event can report: the file-backed ones, plus `camera` while
 *  `camera-capture` routes it through the system camera. */
export type LyraAttachmentFilesCapability = LyraFileBackedCapability | 'camera';

function isCameraCapture(value: unknown): value is LyraAttachmentCameraCapture {
  return value === 'user' || value === 'environment';
}

const ATTACHMENT_TRIGGER_APPEARANCE = appearanceConverter('plain');
const ATTACHMENT_TRIGGER_SIZE = requiredSizeConverter;

export interface LyraAttachmentFilesDetail {
  capability: LyraAttachmentFilesCapability;
  files: readonly File[];
  rejected: readonly LyraFileInputRejectedFile[];
  remainingFiles: number | null;
  remainingTotalSize: number | null;
}

// Mirrors the shared icon set's viewBox/stroke conventions
// (internal/icons.ts's chevronIcon()/closeIcon()/etc.) without adding these
// one-off glyphs to that module, so they still read as part of the same
// visual language as the rest of the library's inline icons.
/** A paperclip glyph -- the generic "attach" affordance, used for the
 *  `files` capability and as the multi-capability menu's own trigger icon
 *  (the one glyph a user recognizes regardless of which capabilities the
 *  menu underneath actually offers). */
function paperclipIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <path d="M21.44 11.05 12.25 20.24a5.5 5.5 0 0 1-7.78-7.78l9.19-9.19a3.5 3.5 0 0 1 4.95 4.95l-9.2 9.19a1.5 1.5 0 0 1-2.12-2.12l8.49-8.48"></path>
  `);
}

/** A picture-frame glyph for the `image` capability. */
function imageIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <rect x="3" y="3" width="18" height="18" rx="2"></rect>
    <circle cx="8.5" cy="8.5" r="1.5"></circle>
    <polyline points="21 15 16 10 5 21"></polyline>
  `);
}

/** A camera-body glyph for the `camera` capability. */
function cameraIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2Z"></path>
    <circle cx="12" cy="13" r="4"></circle>
  `);
}

/** A mic glyph for the `audio` capability. */
function audioIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3Z"></path>
    <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
    <line x1="12" y1="19" x2="12" y2="23"></line>
    <line x1="8" y1="23" x2="16" y2="23"></line>
  `);
}

interface CapabilityMeta {
  /** Icon shown on the single-capability trigger button and next to the menu item. */
  icon: () => SVGTemplateResult;
}

const CAPABILITY_META: Record<LyraAttachmentCapability, CapabilityMeta> = {
  files: { icon: paperclipIcon },
  image: { icon: imageIcon },
  camera: { icon: cameraIcon },
  audio: { icon: audioIcon },
};

const ATTACHMENT_TRIGGER_KEYS = {
  files: 'attachmentTriggerFiles',
  image: 'attachmentTriggerImage',
  camera: 'attachmentTriggerCamera',
  audio: 'attachmentTriggerAudio',
} as const satisfies Record<LyraAttachmentCapability, LyraMessageKey>;

const ATTACHMENT_MENU_KEYS = {
  files: 'attachmentMenuFiles',
  image: 'attachmentMenuImage',
  camera: 'attachmentMenuCamera',
  audio: 'attachmentMenuAudio',
} as const satisfies Record<LyraAttachmentCapability, LyraMessageKey>;

const OWNED_CAPABILITY_SNAPSHOTS = new WeakSet<object>();

function ownCapabilitySnapshot(values: LyraAttachmentCapability[]): readonly LyraAttachmentCapability[] {
  const snapshot = Object.freeze(values);
  OWNED_CAPABILITY_SNAPSHOTS.add(snapshot);
  return snapshot;
}

const DEFAULT_CAPABILITIES: readonly LyraAttachmentCapability[] = ownCapabilitySnapshot(['files']);
const MAX_ATTACHMENT_CAPABILITIES = 4;
const ATTACHMENT_CAPABILITY_SCAN_LIMIT = 64;

function normalizeCapabilities(value: unknown): readonly LyraAttachmentCapability[] {
  try {
    if (!Array.isArray(value)) return DEFAULT_CAPABILITIES;
    if (OWNED_CAPABILITY_SNAPSHOTS.has(value)) return value as readonly LyraAttachmentCapability[];
    const normalized: LyraAttachmentCapability[] = [];
    const length = Math.min(value.length, ATTACHMENT_CAPABILITY_SCAN_LIMIT);
    for (
      let index = 0;
      index < length && normalized.length < MAX_ATTACHMENT_CAPABILITIES;
      index++
    ) {
      const candidate: unknown = value[index];
      if (
        typeof candidate === 'string' &&
        Object.prototype.hasOwnProperty.call(CAPABILITY_META, candidate) &&
        !normalized.includes(candidate as LyraAttachmentCapability)
      ) {
        normalized.push(candidate as LyraAttachmentCapability);
      }
    }
    return ownCapabilitySnapshot(normalized);
  } catch {
    return DEFAULT_CAPABILITIES;
  }
}

function isCanonicalCapabilitySnapshot(
  source: unknown,
  normalized: readonly LyraAttachmentCapability[],
): source is readonly LyraAttachmentCapability[] {
  // A WeakSet lookup reads no property of `source`, so a hostile value cannot throw here.
  if (typeof source !== 'object' || source === null) return false;
  if (OWNED_CAPABILITY_SNAPSHOTS.has(source)) return true;
  try {
    return (
      Array.isArray(source) &&
      Object.isFrozen(source) &&
      source.length === normalized.length &&
      source.every((item, index) => item === normalized[index])
    );
  } catch {
    return false;
  }
}

export interface LyraAttachmentTriggerEventMap {
  'lr-camera-request': CustomEvent<null>;
  'lr-audio-request': CustomEvent<null>;
  'lr-files': CustomEvent<LyraEventDetailSnapshot<LyraAttachmentFilesDetail>>;
  blur: FocusEvent;
  focus: FocusEvent;
}
/**
 * `<lr-attachment-trigger>` — a compact attach affordance designed for a
 * chat composer's start slot (see `<lr-chat-composer>`'s own `start`
 * slot, which this drops straight into, though this component has no code
 * dependency on it). Its shape adapts to how many attachment `capabilities`
 * are configured:
 *  - Exactly one capability: a single plain icon button ([part='trigger']).
 *    Activating it performs that capability's action directly.
 *  - More than one: a small anchored menu ([part='menu'], composed from
 *    `<lr-dropdown>`/`<lr-menu>`/`<lr-menu-item>`) listing each capability as a row.
 *
 * Two of the four capabilities (`files`, `image`) are file-picker-backed:
 * activating them opens a hidden native `<input type="file">` via a
 * synthetic `.click()`, and the resulting selection is re-emitted as
 * `lr-files`. `accept` is shared across both — `image` defaults it to
 * `'image/*'` unless the `accept` prop overrides it, `files` always uses
 * `accept` as-is (empty means "any file type", matching a bare native
 * `<input type="file">` with no `accept` attribute).
 *
 * **`camera`/`audio` are scope-limited by design.** This component does not
 * implement any camera or microphone capture UI itself — no `getUserMedia` —
 * because that's entirely a host/browser concern with no single right answer
 * (a desktop web app, a mobile PWA, and a native wrapper all want different
 * things here). Activating `camera` fires `lr-camera-request`; activating
 * `audio` fires `lr-audio-request`. The host owns everything from that point
 * on — typically opening `<lr-push-to-talk>` in a `<lr-overlay>`/popover for
 * `audio`, then handing the resulting blob to something like
 * `<lr-attachment-chip>`.
 *
 * The one opt-in exception is `camera-capture`: set it to `'environment'` or
 * `'user'` and, on an engine that supports the native `capture` attribute
 * (phones and tablets), `camera` opens the shared hidden file input with
 * `accept="image/*"` and that `capture` value synchronously inside the
 * activation, so the system camera opens, and the photo arrives as `lr-files`
 * with `capability: 'camera'`. Where `capture` is unsupported (desktop
 * browsers, which would only show a file picker), `camera` still fires
 * `lr-camera-request`, so one host can keep its own camera dialog there.
 *
 * @customElement lr-attachment-trigger
 * @event lr-files - A file-backed capability's hidden file input produced a real selection.
 * `detail: { capability: 'files' | 'image' | 'camera', files, rejected, remainingFiles,
 * remainingTotalSize }` (`'camera'` only while `camera-capture` routed the capture there),
 * the same shape as `lr-file-input`'s. `files` are the picks matching `accept` (a fresh readonly
 * owner-realm `File[]` snapshot rather than the native input's live `FileList`); the rest, which
 * the OS dialog's "All files" filter can let through, are listed in `rejected`. Size and count
 * limits are off unless `max-file-size`, `max-files` or `max-total-size` is set; `remaining*` are
 * `null` while the matching limit is unset.
 * @event lr-camera-request - The `camera` capability was activated. No
 * detail payload — see the class doc's scope note; the host implements the
 * actual capture flow. Not fired when `camera-capture` opens the system camera instead.
 * @event lr-audio-request - The `audio` capability was activated. No
 * detail payload — same request-only scope as `lr-camera-request`; the
 * host implements the actual recording flow (typically `<lr-push-to-talk>`).
 * @event {FocusEvent} focus - Relayed once from the active trigger button as a bubbling, composed
 *   native event.
 * @event {FocusEvent} blur - Relayed once from the active trigger button as a bubbling, composed
 *   native event.
 * @csspart trigger - The single-capability action, a composed `<lr-icon-button>`. Only
 *   rendered when `capabilities.length === 1`. It still owns the accessible name, the activation
 *   and the `title`; its background, radius, hover/press mixes, focus ring and hit-area floor now
 *   come from `--lr-icon-button-*`, retuned by `appearance`/`size`.
 * @csspart trigger-control - The single-capability action's own native `<button>`, forwarded
 *   because the painted surface sits one shadow boundary deeper than `trigger`.
 * @csspart menu-trigger-control - The multi-capability action's own native `<button>`, forwarded
 *   for the same reason.
 * @csspart menu - The `<lr-dropdown>` shell. Only rendered when `capabilities.length > 1`, after the first opening.
 * @csspart menu-trigger - The multi-capability button slotted into `<lr-dropdown>`'s `trigger` slot. Only rendered when `capabilities.length > 1`.
 * @csspart expand-icon - The disclosure chevron inside the multi-capability trigger button. Only rendered when `capabilities.length > 1`.
 * @csspart error - The notice that the capability menu could not be loaded.
 * @csspart hidden-input - The internal native `<input type="file">` that actually opens the OS file
 *   picker. Hidden (`display: none`) by default; exposed as a part only so a consumer can override
 *   that with `::part(hidden-input)` in the unlikely case their integration needs to.
 *
 * The host `aria-label` names either trigger shape; an empty value is ignored, so the control keeps
 * its localized name.
 * @status stable
 * @since 4.0.0
 */
export class LyraAttachmentTrigger extends LyraElement<LyraAttachmentTriggerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    attachmentAdd: LYRA_DEFAULT_attachmentAdd,
    attachmentMenuAudio: LYRA_DEFAULT_attachmentMenuAudio,
    attachmentMenuCamera: LYRA_DEFAULT_attachmentMenuCamera,
    attachmentMenuFiles: LYRA_DEFAULT_attachmentMenuFiles,
    attachmentMenuImage: LYRA_DEFAULT_attachmentMenuImage,
    attachmentTriggerAudio: LYRA_DEFAULT_attachmentTriggerAudio,
    attachmentTriggerCamera: LYRA_DEFAULT_attachmentTriggerCamera,
    attachmentTriggerFiles: LYRA_DEFAULT_attachmentTriggerFiles,
    attachmentTriggerImage: LYRA_DEFAULT_attachmentTriggerImage,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'capabilities',
  ]);

  static override styles = [LyraElement.styles, sizes, styles];

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-files',
  ]);

  /** Which attachment capabilities to offer, in display order. Normalization scans at most 64
   *  candidates and retains the first four unique recognized values, so duplicates and unknown
   *  entries do not consume the four-capability output budget. A single retained entry renders a
   *  plain button; more than one renders a menu. */
  @property({ attribute: false }) capabilities: readonly LyraAttachmentCapability[] = DEFAULT_CAPABILITIES;

  /** Native-file-input-style accept string (e.g. `'image/*'` or
   *  `'.pdf,.docx'`), forwarded to the hidden file input for the
   *  `files`/`image` capabilities — see the class doc for how each uses it. */
  @property({ useDefault: true }) accept = '';

  /** The host `aria-label`: names either trigger shape. An empty value is ignored. */
  @property({ attribute: 'aria-label' }) private hostAccessibleLabel: string | null = null;

  /** Forwards to the internal trigger button(s)' native `title` attribute — a sighted mouse
   *  user's hover tooltip, distinct from the accessible-name (`aria-label`) role.
   *  Applies to both the single-capability `[part=trigger]` button and the multi-capability
   *  `[part=menu-trigger]` button. Unset (the default): no `title` attribute. */
  @property({ attribute: 'trigger-title', converter: optionalStringConverter }) triggerTitle?: string;

  /** Opt-in system-camera capture for the `camera` capability: `'environment'` (rear camera) or
   *  `'user'` (front camera), the native `<input capture>` values. On an engine that supports
   *  `capture` (phones and tablets), activating `camera` opens the hidden file input with
   *  `accept="image/*"` and this `capture` value inside the same user gesture and reports the photo
   *  as `lr-files` with `capability: 'camera'` (non-image picks move to `rejected`). Elsewhere it
   *  keeps firing `lr-camera-request`. Unset (the default) or any other value: `camera` only fires
   *  `lr-camera-request`, unchanged. */
  @property({ attribute: 'camera-capture', converter: optionalStringConverter }) cameraCapture?: LyraAttachmentCameraCapture;

  /** Largest accepted file size in bytes; larger picks are listed in `rejected` with reason
   *  `'size'`. `0` (the default) disables the check; an invalid override falls back to 25 MiB. */
  // numeric-guard-exempt: normalized by classifyFiles() in file-intake.ts
  @property({ converter: blankNumberConverter(0), attribute: 'max-file-size', useDefault: true }) maxFileSize = 0;
  /** Largest number of files accepted per selection; excess picks are rejected with reason
   *  `'maxFiles'`. `0` (the default) disables the check; an invalid override falls back to 100. */
  // numeric-guard-exempt: normalized by classifyFiles() in file-intake.ts
  @property({ converter: blankNumberConverter(0), attribute: 'max-files', useDefault: true }) maxFiles = 0;
  /** Largest combined byte size accepted per selection (`'maxTotalSize'` rejection). `0` (the
   *  default) disables the check; an invalid override falls back to 250 MiB. */
  // numeric-guard-exempt: normalized by classifyFiles() in file-intake.ts
  @property({ converter: blankNumberConverter(0), attribute: 'max-total-size', useDefault: true }) maxTotalSize = 0;

  /** Externally held files to count against `maxFiles`. */
  // numeric-guard-exempt: normalized by classifyFiles() in file-accept.ts via finiteCount()
  @property({ converter: blankNumberConverter(0), attribute: 'held-file-count', useDefault: true }) heldFileCount = 0;
  /** Externally held bytes to count against `maxTotalSize`. */
  // numeric-guard-exempt: normalized by classifyFiles() in file-accept.ts via finiteCount()
  @property({ converter: blankNumberConverter(0), attribute: 'held-total-size', useDefault: true }) heldTotalSize = 0;
  private readonly mimeInputs: { allowed?: unknown; forbidden?: unknown } = {};
  private _allowedMimeTypes: readonly string[] = EMPTY_MIME_TYPES;
  /** Exact MIME types allowed in addition to satisfying `accept`. An empty allowlist admits any
   *  type. Assignment takes a bounded immutable snapshot; assign a new array to change it.
   *  @default EMPTY_MIME_TYPES */
  @property({ attribute: false })
  get allowedMimeTypes(): readonly string[] {
    return this._allowedMimeTypes;
  }
  set allowedMimeTypes(next: readonly string[]) {
    if (next === this.mimeInputs.allowed) return;
    this.mimeInputs.allowed = next;
    const old = this._allowedMimeTypes;
    this._allowedMimeTypes = snapshotMimeTypes(next);
    this.requestUpdate('allowedMimeTypes', old);
  }

  private _forbiddenMimeTypes: readonly string[] = EMPTY_MIME_TYPES;
  /** Exact MIME types rejected even when present in the allowlist. Assignment takes a bounded
   *  immutable snapshot; assign a new array to change it.
   *  @default EMPTY_MIME_TYPES */
  @property({ attribute: false })
  get forbiddenMimeTypes(): readonly string[] {
    return this._forbiddenMimeTypes;
  }
  set forbiddenMimeTypes(next: readonly string[]) {
    if (next === this.mimeInputs.forbidden) return;
    this.mimeInputs.forbidden = next;
    const old = this._forbiddenMimeTypes;
    this._forbiddenMimeTypes = snapshotMimeTypes(next);
    this.requestUpdate('forbiddenMimeTypes', old);
  }

  /** Forwarded to the hidden file input's own `multiple` attribute. */
  @property({ type: Boolean, reflect: true, converter: falseDefaultBooleanConverter }) multiple = false;

  /** Disables the trigger and its menu so no pick can start; reflects to the `disabled` attribute. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** How the trigger fills itself, from the library's one shared `appearance` vocabulary. The
   *  default `'plain'` is exactly the treatment this component shipped before it had the property:
   *  no fill, no border, quiet glyph. `'filled'`/`'filled-outlined'` tint it, `'outlined'` bounds
   *  it, `'accent'` makes it the loud primary affordance in a composer's start slot. Painted
   *  through the composed `<lr-icon-button>`'s own `--lr-icon-button-*` contract, so an ancestor
   *  theme wrapper still wins over every tier. Removing the attribute restores `'plain'`. */
  @property({ reflect: true, useDefault: true, converter: ATTACHMENT_TRIGGER_APPEARANCE })
  appearance: LyraAppearance = 'plain';

  /** Size on the library's shared six-step ladder, accepting the Web Awesome/Shoelace spellings
   *  (`small`/`medium`/`large`) too so a migration stays a tag rename. The tier scales the GLYPH,
   *  never the tappable box: `--lr-icon-button-size` is an accessibility floor, and the ladder's
   *  tightest tiers resolve below WCAG 2.5.8's minimum, so wiring the target to it would let
   *  `size="2xs"` ship an untappable control. To make that trade-off explicitly, set
   *  `--lr-icon-button-size-scope` on this element or an ancestor (or `--lr-theme-icon-button-size`
   *  application-wide): the composed button re-declares `--lr-icon-button-size` itself, so that
   *  name set on this host never reaches it. Removing the attribute restores `'m'`. */
  @property({ reflect: true, useDefault: true, converter: ATTACHMENT_TRIGGER_SIZE })
  size: LyraSize = 'm';

  @query('input[type="file"]') private inputEl?: HTMLInputElement;
  @query(tag('dropdown')) private dropdownEl?: LyraDropdown;
  @query('[part="trigger"], [part="menu-trigger"]')
  private composedTriggerEl?: LyraIconButton;

  /** Projects a consumer-set host `aria-describedby` onto whichever trigger is rendered (single
   *  capability or menu), since idrefs never cross the shadow boundary on their own. The target is
   *  the composed `<lr-icon-button>` host from its first render: it receives element references,
   *  which its own description forwarding carries onto the native control one shadow boundary
   *  deeper, so the description is present as soon as that control renders. One lease owns the
   *  relationship, so a trigger swap or a removed host description releases it instead of leaving
   *  a stale copy behind. */
  private readonly hostDescription = new HostDescription(
    this,
    () => this.composedTriggerEl ?? null,
  );
  /** Defers mounting `<lr-dropdown>`, `<lr-menu>`, and `<lr-menu-item>` until first open. */
  @state() private menuBuilt = false;
  private menuOpenGeneration = 0;
  private restoreTriggerFocus = false;
  private readonly announcements = new AnnouncementSinkController(this);
  private readonly lazyParts = new LazyPartFailures(this, () => this.announcements, () => this.localize('agentQuestionFormLoadFailed'));

  // Which file-backed capability the hidden input's next 'change' event
  // belongs to -- set synchronously right before the synthetic .click(), so
  // one shared <input> can serve both 'files' and 'image' (each wanting a
  // different `accept`) without needing two separate hidden inputs.
  private pendingCapability: LyraAttachmentFilesCapability = 'files';
  private pickerGeneration = 0;
  private pendingPickerGeneration = -1;
  private normalizingVocabulary = false;

  override attributeChangedCallback(
    name: string,
    old: string | null,
    value: string | null,
  ): void {
    super.attributeChangedCallback(name, old, value);
    if (value === null || this.normalizingVocabulary) return;
    if (name === 'appearance') {
      this.normalizingVocabulary = true;
      try {
        ATTACHMENT_TRIGGER_APPEARANCE.normalizeReflected(this, 'appearance', value);
      } finally {
        this.normalizingVocabulary = false;
      }
    } else if (name === 'size') {
      this.normalizingVocabulary = true;
      try {
        ATTACHMENT_TRIGGER_SIZE.normalizeReflected(this, 'size', value);
      } finally {
        this.normalizingVocabulary = false;
      }
    }
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (this.normalizingVocabulary) return;
    if (args[0] === 'appearance') {
      this.normalizingVocabulary = true;
      let normalized: LyraAppearance;
      try {
        normalized = ATTACHMENT_TRIGGER_APPEARANCE.normalizeReflected(this, 'appearance', this.appearance);
        if (normalized !== this.appearance) this.appearance = normalized;
      } finally {
        this.normalizingVocabulary = false;
      }
      if (args[1] === normalized) return;
    } else if (args[0] === 'size') {
      this.normalizingVocabulary = true;
      let normalized: LyraSize;
      try {
        normalized = ATTACHMENT_TRIGGER_SIZE.normalizeReflected(this, 'size', this.size);
        if (normalized !== this.size) this.size = normalized;
      } finally {
        this.normalizingVocabulary = false;
      }
      if (args[1] === normalized) return;
    }
    super.requestUpdate(...args);
  }

  private get effectiveCapabilities(): readonly LyraAttachmentCapability[] {
    return normalizeCapabilities(this.capabilities);
  }

  private get hasFileCapability(): boolean {
    return this.effectiveCapabilities.includes('files') || this.effectiveCapabilities.includes('image')
      || (isCameraCapture(this.cameraCapture) && this.effectiveCapabilities.includes('camera'));
  }

  private canReturnFiles(capability: LyraAttachmentFilesCapability): boolean {
    return this.effectiveCapabilities.includes(capability)
      && (capability !== 'camera' || (isCameraCapture(this.cameraCapture) && this.captureSupported));
  }

  /** Whether this realm's file input implements `capture` -- only touch engines do; a desktop
   *  engine ignores the attribute and would show a plain file picker. */
  private get captureSupported(): boolean {
    const view = this.ownerDocument.defaultView;
    return Boolean(view && 'capture' in view.HTMLInputElement.prototype);
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (changed.has('disabled') && this.disabled) {
      this.menuOpenGeneration++;
      void this.dropdownEl?.hide?.();
    }
    if (changed.has('capabilities')) {
      const normalized = normalizeCapabilities(this.capabilities);
      if (!isCanonicalCapabilitySnapshot(this.capabilities, normalized)) this.capabilities = normalized;
      this.restoreTriggerFocus = normalized.length > 0 && this.shadowRoot?.activeElement != null;
      if (normalized.length <= 1) {
        this.menuOpenGeneration++;
        this.menuBuilt = false;
      }
    }
    if (
      (changed.has('capabilities') || changed.has('cameraCapture'))
      && this.pendingPickerGeneration !== -1
      && !this.canReturnFiles(this.pendingCapability)
    ) this.pendingPickerGeneration = -1;
  }

  protected override scheduleUpdate(): void | Promise<unknown> {
    const pending = this.hostDescription.pending();
    if (pending) return pending.then(() => super.scheduleUpdate());
    return super.scheduleUpdate();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.hostDescription.sync();
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    this.hostDescription.sync();
    if (this.restoreTriggerFocus) {
      this.restoreTriggerFocus = false;
      if (this.isConnected && mayRestoreHostFocus(this, null)) this.composedTriggerEl?.focus({ preventScroll: true });
    }
    if (this.menuBuilt && this.effectiveCapabilities.length > 1) {
      ensureLazyChildren(this, 'attachment-trigger');
    }
  }

  private effectiveAccept(capability: LyraAttachmentFilesCapability): string {
    if (capability === 'camera') return 'image/*';
    return capability === 'image' ? this.accept || 'image/*' : this.accept;
  }

  private activateCapability(capability: LyraAttachmentCapability): void {
    if (this.disabled) return;
    const capture = this.cameraCapture;
    if (capability === 'camera' && !(isCameraCapture(capture) && this.captureSupported)) {
      this.emit('lr-camera-request', null);
      return;
    }
    if (capability === 'audio') {
      this.emit('lr-audio-request', null);
      return;
    }
    this.pendingCapability = capability;
    this.pendingPickerGeneration = ++this.pickerGeneration;
    const input = this.inputEl;
    if (!input) return;
    input.accept = this.effectiveAccept(capability);
    // Imperative like `accept`: one shared input serves every file-backed capability, and only a
    // camera activation may carry `capture`.
    if (capability === 'camera' && isCameraCapture(capture)) input.setAttribute('capture', capture);
    else input.removeAttribute('capture');
    input.click();
  }

  /** The list can change after the trigger was rendered; its click then no longer means `capability`. */
  private onTriggerClick(capability: LyraAttachmentCapability): void {
    const { effectiveCapabilities } = this;
    if (effectiveCapabilities.length === 1 && effectiveCapabilities[0] === capability) this.activateCapability(capability);
  }

  private onMenuSelect = (e: CustomEvent<MenuItemSelectDetail>): void => {
    e.stopPropagation();
    const capability = e.detail.item.value;
    if (Object.prototype.hasOwnProperty.call(CAPABILITY_META, capability)
      && this.effectiveCapabilities.includes(capability as LyraAttachmentCapability)) {
      this.activateCapability(capability as LyraAttachmentCapability);
    }
  };

  private onInputChange = (e: Event): void => {
    e.stopPropagation();
    const input = e.target as HTMLInputElement;
    if (input !== this.inputEl) {
      input.value = '';
      return;
    }
    const selected = input.files;
    const generation = this.pendingPickerGeneration;
    this.pendingPickerGeneration = -1;
    if (
      this.isConnected
      && generation === this.pickerGeneration
      && !this.disabled
      && this.canReturnFiles(this.pendingCapability)
      && selected
      && selected.length > 0
    ) {
      const accept = this.effectiveAccept(this.pendingCapability);
      const allowed = this.allowedMimeTypes;
      const forbidden = this.forbiddenMimeTypes;
      const typeAllowed = allowed.length || forbidden.length ? mimeTypeFilter(allowed, forbidden) : undefined;
      const result = classifyFiles({
        accept, maxFiles: this.maxFiles, maxFileSize: this.maxFileSize, maxTotalSize: this.maxTotalSize,
        heldFileCount: this.heldFileCount, heldTotalSize: this.heldTotalSize,
      }, Array.from(selected), true, [], false, typeAllowed);
      // A File identity that matched the type filter cannot also be a type rejection.
      const matched = new Set(result.files);
      for (const entry of result.rejected) if (entry.reason !== 'type') matched.add(entry.file);
      const rejected = result.rejected.filter(entry => entry.reason !== 'type' || !matched.has(entry.file));
      this.emit('lr-files', { ...result, capability: this.pendingCapability, rejected });
    }
    // Clearing `.value` (not just leaving the stale selection in place)
    // means re-picking the exact same file still fires another 'change'
    // event next time, matching <lr-file-input>'s identical reset.
    input.value = '';
  };

  override disconnectedCallback(): void {
    this.pendingPickerGeneration = -1;
    this.pickerGeneration++;
    this.menuOpenGeneration++;
    void this.dropdownEl?.hide?.();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.announcements.adopted();
  }
  private onControlFocus = (event: FocusEvent): void => {
    relayFocusEvent(this, event);
  };
  private onControlBlur = (event: FocusEvent): void => {
    relayFocusEvent(this, event);
  };
  private stopInternalEvent = (event: Event): void => {
    event.stopPropagation();
  };

  private readonly onDeferredMenuTriggerClick = (): void => {
    if (this.disabled) return;
    void this.openDeferredMenu();
  };

  private readonly onDeferredMenuTriggerKeyDown = (event: KeyboardEvent): void => {
    if (this.disabled || event.defaultPrevented || shouldIgnoreNavigationKey(event) || event.shiftKey) return;
    const focus = event.key === 'ArrowDown' ? 'first' : event.key === 'ArrowUp' ? 'last' : undefined;
    if (!focus) return;
    event.preventDefault();
    void this.openDeferredMenu(focus);
  };

  /** Loads the menu elements before the working trigger is replaced; after a failure it stays, so the next use retries. */
  private async buildMenu(): Promise<boolean> {
    const probe = this.ownerDocument.createElement('div');
    // Only missing elements: whether any is left tells an entry without loaders from a finished load.
    for (const name of ['dropdown', 'menu-item']) {
      if (!isDefinedForRoot(this.renderRoot, tag(name))) probe.append(this.ownerDocument.createElement(tag(name)));
    }
    if (missingInScope(this.renderRoot, [tag('dropdown'), tag('menu'), tag('menu-item')]).length > 0) {
      this.lazyParts.settle('menu', false, true);
      return false;
    }
    const load = this.lazyParts.children('attachment-trigger', probe, 'menu', true);
    if (!load) {
      // An entry that registers only the class leaves the menu elements to the application.
      if (probe.childElementCount) {
        this.lazyParts.settle('menu', false, true);
        return false;
      }
      await this.replaceTrigger(() => this.updateComplete);
      return true;
    }
    const build = load.then(async (loaded) => {
      if (!loaded || this.disabled || !this.isConnected || this.effectiveCapabilities.length < 2) return false;
      await this.replaceTrigger(() => super.getUpdateComplete());
      return true;
    });
    trackLazyChildLoad(this, build);
    return build;
  }

  /** The menu brings its own trigger, which takes over the focus only if the replaced one still has it. */
  private async replaceTrigger(rendered: () => Promise<unknown>): Promise<void> {
    const focused = this.shadowRoot?.activeElement != null;
    this.menuBuilt = true;
    await rendered();
    if (focused && this.isConnected && this.shadowRoot?.activeElement == null) this.composedTriggerEl?.focus({ preventScroll: true });
  }

  private async openDeferredMenu(focus?: 'first' | 'last'): Promise<void> {
    const generation = ++this.menuOpenGeneration;
    if (!this.menuBuilt && !await this.buildMenu()) return;
    await this.updateComplete;
    if (generation !== this.menuOpenGeneration || this.disabled || !this.isConnected) return;
    const dropdown = this.dropdownEl;
    if (!dropdown) return;
    await dropdown.updateComplete;
    await Promise.resolve();
    await dropdown.updateComplete;
    if (generation !== this.menuOpenGeneration || this.disabled || !this.isConnected) return;
    const menu = this.renderRoot.querySelector<LyraMenu>(tag('menu'));
    if (focus && menu) {
      await menu.updateComplete;
      if (generation === this.menuOpenGeneration && !this.disabled && this.isConnected) {
        menu.focusContained?.(focus);
      }
      return;
    }
    // In another window's document the elements may not be defined.
    await dropdown.show?.();
  }

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.composedTriggerEl?.focus(options);
  }

  override blur(): void {
    this.composedTriggerEl?.blur();
  }

  override click(): void {
    if (deferClick(this)) return;
    this.composedTriggerEl?.click();
  }

  private renderHiddenInput(): TemplateResult {
    return html`<input
        part="hidden-input"
        type="file"
        tabindex="-1"
        aria-hidden="true"
        ?multiple=${this.multiple}
        ?disabled=${this.disabled}
        @input=${(event: Event) => event.stopPropagation()}
        @change=${this.onInputChange}
      />`;
  }

  private renderSingleTrigger(capability: LyraAttachmentCapability): TemplateResult {
    const meta = CAPABILITY_META[capability];
    const label = normalizeLabel(this.hostAccessibleLabel) ?? this.localize(ATTACHMENT_TRIGGER_KEYS[capability]);
    return html`<lr-icon-button
        .strings=${this.strings}
        part="trigger"
        exportparts="button:trigger-control"
        class="trigger-button"
        aria-label=${label}
        title=${this.triggerTitle ?? nothing}
        ?disabled=${this.disabled}
        @keydown=${preventHeldPress}
        @click=${() => this.onTriggerClick(capability)}
        @focus=${this.onControlFocus}
        @blur=${this.onControlBlur}
      >${meta.icon()}</lr-icon-button>`;
  }

  private renderMenu(): TemplateResult {
    const addLabel = this.localize('attachmentAdd');
    const accessibleLabel = normalizeLabel(this.hostAccessibleLabel) ?? addLabel;
    if (!this.menuBuilt) {
      return html`<lr-icon-button
          .strings=${this.strings}
          part="menu-trigger"
          exportparts="button:menu-trigger-control"
          class="trigger-button"
          aria-label=${accessibleLabel}
          aria-haspopup="menu"
          aria-expanded="false"
          title=${this.triggerTitle ?? nothing}
          ?disabled=${this.disabled}
          @click=${this.onDeferredMenuTriggerClick}
          @keydown=${this.onDeferredMenuTriggerKeyDown}
          @focus=${this.onControlFocus}
          @blur=${this.onControlBlur}
        >${paperclipIcon()}<span part="expand-icon" aria-hidden="true">${chevronIcon()}</span></lr-icon-button
      >`;
    }
    return html`<lr-dropdown without-arrow
        part="menu"
        .strings=${this.strings}
        ?disabled=${this.disabled}
        @lr-show=${this.stopInternalEvent}
        @lr-after-show=${this.stopInternalEvent}
        @lr-hide=${this.stopInternalEvent}
        @lr-after-hide=${this.stopInternalEvent}
      ><lr-icon-button
          .strings=${this.strings}
          slot="trigger"
          part="menu-trigger"
          exportparts="button:menu-trigger-control"
          class="trigger-button"
          aria-label=${accessibleLabel}
          title=${this.triggerTitle ?? nothing}
          ?disabled=${this.disabled}
          @focus=${this.onControlFocus}
          @blur=${this.onControlBlur}
        >${paperclipIcon()}<span part="expand-icon" aria-hidden="true">${chevronIcon()}</span></lr-icon-button
        ><lr-menu label=${accessibleLabel} .strings=${this.strings} @lr-select=${this.onMenuSelect} @focus=${this.onControlFocus} @blur=${this.onControlBlur}
          >${this.effectiveCapabilities.map((capability) => {
            const meta = CAPABILITY_META[capability];
            return html`<lr-menu-item value=${capability} ?disabled=${this.disabled}
              ><span slot="icon">${meta.icon()}</span>${this.localize(ATTACHMENT_MENU_KEYS[capability])}</lr-menu-item
            >`;
          })}</lr-menu
        ></lr-dropdown
      >`;
  }

  override render(): TemplateResult {
    const capabilities = this.effectiveCapabilities;
    const single = capabilities.length === 1;
    const multi = capabilities.length > 1;
    // A held press belongs to its original button even when the action changes before release.
    return html`${single ? keyed(capabilities[0], this.renderSingleTrigger(capabilities[0]!)) : nothing}${multi
      ? this.renderMenu()
      : nothing}${multi ? this.lazyParts.render() : nothing}${this.hasFileCapability ? this.renderHiddenInput() : nothing}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-attachment-trigger': LyraAttachmentTrigger;
  }
}
