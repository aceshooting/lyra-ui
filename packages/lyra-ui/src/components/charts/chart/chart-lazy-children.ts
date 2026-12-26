import { defineLazyChildren } from '../../../internal/lazy-children.js';

let registered = false;

/**
 * Registers the deferred loading skeleton shared by `<lr-chart>` and its typed chart subclasses
 * without registering `<lr-chart>` itself.
 */
export function registerChartLazyChildren(): void {
  if (registered) return;
  registered = true;
  defineLazyChildren('chart', {
    skeleton: () => import('../../lr-skeleton.js'),
  });
}
