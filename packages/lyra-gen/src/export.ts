import type { JsonValue, LyraGenCatalog, LyraGenNode, LyraGenResult, LyraGenView } from './types.js';
import { validateView } from './runtime.js';
import { ownAccessibleName } from './accessible-name.js';
import { safeKey } from './json-admission.js';
import { own, utf8Bytes } from './json-bytes.js';
import { isLiteralAdapter } from './literal-adapter.js';
import { elementProperty } from './rendered-node.js';
import { dataGridProperties, tableProperties } from './catalogs/data.js';
import { formatDateProperties } from './catalogs/answers.js';
import { formatAdapters, statFormatProperties } from './catalogs/number-format.js';
import { optionalSeriesAdapters } from './catalogs/series-colors.js';
import { formattedSeriesAdapters } from './catalogs/formatted-series.js';

export type DashboardExportFormat = 'lit' | 'html';

export interface DashboardPublicComponent {
  readonly tag: string;
  /** Exact public registration entry, supplied from the reviewed component documentation. */
  readonly import?: string;
  readonly properties: readonly string[];
}
export interface DashboardExportPolicy {
  /** Trusted mapping to documented public tags and properties. */
  readonly components: Readonly<Record<string, DashboardPublicComponent>>;
  /** Each literal needs host approval; runtime state and data references are never serialized. */
  readonly allowProperty: (node: LyraGenNode, name: string, value: JsonValue) => boolean;
  readonly allowText: (node: LyraGenNode, text: string) => boolean;
  /** Output format: `'lit'` (default ES module) or `'html'` (standalone runnable HTML document). */
  readonly format?: DashboardExportFormat;
  /** Optional custom element tag name (must contain `-`, never `lr-`) to emit a runnable `LitElement` wrapper in `'lit'` mode. */
  readonly elementTag?: string;
  /** Document `<title>` used in `'html'` mode. Defaults to `'Lyra dashboard'`. */
  readonly title?: string;
  readonly maxNodes?: number;
  readonly maxBytes?: number;
}
export interface CatalogExportPolicyOptions {
  readonly allowProperty?: (node: LyraGenNode, name: string, value: JsonValue) => boolean;
  readonly allowText?: (node: LyraGenNode, text: string) => boolean;
  readonly format?: DashboardExportFormat;
  readonly elementTag?: string;
  readonly title?: string;
  readonly maxNodes?: number;
  readonly maxBytes?: number;
}
export interface DashboardTemplateExport { readonly code: string; readonly imports: readonly string[] }

const structuralTags = new Set(['div', 'span', 'p', 'section', 'article', 'header', 'footer', 'h1', 'h2', 'h3', 'ul', 'ol', 'li']);
const customTagPattern = /^lr-[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const consumerElementTagPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/;
/** Names with a hyphen that HTML keeps for itself, so `customElements.define()` refuses them. */
const reservedElementTags = new Set(['annotation-xml', 'color-profile', 'font-face', 'font-face-src', 'font-face-uri', 'font-face-format', 'font-face-name', 'missing-glyph']);
const domSinkProperty = /^(?:on|innerHTML$|outerHTML$|textContent$|srcdoc$)/i;
const secretKeyPattern = /(?:password|credential|secret|authorization|cookie)/i;
/** Words that make a key with "token" in it a measure or a tokenizer instead of a credential. */
const tokenMeasureWords = new Set([
  'count', 'counts', 'counter', 'max', 'min', 'limit', 'budget', 'total', 'usage', 'used', 'remaining', 'estimated', 'approximate', 'average', 'avg',
  'input', 'output', 'prompt', 'completion', 'reasoning', 'thinking', 'cached', 'cache', 'context', 'window',
  'per', 'second', 'minute', 'request', 'turn', 'rate', 'cost', 'price', 'with', 'without', 'show', 'num', 'number', 'of',
]);

/** Fails closed: a key that names a token is a secret unless its other words only measure tokens. */
function isSecretKey(key: string): boolean {
  if (secretKeyPattern.test(key)) return true;
  if (!/token/i.test(key)) return false;
  const words = key.replace(/([a-z0-9])([A-Z])|([A-Z])(?=[A-Z][a-z])/g, '$1$3_$2').toLowerCase().split(/[^a-z]+/u).filter(Boolean);
  if (words.length === 1) return !/^token(?:s|izers?|i[sz]ation|i[sz]ed?)$/.test(words[0]!);
  if (words.at(-1) === 'token' && words.at(-2) !== 'per') return true;
  return !words.every(word => word === 'token' || word === 'tokens' || tokenMeasureWords.has(word));
}

function isForbiddenKey(key: string): boolean {
  return domSinkProperty.test(key) || isSecretKey(key);
}

function referenceOrSecret(value: JsonValue, depth = 0): boolean {
  if (depth > 32) return true;
  if (Array.isArray(value)) return value.some(item => referenceOrSecret(item, depth + 1));
  if (value !== null && typeof value === 'object') return Object.entries(value).some(([key, item]) => key === '$ref' || !safeKey(key) || isForbiddenKey(key) || referenceOrSecret(item, depth + 1));
  return typeof value === 'number' && !Number.isFinite(value);
}

function expression(value: JsonValue): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const layoutStyles = `
  [data-gen-type] { min-inline-size: 0; max-inline-size: 100%; }
  :where([data-gen-type='stack'], [data-gen-type='form']) {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-m);
  }
  :where([data-gen-type='row']) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-m);
  }
  :where([data-gen-type='row'] > [data-gen-type='stat']) {
    align-self: stretch;
  }
  :where([data-gen-type='board']):has(> [data-gen-board-grid]) {
    container: lr-gen-board / inline-size;
    contain-intrinsic-inline-size: var(--lr-gen-board-intrinsic-inline-size, var(--lr-size-20rem));
  }
  :where([data-gen-board-grid]) {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--lr-space-m);
    align-items: stretch;
  }
  :where([data-gen-type='metric-row']) {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--lr-size-8rem)), 1fr));
    gap: var(--lr-space-s);
  }
  :where([data-gen-board-grid] > [data-gen-panel-span='full']) {
    grid-column: 1 / -1;
  }
  @container lr-gen-board (inline-size >= 36rem) {
    :where([data-gen-board-grid]) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    :where([data-gen-board-grid] > [data-gen-panel-span='2']) {
      grid-column: span 2;
    }
  }
  @container lr-gen-board (inline-size >= 54rem) {
    :where([data-gen-board-grid]) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
  :where(h2[data-gen-type='heading']) {
    font-size: var(--lr-gen-heading-font-size, var(--lr-font-size-lg));
    font-weight: var(--lr-gen-heading-font-weight, var(--lr-font-weight-semibold));
    line-height: var(--lr-line-height-snug);
    margin: var(--lr-gen-heading-margin, 0);
  }
  :where(p[data-gen-type='text']) {
    font-size: var(--lr-gen-text-font-size, var(--lr-font-size-m));
    margin: var(--lr-gen-text-margin, 0);
  }
`;

// Fixed public-table adapter. Generated documents supply only the schema-checked column literals.
const tableColumnsHelper = `function dashboardTableColumns(columns) {
  return columns.map(column => ({ ...column, cell: row => {
    if (row === null || typeof row !== 'object') return '';
    const descriptor = Object.getOwnPropertyDescriptor(row, column.key);
    const value = descriptor && 'value' in descriptor ? descriptor.value : null;
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
  } }));
}`;

/**
 * Derive a public `DashboardExportPolicy` from a reviewed `LyraGenCatalog`.
 * Secret, URL, adapter, required-property and accessible-name gates still apply unconditionally in `exportLyraTemplate()`.
 */
export function createCatalogExportPolicy(catalog: LyraGenCatalog, options: CatalogExportPolicyOptions = {}): DashboardExportPolicy {
  const components: Record<string, DashboardPublicComponent> = {};
  for (const [role, component] of Object.entries(catalog.components)) {
    const isCustom = customTagPattern.test(component.tag);
    if (!isCustom && !structuralTags.has(component.tag)) continue;
    const properties = [...new Set([...Object.keys(component.properties), ...(component.hostProperties ?? [])])];
    components[role] = {
      tag: component.tag,
      ...(isCustom ? { import: `@aceshooting/lyra-ui/components/${component.tag}.js` } : {}),
      properties,
    };
  }
  return {
    components,
    allowProperty: options.allowProperty ?? (() => true),
    allowText: options.allowText ?? (() => true),
    ...(options.format !== undefined ? { format: options.format } : {}),
    ...(options.elementTag !== undefined ? { elementTag: options.elementTag } : {}),
    ...(options.title !== undefined ? { title: options.title } : {}),
    ...(options.maxNodes !== undefined ? { maxNodes: options.maxNodes } : {}),
    ...(options.maxBytes !== undefined ? { maxBytes: options.maxBytes } : {}),
  };
}

/** Earlier names of properties a role always sets; a mapping written with one keeps its meaning. */
const earlierNames: Readonly<Record<string, Readonly<Record<string, string>>>> = { 'lr-entity-card': { withoutFocus: 'withoutFocusButton' } };

/** Produces a static runnable Lit module or standalone HTML document from individually approved public literals. */
export function exportLyraTemplate(view: LyraGenView, catalog: LyraGenCatalog, policy: DashboardExportPolicy): LyraGenResult<DashboardTemplateExport> {
  const validated = validateView(view, catalog);
  if (!validated.ok) return validated;
  view = validated.value;
  const format: DashboardExportFormat = policy.format ?? 'lit';
  if (format !== 'lit' && format !== 'html') {
    return { ok: false, diagnostics: [{ code: 'export.contract', path: '', message: 'Unsupported export format.', severity: 'error' }] };
  }
  if (policy.elementTag !== undefined) {
    if (format !== 'lit' || !consumerElementTagPattern.test(policy.elementTag) || policy.elementTag.startsWith('lr-') || reservedElementTags.has(policy.elementTag)) {
      return { ok: false, diagnostics: [{ code: 'export.contract', path: '', message: 'Invalid custom element tag for runnable Lit export.', severity: 'error' }] };
    }
  }
  const diagnostics: { code: string; path: string; message: string; severity: 'error' | 'warning' }[] = [];
  const imports = new Set<string>();
  const ids = new Set<string>();
  const ancestors = new Set<LyraGenNode>();
  /** The exported accessible name of each open ancestor: a name the policy withheld is never passed down. */
  const lineage: { readonly type: string; readonly name: string | undefined }[] = [];
  const maxNodes = policy.maxNodes ?? 1000;
  const maxBytes = policy.maxBytes ?? 262144;
  let count = 0;
  let tableAdapter = false;
  let htmlNodeSeq = 0;
  const htmlHydrations: { readonly key: string; readonly entries: { readonly name: string; readonly literal: string }[] }[] = [];

  if (![maxNodes, maxBytes].every(value => Number.isSafeInteger(value) && value > 0) || view.version !== '1' || catalog.id !== view.catalog.id || catalog.version !== view.catalog.version) {
    return { ok: false, diagnostics: [{ code: 'export.contract', path: '', message: 'Unsupported export contract or catalog.', severity: 'error' }] };
  }
  const error = (path: string, message: string): never => { diagnostics.push({ code: 'export.rejected', path, message, severity: 'error' }); throw new Error('Export rejected'); };

  const render = (node: LyraGenNode, path: string, depth: number): string => {
    if (++count > maxNodes || depth > 64 || ancestors.has(node) || !node.id || ids.has(node.id)) return error(path, 'Invalid identity or export budget exceeded.');
    ancestors.add(node);
    ids.add(node.id);
    const component = own(catalog.components, node.type);
    const approved = own(policy.components, node.type);
    if (!component || !approved || approved.tag !== component.tag) return error(path, 'Component is not approved for public export.');
    if (node.visible || node.checks?.length || Object.keys(node.computes ?? {}).length) return error(path, 'Conditional visibility, checks and computes require a live runtime and cannot be statically exported.');
    const hostOwned: Record<string, JsonValue> = {};
    for (const key of component.hostOwned ?? []) if (component.defaults && Object.hasOwn(component.defaults, key)) hostOwned[key] = component.defaults[key]!;
    const effectiveProps: Record<string, JsonValue> = { ...component.defaults, ...node.props, ...hostOwned };
    const nameProperty = node.a11y?.label !== undefined ? component.accessibleName?.properties?.[0] : undefined;
    if (nameProperty && (effectiveProps[nameProperty] === undefined || effectiveProps[nameProperty] === '')) effectiveProps[nameProperty] = node.a11y!.label!;
    const inheritedProperty = component.accessibleName?.fromAncestor ? component.accessibleName.properties?.[0] : undefined;
    if (inheritedProperty && ownAccessibleName(component, { ...node, props: effectiveProps }) === undefined) {
      const inherited = [...lineage].reverse().find(entry => component.accessibleName!.fromAncestor!.includes(entry.type))?.name;
      if (inherited !== undefined) effectiveProps[inheritedProperty] = inherited;
    }
    const preparesTable = component.tag === 'lr-table' && component.prepareProperties === tableProperties;
    // Unformatted grids still map generated `sortKey`/`sortDir` into the controlled `sort` array.
    const preparesGrid = component.tag === 'lr-data-grid' && component.prepareProperties === dataGridProperties;
    if ((preparesTable || preparesGrid) && Array.isArray(effectiveProps['columns']) && effectiveProps['columns'].some(column => column !== null && typeof column === 'object' && !Array.isArray(column) && column['format'] !== undefined)) return error(path, 'Formatted table and grid columns require a host locale and cannot be statically exported.');
    // The date adapter is pure JSON in and out, so its output exports as literal properties.
    const preparesDate = component.prepareProperties === formatDateProperties;
    // A number-format adapter changes nothing until a node sets a format (or gives a stat a number).
    const preparesFormat = component.prepareProperties !== undefined && (formatAdapters.has(component.prepareProperties) || formattedSeriesAdapters.has(component.prepareProperties));
    if (preparesFormat && (effectiveProps['format'] !== undefined || (component.prepareProperties === statFormatProperties && typeof effectiveProps['value'] === 'number'))) return error(path, 'Number formats and numeric stat values require a host locale and cannot be statically exported.');
    // A series or tracker adapter only changes a node that uses its members, so any other node exports as written.
    const optionalUse = component.prepareProperties ? optionalSeriesAdapters.get(component.prepareProperties) ?? formattedSeriesAdapters.get(component.prepareProperties) : undefined;
    if (optionalUse?.(effectiveProps)) return error(path, 'This trusted property adapter has no qualified static export.');
    const addsLiterals = isLiteralAdapter(component.prepareProperties);
    if (component.prepareProperties && !preparesTable && !preparesGrid && !preparesDate && !preparesFormat && !optionalUse && !addsLiterals) return error(path, 'This trusted property adapter has no qualified static export.');
    let gridInput = effectiveProps;
    if (preparesGrid && (Object.hasOwn(effectiveProps, 'sortKey') || Object.hasOwn(effectiveProps, 'sortDir'))) {
      gridInput = { ...effectiveProps };
      for (const sortProp of ['sortKey', 'sortDir'] as const) {
        if (!Object.hasOwn(gridInput, sortProp)) continue;
        if (referenceOrSecret(gridInput[sortProp]!) || !policy.allowProperty(node, sortProp, gridInput[sortProp]!)) {
          diagnostics.push({ code: 'export.redacted', path: `${path}/props/${sortProp}`, message: 'Property omitted by export policy.', severity: 'warning' });
          delete gridInput[sortProp];
        }
      }
    }
    const shownProps = addsLiterals
      ? component.prepareProperties!(Object.freeze(effectiveProps)) as Readonly<Record<string, JsonValue>>
      : preparesGrid
        ? dataGridProperties(Object.freeze(gridInput)) as Readonly<Record<string, JsonValue>>
        : effectiveProps;
    const custom = customTagPattern.test(approved.tag);
    if (!custom && !structuralTags.has(approved.tag)) return error(path, 'Unsafe element tag.');
    if (custom) {
      const expected = `@aceshooting/lyra-ui/components/${approved.tag}.js`;
      if (approved.import !== expected) return error(path, 'A public granular registration import is required.');
      imports.add(expected);
    } else if (approved.import) return error(path, 'Structural elements cannot supply imports.');

    const propEntries: { readonly name: string; readonly literal: string }[] = [];
    const exportedProperties = new Set<string>();
    let panelSpanAttr = '';
    for (const [name, value] of Object.entries(shownProps)) {
      // The component always has these, so an export without them would not show the same thing.
      const added = !Object.hasOwn(effectiveProps, name);
      const earlier = added && !approved.properties.includes(name) ? own(own(earlierNames, component.tag) ?? {}, name) : undefined;
      // The policy is asked under the name its mapping lists.
      const listed = earlier !== undefined && approved.properties.includes(earlier) ? earlier : name;
      if (added && !approved.properties.includes(listed)) return error(`${path}/props/${name}`, 'The component always sets this property, so the public mapping has to list it.');
      const declared = Object.hasOwn(component.properties, name) || (added && component.hostProperties?.includes(name));
      const member = elementProperty(component, name);
      if (![name, member].every(key => /^[a-zA-Z][a-zA-Z0-9]*$/.test(key) && !isForbiddenKey(key)) || !declared || !approved.properties.includes(listed)) return error(`${path}/props/${name}`, 'Property is not a documented exportable member.');
      if (referenceOrSecret(value) || !policy.allowProperty(node, listed, value)) {
        if (added) return error(`${path}/props/${name}`, 'The component always sets this property, so the export policy has to allow it.');
        diagnostics.push({ code: 'export.redacted', path: `${path}/props/${name}`, message: 'Property omitted by export policy.', severity: 'warning' });
        continue;
      }
      if ((/(?:href|src|url)$/i.test(name) || /(?:href|src|url)$/i.test(member)) && typeof value === 'string' && (/[\\\t\n\r]/.test(value) || !/^(?:https?:\/\/|\/[^/]|#|\.\.?\/)/i.test(value))) return error(`${path}/props/${name}`, 'Unsafe URL value.');
      if (node.type === 'panel' && approved.tag === 'lr-widget' && name === 'span') {
        const spanText = String(value);
        panelSpanAttr = format === 'lit'
          ? ` data-gen-panel-span=\${${expression(spanText)}}`
          : ` data-gen-panel-span="${escapeHtml(spanText)}"`;
        exportedProperties.add(name);
        continue;
      }
      const literal = preparesTable && name === 'columns' ? `dashboardTableColumns(${expression(value)})` : expression(value);
      if (preparesTable && name === 'columns') tableAdapter = true;
      propEntries.push({ name: member, literal });
      exportedProperties.add(name);
    }
    if (preparesDate) {
      const zone = formatDateProperties(effectiveProps)['timeZone'];
      const index = propEntries.findIndex(entry => entry.name === 'timeZone');
      if (index >= 0) { propEntries.splice(index, 1); exportedProperties.delete('timeZone'); }
      // The computed zone passes the same allowlist and policy gate as every other property.
      if (zone !== undefined) {
        if (approved.properties.includes('timeZone') && !referenceOrSecret(zone) && policy.allowProperty(node, 'timeZone', zone)) {
          propEntries.push({ name: 'timeZone', literal: expression(zone) });
          exportedProperties.add('timeZone');
        } else if (!diagnostics.some(item => item.path === `${path}/props/timeZone`)) {
          diagnostics.push({ code: 'export.redacted', path: `${path}/props/timeZone`, message: 'Property omitted by export policy.', severity: 'warning' });
        }
      }
    }
    for (const name of component.required ?? []) {
      if (!exportedProperties.has(name)) return error(path, 'Required property cannot be exported after redaction or binding removal.');
    }
    const slot = node.slot === undefined || node.slot === '' ? '' : /^[a-zA-Z][\w-]*$/.test(node.slot) ? ` slot="${node.slot}"` : error(`${path}/slot`, 'Unsafe slot name.');
    const allowedText = node.text !== undefined && policy.allowText(node, node.text) ? node.text : undefined;
    if (component.accessibleName?.required && !((component.accessibleName.text && allowedText?.trim()) || component.accessibleName.properties?.some(name => exportedProperties.has(name) && typeof effectiveProps[name] === 'string' && (effectiveProps[name] as string).trim()))) {
      return error(path, 'Accessible name cannot be exported after redaction.');
    }
    if (node.text && allowedText === undefined) diagnostics.push({ code: 'export.redacted', path: `${path}/text`, message: 'Text omitted by export policy.', severity: 'warning' });

    let aria = '';
    if (node.a11y?.description) {
      if (policy.allowText(node, node.a11y.description)) {
        aria += format === 'lit'
          ? ` aria-description=\${${expression(node.a11y.description)}}`
          : ` aria-description="${escapeHtml(node.a11y.description)}"`;
      } else {
        diagnostics.push({ code: 'export.redacted', path: `${path}/a11y/description`, message: 'Accessible description omitted by export policy.', severity: 'warning' });
      }
    }
    if (node.a11y?.live) aria += ` aria-live="${node.a11y.live}"`;
    if (node.a11y?.hidden) aria += ' aria-hidden="true"';
    if (node.action || node.bindings || node.reads || node.liveReads || node.dataQuery || node.repeat) {
      diagnostics.push({ code: 'export.effects-omitted', path, message: 'Host actions and runtime bindings require application wiring.', severity: 'warning' });
    }

    lineage.push({ type: node.type, name: ownAccessibleName(component, {
      props: Object.fromEntries(Object.entries(effectiveProps).filter(([name]) => exportedProperties.has(name))),
      ...(allowedText !== undefined ? { text: allowedText } : {}),
    }) });
    const renderedChildren = (node.children ?? []).map((child, index) => render(child, `${path}/children/${index}`, depth + 1)).join('');
    lineage.pop();
    const bodyChildren = node.type === 'board' && approved.tag === 'div'
      ? `<div data-gen-board-grid>${renderedChildren}</div>`
      : renderedChildren;
    ancestors.delete(node);

    if (format === 'lit') {
      const layout = ` data-gen-type=\${${expression(node.type)}}`;
      const bindings = propEntries.map(entry => ` .${entry.name}=\${${entry.literal}}`).join('');
      const text = allowedText !== undefined ? `\${${expression(allowedText)}}` : '';
      return `<${approved.tag}${layout}${panelSpanAttr}${slot}${aria}${bindings}>${text}${bodyChildren}</${approved.tag}>`;
    }

    const layout = ` data-gen-type="${escapeHtml(node.type)}"`;
    let hookAttr = '';
    if (propEntries.length > 0) {
      const key = `n${htmlNodeSeq++}`;
      hookAttr = ` data-gen-export="${key}"`;
      htmlHydrations.push({ key, entries: propEntries });
    }
    const text = allowedText !== undefined ? escapeHtml(allowedText) : '';
    return `<${approved.tag}${layout}${panelSpanAttr}${hookAttr}${slot}${aria}>${text}${bodyChildren}</${approved.tag}>`;
  };

  try {
    const template = render(view.root, '/root', 0);
    const sortedImports = [...imports].sort();
    let code: string;
    if (format === 'lit') {
      const litImports = policy.elementTag ? 'LitElement, css, html' : 'css, html';
      const importLines = sortedImports.map(specifier => `import '${specifier}';`).join('\n');
      const elementBlock = policy.elementTag
        ? `\nexport class ExportedDashboardElement extends LitElement {\n  static styles = [dashboardStyles];\n  render() {\n    return dashboardTemplate;\n  }\n}\nif (!customElements.get('${policy.elementTag}')) customElements.define('${policy.elementTag}', ExportedDashboardElement);\n`
        : '';
      code = `import { ${litImports} } from 'lit';\n${importLines}\n\n${tableAdapter ? `${tableColumnsHelper}\n\n` : ''}export const dashboardStyles = css\`${layoutStyles}\`;\n\nexport const dashboardTemplate = html\`${template}\`;\n${elementBlock}`;
    } else {
      const title = escapeHtml(policy.title ?? 'Lyra dashboard');
      const importLines = sortedImports.map(specifier => `import '${specifier}';`).join('\n');
      const hydrationBody = htmlHydrations.length > 0
        ? `const nodes = {\n${htmlHydrations.map(item => `  ${expression(item.key)}: { ${item.entries.map(entry => `${expression(entry.name)}: ${entry.literal}`).join(', ')} }`).join(',\n')}\n};\nfor (const [key, props] of Object.entries(nodes)) {\n  const el = document.querySelector(\`[data-gen-export="\${key}"]\`);\n  if (el) Object.assign(el, props);\n}\n`
        : '';
      const scriptContent = [importLines, tableAdapter ? tableColumnsHelper : '', hydrationBody].filter(Boolean).join('\n\n');
      const scriptBlock = scriptContent ? `\n  <script type="module">\n${scriptContent}\n  </script>` : '';
      code = `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>${title}</title>\n  <style>${layoutStyles}</style>\n</head>\n<body>\n  ${template}${scriptBlock}\n</body>\n</html>\n`;
    }
    if (utf8Bytes(code) > maxBytes) return error('', 'Export byte budget exceeded.');
    return { ok: true, value: { code, imports: sortedImports }, diagnostics };
  } catch {
    if (!diagnostics.some(diagnostic => diagnostic.severity === 'error')) diagnostics.push({ code: 'export.rejected', path: '', message: 'Export input or host policy failed.', severity: 'error' });
    return { ok: false, diagnostics };
  }
}
