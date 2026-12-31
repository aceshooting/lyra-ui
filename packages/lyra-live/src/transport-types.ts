/**
 * Shared transport contract types imported by both the built-in transport implementations and the
 * `transports.js` barrel.
 */
import type { LyraGenCatalog } from '@aceshooting/lyra-gen/types.js';
import type { LiveModelInfo } from './connector.js';
import type { JsonValue, LiveEffort, LiveErrorCode, LiveMessage, LiveWireEvent } from './types.js';

/**
 * A dashboard catalog, or a function that loads it. A transport calls the function when a turn first
 * needs the catalog and keeps what it returns, so a page can open without downloading one.
 */
export type LiveCatalogSource = LyraGenCatalog | (() => LyraGenCatalog | Promise<LyraGenCatalog>);

/** One user turn as the element hands it to a transport. */
export interface LiveSendRequest {
  prompt: string;
  /** The conversation so far. A stateful server receives only `conversationId` instead. */
  history: LiveMessage[];
  /** Provider id; defaults to the transport's first provider. */
  provider?: string;
  model?: string;
  effort?: LiveEffort;
  /** Serialized state of the dashboard on screen (untrusted data for the model). */
  viewContext?: string;
  /**
   * Identifier matching `^[A-Za-z0-9_-]{8,64}$`, stable across the turns of one conversation.
   * Omitted for a stateful server until its `start` event supplied one.
   */
  conversationId?: string;
  /** BCP 47 tag the reply should be written in (at most 35 characters). */
  locale?: string;
  /**
   * Host page data for the turn (the element's `requestContext`, for example a period or a
   * scenario). Servers receive it as the `context` field; the browser transport passes text as is
   * and serializes any other value as JSON.
   */
  context?: JsonValue;
  /** The choice of a scripted transport that the reader picked; `prompt` is its label. */
  choiceId?: string;
}

/** One selectable provider in the element's pickers. Never carries a key. */
export interface LiveProviderConfig {
  id: string;
  label: string;
  /** Models the provider offers; empty when they cannot be listed yet (for example before a key is entered). */
  models: LiveModelInfo[];
  /** Whether the provider has more models than `models` lists; a server sends at most 200. */
  modelsTruncated?: boolean;
  /** Why `models` is empty, when listing them failed; the element shows it. */
  modelsError?: LiveErrorCode;
  efforts?: LiveEffort[];
  /** The model the picker preselects, when the server names one it lists. */
  defaultModel?: string;
  /** The effort the picker preselects. */
  defaultEffort?: LiveEffort;
  /** Whether prompts and tool results leave the user's machine (the element shows a notice when true). */
  dataLeavesHost: boolean;
  /** Browser transport only: whether the user must enter a key before sending. */
  keyRequired?: boolean;
  /** Browser transport only: where the user gets a key. */
  keyUrl?: string;
}

/** What a transport offers before the first turn; the shape of the `lyra-live/1` `/config` response. */
export interface LiveTransportConfig {
  protocol: 'lyra-live/1';
  /** True when the server keeps conversations itself; the client then sends no history. */
  stateful: boolean;
  /** `'client'`: boards arrive as `dashboard-candidate` events the client validates. */
  dashboardValidation: 'server' | 'client';
  /** True when the server serves the history routes. */
  history?: boolean;
  defaultProvider?: string;
  /** May be empty: a tools-only server answers `runTool` but no chat turn. */
  providers: LiveProviderConfig[];
  /** Bounds the server reports. `maxContextBytes` (default 4096) bounds the serialized `context`; over it the transport fails the turn with `context-too-large` before sending. `directToolTimeoutMs` (when reported) aligns `<lr-live-chat>.runTool()` with long server direct-tool timeouts. */
  limits?: { maxPromptChars?: number; maxMessages?: number; maxBodyBytes?: number; maxTurns?: number; maxContextBytes?: number; directToolTimeoutMs?: number };
}

/**
 * Something that answers turns. `send` yields the turn's events and ends after its `done` or
 * `error` event (a transport may still yield a trailing `status` event, such as `history-failed`).
 * `config` rejects with a `LiveTransportError` whose `code` is `'unauthorized'` before login.
 * `provider` names the provider the user selected (none before a first choice); a transport may
 * list a costly or local provider's models only for it.
 */
export interface LiveTransport {
  readonly mode: 'scripted' | 'browser' | 'server';
  config?(signal: AbortSignal, provider?: string): Promise<LiveTransportConfig>;
  send(request: LiveSendRequest, signal: AbortSignal): AsyncIterable<LiveWireEvent>;
}
