import {
  applyLyraStyleScope,
  parseLyraStyleRecord,
  type LyraLookId,
  type LyraStyle,
  type LyraStyleChangeDetail,
  type LyraStyleChoices,
  type LyraStyleField,
  type LyraStyleScopeChoices,
} from '../../../theme/theme.js';
import { GEMSTONES, type GemstoneKey } from '../../../theme/gemstones-data.js';
import { readOwnDataValue } from '../../../internal/data-descriptors.js';
import { brandLyraEvent } from '../../../internal/lyra-event-brand.js';

const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';
const OPTIONAL_LOOK_LOADER_KEY = Symbol.for('@aceshooting/lyra-ui.optional-look-loader.v1');

const FOREIGN_STYLE_FIELDS: readonly LyraStyleField[] = [
  'look',
  'surface',
  'surfaceOpacity',
  'density',
  'mode',
  'accent',
  'accentBackground',
  'contrast',
  'motion',
  'shape',
  'elevation',
  'typography',
  'chartPalette',
];

interface OptionalLookLoaderLike {
  failed: string;
  pending: string;
  ensure(look: string): Promise<boolean> | undefined;
  ensureField?(field: string, value: string): Promise<boolean> | undefined;
  failedFields?: Map<string, string>;
}

const foreignDocumentStyles = new WeakMap<Document, Readonly<LyraStyle>>();
const foreignSelectionVersions = new WeakMap<Document, Map<LyraStyleField, number>>();

/** True when `ownerDocument` is a different document from the module's ambient `document` (e.g. an iframe). */
export function isForeignStyleDocument(ownerDocument: Document): boolean {
  return typeof document !== 'undefined' && ownerDocument !== document;
}

function optionalLookLoaderFor(ownerDocument: Document): OptionalLookLoaderLike | undefined {
  return (ownerDocument as unknown as Record<symbol, OptionalLookLoaderLike | undefined>)[OPTIONAL_LOOK_LOADER_KEY];
}

function resolveModeForView(mode: LyraStyle['mode'], view: Window | null): 'light' | 'dark' | null {
  if (mode === 'unset') return null;
  if (mode !== 'system') return mode;
  return view?.matchMedia?.(SYSTEM_DARK_QUERY).matches ? 'dark' : 'light';
}

function snapshotForDocument(base: Readonly<LyraStyle>, ownerDocument: Document): Readonly<LyraStyle> {
  const resolvedMode = resolveModeForView(base.mode, ownerDocument.defaultView);
  return base.resolvedMode === resolvedMode ? base : Object.freeze({ ...base, resolvedMode });
}

function readRootRecord(ownerDocument: Document): Record<string, unknown> {
  const root = ownerDocument.documentElement;
  if (!root) return {};
  const record: Record<string, unknown> = { version: 2 };
  const readAttr = (name: string): string | null => root.getAttribute(name);
  const look = readAttr('data-lr-look');
  if (look) record['look'] = look;
  const surface = readAttr('data-lr-surface');
  if (surface) record['treatment'] = surface;
  const density = readAttr('data-lr-density');
  if (density) record['density'] = density;
  const mode = readAttr('data-lr-mode');
  record['mode'] = mode ?? 'unset';
  const accent = readAttr('data-lr-accent');
  if (accent === 'none') {
    record['accent'] = null;
  } else if (accent && Object.hasOwn(GEMSTONES, accent)) {
    record['accentName'] = accent;
    record['accent'] = GEMSTONES[accent as GemstoneKey].fill;
  } else if (accent === 'custom') {
    const customAccent = root.style.getPropertyValue('--lr-theme-accent').trim();
    if (customAccent) record['accent'] = customAccent;
  }
  const contrast = readAttr('data-lr-contrast');
  if (contrast) record['contrast'] = contrast;
  const motion = readAttr('data-lr-motion');
  if (motion) record['motion'] = motion;
  const shape = readAttr('data-lr-shape');
  if (shape) record['shape'] = shape;
  const elevation = readAttr('data-lr-elevation');
  if (elevation) record['elevation'] = elevation;
  const typography = readAttr('data-lr-typography');
  if (typography) record['typography'] = typography;
  const chartPalette = readAttr('data-lr-chart-palette');
  if (chartPalette) record['chartPalette'] = chartPalette;
  const opacity = root.style.getPropertyValue('--lr-theme-surface-opacity').trim();
  if (opacity) {
    const parsed = Number(opacity);
    if (Number.isFinite(parsed)) record['surfaceOpacity'] = parsed;
  }
  return record;
}

/** Reads the current style snapshot for an owner document without touching global `document`. */
export function readOwnerDocumentStyle(ownerDocument: Document): Readonly<LyraStyle> {
  const cached = foreignDocumentStyles.get(ownerDocument);
  if (cached) return snapshotForDocument(cached, ownerDocument);
  const initial = snapshotForDocument(parseLyraStyleRecord(readRootRecord(ownerDocument)), ownerDocument);
  foreignDocumentStyles.set(ownerDocument, initial);
  return initial;
}

/** Synchronizes our cached snapshot when external code emits `lr-style-change` on the owner view. */
export function rememberOwnerDocumentStyle(ownerDocument: Document, style: Readonly<LyraStyle>): void {
  foreignDocumentStyles.set(ownerDocument, style);
}

function toRecord(style: Readonly<LyraStyle>): Record<string, unknown> {
  return {
    version: 2,
    look: style.look,
    treatment: style.surface,
    surfaceOpacity: style.surfaceOpacity,
    density: style.density,
    mode: style.mode,
    accent: style.accent,
    ...(style.accentName ? { accentName: style.accentName } : {}),
    surface: style.accentBackground,
    ...(style.contrast !== undefined ? { contrast: style.contrast } : {}),
    ...(style.motion !== undefined ? { motion: style.motion } : {}),
    ...(style.shape !== undefined ? { shape: style.shape } : {}),
    ...(style.elevation !== undefined ? { elevation: style.elevation } : {}),
    ...(style.typography !== undefined ? { typography: style.typography } : {}),
    ...(style.chartPalette !== undefined ? { chartPalette: style.chartPalette } : {}),
  };
}

function mergeChoices(before: Readonly<LyraStyle>, choices: LyraStyleChoices, ownerDocument: Document): Readonly<LyraStyle> {
  const defaults = parseLyraStyleRecord(null);
  const record = toRecord(before);
  for (const field of FOREIGN_STYLE_FIELDS) {
    const raw = readOwnDataValue(choices, field);
    if (raw === undefined) continue;
    if (field === 'surface') {
      record['treatment'] = raw === null ? defaults.surface : raw;
    } else if (field === 'accentBackground') {
      record['surface'] = raw;
    } else if (field === 'accent') {
      if (raw === null) {
        record['accent'] = null;
        delete record['accentName'];
      } else if (typeof raw === 'string' && Object.hasOwn(GEMSTONES, raw)) {
        record['accentName'] = raw;
        record['accent'] = GEMSTONES[raw as GemstoneKey].fill;
      } else {
        delete record['accentName'];
        record['accent'] = raw;
      }
    } else if (field === 'look') {
      record['look'] = raw === null ? defaults.look : typeof raw === 'object' && raw !== null && 'id' in raw ? raw.id : raw;
    } else if (field === 'surfaceOpacity') {
      record['surfaceOpacity'] = raw === null ? defaults.surfaceOpacity : raw;
    } else if (field === 'density') {
      record['density'] = raw === null ? defaults.density : raw;
    } else if (field === 'mode') {
      record['mode'] = raw === null ? defaults.mode : raw;
    } else if (raw === null) {
      delete record[field];
    } else {
      record[field] = raw;
    }
  }
  const explicitAccentName = readOwnDataValue(choices, 'accentName');
  if (explicitAccentName !== undefined) {
    if (explicitAccentName === null) delete record['accentName'];
    else if (typeof explicitAccentName === 'string' && Object.hasOwn(GEMSTONES, explicitAccentName)) {
      record['accentName'] = explicitAccentName;
      record['accent'] = GEMSTONES[explicitAccentName as GemstoneKey].fill;
    }
  }
  return snapshotForDocument(parseLyraStyleRecord(record), ownerDocument);
}

function toScopeChoices(style: Readonly<LyraStyle>): LyraStyleScopeChoices {
  return {
    look: style.look,
    surface: style.surface,
    surfaceOpacity: style.surfaceOpacity,
    density: style.density,
    ...(style.mode === 'unset' ? {} : { mode: style.mode }),
    accent: style.accentName ?? style.accent,
    ...(style.accentName === null && style.accent ? { accentName: null } : {}),
    accentBackground: style.accentBackground,
    ...(style.contrast !== undefined ? { contrast: style.contrast } : {}),
    ...(style.motion !== undefined ? { motion: style.motion } : {}),
    ...(style.shape !== undefined ? { shape: style.shape } : {}),
    ...(style.elevation !== undefined ? { elevation: style.elevation } : {}),
    ...(style.typography !== undefined ? { typography: style.typography } : {}),
    ...(style.chartPalette !== undefined ? { chartPalette: style.chartPalette } : {}),
  };
}

function diffFields(
  before: Readonly<LyraStyle>,
  next: Readonly<LyraStyle>,
  recovered?: readonly LyraStyleField[],
): LyraStyleField[] {
  return FOREIGN_STYLE_FIELDS.filter((field) =>
    Boolean(recovered?.includes(field)) ||
    (field === 'accent'
      ? before.accentName !== next.accentName || JSON.stringify(before.accent) !== JSON.stringify(next.accent)
      : JSON.stringify(before[field]) !== JSON.stringify(next[field])),
  );
}

function markOwnerFields(ownerDocument: Document, fields: readonly LyraStyleField[]): Map<LyraStyleField, number> {
  let versions = foreignSelectionVersions.get(ownerDocument);
  if (!versions) {
    versions = new Map();
    foreignSelectionVersions.set(ownerDocument, versions);
  }
  for (const field of fields) versions.set(field, (versions.get(field) ?? 0) + 1);
  return new Map(versions);
}

function fieldsCurrent(ownerDocument: Document, snapshot: ReadonlyMap<LyraStyleField, number>, field: LyraStyleField): boolean {
  return foreignSelectionVersions.get(ownerDocument)?.get(field) === snapshot.get(field);
}

function dispatchOwnerStyleChange(ownerDocument: Document, detail: LyraStyleChangeDetail): void {
  const view = ownerDocument.defaultView;
  if (!view) return;
  const EventCtor = view.CustomEvent ?? CustomEvent;
  view.dispatchEvent(brandLyraEvent(new EventCtor('lr-style-change', { detail })));
}

const OPTIONAL_STYLE_ATTRIBUTES = [
  ['contrast', 'data-lr-contrast'],
  ['motion', 'data-lr-motion'],
  ['shape', 'data-lr-shape'],
  ['elevation', 'data-lr-elevation'],
  ['typography', 'data-lr-typography'],
  ['chartPalette', 'data-lr-chart-palette'],
] as const;

/** A scope puts back what the page had before it. Here the page's own value was the choice that is
 *  cleared now, so it must not come back. */
function clearDroppedAttributes(root: Element, before: Readonly<LyraStyle>, next: Readonly<LyraStyle>): void {
  for (const [field, name] of OPTIONAL_STYLE_ATTRIBUTES) {
    if (before[field] !== undefined && next[field] === undefined) root.removeAttribute(name);
  }
  // A page that names only its theme, without a Lyra mode, keeps that theme.
  if (before.mode === 'unset' || next.mode !== 'unset' || !root.hasAttribute('data-lr-mode')) return;
  for (const name of ['data-lr-mode', 'data-lr-theme']) root.removeAttribute(name);
  // The page can use `data-theme` for a theme name of its own instead of the mode.
  if (/^(?:light|dark)$/.test(root.getAttribute('data-theme') ?? '')) root.removeAttribute('data-theme');
}

/** @internal Applies style choices directly to `ownerDocument.documentElement` and dispatches on
 *  `ownerDocument.defaultView`; exported for tests. */
export function applyOwnerDocumentStyle(
  ownerDocument: Document,
  choices: LyraStyleChoices,
  recovered?: readonly LyraStyleField[],
): LyraStyleChangeDetail {
  const before = readOwnerDocumentStyle(ownerDocument);
  const next = mergeChoices(before, choices, ownerDocument);
  if (ownerDocument.documentElement) {
    applyLyraStyleScope(ownerDocument.documentElement, toScopeChoices(next));
    clearDroppedAttributes(ownerDocument.documentElement, before, next);
  }
  foreignDocumentStyles.set(ownerDocument, next);
  const changed = diffFields(before, next, recovered);
  const detail = Object.freeze({ style: next, changed: Object.freeze(changed) });
  dispatchOwnerStyleChange(ownerDocument, detail);
  return detail;
}

function choiceFields(choices: LyraStyleChoices): LyraStyleField[] {
  return FOREIGN_STYLE_FIELDS.filter((field) => readOwnDataValue(choices, field) !== undefined
    || (field === 'accent' && readOwnDataValue(choices, 'accentName') !== undefined));
}

/** Applies a direct choice, which supersedes every pending selection of the same fields. */
export function setOwnerDocumentStyle(ownerDocument: Document, choices: LyraStyleChoices): LyraStyleChangeDetail {
  markOwnerFields(ownerDocument, choiceFields(choices));
  return applyOwnerDocumentStyle(ownerDocument, choices);
}

function resetChoicesFor(fields: readonly LyraStyleField[]): LyraStyleChoices {
  const defaults = parseLyraStyleRecord(null);
  const choices: Record<string, unknown> = {};
  for (const field of fields) {
    choices[field] = defaults[field] ?? null;
  }
  return choices as LyraStyleChoices;
}

/** Applies or resets axes on a foreign owner document, awaiting any optional-sheet loader installed on it. */
export function selectOwnerDocumentStyleChange(
  ownerDocument: Document,
  selection: { choices: LyraStyleChoices } | { fields: readonly LyraStyleField[] },
  wanted = (): boolean => true,
): LyraStyleChangeDetail | null | Promise<LyraStyleChangeDetail | null> {
  const fields = 'choices' in selection
    ? choiceFields(selection.choices)
    : selection.fields.filter((field) => FOREIGN_STYLE_FIELDS.includes(field));
  const versions = markOwnerFields(ownerDocument, fields);
  const commit = (recovered?: ReadonlySet<LyraStyleField>): LyraStyleChangeDetail | null => {
    const remaining = fields.filter((field) => wanted() && fieldsCurrent(ownerDocument, versions, field));
    if (!remaining.length) return null;
    const recoveredRemaining = recovered ? remaining.filter((field) => recovered.has(field)) : undefined;
    if ('choices' in selection) {
      const subset = Object.fromEntries([
        ...remaining.map((field) => [field, selection.choices[field]]),
        ...(remaining.includes('accent') && readOwnDataValue(selection.choices, 'accentName') !== undefined
          ? [['accentName', selection.choices.accentName]]
          : []),
      ]) as LyraStyleChoices;
      return applyOwnerDocumentStyle(ownerDocument, subset, recoveredRemaining);
    }
    return applyOwnerDocumentStyle(ownerDocument, resetChoicesFor(remaining), recoveredRemaining);
  };
  const loader = optionalLookLoaderFor(ownerDocument);
  if (!loader) return commit();
  const before = readOwnerDocumentStyle(ownerDocument);
  const next = mergeChoices(before, 'choices' in selection ? selection.choices : resetChoicesFor(fields), ownerDocument);
  const retrying = new Set<LyraStyleField>();
  for (const field of fields) {
    if (field === 'look' && (loader.failed === next.look || loader.failedFields?.get('look') === next.look)) {
      retrying.add('look');
    } else if ((field === 'surface' || field === 'density') && loader.failedFields?.get(field) === next[field]) {
      retrying.add(field);
    } else if (field === 'accent' && next.accentName && loader.failedFields?.get('accent') === next.accentName) {
      retrying.add('accent');
    }
  }
  const sheets: Partial<Record<LyraStyleField, string | null>> = {
    look: next.look,
    density: next.density,
    surface: next.surface,
    accent: next.accentName,
  };
  return Promise.all(fields.map(async (field) => {
    const value = sheets[field];
    if (!value) return;
    const pending = loader.ensureField ? loader.ensureField(field, value) : field === 'look' ? loader.ensure(value) : undefined;
    if (pending && !(await pending) && fieldsCurrent(ownerDocument, versions, field)) {
      throw Object.assign(new Error(`Could not load the ${field} stylesheet.`), { axis: field });
    }
  })).then(() => commit(retrying));
}

/** Selects a look on a foreign owner document, awaiting any optional look loader installed on it. */
export function selectOwnerDocumentLookChange(
  ownerDocument: Document,
  look: LyraLookId,
  onFailure?: () => void,
  wanted = (): boolean => true,
): LyraStyleChangeDetail | null | Promise<LyraStyleChangeDetail | null> {
  const versions = markOwnerFields(ownerDocument, ['look']);
  const loader = optionalLookLoaderFor(ownerDocument);
  const retry = loader?.failed === look;
  const pending = loader?.ensure(look);
  const commit = (): LyraStyleChangeDetail | null => {
    if (!wanted() || !fieldsCurrent(ownerDocument, versions, 'look')) return null;
    const detail = applyOwnerDocumentStyle(ownerDocument, { look }, retry ? ['look'] : undefined);
    return detail.changed.length > 0 ? detail : null;
  };
  return pending
    ? pending.then((loaded) => {
        if (loaded) return commit();
        if (fieldsCurrent(ownerDocument, versions, 'look')) onFailure?.();
        return null;
      })
    : commit();
}
