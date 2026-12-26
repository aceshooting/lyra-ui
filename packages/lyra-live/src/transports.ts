/**
 * The transport contract between `<lr-live-chat>` and whatever answers a turn, plus the three
 * built-in transports: `scriptedTransport` (a choice tree, no model, no key), `browserTransport`
 * (bring-your-own-key, the agent loop runs in the page) and `serverTransport` (a `lyra-live/1`
 * server holds the keys). Every transport yields the same `LiveWireEvent` union, ending each turn
 * with one `done` or `error` event, and never throws from `send`.
 */
export { browserTransport } from './browser-transport.js';
export type { BrowserTransportOptions } from './browser-transport.js';
export { createKeyStorage } from './key-storage.js';
export type { KeyStorageOptions, LiveKeyStorage } from './key-storage.js';
export { scriptedTransport } from './scripted-transport.js';
export type { ScriptedChoice, ScriptedNavigation, ScriptedStepContext, ScriptedStepResult, ScriptedTransport, ScriptedTransportOptions } from './scripted-transport.js';
export { LiveTransportError, serverTransport } from './server-transport.js';
export type { ServerTransportOptions } from './server-transport.js';
export type {
  LiveCatalogSource,
  LiveProviderConfig,
  LiveSendRequest,
  LiveTransport,
  LiveTransportConfig,
} from './transport-types.js';
