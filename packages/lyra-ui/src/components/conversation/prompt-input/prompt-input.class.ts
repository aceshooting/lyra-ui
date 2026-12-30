import { tag } from '../../../internal/prefix.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { firstByIdentityMemo } from '../../../internal/collection-identity.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { chevronIcon } from '../../../internal/icons.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { AutocorrectState, setNativeRangeText, nativeAutocorrectAttribute } from '../../../internal/native-text-control.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { inputLossKey, syncInputLimit } from '../../../internal/input-limit-announcement.js';
import { collectionSupport, publicCollectionTruncation, type CollectionTruncation } from '../../../internal/collection-snapshot.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { warnDeprecatedUsage } from '../../../internal/dev-mode-attribute-warning.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import type { DocumentRef } from '../../../ai/types.js';
import {
  autocorrectConverter,
  literalSetConverter,
  spellcheckFromAttributeConverter,
  blankNumberConverter,
  declaredDefaultConverter,
  optionalStringConverter,
  viewAccessors,
} from '../../../internal/converters.js';
import { frameConverter } from '../../../internal/variants.js';
import {
  LyraElement,
  type LyraEmitArgs,
} from '../../../internal/lyra-element.js';
import { lengthLimitConverter } from '../../../internal/length-constraints.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { activeFocusFromHost, shadowFocusTarget } from '../../../internal/active-element.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { normalizeCatalog } from '../../../internal/catalog-picker.js';
import { composedContains } from '../../../internal/composed-tree.js';
import type {
  LyraAttachmentCapability,
  LyraAttachmentFilesDetail,
} from '../../media/attachment-trigger/attachment-trigger.class.js';
import type { LyraSourceEntry } from '../../retrieval/source-picker/source-picker.class.js';
export type { LyraSourceEntry } from '../../retrieval/source-picker/source-picker.class.js';
import {
  canonicalIdentityList,
} from '../../retrieval/retrieval-identity.js';
import { HostDescription } from '../../../internal/host-description.js';
import type {
  LyraMentionItem,
  LyraMentionPopover,
  LyraMentionSelectDetail,
} from '../../utility/mention-popover/mention-popover.class.js';
import { ownedMentionPopovers } from '../../../internal/mention-binding.js';
import { normalizeChatComposerStatus } from '../../../internal/chat-composer-status.js';
import type {
  ChatComposerActionsLayout,
  ChatComposerToolbarAlign,
  ChatComposerToolbarOverflow,
  ChatComposerToolbarPlacement,
  ChatComposerFrame,
  ChatComposerSelectionDirection,
  ChatComposerStatus,
  ChatComposerWrap,
  LyraChatComposer,
} from '../chat-composer/chat-composer.class.js';
import type {
  LyraCatalog,
  LyraModelCatalogEntry,
} from '../model-select/model-select.class.js';
import type { PromptQueueItem } from '../prompt-queue/prompt-queue.class.js';
export type { PromptQueueItem } from '../prompt-queue/prompt-queue.class.js';
import type { PromptQueueChangeDetail } from '../prompt-queue/prompt-queue.class.js';
import {
  projectPromptQueueItems,
  toPromptQueueItem,
} from '../../../internal/prompt-queue-projection.js';
import type {
  LyraAttachmentIdDetail,
  LyraAttachmentPreviewRequestDetail,
  LyraAttachmentUploadStatus,
} from '../../media/attachment-chip/attachment-chip.class.js';
import type { LyraVoiceCatalogEntry } from '../voice-picker/voice-picker.class.js';
export type { LyraVoiceCatalogEntry } from '../voice-picker/voice-picker.class.js';
import { styles } from './prompt-input.styles.js';
import { CATALOG_PICKER_CHILD_EVENTS, containShadowChildEvents } from '../../../internal/child-event-containment.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_promptInputAttachments, LYRA_DEFAULT_promptInputCollectionLimit, LYRA_DEFAULT_promptInputControls, LYRA_DEFAULT_promptInputInputLimit, LYRA_DEFAULT_promptInputLabel, LYRA_DEFAULT_promptInputSources } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_inputTooLong, LYRA_DEFAULT_inputTooShort, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const promptItemId = (item: { id: string }): string => item.id;

const PROMPT_INPUT_ACTIONS_LAYOUT = literalSetConverter<ChatComposerActionsLayout>(
  ['inline', 'stacked', 'below'],
  'inline',
);
const PROMPT_INPUT_TOOLBAR_PLACEMENT = literalSetConverter<ChatComposerToolbarPlacement>(
  ['above', 'actions'],
  'above',
);
const PROMPT_INPUT_TOOLBAR_ALIGN = literalSetConverter<ChatComposerToolbarAlign>(
  ['start', 'end'],
  'start',
);
const PROMPT_INPUT_TOOLBAR_OVERFLOW = literalSetConverter<ChatComposerToolbarOverflow>(
  ['wrap', 'collapse'],
  'wrap',
);

const PROMPT_INPUT_COLLECTION_LIMIT_PROPERTIES: readonly string[] = Object.freeze([
  'attachments',
  'attachmentCapabilities',
  'queue',
  'sources',
  'selectedSourceIds',
]);
const PROMPT_INPUT_COLLECTION_LIMIT_SET: ReadonlySet<string> = new Set(PROMPT_INPUT_COLLECTION_LIMIT_PROPERTIES);

const EMPTY_PROJECTED_PROMPT_QUEUE: {
  readonly items: readonly PromptQueueItem[];
  readonly omittedAttachments: number;
} = Object.freeze({
  items: Object.freeze([]),
  omittedAttachments: 0,
});

export interface LyraPromptSuggestion extends LyraMentionItem {
  /** Inserted after the trigger, or in its place with `replaceTrigger`. Defaults to `label`. */
  insertText?: string;
}

export interface LyraPromptInputAttachment extends Omit<DocumentRef, 'id'> {
  attachmentId: string;
  file?: File;
  /** File size in bytes, forwarded to the rendered attachment chip. */
  bytes?: number;
  status?: LyraAttachmentUploadStatus;
  progress?: number;
}

interface ActiveSuggestion {
  trigger: '@' | '/';
  start: number;
  query: string;
  items: readonly LyraPromptSuggestion[];
}

export interface LyraPromptInputEventMap {
  input: InputEvent;
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
  'lr-input': CustomEvent<{ value: string }>;
  'lr-change': CustomEvent<{ value: string }>;
  'lr-submit': CustomEvent<{ value: string }>;
  'lr-stop': CustomEvent<null>;
  'lr-mention-select': CustomEvent<{
    suggestionId: string;
    index: number;
    label: string;
    trigger: '@' | '/';
  }>;
  'lr-attachments-add': CustomEvent<LyraEventDetailSnapshot<LyraAttachmentFilesDetail>>;
  'lr-attachment-remove': CustomEvent<LyraAttachmentIdDetail>;
  'lr-model-change': CustomEvent<{ value: string; inCatalog: boolean }>;
  'lr-voice-change': CustomEvent<{ value: string; inCatalog: boolean }>;
  'lr-sources-change': CustomEvent<LyraEventDetailSnapshot<{ selectedSourceIds: string[] }>>;
  'lr-queue-change': CustomEvent<LyraEventDetailSnapshot<PromptQueueChangeDetail>>;
  'lr-send-now': CustomEvent<LyraEventDetailSnapshot<{ item: PromptQueueItem }>>;
  'lr-camera-request': CustomEvent<null>;
  'lr-audio-request': CustomEvent<null>;
  'lr-attachment-retry': CustomEvent<LyraAttachmentIdDetail>;
  'lr-attachment-preview-request': CustomEvent<LyraAttachmentPreviewRequestDetail>;
  'lr-preview-request': CustomEvent<{ voiceId: string; previewUrl?: string }>;
  'lr-preview-change': CustomEvent<{ voiceId: string | null }>;
}

type LyraPromptInputCustomEventName = Exclude<
  keyof LyraPromptInputEventMap,
  'input' | 'change' | 'focus' | 'blur'
>;

/**
 * `<lr-prompt-input>` — a composed AI prompt surface combining the chat composer with attachments,
 * model and voice selection, retrieval sources, mentions, slash commands, and a queued-turn list.
 * It performs no upload, model call, retrieval, or persistence.
 *
 * Deliberately not form-associated: this is a composite application interaction whose complete
 * state includes attachments, source scope, model, voice, and queued turns, not one successful
 * string form entry. Observe `lr-input` for controlled text and handle `lr-submit` as the
 * submission request. `label` names the prompt section; it is not generic field chrome. A host
 * `aria-describedby` describes the composed textarea.
 *
 * The composed text surface exposes the same native editing-assistance, selection, and range-edit
 * APIs as `<lr-chat-composer>`. Silent `setRangeText()` calls keep this outer `value` synchronized
 * without emitting `lr-input`; selection APIs are no-ops before the nested textarea renders.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 * Attachment ids are unique, nonempty occurrence identities; malformed rows and later duplicate
 * ids are omitted before chip rendering or attachment events, with the first occurrence winning.
 *
 * @customElement lr-prompt-input
 * @slot controls - Replaces the data-driven model, voice, and source controls.
 * @slot start - Attachment-control content rendered before the textarea. Replaces the default
 *   attachment trigger.
 * @slot toolbar - Auxiliary controls forwarded to the composed composer; toolbarPlacement selects
 * the upper toolbar or, with actionsLayout below, the bottom action row.
 * @slot toolbar-overflow - Reserved for `toolbar-overflow="collapse"`: toolbar controls that do not fit are
 * moved here and back by their `slot` attribute. Put controls in `toolbar`.
 * @slot chips - Replaces the data-driven attachment chips.
 * @slot end - Custom send/stop action replacing the built-in composer action.
 * @slot footer - Content below the composer.
 * @event input - One native `InputEvent` for a user edit of the primary prompt value.
 * @event change - One native `Event` when the primary prompt edit is committed.
 * @event focus - One native `FocusEvent` relayed only from the primary prompt textarea, not from
 *   any composed control (model/voice picker, attachment trigger, prompt queue).
 * @event blur - One native `FocusEvent` relayed only from the primary prompt textarea, not from
 *   any composed control.
 * @event lr-input - Prompt text changed. `detail: { value }`.
 * @event lr-change - Prompt text edit was committed. `detail: { value }`.
 * @event lr-submit - Prompt submission was requested. `detail: { value }`.
 * @event lr-stop - Stop generation was requested.
 * @event lr-mention-select - A mention or slash command was inserted.
 * @event lr-attachments-add - Files were selected. `detail: { files, capability, rejected,
 *   remainingFiles, remainingTotalSize }`, forwarded from `lr-attachment-trigger`'s `lr-files`.
 * @event lr-attachment-remove - Attachment removal was requested. `detail: { attachmentId }`.
 * @event lr-model-change - Model selection changed; `model` already holds it. `detail: { value, inCatalog }`.
 * @event lr-voice-change - Voice selection changed; `voice` already holds it. `detail: { value, inCatalog }`.
 * @event lr-sources-change - Retrieval source selection changed; `selectedSourceIds` already holds
 *   it. `detail: { selectedSourceIds }`.
 * @event lr-queue-change - The queued prompts changed.
 * @event lr-send-now - Immediate submission of a queued prompt was requested. `detail: { item }`.
 * @event lr-camera-request - Camera capture was requested.
 * @event lr-audio-request - Audio capture was requested.
 * @event lr-attachment-retry - Retrying an attachment was requested. `detail: { attachmentId }`.
 * @event lr-attachment-preview-request - Cancelable preview request.
 *   `detail: { attachmentId, name, mimeType, src }`.
 * @event lr-preview-request - Cancelable voice-preview request forwarded from `<lr-voice-picker>`.
 *   `detail: { voiceId, previewUrl? }`.
 * @event lr-preview-change - Voice-preview playback state changed in `<lr-voice-picker>`.
 *   `detail: { voiceId }`.
 * @csspart base - The prompt surface.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart limit - Suggestions or catalog loss at this wrapper's input boundary.
 * @csspart controls - Model, voice, and source controls.
 * @csspart sources - The collapsible source-picker region.
 * @csspart sources-summary - The source-picker disclosure.
 * @csspart source-picker - The composed source picker.
 * @csspart queue - The composed prompt queue.
 * @csspart queue-base - Forwarded `base` of the composed `<lr-prompt-queue>`.
 * @csspart queue-heading - Forwarded `heading` of the composed `<lr-prompt-queue>`.
 * @csspart queue-list - Forwarded `list` of the composed `<lr-prompt-queue>`.
 * @csspart queue-item - Forwarded `item` of the composed `<lr-prompt-queue>`.
 * @csspart queue-editor - Forwarded `editor` of the composed `<lr-prompt-queue>`.
 * @csspart queue-actions - Forwarded `actions` of the composed `<lr-prompt-queue>`.
 * @csspart queue-action - Forwarded `action` of the composed `<lr-prompt-queue>`.
 * @csspart composer - The composed chat composer.
 * @csspart composer-base - Forwarded `base` of the composed `<lr-chat-composer>`.
 * @csspart composer-toolbar - Forwarded `toolbar` of the composed `<lr-chat-composer>`.
 * @csspart composer-row - Forwarded `row` of the composed `<lr-chat-composer>`.
 * @csspart composer-textarea - Forwarded `textarea` of the composed `<lr-chat-composer>`.
 * @csspart composer-action-button - Forwarded `action-button` of the composed `<lr-chat-composer>`.
 * @csspart start - The composer's `start` attachment control, or its default attachment trigger.
 * @csspart chips - The attachment-chip tray.
 * @csspart footer - The footer slot.
 * @cssprop [--lr-prompt-input-control-width=var(--lr-size-12rem)] - Preferred width of each generated
 *   model, voice, and source control before wrapping.
 * @status stable
 * @since 7.0.0
 */
export class LyraPromptInput extends LyraElement<LyraPromptInputEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    inputTooLong: LYRA_DEFAULT_inputTooLong,
    inputTooShort: LYRA_DEFAULT_inputTooShort,
    promptInputAttachments: LYRA_DEFAULT_promptInputAttachments,
    promptInputCollectionLimit: LYRA_DEFAULT_promptInputCollectionLimit,
    promptInputControls: LYRA_DEFAULT_promptInputControls,
    promptInputInputLimit: LYRA_DEFAULT_promptInputInputLimit,
    promptInputLabel: LYRA_DEFAULT_promptInputLabel,
    promptInputSources: LYRA_DEFAULT_promptInputSources,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'attachments',
    'attachmentCapabilities',
    'mentionItems',
    'commandItems',
    'modelCatalog',
    'voiceCatalog',
    'sources',
    'selectedSourceIds',
    'queue',
  ]);
  /** Queue items may carry opaque host metadata. Keep each admitted source identity only while the
   *  canonical projection copies its closed row schema once, rather than deep-cloning unknown data. */
  protected static override readonly identityCollectionProperties = Object.freeze(['queue']);

  static override properties = {
    ...viewAccessors('selectionStart', 'selectionEnd', 'selectionDirection'),
  };

  static override styles = [LyraElement.styles, missingNoticeStyles, styles];

  /** The embedded model, voice and source pickers report their own value commits, requests and
   *  popup lifecycle; this composer re-emits commits as `lr-model-change`, `lr-voice-change` and
   *  `lr-sources-change`, so none of those child events reaches the host under its own generic name. */
  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    containShadowChildEvents(root, [
      ...CATALOG_PICKER_CHILD_EVENTS,
      'lr-input',
      'lr-filter',
      'lr-invalid',
      'lr-clear',
      'lr-selection-change-request',
    ]);
    return root;
  }
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-attachments-add',
    'lr-sources-change',
    'lr-queue-change',
    'lr-send-now',
  ]);
  /** Prompt-queue metadata is opaque caller state; retain it while freezing the forwarding
   * envelope instead of recursively reflecting a detail the child has already canonicalized. */
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-send-now': Object.freeze(['item']),
  });
  protected static override readonly identityEventDetailCollectionItems = Object.freeze({
    'lr-queue-change': Object.freeze(['items']),
  });
  private readonly inputLimitAnnouncements = new AnnouncementSinkController(this);
  private get inputLosses(): readonly (CollectionTruncation | undefined)[] {
    return LyraPromptInput.ownedCollectionProperties.map((name) => publicCollectionTruncation(this, name));
  }
  private inputLimitMessageFor(
    losses: readonly (CollectionTruncation | undefined)[],
    queueAttachmentLoss: number,
  ): string {
    if (queueAttachmentLoss > 0) return this.localize('promptInputCollectionLimit');
    let hasLoss = false;
    for (let index = 0; index < LyraPromptInput.ownedCollectionProperties.length; index++) {
      if (!losses[index]) continue;
      if (PROMPT_INPUT_COLLECTION_LIMIT_SET.has(LyraPromptInput.ownedCollectionProperties[index]!)) {
        return this.localize('promptInputCollectionLimit');
      }
      hasLoss = true;
    }
    return hasLoss ? this.localize('promptInputInputLimit') : '';
  }
  private hasAnyCollectionLoss(): boolean {
    for (const name of LyraPromptInput.ownedCollectionProperties) {
      if (publicCollectionTruncation(this, name)) return true;
    }
    return false;
  }
  private get inputLimitMessage(): string {
    if (Array.isArray(this.queue) && this.queue.length > 0 && this.projectedQueue().omittedAttachments > 0) {
      return this.localize('promptInputCollectionLimit');
    }
    if (!this.hasAnyCollectionLoss()) return '';
    for (const name of PROMPT_INPUT_COLLECTION_LIMIT_PROPERTIES) {
      if (publicCollectionTruncation(this, name)) {
        return this.localize('promptInputCollectionLimit');
      }
    }
    for (const name of LyraPromptInput.ownedCollectionProperties) {
      if (!PROMPT_INPUT_COLLECTION_LIMIT_SET.has(name) && publicCollectionTruncation(this, name)) {
        return this.localize('promptInputInputLimit');
      }
    }
    return '';
  }
  private syncInputLimitAnnouncement(): void {
    const queueAttachmentLoss = Array.isArray(this.queue) && this.queue.length > 0 ? this.projectedQueue().omittedAttachments : 0;
    if (queueAttachmentLoss === 0 && !this.hasAnyCollectionLoss()) {
      // Recorded even without a loss: the first observation is silent, a later loss is announced.
      syncInputLimit(this.inputLimitAnnouncements, '', '');
      return;
    }
    const losses = this.inputLosses;
    const key = `${losses.map((loss) => inputLossKey(loss)).join('|')}|${queueAttachmentLoss}`;
    syncInputLimit(
      this.inputLimitAnnouncements,
      key,
      this.inputLimitMessageFor(losses, queueAttachmentLoss),
    );
  }
  private _value = '';
  /** Current text of the composed composer (controlled; reflects edits and suggestion insertions). */
  @property({ converter: declaredDefaultConverter('') })
  get value(): string {
    return this._value;
  }
  set value(next: string) {
    if (next === this._value) return;
    const old = this._value;
    this._value = next;
    // At once, so that a selection or range call later in the same task works on this text.
    const { composer } = this;
    if (this.hasUpdated && composer && composer.value !== next) composer.value = next;
    this.requestUpdate('value', old);
  }
  private statusValue: ChatComposerStatus = 'idle';
  /** Forwarded composer state. Invalid input reads as the safe idle state without rewriting this host's attribute. */
  @property()
  get status(): ChatComposerStatus {
    return this.statusValue;
  }
  set status(value: ChatComposerStatus) {
    const previous = this.statusValue;
    this.statusValue = normalizeChatComposerStatus(value);
    this.requestUpdate('status', previous);
  }
  /** Placeholder text forwarded to the composed composer. */
  @property({ converter: declaredDefaultConverter('') }) placeholder = '';
  /** Disables editing, suggestions and actions in the composed composer and its controls. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Makes the composed prompt controls read-only while keeping source inspection, queue
   *  pagination, and attachment previews available; suggestion insertion is also blocked. Reflects
   *  to the `readonly` attribute. */
  @property({ type: Boolean, reflect: true, attribute: 'readonly' }) readonly =
    false;
  /** Minimum character count forwarded to the composed textarea. */
  // numeric-guard-exempt: pass-through to <lr-chat-composer>, which applies normalizeLengthLimit().
  @property({ converter: lengthLimitConverter, attribute: 'minlength' }) minlength?: number | undefined;
  /** Maximum character count forwarded to the composed textarea. */
  // numeric-guard-exempt: same <lr-chat-composer> pass-through as minlength above.
  @property({ converter: lengthLimitConverter, attribute: 'maxlength' }) maxlength?: number | undefined;

  /** Whether the text can only be read. @deprecated Use `readonly`. */
  @property({ attribute: false })
  get readOnly(): boolean { return this.readonly; }
  set readOnly(next: boolean) {
    warnDeprecatedUsage(this, 'property', 'readOnly', 'readonly');
    this.readonly = next;
  }
  /** Minimum length of the text. @deprecated Use `minlength`. */
  @property({ attribute: false })
  get minLength(): number | undefined { return this.minlength; }
  set minLength(next: number | undefined) {
    warnDeprecatedUsage(this, 'property', 'minLength', 'minlength');
    this.minlength = next;
  }
  /** Maximum length of the text. @deprecated Use `maxlength`. */
  @property({ attribute: false })
  get maxLength(): number | undefined { return this.maxlength; }
  set maxLength(next: number | undefined) {
    warnDeprecatedUsage(this, 'property', 'maxLength', 'maxlength');
    this.maxlength = next;
  }
  /** Forwarded to the composed composer: plain Enter inserts a newline instead of submitting. */
  @property({ type: Boolean, attribute: 'without-enter-submit' }) withoutEnterSubmit = false;
  /** Forwarded to the composed composer: gates Send without disabling the textarea or Stop. */
  @property({ type: Boolean, attribute: 'submit-disabled' }) submitDisabled = false;
  /** Forwarded to the composed composer: a busy composer shows a disabled Send instead of Stop. */
  @property({ type: Boolean, attribute: 'without-stop' }) withoutStop = false;
  /** Forwarded to the composed composer: `'plain'` removes its border, background and padding.
   * @default 'card' */
  @property({ reflect: true, useDefault: true, converter: frameConverter })
  frame: ChatComposerFrame = 'card';

  /** Forwarded to the composed composer: `'stacked'` arranges `start` above `end` beside the textarea;
   *  `'below'` puts both on one row under a full-width textarea.
   * @default 'inline' */
  @property({
    reflect: true,
    useDefault: true,
    attribute: 'actions-layout',
    converter: PROMPT_INPUT_ACTIONS_LAYOUT,
  })
  actionsLayout: ChatComposerActionsLayout = 'inline';

  /** Forwarded toolbar position; data-driven model/voice/source controls remain above the composer.
   * @default 'above' */
  @property({
    reflect: true,
    useDefault: true,
    attribute: 'toolbar-placement',
    converter: PROMPT_INPUT_TOOLBAR_PLACEMENT,
  })
  toolbarPlacement: ChatComposerToolbarPlacement = 'above';

  /** Forwarded toolbar alignment. `'end'` places a bottom-row toolbar beside the end actions.
   * @default 'start' */
  @property({
    reflect: true,
    useDefault: true,
    attribute: 'toolbar-align',
    converter: PROMPT_INPUT_TOOLBAR_ALIGN,
  })
  toolbarAlign: ChatComposerToolbarAlign = 'start';

  /** What the forwarded toolbar does when its controls do not fit on one row. `'wrap'` continues them on
   *  further rows. `'collapse'` keeps one row: the controls first get a `data-compact` attribute, and
   *  trailing ones that still do not fit move into a popup behind one button.
   *  @default 'wrap' */
  @property({
    reflect: true,
    useDefault: true,
    attribute: 'toolbar-overflow',
    converter: PROMPT_INPUT_TOOLBAR_OVERFLOW,
  })
  toolbarOverflow: ChatComposerToolbarOverflow = 'wrap';
  /** Minimum visible rows forwarded to the composed composer (default `1`). */
  // numeric-guard-exempt: pass-through to <lr-chat-composer>, which normalizes its row limits.
  @property({ converter: blankNumberConverter(1), attribute: 'min-rows' }) minRows = 1;
  /** Maximum rows forwarded to the composed composer before it scrolls (default `8`). */
  // numeric-guard-exempt: same <lr-chat-composer> pass-through as minRows above.
  @property({ converter: blankNumberConverter(8), attribute: 'max-rows' }) maxRows = 8;

  /** Forwarded to the composed native textarea. `spellcheck="false"` parses case-insensitively as
   *  `false`, matching the textarea's true default while remaining usable from plain HTML. */
  @property({ converter: spellcheckFromAttributeConverter }) override spellcheck =
    true;
  /** Forwarded to the composed native textarea's own `autocapitalize`. Empty string omits the
   * attribute and preserves the browser default. */
  @property({ converter: declaredDefaultConverter('') }) override autocapitalize = '';
  private readonly autocorrectState = new AutocorrectState(this, true);
  /** Native autocorrect state forwarded through the composer. Reads are boolean; writes accept
   * boolean or the legacy `'off'`/`'false'` strings.
   * @default true
   */
  @property({ converter: autocorrectConverter })
  override get autocorrect(): boolean {
    return this.autocorrectState.value;
  }
  override set autocorrect(next: boolean | string) {
    this.autocorrectState.set(next);
  }
  /** Native wrapping behavior forwarded to the composed textarea. */
  @property({ converter: declaredDefaultConverter('soft') }) wrap: ChatComposerWrap = 'soft';
  /** Native autocomplete hint forwarded to the composed textarea. */
  @property({ converter: declaredDefaultConverter('') }) autocomplete = '';
  /** Virtual-keyboard input hint forwarded to the composed textarea. */
  @property({ attribute: 'inputmode', converter: declaredDefaultConverter('') }) override inputMode = '';
  /** Virtual-keyboard enter-action hint forwarded to the composed textarea. */
  @property({ attribute: 'enterkeyhint', converter: declaredDefaultConverter('') }) override enterKeyHint = '';
  /** Attachment chips keyed by unique, nonempty `attachmentId`; the first duplicate wins. */
  @property({ attribute: false })
  attachments: readonly LyraPromptInputAttachment[] = [];
  /** Attachment kinds the attach control offers (`files`, `image`, `audio`); defaults to all three. */
  @property({ attribute: false })
  attachmentCapabilities: readonly LyraAttachmentCapability[] = [
    'files',
    'image',
    'audio',
  ];
  /** Suggestions offered after an `@` trigger in the textarea. */
  @property({ attribute: false }) mentionItems: readonly LyraPromptSuggestion[] = [];
  /** Suggestions offered after a `/` trigger in the textarea. */
  @property({ attribute: false }) commandItems: readonly LyraPromptSuggestion[] = [];
  /** Model catalog for the model picker shown above the composer; no picker renders while unset or empty. */
  @property({ attribute: false }) modelCatalog?: LyraCatalog<LyraModelCatalogEntry>;
  /** Selected model id. A pick in the built-in model picker updates it before `lr-model-change`,
   * so reassigning the previous id rolls the picker back. */
  @property({ converter: declaredDefaultConverter('') }) model = '';
  /** Voice catalog for the voice picker shown above the composer; no picker renders while unset or empty. */
  @property({ attribute: false }) voiceCatalog?: LyraCatalog<LyraVoiceCatalogEntry>;
  /** Selected voice id. A pick in the built-in voice picker updates it before `lr-voice-change`. */
  @property({ converter: declaredDefaultConverter('') }) voice = '';
  /** Retrieval sources keyed by unique nonblank `id`; malformed and later duplicate roots are
   * omitted before controls are rendered or forwarded. */
  @property({ attribute: false }) sources: readonly LyraSourceEntry[] = [];
  /** Selected source identities, normalized to unique nonblank values before forwarding. A
   * selection in the built-in source picker updates it before `lr-sources-change`. */
  @property({ attribute: false }) selectedSourceIds: readonly string[] = [];
  /** Queued prompts keyed by unique nonblank `id`; malformed and later duplicate rows are omitted
   * before section gating or forwarding. */
  @property({ attribute: false }) queue: readonly PromptQueueItem[] = [];
  /** Accessible name for the prompt section. Omitting it localizes the default
   *  `promptInputLabel` message; an explicit empty string (`label=""` or `.label = ''`)
   *  suppresses that default and renders no label. `accessibleLabel` wins over both. */
  @property({ converter: optionalStringConverter }) label?: string;
  /** Accessible name for the prompt section; takes precedence over `label` and the localized default. Reads from the `aria-label` attribute. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  @state() private activeSuggestion: ActiveSuggestion | null = null;
  private readonly slotPresence = new SlotPresenceController(this, { observeLightDom: true });
  @query(tag('chat-composer')) private composer?: LyraChatComposer;
  private readonly hostDescription = new HostDescription(this, () => this.composer?.input ?? null);
  @query(tag('mention-popover')) private suggestionPopover?: LyraMentionPopover;
  private suggestionAnchor?: HTMLTextAreaElement;
  private pendingSuggestionValue: string | undefined;
  /** Typed text already handed to native `input` listeners, until its `lr-input` arrives. */
  private relayedText: string | undefined;
  /** The same for native `change` listeners, until its `lr-change` arrives. */
  private relayedChange: string | undefined;
  private suggestionNavigationGeneration = 0;
  /** The composed control holding focus as `readonly` turns on, which may hide part of it. */
  private focusedBeforeReadOnly?: LyraElement;

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.composer?.focus(options);
  }

  override blur(): void {
    this.composer?.blur();
  }

  override click(): void {
    if (this.disabled || deferClick(this, this, true)) return;
    this.composer?.click();
  }

  /** The composed native textarea, or `null` before it has rendered. */
  get input(): HTMLTextAreaElement | null {
    return this.composer?.input ?? null;
  }

  get selectionStart(): number | null {
    return this.composer?.selectionStart ?? null;
  }

  set selectionStart(value: number | null) {
    if (this.composer) this.composer.selectionStart = value;
  }

  get selectionEnd(): number | null {
    return this.composer?.selectionEnd ?? null;
  }

  set selectionEnd(value: number | null) {
    if (this.composer) this.composer.selectionEnd = value;
  }

  get selectionDirection(): ChatComposerSelectionDirection | null {
    return this.composer?.selectionDirection ?? null;
  }

  set selectionDirection(value: ChatComposerSelectionDirection | null) {
    if (this.composer) this.composer.selectionDirection = value;
  }

  select(): void {
    this.composer?.select();
  }

  /** Forwards the native selection range to the composed textarea; a pre-render call is a no-op. */
  setSelectionRange(
    start: number | null,
    end: number | null,
    direction?: ChatComposerSelectionDirection
  ): void {
    this.composer?.setSelectionRange(start, end, direction);
  }

  setRangeText(replacement: string): void;
  setRangeText(
    replacement: string,
    start: number,
    end: number,
    selectMode?: SelectionMode
  ): void;
  /**
   * Applies a silent range edit to the composed textarea and synchronizes this outer `value`.
   * Calls before render are no-ops and do not emit `lr-input`.
   */
  setRangeText(
    replacement: string,
    start?: number,
    end?: number,
    selectMode?: SelectionMode
  ): void {
    const composer = this.composer;
    if (!composer) return;
    setNativeRangeText(composer, replacement, start, end, selectMode);
    this.value = composer.value;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    let invalidate =
      changed.has('mentionItems') ||
      changed.has('commandItems') ||
      changed.has('disabled') ||
      changed.has('readonly');
    if (changed.has('value')) {
      const internal = this.pendingSuggestionValue === this.value;
      this.pendingSuggestionValue = undefined;
      invalidate ||= !internal;
    }
    if (invalidate) {
      this.closeSuggestions();
    }
    this.focusedBeforeReadOnly = this.hasUpdated && changed.has('readonly') && this.readonly
      ? (shadowFocusTarget(this) as LyraElement | null) ?? undefined
      : undefined;
  }

  protected override scheduleUpdate(): void | Promise<unknown> {
    const pending = this.hostDescription.pending();
    if (pending) return pending.then(() => super.scheduleUpdate());
    return super.scheduleUpdate();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.inputLimitAnnouncements.adopted();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('keydown', this.onCompositeKeyDown, true);
    if (this.hasUpdated) {
      this.syncInputLimitAnnouncement();
      this.syncDescription();
    }
  }

  override disconnectedCallback(): void {
    this.removeEventListener('keydown', this.onCompositeKeyDown, true);
    this.closeSuggestions();
    super.disconnectedCallback();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.syncDescription();
  }

  private syncDescription = (): void => {
    if (!this.isConnected || !this.hostDescription.missing) return;
    if (this.composer?.input) {
      this.hostDescription.sync();
      return;
    }
    void this.composer?.updateComplete.then(() => {
      if (this.isConnected) this.hostDescription.sync();
    });
  };

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  private hasLazyChildrenRendered = false;

  protected override updated(_changed: PropertyValues): void {
    super.updated(_changed);
    this.syncDescription();
    if (this.hasLazyChildrenRendered) ensureLazyChildren(this, 'prompt-input', true);
    this.syncInputLimitAnnouncement();
    const focused = this.focusedBeforeReadOnly;
    this.focusedBeforeReadOnly = undefined;
    if (focused) void this.repairReadOnlyFocus(focused);
    const popover = this.suggestionPopover;
    if (popover) ownedMentionPopovers.add(popover);
    if (popover && this.suggestionAnchor) {
      popover.anchor = this.suggestionAnchor;
    }
  }

  /** Read-only mode hides attachment retry and remove buttons. Once the control that held focus has
   *  rendered that (and the queue has repaired its own focus), lost focus goes to the editor. */
  private async repairReadOnlyFocus(focused: LyraElement): Promise<void> {
    await focused.updateComplete;
    if (this.isConnected && this.readonly) restoreComposedFocus(this, true, this.input);
  }

  private suggestions(): readonly LyraPromptSuggestion[] {
    return this.activeSuggestion?.trigger === '/'
      ? this.commandItems
      : this.mentionItems;
  }

  private detectSuggestion(value: string): void {
    const caret = this.composer?.selectionStart ?? value.length;
    const prefix = value.slice(0, caret);
    const match = /(?:^|\s)([@/])([^\s@/]*)$/.exec(prefix);
    if (!match || (match[1] !== '@' && match[1] !== '/')) {
      this.activeSuggestion = null;
      return;
    }
    const start = caret - match[2]!.length - 1;
    const items = match[1] === '@' ? this.mentionItems : this.commandItems;
    this.activeSuggestion = items.length
      ? { trigger: match[1], start, query: match[2]!, items }
      : null;
  }

  // The composer also hears what fields that the application slots into it send. Those events are
  // not edits of the prompt and stay the application's.
  private onInput(event: CustomEvent<{ value: string }>): void {
    if (event.target !== this.composer) return;
    event.stopPropagation();
    if (this.disabled || this.readonly) return;
    const typed = event.detail.value;
    const replaced = this.relayedText === typed && this.value !== typed;
    this.relayedText = undefined;
    this.pendingSuggestionValue = typed;
    if (!replaced) this.value = typed;
    this.detectSuggestion(this.value);
    this.setSuggestionAnchor(this.activeSuggestion ? this.input ?? undefined : undefined);
    this.emit('lr-input', { value: typed });
  }

  private onChange(event: CustomEvent<{ value: string }>): void {
    if (event.target !== this.composer) return;
    event.stopPropagation();
    if (this.disabled || this.readonly) return;
    const typed = event.detail.value;
    const replaced = this.relayedChange === typed && this.value !== typed;
    this.relayedChange = undefined;
    if (!replaced) this.value = typed;
    this.emit('lr-change', { value: typed });
  }

  private onSubmit(event: CustomEvent<{ value: string }>): void {
    if (event.target !== this.composer) return;
    event.stopPropagation();
    if (this.disabled) return;
    this.emit('lr-submit', event.detail);
  }

  private onStop(event: Event): void {
    if (event.target !== this.composer) return;
    event.stopPropagation();
    if (this.disabled) return;
    this.emit('lr-stop', null);
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (event.defaultPrevented) return;
    if (shouldIgnoreNavigationKey(event)) return;
    const popover = this.suggestionPopover;
    if (
      this.disabled ||
      this.readonly ||
      !this.activeSuggestion ||
      !popover?.open ||
      // The popup is still registering; there is no option list to navigate yet.
      !popover.hasUpdated
    )
      return;
    if (popover.handleKeyDown(event)) {
      const shouldMoveFocus =
        event.key === 'ArrowDown' || event.key === 'ArrowUp';
      const generation = ++this.suggestionNavigationGeneration;
      void popover.updateComplete.then(async () => {
        if (
          shouldMoveFocus &&
          generation === this.suggestionNavigationGeneration &&
          this.isConnected &&
          !this.disabled &&
          !this.readonly &&
          this.suggestionPopover === popover &&
          this.activeSuggestion &&
          popover.open &&
          this.suggestionFocusIsOwned(popover)
        ) {
          await popover.focusActiveOption({
            ownsFocus: () => {
              return (
                generation === this.suggestionNavigationGeneration &&
                this.isConnected &&
                !this.disabled &&
                !this.readonly &&
                this.suggestionPopover === popover &&
                this.activeSuggestion !== null &&
                popover.open &&
                this.suggestionFocusIsOwned(popover)
              );
            },
          });
        }
      });
    }
  }

  /** A suggestion session owns only its textarea and its own popup, never sibling prompt controls. */
  private suggestionFocusIsOwned(
    popover: LyraMentionPopover,
    focused: Element | null = activeFocusFromHost(this),
  ): boolean {
    return (
      focused === this.composer?.input ||
      // A section-level focus event retargets the composed textarea to this host. This is a
      // narrow alias for the textarea, not containment of the composer or prompt tree.
      focused === this.composer ||
      (focused !== null && composedContains(popover, focused))
    );
  }

  private closeSuggestions(): void {
    this.suggestionNavigationGeneration += 1;
    this.activeSuggestion = null;
    this.setSuggestionAnchor(undefined);
  }

  private setSuggestionAnchor(anchor: HTMLTextAreaElement | undefined): void {
    if (anchor === this.suggestionAnchor) return;
    // Some browsers report caret-only textarea moves on the document rather than the textarea.
    for (const event of ['selectionchange', 'select', 'keyup', 'pointerup']) {
      this.suggestionAnchor?.removeEventListener(event, this.onSuggestionSelectionChange);
      anchor?.addEventListener(event, this.onSuggestionSelectionChange);
    }
    this.suggestionAnchor = anchor;
  }

  private onSuggestionSelectionChange = (): void => {
    const active = this.activeSuggestion;
    if (!active) return;
    const input = this.input;
    const caret = active.start + active.query.length + 1;
    if (input?.selectionStart !== caret || input.selectionEnd !== caret) {
      this.closeSuggestions();
    }
  };

  private onCompositeKeyDown = (event: KeyboardEvent): void => {
    if (event.composedPath()[0] === this.composer?.input) this.onKeyDown(event);
  };

  private onCompositeFocusOut = (event: FocusEvent): void => {
    const popover = this.suggestionPopover;
    if (!popover || !this.activeSuggestion || !popover.open) return;
    // The guard is deliberately realm-neutral for adopted prompt trees. `suggestionFocusIsOwned`
    // handles the single retargeted composer-host alias without admitting its sibling controls.
    const relatedTarget = isHtmlElement(event.relatedTarget) ? event.relatedTarget : null;
    if (!this.suggestionFocusIsOwned(popover, relatedTarget)) {
      // Invalidate a pending Arrow transfer before its updateComplete continuation can move
      // focus into the popup. The microtask below still permits textarea-to-popup handoff.
      this.suggestionNavigationGeneration += 1;
    }
    const generation = this.suggestionNavigationGeneration;
    queueMicrotask(() => {
      if (
        !this.isConnected ||
        generation !== this.suggestionNavigationGeneration
      )
        return;
      const currentPopover = this.suggestionPopover;
      if (!currentPopover || !this.suggestionFocusIsOwned(currentPopover)) this.closeSuggestions();
    });
  };

  private onNativeInput = (event: InputEvent): void => {
    if (!this.admitsNativeEdit(event)) return;
    // The composer's `lr-input` follows this event, whose listeners already read, or replace, the
    // text that caused it.
    this.value = this.relayedText = this.composer!.value;
    relayNativeEvent(this, event);
  };

  private onNativeChange = (event: Event): void => {
    if (!this.admitsNativeEdit(event)) return;
    this.value = this.relayedChange = this.composer!.value;
    relayNativeEvent(this, event);
  };

  /** Whether a native event is an edit of the prompt. Otherwise it is contained, unless it comes from
   *  a field of the application slotted into the composer, whose own event it then stays. */
  private admitsNativeEdit(event: Event): boolean {
    const { composer } = this;
    if (composer && event.target === composer && !this.disabled && !this.readonly) return true;
    const slotted = (event.target as Node).getRootNode() !== this.renderRoot;
    if (!composer || !slotted || !event.composedPath().includes(composer)) event.stopPropagation();
    return false;
  }

  // `focus`/`blur` are composed, bubbling relays -- every composed control this element renders
  // (model/voice picker, the default attachment trigger, prompt queue) relays its own native
  // focus/blur the same way, so without this filter any of their focus/blur changes would bubble
  // straight through as if they were this element's own. A `composedPath().includes(this.composer)`
  // check (the onNativeInput/onNativeChange shape) is not precise enough here: the default
  // attachment trigger renders as light-DOM content slotted *into* `<lr-chat-composer>`'s own
  // `start` slot, so it sits inside the composer's subtree without being the composer's own
  // relayed event. Only an event whose `target` *is* the composer itself -- i.e. the composer's
  // own relay of its internal textarea's focus/blur -- is admitted; every other composed control
  // is stopped here.
  private onNativeFocus = (event: FocusEvent): void => {
    if (event.target !== this.composer) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  private onNativeBlur = (event: FocusEvent): void => {
    if (event.target !== this.composer) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  private onSuggestionSelect(
    event: CustomEvent<LyraMentionSelectDetail>
  ): void {
    event.stopPropagation();
    if (this.disabled || this.readonly) return;
    const active = this.activeSuggestion;
    if (!active) return;
    const items = this.suggestions();
    // New suggestions that are not shown yet: what the user picked is no longer on offer.
    if (items !== active.items) {
      this.closeSuggestions();
      return;
    }
    const occurrence = items[event.detail.index];
    if (!occurrence || occurrence.suggestionId !== event.detail.suggestionId)
      return;
    const item = occurrence as LyraPromptSuggestion;
    const composer = this.composer;
    const input = composer?.input;
    const caret = active.start + active.query.length + 1;
    if (input?.selectionStart !== caret || input.selectionEnd !== caret || input.value !== this.value ||
        this.value.slice(active.start, caret) !== active.trigger + active.query) {
      this.closeSuggestions();
      return;
    }
    const inserted = `${item.replaceTrigger === true ? '' : active.trigger}${
      item?.insertText ?? event.detail.label
    } `;
    this.value =
      this.value.slice(0, active.start) + inserted + this.value.slice(caret);
    // The composer has the new text already. Its caret goes behind the insertion before any listener
    // runs, so one that moves it has the last word.
    const nextCaret = active.start + inserted.length;
    composer!.setSelectionRange(nextCaret, nextCaret);
    this.closeSuggestions();
    this.emit('lr-input', { value: this.value });
    this.emit('lr-mention-select', {
      suggestionId: event.detail.suggestionId,
      index: event.detail.index,
      label: event.detail.label,
      trigger: active.trigger,
    });
  }

  private onFiles(event: CustomEvent<LyraAttachmentFilesDetail>): void {
    event.stopPropagation();
    if (this.disabled || this.readonly) return;
    this.emit('lr-attachments-add', event.detail);
  }

  private static attachmentIdentity(attachment: LyraPromptInputAttachment | null | undefined): string {
    return typeof attachment?.attachmentId === 'string' ? attachment.attachmentId : '';
  }

  private get effectiveAttachments(): readonly LyraPromptInputAttachment[] {
    return firstByIdentityMemo(this.attachments, LyraPromptInput.attachmentIdentity);
  }

  private get effectiveSources(): readonly LyraSourceEntry[] {
    return firstByIdentityMemo(this.sources, promptItemId);
  }

  private get effectiveSelectedSourceIds(): readonly string[] {
    return canonicalIdentityList(this.selectedSourceIds);
  }

  private readonly projectedQueueBySource = new WeakMap<
    object,
    { readonly items: readonly PromptQueueItem[]; readonly omittedAttachments: number }
  >();

  private projectedQueue(): {
    readonly items: readonly PromptQueueItem[];
    readonly omittedAttachments: number;
  } {
    const source = this.queue as unknown;
    if (
      source === null ||
      (typeof source !== 'object' && typeof source !== 'function')
    ) {
      return EMPTY_PROJECTED_PROMPT_QUEUE;
    }
    const cached = this.projectedQueueBySource.get(source);
    if (cached) return cached;
    let omittedAttachments = 0;
    const canonical = projectPromptQueueItems(source, (omitted) => {
      omittedAttachments += omitted;
    });
    const items =
      canonical.length === 0
        ? EMPTY_PROJECTED_PROMPT_QUEUE.items
        : Object.freeze(canonical.map((item) => toPromptQueueItem(item)));
    const projected = Object.freeze({ items, omittedAttachments });
    this.projectedQueueBySource.set(source, projected);
    return projected;
  }

  private get effectiveQueue(): readonly PromptQueueItem[] {
    return this.projectedQueue().items;
  }

  private readonly onCameraRequest = (event: CustomEvent<null>): void => {
    this.reemit(event, 'lr-camera-request');
  };

  private readonly onAudioRequest = (event: CustomEvent<null>): void => {
    this.reemit(event, 'lr-audio-request');
  };

  private readonly onQueueChange = (event: CustomEvent<PromptQueueChangeDetail>): void => {
    this.reemit(event, 'lr-queue-change');
  };

  private readonly onSendNow = (event: CustomEvent<{ item: PromptQueueItem }>): void => {
    this.reemit(event, 'lr-send-now');
  };

  private readonly onModelChange = (
    event: CustomEvent<{ value: string; inCatalog: boolean }>
  ): void => {
    if (this.acceptsPickerCommit) this.model = event.detail.value;
    this.reemit(event, 'lr-model-change');
  };

  private readonly onVoiceChange = (
    event: CustomEvent<{ value: string; inCatalog: boolean }>
  ): void => {
    if (this.acceptsPickerCommit) this.voice = event.detail.value;
    this.reemit(event, 'lr-voice-change');
  };

  private readonly onSourcesChange = (
    event: CustomEvent<{ selectedSourceIds: string[] }>
  ): void => {
    if (this.acceptsPickerCommit) this.selectedSourceIds = event.detail.selectedSourceIds;
    this.reemit(event, 'lr-sources-change');
  };

  private readonly onMentionClose = (event: Event): void => {
    event.stopPropagation();
    this.closeSuggestions();
  };

  private renderDefaultAttachmentTrigger(): TemplateResult {
    return html`<lr-attachment-trigger .strings=${this.strings} multiple
      .capabilities=${this.attachmentCapabilities}
      .disabled=${this.disabled || this.readonly}
      @lr-files=${this.onFiles}
      @lr-camera-request=${this.onCameraRequest}
      @lr-audio-request=${this.onAudioRequest}
    ></lr-attachment-trigger>`;
  }

  /** Whether a composed picker's commit may update `model`, `voice` or `selectedSourceIds`. */
  private get acceptsPickerCommit(): boolean {
    return !this.disabled && !this.readonly;
  }

  private reemit<K extends LyraPromptInputCustomEventName>(
    event: LyraPromptInputEventMap[K] & CustomEvent<unknown>,
    name: K
  ): void {
    event.stopPropagation();
    if (this.disabled || this.readonly) return;
    // `event` and `name` are tied to the same `K`, so `event.detail` is by construction the detail
    // this event map declares for `name` -- but `LyraEmitArgs<…, K>` stays an unresolved
    // conditional while `K` is a type parameter, so the tie has to be asserted rather than proved.
    this.emit(
      name,
      ...([event.detail] as unknown as LyraEmitArgs<LyraPromptInputEventMap, K>)
    );
  }

  private renderAttachment(
    attachment: LyraPromptInputAttachment
  ): TemplateResult {
    return html`<lr-attachment-chip .strings=${this.strings}
      .attachmentId=${attachment.attachmentId}
      .file=${attachment.file}
      .name=${attachment.name}
      bytes=${ifDefined(attachment.bytes)}
      .mimeType=${attachment.mimeType ?? ''}
      .previewSrc=${attachment.uri ?? ''}
      .status=${attachment.status ?? 'pending'}
      .progress=${attachment.progress ?? 0}
      .withoutRemoveButton=${this.disabled || this.readonly}
      .inert=${this.disabled}
      size="s"
      @lr-remove=${(event: Event) => {
        event.stopPropagation();
        if (this.disabled || this.readonly) return;
        this.emit('lr-attachment-remove', {
          attachmentId: attachment.attachmentId,
        });
      }}
      @lr-retry=${(event: CustomEvent<LyraAttachmentIdDetail>) =>
        this.reemit(event, 'lr-attachment-retry')}
      @lr-preview-request=${this.onAttachmentPreviewRequest}
    ></lr-attachment-chip>`;
  }

  private onAttachmentPreviewRequest(
    event: CustomEvent<LyraAttachmentPreviewRequestDetail>
  ): void {
    event.stopPropagation();
    if (this.disabled) {
      event.preventDefault();
      return;
    }
    const request = this.emit('lr-attachment-preview-request', event.detail, {
      cancelable: true,
    });
    if (request.defaultPrevented) event.preventDefault();
  }

  private renderControls(): TemplateResult | typeof nothing {
    const hasSources = Array.isArray(this.sources) && this.sources.length > 0;
    if (!this.modelCatalog && !this.voiceCatalog && !hasSources) {
      return nothing;
    }
    const modelCatalog = this.modelCatalog ? normalizeCatalog<LyraModelCatalogEntry>(this.modelCatalog) : [];
    const voiceCatalog = this.voiceCatalog ? normalizeCatalog<LyraVoiceCatalogEntry>(this.voiceCatalog) : [];
    const sources = hasSources ? this.effectiveSources : [];
    if (
      modelCatalog.length === 0 &&
      voiceCatalog.length === 0 &&
      sources.length === 0
    )
      return nothing;
    this.hasLazyChildrenRendered = true;
    return html`<div
      part="controls"
      role="group"
      aria-label=${this.localize('promptInputControls')}
    >
      ${modelCatalog.length
        ? html`<lr-model-select .strings=${this.strings}
            .readonly=${this.readonly}
            .catalog=${this.modelCatalog}
            .value=${live(this.model)}
            .disabled=${this.disabled}
            @lr-change=${this.onModelChange}
          ></lr-model-select>`
        : nothing}
      ${voiceCatalog.length
        ? html`<lr-voice-picker .strings=${this.strings}
            .readonly=${this.readonly}
            .catalog=${this.voiceCatalog}
            .value=${live(this.voice)}
            .disabled=${this.disabled}
            @lr-change=${this.onVoiceChange}
          ></lr-voice-picker>`
        : nothing}
      ${sources.length
        ? html`<details
            part="sources"
            .inert=${this.disabled}
            aria-disabled=${String(this.disabled)}
          >
            <summary part="sources-summary">
              <span class="sources-marker">${chevronIcon()}</span>
              ${this.localize('promptInputSources')}
            </summary>
            <lr-source-picker .strings=${this.strings}
              part="source-picker"
              .readonly=${this.readonly}
              .sources=${sources}
              .selectedSourceIds=${live(this.effectiveSelectedSourceIds)}
              @lr-selection-change=${this.onSourcesChange}
            ></lr-source-picker>
          </details>`
        : nothing}
    </div>`;
  }

  override render(): TemplateResult {
    const hostLabel = this.accessibleLabel;
    const label = hostLabel === '' ? '' : normalizeLabel(hostLabel) ??
      (this.label === '' ? '' : normalizeLabel(this.label) ?? this.localize('promptInputLabel'));
    const attachments = Array.isArray(this.attachments) && this.attachments.length > 0 ? this.effectiveAttachments : [];
    const queue = Array.isArray(this.queue) && this.queue.length > 0 ? this.effectiveQueue : [];
    const hasChips = attachments.length > 0 || this.slotPresence.has('chips');
    const hasFooter = this.slotPresence.has('footer');
    const hasCustomStart = this.slotPresence.hasResolved('start');
    const hasSuggestions = Boolean(
      (Array.isArray(this.mentionItems) && this.mentionItems.length > 0) ||
      (Array.isArray(this.commandItems) && this.commandItems.length > 0) ||
      this.activeSuggestion,
    );
    this.hasLazyChildrenRendered = attachments.length > 0 || queue.length > 0 || hasSuggestions;
    const ownControls = this.slotPresence.has('controls');
    // Slotted controls replace the built-in ones, whose code is then not needed.
    const controls = ownControls ? nothing : this.renderControls();
    const hasControlsSlot = controls !== nothing || ownControls;
    return html`<section
      part="base"
      aria-label=${label}
      @input=${this.onNativeInput}
      @change=${this.onNativeChange}
      @focus=${this.onNativeFocus}
      @blur=${this.onNativeBlur}
      @focusout=${this.onCompositeFocusOut}
    >
      ${this.hasLazyChildrenRendered ? renderMissingNotice(this) : nothing}
      ${queue.length
        ? html`<lr-prompt-queue .strings=${this.strings}
            part="queue"
            exportparts="base:queue-base,heading:queue-heading,list:queue-list,item:queue-item,editor:queue-editor,actions:queue-actions,action:queue-action"
            .readonly=${this.readonly}
            .items=${queue}
            .disabled=${this.disabled}
            @lr-queue-change=${this.onQueueChange}
            @lr-send-now=${this.onSendNow}
          ></lr-prompt-queue>`
        : nothing}
      ${hasControlsSlot ? html`<slot name="controls">${controls}</slot>` : nothing}
      ${this.inputLimitMessage ? html`<p part="limit">${this.inputLimitMessage}</p>` : nothing}
      <lr-chat-composer .strings=${this.strings}
        part="composer"
        exportparts="base:composer-base,toolbar:composer-toolbar,row:composer-row,textarea:composer-textarea,action-button:composer-action-button"
        .spellcheck=${this.spellcheck}
        .autocapitalize=${this.autocapitalize}
        autocorrect=${nativeAutocorrectAttribute(this, this.autocorrect)}
        .wrap=${this.wrap}
        .autocomplete=${this.autocomplete}
        .inputMode=${this.inputMode}
        .enterKeyHint=${this.enterKeyHint}
        .value=${live(this.value)}
        .status=${this.status}
        .placeholder=${this.placeholder}
        .disabled=${this.disabled}
        .readonly=${this.readonly}
        .minlength=${this.minlength}
        .maxlength=${this.maxlength}
        .withoutEnterSubmit=${this.withoutEnterSubmit}
        .submitDisabled=${this.submitDisabled}
        .withoutStop=${this.withoutStop}
        .minRows=${this.minRows}
        .maxRows=${this.maxRows}
        .frame=${this.frame}
        .actionsLayout=${this.actionsLayout}
        .toolbarPlacement=${this.toolbarPlacement}
        .toolbarAlign=${this.toolbarAlign}
        .toolbarOverflow=${this.toolbarOverflow}
        aria-label=${label}
        @lr-input=${this.onInput}
        @lr-change=${this.onChange}
        @lr-submit=${this.onSubmit}
        @lr-stop=${this.onStop}
      >
        ${this.slotPresence.has('toolbar') || this.slotPresence.has('toolbar-overflow')
          ? html`<slot name="toolbar" slot="toolbar"></slot>${this.toolbarOverflow === 'collapse'
              ? html`<slot name="toolbar-overflow" slot="toolbar-overflow"></slot>`
              : nothing}`
          : nothing}
        <span slot="start" part="start">
          <slot name="start">${hasCustomStart ? nothing : this.renderDefaultAttachmentTrigger()}</slot>
        </span>
        ${hasChips
          ? html`<div
              slot="chips"
              part="chips"
              role="group"
              aria-label=${this.localize('promptInputAttachments')}
            >
              <slot name="chips"
                >${repeat(
                  attachments,
                  (attachment) => attachment.attachmentId,
                  (attachment) => this.renderAttachment(attachment)
                )}</slot
              >
            </div>`
          : nothing}
        ${this.slotPresence.has('end')
          ? html`<slot name="end" slot="end"></slot>`
          : nothing}
      </lr-chat-composer>
      ${hasSuggestions
        ? html`<lr-mention-popover
        .strings=${this.strings}
        .anchor=${this.suggestionAnchor}
        .items=${this.suggestions()}
        .query=${this.activeSuggestion?.query ?? ''}
        .open=${!this.disabled &&
        !this.readonly &&
        this.activeSuggestion !== null}
        @lr-mention-select=${this.onSuggestionSelect}
        @lr-mention-close=${this.onMentionClose}
      ></lr-mention-popover>`
        : nothing}
      <div part=${hasFooter ? 'footer' : nothing} ?hidden=${!hasFooter}>
        <slot name="footer"></slot>
      </div>
    </section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-prompt-input': LyraPromptInput;
  }
}
