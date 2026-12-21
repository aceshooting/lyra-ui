/**
 * The chips of `<lr-live-chat>` (scripted choices, example prompts, quick tools) and scripted-mode
 * navigation: the Back and Start over buttons, the transcript and history after a navigation, and
 * the focus binding that hands lyra-gen's focus hint (the choice just undone, or the first choice of
 * a new step) to the matching suggestion chip once the step rendered.
 */
import { html, nothing, type TemplateResult } from 'lit';
import type { LyraGenScriptedConnection, LyraGenScriptedConversation, LyraGenScriptedViewTarget } from '@aceshooting/lyra-gen/scripted-conversation.js';
import type { LyraGenView } from '@aceshooting/lyra-gen/types.js';
import type { LiveQuickTool } from './live-chat-tools.js';
import type { LiveTranslate, LiveTurnView } from './live-chat-turns.js';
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

/** Whether a navigation succeeded with a view to show, or `null` for an empty canvas. */
export function isShownNavigation(value: unknown): value is Extract<LiveScriptedNavigation, { ok: true }> {
  const record = value as Partial<Extract<LiveScriptedNavigation, { ok: true }>> | undefined;
  return record?.ok === true && typeof record.view === 'object' && !Array.isArray(record.view);
}

/** What the navigation buttons need from the element. */
interface ScriptedNavOptions {
  t: LiveTranslate;
  canGoBack: boolean;
  canRestart: boolean;
  disabled: boolean;
  onBack(): void;
  onRestart(): void;
}

/** Back and Start over, shown above the scripted choices. */
function renderScriptedNav(o: ScriptedNavOptions): TemplateResult {
  return html`<div part="scripted-nav" class="scripted-nav">
    <lr-button size="s" appearance="filled" pill data-action="back" ?disabled=${o.disabled || !o.canGoBack} @click=${() => o.onBack()}>${o.t('liveScriptedBack')}</lr-button>
    ${o.canRestart ? html`<lr-button size="s" appearance="filled" pill data-action="restart" ?disabled=${o.disabled} @click=${() => o.onRestart()}>${o.t('liveScriptedRestart')}</lr-button>` : nothing}
  </div>`;
}

/** What the chips need from the element. */
export interface ChipsOptions {
  t: LiveTranslate;
  transport: LiveTransport | undefined;
  /** Example prompts on offer (none once the conversation started). */
  examples: readonly string[];
  quickTools: readonly LiveQuickTool[];
  label(name: string): string;
  disabled: boolean;
  onPrompt(text: string): void;
  onTool(tool: LiveQuickTool): void;
  onNavigate(kind: 'back' | 'restart'): void;
}

/** Scripted navigation and choices (or the example prompts), then the quick tools; nothing when none apply. */
export function renderChips(o: ChipsOptions): TemplateResult | typeof nothing {
  const transport = o.transport;
  const scripted = isScripted(transport);
  const suggestions = scripted
    ? transport.choices().map(choice => ({ suggestionId: choice.id, label: choice.label }))
    : o.examples.filter(e => typeof e === 'string' && e.trim()).map((label, i) => ({ suggestionId: `example-${i}`, label }));
  const nav = scripted && transport.back
    ? renderScriptedNav({
        t: o.t,
        canGoBack: transport.canGoBack?.() === true,
        canRestart: transport.restart !== undefined,
        disabled: o.disabled,
        onBack: () => o.onNavigate('back'),
        onRestart: () => o.onNavigate('restart'),
      })
    : nothing;
  const quick = o.quickTools.filter(tool => typeof tool?.name === 'string');
  if (nav === nothing && !suggestions.length && !quick.length) return nothing;
  return html`${nav}${suggestions.length
    ? html`<lr-suggestion-chips class="chips" wrap label=${o.t(scripted ? 'liveChooseFollowUp' : 'liveExamples')} .suggestions=${suggestions} ?disabled=${o.disabled}
        @lr-suggestion-select=${(e: CustomEvent<{ label: string }>) => o.onPrompt(e.detail.label)}></lr-suggestion-chips>`
    : nothing}${quick.length
    ? html`<lr-suggestion-chips class="quick-tools" wrap label=${o.t('liveQuickTools')} ?disabled=${o.disabled}
        .suggestions=${quick.map((tool, i) => ({ suggestionId: `tool-${i}`, label: tool.label || o.label(tool.name) }))}
        @lr-suggestion-select=${(e: CustomEvent<{ suggestionId: string }>) => { const tool = quick[Number(e.detail.suggestionId.slice(5))]; if (tool) o.onTool(tool); }}></lr-suggestion-chips>`
    : nothing}`;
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

  /** Connect to `conversation` and `view`, reconnecting when either changed; disconnect when either is missing. */
  sync(conversation: LyraGenScriptedConversation<unknown> | undefined, view: HTMLElement | null, scope: Element, resolve: ScriptedFocusResolver): void {
    if (conversation === this.conversation && (view ?? undefined) === this.view) return;
    this.disconnect();
    if (!conversation || !view) return;
    this.conversation = conversation;
    this.view = view;
    void import('@aceshooting/lyra-gen/scripted-conversation.js').then(({ connectScriptedConversation }) => {
      if (this.conversation !== conversation || this.view !== view) return;
      this.connection = connectScriptedConversation(conversation, view as unknown as LyraGenScriptedViewTarget, { assign: false, focusScope: scope, resolveFocus: focus => resolve(focus.choiceId) });
    });
  }

  disconnect(): void {
    this.connection?.disconnect();
    this.connection = undefined;
    this.conversation = undefined;
    this.view = undefined;
  }
}
