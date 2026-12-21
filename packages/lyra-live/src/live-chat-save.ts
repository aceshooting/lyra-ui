/**
 * "Save dashboard" of `<lr-live-chat>`, loaded on the first save: the shown view as lyra-gen's
 * saved-dashboard document (`format: 'lyra-dashboard'`, validated against the catalog by
 * `validateDashboardDefinition`), downloaded as JSON.
 */
import { downloadBlob } from '@aceshooting/lyra-ui/utilities/download.js';
import { validateDashboardDefinition, type DashboardDefinition } from '@aceshooting/lyra-gen/persistence.js';
import type { LyraGenCatalog, LyraGenView } from '@aceshooting/lyra-gen/types.js';

/** lyra-gen caps a saved dashboard's title at 512 characters. */
const MAX_TITLE = 512;
const MAX_NAME = 64;

/** `title` as a file name stem: letters and digits joined by hyphens, else `dashboard`. */
export function dashboardFileName(title: string): string {
  const stem = title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).join('-').slice(0, MAX_NAME);
  return `${stem || 'dashboard'}.lyra-dashboard.json`;
}

/** The view as a validated saved-dashboard document; throws when the catalog rejects the view. */
export function savedDashboard(view: LyraGenView, title: string, catalog: LyraGenCatalog): DashboardDefinition {
  return validateDashboardDefinition({ format: 'lyra-dashboard', version: 1, title: title.slice(0, MAX_TITLE), view, dataSources: [] }, catalog);
}

/** Download the view as a saved-dashboard JSON file. */
export function saveDashboard(view: LyraGenView, title: string, catalog: LyraGenCatalog, doc: Document): void {
  const definition = savedDashboard(view, title, catalog);
  downloadBlob(JSON.stringify(definition, null, 2), dashboardFileName(definition.title), 'application/json', doc);
}
