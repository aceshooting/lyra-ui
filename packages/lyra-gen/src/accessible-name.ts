import type { LyraGenCatalog, LyraGenComponent, LyraGenNode } from './types.js';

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

/** The name the nearest ancestor of one of `roles` supplies for node `id`, or undefined when there is none or it is unnamed. */
export function ancestorAccessibleName(root: LyraGenNode, id: string, roles: readonly string[], catalog: LyraGenCatalog): string | undefined {
  const lineage: LyraGenNode[] = [];
  const find = (node: LyraGenNode): boolean => {
    if (node.id === id) return true;
    lineage.push(node);
    for (const child of node.children ?? []) if (find(child)) return true;
    lineage.pop();
    return false;
  };
  if (!find(root)) return undefined;
  for (let index = lineage.length - 1; index >= 0; index--) {
    const ancestor = lineage[index]!;
    if (roles.includes(ancestor.type)) return ownAccessibleName(catalog.components[ancestor.type], ancestor);
  }
  return undefined;
}
