import { css } from 'lit';

/** Shared disclosure header button declarations. */
export const disclosureHeader = css`
  display: flex;
  align-items: center;
  gap: var(--lr-space-xs);
  inline-size: 100%;
  padding: var(--lr-space-s) var(--lr-space-m);
  border: none;
  background: none;
  color: var(--lr-color-text);
  font: inherit;
  text-align: start;
  cursor: pointer;
`;

/** Shared bounded panel list row declarations. */
export const panelListItem = css`
  display: grid;
  min-inline-size: 0;
  max-inline-size: 100%;
  gap: var(--lr-space-s);
  align-items: center;
  padding-block: var(--lr-space-s);
  border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
`;

/**
 * Makes the element an inline-size query container. Containment removes content-based intrinsic
 * sizing, so the tokenized fallback keeps a shrink-to-fit parent from collapsing it to a sliver,
 * while `min-inline-size: 0` allows flex and grid tracks narrower than 20rem to shrink cleanly.
 */
export const inlineSizeContainer = css`
  container-type: inline-size;
  contain-intrinsic-inline-size: var(--lr-size-20rem);
  min-inline-size: 0;
`;

/** Host that sizes to its own inline space and lets descendants answer container queries. */
export const containerHost = css`
  display: block;
  max-inline-size: 100%;
  ${inlineSizeContainer}
`;

/** Plain block host that may shrink inside flex and grid parents and never exceeds its container. */
export const blockHost = css`
  display: block;
  min-inline-size: 0;
  max-inline-size: 100%;
`;

/**
 * Quiet supplementary note beside a component's main content (truncation, capability or load
 * status): small quiet text with a tokenized block margin instead of the paragraph's UA 1em.
 */
export const noticeText = css`
  margin-block: var(--lr-space-xs);
  color: var(--lr-color-text-quiet);
  font-size: var(--lr-font-size-sm);
  overflow-wrap: break-word;
`;

/** Wrap guard for a flex or grid item holding caller text: it may shrink below its content and breaks long words. */
export const wrapGuard = css`
  min-inline-size: 0;
  max-inline-size: 100%;
  overflow-wrap: break-word;
`;

/** Re-scopes quiet text on tinted or filled surfaces so muted labels retain AA contrast. */
export const tintedQuietText = css`
  --lr-color-text-quiet: color-mix(in srgb, var(--_lr-glass-qualified-text-quiet, var(--_lr-glass-original-text-quiet)), var(--lr-color-text) 40%);
`;

/** Compact truncation/limit note shown beneath bounded panels and collections. */
export const limitNote = css`
  margin: var(--lr-space-s);
  color: var(--lr-color-text-quiet);
  font-size: var(--lr-font-size-xs);
`;

/** Strips card border, radius and surface fill for `frame="plain"` containers. */
export const plainFrameSurface = css`
  border: 0;
  border-radius: 0;
  background: transparent;
`;

/** Strips card padding, border, radius and surface fill for `frame="plain"` containers. */
export const plainFrameBase = css`
  padding: 0;
  ${plainFrameSurface}
`;
