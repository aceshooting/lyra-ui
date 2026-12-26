import { devWarnOnce } from './dev-warning.js';
import { tag } from './prefix.js';

/**
 * Members a major release removed without an alias, each with what replaces it. Nothing else reports
 * them at runtime: a listener for a retired event registers and never fires, and a retired property
 * becomes an unread expando. Only the development entry imports this module.
 */
interface RetiredMembers {
  readonly events?: Readonly<Record<string, string>>;
  readonly properties?: Readonly<Record<string, string>>;
}

const POINT_ACTIVATE: RetiredMembers = { events: { 'lr-point-activate': 'lr-datum-activate' } };
const SOURCE_PAGE: RetiredMembers = { properties: { sourcePage: 'sourcePageNumber, which starts at 1' } };

const RETIRED: ReadonlyMap<string, RetiredMembers> = new Map([
  ...['chart', 'lite-chart', 'box-plot', 'histogram', 'histogram-core', 'bar-chart', 'bubble-chart', 'doughnut-chart',
    'line-chart', 'pie-chart', 'polar-area-chart', 'radar-chart', 'scatter-chart',
  ].map((name) => [name, POINT_ACTIVATE] as const),
  ...['document-library', 'eval-dataset', 'eval-result', 'flow-canvas', 'graph', 'ingestion-queue', 'knowledge-base',
    'knowledge-graph-explorer', 'neighbor-list', 'retrieval-results', 'test-results', 'thread-list',
  ].map((name) => [name, SOURCE_PAGE] as const),
  ['chip', { events: { 'lr-chip-change': 'lr-change' } }],
  ['tour', { events: { 'lr-tour-end-request': 'lr-close-request' } }],
  ['log-viewer', { events: { 'lr-log-copy': 'lr-copy and lr-copy-error', 'lr-log-export': 'lr-export-request' } }],
]);

function retiredMembers(host: Element): RetiredMembers | undefined {
  const prefix = tag('');
  // A server DOM shim may construct a host without a name.
  const name: string | undefined = host.localName;
  return name?.startsWith(prefix) ? RETIRED.get(name.slice(prefix.length)) : undefined;
}

function warnRetired(host: Element, kind: 'event' | 'property', name: string, replacement: string): void {
  const effect = kind === 'event' ? 'is no longer fired' : 'is no longer read';
  devWarnOnce(`lyra-retired:${host.localName}:${kind}:${name}`,
    `<${host.localName}>: ${kind} '${name}' ${effect}; use ${replacement}.`);
}

/** Reports a listener added on the element itself for an event it no longer fires. */
export function warnRetiredListener(host: Element, type: string): void {
  const replacement = retiredMembers(host)?.events?.[type];
  if (replacement !== undefined) warnRetired(host, 'event', type, replacement);
}

/** Reports a write to a removed property, made before (own data property) or after this call. */
export function watchRetiredProperties(host: Element): void {
  const properties = retiredMembers(host)?.properties;
  if (!properties) return;
  for (const [name, replacement] of Object.entries(properties)) {
    if (Object.hasOwn(host, name)) {
      delete (host as unknown as Record<string, unknown>)[name];
      warnRetired(host, 'property', name, replacement);
    }
    const prototype = Object.getPrototypeOf(host) as object;
    if (name in prototype) continue;
    Object.defineProperty(prototype, name, {
      configurable: true,
      get: () => undefined,
      set(this: Element) { warnRetired(this, 'property', name, replacement); },
    });
  }
}
