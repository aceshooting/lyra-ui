/**
 * Network-free admission of a generated dashboard sent as tool input (`{ title, board }`), and the
 * catalog reference lookup a model reads while composing one. Every message here is English text
 * addressed to the model or a developer; a reader-facing surface localizes from the diagnostic codes.
 */
import { planDashboard } from './dashboard-plan.js';
import { describeCatalogRole, listCatalogRoles } from './prompts.js';
import { createViewFromRoot, parseToolInput } from './provider-tools.js';
import { formatRepairMessage } from './repair.js';
import { validateView } from './runtime.js';
import type { JsonObject, LyraGenCatalog, LyraGenDiagnostic, LyraGenNode, LyraGenView } from './types.js';

/** Default bound, in UTF-16 code units, of the serialized board (and of a board sent as a string). */
export const DASHBOARD_INPUT_MAX_LENGTH = 120_000;
/** Default count of broken components shown as isolation markers before the board goes back for repair. */
export const DASHBOARD_INPUT_MAX_ISOLATED = 3;
/** Longest accepted dashboard title, after trimming surrounding white space. */
export const DASHBOARD_TITLE_MAX_LENGTH = 120;

export interface LyraGenDashboardInputOptions {
  /** Surface the validated view belongs to; passed to `createViewFromRoot()`. */
  readonly surfaceId: string;
  /** Non-negative integer revision of the view on that surface. */
  readonly revision: number;
  /** Bound of the serialized board in UTF-16 code units; default `DASHBOARD_INPUT_MAX_LENGTH`. */
  readonly maxLength?: number;
  /** Most components isolated in place before rejection; default `DASHBOARD_INPUT_MAX_ISOLATED`. */
  readonly maxIsolated?: number;
}

/** One component replaced by an isolation marker, with an English repair note of at most 1000 characters. */
export interface LyraGenDashboardIsolatedNode {
  readonly nodeId: string;
  readonly repair: string;
}

/**
 * `view` is what a renderer shows (isolated nodes typed `lyra-gen:isolated`); `storable` keeps every
 * defective node in place, so storing or sending it and validating it again isolates the same nodes.
 * `warnings` carries the `layout.last-row` advice of `planDashboard()`, which never rejects a board.
 */
export type LyraGenDashboardInputResult =
  | {
    readonly ok: true;
    readonly title: string;
    readonly view: LyraGenView;
    readonly storable: LyraGenView;
    readonly isolated: readonly LyraGenDashboardIsolatedNode[];
    readonly warnings: readonly LyraGenDiagnostic[];
  }
  | {
    readonly ok: false;
    /** Complete English instruction for the model's next attempt (bounded to about 3000 characters plus a lead sentence). */
    readonly repairMessage: string;
    readonly diagnostics: readonly LyraGenDiagnostic[];
  };

const reject = (code: string, path: string, message: string): LyraGenDashboardInputResult =>
  ({ ok: false, repairMessage: message, diagnostics: [{ code, path, message, severity: 'error' }] });

const bounded = (value: number | undefined, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : fallback;

function pointerTo(node: LyraGenNode, id: string, path: string): string | undefined {
  if (node.id === id) return path;
  const children = node.children ?? [];
  for (let index = 0; index < children.length; index++) {
    const found = pointerTo(children[index]!, id, `${path}/children/${index}`);
    if (found !== undefined) return found;
  }
  return undefined;
}

/**
 * Validate `{ title, board }` tool input against `catalog` as revision `revision` of `surfaceId`.
 * The board may arrive as an object or as a JSON string (`parseToolInput()` with member `board`).
 * The title is 1 to 120 characters; `board.type` is `board` with at least one child. Validation
 * normalizes, accepts legacy forms and isolates component-local defects, at most `maxIsolated`
 * and only while one board section stays intact; otherwise `repairMessage` lists the defects for
 * a repair round. An invalid `surfaceId` or `revision` throws, as in `createViewFromRoot()`.
 */
export function validateDashboardInput(catalog: LyraGenCatalog, input: unknown, options: LyraGenDashboardInputOptions): LyraGenDashboardInputResult {
  const maxLength = bounded(options.maxLength, DASHBOARD_INPUT_MAX_LENGTH);
  const parsed = parseToolInput(input, { member: 'board', maxLength });
  if (!parsed.ok) {
    const reason = parsed.diagnostics.map(diagnostic => diagnostic.message).join(' ');
    return { ok: false, repairMessage: `board is not valid JSON: ${reason} Send the complete board as an object with id, type and children.`, diagnostics: parsed.diagnostics };
  }
  const value = parsed.value;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return reject('dashboard-input.object', '', 'Input must be an object with title and board.');
  const { title, board } = value as { readonly title?: unknown; readonly board?: unknown };
  if (typeof title !== 'string' || !title.trim() || title.length > DASHBOARD_TITLE_MAX_LENGTH)
    return reject('dashboard-input.title', '/title', `title must be a non-empty string of at most ${DASHBOARD_TITLE_MAX_LENGTH} characters.`);
  if (!board || typeof board !== 'object' || Array.isArray(board))
    return reject('dashboard-input.board', '/board', `board must be a JSON object (received ${Array.isArray(board) ? 'an array' : typeof board}).`);
  const root = board as { readonly type?: unknown; readonly children?: unknown };
  if (root.type !== 'board') return reject('dashboard-input.board-type', '/board/type', 'board.type must be "board"; put the metric-row and panels in board.children.');
  if (!Array.isArray(root.children) || root.children.length === 0)
    return reject('dashboard-input.children', '/board/children', 'board.children must contain at least one panel (optionally preceded by a metric-row).');
  if (JSON.stringify(board).length > maxLength) return reject('dashboard-input.too-large', '/board', 'The dashboard is too large; use fewer points or panels.');
  const envelope = createViewFromRoot(catalog, board as unknown as LyraGenNode, { surfaceId: options.surfaceId, revision: options.revision });
  const result = validateView(envelope, catalog, {
    normalize: true, legacy: true, recovery: 'isolate', keepDefective: true,
    maxIsolated: bounded(options.maxIsolated, DASHBOARD_INPUT_MAX_ISOLATED), requireIntactSection: true,
  });
  if (!result.ok) {
    const repair = formatRepairMessage(result.diagnostics, { maxCharacters: 3000 });
    return { ok: false, repairMessage: `The dashboard did not validate. Fix the listed paths and send the complete board again.\n${repair}`, diagnostics: result.diagnostics };
  }
  const isolated = (result.isolated ?? []).map(entry => ({ nodeId: entry.nodeId, repair: formatRepairMessage(entry.diagnostics, { maxCharacters: 1000 }) }));
  const warnings = planDashboard(result.value, catalog).warnings
    .filter(warning => warning.code === 'layout.last-row')
    .map((warning): LyraGenDiagnostic => ({ code: warning.code, path: pointerTo(result.value.root, warning.nodeId, '/root') ?? '', message: warning.message, severity: 'warning' }));
  return { ok: true, title: title.trim(), view: result.value, storable: result.storable ?? result.value, isolated, warnings };
}

/** `content` is English text for the model: role lines for `overview`, or one role's reference as JSON. */
export interface LyraGenCatalogDocsResult {
  readonly ok: boolean;
  readonly content: string;
}

/** Roles a ranked overview query returns at most. */
const OVERVIEW_QUERY_LIMIT = 40;

/**
 * Answer a `{ element, query? }` documentation request from a model. `element: 'overview'` lists
 * every role with its `type` aliases, or with a `query` (up to 80 characters) at most 40 ranked
 * roles with their summaries. Any other `element` (up to 64 characters) is a role name or `type`
 * alias resolved by `describeCatalogRole()`, answered with its reference as JSON of at most 8192
 * characters; an alias several roles share answers with the candidate roles. Malformed requests and
 * unknown roles return `ok: false` with an instruction instead of throwing.
 */
export function lookupCatalogDocs(catalog: LyraGenCatalog, input: unknown): LyraGenCatalogDocsResult {
  const request: { readonly element?: unknown; readonly query?: unknown } = input && typeof input === 'object' ? input : {};
  const name = request.element;
  if (typeof name !== 'string' || name.length > 64) return { ok: false, content: 'Supply a role name or overview.' };
  if (name === 'overview') {
    const query = request.query;
    if (query !== undefined && (typeof query !== 'string' || query.length > 80)) return { ok: false, content: 'Use a search phrase of up to 80 characters.' };
    const term = typeof query === 'string' ? query.trim() : '';
    const matches = term ? listCatalogRoles(catalog, { query: term, limit: OVERVIEW_QUERY_LIMIT }) : listCatalogRoles(catalog);
    const lines = matches.map(({ role, aliases, summary }) => role + (aliases.length ? ` (${aliases.join(', ')})` : '') + (term ? ` — ${summary}` : ''));
    return { ok: true, content: lines.join('\n') || 'No matches. Read overview without a query for all roles.' };
  }
  let description: JsonObject;
  try {
    description = describeCatalogRole(catalog, name, { maxCharacters: 8192 });
  } catch {
    return { ok: false, content: 'Unknown role. Read overview to discover supported roles.' };
  }
  const choice = description as { readonly ambiguous?: unknown; readonly candidates?: readonly string[] };
  if (choice.ambiguous === true) return { ok: false, content: `Choose a role: ${(choice.candidates ?? []).join(', ')}` };
  return { ok: true, content: JSON.stringify(description) };
}
