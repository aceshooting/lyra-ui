/**
 * "Save dashboard" of `<lr-live-chat>`, loaded on the first save: the complete view behind the
 * canvas, with its bindings, actions and defective components, as lyra-gen's saved-dashboard document
 * (`format: 'lyra-dashboard'`), downloaded as JSON.
 */
import { downloadBlob } from '@aceshooting/lyra-ui/utilities/download.js';
import { validateDashboardDefinition, type DashboardDefinition } from '@aceshooting/lyra-gen/persistence.js';
import { validateView } from '@aceshooting/lyra-gen/runtime.js';
import type { LyraGenCatalog, LyraGenView } from '@aceshooting/lyra-gen/types.js';
import { cutText } from './utf8.js';

/** lyra-gen caps a saved dashboard's title at 512 characters. */
const MAX_TITLE = 512;
const MAX_NAME = 64;
/** Device stems Windows refuses as file names regardless of extension. */
const RESERVED_STEM = /^(?:con|prn|aux|nul|com\d|lpt\d)$/u;

/** `title` as a file name stem: NFKC letters and digits joined by hyphens, guarding Windows device names. */
export function dashboardFileName(title: string): string {
  const name = title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/gu, '');
  const stem = cutText(name, MAX_NAME).replace(/-+$/u, '');
  const base = !stem ? 'dashboard' : RESERVED_STEM.test(stem) ? `${stem}-dashboard` : stem;
  return `${base}.lyra-dashboard.json`;
}

/**
 * The view as a saved-dashboard document; throws when the catalog rejects the view. A component the
 * canvas isolates stays in the document as it is, so the file needs `recovery: 'isolate'` to open.
 */
export function savedDashboard(view: LyraGenView, title: string, catalog: LyraGenCatalog, legacy = false): DashboardDefinition {
  const checked = validateView(view, catalog, { recovery: 'isolate', legacy, normalize: legacy, keepDefective: true });
  if (!checked.ok) throw new TypeError('The dashboard cannot be saved.');
  const definition = { format: 'lyra-dashboard', version: 1, title: cutText(title, MAX_TITLE), view: checked.storable as unknown as LyraGenView, dataSources: [] } as const;
  return checked.isolated?.length ? definition : validateDashboardDefinition(definition, catalog);
}

/** Download the view as a saved-dashboard JSON file. `legacy`: the canvas shows it with `legacy`. */
export function saveDashboard(view: LyraGenView, title: string, catalog: LyraGenCatalog, doc: Document, legacy = false): void {
  const definition = savedDashboard(view, title, catalog, legacy);
  downloadBlob(JSON.stringify(definition, null, 2), dashboardFileName(definition.title), 'application/json', doc);
}
