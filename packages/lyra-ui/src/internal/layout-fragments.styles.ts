import { css, unsafeCSS, type CSSResult, type CSSResultGroup, type CSSResultOrNative } from 'lit';

/**
 * A flattened `CSSResult` produced by {@link composeStyleGroup}. Exposes `cssText` directly for
 * SSR and stylesheet-text inspection and lazily creates one `CSSStyleSheet` on first browser
 * adoption.
 */
export type StyleGroupWithText = CSSResult;

function collectSheets(group: CSSResultGroup, out: CSSResultOrNative[]): void {
  if (Array.isArray(group)) {
    for (const item of group) collectSheets(item, out);
  } else if (group) {
    out.push(group);
  }
}

function sheetCssText(sheet: CSSResultOrNative): string {
  if ('cssText' in sheet && typeof sheet.cssText === 'string') return sheet.cssText;
  if ('cssRules' in sheet) {
    let text = '';
    for (let i = 0; i < sheet.cssRules.length; i += 1) {
      if (i > 0) text += '\n';
      text += sheet.cssRules[i]!.cssText;
    }
    return text;
  }
  return '';
}

/**
 * Composes shared chrome sheets and component rules into one flattened `CSSResult`, preserving
 * exact cascade order (last-occurrence-wins deduplication matching Lit's `finalizeStyles`) and
 * creating a single lazily cached `CSSStyleSheet` per group at runtime.
 */
export function composeStyleGroup(...sheets: CSSResultGroup[]): StyleGroupWithText {
  const flat: CSSResultOrNative[] = [];
  collectSheets(sheets, flat);
  const unique: CSSResultOrNative[] = [];
  const seen = new Set<CSSResultOrNative>();
  for (let i = flat.length - 1; i >= 0; i -= 1) {
    const item = flat[i]!;
    if (seen.has(item)) continue;
    seen.add(item);
    unique.push(item);
  }
  unique.reverse();
  const parts: string[] = [];
  for (const item of unique) {
    const text = sheetCssText(item);
    if (text) parts.push(text);
  }
  return unsafeCSS(parts.join('\n'));
}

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
