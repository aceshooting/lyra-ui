import { literalSetConverter } from './converters.js';

/**
 * String-literal unions that several components' own exported type aliases resolve to.
 *
 * This is deliberately NOT the styling vocabulary: `variant`/`appearance`/`frame`/`size` live in
 * `variants.ts`, and `scripts/check-style-vocabulary.mjs` polices component-local copies of those
 * specific member sets. What lives here is the smaller set of *value* vocabularies that several
 * components had each spelled out for themselves character-for-character — two native-platform
 * ones forwarded straight to a wrapped `<input>`/`<textarea>`, one layout primitive, and two
 * agent-domain ones.
 *
 * Mirrored component names remain where an upstream contract requires them. Lyra-original APIs use
 * these canonical `Lyra*` names directly so application type namespaces do not accumulate aliases
 * for identical literal sets.
 */

/**
 * The three values `HTMLInputElement`/`HTMLTextAreaElement`'s own `selectionDirection` property and
 * `setSelectionRange()` accept. Any component wrapping a native text surface forwards this
 * verbatim; it is the platform's vocabulary, not this library's, so it is never extended.
 */
export type LyraSelectionDirection = 'forward' | 'backward' | 'none';

/**
 * The three values `<textarea wrap>` accepts, forwarded verbatim by every component that wraps a
 * native multi-line text surface. Platform vocabulary, never extended.
 */
export type LyraTextWrap = 'hard' | 'soft' | 'off';

/** Logical block/inline layout axis used by Lyra-original components. */
export type LyraOrientation = 'horizontal' | 'vertical';

/** @internal Runtime values for {@linkcode LyraOrientation}. */
export const LYRA_ORIENTATION_VALUES: readonly LyraOrientation[] = ['horizontal', 'vertical'] as const;

/** Shared closed-set converter for `orientation` defaulting to `'horizontal'`. */
export const horizontalOrientationConverter = /* @__PURE__ */ literalSetConverter<LyraOrientation>(
  LYRA_ORIENTATION_VALUES,
  'horizontal',
);

/** Shared closed-set converter for `orientation` defaulting to `'vertical'`. */
export const verticalOrientationConverter = /* @__PURE__ */ literalSetConverter<LyraOrientation>(
  LYRA_ORIENTATION_VALUES,
  'vertical',
);

/** Shared lifecycle vocabulary for a connection-backed or frame-backed stream. */
export type LyraStreamPhase = 'idle' | 'connecting' | 'streaming' | 'stalled';

/**
 * The lifecycle a single tool/function call (or the span standing in for one) moves through. One
 * vocabulary across the chip, the result dialog, the trace span, and the flow-canvas run so a call
 * reads identically wherever it is shown. `denied` is a policy rejection, distinct from a runtime
 * `error`. The tool-call surfaces (`ToolStatus`) add one member on top,
 * `incomplete`, for a call that ended without a result; spans and flow runs keep this set.
 */
export type LyraToolStatus = 'pending' | 'running' | 'success' | 'error' | 'denied';

/** Shared terminal meaning; components may keep their own public spelling and display wording. */
export type LyraAgentTerminalStatus = 'success' | 'error' | 'cancelled';

/** Resolve accepted agent-work spellings without treating a foreign status as pending. */
export function normalizeAgentTerminalStatus(value: unknown): LyraAgentTerminalStatus | undefined {
  switch (value) {
    case 'success':
    case 'done':
    case 'completed':
    case 'complete':
      return 'success';
    case 'error':
    case 'failed':
      return 'error';
    case 'cancelled':
      return 'cancelled';
    default:
      return undefined;
  }
}

/**
 * Whether a reasoning/activity surface is streaming a run as it happens or replaying a finished
 * one. Drives whether the surface auto-follows new content and how it announces updates.
 */
export type LyraTranscriptMode = 'live' | 'post-hoc';
