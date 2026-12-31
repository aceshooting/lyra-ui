import { devWarnOnce } from './dev-warning.js';
import { tag } from './prefix.js';

/**
 * Members a major release removed without an alias, each with what replaces it. Nothing else reports
 * them at runtime: a listener for a retired event registers and never fires, and a retired property
 * becomes an unread expando. A copy failure's `lr-error` is not listed: icons and images inside those
 * elements still send an event of that name through them. Only the development entry imports this module.
 */
interface RetiredMembers {
  readonly events?: Readonly<Record<string, string>>;
  readonly properties?: readonly (readonly [string, string])[];
  readonly attributes?: Readonly<Record<string, string>>;
}

const POINT_ACTIVATE: RetiredMembers = { events: { 'lr-point-activate': 'lr-datum-activate' } };
const SOURCE_PAGE: RetiredMembers = {
  properties: [['sourcePage', 'sourcePageNumber, which starts at 1']],
  attributes: { 'source-page': 'source-page-number, which starts at 1' },
};
const REQUEST_CLOSE: RetiredMembers = { events: { 'lr-request-close': 'lr-close-request' } };
const RADIO_SELECT: RetiredMembers = { events: { 'lr-radio-select-request': 'lr-change-request' } };
const APPROVAL_DECIDE = { 'lr-tool-approval-decide-request': 'lr-approval-decision-request' };

const RETIRED: ReadonlyMap<string, RetiredMembers> = new Map([
  ...['chart', 'lite-chart', 'box-plot', 'histogram', 'histogram-core', 'bar-chart', 'bubble-chart', 'doughnut-chart',
    'line-chart', 'pie-chart', 'polar-area-chart', 'radar-chart', 'scatter-chart',
  ].map((name) => [name, POINT_ACTIVATE] as const),
  ...['document-library', 'eval-dataset', 'eval-result', 'flow-canvas', 'graph', 'ingestion-queue', 'knowledge-base',
    'knowledge-graph-explorer', 'neighbor-list', 'retrieval-results', 'test-results', 'thread-list',
  ].map((name) => [name, SOURCE_PAGE] as const),
  ...['dialog', 'drawer', 'sheet', 'tool-approval-dialog', 'tool-select-dialog'].map((name) => [name, REQUEST_CLOSE] as const),
  ...['radio', 'radio-button'].map((name) => [name, RADIO_SELECT] as const),
  ...['checkbox', 'checkbox-group', 'switch', 'toggle', 'toggle-group'].map((name) =>
    [name, { events: { [`lr-${name}-toggle-request`]: 'lr-change-request' } }] as const),
  ['agent-workspace', { events: APPROVAL_DECIDE }],
  ['dock-panel', { events: { 'lr-resize-input': 'lr-resize' } }],
  ['eval-run', { events: { 'lr-example-tool-approval-decide-request': 'lr-approval-decision-request' } }],
  ['gantt', { events: { 'lr-task-move': 'lr-task-move-request', 'lr-task-progress': 'lr-task-progress-request',
    'lr-task-resize': 'lr-task-resize-request' } }],
  ['pdf-viewer', { events: { 'lr-annotation-create': 'lr-annotation-create-request',
    'lr-annotation-update': 'lr-annotation-update-request', 'lr-annotation-delete': 'lr-annotation-delete-request' } }],
  ['scheduler', { events: { 'lr-event-create': 'lr-event-create-request', 'lr-event-move': 'lr-event-move-request',
    'lr-event-resize': 'lr-event-resize-request' } }],
  ['split-panel', { events: { 'lr-reposition-request': 'lr-resize-request' } }],
  ['tool-call-chip', { events: { 'lr-tool-activate': 'lr-tool-call-chip-select' } }],
  ['tool-result-dialog', { events: { 'lr-after-maximize-change': 'lr-maximize-change', ...REQUEST_CLOSE.events } }],
  ['tool-timeline', { events: { 'lr-tool-approval-open': 'lr-approval-open', 'lr-tool-approval-close': 'lr-approval-close',
    ...APPROVAL_DECIDE } }],
  ['chip', { events: { 'lr-chip-change': 'lr-change', 'lr-chip-toggle-request': 'lr-change-request' } }],
  ['tour', { events: { 'lr-tour-end-request': 'lr-close-request' } }],
  ['log-viewer', { events: { 'lr-log-copy': 'lr-copy and lr-copy-error', 'lr-log-export': 'lr-export-request' } }],
  ['live-chat', {
    attributes: { 'hide-history': 'without-history', 'hide-usage': 'without-usage', 'show-metrics': 'with-metrics' },
    properties: [
      ['hideHistory', 'withoutHistory'],
      ['hideUsage', 'withoutUsage'],
      ['showMetrics', 'withMetrics'],
    ],
  }],
]);

const PREFIX = tag('');
const retiredByPrototype = new WeakMap<object, RetiredMembers | null>();

function lookupRetired(name: string | undefined): RetiredMembers | undefined {
  return name?.startsWith(PREFIX) ? RETIRED.get(name.slice(PREFIX.length)) : undefined;
}

function retiredMembers(host: Element): RetiredMembers | undefined {
  const proto = Object.getPrototypeOf(host) as object | null;
  if (proto !== null && proto !== Object.prototype && proto !== globalThis.HTMLElement?.prototype) {
    const cached = retiredByPrototype.get(proto);
    if (cached !== undefined) return cached ?? undefined;
    // A server DOM shim may construct a host without a name.
    const name: string | undefined = host.localName;
    if (name === undefined) return undefined;
    const found = lookupRetired(name) ?? null;
    retiredByPrototype.set(proto, found);
    return found ?? undefined;
  }
  return lookupRetired(host.localName);
}

function warnRetired(host: Element, kind: 'event' | 'property' | 'attribute', name: string, replacement: string): void {
  const effect = kind === 'event' ? 'is no longer fired' : 'is no longer read';
  devWarnOnce(`lyra-retired:${host.localName}:${kind}:${name}`,
    `<${host.localName}>: ${kind} '${name}' ${effect}; use ${replacement}.`);
}

/** Reports a listener added on the element itself for an event it no longer fires. */
export function warnRetiredListener(host: Element, type: string): void {
  const events = retiredMembers(host)?.events;
  if (events && Object.hasOwn(events, type)) warnRetired(host, 'event', type, events[type]!);
}

/** Reports a removed attribute with its replacement; `false` when `name` is not one. */
export function warnRetiredAttribute(host: Element, name: string): boolean {
  const attributes = retiredMembers(host)?.attributes;
  if (!attributes || !Object.hasOwn(attributes, name)) return false;
  warnRetired(host, 'attribute', name, attributes[name]!);
  return true;
}

/**
 * Reports a removed property that a page has set on `host`, on connection and with each update. It
 * only looks: an accessor here would make `'sourcePage' in element`, the usual way to support two
 * majors, true in development and false in production.
 */
export function watchRetiredProperties(host: Element): void {
  const properties = retiredMembers(host)?.properties;
  if (!properties) return;
  for (const [name, replacement] of properties) {
    if (Object.hasOwn(host, name)) warnRetired(host, 'property', name, replacement);
  }
}
