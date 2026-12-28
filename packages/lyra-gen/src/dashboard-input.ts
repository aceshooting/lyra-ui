/**
 * Network-free admission of a generated dashboard sent as tool input (`{ title, board }`), and the
 * catalog reference lookup a model reads while composing one. Every message here is English text
 * addressed to the model or a developer; a reader-facing surface localizes from the diagnostic codes.
 */
import { planDashboard } from './dashboard-plan.js';
import { ownDataProperty } from './json-bytes.js';
import { describeCatalogRole, listCatalogRoles } from './prompts.js';
import { createViewFromRoot, parseToolInput } from './provider-tools.js';
import { formatRepairMessage } from './repair.js';
import { validateView } from './runtime.js';
import { snapshotJson } from './schema.js';
import type { JsonObject, LyraGenCatalog, LyraGenDiagnostic, LyraGenNode, LyraGenView } from './types.js';

/** Default bound of a board: UTF-16 code units of one sent as a string, and UTF-8 bytes of the serialized object. */
export const DASHBOARD_INPUT_MAX_LENGTH = 120_000;
/** Default count of broken components shown as isolation markers before the board goes back for repair. */
export const DASHBOARD_INPUT_MAX_ISOLATED = 3;
/** Longest accepted dashboard title, after trimming surrounding white space. */
export const DASHBOARD_TITLE_MAX_LENGTH = 120;
/** Hard ceilings the `maxLength` and `maxIsolated` options are clamped to. */
const HARD_MAX_LENGTH = 1_000_000;
const HARD_MAX_ISOLATED = 32;

export interface LyraGenDashboardInputOptions {
  /** Surface the validated view belongs to; passed to `createViewFromRoot()`. */
  readonly surfaceId: string;
  /** Non-negative integer revision, or a function called once, only for an accepted board. */
  readonly revision: number | (() => number);
  /** Bound of a board sent as a string in UTF-16 code units, and of every board, serialized, in UTF-8 bytes; default `DASHBOARD_INPUT_MAX_LENGTH`, at most 1,000,000. */
  readonly maxLength?: number;
  /** Most components isolated in place before rejection; default `DASHBOARD_INPUT_MAX_ISOLATED`, at most 32 (0 isolates none). */
  readonly maxIsolated?: number;
}

/** A `planDashboard()` warning; `blocking` (only `layout.last-row`) means the model should fix it before the board is final. */
export interface LyraGenDashboardInputWarning extends LyraGenDiagnostic {
  readonly severity: 'warning';
  readonly blocking: boolean;
}

/** One component replaced by an isolation marker, with an English repair note of at most 1000 characters. */
export interface LyraGenDashboardIsolatedNode {
  readonly nodeId: string;
  readonly repair: string;
}

/**
 * `view` is what a renderer shows (isolated nodes typed `lyra-gen:isolated`); `storable` keeps every
 * defective node in place, so storing or sending it and validating it again isolates the same nodes.
 * `warnings` carries every `planDashboard()` warning, each marked `blocking` or not; none rejects a board.
 */
export type LyraGenDashboardInputResult =
  | {
    readonly ok: true;
    readonly title: string;
    readonly view: LyraGenView;
    readonly storable: LyraGenView;
    readonly isolated: readonly LyraGenDashboardIsolatedNode[];
    readonly warnings: readonly LyraGenDashboardInputWarning[];
  }
  | {
    readonly ok: false;
    /** Complete English instruction for the model's next attempt (bounded to about 3000 characters plus a lead sentence). */
    readonly repairMessage: string;
    readonly diagnostics: readonly LyraGenDiagnostic[];
  };

const reject = (code: string, path: string, message: string): LyraGenDashboardInputResult =>
  ({ ok: false, repairMessage: message, diagnostics: [{ code, path, message, severity: 'error' }] });

const bounded = (value: number | undefined, fallback: number, hard: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.min(hard, Math.floor(value)) : fallback;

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
 * The title is 1 to 120 characters after trimming; `board.type` is `board` with at least one child.
 * Validation normalizes, accepts legacy forms and isolates component-local defects, at most
 * `maxIsolated` and only while one board section stays intact; otherwise `repairMessage` lists the
 * defects for a repair round. An invalid `surfaceId` or `revision` (also one returned by a revision
 * function) throws `RangeError`, as in `createViewFromRoot()`.
 */
export function validateDashboardInput(catalog: LyraGenCatalog, input: unknown, options: LyraGenDashboardInputOptions): LyraGenDashboardInputResult {
  const maxLength = bounded(options.maxLength, DASHBOARD_INPUT_MAX_LENGTH, HARD_MAX_LENGTH);
  const parsed = parseToolInput(input, { member: 'board', maxLength });
  if (!parsed.ok) {
    const reason = parsed.diagnostics.map(diagnostic => diagnostic.message).join(' ');
    return { ok: false, repairMessage: `board is not valid JSON: ${reason} Send the complete board as an object with id, type and children.`, diagnostics: parsed.diagnostics };
  }
  const value = parsed.value;
  let isValueObject = false;
  try { isValueObject = Boolean(value && typeof value === 'object' && !Array.isArray(value)); } catch { isValueObject = false; }
  if (!isValueObject) return reject('dashboard-input.object', '', 'Input must be an object with title and board.');
  const titleProp = ownDataProperty(value, 'title');
  const boardProp = ownDataProperty(value, 'board');
  if (titleProp.accessor) return reject('dashboard-input.title', '/title', `title must be a non-empty string of at most ${DASHBOARD_TITLE_MAX_LENGTH} characters.`);
  const title = titleProp.value;
  const trimmed = typeof title === 'string' ? title.trim() : '';
  if (!trimmed || trimmed.length > DASHBOARD_TITLE_MAX_LENGTH)
    return reject('dashboard-input.title', '/title', `title must be a non-empty string of at most ${DASHBOARD_TITLE_MAX_LENGTH} characters.`);
  if (boardProp.accessor) return reject('dashboard-input.board', '/board', 'board must be a JSON object without accessors.');
  const rawBoard = boardProp.value;
  let isBoardObject = false;
  let boardKind: string = typeof rawBoard;
  try {
    if (Array.isArray(rawBoard)) boardKind = 'an array';
    else isBoardObject = Boolean(rawBoard && typeof rawBoard === 'object');
  } catch {
    return reject('dashboard-input.board', '/board', 'board must be a JSON object.');
  }
  if (!isBoardObject)
    return reject('dashboard-input.board', '/board', `board must be a JSON object (received ${boardKind}).`);
  const typeProp = ownDataProperty(rawBoard, 'type');
  if (!typeProp.accessor && typeProp.value !== 'board') return reject('dashboard-input.board-type', '/board/type', 'board.type must be "board"; put the metric-row and panels in board.children.');
  const childrenProp = ownDataProperty(rawBoard, 'children');
  if (!childrenProp.accessor) {
    let emptyChildren = false;
    try { emptyChildren = !Array.isArray(childrenProp.value) || childrenProp.value.length === 0; } catch { emptyChildren = false; }
    if (emptyChildren) return reject('dashboard-input.children', '/board/children', 'board.children must contain at least one panel (optionally preceded by a metric-row).');
  }
  if (maxLength === 0) return reject('dashboard-input.too-large', '/board', 'The dashboard is too large; use fewer points or panels.');
  const admittedBoard = snapshotJson(rawBoard, { maxBytes: maxLength, maxStringLength: Math.min(262_144, maxLength) });
  if (!admittedBoard.ok) {
    if (admittedBoard.diagnostics.some(item => item.code === 'limit.bytes' || item.code === 'limit.string')) {
      return reject('dashboard-input.too-large', '/board', 'The dashboard is too large; use fewer points or panels.');
    }
    const repair = formatRepairMessage(admittedBoard.diagnostics, { maxCharacters: 3000 });
    return { ok: false, repairMessage: `board is not valid JSON. ${repair}`, diagnostics: admittedBoard.diagnostics };
  }
  const board = admittedBoard.value as Record<string, unknown>;
  if (board['type'] !== 'board') return reject('dashboard-input.board-type', '/board/type', 'board.type must be "board"; put the metric-row and panels in board.children.');
  if (!Array.isArray(board['children']) || board['children'].length === 0)
    return reject('dashboard-input.children', '/board/children', 'board.children must contain at least one panel (optionally preceded by a metric-row).');
  const check = (revision: number) => validateView(createViewFromRoot(catalog, board as unknown as LyraGenNode, { surfaceId: options.surfaceId, revision }), catalog, {
    normalize: true, legacy: true, recovery: 'isolate', keepDefective: true,
    maxIsolated: bounded(options.maxIsolated, DASHBOARD_INPUT_MAX_ISOLATED, HARD_MAX_ISOLATED), requireIntactSection: true,
  });
  const deferred = typeof options.revision === 'function' ? options.revision : undefined;
  // Admission does not depend on the revision: validate at 0, then stamp by validating again.
  let result = check(deferred ? 0 : options.revision as number);
  if (result.ok && deferred) result = check(deferred());
  if (!result.ok) {
    const repair = formatRepairMessage(result.diagnostics, { maxCharacters: 3000 });
    return { ok: false, repairMessage: `The dashboard did not validate. Fix the listed paths and send the complete board again.\n${repair}`, diagnostics: result.diagnostics };
  }
  const view = result.value;
  const isolated = (result.isolated ?? []).map(entry => ({ nodeId: entry.nodeId, repair: formatRepairMessage(entry.diagnostics, { maxCharacters: 1000 }) }));
  const warnings = planDashboard(view, catalog).warnings
    .map((warning): LyraGenDashboardInputWarning => ({ code: warning.code, path: pointerTo(view.root, warning.nodeId, '/root')!, message: warning.message, severity: 'warning', blocking: warning.code === 'layout.last-row' }));
  return { ok: true, title: trimmed, view, storable: result.storable!, isolated, warnings };
}

/** Options of `describeDashboardInputOutcome()`. */
export interface LyraGenDashboardOutcomeOptions {
  /** Also show boards the model is asked to fix: with isolated components, or blocking warnings. Default: neither. */
  readonly show?: { readonly isolated?: boolean; readonly warnings?: boolean };
  /** Default `'render_dashboard'`. */
  readonly renderTool?: string;
  /** Default `'read_element_docs'`; `false` omits the pointer. */
  readonly docsTool?: string | false;
}

/** `text` is English for the model; `isError` marks a rejection; `shown`: display `view` now; `provisional`: shown but still to fix. */
export interface LyraGenDashboardOutcome {
  readonly text: string;
  readonly isError: boolean;
  readonly shown: boolean;
  readonly provisional: boolean;
}

/** The model-facing tool result for a `validateDashboardInput()` result; non-blocking warnings never change it. */
export function describeDashboardInputOutcome(result: LyraGenDashboardInputResult, options: LyraGenDashboardOutcomeOptions = {}): LyraGenDashboardOutcome {
  const render = options.renderTool ?? 'render_dashboard';
  const docs = options.docsTool === false ? '' : options.docsTool ?? 'read_element_docs';
  const outcome = (text: string, shown: boolean, provisional = shown): LyraGenDashboardOutcome => ({ text, isError: false, shown, provisional });
  if (!result.ok) return { text: `Not rendered${docs ? `; see ${docs}` : ''}. ${result.repairMessage}`, isError: true, shown: false, provisional: false };
  if (result.isolated.length) {
    const ids = result.isolated.map(entry => entry.nodeId).join(', ');
    const notes = result.isolated.map(entry => `${entry.nodeId}: ${entry.repair}`).join('\n');
    const fix = `Fix them and call ${render} again with the whole board.\n${notes}`;
    return options.show?.isolated
      ? outcome(`Rendered for now with these components marked as broken: ${ids}. ${fix}`, true)
      : outcome(`Not rendered. These components are broken: ${ids}. ${fix}`, false);
  }
  const advice = result.warnings.filter(warning => warning.blocking).map(warning => warning.message).join(' ');
  if (!advice) return outcome('Dashboard accepted and rendered.', true, false);
  const shown = options.show?.warnings === true;
  const text = `${shown ? 'Rendered for now, but' : 'Not rendered yet:'} the layout needs a change. ${advice} Call ${render} once more with the adjusted board.`;
  return outcome(text.replace(/\s+/gu, ' '), shown);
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
  const nameProp = ownDataProperty(input, 'element');
  if (nameProp.accessor || typeof nameProp.value !== 'string' || nameProp.value.length > 64) {
    return { ok: false, content: 'Supply a role name or overview.' };
  }
  const name = nameProp.value;
  if (name === 'overview') {
    const queryProp = ownDataProperty(input, 'query');
    if (queryProp.accessor || (queryProp.present && queryProp.value !== undefined && (typeof queryProp.value !== 'string' || queryProp.value.length > 80))) {
      return { ok: false, content: 'Use a search phrase of up to 80 characters.' };
    }
    const query = queryProp.value;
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
  const choice = description as { readonly ambiguous?: unknown; readonly candidates: readonly string[] };
  if (choice.ambiguous === true) return { ok: false, content: `Choose a role: ${choice.candidates.join(', ')}` };
  return { ok: true, content: JSON.stringify(description) };
}
