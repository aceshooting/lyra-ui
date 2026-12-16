import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Usage: node check-style-policy.mjs [packageDir] -- the argument exists for the self-test.
const packageDir = resolve(process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url)));
const componentsRoot = join(packageDir, 'src', 'components');
const internalRoot = join(packageDir, 'src', 'internal');

// These files are the reviewed source of the raw token values that every other stylesheet must
// consume. Shared structural styles remain in scope; only value-definition modules are exempt.
const internalTokenDefinitionFiles = new Set([
  join(internalRoot, 'sizes.styles.ts'),
  join(internalRoot, 'size-tiers.styles.ts'),
  join(internalRoot, 'minimum-pointer-target.styles.ts'),
  // The host remainder of the document token layer (the per-element reduced-motion safety net).
  join(internalRoot, 'host-tokens.styles.ts'),
  join(internalRoot, 'tokens', 'specialist-tokens.styles.ts'),
  join(internalRoot, 'tokens.styles.ts'),
  join(internalRoot, 'tokens', 'palette.styles.ts'),
  // Container queries cannot consume CSS variables, so shared thresholds stay literal here.
  join(internalRoot, 'container-breakpoints.styles.ts'),
]);

// Web Awesome's public data-grid variables intentionally retain their unprefixed spelling so a
// consumer migration remains a mechanical tag rename. This is a closed, path-scoped compatibility
// set: the same names anywhere else, or a newly invented nineteenth alias, still fail below. Their
// declarations must continue to reference Lyra tokens, so the exception cannot smuggle raw design
// values into a component stylesheet.
const dataGridCompatibilityProperties = new Set([
  '--accent-color',
  '--background-color',
  '--border-color',
  '--border-radius',
  '--border-width',
  '--cell-padding',
  '--focus-ring',
  '--header-background',
  '--header-row-height',
  '--header-text-color',
  '--indent-size',
  '--max-height',
  '--row-height',
  '--row-hover-background',
  '--selected-background',
  '--stripe-background',
  '--text-color',
  '--transition-duration',
]);
const dataGridStyleFile = join(
  componentsRoot,
  'data',
  'data-grid',
  'data-grid.styles.ts'
);

// Closed exceptions for documented properties that are intentionally written by component code:
// declarative property/attribute bridges, read-only state outputs, per-record data channels, and
// mapped animation variables forwarded to an internal surface. Every other documented property is
// a consumer input and may not be declared by a production class any more than by its stylesheet.
const classCssPropertyDeclarationExemptions = new Set([
  'agent-tools/stack-trace/stack-trace.class.ts:--lr-stack-trace-max-height',
  'data/context-meter/context-meter.class.ts:--lr-context-meter-segment-color',
  'data/heatmap/heatmap.class.ts:--lr-heatmap-color-steps-gradient',
  'data/table/table.class.ts:--lr-table-heat-t',
  'data/table/table.class.ts:--lr-table-sticky-offset',
  'data/tree/tree-item.class.ts:--show-duration',
  'data/tree/tree-item.class.ts:--lr-tree-depth',
  'forms/code-editor/code-editor.class.ts:--lr-code-editor-tab-size',
  'forms/color-picker/color-picker.class.ts:--lr-color-picker-grid-hue',
  'forms/color-picker/color-picker.class.ts:--lr-color-picker-opacity-gradient',
  'forms/color-picker/color-picker.class.ts:--lr-color-picker-swatch-color',
  'forms/slider/slider.class.ts:--lr-slider-tooltip-distance',
  'layout/split-panel/split-panel.class.ts:--max',
  'layout/widget/widget.class.ts:--lr-widget-backdrop-inset',
  'layout/widget/widget.class.ts:--lr-widget-fullscreen-inset',
  'media/media-card/media-card.class.ts:--lr-media-card-max-height',
  'media/pan-zoom/pan-zoom.class.ts:--lr-pan-zoom-zoom',
  'media/zoomable-frame/zoomable-frame.class.ts:--lr-zoomable-frame-zoom',
  'overlays/dialog/dialog.class.ts:--show-duration',
  'overlays/drawer/drawer.class.ts:--show-duration',
  'overlays/overlay/dropdown.class.ts:--show-duration',
  'overlays/overlay/popover.class.ts:--show-duration',
  'overlays/overlay/tooltip.class.ts:--show-delay',
  'overlays/popup/popup.class.ts:--auto-size-available-height',
  'overlays/popup/popup.class.ts:--auto-size-available-width',
  'overlays/skeleton/skeleton.class.ts:--lr-skeleton-h',
  'overlays/skeleton/skeleton.class.ts:--lr-skeleton-w',
  'retrieval/embedding-explorer/embedding-explorer.class.ts:--lr-embedding-explorer-height',
  'retrieval/graph/graph.class.ts:--lr-graph-hull-fill',
  'retrieval/graph/graph.class.ts:--lr-graph-edge-color',
  'retrieval/graph/graph.class.ts:--lr-graph-node-fill',
  'retrieval/source-picker/source-picker.class.ts:--lr-source-picker-depth',
  'utility/diff-view/diff-view.class.ts:--lr-diff-view-max-height',
  'utility/icon/icon.class.ts:--lr-icon-rotate',
  'utility/json-viewer/json-viewer.class.ts:--lr-json-viewer-max-height',
  'viewers/archive-viewer/archive-viewer.class.ts:--lr-archive-viewer-max-height',
  'viewers/calendar-viewer/calendar-viewer.class.ts:--lr-calendar-viewer-max-height',
  'viewers/contact-viewer/contact-viewer.class.ts:--lr-contact-viewer-max-height',
  'viewers/csv-viewer/csv-viewer.class.ts:--lr-csv-viewer-max-height',
  'viewers/dataset-viewer/dataset-viewer.class.ts:--lr-dataset-viewer-max-height',
  'viewers/document-preview/document-preview.class.ts:--lr-document-preview-max-height',
  'viewers/document-preview/document-preview.class.ts:--lr-document-preview-progress',
  'viewers/docx-viewer/docx-viewer.class.ts:--lr-docx-viewer-max-height',
  'viewers/ebook-viewer/ebook-viewer.class.ts:--lr-ebook-viewer-max-height',
  'viewers/email-viewer/email-viewer.class.ts:--lr-email-viewer-max-height',
  'viewers/geojson-view/geojson-viewer.class.ts:--lr-geojson-viewer-max-height',
  'viewers/html-viewer/html-viewer.class.ts:--lr-html-viewer-max-height',
  'viewers/notebook-viewer/notebook-viewer.class.ts:--lr-notebook-viewer-max-height',
  'viewers/pdf-viewer/pdf-viewer.class.ts:--lr-pdf-viewer-height',
  'viewers/pptx-viewer/pptx-viewer.class.ts:--lr-pptx-viewer-max-height',
  'viewers/spreadsheet-viewer/spreadsheet-viewer.class.ts:--lr-spreadsheet-viewer-max-height',
  'viewers/svg-viewer/svg-viewer.class.ts:--lr-svg-viewer-max-height',
  'viewers/xml-viewer/xml-viewer.class.ts:--lr-xml-viewer-max-height',
]);

function styleFiles(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) return styleFiles(file);
    return entry.name.endsWith('.styles.ts') ? [file] : [];
  });
}

const allStyleFiles = [...styleFiles(componentsRoot), ...styleFiles(internalRoot)];
const policyStyleFiles = allStyleFiles.filter((file) => !internalTokenDefinitionFiles.has(file));

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, (comment) =>
    comment.replace(/[^\n]/g, ' ')
  );
}

// Media and container conditions cannot consume CSS variables, so their thresholds stay literal.
// Only the condition is blanked: a declaration on the same line is judged like any other.
function maskQueryConditions(source) {
  return source.replace(/@(?:media|container)\b(?:\$\{[^}]*\}|[^{;])*/g, (condition) => condition.replace(/[^\n]/g, ' '));
}

// CSS math does not coerce a number zero to a length. Keep the canonical 0px identity in
// calc/min/max/clamp (including their var() fallbacks); all nonzero design lengths still need tokens.
function maskTypedMathZeros(source) {
  const functions = [];
  return source.replace(/([A-Za-z][\w-]*)\s*\(|\(|\)|(?<![\w.+-])0px\b/g, (token, name) => {
    if (token.endsWith('(')) functions.push(['calc', 'min', 'max', 'clamp'].includes(name));
    else if (token === ')') functions.pop();
    else if (token === '0px' && functions.includes(true)) return '   ';
    return token;
  });
}

const componentDirectories = new Map();

/** The class sources of a directory and the CSS custom properties they document, read once. */
function componentDirectory(directory) {
  let component = componentDirectories.get(directory);
  if (!component) {
    const classes = readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.class.ts'))
      .map((entry) => ({ file: join(directory, entry.name), source: readFileSync(join(directory, entry.name), 'utf8') }));
    const documented = new Set(classes.flatMap(({ source }) =>
      [...source.matchAll(/@cssprop\s+(?:\[)?(--[A-Za-z_][A-Za-z0-9_-]*)/g)].map((match) => match[1])));
    component = { classes, documented };
    componentDirectories.set(directory, component);
  }
  return component;
}

const findings = [];
const rawColor = /#[0-9a-fA-F]{3,8}\b|\brgb(?:a)?\(/;
const rawDimension = /(?<![\w-])[-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em|ch)\b/;
const semanticProperty =
  /(?:^|[;{])\s*(?:font-size|--[\w-]*font-size|font-weight|line-height|z-index|border(?:-[\w]+)*-radius)\s*:\s*([^;}]+)/g;
const customProperty = /(?:^|[;{])\s*(--[A-Za-z][A-Za-z0-9-]*)\s*:([^;}]*)/g;

for (const directory of new Set(policyStyleFiles.map(dirname))) {
  const { classes, documented: publicCssProperties } = componentDirectory(directory);
  for (const { file: classFile, source: rawClassSource } of classes) {
    const classSource = stripComments(rawClassSource);
    const declarations = [
      ...classSource.matchAll(/(["'`])(--[A-Za-z_][A-Za-z0-9_-]*)\1\s*:/g),
      ...classSource.matchAll(/(["'`])(--[A-Za-z_][A-Za-z0-9_-]*)\s*:/g),
      ...classSource.matchAll(
        /\.setProperty\(\s*(["'`])(--[A-Za-z_][A-Za-z0-9_-]*)\1/g
      ),
    ];
    for (const declaration of declarations) {
      const name = declaration[2];
      const exemption = `${relative(componentsRoot, classFile).replaceAll('\\', '/')}:${name}`;
      if (
        !publicCssProperties.has(name) ||
        classCssPropertyDeclarationExemptions.has(exemption)
      ) {
        continue;
      }
      const line = classSource.slice(0, declaration.index).split('\n').length;
      findings.push(
        `${classFile}:${line}: documented CSS custom property must not be declared by component runtime code (${name})`
      );
    }
  }
}

for (const file of policyStyleFiles) {
  const source = stripComments(readFileSync(file, 'utf8'));
  const publicCssProperties = componentDirectory(dirname(file)).documented;

  // `container-type: inline-size` applies inline-size containment to the declaration's own box,
  // which removes content-based intrinsic sizing. In a shrink-to-fit flex/grid placement that
  // otherwise resolves the component to zero. Keep the fallback on the exact query-container rule
  // (host or internal part), so every new responsive surface is safe without relying on a distant
  // consumer allocation.
  for (const match of source.matchAll(
    /(?<![\w-])(?:container-type\s*:\s*|container\s*:[^;{}/]*\/\s*)inline-size\s*(?=[;}]|$)/g
  )) {
    const ruleStart = source.lastIndexOf('{', match.index);
    const ruleEnd = source.indexOf('}', match.index);
    const ruleBody = source.slice(ruleStart + 1, ruleEnd);
    if (!/contain-intrinsic-inline-size\s*:/.test(ruleBody)) {
      const line = source.slice(0, match.index).split('\n').length;
      findings.push(
        `${file}:${line}: inline-size query container must declare contain-intrinsic-inline-size in the same rule`
      );
    }
  }

  const declarations = maskQueryConditions(source);
  const dimensionLines = maskTypedMathZeros(declarations).split('\n');
  declarations.split('\n').forEach((line, index) => {
    if (rawColor.test(line) || /\bblack\b/.test(line)) {
      findings.push(`${file}:${index + 1}: raw color literal`);
    }
    if (rawDimension.test(dimensionLines[index])) {
      findings.push(`${file}:${index + 1}: raw dimension literal`);
    }

    for (const [, custom, value] of line.matchAll(customProperty)) {
      const isDataGridCompatibilityProperty =
        file === dataGridStyleFile && dataGridCompatibilityProperties.has(custom);
      if (!/^(?:--lr-|--shiki-)/.test(custom) && !isDataGridCompatibilityProperty) {
        findings.push(
          `${file}:${
            index + 1
          }: custom property must use a library or integration prefix (${custom})`
        );
      }
      if (isDataGridCompatibilityProperty && !value.includes('var(--lr-')) {
        findings.push(
          `${file}:${
            index + 1
          }: data-grid compatibility property must resolve through a --lr-* token (${custom})`
        );
      }
    }

    // A documented CSS custom property is a consumer input, so it must remain undeclared inside
    // the component's own shadow stylesheet. Any local declaration -- on :host, a state selector,
    // or an internal part -- wins over the value inherited from a theme/container ancestor. It can
    // also make a direct host value lose once the declaration sits on a descendant. Defaults belong
    // in the consuming var() fallback, or in a private --_lr-* value selected by size/variant rules;
    // a state rule re-points a private var that the paint site reads bare.
    // Scanning every declaration rather than only :host blocks keeps the invariant true across
    // refactors and catches multiple declarations written on one line.
    for (const declaration of line.matchAll(
      /(--[A-Za-z_][A-Za-z0-9_-]*)\s*:/g
    )) {
      const name = declaration[1];
      if (publicCssProperties.has(name)) {
        findings.push(
          `${file}:${
            index + 1
          }: documented CSS custom property must be consumed through a use-site/private fallback, not declared (${name})`
        );
      }
    }

    for (const property of line.matchAll(semanticProperty)) {
      const value = property[1].trim();
      const isGeometricRadius =
        /border(?:-[\w]+)*-radius/.test(property[0]) &&
        /^(?:0|50%)(?:\s|$)/.test(value);
      const isUnitlessZeroLineHeight =
        /line-height/.test(property[0]) && /^0(?:\s|$)/.test(value);
      if (
        !isGeometricRadius &&
        !isUnitlessZeroLineHeight &&
        /^(?:[-+]?\d|\.\d|bold\b)/.test(value)
      ) {
        findings.push(
          `${file}:${index + 1}: semantic property has a numeric literal`
        );
      }
    }
  });
}

if (allStyleFiles.length === 0) {
  console.error(`Style policy found no *.styles.ts file below ${packageDir}.`);
  process.exitCode = 1;
} else if (findings.length > 0) {
  console.error(`Style policy failed with ${findings.length} finding(s):`);
  for (const finding of findings) console.error(`- ${finding}`);
  process.exitCode = 1;
} else {
  console.log(
    `Style policy passed for ${policyStyleFiles.length} style files.`
  );
}
