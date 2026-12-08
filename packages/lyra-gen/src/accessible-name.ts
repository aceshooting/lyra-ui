import type { JsonValue, LyraGenComponent, LyraGenNode } from './types.js';

const filled = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** Whether `key` is the accessible-name property of a role that may take its name from an ancestor, and so is required only outside a named ancestor of those roles. */
export const conditionallyRequiredName = (component: Pick<LyraGenComponent, 'accessibleName'>, key: string): boolean =>
  component.accessibleName?.required === true && (component.accessibleName.fromAncestor?.length ?? 0) > 0 && component.accessibleName.properties?.includes(key) === true;

/** The node's own accessible name, by the same sources validation accepts, or undefined. */
export function ownAccessibleName(component: LyraGenComponent | undefined, node: Pick<LyraGenNode, 'props' | 'text' | 'a11y'>): string | undefined {
  const name = component?.accessibleName;
  if (!name) return undefined;
  for (const key of name.properties ?? []) { const value = node.props?.[key]; if (filled(value)) return value; }
  if (name.properties?.length && filled(node.a11y?.label)) return node.a11y.label;
  if (name.text && filled(node.text)) return node.text;
  return undefined;
}

/** Walk a prepared ancestor chain to find the nearest listed ancestor's accessible name in O(depth). */
export function inheritedAccessibleName(
  parent: {
    readonly parent?: unknown;
    readonly next: {
      readonly node: Pick<LyraGenNode, 'type' | 'props' | 'text' | 'a11y'>;
      readonly definition: LyraGenComponent | undefined;
      readonly preparedInputs?: { readonly values: Readonly<Record<string, JsonValue>> };
    };
  } | undefined,
  roles: readonly string[],
): string | undefined {
  for (let current = parent; current; current = current.parent as typeof parent) {
    const ancestor = current.next;
    if (roles.includes(ancestor.node.type)) {
      const props = ancestor.preparedInputs?.values ?? ancestor.node.props;
      return ownAccessibleName(ancestor.definition, { props, text: ancestor.node.text, a11y: ancestor.node.a11y });
    }
  }
  return undefined;
}
