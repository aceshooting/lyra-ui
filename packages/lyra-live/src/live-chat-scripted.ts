/**
 * The chips of `<lr-live-chat>` (scripted choices, example prompts, quick tools) and scripted-mode
 * navigation: the Back and Start over buttons, the transcript and history after a navigation, and
 * the focus binding that hands lyra-gen's focus hint (the choice just undone, or the first choice of
 * a new step) to the matching suggestion chip once the step rendered.
 */
import { html, nothing, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import type { LyraGenScriptedConnection, LyraGenScriptedConversation, LyraGenScriptedViewTarget } from '@aceshooting/lyra-gen/scripted-conversation.js';
import type { LyraGenView } from '@aceshooting/lyra-gen/types.js';
import type { KeepList } from './live-chat-stream.js';
import { suggestionChipsTag } from './live-chat-tags.js';
import type { LiveQuickTool } from './live-chat-tools.js';
import type { LiveStrings, LiveTranslate, LiveTurnView } from './live-chat-turns.js';
import type { LiveTransport } from './transports.js';
import type { JsonValue, LiveErrorCode, LiveMessage } from './types.js';

/** The outcome of a scripted `back()` or `restart()`. */
export type LiveScriptedNavigation = { ok: true; reply: string; title: string; view: JsonValue } | { ok: false; code: LiveErrorCode };

/** The parts of a scripted transport the element uses; `back`, `restart` and `conversation` are optional for host transports. */
export type LiveScriptedLike = LiveTransport & {
  choices(): { id: string; label: string }[];
  canGoBack?(): boolean;
  back?(signal?: AbortSignal): Promise<unknown>;
  restart?(signal?: AbortSignal): Promise<unknown>;
  readonly conversation?: LyraGenScriptedConversation<unknown>;
};

/** Whether a transport answers from a choice tree. */
export const isScripted = (transport: LiveTransport | undefined): transport is LiveScriptedLike =>
  typeof (transport as Partial<LiveScriptedLike> | undefined)?.choices === 'function';

/** Whether a scripted transport stands at a step without a dashboard, which leaves the canvas empty. */
export function isEmptyStep(transport: LiveTransport): boolean {
  const snapshot = isScripted(transport) ? transport.conversation?.snapshot : undefined;
  return snapshot?.status === 'ready' && !snapshot.document;
}

/** Whether a navigation succeeded with a view to show, or `null` for an empty canvas. */
export function isShownNavigation(value: unknown): value is Extract<LiveScriptedNavigation, { ok: true }> {
  const record = value as Partial<Extract<LiveScriptedNavigation, { ok: true }>> | undefined;
  return record?.ok === true && typeof record.view === 'object' && !Array.isArray(record.view);
}

/** Back and Start over for the top bar: undefined unless the transport is scripted and navigable. */
export function scriptedNav(transport: LiveTransport | undefined): { canGoBack: boolean; canRestart: boolean } | undefined {
  return isScripted(transport) && transport.back ? { canGoBack: transport.canGoBack?.() === true, canRestart: transport.restart !== undefined } : undefined;
}

/** What the chips need from the element. */
export interface ChipsOptions {
  t: LiveTranslate;
  strings: LiveStrings;
  transport: LiveTransport | undefined;
  /** Example prompts on offer (none once the conversation started). */
  examples: readonly string[];
  quickTools: readonly LiveQuickTool[];
  label(name: string): string;
  disabled: boolean;
  keep: KeepList;
  /** `choiceId` names the scripted choice, since labels may look alike. */
  onPrompt(text: string, choiceId?: string): void;
  onTool(tool: LiveQuickTool): void;
}

/** Scripted choices (or the example prompts), then the quick tools, as the transcript's last row; nothing when none apply. */
export function renderChips(o: ChipsOptions): TemplateResult | typeof nothing {
  const transport = o.transport;
  const scripted = isScripted(transport);
  const suggestions = o.keep('chips', scripted
    ? transport.choices().map(choice => ({ suggestionId: choice.id, label: choice.label }))
    : o.examples.filter(e => typeof e === 'string' && e.trim()).map((label, i) => ({ suggestionId: `example-${i}`, label })));
  const quick = o.quickTools.filter(tool => typeof tool?.name === 'string');
  if (!suggestions.length && !quick.length) return nothing;
  return html`<div class="transcript-chips">${suggestions.length
    ? staticHtml`<${suggestionChipsTag} class="chips" wrap label=${o.t(scripted ? 'liveChooseFollowUp' : 'liveExamples')} .suggestions=${suggestions} .strings=${o.strings} ?disabled=${o.disabled}
        @lr-suggestion-select=${(e: CustomEvent<{ label: string; suggestionId?: string }>) => o.onPrompt(e.detail.label, scripted ? e.detail.suggestionId : undefined)}></${suggestionChipsTag}>`
    : nothing}${quick.length
    ? staticHtml`<${suggestionChipsTag} class="quick-tools" wrap label=${o.t('liveQuickTools')} .strings=${o.strings} ?disabled=${o.disabled}
        .suggestions=${o.keep('quick-tools', quick.map((tool, i) => ({ suggestionId: `tool-${i}`, label: tool.label || o.label(tool.name) })))}
        @lr-suggestion-select=${(e: CustomEvent<{ suggestionId: string }>) => { const tool = quick[Number(e.detail.suggestionId.slice(5))]; if (tool) o.onTool(tool); }}></${suggestionChipsTag}>`
    : nothing}</div>`;
}

/** The neutral history of a scripted transcript: each turn's prompt and, when present, its reply. */
export function scriptedMessages(turns: readonly LiveTurnView[]): LiveMessage[] {
  const messages: LiveMessage[] = [];
  for (const turn of turns) {
    messages.push({ role: 'user', parts: [{ type: 'text', text: turn.prompt }] });
    if (turn.reply) messages.push({ role: 'assistant', parts: [{ type: 'text', text: turn.reply }] });
  }
  return messages;
}

/** A view navigation result as the canvas document; `null` empties the canvas. */
export const navigationView = (view: JsonValue): LyraGenView | null => view as unknown as LyraGenView | null;

/** Find the element focus returns to: the named choice chip, else the given fallback. */
export type ScriptedFocusResolver = (choiceId: string | undefined) => HTMLElement | null | undefined;

/** The chip of scripted choice `choiceId` under `root`, or the Back button when the step has no choices. */
export function choiceTarget(root: ParentNode, choiceId: string | undefined): HTMLElement | null | undefined {
  const chips = root.querySelector('.chips');
  const chip = choiceId === undefined ? undefined : [...(chips?.shadowRoot?.querySelectorAll<HTMLElement>('[data-suggestion-id]') ?? [])].find(node => node.dataset['suggestionId'] === choiceId);
  return chip ?? root.querySelector<HTMLElement>('[data-action="back"]');
}

/**
 * Binds the scripted conversation to the canvas view through lyra-gen's
 * `connectScriptedConversation`, so each rendered revision is reported back (`markRendered`) and the
 * focus hint lands on a chip. The view's document stays owned by the element, so a step's dashboard
 * still appears with its reply. The helper is imported lazily: only a scripted transport has already
 * loaded its module, so other modes never pay for it.
 */
export class ScriptedFocusLink {
  private connection?: LyraGenScriptedConnection;
  private conversation?: LyraGenScriptedConversation<unknown>;
  private view?: HTMLElement;
  private earlyTarget?: HTMLElement;
  private lastReady?: { readonly view: HTMLElement; readonly surfaceId: string; readonly revision: number };

  private readonly onEarlyReady = (event: Event): void => {
    const detail = (event as CustomEvent<{ readonly surfaceId?: unknown; readonly revision?: unknown }>).detail;
    if (
      this.earlyTarget &&
      detail &&
      typeof detail.surfaceId === 'string' &&
      typeof detail.revision === 'number'
    ) {
      this.lastReady = { view: this.earlyTarget, surfaceId: detail.surfaceId, revision: detail.revision };
    }
  };

  /** Record an `lr-gen-ready` event emitted before the lazy scripted connector finishes loading. */
  noteReady(
    detail: { readonly surfaceId: string; readonly revision: number } | undefined,
    view: HTMLElement | null,
  ): void {
    if (!detail || !view) return;
    this.lastReady = { view, surfaceId: detail.surfaceId, revision: detail.revision };
  }

  /** Connect to `conversation` and `view`, reconnecting when either changed; disconnect when either is missing. */
  sync(conversation: LyraGenScriptedConversation<unknown> | undefined, view: HTMLElement | null, scope: Element, resolve: ScriptedFocusResolver): void {
    if (conversation === this.conversation && (view ?? undefined) === this.view) return;
    this.reset(view ?? undefined);
    if (!conversation || !view) return;
    this.conversation = conversation;
    this.view = view;
    this.earlyTarget = view;
    view.addEventListener('lr-gen-ready', this.onEarlyReady);
    void import('@aceshooting/lyra-gen/scripted-conversation.js').then(({ connectScriptedConversation }) => {
      if (this.conversation !== conversation || this.view !== view) return;
      this.detachEarlyListener();
      this.connection = connectScriptedConversation(conversation, view as unknown as LyraGenScriptedViewTarget, { assign: false, focusScope: scope, resolveFocus: focus => resolve(focus.choiceId) });
      const missed = this.lastReady;
      if (!missed || missed.view !== view) return;
      const snapshot = conversation.snapshot;
      const viewDoc = (view as unknown as LyraGenScriptedViewTarget).document;
      if (
        snapshot.document &&
        !snapshot.rendered &&
        missed.surfaceId === snapshot.surfaceId &&
        missed.revision === snapshot.document.revision &&
        (!viewDoc || viewDoc.revision === missed.revision)
      ) {
        conversation.markRendered(missed.surfaceId, missed.revision);
      }
    }).catch(() => {
      if (this.conversation === conversation && this.view === view) {
        this.detachEarlyListener();
        this.conversation = undefined;
        this.view = undefined;
      }
    });
  }

  disconnect(): void {
    this.reset(undefined);
  }

  private detachEarlyListener(): void {
    if (!this.earlyTarget) return;
    this.earlyTarget.removeEventListener('lr-gen-ready', this.onEarlyReady);
    this.earlyTarget = undefined;
  }

  private reset(preserveReadyFor: HTMLElement | undefined): void {
    this.detachEarlyListener();
    this.connection?.disconnect();
    this.connection = undefined;
    this.conversation = undefined;
    this.view = undefined;
    if (this.lastReady?.view !== preserveReadyFor) this.lastReady = undefined;
  }
}
