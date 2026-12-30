import { installServerControlSupport } from '../../../internal/server-control-gate.js';
import { SERVER_TEXTAREA_TEXT } from '../../../internal/server-textarea.js';
import { isElementNode, isHtmlElement } from '../../../internal/dom-guards.js';
import { repairUnavailableControlFocus } from '../../../internal/focus-navigation.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { PUBLIC_COLLECTION_ENTRY_LIMIT } from '../../../internal/collection-policy.js';
import { renderInputLimit } from '../../../internal/input-limit-notice.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { live } from 'lit/directives/live.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { declaredDefaultConverter, trueDefaultSpellcheckConverter as spellcheckConverter, optionalStringConverter } from '../../../internal/converters.js';
import { chevronIcon, closeIcon } from '../../../internal/icons.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { AutocorrectHint } from '../../../internal/autocorrect-hint.js';
import { warnDeprecatedUsage } from '../../../internal/dev-mode-attribute-warning.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import type { LyraTextWrap } from '../../../internal/shared-unions.js';
import type { ChatMessageRole } from '../../conversation/chat-message/chat-message.class.js';
import { styles } from './prompt-studio.styles.js';
import { activeFocusFromHost, captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import { agentActionButtonStyles } from '../agent-action-button.styles.js';
import { overallSemanticLabel } from '../semantic-owner.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_promptStudioAddMessage, LYRA_DEFAULT_promptStudioLabel, LYRA_DEFAULT_promptStudioLargeWorkspace, LYRA_DEFAULT_promptStudioMessageContent, LYRA_DEFAULT_promptStudioMessageRole, LYRA_DEFAULT_promptStudioMessages, LYRA_DEFAULT_promptStudioMoveMessageDown, LYRA_DEFAULT_promptStudioMoveMessageUp, LYRA_DEFAULT_promptStudioPreview, LYRA_DEFAULT_promptStudioPreviewLimit, LYRA_DEFAULT_promptStudioRemoveMessage, LYRA_DEFAULT_promptStudioRemoveMessageNumbered, LYRA_DEFAULT_promptStudioRoleTool, LYRA_DEFAULT_promptStudioRun, LYRA_DEFAULT_promptStudioSave, LYRA_DEFAULT_promptStudioVariableName, LYRA_DEFAULT_promptStudioVariableValue, LYRA_DEFAULT_promptStudioVariables, LYRA_DEFAULT_promptStudioVersions } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_knowledgeBaseAdminInputLimit, LYRA_DEFAULT_promptStudioRoleAssistant, LYRA_DEFAULT_promptStudioRoleSystem, LYRA_DEFAULT_promptStudioRoleUser } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Conversation message roles plus the tool-result role needed by prompt authoring. */
export type PromptStudioRole = ChatMessageRole | 'tool';
/** Retained name for the shared native `<textarea wrap>` vocabulary. */
export type PromptStudioWrap = LyraTextWrap;
export interface PromptStudioMessage {
  id: string;
  role: PromptStudioRole;
  content: string;
  name?: string;
}
export interface PromptStudioVariable {
  name: string;
  value: string;
  description?: string;
}
export interface PromptStudioVersion {
  id: string;
  label: string;
  messages: readonly PromptStudioMessage[];
  variables?: readonly PromptStudioVariable[];
  createdAt?: string;
}
export interface PromptStudioState {
  messages: PromptStudioMessage[];
  variables: PromptStudioVariable[];
}
export interface PromptStudioMessageReorderDetail {
  readonly messages: readonly PromptStudioMessage[];
  readonly messageId: string;
  readonly fromIndex: number;
  readonly toIndex: number;
}
export interface LyraPromptStudioEventMap {
  focus: FocusEvent;
  blur: FocusEvent;
  'lr-change-request': CustomEvent<LyraEventDetailSnapshot<PromptStudioState>>;
  'lr-change': CustomEvent<LyraEventDetailSnapshot<PromptStudioState>>;
  /** Cancelable request to reorder messages, fired before the order changes. */
  'lr-message-reorder-request': CustomEvent<LyraEventDetailSnapshot<PromptStudioMessageReorderDetail>>;
  'lr-run': CustomEvent<LyraEventDetailSnapshot<PromptStudioState>>;
  'lr-save': CustomEvent<LyraEventDetailSnapshot<PromptStudioState>>;
  'lr-version-select': CustomEvent<LyraEventDetailSnapshot<{ version: PromptStudioVersion }>>;
}

/** An immutable copy of the list; rows that are not frozen yet are copied too. */
function frozenRows<T extends object>(rows: readonly T[]): T[] {
  return Object.freeze(rows.map((row) => (Object.isFrozen(row) ? row : Object.freeze({ ...row })))) as T[];
}

type PromptStudioMessageMovePart = 'move-message-up' | 'move-message-down';

const MESSAGE_ROLES = ['system', 'user', 'assistant', 'tool'] as const;
const PREVIEW_MAX_DEPTH = 64;
const PREVIEW_MAX_SUBSTITUTIONS = 10_000;
const PREVIEW_MAX_TEXT_LENGTH = 1_048_576;
const WORKSPACE_SIZE_NOTICE_THRESHOLD = 500;

/**
 * `<lr-prompt-studio>` — a provider-neutral prompt-development workbench for ordered role
 * messages, `{{variable}}` substitution, version selection, preview, save, and run intents.
 * The host owns persistence and model execution. Opting into message reordering exposes native,
 * keyboard-operable move controls; every proposed move is cancelable before the editor state changes.
 * Unsupported message roles and empty/blank message and version ids are omitted; duplicates
 * use deterministic first-wins semantics. A variable row keeps its focus and text when rows
 * around it change. Variable names are editable and may temporarily be empty or repeated;
 * duplicate names remain independently editable while placeholder resolution uses the first one.
 * Variable values resolve recursively; undefined and cyclic placeholders remain intact within
 * preview bounds. One preview projection allows at most 64 nested variable resolutions, 10,000
 * placeholder substitutions, and 1,048,576 UTF-16 code units each of aggregate preview output and
 * aggregate memoized intermediate text. A localized visible fallback replaces the preview when
 * a limit would be exceeded; raw editor state and save/run payloads are unchanged.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * @customElement lr-prompt-studio
 * @event lr-change-request - A cancelable proposal that messages or variables are about to change.
 *   Carries their complete next state. Prevent it to keep the current state unchanged, the same
 *   veto point `lr-message-reorder-request` already offers for reordering. It also governs an accepted
 *   reorder: a move that passes `lr-message-reorder-request` still proposes its complete next state
 *   here, so one handler can validate every edit.
 * @event lr-change - Noncancelable notification after the complete message/variable state is accepted.
 * @event lr-message-reorder-request - A cancelable request to reorder messages. Carries the
 *   proposed complete message order and the moved message's id and indexes. Prevent it to persist
 *   or reject the proposed order yourself, then assign `messages` when the host is ready to render
 *   it.
 * @event lr-run - The current prompt was requested for execution.
 * @event lr-save - The current prompt was requested for persistence.
 * @event lr-version-select - A complete saved version was activated.
 * @event {FocusEvent} focus - Relayed as a bubbling, composed event when focus enters a message role selector,
 *   textarea, or variable input from outside the studio. Moving between fields within the studio emits no host relay.
 * @event {FocusEvent} blur - Relayed as a bubbling, composed event when focus leaves one of these fields for a
 *   place outside the studio.
 *   Listen for lr-change to save accepted edits as the user moves between fields.
 * @csspart base - The named studio region.
 * @csspart toolbar - Save/run controls.
 * @csspart editor - Messages and variables workspace.
 * @csspart size-notice - The advisory when messages, variables and versions total more than 500 rows.
 * @csspart messages - Ordered prompt-message editor.
 * @csspart message - One prompt message.
 * @csspart message-role - A message role selector.
 * @csspart message-content - A message textarea. It deliberately keeps native vertical resizing;
 *   configurable `resize` and auto-grow behavior are intentionally omitted.
 * @csspart message-actions - Reorder and removal actions for one message, when reordering is enabled.
 * @csspart move-message-up - A move-message-up action.
 * @csspart move-message-down - A move-message-down action.
 * @csspart remove-message - A message removal action.
 * @csspart add-message - The add-message action.
 * @csspart variables - Variable editor.
 * @csspart variable - One variable row.
 * @csspart versions - Saved-version controls.
 * @csspart version - One saved version.
 * @csspart limit - Localized notice shown when an input limit cut messages, variables or versions.
 * @csspart preview - Resolved read-only preview.
 * @csspart save - The save action.
 * @csspart run - The run action.
 * @cssprop [--lr-prompt-studio-field-hover-border-color=var(--lr-color-brand)] - Enabled field hover border.
 * @cssprop [--lr-prompt-studio-version-selected-border-color=var(--lr-color-brand)] - Selected version border.
 * @cssprop [--lr-prompt-studio-version-selected-bg=var(--lr-color-brand-quiet)] - Selected version background.
 * @cssprop [--lr-prompt-studio-version-selected-color=var(--lr-color-text)] - Selected version foreground.
 * @cssprop [--lr-prompt-studio-version-selected-hover-bg=color-mix(in oklab, var(--lr-color-brand-quiet), var(--lr-color-mix-partner) var(--lr-color-mix-hover))] - Selected version hover background. Unset, mixes from `--lr-prompt-studio-version-selected-bg` (its own default shown).
 * @status stable
 * @since 7.0.0
 */
export class LyraPromptStudio extends LyraElement<LyraPromptStudioEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    knowledgeBaseAdminInputLimit: LYRA_DEFAULT_knowledgeBaseAdminInputLimit,
    promptStudioAddMessage: LYRA_DEFAULT_promptStudioAddMessage,
    promptStudioLabel: LYRA_DEFAULT_promptStudioLabel,
    promptStudioLargeWorkspace: LYRA_DEFAULT_promptStudioLargeWorkspace,
    promptStudioMessageContent: LYRA_DEFAULT_promptStudioMessageContent,
    promptStudioMessageRole: LYRA_DEFAULT_promptStudioMessageRole,
    promptStudioMessages: LYRA_DEFAULT_promptStudioMessages,
    promptStudioMoveMessageDown: LYRA_DEFAULT_promptStudioMoveMessageDown,
    promptStudioMoveMessageUp: LYRA_DEFAULT_promptStudioMoveMessageUp,
    promptStudioPreview: LYRA_DEFAULT_promptStudioPreview,
    promptStudioPreviewLimit: LYRA_DEFAULT_promptStudioPreviewLimit,
    promptStudioRemoveMessage: LYRA_DEFAULT_promptStudioRemoveMessage,
    promptStudioRemoveMessageNumbered: LYRA_DEFAULT_promptStudioRemoveMessageNumbered,
    promptStudioRoleAssistant: LYRA_DEFAULT_promptStudioRoleAssistant,
    promptStudioRoleSystem: LYRA_DEFAULT_promptStudioRoleSystem,
    promptStudioRoleTool: LYRA_DEFAULT_promptStudioRoleTool,
    promptStudioRoleUser: LYRA_DEFAULT_promptStudioRoleUser,
    promptStudioRun: LYRA_DEFAULT_promptStudioRun,
    promptStudioSave: LYRA_DEFAULT_promptStudioSave,
    promptStudioVariableName: LYRA_DEFAULT_promptStudioVariableName,
    promptStudioVariableValue: LYRA_DEFAULT_promptStudioVariableValue,
    promptStudioVariables: LYRA_DEFAULT_promptStudioVariables,
    promptStudioVersions: LYRA_DEFAULT_promptStudioVersions,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installServerControlSupport();
  }
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['messages', 'variables', 'versions']);

  static override styles = [LyraElement.styles, styles, agentActionButtonStyles];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-change-request',
    'lr-change',
    'lr-message-reorder-request',
    'lr-run',
    'lr-save',
    'lr-version-select',
  ]);
  // Each array already met its own collection limit. Copied together into one detail they could
  // exceed the limit of the detail, so the frozen arrays cross it as they are.
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-change-request': Object.freeze(['messages', 'variables']),
    'lr-change': Object.freeze(['messages', 'variables']),
    'lr-message-reorder-request': Object.freeze(['messages']),
    'lr-run': Object.freeze(['messages', 'variables']),
    'lr-save': Object.freeze(['messages', 'variables']),
    'lr-version-select': Object.freeze(['version']),
  });

  /** Host-controlled messages; a runtime non-array value renders as not-yet-loaded empty data. */
  @property({ attribute: false }) messages: readonly PromptStudioMessage[] = [];
  /** Host-controlled variables; a runtime non-array value renders as not-yet-loaded empty data. */
  @property({ attribute: false }) variables: readonly PromptStudioVariable[] = [];
  /** Host-controlled saved versions; a runtime non-array value renders as not-yet-loaded empty data. */
  @property({ attribute: false }) versions: readonly PromptStudioVersion[] = [];
  /** Id of the saved version shown as selected in the versions list; `null` selects none. */
  @property({ attribute: 'selected-version-id' }) selectedVersionId: string | null = null;
  /** Accessible name for the studio region. It is independent from the visible `heading`; when
   * absent, the heading text names the region. A host `aria-label` remains authoritative. */
  @property({ converter: optionalStringConverter }) label?: string;
  /** Visible toolbar heading. Omission localizes “Prompt studio”; any supplied string, including
   *  `''`, is rendered verbatim. */
  @property({ converter: optionalStringConverter }) heading?: string;
  /** Semantic level of the visible toolbar heading. Use `none` to keep the visual heading text
   *  without exposing it to heading navigation. Invalid untyped values resolve to the default `none`. */
  @property({ attribute: 'heading-level', converter: declaredDefaultConverter('none') }) headingLevel: LyraHeadingLevel = 'none';
  /** Marks a prompt run as in progress and disables the run action. Reflects to the `running` attribute. */
  @property({ type: Boolean, reflect: true }) running = false;
  /** Disables editing, reordering, version, save and run controls. Reflects to the `disabled` attribute. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Opts into native move-up/move-down buttons for each message. A move first emits the
   * cancelable `lr-message-reorder-request`, so a host that needs asynchronous persistence can
   * prevent it and later assign its accepted message order. */
  @property({ type: Boolean, reflect: true }) reorderable = false;
  private readonly autocorrectHint = new AutocorrectHint(this, '');
  /** Native editing-assistance attributes forwarded to the message textarea and variable inputs. */
  @property({ converter: spellcheckConverter }) override spellcheck = true;
  @property({ converter: declaredDefaultConverter('') }) override autocapitalize = '';
  /** Native autocorrection of the message textarea and variable inputs. Unset (`null`) by default,
   *  which leaves it to the browser and reads back as `true`.
   *  @default true */
  @property()
  override get autocorrect(): boolean { return this.autocorrectHint.enabled; }
  override set autocorrect(next: boolean | 'on' | 'off' | null) { this.autocorrectHint.set(next); }
  /** @deprecated Use the boolean `autocorrect` property. The `autocorrect` attribute is unchanged. */
  @property({ attribute: false })
  get autoCorrect(): string { return this.autocorrectHint.text; }
  set autoCorrect(next: string) {
    warnDeprecatedUsage(this, 'property', 'autoCorrect', 'autocorrect');
    this.autocorrectHint.set(next);
  }
  /** Native `<textarea>` wrapping mode. Variable `<input>` controls do not support `wrap`. */
  @property({ converter: declaredDefaultConverter<PromptStudioWrap>('soft') }) wrap: PromptStudioWrap = 'soft';
  private normalizedMessageSource?: readonly PromptStudioMessage[];
  private normalizedMessageCache: PromptStudioMessage[] = [];
  private normalizedVariableSource?: unknown;
  private normalizedVariableCache: PromptStudioVariable[] = [];
  private previewMessageSource?: readonly PromptStudioMessage[];
  private previewVariableSource?: readonly PromptStudioVariable[];
  private previewResult?: string[] | null;
  private previewRows = new Map<string, { text: string; substitutions: number; memoLength: number }>();
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  /** The moved row's next usable action. Lit retains keyed rows but native button focus is not
   * preserved when their position changes, so restore it after the new boundary state renders. */
  private pendingMessageMoveFocus?: {
    messageId: string;
    part: PromptStudioMessageMovePart;
    focusIsCurrent: () => boolean;
  };
  private pendingMessageRemoveFocus = false;
  private focusedControlBeforeUpdate?: HTMLElement;

  /** @internal Supplies each message `<textarea>`'s initial text during server rendering. */
  [SERVER_TEXTAREA_TEXT](): readonly string[] {
    return this.uniqueMessages().map((message) => message.content);
  }

  override disconnectedCallback(): void {
    this.pendingMessageMoveFocus = undefined;
    this.pendingMessageRemoveFocus = false;
    this.focusedControlBeforeUpdate = undefined;
    super.disconnectedCallback();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Seeds from the committed render, so a crossing still waiting to render is announced.
    if (this.hasUpdated) {
      const notice = this.renderRoot.querySelector('[part="size-notice"]')?.textContent ?? '';
      this.announcements.transition('workspace-size', notice ? 'large' : 'normal', '', 'polite', true);
    }
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const active = shadowFocusTarget(this);
    this.focusedControlBeforeUpdate = isHtmlElement(active) && active.matches('button, select, textarea, input')
      ? active
      : undefined;
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    const control = this.focusedControlBeforeUpdate;
    this.focusedControlBeforeUpdate = undefined;
    if (control && !this.pendingMessageMoveFocus && !this.pendingMessageRemoveFocus) {
      const siblings = control.isConnected && control.parentElement
        ? control.parentElement.querySelectorAll<HTMLElement>(':scope > button')
        : [];
      repairUnavailableControlFocus(control, [
        ...siblings,
        ...this.renderRoot.querySelectorAll<HTMLElement>('button'),
        this.renderRoot.querySelector<HTMLElement>('[part="base"]'),
      ]);
    }
    const notice = this.renderRoot.querySelector('[part="size-notice"]')?.textContent ?? '';
    this.announcements.transition('workspace-size', notice ? 'large' : 'normal', notice, 'polite', true);
  }

  private roleLabel(role: PromptStudioRole): string {
    switch (role) {
      case 'system':
        return this.localize('promptStudioRoleSystem');
      case 'user':
        return this.localize('promptStudioRoleUser');
      case 'assistant':
        return this.localize('promptStudioRoleAssistant');
      case 'tool':
        return this.localize('promptStudioRoleTool');
    }
  }

  private state(): PromptStudioState {
    return {
      messages: frozenRows(this.uniqueMessages()),
      variables: frozenRows(this.variableItems()),
    };
  }

  private messageItems(source: unknown = this.messages): readonly PromptStudioMessage[] {
    return Array.isArray(source) ? source : [];
  }

  private variableItems(source: unknown = this.variables): readonly PromptStudioVariable[] {
    if (source === this.variables && this.normalizedVariableSource === this.variables) return this.normalizedVariableCache;
    const variables = Array.isArray(source)
      ? source.filter((variable) => typeof variable?.name === 'string' && typeof variable.value === 'string')
      : [];
    if (source === this.variables) {
      this.normalizedVariableSource = this.variables;
      this.normalizedVariableCache = variables;
    }
    return variables;
  }

  private variableKeys: { readonly variables: readonly PromptStudioVariable[]; readonly keys: readonly number[] } = { variables: [], keys: [] };
  private nextVariableKey = 0;

  /** One key per variable row that follows the variable when rows around it come and go: the same
   *  object, else the same name, else (a renamed variable) the same position. */
  private keysForVariables(variables: readonly PromptStudioVariable[]): readonly number[] {
    const previous = this.variableKeys;
    if (previous.variables === variables) return previous.keys;
    const byIdentity = new Map<unknown, number[]>();
    previous.variables.forEach((variable, index) => {
      for (const identity of [variable, variable.name]) {
        const indexes = byIdentity.get(identity);
        if (indexes) indexes.push(index);
        else byIdentity.set(identity, [index]);
      }
    });
    const free = new Set(previous.keys.keys());
    const keys: Array<number | undefined> = variables.map(() => undefined);
    const claim = (candidates: (variable: PromptStudioVariable, index: number) => readonly number[]): void => {
      variables.forEach((variable, index) => {
        if (keys[index] !== undefined) return;
        const match = candidates(variable, index).find((candidate) => free.delete(candidate));
        if (match !== undefined) keys[index] = previous.keys[match];
      });
    };
    claim((variable) => byIdentity.get(variable) ?? []);
    claim((variable) => byIdentity.get(variable.name) ?? []);
    claim((_, index) => [index]);
    this.variableKeys = { variables, keys: keys.map((key) => key ?? this.nextVariableKey++) };
    return this.variableKeys.keys;
  }

  private uniqueMessages(source: unknown = this.messages): PromptStudioMessage[] {
    if (source === this.messages && this.normalizedMessageSource === this.messages) return this.normalizedMessageCache;
    const seen = new Set<string>();
    const messages = this.messageItems(source)
      .filter((message) => {
        if (!message || !MESSAGE_ROLES.includes(message.role) || typeof message.id !== 'string' || message.id.trim().length === 0 || seen.has(message.id)) return false;
        seen.add(message.id);
        return true;
      })
      // Missing or nonstring content becomes empty before preview string operations.
      .map((message) => (typeof message.content === 'string' ? message : { ...message, content: '' }));
    if (source === this.messages) {
      this.normalizedMessageSource = this.messages;
      this.normalizedMessageCache = messages;
    }
    return messages;
  }

  private uniqueVersionsSource?: unknown;
  private uniqueVersionsCache: PromptStudioVersion[] = [];

  private uniqueVersions(): PromptStudioVersion[] {
    if (this.uniqueVersionsSource === this.versions) return this.uniqueVersionsCache;
    const seen = new Set<string>();
    const normalized = (Array.isArray(this.versions) ? this.versions : []).filter((version) => {
      if (!version || typeof version.id !== 'string' || version.id.trim().length === 0 || seen.has(version.id)) return false;
      seen.add(version.id);
      return true;
    }).map((version) => Object.freeze({
      ...version,
      messages: frozenRows(this.uniqueMessages(version.messages)),
      ...(version.variables === undefined ? {} : { variables: frozenRows(this.variableItems(version.variables)) }),
    }));
    this.uniqueVersionsSource = this.versions;
    this.uniqueVersionsCache = normalized;
    return normalized;
  }

  private changeRequestPending = false;

  private emitNormalizedChange(
    messages: readonly PromptStudioMessage[],
    variables = this.variables,
    messagesChanged = true,
  ): boolean {
    if (this.changeRequestPending || this.disabled) return false;
    const previousMessages = this.messages;
    const previousVariables = this.variables;
    const wasConnected = this.isConnected;
    // A listener may retain its proposal; the frozen rows keep it apart from the accepted state.
    const proposal: PromptStudioState = {
      messages: frozenRows(messages),
      variables: frozenRows(this.variableItems(variables)),
    };
    this.changeRequestPending = true;
    try {
      const request = this.emit('lr-change-request', proposal, { cancelable: true });
      if (
        request.defaultPrevented ||
        (wasConnected && !this.isConnected) ||
        this.disabled ||
        this.messages !== previousMessages ||
        this.variables !== previousVariables
      ) {
        // Native editing already changed the field before its input/change event. Re-render the
        // accepted state even when no property assignment otherwise schedules an update.
        this.requestUpdate();
        return false;
      }
      if (messagesChanged) this.messages = proposal.messages;
      if (variables !== previousVariables) this.variables = proposal.variables;
    } finally {
      this.changeRequestPending = false;
    }
    this.emit('lr-change', proposal);
    return true;
  }

  private updateMessage(id: string, patch: Partial<PromptStudioMessage>): void {
    const messages = this.uniqueMessages();
    const index = messages.findIndex((message) => message.id === id);
    if (index < 0) return;
    if ('role' in patch && (patch.role === undefined || !MESSAGE_ROLES.includes(patch.role))) {
      this.requestUpdate();
      return;
    }
    const next = [...messages];
    next[index] = { ...messages[index]!, ...patch };
    this.emitNormalizedChange(next);
  }

  private removeMessage(id: string): void {
    const messages = this.uniqueMessages();
    const index = messages.findIndex((message) => message.id === id);
    if (index < 0) return;
    const active = activeFocusFromHost(this);
    const hadFocus = active !== null && composedContains(this, active);
    const accepted = this.emitNormalizedChange(messages.filter((_, candidateIndex) => candidateIndex !== index));
    if (!accepted || !hadFocus) return;
    this.pendingMessageRemoveFocus = true;
    this.scheduleAfterUpdate(() => {
      if (!this.pendingMessageRemoveFocus) return;
      this.pendingMessageRemoveFocus = false;
      const rows = [...this.renderRoot.querySelectorAll<HTMLElement>('[data-message-id]')];
      const row = rows[Math.min(index, rows.length - 1)];
      restoreComposedFocus(
        this,
        true,
        row?.querySelector<HTMLElement>('[part="remove-message"]')
          ?? this.renderRoot.querySelector<HTMLElement>('[part="add-message"]')
          ?? this.renderRoot.querySelector<HTMLElement>('[part="base"]'),
      );
    }, 'prompt-studio-message-remove-focus');
  }

  private addMessage(): void {
    const messages = this.uniqueMessages();
    if (messages.length >= PUBLIC_COLLECTION_ENTRY_LIMIT) return;
    const existingIds = new Set(messages.map((message) => message.id));
    const base = `message-${Date.now()}-${messages.length}`;
    let id = base;
    let suffix = 1;
    while (existingIds.has(id)) {
      id = `${base}-${suffix}`;
      suffix++;
    }
    this.emitNormalizedChange([...messages, { id, role: 'user', content: '' }]);
  }

  private updateVariable(index: number, patch: Partial<PromptStudioVariable>): void {
    const variables = this.variableItems();
    if (index < 0 || index >= variables.length) return;
    this.emitNormalizedChange(
      this.uniqueMessages(),
      variables.map((variable, candidateIndex) =>
        candidateIndex === index ? { ...variable, ...patch } : variable),
      false,
    );
  }

  private requestMessageMove(messageId: string, fromIndex: number, offset: -1 | 1): void {
    if (this.changeRequestPending) return;
    const previousMessages = this.messages;
    const previousVariables = this.variables;
    const messages = this.uniqueMessages();
    const toIndex = fromIndex + offset;
    if (
      this.disabled ||
      !this.reorderable ||
      toIndex < 0 ||
      toIndex >= messages.length ||
      messages[fromIndex]?.id !== messageId
    ) {
      return;
    }

    const nextMessages = messages.map((message) => ({ ...message }));
    const [moved] = nextMessages.splice(fromIndex, 1);
    nextMessages.splice(toIndex, 0, moved!);
    const proposal = (): PromptStudioMessageReorderDetail => ({
      messages: frozenRows(nextMessages),
      messageId,
      fromIndex,
      toIndex,
    });
    const active = activeFocusFromHost(this);
    const hadFocus = active !== null && composedContains(this, active);
    const focusIsCurrent = hadFocus ? captureFocusContinuity(this) : undefined;
    const wasConnected = this.isConnected;
    this.changeRequestPending = true;
    try {
      const request = this.emit('lr-message-reorder-request', proposal(), { cancelable: true });
      if (
        request.defaultPrevented ||
        (wasConnected && !this.isConnected) ||
        this.disabled ||
        !this.reorderable ||
        this.messages !== previousMessages ||
        this.variables !== previousVariables
      ) return;
    } finally {
      this.changeRequestPending = false;
    }
    // A move onto its directional boundary disables the action that initiated it. Keep keyboard
    // focus on the same message by using the other still-enabled move action in that case.
    const part: PromptStudioMessageMovePart =
      toIndex === 0
        ? 'move-message-down'
        : toIndex === nextMessages.length - 1
          ? 'move-message-up'
          : offset < 0
            ? 'move-message-up'
            : 'move-message-down';
    if (!this.emitNormalizedChange(nextMessages)) return;
    if (!focusIsCurrent) return;
    this.pendingMessageMoveFocus = { messageId, part, focusIsCurrent };
    this.scheduleAfterUpdate(() => this.restoreMessageMoveFocus(), 'prompt-studio-message-reorder-focus');
  }

  private restoreMessageMoveFocus(): void {
    const pending = this.pendingMessageMoveFocus;
    this.pendingMessageMoveFocus = undefined;
    if (!pending?.focusIsCurrent()) return;
    const rows = this.renderRoot.querySelectorAll<HTMLElement>('[data-message-id]');
    const row = [...rows].find(
      (candidate) => candidate.dataset['messageId'] === pending.messageId,
    );
    const action = row?.querySelector<HTMLButtonElement>(`[part='${pending.part}']`);
    if (action && !action.disabled) {
      action.focus();
    } else {
      restoreComposedFocus(this, true, this.renderRoot.querySelector<HTMLElement>('[part="base"]'));
    }
  }

  private resolvePreviews(
    messages: readonly PromptStudioMessage[],
    variableItems: readonly PromptStudioVariable[],
  ): string[] | null {
    if (this.previewMessageSource === this.messages && this.previewVariableSource === this.variables) {
      return this.previewResult!;
    }
    const previousRows = this.previewVariableSource === this.variables ? this.previewRows : new Map();
    // Carry only rows in the accepted snapshot into the next edit. Bound retained key and output
    // text together; old editor revisions must not accumulate in a long-lived studio.
    this.previewRows = new Map();
    let retainedLength = 0;
    const remember = (content: string, row: { text: string; substitutions: number; memoLength: number }): void => {
      const size = content.length + row.text.length;
      if (!this.previewRows.has(content) && retainedLength + size <= PREVIEW_MAX_TEXT_LENGTH) {
        this.previewRows.set(content, row);
        retainedLength += size;
      }
    };
    this.previewMessageSource = this.messages;
    this.previewVariableSource = this.variables;
    const variables = new Map<string, string>();
    for (const variable of variableItems) {
      if (variable.name !== '' && !variables.has(variable.name)) variables.set(variable.name, variable.value);
    }
    let substitutions = 0;
    let outputLength = 0;
    let memoLength = 0;
    const previews: string[] = [];

    for (const message of messages) {
      const cached = this.previewRows.get(message.content) ?? previousRows.get(message.content);
      if (cached) {
        if (
          substitutions + cached.substitutions > PREVIEW_MAX_SUBSTITUTIONS ||
          memoLength + cached.memoLength > PREVIEW_MAX_TEXT_LENGTH ||
          outputLength + cached.text.length > PREVIEW_MAX_TEXT_LENGTH
        ) return (this.previewResult = null);
        substitutions += cached.substitutions;
        memoLength += cached.memoLength;
        outputLength += cached.text.length;
        previews.push(cached.text);
        remember(message.content, cached);
        continue;
      }
      const substitutionsBefore = substitutions;
      const memoLengthBefore = memoLength;
      // Each message keeps its own cycle context, preserving literal cyclic placeholders even
      // when different messages enter the same cycle through different variable names.
      const resolved = new Map<string, string>();
      const visiting = new Set<string>();
      let cycleHit = false;
      const resolveText = (content: string, remaining: () => number): string | null => {
        const parts: string[] = [];
        let length = 0;
        let position = 0;
        const appendLiteral = (end: number): boolean => {
          const size = end - position;
          if (size > remaining() - length) return false;
          if (size > 0) parts.push(content.slice(position, end));
          length += size;
          return true;
        };
        const placeholders = /\{\{([^{}]+)\}\}/g;
        let match: RegExpExecArray | null;
        while ((match = placeholders.exec(content)) !== null) {
          if (!appendLiteral(match.index) || substitutions >= PREVIEW_MAX_SUBSTITUTIONS) return null;
          substitutions++;
          const next = resolveName(match[1]!, match[0]);
          // Nested resolutions can consume memo budget while this text is still being built.
          // Check its current remainder before retaining a fragment or constructing the result.
          if (next === null || next.length > remaining() - length) return null;
          if (next.length > 0) parts.push(next);
          length += next.length;
          position = placeholders.lastIndex;
        }
        if (!appendLiteral(content.length)) return null;
        return parts.join('');
      };
      const resolveName = (name: string, literal: string): string | null => {
        const cached = resolved.get(name);
        if (cached !== undefined) return cached;
        const value = variables.get(name);
        if (value === undefined) return literal;
        if (visiting.has(name)) {
          cycleHit = true;
          return literal;
        }
        if (visiting.size >= PREVIEW_MAX_DEPTH) return null;
        const parentCycleHit = cycleHit;
        cycleHit = false;
        visiting.add(name);
        const next = resolveText(value, () => PREVIEW_MAX_TEXT_LENGTH - memoLength);
        visiting.delete(name);
        const localCycleHit = cycleHit;
        cycleHit = parentCycleHit || localCycleHit;
        if (next === null) return null;
        memoLength += next.length;
        if (!localCycleHit) resolved.set(name, next);
        return next;
      };
      const preview = resolveText(message.content, () => PREVIEW_MAX_TEXT_LENGTH - outputLength);
      if (preview === null) return (this.previewResult = null);
      outputLength += preview.length;
      previews.push(preview);
      remember(message.content, {
        text: preview,
        substitutions: substitutions - substitutionsBefore,
        memoLength: memoLength - memoLengthBefore,
      });
    }
    return (this.previewResult = previews);
  }

  /** Relays the focus that enters or leaves the studio; a move between two of its fields does neither. */
  private relayFocus = (event: FocusEvent): void => {
    const { relatedTarget } = event;
    if (isElementNode(relatedTarget) && composedContains(this, relatedTarget)) event.stopPropagation();
    else relayNativeEvent(this, event);
  };

  private renderMessage = (
    message: PromptStudioMessage,
    index: number,
    messageCount: number,
    numberFormat: Intl.NumberFormat,
  ): TemplateResult => {
    const displayIndex = numberFormat.format(index + 1);
    const role = this.roleLabel(message.role);
    // Not `.value` on the <select>: it would be assigned before the options render, and dropped.
    return html`<li part="message" data-message-id=${message.id}>
      <span class="message-role-wrapper">
        <select
          part="message-role"
          aria-label=${this.localize('promptStudioMessageRole', undefined, { index: displayIndex, role })}
          ?disabled=${this.disabled}
          @change=${(event: Event) =>
            this.updateMessage(message.id, { role: (event.target as HTMLSelectElement).value as PromptStudioRole })}
          @focus=${this.relayFocus}
          @blur=${this.relayFocus}
        >${MESSAGE_ROLES.map(
          (value) =>
            html`<option value=${value} .selected=${liveBooleanProperty(value === message.role)}>${this.roleLabel(value)}</option>`,
        )}</select>
        <span class="message-role-chevron" aria-hidden="true">${chevronIcon()}</span>
      </span>
      <textarea
        part="message-content"
        aria-label=${this.localize('promptStudioMessageContent', undefined, { index: displayIndex, role })}
        spellcheck=${this.spellcheck}
        autocapitalize=${this.autocapitalize || nothing}
        autocorrect=${this.autocorrectHint.text || nothing}
        wrap=${this.wrap}
        .value=${live(message.content)}
        ?disabled=${this.disabled}
        @input=${(event: Event) =>
          this.updateMessage(message.id, { content: (event.target as HTMLTextAreaElement).value })}
        @focus=${this.relayFocus}
        @blur=${this.relayFocus}
      ></textarea>
      ${this.reorderable
        ? html`<div part="message-actions">
            <button
              part="move-message-up"
              data-agent-action="neutral"
              type="button"
              ?disabled=${this.disabled || index === 0}
              aria-label=${this.localize('promptStudioMoveMessageUp', undefined, { index: displayIndex })}
              @click=${() => this.requestMessageMove(message.id, index, -1)}
              @focus=${this.relayFocus}
              @blur=${this.relayFocus}
            >${chevronIcon()}</button>
            <button
              part="move-message-down"
              data-agent-action="neutral"
              type="button"
              ?disabled=${this.disabled || index === messageCount - 1}
              aria-label=${this.localize('promptStudioMoveMessageDown', undefined, { index: displayIndex })}
              @click=${() => this.requestMessageMove(message.id, index, 1)}
              @focus=${this.relayFocus}
              @blur=${this.relayFocus}
            >${chevronIcon()}</button>
            ${this.renderRemoveMessage(message.id, displayIndex, messageCount)}
          </div>`
        : this.renderRemoveMessage(message.id, displayIndex, messageCount)}
    </li>`;
  };

  /** Several messages each name their remove button with the message number; a single message
   *  keeps the unnumbered name. */
  private renderRemoveMessage(id: string, displayIndex: string, messageCount: number): TemplateResult {
    return html`<button
      part="remove-message"
      data-agent-action="neutral"
      type="button"
      ?disabled=${this.disabled}
      aria-label=${messageCount > 1
        ? this.localize('promptStudioRemoveMessageNumbered', undefined, { index: displayIndex })
        : this.localize('promptStudioRemoveMessage')}
      @click=${() => this.removeMessage(id)}
      @focus=${this.relayFocus}
      @blur=${this.relayFocus}
    >${closeIcon()}</button>`;
  }

  /** A section title one level below the toolbar heading; `none` keeps the text without heading semantics. */
  private renderSubheading(text: string): TemplateResult {
    const level = resolveHeadingLevel(this.headingLevel, 'none');
    const sub = level && String(Math.min(6, Number(level) + 1));
    return html`<div class="subheading" role=${sub ? 'heading' : nothing} aria-level=${sub || nothing}>${text}</div>`;
  }

  /** The toolbar heading at `headingLevel`; `none` keeps the text without heading semantics. */
  private renderHeading(text: string): TemplateResult {
    switch (resolveHeadingLevel(this.headingLevel, 'none')) {
      case '1':
        return html`<h1>${text}</h1>`;
      case '2':
        return html`<h2>${text}</h2>`;
      case '3':
        return html`<h3>${text}</h3>`;
      case '4':
        return html`<h4>${text}</h4>`;
      case '5':
        return html`<h5>${text}</h5>`;
      case '6':
        return html`<h6>${text}</h6>`;
      default:
        return html`<span class="heading">${text}</span>`;
    }
  }

  override render(): TemplateResult {
    const heading = this.heading ?? this.localize('promptStudioLabel');
    const label = this.label ?? heading;
    const messages = this.uniqueMessages();
    const variables = this.variableItems();
    const variableKeys = this.keysForVariables(variables);
    const versions = this.uniqueVersions();
    const size = messages.length + variables.length + versions.length;
    const previews = this.resolvePreviews(messages, variables);
    const numberFormat = getPlainNumberFormat(this.effectiveLocale);
    return html`<section part="base" tabindex="-1" aria-label=${overallSemanticLabel(this, label) ?? nothing}>
        <header part="toolbar">
          ${this.renderHeading(heading)}
          <button
            part="save"
            data-agent-action="neutral"
            type="button"
            ?disabled=${this.disabled}
            @click=${() => { if (!this.disabled) this.emit('lr-save', this.state()); }}
            @focus=${this.relayFocus}
            @blur=${this.relayFocus}
          >${this.localize('promptStudioSave')}</button>
          <button
            part="run"
            data-agent-action="brand"
            type="button"
            ?disabled=${this.disabled || this.running}
            @click=${() => { if (!this.disabled && !this.running) this.emit('lr-run', this.state()); }}
            @focus=${this.relayFocus}
            @blur=${this.relayFocus}
          >${this.localize('promptStudioRun')}</button>
        </header>
        ${size > WORKSPACE_SIZE_NOTICE_THRESHOLD ? html`<p part="size-notice" role="note">${this.localize('promptStudioLargeWorkspace', undefined, {
          count: numberFormat.format(size),
        })}</p>` : nothing}
        <div part="editor">
          <section aria-label=${this.localize('promptStudioMessages')}><ol part="messages">${repeat(
            messages,
            (message) => message.id,
            (message, index) => this.renderMessage(message, index, messages.length, numberFormat),
          )}</ol><button
            part="add-message"
            data-agent-action="neutral"
            type="button"
            ?disabled=${this.disabled || messages.length >= PUBLIC_COLLECTION_ENTRY_LIMIT}
            @click=${this.addMessage}
            @focus=${this.relayFocus}
            @blur=${this.relayFocus}
          >${this.localize('promptStudioAddMessage')}</button></section>
          ${variables.length
            ? html`<section part="variables" aria-label=${this.localize('promptStudioVariables')}>
                ${this.renderSubheading(this.localize('promptStudioVariables'))}
                ${repeat(variables, (_, index) => variableKeys[index], (variable, index) => {
                  const displayIndex = numberFormat.format(index + 1);
                  return html`<div part="variable">
                    <input
                      aria-label=${this.localize('promptStudioVariableName', undefined, { index: displayIndex })}
                      spellcheck=${this.spellcheck}
                      autocapitalize=${this.autocapitalize || nothing}
                      autocorrect=${this.autocorrectHint.text || nothing}
                      .value=${live(variable.name)}
                      ?disabled=${this.disabled}
                      @input=${(event: Event) =>
                        this.updateVariable(index, { name: (event.target as HTMLInputElement).value })}
                      @focus=${this.relayFocus}
                      @blur=${this.relayFocus}
                    />
                    <input
                      aria-label=${this.localize('promptStudioVariableValue', undefined, { index: displayIndex })}
                      spellcheck=${this.spellcheck}
                      autocapitalize=${this.autocapitalize || nothing}
                      autocorrect=${this.autocorrectHint.text || nothing}
                      .value=${live(variable.value)}
                      ?disabled=${this.disabled}
                      @input=${(event: Event) =>
                        this.updateVariable(index, { value: (event.target as HTMLInputElement).value })}
                      @focus=${this.relayFocus}
                      @blur=${this.relayFocus}
                    />
                  </div>`;
                })}
              </section>`
            : nothing}
          ${versions.length
            ? html`<nav part="versions" aria-label=${this.localize('promptStudioVersions')}>
                ${repeat(
                  versions,
                  (version) => version.id,
                  (version) => html`<button
                    part="version"
                    type="button"
                    data-version-id=${version.id}
                    aria-pressed=${version.id === this.selectedVersionId ? 'true' : 'false'}
                    ?disabled=${this.disabled}
                    @click=${() => {
                      if (!this.disabled && this.uniqueVersions().includes(version)) {
                        this.emit('lr-version-select', { version });
                      }
                    }}
                    @focus=${this.relayFocus}
                    @blur=${this.relayFocus}
                  >${version.label}</button>`,
                )}
              </nav>`
            : nothing}
          ${renderInputLimit(this, ['messages', 'variables', 'versions'], (property) => {
            if (property === 'messages') return this.localize('promptStudioMessages');
            if (property === 'variables') return this.localize('promptStudioVariables');
            return this.localize('promptStudioVersions');
          })}
        </div>
        <section part="preview" aria-label=${this.localize('promptStudioPreview')}>${this.renderSubheading(this.localize('promptStudioPreview'))}${previews === null
          ? html`<p>${this.localize('promptStudioPreviewLimit')}</p>`
          : messages.map(
              (message, index) => html`<article><strong>${this.roleLabel(message.role)}</strong><pre>${previews[index]}</pre></article>`,
            )}</section>
      </section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-prompt-studio': LyraPromptStudio;
  }
}
