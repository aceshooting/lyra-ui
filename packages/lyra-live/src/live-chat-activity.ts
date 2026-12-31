/**
 * What `<lr-live-chat>` shows between a question and the first words of its reply: a headline with
 * the seconds, the tool steps in a short window that scrolls, and the reasoning a provider offers.
 * It loads with the first question; until then the typing indicator shows.
 */
import { html, nothing, type ChildPart, type ReactiveController, type ReactiveControllerHost, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { AsyncDirective, directive } from 'lit/async-directive.js';
import { keyed } from 'lit/directives/keyed.js';
import { repeat } from 'lit/directives/repeat.js';
import { adoptStyles } from '@aceshooting/lyra-ui/utilities/adopted-styles.js';
import { Announcer } from '@aceshooting/lyra-ui/utilities/announcer.js';
import { FollowTailController } from '@aceshooting/lyra-ui/utilities/follow-tail.js';
import { formatDuration } from '@aceshooting/lyra-ui/utilities/format.js';
import { styleMap } from '@aceshooting/lyra-ui/utilities/style-map.js';
import { isWaiting, STEP_KEYS } from './live-chat-activity-settings.js';
import { styles } from './live-chat-activity.styles.js';
import { iconTag, thinkingPanelTag } from './live-chat-tags.js';
import type { LiveToolStep, LiveTurnView, TranscriptOptions } from './live-chat-turns.js';

/** The seconds show from here on. */
const SHOW_TIME_MS = 3000;

/** Whole seconds: a fraction of one tells a reader nothing. */
const formatTime = (ms: number, o: TranscriptOptions): string | undefined => formatDuration(Math.round(ms / 1000), o.locale, { style: 'narrow' });

/** The time since `startedAt`, written once a second into its own text only. It rests in a hidden tab. */
class ElapsedDirective extends AsyncDirective {
  private timer?: ReturnType<typeof setTimeout> | undefined;
  private page?: Document | undefined;
  private part?: ChildPart;
  private startedAt = 0;
  private format: (ms: number) => string | undefined = String;

  override render(startedAt: number, format: (ms: number) => string | undefined): unknown {
    this.startedAt = startedAt;
    this.format = format;
    return this.next();
  }

  override update(part: ChildPart, args: [number, (ms: number) => string | undefined]): unknown {
    this.part = part;
    this.listen();
    return this.render(...args);
  }

  private listen(): void {
    if (this.page) return;
    this.page = this.part!.parentNode.ownerDocument!;
    this.page.addEventListener('visibilitychange', this.tick);
  }

  private readonly tick = (): void => this.setValue(this.next());

  private next(): unknown {
    clearTimeout(this.timer);
    const ms = performance.now() - this.startedAt;
    if (this.page?.hidden === false) this.timer = setTimeout(this.tick, 1000 - (ms % 1000));
    return ms < SHOW_TIME_MS ? nothing : this.format(Math.floor(ms / 1000) * 1000);
  }

  override disconnected(): void {
    clearTimeout(this.timer);
    this.page?.removeEventListener('visibilitychange', this.tick);
    this.page = undefined;
  }

  override reconnected(): void {
    this.listen();
    this.tick();
  }
}

const elapsed = directive(ElapsedDirective);

/** What happens right now, in words: a tool that runs or asks, else the model at work. */
function headline(turn: LiveTurnView, o: TranscriptOptions): string {
  const running = turn.steps.filter(step => step.state === 'running').at(-1)?.name;
  // The approval bar shows the first request as well.
  const name = turn.asking?.[0]?.name ?? running ?? turn.tool;
  if (!name) return turn.heading ?? o.t('thinking');
  if (o.hides(name)) return o.t('liveWorking');
  return o.t(turn.asking ? 'liveApprovalPrompt' : 'liveToolStatus', { tool: o.label(name) });
}

/** One line of the list: a call, or several equal ones in a row. */
interface ActivityRow {
  id: string;
  name: string;
  state: LiveToolStep['state'] | 'asking';
  count: number;
  ms?: number | undefined;
  summary?: string | undefined;
}

/** Equal calls in a row share a line; a failed, asking or summarized one keeps its own, so that no mark covers another result. */
function activityRows(steps: readonly LiveToolStep[], asking: LiveTurnView['asking']): ActivityRow[] {
  const rows: ActivityRow[] = [];
  const own = (state: ActivityRow['state']): string => (state === 'error' || state === 'asking' ? state : '');
  for (const { id, name, state: result, ms, summary } of steps) {
    const state = asking?.some(call => call.callId === id) ? 'asking' : result;
    const shownSummary = state === 'done' ? summary : undefined;
    const last = rows.at(-1);
    if (last && last.name === name && own(last.state) === own(state) && last.summary === undefined && shownSummary === undefined) {
      last.count += 1;
      last.ms = undefined;
      if (state === 'running') last.state = state;
    } else rows.push({ id, name, state, count: 1, ms, ...(shownSummary === undefined ? {} : { summary: shownSummary }) });
  }
  return rows;
}

function renderRow({ name, state, count, ms, summary }: ActivityRow, o: TranscriptOptions): TemplateResult {
  const label = o.t(state === 'asking' ? 'liveApprovalTitle' : STEP_KEYS[state]);
  const failed = state === 'error';
  // A failure is a word that everyone reads, not a mark alone.
  const mark = failed
    ? staticHtml`<${iconTag} part="activity-mark activity-mark-error" class="activity-mark" name="close"></${iconTag}>`
    : state === 'done'
      ? staticHtml`<${iconTag} part="activity-mark activity-mark-done" class="activity-mark" name="check" label=${label}></${iconTag}>`
      : state === 'asking'
        ? html`<span part="activity-mark activity-mark-asking" class="activity-mark" role="img" aria-label=${label}></span>`
        : html`<span part="activity-mark activity-mark-running" class="activity-mark" role="img" aria-label=${label}></span>`;
  return html`<li part="activity-step" data-state=${state}>${mark}<span class="activity-name">${o.label(name)}</span>${state === 'done' && summary ? html` <span class="activity-summary" dir="auto">${summary}</span>` : nothing}${count > 1 ? html`<span class="activity-count">×${o.formatNumber(count)}</span>` : nothing}${failed ? html`<span class="activity-failed">${label}</span>` : nothing}${o.activity.time && ms !== undefined && ms >= 1000
    ? html`<span class="activity-ms">${formatTime(ms, o)}</span>`
    : nothing}</li>`;
}

/** The reasoning: a few live lines during the wait, a collapsible text afterwards. Always plain text. */
function renderReasoning(turn: LiveTurnView, o: TranscriptOptions): TemplateResult | typeof nothing {
  const live = isWaiting(turn);
  let text = turn.reasoning?.trim();
  // The headline already shows the newest title.
  if (text && live && turn.heading) text = text.slice(0, text.lastIndexOf('\n') + 1).trimEnd();
  if (!text || !o.activity.reasoningLines) return nothing;
  return staticHtml`<${thinkingPanelTag} part="reasoning" class="reasoning" size="s" frame="plain" mode=${live ? 'live' : 'post-hoc'} ?expanded=${live || o.activity.after === 'open'} .strings=${o.strings}><span class="reasoning-text" dir="auto">${text}</span></${thinkingPanelTag}>`;
}

function renderBlock(turn: LiveTurnView, steps: readonly LiveToolStep[], label: string, o: TranscriptOptions, onScroll: () => void): TemplateResult {
  const { activity } = o;
  const text = headline(turn, o);
  return html`<div part="activity" class="activity" style=${styleMap({ '--_lr-activity-rows': activity.rows, '--_lr-activity-lines': activity.reasoningLines })}>
    <p class="activity-headline">${keyed(text, html`<span part="activity-label" class="activity-label" dir="auto">${text}</span>`)}${activity.time && turn.startedAt !== undefined
      ? html`<span part="activity-time" class="activity-time">${elapsed(turn.startedAt, ms => formatTime(ms, o))}</span>`
      : nothing}</p>
    ${label ? renderReasoning(turn, o) : nothing}
    ${label && steps.length
      ? html`<ul part="activity-steps" class="activity-steps" role="list" aria-label=${label} @scroll=${onScroll} @focusout=${onScroll}>
          ${turn.omittedSteps ? html`<li data-omitted>+${o.formatNumber(turn.omittedSteps)}</li>` : nothing}
          ${repeat(activityRows(steps, turn.asking), row => row.id, row => renderRow(row, o))}
        </ul>`
      : nothing}
  </div>`;
}

type Updating = Element & { updateComplete?: Promise<unknown> };

/** Renders the activity, follows the newest step, says each phase once, and lets the block shrink into what stays of it. */
export class LiveActivityController implements ReactiveController {
  private following = true;
  /** The row at the top of the window of a reader who scrolled up, and its distance from that top. */
  private held?: { row: HTMLElement; offset: number } | undefined;
  /** The block that this update replaces. */
  private leaving?: { message: Element; height: number } | undefined;
  private phase = '';
  private spoken = '';
  private readonly tail: FollowTailController;
  private readonly voice: Announcer;

  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement,
    private readonly view: { /** The latest turn. */ turn(): LiveTurnView | undefined; options(): TranscriptOptions; say(text: string): void },
  ) {
    host.addController(this);
    if (host.shadowRoot) adoptStyles(host.shadowRoot, styles.cssText);
    // Less than one row: a reader who goes back by a single step stays there.
    this.tail = new FollowTailController(host, { scroller: () => this.list, nearPx: 8 });
    this.voice = new Announcer({
      onFlush: text => {
        if (text === this.spoken) return;
        this.spoken = text;
        this.view.say(text);
      },
    });
  }

  private get list(): HTMLElement | null {
    return this.host.shadowRoot?.querySelector<HTMLElement>('.activity-steps') ?? null;
  }

  /** The block a reader sees while waiting; `label` names the list, and without one there is only the headline. */
  renderBlock(turn: LiveTurnView, steps: readonly LiveToolStep[], label: string, o: TranscriptOptions): TemplateResult {
    return renderBlock(turn, steps, label, o, this.onScroll);
  }

  readonly renderReasoning = renderReasoning;

  private readonly onScroll = (): void => {
    this.following = this.tail.atTail;
    this.markEdges();
  };

  hostUpdate(): void {
    const { list } = this;
    const row = list && !this.following ? [...list.children].find((item): item is HTMLElement => (item as HTMLElement).offsetTop + (item as HTMLElement).offsetHeight > list.scrollTop) : undefined;
    this.held = row && list ? { row, offset: row.offsetTop - list.scrollTop } : undefined;
    const turn = this.view.turn();
    // A plain reply has no settled details to fold into.
    const canFold = turn && !isWaiting(turn) && (turn.steps.length > 0 || !!turn.reasoning);
    const block = canFold ? this.host.shadowRoot?.querySelector<HTMLElement>('.activity') : null;
    const message = block?.closest('[data-turn]');
    this.leaving = block && message ? { message, height: block.offsetHeight } : undefined;
  }

  hostUpdated(): void {
    const { list, held, leaving } = this;
    this.held = this.leaving = undefined;
    if (!list) this.following = true;
    else if (this.following) this.tail.scrollToTail();
    else if (held?.row.isConnected) list.scrollTop = held.row.offsetTop - held.offset;
    this.markEdges();
    if (leaving) void this.fold(leaving.message, leaving.height);
    this.speak();
  }

  hostDisconnected(): void {
    this.voice.cancel();
    this.phase = this.spoken = '';
  }

  /** Fades the edges that hide steps, and makes the list a tab stop only while it scrolls; a focused one can keep the focus. */
  private markEdges(): void {
    const { list } = this;
    if (!list) return;
    const hidden = list.scrollHeight - list.clientHeight;
    list.toggleAttribute('data-above', list.scrollTop > 1);
    list.toggleAttribute('data-below', list.scrollTop < hidden - 1);
    if (hidden > 1) list.tabIndex = 0;
    else if (list.matches(':focus')) list.tabIndex = -1;
    else list.removeAttribute('tabindex');
  }

  /** What replaces the block starts at its height, so the transcript below does not jump. */
  private async fold(message: Element, height: number): Promise<void> {
    const settled = message.querySelector<HTMLElement>('.settled');
    if (!settled) return;
    await Promise.all(Array.from(settled.children, async child => (child as Updating).updateComplete));
    const end = settled.offsetHeight;
    if (!end || end >= height) return;
    settled.style.blockSize = `${height}px`;
    void settled.offsetHeight;
    settled.style.blockSize = `${end}px`;
    await Promise.allSettled(settled.getAnimations().map(animation => animation.finished));
    settled.style.blockSize = '';
  }

  /** Phases that change quickly are heard as the last of them; an approval request is announced by whoever asks. */
  private speak(): void {
    const turn = this.view.turn();
    const o = this.view.options();
    const waiting = turn !== undefined && isWaiting(turn) && (o.activity.mode === 'steps' || o.activity.mode === 'line');
    const phase = waiting && !turn.asking ? headline(turn, o) : '';
    if (!waiting) this.spoken = '';
    if (phase === this.phase) return;
    this.phase = phase;
    if (phase) this.voice.announce(phase);
    else this.voice.cancel();
  }
}
