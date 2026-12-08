import type { JsonObject, JsonValue, LyraGenCatalog, LyraGenComponent, LyraGenNode, LyraGenPropertyProblem, LyraGenSchema } from '../types.js';
import { array, choice, count, deltaPercent, documentation, goodDirection, label, number, object, scalar, string } from './shared.js';
import { numberFormat, numberFormatProblems } from './number-format.js';

/** Primitive roles a base catalog must already define before composite answer blocks can expand into them. */
const expandsInto = Object.freeze(['row', 'stat', 'table'] as const);
const stepStates = ['pending', 'current', 'completed', 'error'] as const;

const kpiItem = object({
  label,
  value: { anyOf: [string(256), number] } as LyraGenSchema,
  format: numberFormat,
  caption: string(512),
  deltaPercent,
  goodDirection,
}, ['label', 'value']);
const rowCell: LyraGenSchema = scalar;
const comparisonRow = object({ label, values: array(rowCell, 6) }, ['label', 'values']);
const stepItem = object({ label, description: string(256) }, ['label']);

const record = (value: JsonValue | undefined): JsonObject => (value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as JsonObject) : {});
const list = (value: JsonValue | undefined): readonly JsonValue[] => (Array.isArray(value) ? value : []);
/** Members every expanded root keeps: its slot, visibility, accessibility and checks. */
const carry = (node: LyraGenNode): Pick<LyraGenNode, 'slot' | 'visible' | 'a11y' | 'checks'> => ({
  ...(node.slot === undefined ? {} : { slot: node.slot }),
  ...(node.visible === undefined ? {} : { visible: node.visible }),
  ...(node.a11y === undefined ? {} : { a11y: node.a11y }),
  ...(node.checks === undefined ? {} : { checks: node.checks }),
});

function kpiRowProblems(props: Readonly<Record<string, JsonValue>>): readonly LyraGenPropertyProblem[] {
  return list(props['items']).flatMap((entry, index) =>
    numberFormatProblems(record(entry)).map(problem => ({ ...problem, path: `/items/${index}${problem.path}` })),
  );
}

/** Expand `kpi-row` into a `row` of `stat` nodes with ids `<id>--<index>`. */
export function expandKpiRow(node: LyraGenNode): LyraGenNode {
  const items = list(node.props?.['items']);
  return {
    id: node.id, type: 'row', ...carry(node),
    children: items.map((entry, index): LyraGenNode => {
      const item = record(entry);
      const props: Record<string, JsonValue> = { label: item['label'] ?? '', value: typeof item['value'] === 'number' ? item['value'] : String(item['value'] ?? '') };
      for (const key of ['format', 'caption', 'deltaPercent', 'goodDirection'] as const) if (item[key] !== undefined) props[key] = item[key]!;
      return { id: `${node.id}--${index}`, type: 'stat', props };
    }),
  };
}

/**
 * Rows whose `values` length differs from `columns`. Validation runs this before expanding, so each
 * mismatch is a `props.invalid` at `/props/rows/<index>/values` of the comparison node.
 */
export function comparisonProblems(props: Readonly<Record<string, JsonValue>>): readonly LyraGenPropertyProblem[] {
  const columns = list(props['columns']).length;
  return list(props['rows']).flatMap((entry, index) => {
    const values = list(record(entry)['values']).length;
    return values === columns ? [] : [{ path: `/rows/${index}/values`, message: `Row ${index} has ${values} values for ${columns} columns.`, hint: 'Give every row exactly one value per column, using null for a missing value.' }];
  });
}

/**
 * Expand `comparison` into a `table`: column `c0` holds the row label, `c1`... the compared values.
 * Throws on a row whose `values` length differs from `columns`; validation reports those rows first
 * through `comparisonProblems`.
 */
export function expandComparison(node: LyraGenNode): LyraGenNode {
  const props = node.props ?? {};
  const columns = list(props['columns']);
  // Without rowLabel the first header repeats the caption, which is already in the content's language.
  const header = typeof props['rowLabel'] === 'string' ? props['rowLabel'] : props['caption'] ?? '';
  const rows = list(props['rows']).map((entry, index): JsonObject => {
    const row = record(entry);
    const values = list(row['values']);
    if (values.length !== columns.length) throw new RangeError(`Row ${index} has ${values.length} values for ${columns.length} columns.`);
    const out: Record<string, JsonValue> = { c0: row['label'] ?? null };
    values.forEach((value, i) => { out[`c${i + 1}`] = value; });
    return out;
  });
  return {
    id: node.id, type: 'table', ...carry(node),
    props: { caption: props['caption'] ?? '', columns: [{ key: 'c0', label: header }, ...columns.map((column, index) => ({ key: `c${index + 1}`, label: column }))], rows },
  };
}

/** Expand `steps` into a read-only `stepper`; steps before `current` are completed, after it pending. */
export function expandSteps(node: LyraGenNode): LyraGenNode {
  const props = node.props ?? {};
  const current = typeof props['current'] === 'number' ? props['current'] : -1;
  return {
    id: node.id, type: 'stepper', ...carry(node),
    props: {
      accessibleLabel: props['label'] ?? '', readonly: true,
      steps: list(props['items']).map((entry, index) => {
        const item = record(entry);
        const state = index < current ? 'completed' : index === current ? 'current' : 'pending';
        return { stepId: `${node.id}--${index}`, label: item['label'] ?? '', state, ...(typeof item['description'] === 'string' && item['description'] ? { title: item['description'] } : {}) };
      }),
    },
  };
}

const blockExamples = (id: string, type: string, props: JsonObject): LyraGenNode => ({ id, type, props });

/** Read-only progress primitive added only by the answer-blocks overlay. */
const stepper: LyraGenComponent = {
  tag: 'lr-stepper',
  properties: {
    accessibleLabel: label,
    readonly: { type: 'boolean' },
    steps: { ...array(object({ stepId: { type: 'string', minLength: 1, maxLength: 128 }, label, state: choice(...stepStates), title: string(256) }, ['stepId', 'label', 'state']), 12), minItems: 1 } as LyraGenSchema,
  },
  required: ['accessibleLabel', 'steps'],
  accessibleName: { required: true, properties: ['accessibleLabel'] },
  useWhen: 'Show read-only progress through at most 12 named steps.',
  load: () => import('@aceshooting/lyra-ui/components/lr-stepper.js'),
  documentation: documentation('lr-stepper'),
};

const blocks: Readonly<Record<string, LyraGenComponent>> = {
  'kpi-row': {
    tag: 'div',
    properties: { items: { ...array(kpiItem, 6), minItems: 1 } as LyraGenSchema },
    required: ['items'],
    validateProperties: kpiRowProblems,
    expand: expandKpiRow,
    description: 'Composite block: one row of 1-6 labelled metrics. Always expanded into a row of stat roles.',
    useWhen: 'Summarise 1-6 headline metrics, optionally with a percentage change and whether up or down is good. Give each value as a number with an optional format, never pre-formatted text.',
    examples: [blockExamples('kpis', 'kpi-row', { items: [{ label: 'Revenue', value: 1200000, format: { style: 'decimal', notation: 'compact', maximumFractionDigits: 1 }, deltaPercent: 4.5 }, { label: 'Churn', value: 0.021, format: { style: 'percent', maximumFractionDigits: 1 }, deltaPercent: -0.4, goodDirection: 'down', caption: 'Monthly' }] })],
  },
  comparison: {
    tag: 'div',
    properties: { caption: label, rowLabel: label, columns: { ...array(label, 6), minItems: 2 } as LyraGenSchema, rows: { ...array(comparisonRow, 50), minItems: 1 } as LyraGenSchema },
    required: ['caption', 'columns', 'rows'],
    accessibleName: { required: true, properties: ['caption'] },
    validateProperties: comparisonProblems,
    expand: expandComparison,
    description: 'Composite block: 2-6 compared options (columns) across up to 50 labelled rows; each row supplies exactly one value per column. Always expanded into a table role.',
    useWhen: 'Compare 2-6 options across named criteria; rowLabel names the first column (default: the caption).',
    examples: [blockExamples('plans', 'comparison', { caption: 'Plan comparison', columns: ['Basic', 'Pro'], rows: [{ label: 'Seats', values: [1, 10] }, { label: 'Support', values: ['Email', 'Priority'] }] })],
  },
  steps: {
    tag: 'div',
    properties: { label, items: { ...array(stepItem, 12), minItems: 1 } as LyraGenSchema, current: count(11) },
    required: ['label', 'items'],
    accessibleName: { required: true, properties: ['label'] },
    expand: expandSteps,
    description: 'Composite block: an ordered read-only progress list of 1-12 steps; current is the zero-based active step. Always expanded into a stepper role.',
    useWhen: 'Explain an ordered procedure or show progress through named steps.',
    examples: [blockExamples('rollout', 'steps', { label: 'Rollout progress', items: [{ label: 'Plan' }, { label: 'Build', description: 'In progress' }, { label: 'Ship' }], current: 1 })],
  },
};

/** Primitive target roles each built-in expandable block expands into. */
export const blockTargetRoles: ReadonlyMap<NonNullable<LyraGenComponent['expand']>, readonly string[]> = new Map([
  [expandKpiRow, ['row', 'stat']],
  [expandComparison, ['table']],
  [expandSteps, ['stepper']],
]);

/** Overlay role definitions: the three blocks, the `stepper` primitive and a `stat` guaranteed to accept the delta props a custom base may omit. */
export function answerBlockComponents(base: LyraGenCatalog): Readonly<Record<string, LyraGenComponent>> {
  for (const role of expandsInto) if (!Object.hasOwn(base.components, role)) throw new TypeError(`Answer blocks require the ${role} role in the base catalog.`);
  for (const role of [...Object.keys(blocks), 'stepper']) if (Object.hasOwn(base.components, role)) throw new TypeError(`The base catalog already defines ${role}.`);
  const stat = base.components['stat']!;
  return { stat: { ...stat, properties: { ...stat.properties, deltaPercent, goodDirection } }, stepper, ...blocks };
}
