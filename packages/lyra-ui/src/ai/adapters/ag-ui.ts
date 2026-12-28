import { cloneOwnedValue } from '../../internal/owned-value-clone.js';
import { utf8ByteLength } from '../../internal/utf8.js';
import type { LimitOverrides } from '../snapshot.js';
import {
  DEFAULT_AGENT_STREAM_LIMITS,
  parseJsonPatch,
  type AgentStreamEvent,
  type AgentStreamLimits,
} from '../runtime.js';
import { applyCheckedSharedStatePatch } from '../shared-state-patch.js';
import type { ChatMessage, ChatMessageRole, MessagePart, ToolCallMessagePart, ToolInvocation } from '../types.js';
import { positiveInteger } from '../../internal/numbers.js';
import { isSafeNonArrayObject } from '../../internal/object-guards.js';
import {
  createProviderSnapshotBudget,
  resolveProviderSnapshotLimits,
  snapshotProviderValue,
  type ProviderSnapshotLimits,
} from '../snapshot.js';

export interface AgUiLikeEvent {
  type: string;
  eventId?: string;
  runId?: string;
  messageId?: string;
  role?: string;
  delta?: unknown;
  toolCallId?: string;
  toolCallName?: string;
  result?: unknown;
  message?: string;
  code?: string;
  snapshot?: unknown;
  messages?: unknown[];
  name?: string;
  value?: unknown;
  activityType?: string;
  content?: unknown;
  replace?: boolean;
  patch?: unknown[];
}

/** Application-defined data carried by an AG-UI CUSTOM event. */
export interface AgUiCustomEvent {
  name: string;
  value: unknown;
}

/** Host-owned identities for a custom data part; repeated targets replace that part. */
export interface AgUiCustomEventTarget {
  messageId: string;
  partId: string;
}

export interface AgUiAdapterOptions {
  /** Opts a custom event into named data rendering. Omitted or null ignores the event. */
  customEventTarget?: ((event: AgUiCustomEvent) => AgUiCustomEventTarget | null) | undefined;
}

export interface AgUiAdapterLimits extends ProviderSnapshotLimits {
  maxBufferedTools: number;
  /** Maximum retained message identities, including activity patch baselines. */
  maxBufferedMessages: number;
  maxToolArgumentBytes: number;
  maxTextDeltaCharacters: number;
}

export const DEFAULT_AG_UI_ADAPTER_LIMITS: Readonly<AgUiAdapterLimits> = Object.freeze({
  ...resolveProviderSnapshotLimits(),
  maxBufferedTools: 256,
  maxBufferedMessages: 512,
  maxToolArgumentBytes: 262_144,
  maxTextDeltaCharacters: 32_768,
});

interface ToolBuffer {
  name: string;
  argsText: string;
  argsBytes: number;
  args: Record<string, unknown>;
}

interface ActivityBuffer {
  activityType: string;
  content: Record<string, unknown>;
  bytes: number;
}

interface SnapshotCall {
  messageId: string;
  part: ToolCallMessagePart;
}

type MessageKind = 'text' | 'reasoning' | 'activity' | 'custom';

type EventWithoutCursor = AgentStreamEvent extends infer Event
  ? Event extends AgentStreamEvent
    ? Omit<Event, 'generation' | 'sequence' | 'eventId'>
    : never
  : never;

interface SnapshotMessageEntry {
  message: ChatMessage;
  kind: MessageKind;
}

function resolveLimits(limits: LimitOverrides<AgUiAdapterLimits>): Readonly<AgUiAdapterLimits> {
  return Object.freeze({
    ...resolveProviderSnapshotLimits(limits),
    maxBufferedTools: positiveInteger(limits.maxBufferedTools, DEFAULT_AG_UI_ADAPTER_LIMITS.maxBufferedTools),
    maxBufferedMessages: positiveInteger(limits.maxBufferedMessages, DEFAULT_AG_UI_ADAPTER_LIMITS.maxBufferedMessages),
    maxToolArgumentBytes: positiveInteger(
      limits.maxToolArgumentBytes,
      DEFAULT_AG_UI_ADAPTER_LIMITS.maxToolArgumentBytes,
    ),
    maxTextDeltaCharacters: positiveInteger(
      limits.maxTextDeltaCharacters,
      DEFAULT_AG_UI_ADAPTER_LIMITS.maxTextDeltaCharacters,
    ),
  });
}

function safeType(value: unknown): string | undefined {
  if (!isSafeNonArrayObject(value)) return undefined;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, 'type');
    return descriptor && 'value' in descriptor && typeof descriptor.value === 'string'
      ? descriptor.value
      : undefined;
  } catch {
    return undefined;
  }
}

function role(value: unknown): ChatMessageRole {
  if (value === 'developer') return 'system';
  return value === 'user' || value === 'system' ? value : 'assistant';
}

function objectArgs(text: string, limits: Readonly<AgUiAdapterLimits>): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    const owned = snapshotProviderValue<unknown>(parsed, createProviderSnapshotBudget(limits));
    return owned.ok && isSafeNonArrayObject(owned.value) ? owned.value : null;
  } catch {
    return null;
  }
}

/** What a tool returned: `content` in the protocol, `result` as a second name. */
function toolResult(source: Record<string, unknown>): Pick<ToolInvocation, 'result'> {
  const key = ['content', 'result'].find((name) => Object.hasOwn(source, name));
  return key ? { result: source[key] } : {};
}

/** The outcome of each tool call that a snapshot answers with a message of its own. */
function snapshotToolOutcomes(messages: readonly unknown[]): Map<string, Partial<ToolInvocation>> {
  const outcomes = new Map<string, Partial<ToolInvocation>>();
  for (const message of messages) {
    if (!isSafeNonArrayObject(message) || message['role'] !== 'tool' || typeof message['toolCallId'] !== 'string') continue;
    const error = message['error'];
    outcomes.set(message['toolCallId'], {
      ...toolResult(message),
      ...(typeof error === 'string' && error
        // A longer one would make the reducer refuse the whole snapshot.
        ? { status: 'error', error: error.slice(0, DEFAULT_AGENT_STREAM_LIMITS.maxStatusMessageCharacters) }
        : { status: 'success' }),
    });
  }
  return outcomes;
}

function snapshotToolCalls(
  value: unknown,
  messageId: string,
  outcomes: ReadonlyMap<string, Partial<ToolInvocation>>,
  limits: Readonly<AgUiAdapterLimits>,
): MessagePart[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((call: unknown): MessagePart[] => {
    if (!isSafeNonArrayObject(call) || typeof call['id'] !== 'string' || !call['id']) return [];
    const details = isSafeNonArrayObject(call['function']) ? call['function'] : {};
    return [{
      id: `${messageId}:tool:${call['id']}`,
      type: 'tool-call',
      state: 'complete',
      invocation: {
        id: call['id'],
        name: typeof details['name'] === 'string' && details['name'] ? details['name'] : 'tool',
        args: typeof details['arguments'] === 'string' ? objectArgs(details['arguments'], limits) ?? {} : {},
        // A snapshot does not say whether a call without a result still runs.
        status: 'pending',
        ...outcomes.get(call['id']),
      },
    }];
  });
}

/** The texts of a message: its content, or the text entries of content with several parts. */
function snapshotTexts(content: unknown): string[] {
  const entries: unknown[] = Array.isArray(content) ? content : [{ type: 'text', text: content }];
  return entries.flatMap((entry) => isSafeNonArrayObject(entry) && entry['type'] === 'text'
    && typeof entry['text'] === 'string' && entry['text'] ? [entry['text']] : []);
}

function snapshotMessage(
  value: unknown,
  index: number,
  outcomes: ReadonlyMap<string, Partial<ToolInvocation>>,
  limits: Readonly<AgUiAdapterLimits>,
): SnapshotMessageEntry | null {
  // A tool message is the outcome of a call, which is shown with that call.
  if (!isSafeNonArrayObject(value) || value['role'] === 'tool') return null;
  const id = typeof value['id'] === 'string' && value['id'] ? value['id'] : `snapshot-${index}`;
  if (value['role'] === 'activity') {
    if (typeof value['activityType'] !== 'string' || !value['activityType'] || !isSafeNonArrayObject(value['content'])) {
      return null;
    }
    return {
      kind: 'activity',
      message: {
        id,
        role: 'assistant',
        status: 'sent',
        parts: [{ id: `${id}:activity`, type: 'data', name: value['activityType'], data: value['content'], state: 'complete' }],
      },
    };
  }
  const partType = value['role'] === 'reasoning' ? 'reasoning' : 'text';
  return {
    kind: partType,
    message: {
      id,
      role: role(value['role']),
      status: 'sent',
      parts: [
        ...snapshotTexts(value['content']).map((text, position): MessagePart => ({
          id: position ? `${id}:${partType}:${position}` : `${id}:${partType}`, type: partType, text, state: 'complete',
        })),
        ...snapshotToolCalls(value['toolCalls'], id, outcomes, limits),
      ],
    },
  };
}

/**
 * Stateful, bounded mapper from AG-UI records to provider-neutral stream events.
 * Visible reasoning uses reasoning parts; activity and opted-in custom events use named data parts.
 * Compact chunks require upstream expansion. Phase, encrypted, raw, step, subagent, deprecated
 * thinking and unknown events are ignored; custom events require explicit host routing.
 */
export class AgUiStreamAdapter {
  private static readonly HANDLED_EVENT_TYPES = new Set([
    'RUN_STARTED',
    'RUN_FINISHED',
    'RUN_ERROR',
    'TEXT_MESSAGE_START',
    'REASONING_MESSAGE_START',
    'TEXT_MESSAGE_CONTENT',
    'REASONING_MESSAGE_CONTENT',
    'TEXT_MESSAGE_END',
    'REASONING_MESSAGE_END',
    'TOOL_CALL_START',
    'TOOL_CALL_ARGS',
    'TOOL_CALL_END',
    'TOOL_CALL_RESULT',
    'STATE_SNAPSHOT',
    'STATE_DELTA',
    'ACTIVITY_SNAPSHOT',
    'ACTIVITY_DELTA',
    'CUSTOM',
    'MESSAGES_SNAPSHOT',
  ]);

  private readonly tools = new Map<string, ToolBuffer>();
  /** The calls of the last message snapshot, whose results can still arrive as events. */
  private readonly snapshotCalls = new Map<string, SnapshotCall>();
  private readonly messages = new Map<string, MessageKind>();
  private readonly activities = new Map<string, ActivityBuffer>();
  private activityBytes = 0;
  private readonly limits: Readonly<AgUiAdapterLimits>;
  private readonly customEventTarget: AgUiAdapterOptions['customEventTarget'];
  private generation = 0;
  private sequence = 0;

  constructor(limits: LimitOverrides<AgUiAdapterLimits> = {}, options: AgUiAdapterOptions = {}) {
    this.limits = resolveLimits(limits);
    this.customEventTarget = options.customEventTarget;
  }

  get bufferedToolCount(): number {
    return this.tools.size;
  }

  /** Clears buffers and returns the matching reducer reset boundary. */
  reset(): AgentStreamEvent {
    this.clearBuffers();
    this.generation += 1;
    this.sequence = 0;
    return this.emit({ type: 'reset' });
  }

  private clearBuffers(): void {
    this.tools.clear();
    this.snapshotCalls.clear();
    this.messages.clear();
    this.activities.clear();
    this.activityBytes = 0;
  }

  private claimMessage(messageId: string, kind: MessageKind): AgentStreamEvent[] | null {
    const previous = this.messages.get(messageId);
    if (previous && kind === 'custom') return null;
    if (previous === 'custom' && kind !== 'activity') {
      this.messages.set(messageId, kind);
      return null;
    }
    if (previous && previous !== kind) return [];
    if (!previous && this.messages.size >= this.limits.maxBufferedMessages) {
      return this.failure('Buffered message count exceeds the configured adapter limit.', 'stream_limit_exceeded');
    }
    this.messages.set(messageId, kind);
    return null;
  }

  private patchLimits(): LimitOverrides<AgentStreamLimits> {
    return {
      maxSnapshotDepth: this.limits.maxDepth,
      maxSnapshotNodes: this.limits.maxNodes,
      maxSnapshotBytes: this.limits.maxBytes,
      maxRetainedBytes: Math.max(this.limits.maxBytes, DEFAULT_AGENT_STREAM_LIMITS.maxRetainedBytes),
      maxTextCharactersPerPart: this.limits.maxStringCharacters,
      maxStatusMessageCharacters: Math.min(
        this.limits.maxStringCharacters,
        DEFAULT_AGENT_STREAM_LIMITS.maxStatusMessageCharacters,
      ),
    };
  }

  private activity(messageId: string, activityType: string, content: unknown, eventId?: string): AgentStreamEvent[] {
    const snapshot = snapshotProviderValue<unknown>(content, createProviderSnapshotBudget(this.limits));
    if (!snapshot.ok) {
      return this.failure('Activity content exceeds the configured adapter limit.', 'stream_limit_exceeded');
    }
    if (!isSafeNonArrayObject(snapshot.value)) return [];
    const data = snapshot.value;
    const previous = this.activities.get(messageId);
    const bytes = this.activityBytes - (previous?.bytes ?? 0) + snapshot.bytes;
    if (bytes > this.limits.maxBytes) {
      return this.failure('Buffered activity content exceeds the configured adapter limit.', 'stream_limit_exceeded');
    }
    const rejected = this.claimMessage(messageId, 'activity');
    if (rejected) return rejected;
    this.activities.set(messageId, { activityType, content: data, bytes: snapshot.bytes });
    this.activityBytes = bytes;
    return [this.emit({
      type: 'message-part-upsert',
      messageId,
      role: 'assistant',
      part: { id: `${messageId}:activity`, type: 'data', name: activityType, data: content, state: 'complete' },
    }, eventId)];
  }

  private emit(event: EventWithoutCursor, eventId?: string, suffix?: string): AgentStreamEvent {
    this.sequence += 1;
    const correlatedId = eventId && suffix ? `${eventId}:${suffix}` : eventId;
    return {
      ...event,
      generation: this.generation,
      sequence: this.sequence,
      ...(correlatedId ? { eventId: correlatedId } : {}),
    } as AgentStreamEvent;
  }

  private failure(message: string, code: 'stream_limit_exceeded' | 'invalid_provider_event'): AgentStreamEvent[] {
    return [this.emit({ type: 'error', message, code })];
  }

  private toolInvocation(toolCallId: string, status: ToolInvocation['status']): ToolInvocation {
    const known = this.tools.get(toolCallId) ?? this.snapshotCalls.get(toolCallId)?.part.invocation;
    return {
      id: toolCallId,
      name: known?.name ?? 'tool',
      args: known ? cloneOwnedValue(known.args) : {},
      status,
    };
  }

  push(event: unknown): AgentStreamEvent[] {
    const eventType = safeType(event);
    if (!eventType || !AgUiStreamAdapter.HANDLED_EVENT_TYPES.has(eventType)) return [];
    if (eventType === 'CUSTOM' && !this.customEventTarget) return [];
    const owned = snapshotProviderValue<unknown>(event, createProviderSnapshotBudget(this.limits));
    if (!owned.ok) {
      return this.failure(
        owned.failure === 'limit' ? 'Provider event exceeds the configured adapter limit.' : 'Provider event is not serializable data.',
        owned.failure === 'limit' ? 'stream_limit_exceeded' : 'invalid_provider_event',
      );
    }
    if (!isSafeNonArrayObject(owned.value) || owned.value['type'] !== eventType) return [];
    const source = owned.value;
    const eventId = typeof source['eventId'] === 'string' ? source['eventId'] : undefined;

    switch (eventType) {
      case 'RUN_STARTED': {
        if (typeof source['runId'] !== 'string' || !source['runId']) return [];
        this.clearBuffers();
        this.generation += 1;
        this.sequence = 0;
        return [this.emit({ type: 'run-start', runId: source['runId'] }, eventId)];
      }
      case 'RUN_FINISHED': {
        if (source['runId'] !== undefined && typeof source['runId'] !== 'string') return [];
        const output = this.emit({
          type: 'run-status',
          ...(source['runId'] ? { runId: source['runId'] as string } : {}),
          status: { kind: 'done' },
        }, eventId);
        this.clearBuffers();
        return [output];
      }
      case 'RUN_ERROR': {
        if (source['message'] !== undefined && typeof source['message'] !== 'string') return [];
        if (source['code'] !== undefined && typeof source['code'] !== 'string') return [];
        if (source['runId'] !== undefined && typeof source['runId'] !== 'string') return [];
        const message = source['message'] as string | undefined ?? 'Agent run failed';
        const code = source['code'] as string | undefined;
        const output = [
          this.emit({ type: 'error', message, ...(code ? { code } : {}) }, eventId, 'error'),
          this.emit({
            type: 'run-status',
            ...(source['runId'] ? { runId: source['runId'] as string } : {}),
            status: { kind: 'error', message },
          }, eventId, 'status'),
        ];
        this.clearBuffers();
        return output;
      }
      case 'TEXT_MESSAGE_START':
      case 'REASONING_MESSAGE_START': {
        if (typeof source['messageId'] !== 'string' || !source['messageId']) return [];
        const reasoning = eventType === 'REASONING_MESSAGE_START';
        const preserveCustomParts = this.messages.get(source['messageId']) === 'custom';
        const rejected = this.claimMessage(source['messageId'], reasoning ? 'reasoning' : 'text');
        if (rejected) return rejected;
        return [this.emit({
          type: 'message-start',
          message: {
            id: source['messageId'],
            role: reasoning ? 'assistant' : role(source['role']),
            status: 'streaming',
            ...(preserveCustomParts ? {} : { parts: [] }),
          },
        }, eventId)];
      }
      case 'TEXT_MESSAGE_CONTENT':
      case 'REASONING_MESSAGE_CONTENT': {
        if (typeof source['messageId'] !== 'string' || !source['messageId'] || typeof source['delta'] !== 'string') return [];
        if (source['delta'].length > this.limits.maxTextDeltaCharacters) {
          return this.failure('Text delta exceeds the configured adapter limit.', 'stream_limit_exceeded');
        }
        const partType = eventType === 'REASONING_MESSAGE_CONTENT' ? 'reasoning' : 'text';
        const rejected = this.claimMessage(source['messageId'], partType);
        if (rejected) return rejected;
        return [this.emit({
          type: 'message-part-delta',
          messageId: source['messageId'],
          role: partType === 'reasoning' ? 'assistant' : role(source['role']),
          partId: `${source['messageId']}:${partType}`,
          partType,
          delta: source['delta'],
        }, eventId)];
      }
      case 'TEXT_MESSAGE_END':
      case 'REASONING_MESSAGE_END': {
        if (typeof source['messageId'] !== 'string' || !source['messageId']) return [];
        const rejected = this.claimMessage(source['messageId'], eventType === 'REASONING_MESSAGE_END' ? 'reasoning' : 'text');
        return rejected ?? [this.emit({ type: 'message-complete', messageId: source['messageId'] }, eventId)];
      }
      case 'TOOL_CALL_START': {
        if (typeof source['toolCallId'] !== 'string' || !source['toolCallId']) return [];
        if (!this.tools.has(source['toolCallId']) && this.tools.size >= this.limits.maxBufferedTools) {
          return this.failure('Buffered tool count exceeds the configured adapter limit.', 'stream_limit_exceeded');
        }
        if (source['toolCallName'] !== undefined && typeof source['toolCallName'] !== 'string') return [];
        const toolName = typeof source['toolCallName'] === 'string' && source['toolCallName']
          ? source['toolCallName']
          : 'tool';
        this.tools.set(source['toolCallId'], {
          name: toolName,
          argsText: '',
          argsBytes: 0,
          args: {},
        });
        return [this.emit({
          type: 'tool-upsert',
          invocation: this.toolInvocation(source['toolCallId'], 'running'),
        }, eventId)];
      }
      case 'TOOL_CALL_ARGS': {
        if (typeof source['toolCallId'] !== 'string' || !source['toolCallId'] || typeof source['delta'] !== 'string') return [];
        let buffer = this.tools.get(source['toolCallId']);
        if (!buffer) {
          if (this.tools.size >= this.limits.maxBufferedTools) {
            return this.failure('Buffered tool count exceeds the configured adapter limit.', 'stream_limit_exceeded');
          }
          const { name, args } = this.toolInvocation(source['toolCallId'], 'running');
          buffer = { name, argsText: '', argsBytes: 0, args };
        }
        const deltaBytes = utf8ByteLength(source['delta']);
        if (deltaBytes > this.limits.maxToolArgumentBytes - buffer.argsBytes) {
          this.tools.delete(source['toolCallId']);
          return this.failure('Tool arguments exceed the configured adapter limit.', 'stream_limit_exceeded');
        }
        buffer.argsText += source['delta'];
        buffer.argsBytes += deltaBytes;
        buffer.args = objectArgs(buffer.argsText, this.limits) ?? buffer.args;
        this.tools.set(source['toolCallId'], buffer);
        return [this.emit({
          type: 'tool-upsert',
          invocation: this.toolInvocation(source['toolCallId'], 'running'),
        }, eventId)];
      }
      case 'TOOL_CALL_END': {
        if (typeof source['toolCallId'] !== 'string' || !source['toolCallId']) return [];
        const invocation = this.toolInvocation(source['toolCallId'], 'running');
        const buffer = this.tools.get(source['toolCallId']);
        if (buffer) {
          buffer.argsText = '';
          buffer.argsBytes = 0;
        }
        return [this.emit({ type: 'tool-upsert', invocation }, eventId)];
      }
      case 'TOOL_CALL_RESULT': {
        if (typeof source['toolCallId'] !== 'string' || !source['toolCallId']) return [];
        const invocation = {
          ...this.toolInvocation(source['toolCallId'], 'success'),
          ...toolResult(source),
        };
        this.tools.delete(source['toolCallId']);
        const output = [this.emit({ type: 'tool-upsert', invocation }, eventId)];
        const shown = this.snapshotCalls.get(source['toolCallId']);
        if (shown) {
          output.push(this.emit({
            type: 'message-part-upsert',
            messageId: shown.messageId,
            role: 'assistant',
            part: { ...shown.part, invocation: cloneOwnedValue(invocation) },
          }, eventId, 'message'));
        }
        return output;
      }
      case 'STATE_SNAPSHOT':
        return Object.hasOwn(source, 'snapshot')
          ? [this.emit({ type: 'state-snapshot', snapshot: source['snapshot'] }, eventId)]
          : [];
      case 'STATE_DELTA': {
        const patch = parseJsonPatch(source['delta'], this.patchLimits());
        return patch ? [this.emit({ type: 'state-delta', patch }, eventId)] : [];
      }
      case 'ACTIVITY_SNAPSHOT': {
        if (typeof source['messageId'] !== 'string' || !source['messageId']
          || typeof source['activityType'] !== 'string' || !source['activityType']
          || !isSafeNonArrayObject(source['content'])
          || (source['replace'] !== undefined && typeof source['replace'] !== 'boolean')) return [];
        if (source['replace'] === false && this.messages.has(source['messageId'])) return [];
        return this.activity(source['messageId'], source['activityType'], source['content'], eventId);
      }
      case 'ACTIVITY_DELTA': {
        if (typeof source['messageId'] !== 'string' || typeof source['activityType'] !== 'string') return [];
        const previous = this.activities.get(source['messageId']);
        if (!previous || previous.activityType !== source['activityType']) return [];
        const patched = applyCheckedSharedStatePatch(previous.content, source['patch'], {
          snapshotLimits: this.limits,
          maxPatchOperations: DEFAULT_AGENT_STREAM_LIMITS.maxPatchOperations,
        });
        if (!patched.ok) {
          return patched.failure === 'limit'
            ? this.failure('Activity content exceeds the configured adapter limit.', 'stream_limit_exceeded')
            : [];
        }
        return this.activity(
          source['messageId'],
          source['activityType'],
          patched.value,
          eventId,
        );
      }
      case 'CUSTOM': {
        if (!this.customEventTarget || typeof source['name'] !== 'string' || !source['name']
          || !Object.hasOwn(source, 'value')) return [];
        let target: unknown;
        try {
          target = this.customEventTarget({ name: source['name'], value: source['value'] });
        } catch {
          return this.failure('Custom event routing failed.', 'invalid_provider_event');
        }
        if (target === null) return [];
        const ownedTarget = snapshotProviderValue<unknown>(target, createProviderSnapshotBudget(this.limits));
        const destination = ownedTarget.ok && isSafeNonArrayObject(ownedTarget.value) ? ownedTarget.value : null;
        if (!destination || typeof destination['messageId'] !== 'string' || !destination['messageId']
          || typeof destination['partId'] !== 'string' || !destination['partId']) return [];
        const value = snapshotProviderValue<unknown>(source['value'], createProviderSnapshotBudget(this.limits));
        if (!value.ok) {
          return this.failure('Custom event payload is invalid or exceeds the configured adapter limit.',
            value.failure === 'limit' ? 'stream_limit_exceeded' : 'invalid_provider_event');
        }
        const rejected = this.claimMessage(destination['messageId'], 'custom');
        if (rejected) return rejected;
        return [this.emit({
          type: 'message-part-upsert', messageId: destination['messageId'], role: 'assistant',
          part: { id: destination['partId'], type: 'data', name: source['name'], data: value.value, state: 'complete' },
        }, eventId)];
      }
      case 'MESSAGES_SNAPSHOT': {
        if (source['messages'] !== undefined && !Array.isArray(source['messages'])) return [];
        const records = source['messages'] ?? [];
        const outcomes = snapshotToolOutcomes(records);
        const entries = records
          .map((record, index) => snapshotMessage(record, index, outcomes, this.limits))
          .filter((entry): entry is SnapshotMessageEntry => entry !== null);
        if (entries.length > this.limits.maxBufferedMessages) {
          return this.failure('Buffered message count exceeds the configured adapter limit.', 'stream_limit_exceeded');
        }
        const kinds = new Map<string, MessageKind>();
        for (const { message, kind } of entries) {
          if (kinds.has(message.id)) return [];
          kinds.set(message.id, kind);
        }
        const activities = new Map<string, ActivityBuffer>();
        const messages: ChatMessage[] = [];
        let bytes = 0;
        for (const { message, kind } of entries) {
          messages.push(message);
          const part = message.parts?.[0];
          if (kind !== 'activity' || part?.type !== 'data' || !part.name) continue;
          const ownedContent = snapshotProviderValue<Record<string, unknown>>(
            part.data,
            createProviderSnapshotBudget(this.limits),
          );
          if (!ownedContent.ok || bytes + ownedContent.bytes > this.limits.maxBytes) {
            return this.failure('Buffered activity content exceeds the configured adapter limit.', 'stream_limit_exceeded');
          }
          activities.set(message.id, { activityType: part.name, content: ownedContent.value, bytes: ownedContent.bytes });
          bytes += ownedContent.bytes;
        }
        this.messages.clear();
        this.activities.clear();
        this.snapshotCalls.clear();
        for (const { id: messageId, parts } of messages) {
          for (const part of parts ?? []) {
            if (part.type !== 'tool-call') continue;
            // The snapshot replaces what the live events of this call have said so far.
            this.tools.delete(part.invocation.id);
            this.snapshotCalls.set(part.invocation.id, { messageId, part: cloneOwnedValue(part) });
          }
        }
        for (const [id, kind] of kinds) this.messages.set(id, kind);
        for (const [id, activity] of activities) this.activities.set(id, activity);
        this.activityBytes = bytes;
        return [this.emit({
          type: 'messages-snapshot',
          messages,
        }, eventId)];
      }
      default:
        return [];
    }
  }
}
