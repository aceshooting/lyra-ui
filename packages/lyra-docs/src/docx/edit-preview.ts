import { batchRefusal } from './document-operations.js';
import type {
  DocxAlignment, DocxBatchEdit, DocxBatchStep, DocxCommand, DocxCommandAvailability, DocxHighlight,
  DocxMoveBlocksEdit, DocxRefusalCode, DocxResult, DocxRevision,
} from './core-types.js';

export type DocxEditPreviewKind = 'move-blocks' | 'paragraph-format' | 'text-format';

export type DocxEditPreviewTarget =
  | Readonly<{ kind: 'block'; id: string; blockIndex: number | null; excerpt: string }>
  | Readonly<{ kind: 'selection'; blockIndex: number | null; excerpt: string }>
  | Readonly<{ kind: 'blocks'; start: number; end: number; before: number }>;

export interface DocxEditPreviewChange {
  readonly id: string;
  readonly kind: DocxEditPreviewKind;
  readonly stepIndexes: readonly number[];
  readonly target: DocxEditPreviewTarget;
  readonly operations: readonly DocxBatchEdit[];
  readonly label: string;
  readonly before: string;
  readonly after: string;
  readonly beforeState: Readonly<Record<string, string | number | boolean | null>>;
  readonly afterState: Readonly<Record<string, string | number | boolean | null>>;
  readonly changed: boolean;
}

export interface DocxEditPreview {
  readonly revision: DocxRevision;
  readonly stepCount: number;
  readonly hasChanges: boolean;
  readonly changes: readonly Readonly<DocxEditPreviewChange>[];
}

export type DocxEditPreviewResult =
  | Readonly<{ ok: true; value: Readonly<DocxEditPreview> }>
  | Readonly<{ ok: false; code: DocxRefusalCode; step: number | null }>;

/** Decision state compatible with `<lr-change-review>` hunks. */
export type DocxChangeReviewDecision = 'pending' | 'keep' | 'discard';

/** Per-change hunk compatible with `<lr-change-review>` `ChangeReviewHunk`. */
export interface DocxChangeReviewHunk {
  readonly id: string;
  readonly label?: string;
  readonly before: string;
  readonly after: string;
  readonly decision?: DocxChangeReviewDecision;
}

/** Single-document review entry compatible with `<lr-change-review>` `ChangeReviewFile`. */
export interface DocxChangeReviewFile {
  readonly id: string;
  readonly path: string;
  readonly previousPath?: string;
  readonly hunks: readonly DocxChangeReviewHunk[];
}

export interface DocxChangeReviewOptions {
  readonly fileId?: string;
  readonly path?: string;
  readonly decisions?: Readonly<Record<string, DocxChangeReviewDecision>>;
  readonly includeUnchanged?: boolean;
}

export interface DocxConfirmBarProposalOptions extends DocxChangeReviewOptions {
  readonly tool?: string;
  readonly variant?: 'neutral' | 'danger';
  readonly requireExplicitKeep?: boolean;
}

/** Structured proposal ready to bind to `<lr-confirm-bar>` and an embedded `<lr-change-review>`. */
export interface DocxConfirmBarProposal {
  readonly tool: string;
  readonly variant: 'neutral' | 'danger';
  readonly files: readonly DocxChangeReviewFile[];
  readonly args: Readonly<{
    readonly expectedRevision: DocxRevision;
    readonly steps: readonly DocxBatchStep[];
    readonly changeCount: number;
    readonly keptChangeIds: readonly string[];
  }>;
}

export interface PreviewPlanStep {
  readonly edit: DocxBatchEdit;
  readonly target?: object;
  readonly targetId?: string;
}

interface PreviewParagraphState {
  readonly blockIndex: number | null;
  readonly excerpt: string;
  readonly paragraphStyleId: string | null;
  readonly alignment: DocxAlignment | null;
  readonly lineSpacing: number | null;
}

interface PreviewSelectionState extends PreviewParagraphState {
  readonly fontFamily: string | null;
  readonly fontSizePoints: number | null;
  readonly textColor: string | null;
  readonly highlight: DocxHighlight | null;
  readonly toggles: Readonly<Record<ToggleName, boolean | 'mixed' | null>>;
}

interface PreviewBlockSummary {
  readonly index: number;
  readonly kind: string;
  readonly excerpt: string;
}

interface PreviewMoveResult {
  readonly moved: boolean;
  readonly beforeBlocks: readonly PreviewBlockSummary[];
  readonly afterBlocks: readonly PreviewBlockSummary[];
}

export interface EditPreviewReader {
  selectionState(): PreviewSelectionState;
  paragraphState(target: object, stepIndex: number): DocxResult<PreviewParagraphState>;
  hasParagraphStyle(styleId: string): boolean;
  canApplySelection(edit: Exclude<DocxBatchEdit, DocxMoveBlocksEdit>): DocxCommandAvailability;
  previewMoveBlocks(edit: DocxMoveBlocksEdit): DocxResult<PreviewMoveResult>;
}

type ToggleName = Exclude<DocxCommand, 'undo' | 'redo'>;
const toggleNames: readonly ToggleName[] = ['bold', 'italic', 'underline', 'strikethrough', 'superscript', 'subscript'];

type StateRecord = Record<string, string | number | boolean | null>;

interface MutableChangeBucket {
  readonly id: string;
  readonly kind: DocxEditPreviewKind;
  readonly target: DocxEditPreviewTarget;
  readonly stepIndexes: number[];
  readonly operations: DocxBatchEdit[];
  readonly initial: StateRecord;
  readonly current: StateRecord;
  readonly touched: Set<string>;
}

function formatStateValue(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return 'unset';
  return String(value);
}

function renderStateLines(excerpt: string, keys: readonly string[], state: StateRecord): string {
  const lines: string[] = [];
  if (excerpt) lines.push(excerpt);
  for (const key of keys) lines.push(`${key}: ${formatStateValue(state[key])}`);
  return lines.join('\n');
}

function changeLabel(target: DocxEditPreviewTarget, kind: DocxEditPreviewKind): string {
  if (target.kind === 'blocks') {
    const count = target.end - target.start;
    return `Move ${count} ${count === 1 ? 'block' : 'blocks'} (${target.start + 1}..${target.end}) before block ${target.before + 1}`;
  }
  const scope = target.blockIndex !== null ? `Paragraph ${target.blockIndex + 1}` : 'Current selection';
  return kind === 'paragraph-format' ? `${scope} formatting` : `${scope} text formatting`;
}

function renderMoveLines(blocks: readonly PreviewBlockSummary[]): string {
  return blocks.map(block => {
    if (block.index < 0) return block.excerpt;
    const label = block.excerpt ? block.excerpt : `[${block.kind}]`;
    return `${block.index + 1}. ${label}`;
  }).join('\n');
}

function applyStepToState(
  edit: Exclude<DocxBatchEdit, DocxMoveBlocksEdit>,
  state: StateRecord,
  touched: Set<string>,
): void {
  if (typeof edit === 'string') {
    const previous = state[edit];
    state[edit] = previous === true ? false : true;
    touched.add(edit);
    return;
  }
  switch (edit.type) {
    case 'paragraph-style':
      state['paragraph-style'] = edit.styleId;
      touched.add('paragraph-style');
      break;
    case 'alignment':
      state['alignment'] = edit.value;
      touched.add('alignment');
      break;
    case 'line-spacing':
      state['line-spacing'] = edit.multiple;
      touched.add('line-spacing');
      break;
    case 'font-family':
      state['font-family'] = edit.family;
      touched.add('font-family');
      break;
    case 'font-size':
      state['font-size'] = edit.points;
      touched.add('font-size');
      break;
    case 'text-color':
      state['text-color'] = edit.color;
      touched.add('text-color');
      break;
    case 'highlight':
      state['highlight'] = edit.color;
      touched.add('highlight');
      break;
    case 'clear-formatting':
      for (const toggle of toggleNames) {
        if (state[toggle] !== false) { state[toggle] = false; touched.add(toggle); }
      }
      if (state['font-family'] !== null) { state['font-family'] = null; touched.add('font-family'); }
      if (state['font-size'] !== null) { state['font-size'] = null; touched.add('font-size'); }
      if (state['text-color'] !== 'auto') { state['text-color'] = 'auto'; touched.add('text-color'); }
      if (state['highlight'] !== 'none') { state['highlight'] = 'none'; touched.add('highlight'); }
      touched.add('clear-formatting');
      state['clear-formatting'] = true;
      break;
  }
}

function selectionStateToRecord(selection: PreviewSelectionState): StateRecord {
  const record: StateRecord = {
    'paragraph-style': selection.paragraphStyleId,
    alignment: selection.alignment,
    'line-spacing': selection.lineSpacing,
    'font-family': selection.fontFamily,
    'font-size': selection.fontSizePoints,
    'text-color': selection.textColor,
    highlight: selection.highlight,
    'clear-formatting': false,
  };
  for (const toggle of toggleNames) {
    const value = selection.toggles[toggle];
    record[toggle] = value === 'mixed' ? 'mixed' : value ?? null;
  }
  return record;
}

function paragraphStateToRecord(paragraph: PreviewParagraphState): StateRecord {
  return {
    'paragraph-style': paragraph.paragraphStyleId,
    alignment: paragraph.alignment,
    'line-spacing': paragraph.lineSpacing,
    'font-family': null,
    'font-size': null,
    'text-color': null,
    highlight: null,
    'clear-formatting': false,
    bold: null,
    italic: null,
    underline: null,
    strikethrough: null,
    superscript: null,
    subscript: null,
  };
}

const paragraphEditTypes: ReadonlySet<string> = new Set(['paragraph-style', 'alignment', 'line-spacing']);

/**
 * Pure dry-run batch simulator. Evaluates every step against read-only state snapshots and emits
 * frozen before/after diffs without mutating the document, selection, dirty state or history.
 */
export function buildEditPreview(
  revision: DocxRevision,
  plan: readonly PreviewPlanStep[],
  reader: EditPreviewReader,
): DocxEditPreviewResult {
  if (plan.length === 1 && typeof plan[0]!.edit !== 'string' && plan[0]!.edit.type === 'move-blocks') {
    const move = plan[0]!.edit;
    const result = reader.previewMoveBlocks(move);
    if (!result.ok) return batchRefusal(result.code, 0);
    const { moved, beforeBlocks, afterBlocks } = result.value;
    const target: DocxEditPreviewTarget = Object.freeze({
      kind: 'blocks', start: move.start, end: move.end, before: move.before,
    });
    const before = renderMoveLines(beforeBlocks);
    const after = renderMoveLines(afterBlocks);
    const change: DocxEditPreviewChange = Object.freeze({
      id: `move-${move.start}-${move.end}-before-${move.before}`,
      kind: 'move-blocks',
      stepIndexes: Object.freeze([0]),
      target,
      operations: Object.freeze([move]),
      label: changeLabel(target, 'move-blocks'),
      before,
      after,
      beforeState: Object.freeze({ start: move.start, end: move.end, before: move.before }),
      afterState: Object.freeze({ start: move.start, end: move.end, before: move.before, moved }),
      changed: moved,
    });
    return Object.freeze({
      ok: true,
      value: Object.freeze({
        revision,
        stepCount: 1,
        hasChanges: change.changed,
        changes: Object.freeze([change]),
      }),
    });
  }

  const buckets = new Map<string, MutableChangeBucket>();
  const targetKeyAlias = new Map<string, string>();
  const bucketOrder: MutableChangeBucket[] = [];
  let activeKey: string | null = null;
  let selectionMoved = false;

  const ensureSelectionBucket = (): MutableChangeBucket => {
    const key = 'selection';
    const existing = buckets.get(key);
    if (existing) return existing;
    const selection = reader.selectionState();
    const initial = selectionStateToRecord(selection);
    const bucket: MutableChangeBucket = {
      id: key,
      kind: 'text-format',
      target: Object.freeze({ kind: 'selection', blockIndex: selection.blockIndex, excerpt: selection.excerpt }),
      stepIndexes: [],
      operations: [],
      initial,
      current: { ...initial },
      touched: new Set(),
    };
    buckets.set(key, bucket);
    bucketOrder.push(bucket);
    return bucket;
  };

  for (let index = 0; index < plan.length; index++) {
    const step = plan[index]!;
    if (typeof step.edit !== 'string' && step.edit.type === 'move-blocks') return batchRefusal('unsupported', index);
    if (typeof step.edit !== 'string' && step.edit.type === 'paragraph-style' && !reader.hasParagraphStyle(step.edit.styleId)) {
      return batchRefusal('invalid-option', index);
    }

    let bucket: MutableChangeBucket;
    if (step.target !== undefined) {
      const targetId = step.targetId ?? `target-${index}`;
      const aliasedKey = targetKeyAlias.get(targetId);
      const aliased = aliasedKey ? buckets.get(aliasedKey) : undefined;
      if (aliased) {
        bucket = aliased;
        activeKey = aliasedKey!;
      } else {
        const inspected = reader.paragraphState(step.target, index);
        if (!inspected.ok) return batchRefusal(inspected.code, index);
        const canonicalKey = inspected.value.blockIndex !== null
          ? `block-index:${inspected.value.blockIndex}`
          : `block:${targetId}`;
        targetKeyAlias.set(targetId, canonicalKey);
        const existing = buckets.get(canonicalKey);
        if (existing) {
          bucket = existing;
        } else {
          const initial = paragraphStateToRecord(inspected.value);
          bucket = {
            id: inspected.value.blockIndex !== null ? `block-${inspected.value.blockIndex}` : `block-${targetId}`,
            kind: 'paragraph-format',
            target: Object.freeze({
              kind: 'block',
              id: targetId,
              blockIndex: inspected.value.blockIndex,
              excerpt: inspected.value.excerpt,
            }),
            stepIndexes: [],
            operations: [],
            initial,
            current: { ...initial },
            touched: new Set(),
          };
          buckets.set(canonicalKey, bucket);
          bucketOrder.push(bucket);
        }
        activeKey = canonicalKey;
      }
      selectionMoved = true;
    } else {
      if (!selectionMoved) {
        const availability = reader.canApplySelection(step.edit);
        if (!availability.enabled) return batchRefusal(availability.reason ?? 'unsupported', index);
      }
      bucket = activeKey && buckets.has(activeKey) ? buckets.get(activeKey)! : ensureSelectionBucket();
    }

    bucket.stepIndexes.push(index);
    bucket.operations.push(step.edit);
    applyStepToState(step.edit, bucket.current, bucket.touched);
  }

  const changes: DocxEditPreviewChange[] = bucketOrder.map(bucket => {
    const keys = [...bucket.touched].sort();
    const beforeState: StateRecord = {};
    const afterState: StateRecord = {};
    let changed = false;
    for (const key of keys) {
      beforeState[key] = bucket.initial[key] ?? null;
      afterState[key] = bucket.current[key] ?? null;
      if (beforeState[key] !== afterState[key]) changed = true;
    }
    const onlyParagraphOps = bucket.operations.every(op => typeof op !== 'string' && paragraphEditTypes.has(op.type));
    const kind: DocxEditPreviewKind = onlyParagraphOps ? 'paragraph-format' : 'text-format';
    const excerpt = bucket.target.kind === 'blocks' ? '' : bucket.target.excerpt;
    return Object.freeze({
      id: bucket.id,
      kind,
      stepIndexes: Object.freeze([...bucket.stepIndexes]),
      target: bucket.target,
      operations: Object.freeze([...bucket.operations]),
      label: changeLabel(bucket.target, kind),
      before: renderStateLines(excerpt, keys, beforeState),
      after: renderStateLines(excerpt, keys, afterState),
      beforeState: Object.freeze(beforeState),
      afterState: Object.freeze(afterState),
      changed,
    });
  });

  return Object.freeze({
    ok: true,
    value: Object.freeze({
      revision,
      stepCount: plan.length,
      hasChanges: changes.some(change => change.changed),
      changes: Object.freeze(changes),
    }),
  });
}

function decisionFor(
  decisions: Readonly<Record<string, DocxChangeReviewDecision>> | undefined,
  id: string,
): DocxChangeReviewDecision {
  if (!decisions || !Object.hasOwn(decisions, id)) return 'pending';
  const decision = decisions[id];
  return decision === 'keep' || decision === 'discard' ? decision : 'pending';
}

/**
 * Convert a `previewEdits()` result into `ChangeReviewFile[]` compatible with `<lr-change-review>`.
 * Returns an empty array when no hunks qualify so callers never render an empty file entry.
 */
export function docxPreviewToChangeReviewFiles(
  preview: DocxEditPreview,
  options: DocxChangeReviewOptions = {},
): readonly DocxChangeReviewFile[] {
  const includeUnchanged = options.includeUnchanged === true;
  const hunks: DocxChangeReviewHunk[] = [];
  for (const change of preview.changes) {
    if (!includeUnchanged && !change.changed) continue;
    const decision = decisionFor(options.decisions, change.id);
    hunks.push(Object.freeze({
      id: change.id,
      label: change.label,
      before: change.before,
      after: change.after,
      decision,
    }));
  }
  if (hunks.length === 0) return Object.freeze([]);
  const file: DocxChangeReviewFile = Object.freeze({
    id: options.fileId?.trim() || preview.revision.documentId,
    path: options.path?.trim() || 'document.docx',
    hunks: Object.freeze(hunks),
  });
  return Object.freeze([file]);
}

/**
 * Filter the original batch steps according to per-hunk `<lr-change-review>` decisions so approved
 * edits can be passed directly to `applyEdits(approvedSteps, { expectedRevision: preview.revision })`.
 */
export function filterDocxBatchByReviewDecisions(
  preview: DocxEditPreview,
  steps: readonly DocxBatchStep[],
  decisions: Readonly<Record<string, DocxChangeReviewDecision>> = {},
  options: { readonly requireExplicitKeep?: boolean } = {},
): readonly DocxBatchStep[] {
  const requireKeep = options.requireExplicitKeep === true;
  const keptIndexes = new Set<number>();
  for (const change of preview.changes) {
    if (!change.changed) continue;
    const decision = decisionFor(decisions, change.id);
    if (requireKeep ? decision === 'keep' : decision !== 'discard') {
      for (const stepIndex of change.stepIndexes) keptIndexes.add(stepIndex);
    }
  }
  return Object.freeze(steps.filter((_step, index) => keptIndexes.has(index)));
}

function isDestructiveStep(step: DocxBatchStep): boolean {
  return typeof step.edit !== 'string' && (step.edit.type === 'clear-formatting' || step.edit.type === 'move-blocks');
}

/**
 * Build a complete approval proposal for `<lr-confirm-bar>` paired with `<lr-change-review>`.
 * Carry `proposal.args` on `<lr-confirm-bar .args=...>` and pass `proposal.files` to `<lr-change-review .files=...>`.
 */
export function docxPreviewToConfirmBarProposal(
  preview: DocxEditPreview,
  steps: readonly DocxBatchStep[],
  options: DocxConfirmBarProposalOptions = {},
): DocxConfirmBarProposal {
  const files = docxPreviewToChangeReviewFiles(preview, options);
  const keptSteps = filterDocxBatchByReviewDecisions(preview, steps, options.decisions, {
    requireExplicitKeep: options.requireExplicitKeep,
  });
  const requireKeep = options.requireExplicitKeep === true;
  const keptChangeIds = preview.changes
    .filter(change => {
      if (!change.changed) return false;
      const decision = decisionFor(options.decisions, change.id);
      return requireKeep ? decision === 'keep' : decision !== 'discard';
    })
    .map(change => change.id);
  const variant = options.variant ?? (keptSteps.some(isDestructiveStep) ? 'danger' : 'neutral');
  return Object.freeze({
    tool: options.tool?.trim() || 'apply-docx-edits',
    variant,
    files,
    args: Object.freeze({
      expectedRevision: preview.revision,
      steps: keptSteps,
      changeCount: keptChangeIds.length,
      keptChangeIds: Object.freeze(keptChangeIds),
    }),
  });
}
