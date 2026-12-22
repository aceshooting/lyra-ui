/** Catalogs returned by `createCatalog`: frozen, so validation results against them may be reused. */
const createdCatalogs = new WeakSet<object>();
/** Reviewed built-in role definitions eligible for the static SSR profile, keyed by component object identity. */
const ssrRoles = new WeakMap<object, string>();

export function markCreatedCatalog<T extends object>(catalog: T): T {
  createdCatalogs.add(catalog);
  return catalog;
}

export const isCreatedCatalog = (catalog: object): boolean => createdCatalogs.has(catalog);

export function markSsrRole<T extends object>(role: string, component: T): T {
  ssrRoles.set(component, role);
  return component;
}

export const isReviewedSsrRole = (role: string, component: unknown): boolean =>
  component !== null && typeof component === 'object' && ssrRoles.get(component) === role;
