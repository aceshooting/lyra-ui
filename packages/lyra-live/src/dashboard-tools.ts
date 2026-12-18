/**
 * Dashboard tools for a live agent: `render_dashboard` admits a generated board through lyra-gen's
 * network-free validation, and `read_element_docs` answers catalog reference lookups. Both wrap
 * lyra-gen helpers; no validation logic lives here.
 */
import { buildDashboardAgentPrompt } from '@aceshooting/lyra-gen/dashboard-prompt.js';
import { lookupCatalogDocs, validateDashboardInput, DASHBOARD_INPUT_MAX_LENGTH, DASHBOARD_TITLE_MAX_LENGTH } from '@aceshooting/lyra-gen/dashboard-input.js';
import type { LyraGenCatalog } from '@aceshooting/lyra-gen/types.js';
import { defineTool, LiveToolError, type LiveTool } from './tools.js';
import type { JsonValue } from './types.js';

/**
 * An accepted dashboard: the trimmed title and the validated view, ready for a renderer.
 * `provisional` marks a board shown under `renderWith` while the model was asked for a fix.
 */
export interface DashboardToolResult {
  title: string;
  view: JsonValue;
  provisional?: boolean;
}

/**
 * Boards that are shown although the model is asked for one more render: `isolated` shows a board
 * whose broken components are replaced by lyra-gen isolation markers, `warnings` one that only
 * carries layout advice (`layout.last-row`). Default: neither is shown.
 */
export interface DashboardRenderWith {
  warnings?: boolean;
  isolated?: boolean;
}

/** Host hooks for `renderDashboardTool`. */
export interface DashboardToolOptions {
  /** Surface the rendered views belong to. */
  surfaceId: string;
  /** Called once per accepted dashboard. */
  onDashboard(dashboard: DashboardToolResult): void;
  /** Returns the next view revision; called only when a dashboard is shown. */
  nextRevision(): number;
  /** Show provisional boards while asking for a fix; see `DashboardRenderWith`. */
  renderWith?: DashboardRenderWith;
}

/** The tool result for a board shown with layout advice; the client-validated tool answers the same. */
export function provisionalLayoutText(advice: string): string {
  return `Rendered for now, but the layout needs a change. ${advice} Call render_dashboard once more with the adjusted board.`.replace(/\s+/gu, ' ');
}

/** Options for `buildLiveSystemPrompt`. */
export interface LiveSystemPromptOptions {
  /** Opening text saying who the assistant is; replaces the default opening sentence. */
  preamble?: string;
}

const DOCS_TOOL = 'read_element_docs';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The `render_dashboard` tool, input `{ title, board }` (the board is an object; JSON text is also accepted). A rejected board is an error result carrying lyra-gen's repair message after a hint to
 * read `read_element_docs`; isolated components and the `layout.last-row` advice come back as
 * non-error results asking for one more render, and with `renderWith` such a board is also shown
 * (`provisional: true`). Only a shown board calls `onDashboard` and `nextRevision()`.
 */
export function renderDashboardTool(catalog: LyraGenCatalog, opts: DashboardToolOptions): LiveTool {
  return defineTool({
    name: 'render_dashboard',
    description: `Render the complete dashboard. Input: title and the whole board as an object. Use ${DOCS_TOOL} for roles you are unsure about.`,
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', minLength: 1, maxLength: DASHBOARD_TITLE_MAX_LENGTH },
        board: { type: 'object', description: 'The complete board: an object with id, type "board" and children.' },
      },
      required: ['title', 'board'],
      additionalProperties: false,
    },
    // The board is an open node tree that lyra-gen's schema subset cannot describe, so this checks only the envelope; validateDashboardInput does the rest.
    validate: input => {
      if (!isRecord(input)) return { ok: false, message: 'Input must be an object with title and board.' };
      const { title, board } = input;
      if (typeof title !== 'string' || typeof board !== 'string' && !isRecord(board)) return { ok: false, message: 'Input must be { title: string, board: object }.' };
      return { ok: true, value: input as JsonValue };
    },
    async run(input) {
      // Validation does not depend on the revision; it is stamped once the board is accepted.
      const result = validateDashboardInput(catalog, input, { surfaceId: opts.surfaceId, revision: 0, maxLength: DASHBOARD_INPUT_MAX_LENGTH });
      if (!result.ok) throw new LiveToolError(`Not rendered; see ${DOCS_TOOL}. ${result.repairMessage}`);
      const show = (provisional: boolean) => {
        const view = { ...result.view, revision: opts.nextRevision() };
        opts.onDashboard({ title: result.title, view: view as unknown as JsonValue, ...(provisional ? { provisional: true } : {}) });
      };
      if (result.isolated.length > 0) {
        const nodes = result.isolated.map(entry => `${entry.nodeId}: ${entry.repair}`).join('\n');
        const ids = result.isolated.map(entry => entry.nodeId).join(', ');
        if (!opts.renderWith?.isolated) return `Not rendered. These components are broken: ${ids}. Fix them and call render_dashboard again with the whole board.\n${nodes}`;
        show(true);
        return `Rendered for now with these components marked as broken: ${ids}. Fix them and call render_dashboard again with the whole board.\n${nodes}`;
      }
      if (result.warnings.some(warning => warning.code === 'layout.last-row')) {
        const advice = result.warnings.map(warning => warning.message).join(' ');
        if (!opts.renderWith?.warnings) return `Not rendered yet: the layout needs a change. ${advice} Call render_dashboard once more with the adjusted board.`;
        show(true);
        return provisionalLayoutText(advice);
      }
      show(false);
      return 'Dashboard accepted and rendered.';
    },
  });
}

/**
 * The `read_element_docs` tool, input `{ element, query? }`: `element: 'overview'` lists the
 * catalog roles (ranked by `query` when given), any other value answers one role's reference. An
 * unknown role is an error result.
 */
export function readElementDocsTool(catalog: LyraGenCatalog): LiveTool {
  return defineTool({
    name: DOCS_TOOL,
    description: 'Read the reference of one dashboard role, or element "overview" for the list of roles (add query to search).',
    inputSchema: {
      type: 'object',
      required: ['element'],
      properties: {
        element: { type: 'string', minLength: 1, maxLength: 64 },
        query: { type: 'string', maxLength: 80 },
      },
    },
    async run(input) {
      const answer = lookupCatalogDocs(catalog, input);
      if (!answer.ok) throw new Error(answer.content);
      return answer.content;
    },
  });
}

/**
 * The system prompt for a dashboard agent: the working, layout and untrusted-content rules of
 * lyra-gen's `buildDashboardAgentPrompt()` followed by the catalog prompt, with `preamble` replacing
 * the opening sentence.
 */
export function buildLiveSystemPrompt(catalog: LyraGenCatalog, opts: LiveSystemPromptOptions = {}): string {
  return buildDashboardAgentPrompt(catalog, { ...(opts.preamble === undefined ? {} : { preamble: opts.preamble }) });
}
