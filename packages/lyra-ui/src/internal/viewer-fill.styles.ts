import { unsafeCSS, type CSSResult } from 'lit';

/**
 * The `fill` mode shared by the document viewers, the same contract as `lr-pdf-viewer`'s `fill`:
 * the host and `[part="base"]` take a definite parent's block size, every other row of the base
 * keeps its own height, and `scroller` (the viewer's own scroll container, a direct child of the
 * base) flexes into the rest and becomes the single scroller, replacing its `max-height` cap.
 * A flexed item's size is definite, so percentages inside it resolve against it. Against an
 * auto-height parent `100%` resolves to `auto`, exactly as without `fill`. `host` narrows the
 * host condition (for example to exclude a page-scrolling mode). Both are author-controlled CSS.
 */
export function viewerFillStyles(scroller: string, host = '[fill]'): CSSResult {
  return unsafeCSS(`:host(${host}) { block-size: 100%; min-block-size: 0; }
  :host(${host}) [part="base"] { display: flex; flex-direction: column; block-size: 100%; min-block-size: 0; box-sizing: border-box; }
  :host(${host}) [part="base"] > * { flex: none; }
  :host(${host}) [part="base"] > ${scroller} { flex: 1 1 0; min-block-size: 0; max-block-size: none; }`);
}
