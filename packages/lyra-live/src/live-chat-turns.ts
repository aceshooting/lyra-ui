/**
 * Turn rendering for `<lr-live-chat>`: the per-turn view model, how each wire event updates it,
 * and the transcript template (prompts, replies, the collapsible `lr-details` tool-step list and the usage line).
 */
import { html, nothing, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { guard } from 'lit/directives/guard.js';
import { chatMessageTag, copyButtonTag, detailsTag, typingIndicatorTag } from './live-chat-tags.js';
import type { JsonValue, LiveUsage, LiveUsageSource, LiveWireEvent } from './types.js';
import type { LyraLiveStringKey } from './localization.js';

/** Per-instance string override map matching `LyraElement['strings']`. */
export type LiveStrings = Readonly<
  Record<string, string | Readonly<Partial<Record<'zero' | 'one' | 'two' | 'few' | 'many', string>> & { other: string }> | undefined>
>;

/** One tool step of a turn, as the step list shows it. */
interface LiveToolStep {
  id: string;
  name: string;
  state: 'running' | 'done' | 'error';
}

/** One exchange in the transcript: the prompt, the reply so far, its tool steps and its usage. */
export interface LiveTurnView {
  id: number;
  prompt: string;
  reply: string;
  steps: LiveToolStep[];
  status: 'running' | 'done';
  /** Tool reported by the latest `status` event while the turn runs. */
  tool?: string;
  usage?: LiveUsage;
  usageSource?: LiveUsageSource;
  /** Turns the server still allows, from `done.turnsLeft`. */
  turnsLeft?: number;
  /** The reply stopped at the output limit. */
  cut?: boolean;
}

/** A tabular tool result shown in the live dashboard. */
export interface LiveDataTable {
  title: string;
  /** Shown over the table instead of `title`, which exports keep; empty shows no caption. */
  caption?: string;
  columns: string[];
  rows: (string | number | boolean | null)[][];
}

/** Localize a key of `LYRA_LIVE_STRINGS`, filling `{placeholders}` from `values`. */
export type LiveTranslate = (key: LyraLiveStringKey, values?: Record<string, string | number>) => string;

const MAX_STEPS = 32;
const MAX_TABLE_ROWS = 200;
const MAX_TABLE_COLUMNS = 32;
const MAX_CELL = 500;
const MAX_SPOKEN = 1000;

/** True for a non-array object. */
const ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';

/** A fresh conversation id: 16 random characters of the URL-safe alphabet. */
export const newConversationId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => ID_ALPHABET[byte & 63]).join('');

/** Whether `value` has the shape of a conversation id (a server's own or one from history). */
export const isConversationId = (value: string): boolean => /^[A-Za-z0-9_-]{8,64}$/u.test(value);

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function cell(value: unknown): string | number | boolean | null {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return value.slice(0, MAX_CELL);
  return null;
}

/**
 * Read a tool result as a table: `{ columns, rows }` with string column names and array rows, or an
 * array of flat objects (`exportViewData`-like records). Anything else is not tabular. Bounded to
 * 32 columns and 200 rows; nested values become empty cells.
 */
export function tableFromResult(result: JsonValue | undefined, title: string): LiveDataTable | undefined {
  if (isRecord(result) && Array.isArray(result['columns']) && Array.isArray(result['rows'])) {
    const raw = result['columns'];
    if (!raw.length || !raw.every((c): c is string => typeof c === 'string')) return undefined;
    const columns = raw.slice(0, MAX_TABLE_COLUMNS);
    const rows = result['rows'].slice(0, MAX_TABLE_ROWS).filter(Array.isArray).map(row => columns.map((_, i) => cell(row[i])));
    return { title, columns, rows };
  }
  if (Array.isArray(result) && result.length && result.every(isRecord)) {
    const first = result[0] as Record<string, unknown>;
    const columns = Object.keys(first).slice(0, MAX_TABLE_COLUMNS);
    if (!columns.length) return undefined;
    const rows = result.slice(0, MAX_TABLE_ROWS).map(row => columns.map(column => cell((row as Record<string, unknown>)[column])));
    return { title, columns, rows };
  }
  return undefined;
}

/** The turn after one `text`, `status` or `tool` event; other events leave it unchanged. */
export function applyTurnEvent(turn: LiveTurnView, event: LiveWireEvent): LiveTurnView {
  switch (event.type) {
    case 'text':
      return { ...turn, reply: turn.reply + event.text, tool: undefined };
    case 'status':
      // `history-failed` is a store notice, not a tool the user waits on.
      return event.tool === 'history-failed' ? turn : { ...turn, tool: event.tool };
    case 'tool': {
      const steps = turn.steps.some(step => step.id === event.id)
        ? turn.steps.map(step => (step.id === event.id ? { ...step, state: event.state } : step))
        : [...turn.steps, { id: event.id, name: event.name, state: event.state }].slice(-MAX_STEPS);
      return { ...turn, steps, tool: event.state === 'running' ? event.name : undefined };
    }
    default:
      return turn;
  }
}

/** What a screen reader hears of a finished reply: all of it, or its first 1000 characters up to a word. */
export function spokenReply(reply: string): string {
  const text = reply.trim();
  if (text.length <= MAX_SPOKEN) return text;
  const start = text.slice(0, MAX_SPOKEN);
  const end = Math.max(start.lastIndexOf(' '), start.lastIndexOf('\n'));
  return `${(end > 0 ? start.slice(0, end) : start).trimEnd()}…`;
}

const STEP_KEYS: Record<LiveToolStep['state'], LyraLiveStringKey> = {
  running: 'liveStepRunning',
  done: 'liveStepDone',
  error: 'liveStepError',
};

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
  /** The host's `toolLabel`; a new one renames the tools of every turn. */
  toolLabel: unknown;
  /** The element's effective locale, for the numbers. */
  locale: string;
}

/** The strings of a turn; a turn renders again when one of them changes, as when a language loads late. */
const TURN_KEYS: readonly LyraLiveStringKey[] = [...Object.values(STEP_KEYS), 'liveToolSteps', 'liveToolStatus', 'liveUsage', 'liveUsageBrowser', 'liveTurnsLeft', 'liveWorking', 'liveReplyCut'];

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

function renderSteps(turn: LiveTurnView, o: TranscriptOptions): TemplateResult | typeof nothing {
  if (!turn.steps.length) return nothing;
  const names = formatToolList([...new Set(turn.steps.map(step => o.label(step.name)))], o.locale);
  return staticHtml`<${detailsTag} part="steps" class="steps" appearance="filled" size="s" summary=${o.t('liveToolSteps', { tools: names })} .strings=${o.strings}>
    <ul>
      ${turn.steps.map(step => html`<li data-state=${step.state}><span class="step-name">${o.label(step.name)}</span> <span class="step-state">${o.t(STEP_KEYS[step.state])}</span></li>`)}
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
  const running = turn.status === 'running';
  const waiting = running && !turn.reply;
  return staticHtml`
    <${chatMessageTag} class="message" message-role="user" actions-placement="outside" data-turn=${turn.id} .strings=${o.strings}><span class="text" dir="auto">${turn.prompt}</span>${renderCopy(turn.prompt, o.strings)}</${chatMessageTag}>
    ${turn.reply || turn.steps.length || running
      ? staticHtml`<${chatMessageTag} class="message" message-role="assistant" actions-placement="outside" without-announcements status=${running ? 'streaming' : 'sent'} data-turn=${turn.id} .strings=${o.strings}>
          ${renderSteps(turn, o)}
          ${turn.reply ? html`<span class="text" dir="auto">${turn.reply}</span>` : nothing}
          ${turn.cut ? html`<p class="status" data-cut>${o.t('liveReplyCut')}</p>` : nothing}
          ${running && turn.tool ? html`<p class="status">${o.t('liveToolStatus', { tool: o.label(turn.tool) })}</p>` : nothing}
          ${waiting ? staticHtml`<${typingIndicatorTag} class="working" label=${o.t('liveWorking')} .strings=${o.strings}></${typingIndicatorTag}>` : nothing}
          ${renderUsage(turn, o)}
          ${turn.reply && !running ? renderCopy(turn.reply, o.strings) : nothing}
        </${chatMessageTag}>`
      : nothing}
  `;
}

/** The transcript: one user and one assistant message per turn, in order. Only a changed turn is rendered again. */
export function renderTranscript(o: TranscriptOptions): TemplateResult {
  const strings = TURN_KEYS.map(key => o.t(key)).join('\n');
  return html`${o.turns.map(turn => guard([turn, strings, o.strings, o.showUsage, o.toolLabel, o.locale], () => renderTurn(turn, o)))}`;
}
