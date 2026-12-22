import { unsafeCSS } from 'lit';
import {
  CHART_TOKEN_CSS,
  GRAPH_TOKEN_CSS,
  SPECIALIST_TOKEN_CSS,
  TERMINAL_TOKEN_CSS,
} from './specialist-tokens.generated.js';

/**
 * The chart palette, adopted per host by chart components (after `LyraElement.styles`, before
 * their own sheet). Generated from `tokens/canonical-tokens.json`.
 */
export const chartTokens = /* @__PURE__ */ unsafeCSS(CHART_TOKEN_CSS);

/**
 * The graph palette, adopted per host by graph components (after `LyraElement.styles`, before
 * their own sheet). Generated from `tokens/canonical-tokens.json`.
 */
export const graphTokens = /* @__PURE__ */ unsafeCSS(GRAPH_TOKEN_CSS);

/**
 * The terminal ANSI palette, adopted per host by terminal components (after `LyraElement.styles`,
 * before their own sheet). Generated from `tokens/canonical-tokens.json`.
 */
export const terminalTokens = /* @__PURE__ */ unsafeCSS(TERMINAL_TOKEN_CSS);

/**
 * The combined chart, graph and terminal palettes, retained for components that have not switched
 * to the family-scoped sheets above. Generated from `tokens/canonical-tokens.json`: each value
 * picks its light or dark branch from the inherited mode switches, so the palettes follow the
 * nearest mode scope in every engine, and their `--lr-theme-*` inputs keep working on any wrapper.
 * `tokens/specialist-tokens.styles.ts` is the per-mode record the palette generators edit.
 */
export const specialistTokens = /* @__PURE__ */ unsafeCSS(SPECIALIST_TOKEN_CSS);
