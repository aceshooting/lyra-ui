/**
 * Turn rendering for `<lr-live-chat>`: the per-turn view model, how each wire event updates it,
 * and the transcript template (prompts, replies, the collapsible `lr-details` tool-step list and the usage line; the wait before a reply is in live-chat-activity.ts).
 */
import { html, nothing, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { guard } from 'lit/directives/guard.js';
import { repeat } from 'lit/directives/repeat.js';
import { isWaiting, STEP_KEYS, type ActivitySettings, type LiveStepState } from './live-chat-activity-settings.js';
import { chatMessageTag, copyButtonTag, detailsTag, typingIndicatorTag } from './live-chat-tags.js';
import type { JsonValue, LiveUsage, LiveUsageSource, LiveWireEvent } from './types.js';
import type { LyraLiveStringKey } from './localization.js';
import { cutText } from './utf8.js';

/** Per-instance string override map matching `LyraElement['strings']`. */
export type LiveStrings = Readonly<
  Record<string, string | Readonly<Partial<Record<'zero' | 'one' | 'two' | 'few' | 'many', string>> & { other: string }> | undefined>
>;

/** One tool step of a turn, as the step list shows it. */
export interface LiveToolStep {
  id: string;
  name: string;
  state: LiveStepState;
  /** How long the finished call took. */
  ms?: number | undefined;
  /** Short plain-text success summary reported on a completed step. */
  summary?: string | undefined;
}

/** One exchange in the transcript: the prompt, the reply so far, its tool steps and its usage. */
export interface LiveTurnView {
  id: number;
  prompt: string;
  reply: string;
  steps: LiveToolStep[];
  /** Earlier steps that are no longer listed. */
  omittedSteps?: number;
  status: 'running' | 'done';
  /** Tool reported by the latest `status` event while the turn runs. */
  tool?: string;
  /** When the question was sent, on the clock of `performance.now()`. */
  startedAt?: number;
  /** The calls that wait for the reader's approval, in the order they came. */
  asking?: readonly { callId: string; name: string }[] | undefined;
  /** What the provider shows of the model's reasoning: untrusted plain text, its newest part when long. */
  reasoning?: string;
  /** The newest line of `reasoning`, while all of it came as one title per event. */
  heading?: string | undefined;
  usage?: LiveUsage;
  usageSource?: LiveUsageSource;
  /** Turns the server still allows, from `done.turnsLeft`. */
  turnsLeft?: number;
  /** The reply stopped at the output limit. */
  cut?: boolean;
  /** The history kept only a part of this turn. */
  truncated?: boolean;
}

/** A tabular tool result shown in the live dashboard. */
export interface LiveDataTable {
  title: string;
  /** Shown over the table instead of `title`, which exports keep; empty shows no caption. */
  caption?: string;
  columns: string[];
  rows: (string | number | boolean | null)[][];
  /** Set when the result holds more than this table: its size, and the result that exports read in full. */
  limited?: { rows: number; columns: number; result: JsonValue };
}

/** Messages that Lyra UI already has, with its translations. */
export const LIVE_SHARED_STRINGS = Object.freeze({
  terminalOutputTruncated: 'Some output was omitted because it exceeded the size limit.',
  treeLimit: 'Only the first {count} items are shown.',
  backgroundRunsOpenFor: 'Open {label}',
  thinking: 'Thinking…',
});

/** Localize a key of `LYRA_LIVE_STRINGS` or `LIVE_SHARED_STRINGS`, filling `{placeholders}` from `values`. */
export type LiveTranslate = (key: LyraLiveStringKey | keyof typeof LIVE_SHARED_STRINGS, values?: Record<string, string | number>) => string;

const MAX_STEPS = 32;
const MAX_TABLE_ROWS = 200;
const MAX_TABLE_COLUMNS = 32;
const MAX_CELL = 500;
/** Records without shared fields make a table far larger than they are. */
const MAX_COMPLETE_CELLS = 5_000_000;
const MAX_SPOKEN = 1000;
const MAX_REASONING = 32_768;
const MAX_HEADING = 120;
const MAX_STEP_SUMMARY = 200;

/** Trimmed, bounded plain-text step summary, or undefined when empty or absent. */
export function stepSummary(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const text = raw.trim();
  return text ? cutText(text, MAX_STEP_SUMMARY) : undefined;
}

/** True for a non-array object. */
const ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';

/** A fresh conversation id: 16 random characters of the URL-safe alphabet. */
export const newConversationId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => ID_ALPHABET[byte & 63]).join('');

/** Whether `value` has the shape of a conversation id (a server's own or one from history). */
export const isConversationId = (value: string): boolean => /^[A-Za-z0-9_-]{8,64}$/u.test(value);

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function cell(value: unknown, maxLength: number): string | number | boolean | null {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return value.length > maxLength ? `${cutText(value, maxLength)}…` : value;
  return null;
}

/**
 * Read a tool result as a table: `{ columns, rows }` with string column names and array rows, or an
 * array of flat objects (`exportViewData`-like records), with a column for each field any of them has.
 * Anything else is not tabular. Nested values become empty cells. A table to show is bounded to 32 columns, 200 rows and 500 characters per cell and
 * says so in `limited`; `complete` reads everything, or nothing when that takes over 5 million cells.
 */
export function tableFromResult(result: JsonValue | undefined, title: string, complete = false): LiveDataTable | undefined {
  const [maxColumns, maxRows, maxCell] = complete ? [Infinity, Infinity, Infinity] : [MAX_TABLE_COLUMNS, MAX_TABLE_ROWS, MAX_CELL];
  const table = (columns: string[], records: readonly unknown[], read: (record: unknown, column: number) => unknown): LiveDataTable | undefined => {
    if (complete && columns.length * records.length > MAX_COMPLETE_CELLS) return undefined;
    const shown = columns.slice(0, maxColumns);
    let cut = shown.length < columns.length || records.length > maxRows;
    const rows = records.slice(0, maxRows).map(record => shown.map((_, i) => {
      const value = read(record, i);
      cut ||= typeof value === 'string' && value.length > maxCell;
      return cell(value, maxCell);
    }));
    return { title, columns: shown, rows, ...(cut ? { limited: { rows: records.length, columns: columns.length, result: result as JsonValue } } : {}) };
  };
  if (isRecord(result) && Array.isArray(result['columns']) && Array.isArray(result['rows'])) {
    const raw = result['columns'];
    if (!raw.length || !raw.every((c): c is string => typeof c === 'string')) return undefined;
    return table(raw, result['rows'].filter(Array.isArray), (row, i) => (row as unknown[])[i]);
  }
  if (Array.isArray(result) && result.length && result.every(isRecord)) {
    const columns = [...new Set(result.flatMap(record => Object.keys(record as Record<string, unknown>)))];
    return columns.length ? table(columns, result, (row, i) => (Object.hasOwn(row as object, columns[i]!) ? (row as Record<string, unknown>)[columns[i]!] : undefined)) : undefined;
  }
  return undefined;
}

/** One title per event makes the newest one a heading; any other text is prose for the rest of the turn. */
function withReasoning(turn: LiveTurnView, text: string): LiveTurnView {
  const all = (turn.reasoning ?? '') + text;
  const titles = turn.reasoning === undefined || turn.heading !== undefined;
  const heading = titles && text.length <= MAX_HEADING && /^[^\n]*\S[^\n]*\n$/u.test(text) ? text.trim() : undefined;
  return { ...turn, reasoning: all.length > MAX_REASONING ? all.slice(-MAX_REASONING).replace(/^[\uDC00-\uDFFF]/u, '') : all, heading };
}

/** The turn once the call `callId` no longer waits for approval; the others still do. */
function withoutAsking(turn: LiveTurnView, callId: string): LiveTurnView {
  const asking = turn.asking?.filter(call => call.callId !== callId);
  return asking?.length === turn.asking?.length ? turn : { ...turn, asking: asking?.length ? asking : undefined };
}

/** The turn after one `text`, `status`, `tool`, `reasoning` or approval event; other events leave it unchanged. */
export function applyTurnEvent(turn: LiveTurnView, event: LiveWireEvent): LiveTurnView {
  switch (event.type) {
    case 'text':
      return { ...turn, reply: turn.reply + event.text, tool: undefined };
    case 'reasoning':
      return withReasoning(turn, event.text);
    case 'approval-request':
      return { ...turn, asking: [...(withoutAsking(turn, event.callId).asking ?? []), { callId: event.callId, name: event.name }] };
    case 'approval-decision':
      return withoutAsking(turn, event.callId);
    case 'status':
      // `history-failed` is a store notice, not a tool the user waits on.
      return event.tool === 'history-failed' ? turn : { ...turn, tool: event.tool };
    case 'tool': {
      turn = withoutAsking(turn, event.id);
      const listed = turn.steps.some(step => step.id === event.id);
      const tool = event.state === 'running' ? event.name : undefined;
      // The end of a step that is no longer listed, and already counted.
      if (!listed && turn.omittedSteps && event.state !== 'running') return { ...turn, tool };
      const summary = event.state === 'done' ? stepSummary(event.summary) : undefined;
      const steps = listed
        ? turn.steps.map(step => (step.id === event.id ? { ...step, state: event.state, ms: event.ms, ...(summary === undefined ? {} : { summary }) } : step))
        : [...turn.steps, { id: event.id, name: event.name, state: event.state, ms: event.ms, ...(summary === undefined ? {} : { summary }) }];
      const omitted = Math.max(0, steps.length - MAX_STEPS);
      return { ...turn, steps: steps.slice(omitted), ...(omitted ? { omittedSteps: (turn.omittedSteps ?? 0) + omitted } : {}), tool };
    }
    default:
      return turn;
  }
}

/** What a screen reader hears of a finished reply: all of it, or its first 1000 characters up to a word. */
export function spokenReply(reply: string): string {
  const text = reply.trim();
  if (text.length <= MAX_SPOKEN) return text;
  const start = cutText(text, MAX_SPOKEN);
  const end = Math.max(start.lastIndexOf(' '), start.lastIndexOf('\n'));
  return `${(end > 0 ? start.slice(0, end) : start).trimEnd()}…`;
}

/** What the activity display renders into a turn once it has loaded. */
interface ActivityRenderer {
  renderBlock(turn: LiveTurnView, steps: readonly LiveToolStep[], label: string, o: TranscriptOptions): TemplateResult;
  renderReasoning(turn: LiveTurnView, o: TranscriptOptions): TemplateResult | typeof nothing;
}

/** What the transcript needs from the element. */
export interface TranscriptOptions {
  turns: readonly LiveTurnView[];
  t: LiveTranslate;
  strings: LiveStrings;
  formatNumber(value: number): string;
  /** Show the token usage line under finished replies (not in scripted mode). */
  showUsage: boolean;
  /** The display name of a tool. */
  label(name: string): string;
  /** Whether the host keeps this tool out of the transcript. */
  hides(name: string): boolean;
  /** The host's `toolLabel`; a new one renames the tools of every turn. */
  toolLabel: unknown;
  /** The element's effective locale, for the numbers. */
  locale: string;
  activity: ActivitySettings;
  /** A chat that shows one pane at a time: the turn that drew the dashboard gets a card that opens it. */
  board: { turn: number; card: TemplateResult; title: string } | undefined;
  /** Renders the activity; undefined until its module has loaded, when the typing indicator stands in. */
  view: ActivityRenderer | undefined;
}

/** The strings of a turn; a turn renders again when one of them changes, as when a language loads late. */
const TURN_KEYS: readonly Parameters<LiveTranslate>[0][] = [...Object.values(STEP_KEYS), 'liveToolSteps', 'liveToolStatus', 'liveUsage', 'liveUsageBrowser', 'liveTurnsLeft', 'liveWorking', 'liveReplyCut', 'liveApprovalPrompt', 'liveApprovalTitle', 'thinking', 'terminalOutputTruncated', 'backgroundRunsOpenFor', 'liveCanvas'];

const LIST_FORMATS = new Map<string, Intl.ListFormat>();

function formatToolList(names: readonly string[], locale: string): string {
  if (names.length <= 1) return names.join('');
  const ListFormat = (Intl as unknown as { ListFormat?: typeof Intl.ListFormat }).ListFormat;
  if (!ListFormat) return names.join(', ');
  const tag = locale || 'en';
  let formatter = LIST_FORMATS.get(tag);
  if (!formatter) {
    try {
      formatter = new ListFormat(tag, { style: 'short', type: 'conjunction' });
    } catch {
      formatter = new ListFormat('en', { style: 'short', type: 'conjunction' });
    }
    if (LIST_FORMATS.size >= 32) LIST_FORMATS.clear();
    LIST_FORMATS.set(tag, formatter);
  }
  return formatter.format(names);
}

/** "Tools used: …" with the display names, each once. */
const toolsUsed = (steps: readonly LiveToolStep[], o: TranscriptOptions): string =>
  o.t('liveToolSteps', { tools: formatToolList([...new Set(steps.map(step => o.label(step.name)))], o.locale) });

function renderSteps(turn: LiveTurnView, steps: readonly LiveToolStep[], o: TranscriptOptions): TemplateResult | typeof nothing {
  if (!steps.length) return nothing;
  return staticHtml`<${detailsTag} part="steps" class="steps" appearance="filled" size="s" ?open=${o.activity.after === 'open'} summary=${toolsUsed(steps, o)} .strings=${o.strings}>
    <ul>
      ${turn.omittedSteps ? html`<li data-omitted>+${o.formatNumber(turn.omittedSteps)}</li>` : nothing}
      ${steps.map(step => html`<li data-state=${step.state}><span class="step-name">${o.label(step.name)}</span> <span class="step-state">${o.t(STEP_KEYS[step.state])}</span>${step.state === 'done' && step.summary ? html` <span class="step-summary" dir="auto">${step.summary}</span>` : nothing}</li>`)}
    </ul>
  </${detailsTag}>`;
}

function renderUsage(turn: LiveTurnView, o: TranscriptOptions): TemplateResult | typeof nothing {
  if (!o.showUsage || turn.status !== 'done' || !turn.usage) return nothing;
  const line = o.t('liveUsage', { input: o.formatNumber(turn.usage.input), output: o.formatNumber(turn.usage.output) });
  return html`<p part="usage" class="usage">${line}${turn.usageSource === 'browser' ? html` · <span>${o.t('liveUsageBrowser')}</span>` : nothing}${turn.turnsLeft === undefined
    ? nothing
    : html` · <span data-turns-left>${o.t('liveTurnsLeft', { count: o.formatNumber(turn.turnsLeft) })}</span>`}</p>`;
}

/** Copy for a message's plain text (a reply's text only, without its tool steps or usage line); revealed on hover or focus. */
function renderCopy(text: string, strings: LiveStrings): TemplateResult {
  return staticHtml`<${copyButtonTag} slot="actions" class="copy" size="s" .value=${text} .strings=${strings}></${copyButtonTag}>`;
}

function renderTurn(turn: LiveTurnView, o: TranscriptOptions): TemplateResult {
  const { mode, after } = o.activity;
  const running = turn.status === 'running';
  const waiting = isWaiting(turn);
  const steps = turn.steps.filter(step => !o.hides(step.name));
  // The activity block shows the steps while the reader waits, and hands them over to this list.
  const listed = waiting ? mode === 'dots' : after !== 'hide';
  const card = o.board?.turn === turn.id ? o.board.card : nothing;
  const active = waiting && (mode === 'steps' || mode === 'line');
  const reasoning = listed && !waiting && o.view ? o.view.renderReasoning(turn, o) : nothing;
  const settled = listed && (steps.length || reasoning !== nothing) ? html`<div class="settled">${reasoning}${renderSteps(turn, steps, o)}</div>` : nothing;
  return staticHtml`
    <${chatMessageTag} class="message" message-role="user" actions-placement="outside" data-turn=${turn.id} .strings=${o.strings}><span class="text" dir="auto">${turn.prompt}</span>${renderCopy(turn.prompt, o.strings)}</${chatMessageTag}>
    ${turn.reply || settled !== nothing || card !== nothing || turn.truncated || (running && mode !== 'none')
      ? staticHtml`<${chatMessageTag} class="message" message-role="assistant" actions-placement="outside" without-announcements status=${running ? 'streaming' : 'sent'} ?data-awaiting=${active} data-turn=${turn.id} .strings=${o.strings}>
          ${settled}
          ${active && o.view ? o.view.renderBlock(turn, steps, mode === 'steps' ? toolsUsed(steps, o) : '', o) : nothing}
          ${turn.reply ? html`<span class="text" dir="auto">${turn.reply}</span>` : nothing}
          ${turn.cut ? html`<p class="status" data-cut>${o.t('liveReplyCut')}</p>` : nothing}
          ${turn.truncated ? html`<p class="status" data-truncated>${o.t('terminalOutputTruncated')}</p>` : nothing}
          ${running && turn.tool && !o.hides(turn.tool) && mode !== 'none' && (!waiting || mode === 'dots') ? html`<p class="status">${o.t('liveToolStatus', { tool: o.label(turn.tool) })}</p>` : nothing}
          ${waiting && (mode === 'dots' || (active && !o.view)) ? staticHtml`<${typingIndicatorTag} class="working" label=${o.t('liveWorking')} .strings=${o.strings}></${typingIndicatorTag}>` : nothing}
          ${card}
          ${renderUsage(turn, o)}
          ${turn.reply && !running ? renderCopy(turn.reply, o.strings) : nothing}
        </${chatMessageTag}>`
      : nothing}
  `;
}

/** The transcript: one user and one assistant message per turn, in order. Only a changed turn is rendered again. */
export function renderTranscript(o: TranscriptOptions): TemplateResult {
  const strings = TURN_KEYS.map(key => o.t(key)).join('\n');
  const activity = Object.values(o.activity).join();
  return html`${repeat(o.turns, turn => turn.id, turn => guard([turn, strings, o.strings, o.showUsage, o.toolLabel, o.locale, activity, o.view, o.board?.turn === turn.id ? o.board.title : undefined], () => renderTurn(turn, o)))}`;
}
