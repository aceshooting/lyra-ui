import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { tag } from '../../../internal/prefix.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement, type LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { activeFocusFromHost, shadowFocusTarget } from '../../../internal/active-element.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import { captureComposedFocusRepair } from '../../../internal/focus-navigation.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { keyed } from 'lit/directives/keyed.js';
import { preventHeldPress } from '../../../internal/key-guards.js';
import { normalizeLabel, resolveAccessibleName } from '../../../internal/accessible-name.js';
import { containShadowChildEvent } from '../../../internal/child-event-containment.js';
import { literalSetConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { requestContextUpdate } from '../../../internal/context-update.js';
import type { FlatToolParamSchema, LyraToolParamForm, LyraToolParamFormEventMap, ToolParamFormValue } from '../tool-param-form/tool-param-form.class.js';
import { EMPTY_SCHEMA, isSupportedFlatToolParamSchema, snapshotFormValue } from '../../../internal/tool-param-schema.js';
import { loadLazyChildren } from '../../../internal/lazy-children.js';
import { AGENT_QUESTION_CHILDREN } from './agent-question-children.js';
import { styles } from './agent-question.styles.js';
import { agentActionButtonStyles } from '../agent-action-button.styles.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_agentQuestionAccept, LYRA_DEFAULT_agentQuestionDecline, LYRA_DEFAULT_agentQuestionLabel, LYRA_DEFAULT_agentQuestionSubmitted, LYRA_DEFAULT_agentQuestionUnsupported } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_cancel } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type AgentQuestionStatus = 'pending' | 'submitted';
export type AgentQuestionAction = 'accept' | 'decline' | 'cancel';
export type AgentQuestionResponse =
  | { requestId: string; action: 'accept'; content: ToolParamFormValue }
  | { requestId: string; action: 'decline' | 'cancel' };
export interface LyraAgentQuestionEventMap {
  'lr-question-input': CustomEvent<LyraEventDetailSnapshot<{ requestId: string; value: ToolParamFormValue }>>;
  'lr-question-response': CustomEvent<LyraEventDetailSnapshot<AgentQuestionResponse>>;
  'lr-validity-change': LyraToolParamFormEventMap['lr-validity-change'];
}
interface RenderedQuestion { readonly requestId: string; readonly requester: string; readonly message: string }
const QUESTION_STATUS = literalSetConverter<AgentQuestionStatus>(['pending', 'submitted'], 'pending');

/**
 * A structured agent question with accept, decline and cancel responses compatible with MCP form
 * elicitation actions. The host owns transport and maps `requestId` to its protocol request.
 * This is a request interaction, not an outer form-associated control; its composed
 * `<lr-tool-param-form>` owns field validation. Only flat object schemas with string, number,
 * integer, boolean and string-enum properties (including multiple choice) are supported, with
 * Unicode string lengths, email/URI/date/date-time formats, numeric bounds, selection counts,
 * `required`, primitive `const`, defaults, titled choices and field descriptions. Unknown schema
 * keywords (including nested schemas, `$ref` and patterns) visibly block acceptance rather than
 * silently weakening validation. URL-mode elicitation is outside this component's scope.
 *
 * Input updates `value` and emits a draft event. A response immediately sets `status` to
 * `submitted` to prevent duplicate sends; the host may restore `pending` after a rejected send.
 * Changing `requestId` resets the draft/status unless the respective property is explicitly
 * reassigned in that update. When `requestId`, `requester` or `message` changes, a press begun on the
 * old question answers nothing, and focus on a response button or the status moves to Decline.
 * Only schema-declared fields are returned; hidden extra draft keys are never submitted.
 * Collections are clone-owned snapshots; replace the object to update.
 *
 * @customElement lr-agent-question
 * @event lr-question-input - Draft edit. `detail: { requestId, value }`.
 * @event lr-question-response - One response. Accepted responses include validated `content`;
 *   decline/cancel responses omit it. `detail: { requestId, action, content? }`.
 * @event lr-validity-change - Passthrough from the composed parameter form when its effective
 *   validity or errors change. `detail: { valid, errors }`.
 * @csspart base - The named question group.
 * @csspart heading - The question heading.
 * @csspart message - Caller-provided question text.
 * @csspart requester - The server or agent requesting the information.
 * @csspart actions - Response controls.
 * @csspart action - A response button.
 * @csspart status - The submitted-state message. Receives focus if submission disables the focused
 *   response control and focus has not moved elsewhere.
 * @csspart error - Unsupported-schema explanation, or the notice that the response form could not load.
 * @status stable
 * @since 22.0.0
 */
export class LyraAgentQuestion extends LyraElement<LyraAgentQuestionEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionAccept: LYRA_DEFAULT_agentQuestionAccept,
    agentQuestionDecline: LYRA_DEFAULT_agentQuestionDecline,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    agentQuestionLabel: LYRA_DEFAULT_agentQuestionLabel,
    agentQuestionSubmitted: LYRA_DEFAULT_agentQuestionSubmitted,
    agentQuestionUnsupported: LYRA_DEFAULT_agentQuestionUnsupported,
    cancel: LYRA_DEFAULT_cancel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = eventCollectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze(['lr-question-input', 'lr-question-response']);
  static override styles = [LyraElement.styles, styles, agentActionButtonStyles];
  /** Correlation identity. Blank identities disable all responses. */
  @property({ attribute: 'request-id', converter: declaredDefaultConverter('') }) requestId = '';
  /** Server or agent name shown as request provenance. Supply it for MCP elicitation. */
  @property({ converter: declaredDefaultConverter('') }) requester = '';
  /** Visible question text supplied by the caller. */
  @property({ converter: declaredDefaultConverter('') }) message = '';
  /** Visible heading and accessible name; omission localizes the default. */
  @property({ converter: optionalStringConverter }) label?: string;
  /** Level of the visible heading: `'1'`-`'6'`, or `'none'` for no heading semantics. */
  @property({ attribute: 'heading-level', converter: declaredDefaultConverter('2') }) headingLevel: LyraHeadingLevel = '2';
  /** Supported flat primitive form schema. Unknown keywords block acceptance. */
  @property({ attribute: false })
  get schema(): FlatToolParamSchema { return this._schema; }
  set schema(value: FlatToolParamSchema) {
    if (value === this.assignedSchema) return;
    this.assignedSchema = value;
    const previous = this._schema;
    if (value == null) {
      this.schemaKind = 'empty';
      this._schema = EMPTY_SCHEMA;
    } else {
      const snapshot = snapshotFormValue(value);
      this._schema = snapshot.value as unknown as FlatToolParamSchema;
      // Classify the immutable snapshot once. An empty properties object cannot bypass validation.
      this.schemaKind = snapshot.invalid || snapshot.truncated || !isSupportedFlatToolParamSchema(this._schema)
        ? 'unsupported'
        : Object.keys(this._schema.properties).length || this._schema.required?.length ? 'fields' : 'empty';
    }
    this.requestUpdate('schema', previous);
  }
  private _schema = EMPTY_SCHEMA;
  // The last host-assigned objects: re-binding the same reference must not discard the typed draft.
  private assignedSchema: unknown = this._schema;
  private schemaKind: 'empty' | 'fields' | 'unsupported' = 'empty';
  private valueInvalid = false;
  /** Current draft. Nested input updates it; host assignments can replace it. */
  @property({ attribute: false })
  get value(): ToolParamFormValue { return this._value; }
  set value(value: ToolParamFormValue) {
    this.valueAssignedInCommit = true;
    this.expireAssignments();
    if (value === this.assignedValue) return;
    this.assignedValue = value;
    this.setDraft(value);
  }
  private _value: ToolParamFormValue = Object.freeze({});
  private assignedValue: unknown = this._value;
  private valueAssignedInCommit = false;
  private setDraft(value: ToolParamFormValue): void {
    const previous = this._value;
    const snapshot = snapshotFormValue(value);
    this.valueInvalid = snapshot.invalid || snapshot.truncated;
    this._value = snapshot.value;
    this.requestUpdate('value', previous);
  }
  /** Disable input and all response actions. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Submitted responses disable input and all response actions until reset by the host. */
  @property({ reflect: true, converter: QUESTION_STATUS })
  get status(): AgentQuestionStatus { return this._status; }
  set status(value: AgentQuestionStatus) {
    this.statusAssignedInCommit = true;
    this.expireAssignments();
    this.setStatus(QUESTION_STATUS.normalizeReflected(this, 'status', value));
  }
  private _status: AgentQuestionStatus = 'pending';
  private statusAssignedInCommit = false;
  private assignmentVersion = 0;
  /** An assignment that changed nothing starts no update, so it must not count for a later request. */
  private expireAssignments(): void {
    const version = ++this.assignmentVersion;
    queueMicrotask(() => {
      if (this.assignmentVersion !== version || this.isUpdatePending) return;
      this.valueAssignedInCommit = false;
      this.statusAssignedInCommit = false;
    });
  }
  private setStatus(value: AgentQuestionStatus): void {
    const previous = this._status;
    this._status = value;
    this.requestUpdate('status', previous);
  }

  private childRegistration?: Promise<unknown>;
  /** The response form's registration failed; a later render retries it. */
  @state() private formLoadFailed = false;

  protected override async getUpdateComplete(): Promise<boolean> {
    const complete = await super.getUpdateComplete();
    await this.childRegistration;
    // A form that was registered before still loads the fields of a new schema.
    await this.renderRoot.querySelector<LyraToolParamForm>(tag('tool-param-form'))?.updateComplete;
    return complete;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // A question without a form misses none, and Accept must not stay disabled for it.
    if (this.schemaKind !== 'fields') {
      if (this.formLoadFailed) this.formLoadFailed = false;
      // Nor does it wait for the form of the earlier question.
      this.childRegistration = undefined;
    }
    if (changed.has('requestId') && this.hasUpdated) {
      if (this.valueAssignedInCommit) {
        this.setDraft(this.assignedValue as ToolParamFormValue);
      } else {
        const empty: ToolParamFormValue = Object.freeze({});
        this.assignedValue = empty;
        this.setDraft(empty);
      }
      if (!this.statusAssignedInCommit) this.setStatus('pending');
      this.renderRoot.querySelector<LyraToolParamForm>(tag('tool-param-form'))?.startOver?.();
    }
    this.valueAssignedInCommit = false;
    this.statusAssignedInCommit = false;

    this.questionReplaced = this.hasUpdated && ['requestId', 'requester', 'message'].some((name) => changed.has(name));
    const focusTarget = shadowFocusTarget(this);
    if (this.questionReplaced) {
      this.questionRevision += 1;
      this.keyFromBefore = focusTarget !== null;
    }
    const focused = focusTarget?.getAttribute('part');
    this.questionUnread = this.questionReplaced || (this.questionUnread && focused === 'status');
    this.restoreActionFocus = this.status === 'pending' &&
      ((changed.get('status') === 'submitted' && focused === 'status') || (this.questionReplaced && focused === 'action'));
    this.submittedFocusAnchor = changed.get('status') === 'pending' && this.status === 'submitted' && !changed.has('requestId')
      ? captureComposedFocusRepair(this, this)?.activeElement ?? null
      : null;
  }
  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    for (const type of ['input', 'change', 'lr-change', 'lr-invalid']) root.addEventListener(type, containShadowChildEvent);
    root.addEventListener('keydown', this.onAnyKeyDown, true);
    return root;
  }

  private restoreActionFocus = false;
  /** Another question gets new buttons, so a press begun on the old ones ends nowhere. */
  private questionRevision = 0;
  private questionReplaced = false;
  /** No key was pressed since the question was replaced under the focus, so one that repeats was
   *  meant for the old one. A held Tab still moves on. */
  private keyFromBefore = false;
  private readonly onAnyKeyDown = (event: Event): void => {
    const { key, repeat } = event as KeyboardEvent;
    if (!repeat) this.keyFromBefore = false;
    else if (this.keyFromBefore && key !== 'Tab') event.preventDefault();
  };
  /** Replaced while the focus is on the submitted message, which it has not left since. */
  private questionUnread = false;
  private submittedFocusAnchor: Element | null = null;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private isMounting = true;
  override connectedCallback(): void {
    super.connectedCallback();
    this.isMounting = !this.hasUpdated;
    if (this.hasUpdated && (this.formLoadFailed || this.renderRoot.querySelector(':not(:defined)') !== null)) {
      requestContextUpdate(this);
    }
  }
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.childRegistration = undefined;
    this.restoreActionFocus = false;
    this.submittedFocusAnchor = null;
  }
  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
  }
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // The render that only reports a failed registration is not a later render: retrying from it
    // would re-import the failed chunk immediately, once per failure.
    const failureReportOnly = this.formLoadFailed && changed.size === 1 && changed.has('formLoadFailed');
    const registration = failureReportOnly ? undefined : loadLazyChildren(AGENT_QUESTION_CHILDREN, this.renderRoot);
    if (registration) {
      this.childRegistration = registration;
      void registration.then((loaded) => {
        if (!this.isConnected || this.childRegistration !== registration) return;
        if (loaded === !this.formLoadFailed) return;
        this.formLoadFailed = !loaded;
        if (!loaded && this.schemaKind === 'fields') {
          this.announcements.announceAssertive(this.localize('agentQuestionFormLoadFailed'));
        }
      });
    } else if (this.formLoadFailed && this.renderRoot.querySelector(tag('tool-param-form'))?.matches(':defined')) {
      // Only the form of this element counts: a class registered elsewhere leaves it unusable.
      this.formLoadFailed = false;
    }
    if (this.restoreActionFocus) {
      // The same question returns to its first response. An unread one starts at Decline, the safe answer.
      const response = this.questionUnread ? '[data-action="decline"]' : '';
      restoreComposedFocus(this, true, this.renderRoot.querySelector<HTMLButtonElement>(`button[part="action"]${response}:enabled`));
    }
    const anchor = this.submittedFocusAnchor;
    this.submittedFocusAnchor = null;
    const mounted = !this.isMounting;
    this.isMounting = false;
    if (!changed.has('status') || this.status !== 'submitted') return;
    if (anchor && this.isConnected) {
      const active = activeFocusFromHost(this);
      if (!active || active === this.ownerDocument.body || active === anchor) {
        const status = this.renderRoot.querySelector<HTMLElement>('[part="status"]');
        status?.focus();
        // Moving focus to the message already presents the text to assistive technology.
        if (status && shadowFocusTarget(this) === status) return;
      }
    }
    if (mounted) this.announcements.announcePolite(this.localize('agentQuestionSubmitted'));
  }
  private get inactive(): boolean {
    return this.disabled || this.status !== 'pending' || typeof this.requestId !== 'string' || this.requestId.trim() === '';
  }
  private input(event: CustomEvent<{ value: ToolParamFormValue }>, requestId: string): void {
    event.stopPropagation();
    if (this.inactive || requestId !== this.requestId) return;
    this.setDraft(event.detail.value);
    this.emit('lr-question-input', { requestId, value: this.value });
  }
  private responseDispatching = false;
  /** Whether the host still asks what the pressed button was rendered for. */
  private asks(question: RenderedQuestion): boolean {
    return question.requestId === this.requestId && question.requester === this.requester && question.message === this.message;
  }
  private respond(action: AgentQuestionAction, question: RenderedQuestion): void {
    const { requestId } = question;
    if (this.responseDispatching || this.inactive || !this.asks(question)) return;
    this.responseDispatching = true;
    try {
      let content: ToolParamFormValue | undefined;
      if (action === 'accept') {
        if (this.schemaKind === 'unsupported' || this.valueInvalid) return;
        if (this.schemaKind === 'empty') {
          content = {};
        } else {
          const form = this.renderRoot.querySelector<LyraToolParamForm>(tag('tool-param-form'));
          if (!form?.matches(':defined')) return;
          // Synchronize synchronous host assignments before validation, even before Lit's next render.
          const schema = this.schema;
          const value = this.value;
          form.schema = schema;
          form.value = value;
          if (!form.reportValidity()) return;
          // Validation events can synchronously replace the host request or its draft.
          if (this.inactive || !this.asks(question) || this.schema !== schema || this.value !== value) return;
          const effective = form.effectiveValue;
          content = Object.fromEntries(Object.keys(schema.properties)
            .filter((key) => Object.prototype.hasOwnProperty.call(effective, key) && effective[key] !== undefined)
            .map((key) => [key, effective[key]]));
        }
      }
      this.setStatus('submitted');
      this.emit('lr-question-response', action === 'accept'
        ? { requestId, action, content: content! }
        : { requestId, action });
    } finally {
      this.responseDispatching = false;
    }
  }
  override render(): TemplateResult {
    const { requestId, requester, message } = this;
    const question: RenderedQuestion = { requestId, requester, message };
    const defaultLabel = this.localize('agentQuestionLabel');
    const label = this.label === '' ? '' : normalizeLabel(this.label) ?? defaultLabel;
    const level = resolveHeadingLevel(this.headingLevel, '2');
    return html`<div part="base" role="group" aria-label=${ifDefined(resolveAccessibleName(this, label, defaultLabel))}>
      ${label === '' ? nothing : html`<div part="heading" role=${level ? 'heading' : nothing} aria-level=${level ?? nothing}>${label}</div>`}
      ${this.requester ? html`<p part="requester">${this.requester}</p>` : nothing}
      ${this.message ? html`<p part="message">${this.message}</p>` : nothing}
      ${this.schemaKind === 'empty' ? nothing : this.schemaKind === 'fields' ? html`<lr-tool-param-form .strings=${this.strings} .schema=${this.schema} .value=${this.value}
        .disabled=${this.inactive} @lr-input=${(event: CustomEvent<{ value: ToolParamFormValue }>) => this.input(event, requestId)}></lr-tool-param-form>`
        : html`<p part="error">${this.localize('agentQuestionUnsupported')}</p>`}
      ${this.formLoadFailed && this.schemaKind === 'fields'
        ? html`<p part="error">${this.localize('agentQuestionFormLoadFailed')}</p>` : nothing}
      <div part="actions" @keydown=${preventHeldPress}>${keyed(this.questionRevision, (['accept', 'decline', 'cancel'] as const).map((action) => html`<button
        part="action" type="button" data-action=${action} data-agent-action=${action === 'accept' ? 'brand' : 'neutral'} ?disabled=${this.inactive || (action === 'accept' && (this.schemaKind === 'unsupported' || this.formLoadFailed))}
        @click=${() => this.respond(action, question)}>${this.localize(action === 'accept' ? 'agentQuestionAccept' : action === 'decline' ? 'agentQuestionDecline' : 'cancel')}</button>`))}</div>
      ${this.status === 'submitted' ? html`<p part="status" tabindex="-1">${this.localize('agentQuestionSubmitted')}</p>` : nothing}
    </div>`;
  }
}

declare global { interface HTMLElementTagNameMap { 'lr-agent-question': LyraAgentQuestion; } }
