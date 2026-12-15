import { cloneOwnedValue } from '../../internal/owned-value-clone.js';
import type { LimitOverrides } from '../snapshot.js';
import type {
  LyraWidgetDocument,
  LyraWidgetNode,
} from '../../components/conversation/widget-renderer/resolve.js';
import { positiveInteger } from '../../internal/numbers.js';
import { isSafeNonArrayObject } from '../../internal/object-guards.js';
import {
  DEFAULT_PROVIDER_SNAPSHOT_LIMITS,
  createProviderSnapshotBudget,
  resolveProviderSnapshotLimits,
  snapshotProviderValue,
  type ProviderSnapshotLimits,
} from '../snapshot.js';

export interface A2UiLikeAction {
  id: string;
  payload?: unknown;
}

export interface A2UiLikeComponent {
  id: string;
  type: string;
  props?: Record<string, unknown>;
  text?: string;
  children?: string[];
  action?: A2UiLikeAction;
}

export interface A2UiLikeSurface {
  surfaceId?: string;
  rootId: string;
  components: A2UiLikeComponent[];
  data?: unknown;
}

/** A widget-compatible helper result. Assign `bindingState` separately to the renderer. */
export interface A2UiAdapterResult extends LyraWidgetDocument {
  readonly bindingState?: unknown;
}

export type A2UiTypeMap = Readonly<Record<string, string>>;

export interface A2UiAdapterLimits extends ProviderSnapshotLimits {
  maxComponents: number;
  maxDepth: number;
  maxOutputNodes: number;
  maxChildrenPerComponent: number;
}

export const DEFAULT_A2UI_ADAPTER_LIMITS: Readonly<A2UiAdapterLimits> = Object.freeze({
  ...resolveProviderSnapshotLimits({ maxNodes: 100_000, maxBytes: 8_388_608 }),
  maxComponents: 5_000,
  maxDepth: 32,
  maxOutputNodes: 5_000,
  maxChildrenPerComponent: 1_000,
});

function resolveLimits(limits: LimitOverrides<A2UiAdapterLimits>): Readonly<A2UiAdapterLimits> {
  const snapshot = resolveProviderSnapshotLimits({
    maxDepth: limits.maxDepth ?? DEFAULT_A2UI_ADAPTER_LIMITS.maxDepth,
    maxNodes: limits.maxNodes ?? DEFAULT_A2UI_ADAPTER_LIMITS.maxNodes,
    maxBytes: limits.maxBytes ?? DEFAULT_A2UI_ADAPTER_LIMITS.maxBytes,
    maxStringCharacters: limits.maxStringCharacters ?? DEFAULT_A2UI_ADAPTER_LIMITS.maxStringCharacters,
  });
  return Object.freeze({
    ...snapshot,
    maxComponents: positiveInteger(limits.maxComponents, DEFAULT_A2UI_ADAPTER_LIMITS.maxComponents),
    maxDepth: positiveInteger(limits.maxDepth, DEFAULT_A2UI_ADAPTER_LIMITS.maxDepth),
    maxOutputNodes: positiveInteger(limits.maxOutputNodes, DEFAULT_A2UI_ADAPTER_LIMITS.maxOutputNodes),
    maxChildrenPerComponent: positiveInteger(
      limits.maxChildrenPerComponent,
      DEFAULT_A2UI_ADAPTER_LIMITS.maxChildrenPerComponent,
    ),
  });
}

function isValidWidgetId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value === value.trim();
}

function componentRecord(value: unknown, limits: Readonly<A2UiAdapterLimits>): A2UiLikeComponent | null {
  if (!isSafeNonArrayObject(value)) return null;
  if (!isValidWidgetId(value['id']) || typeof value['type'] !== 'string') return null;
  if (value['props'] !== undefined && !isSafeNonArrayObject(value['props'])) return null;
  if (value['text'] !== undefined && typeof value['text'] !== 'string') return null;
  if (value['children'] !== undefined) {
    if (!Array.isArray(value['children'])
      || value['children'].length > limits.maxChildrenPerComponent
      || !value['children'].every((child) => typeof child === 'string')) {
      return null;
    }
  }
  const action = value['action'];
  if (action !== undefined && (!isSafeNonArrayObject(action) || !isValidWidgetId(action['id']))) {
    return null;
  }
  return value as unknown as A2UiLikeComponent;
}

/**
 * Maps a limited A2UI-like structural component graph into Lyra's versioned, allowlisted widget
 * document. This helper does not process native A2UI protocol messages or surface lifecycles.
 * Assign the returned `bindingState` to the renderer's separate controlled-state property.
 * Input, child-cardinality, traversal, and output budgets fail closed as `null`.
 */
export function adaptA2UiSurface(
  surface: unknown,
  typeMap: unknown,
  limits: LimitOverrides<A2UiAdapterLimits> = {},
): A2UiAdapterResult | null {
  const resolved = resolveLimits(limits);
  const budget = createProviderSnapshotBudget({
    maxDepth: Math.max(DEFAULT_PROVIDER_SNAPSHOT_LIMITS.maxDepth, resolved.maxDepth + 8),
    maxNodes: resolved.maxNodes,
    maxBytes: resolved.maxBytes,
    maxStringCharacters: resolved.maxStringCharacters,
  });
  const ownedSurface = snapshotProviderValue<unknown>(surface, budget);
  if (!ownedSurface.ok || !isSafeNonArrayObject(ownedSurface.value)) return null;
  const source = ownedSurface.value;
  const rootId = source['rootId'];
  const components = source['components'];
  if (!isValidWidgetId(rootId) || !Array.isArray(components)) return null;
  if (components.length > resolved.maxComponents) return null;

  const ownedTypeMap = snapshotProviderValue<unknown>(typeMap, budget);
  if (!ownedTypeMap.ok || !isSafeNonArrayObject(ownedTypeMap.value)) return null;
  const mappedTypes = ownedTypeMap.value;
  if (!Object.values(mappedTypes).every((value) => typeof value === 'string')) return null;

  const byId = new Map<string, A2UiLikeComponent>();
  for (const value of components) {
    const component = componentRecord(value, resolved);
    if (!component || byId.has(component.id)) return null;
    byId.set(component.id, component);
  }

  let remainingOutputNodes = resolved.maxOutputNodes;
  let outputLimitExceeded = false;
  const reserveOutputNode = (): boolean => {
    if (remainingOutputNodes <= 0) {
      outputLimitExceeded = true;
      return false;
    }
    remainingOutputNodes -= 1;
    return true;
  };

  const usedIds = new Set<string>();
  const visitCounts = new Map<string, number>();
  const allocateNodeId = (baseId: string): string => {
    if (!usedIds.has(baseId)) {
      usedIds.add(baseId);
      visitCounts.set(baseId, 1);
      return baseId;
    }
    let suffix = (visitCounts.get(baseId) ?? 1) + 1;
    let candidate = `${baseId}#${suffix}`;
    while (usedIds.has(candidate) || byId.has(candidate)) {
      suffix += 1;
      candidate = `${baseId}#${suffix}`;
    }
    visitCounts.set(baseId, suffix);
    usedIds.add(candidate);
    return candidate;
  };

  const ancestors = new Set<string>();
  const visit = (id: string, depth: number): LyraWidgetNode | null => {
    if (depth > resolved.maxDepth || ancestors.has(id) || outputLimitExceeded) return null;
    const component = byId.get(id);
    if (!component) return null;
    const mappedType = mappedTypes[component.type];
    if (typeof mappedType !== 'string' || !mappedType || !reserveOutputNode()) return null;
    const nodeId = allocateNodeId(component.id);
    const repeated = nodeId !== component.id;
    ancestors.add(id);
    const children: LyraWidgetNode[] = [];
    try {
      for (const childId of component.children ?? []) {
        if (outputLimitExceeded) break;
        const child = visit(childId, depth + 1);
        if (child) children.push(child);
      }
    } finally {
      ancestors.delete(id);
    }
    if (component.text) {
      if (!reserveOutputNode()) return null;
      children.unshift({ type: 'text', props: { value: component.text } });
    }
    const props = component.props
      ? (repeated ? cloneOwnedValue(component.props) : component.props)
      : undefined;
    const hasPayload = component.action !== undefined && Object.hasOwn(component.action, 'payload');
    const payload = hasPayload
      ? (repeated ? cloneOwnedValue(component.action!.payload) : component.action!.payload)
      : undefined;
    return {
      id: nodeId,
      type: mappedType,
      ...(props ? { props } : {}),
      ...(children.length ? { children } : {}),
      ...(component.action
        ? { actionId: component.action.id, ...(hasPayload ? { payload } : {}) }
        : {}),
    };
  };

  const root = visit(rootId, 0);
  if (!root || outputLimitExceeded) return null;
  return {
    version: '2',
    root,
    ...(Object.hasOwn(source, 'data') ? { bindingState: source['data'] } : {}),
  };
}
