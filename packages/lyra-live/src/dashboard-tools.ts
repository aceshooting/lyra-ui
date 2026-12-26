/**
 * Dashboard tools for a live agent: `render_dashboard` admits a generated board through lyra-gen's
 * network-free validation, and `read_element_docs` answers catalog reference lookups. Both wrap
 * lyra-gen helpers; no validation logic lives here.
 */
import { buildDashboardAgentPrompt } from '@aceshooting/lyra-gen/dashboard-prompt.js';
import { describeDashboardInputOutcome, lookupCatalogDocs, validateDashboardInput, DASHBOARD_INPUT_MAX_LENGTH, DASHBOARD_TITLE_MAX_LENGTH } from '@aceshooting/lyra-gen/dashboard-input.js';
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
  /** Replayable view preserving defective nodes so another process with `recovery: 'isolate'` reproduces markers. */
  storable?: JsonValue;
  provisional?: boolean;
}

/**
 * Boards that are shown although the model is asked for one more render: `isolated` shows a board
 * whose broken components are replaced by lyra-gen isolation markers, `warnings` one whose only
 * findings are blocking layout warnings. Default: neither is shown.
 */
export interface DashboardRenderWith {
  warnings?: boolean;
  isolated?: boolean;
}

/** Host hooks for `renderDashboardTool`. */
export interface DashboardToolOptions {
  /** Surface the rendered views belong to. */
  surfaceId: string;
  /** Called once per shown dashboard; advance the revision here. */
  onDashboard(dashboard: DashboardToolResult): void;
  /** The revision the next shown board gets; also called for admitted boards that are not shown, so it must not advance it. */
  nextRevision(): number;
  /** Show provisional boards while asking for a fix; see `DashboardRenderWith`. */
  renderWith?: DashboardRenderWith;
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

/** Shared `render_dashboard` tool metadata and envelope validator used by server and client validation. */
export const RENDER_DASHBOARD_SPEC: Pick<LiveTool, 'name' | 'description' | 'inputSchema' | 'validate'> = {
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
};

/**
 * The `render_dashboard` tool, input `{ title, board }` (the board is an object; JSON text is also
 * accepted), answered with lyra-gen's `describeDashboardInputOutcome()`: a rejected board is an error
 * result; isolated components and blocking layout advice ask for one more render, and with
 * `renderWith` such a board is also shown (`provisional: true`). Only a shown board calls `onDashboard`.
 */
export function renderDashboardTool(catalog: LyraGenCatalog, opts: DashboardToolOptions): LiveTool {
  return defineTool({
    ...RENDER_DASHBOARD_SPEC,
    async run(input) {
      const result = validateDashboardInput(catalog, input, { surfaceId: opts.surfaceId, revision: () => opts.nextRevision(), maxLength: DASHBOARD_INPUT_MAX_LENGTH });
      const outcome = describeDashboardInputOutcome(result, { ...(opts.renderWith ? { show: opts.renderWith } : {}), docsTool: DOCS_TOOL });
      if (outcome.isError) throw new LiveToolError(outcome.text);
      if (outcome.shown && result.ok) {
        opts.onDashboard({
          title: result.title,
          view: result.view as unknown as JsonValue,
          storable: result.storable as unknown as JsonValue,
          ...(outcome.provisional ? { provisional: true } : {}),
        });
      }
      return outcome.text;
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
      if (!answer.ok) throw new LiveToolError(answer.content);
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
