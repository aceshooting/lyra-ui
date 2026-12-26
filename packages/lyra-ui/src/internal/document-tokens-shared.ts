import { DOCUMENT_TOKEN_LAYER_ID, DOCUMENT_TOKEN_SENTINEL } from './document-tokens.generated.js';

/** Readers of the document token layer that its static fast path and its full runtime share. */

type MediaMatcher = (view: Window, media: string) => boolean;

/**
 * `var()` references to the live theme inputs and mode/preference/motion switches the document
 * layer reads (see {@link rootKeyCss}). Excludes static `--lr-theme-size-*`, specialist
 * `--lr-theme-terminal-*`/`--lr-theme-graph-*`, and private theme-resolver intermediates so
 * `--_lr-root-inputs` stays compact and avoids hashing hundreds of private slots per toggle.
 */
const INPUT_REFERENCE = /var\((--lr-theme-(?!size-|terminal-|graph-)[\w-]+|--_lr-(?:dark-on|light-on|subtle-mix|preference-[\w-]+|motion-[\w-]+))/g;

export function documentOf(root: Document | ShadowRoot): Document {
  return root.nodeType === 9 ? (root as Document) : (root as ShadowRoot).ownerDocument;
}

function styleDeclaresSentinel(rule: CSSRule | undefined): boolean {
  const style = (rule as CSSStyleRule | undefined)?.style;
  return !!style && style.getPropertyValue(DOCUMENT_TOKEN_SENTINEL).trim() === DOCUMENT_TOKEN_LAYER_ID;
}

/** Whether `rule`, or the first rule nested in it (`anywhere`: any of them), carries the sentinel. */
export function declaresSentinel(rule: CSSRule, anywhere = false): boolean {
  const nested = (rule as CSSGroupingRule).cssRules;
  if (!nested) return styleDeclaresSentinel(rule);
  const count = anywhere ? nested.length : Math.min(1, nested.length);
  for (let index = 0; index < count; index++) if (styleDeclaresSentinel(nested[index])) return true;
  return false;
}

/** Whether one of the last three rules carries the sentinel, where the generator puts it. */
export function tailDeclaresSentinel(rules: CSSRuleList): boolean {
  for (let index = rules.length - 1; index >= Math.max(0, rules.length - 3); index--) {
    if (declaresSentinel(rules[index]!)) return true;
  }
  return false;
}

export function mediaApplies(
  mediaText: string,
  view: Window | null | undefined,
  matches: MediaMatcher = (target, query) => target.matchMedia(query).matches,
): boolean {
  const media = mediaText.trim();
  if (media === '' || media === 'all') return true;
  return view && typeof view.matchMedia === 'function' ? matches(view, media) : /\bscreen\b/.test(media);
}

/** Whether a sheet of an element (`<link>`, `<style>`) is still connected, enabled and matching. */
export function staticSheetApplies(sheet: CSSStyleSheet, matches?: MediaMatcher): boolean {
  if (sheet.disabled) return false;
  const owner = sheet.ownerNode as (Node & { readonly sheet?: StyleSheet | null }) | null;
  if (!owner?.isConnected || ('sheet' in owner && owner.sheet !== sheet)) return false;
  return mediaApplies(sheet.media.mediaText, owner.ownerDocument?.defaultView, matches);
}

/** Whether a top-level sheet applies in `scope`, as an element's sheet or as an adopted one. */
export function sheetApplies(scope: Document | ShadowRoot, sheet: CSSStyleSheet, matches?: MediaMatcher): boolean {
  return sheet.ownerNode
    ? staticSheetApplies(sheet, matches)
    : !sheet.disabled && scope.adoptedStyleSheets.includes(sheet);
}

export function resolvedSentinel(doc: Document): string {
  try {
    return doc.documentElement ? doc.defaultView!.getComputedStyle(doc.documentElement).getPropertyValue(DOCUMENT_TOKEN_SENTINEL).trim() : '';
  } catch {
    return '';
  }
}

export function adoptSheets(root: Document | ShadowRoot, ...add: CSSStyleSheet[]): void {
  const sheets = root.adoptedStyleSheets;
  const missing = add.filter((sheet) => !sheets.includes(sheet));
  if (missing.length) root.adoptedStyleSheets = [...sheets, ...missing];
}

export function rootKeyCss(text: string): string {
  const names = new Set(Array.from(text.matchAll(INPUT_REFERENCE), (match) => match[1]));
  return `:root{--_lr-root-inputs:${Array.from(names, (name) => `var(${name},0)`).join('')}}`;
}

/**
 * The rule text of a provider without its base and preset layers; `undefined` when it cannot be
 * read. Imports are followed to a bounded depth, or make the result `undefined` when no `depth` is
 * given.
 */
export function sheetText(sheet: CSSStyleSheet, depth?: number): string | undefined {
  let rules: CSSRuleList;
  try {
    rules = sheet.cssRules;
  } catch {
    return undefined;
  }
  let text = '';
  for (let index = 0; index < rules.length; index++) {
    const rule = rules[index]!;
    const imported = (rule as CSSImportRule).styleSheet;
    if (imported) {
      if (depth === undefined) return undefined;
      if (depth < 3) text += sheetText(imported, depth + 1) ?? '';
      continue;
    }
    const layerName = (rule as { name?: string }).name;
    if (typeof layerName === 'string' && (layerName === 'lr-base' || layerName.startsWith('lr-theme-preset'))) continue;
    text += rule.cssText;
  }
  return text;
}

export function isChromiumView(view: Window): boolean {
  const brands = (view.navigator as Navigator & { userAgentData?: { brands?: readonly { brand: string }[] } }).userAgentData?.brands;
  return !!brands?.some((entry) => entry.brand === 'Chromium');
}

/**
 * Calls `onChange` once, at the first root attribute change that can alter a token; false when
 * the root cannot be observed. A style change without custom properties before or after is ignored.
 */
export function onRootChange(doc: Document, onChange: () => void): boolean {
  const view = doc.defaultView!;
  const root = doc.documentElement;
  if (!root || typeof view.MutationObserver !== 'function') return false;
  const hasVar = () => (root.getAttribute('style') ?? '').includes('--');
  const hadCustomProp = hasVar();
  const observer = new view.MutationObserver((records) => {
    if (!hadCustomProp && records.every((record) => record.attributeName === 'style') && !hasVar()) return;
    observer.disconnect();
    onChange();
  });
  observer.observe(root, { attributes: true });
  return true;
}
