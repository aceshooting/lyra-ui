import { PUBLIC_COLLECTION_ENTRY_LIMIT } from '../../../internal/collection-policy.js';
import { projectFrozenRows, readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { finiteCount } from '../../../internal/numbers.js';
import { LYRA_VARIANT_VALUES, type LyraVariant } from '../../../internal/variants.js';

export type LyraTransferStatus = 'queued' | 'active' | 'paused' | 'done' | 'error' | 'cancelled';
export type LyraTransferAction = 'pause' | 'resume' | 'cancel' | 'retry';
export type LyraTransferAllowedAction = LyraTransferAction | 'remove';
export type TransferBulkAction = LyraTransferAction | 'clear';

/** Optional host-defined per-row action rendered beside built-in transfer controls. */
export interface LyraTransferCustomAction {
  readonly id: string;
  readonly label: string;
  /** Decorative literal text such as an arrow or emoji; never parsed as markup. */
  readonly icon?: string;
  /** Decorative `<lr-icon>` name for a vector icon. Wins over `icon`. */
  readonly iconName?: string;
  /** Registered `<lr-icon>` library resolving `iconName`. Omitted uses the default set. */
  readonly iconLibrary?: string;
  /** Show only the icon. `label` stays in the accessible name and tooltip, and is shown as text
   *  when the action has neither `icon` nor `iconName`. */
  readonly iconOnly?: boolean;
  readonly disabled?: boolean;
}

/** Detail payload emitted by `lr-transfer-action` for custom per-row actions. */
export interface LyraTransferCustomActionDetail {
  readonly transferId: string;
  readonly actionId: string;
}

/** Host-owned snapshot of one transfer. Byte counters are cumulative. */
export interface LyraTransfer {
  readonly id: string;
  readonly name: string;
  /** Optional plain-text context supplied by the application. */
  readonly detail?: string;
  readonly status: LyraTransferStatus;
  /** Caller-localized text shown and announced instead of the built-in word for `status`. */
  readonly statusText?: string;
  /** Semantic tone of the status text. Omitted keeps the plain text color. */
  readonly statusVariant?: LyraVariant;
  /** Which changes of this row are announced to assistive technology. Omitted: entering `done` or
   *  `error`, and a changed `statusText` there. `true` adds every other change of `status` or
   *  `statusText`, such as "Paused". `false` announces nothing, for example while the application
   *  loads finished rows. */
  readonly announce?: boolean;
  readonly bytesDone: number;
  readonly bytesTotal?: number;
  /** Set `false` to leave out this row's progress bar. */
  readonly showProgress?: boolean;
  /** Set `false` to leave out this row's bytes, rate and remaining time. */
  readonly showMetrics?: boolean;
  /** Set `true` while no bytes move but work continues, such as a server check after the last byte:
   *  the bar is indeterminate, the bytes stay, and the rate and remaining time are left out. */
  readonly indeterminate?: boolean;
  /** Optional explicit allowlist of built-in actions for this row (and matching bulk actions).
   *  When omitted, eligibility is derived from `status`. */
  readonly allowedActions?: readonly LyraTransferAllowedAction[];
  /** Built-in actions that stay visible but cannot be used, for example while a request is pending.
   *  Bulk actions skip this row for them. An action the row does not offer is not added. */
  readonly disabledActions?: readonly LyraTransferAllowedAction[];
  /** Optional custom per-row actions reported via `lr-transfer-action`. */
  readonly actions?: readonly LyraTransferCustomAction[];
}

export interface TransferSample {
  readonly status: LyraTransferStatus;
  readonly bytesDone: number;
  /** Monotonic time in milliseconds. */
  readonly timestamp: number;
  readonly bytesPerSecond?: number;
}

export interface TransferMetrics {
  readonly bytesDone: number;
  readonly bytesTotal?: number;
  readonly bytesPerSecond?: number;
  readonly etaSeconds?: number;
  /** Percentage between 0 and 100, absent for indeterminate progress. */
  readonly progress?: number;
  /** Whether bytes are currently moving, so a remaining time is meaningful. */
  readonly active: boolean;
}

const statuses: ReadonlySet<string> = new Set<LyraTransferStatus>(['queued', 'active', 'paused', 'done', 'error', 'cancelled']);
const allowedActionSet: ReadonlySet<string> = new Set<LyraTransferAllowedAction>(['pause', 'resume', 'retry', 'cancel', 'remove']);
const emptyTransfers: readonly LyraTransfer[] = Object.freeze([]);
const MAX_CUSTOM_ACTIONS = 32;
const RATE_TIME_CONSTANT_MS = 3000;

function isTransferStatus(status: unknown): status is LyraTransferStatus {
  return typeof status === 'string' && statuses.has(status);
}

function projectAllowedActions(value: unknown): readonly LyraTransferAllowedAction[] | undefined {
  let length: number | undefined;
  try {
    if (!Array.isArray(value)) return undefined;
    length = readOwnArrayLength(value);
  } catch {
    return undefined;
  }
  if (length === undefined) return undefined;
  const projected: LyraTransferAllowedAction[] = [];
  const seen = new Set<string>();
  const bound = Math.min(length, 32);
  for (let index = 0; index < bound; index += 1) {
    const entry = readOwnDataValue(value, String(index));
    if (typeof entry !== 'string' || !allowedActionSet.has(entry) || seen.has(entry)) continue;
    seen.add(entry);
    projected.push(entry as LyraTransferAllowedAction);
  }
  return Object.freeze(projected);
}

function projectCustomActions(value: unknown): readonly LyraTransferCustomAction[] | undefined {
  let length: number | undefined;
  try {
    if (!Array.isArray(value)) return undefined;
    length = readOwnArrayLength(value);
  } catch {
    return undefined;
  }
  if (length === undefined) return undefined;
  const projected: LyraTransferCustomAction[] = [];
  const seen = new Set<string>();
  const bound = Math.min(length, MAX_CUSTOM_ACTIONS);
  for (let index = 0; index < bound; index += 1) {
    const entry = readOwnDataValue(value, String(index));
    if (!entry || typeof entry !== 'object') continue;
    const id = readOwnDataValue(entry, 'id');
    const label = readOwnDataValue(entry, 'label');
    if (typeof id !== 'string' || !id.trim() || typeof label !== 'string' || !label.trim() || seen.has(id)) continue;
    seen.add(id);
    const icon = readOwnDataValue(entry, 'icon');
    const iconName = readOwnDataValue(entry, 'iconName');
    const iconLibrary = readOwnDataValue(entry, 'iconLibrary');
    const disabled = readOwnDataValue(entry, 'disabled');
    projected.push(Object.freeze({
      id,
      label,
      ...(typeof icon === 'string' && icon.trim() ? { icon } : {}),
      ...(typeof iconName === 'string' && iconName.trim() ? { iconName } : {}),
      ...(typeof iconLibrary === 'string' && iconLibrary.trim() ? { iconLibrary } : {}),
      ...(readOwnDataValue(entry, 'iconOnly') === true ? { iconOnly: true } : {}),
      ...(disabled === true ? { disabled: true } : {}),
    }));
  }
  return projected.length > 0 ? Object.freeze(projected) : undefined;
}

/** Arrays up to this length are scanned index by index; longer ones may be sparse placeholders. */
const DENSE_SCAN_LIMIT = PUBLIC_COLLECTION_ENTRY_LIMIT;

function projectTransfer(row: unknown): LyraTransfer | undefined {
  if (!row || typeof row !== 'object') return undefined;
  const id = readOwnDataValue(row, 'id');
  const name = readOwnDataValue(row, 'name');
  const status = readOwnDataValue(row, 'status');
  if (typeof id !== 'string' || !id.trim() || typeof name !== 'string' || !name.trim() || !isTransferStatus(status)) return undefined;
  const done = readOwnDataValue(row, 'bytesDone');
  const total = readOwnDataValue(row, 'bytesTotal');
  const detail = readOwnDataValue(row, 'detail');
  const allowedActions = projectAllowedActions(readOwnDataValue(row, 'allowedActions'));
  const disabledActions = projectAllowedActions(readOwnDataValue(row, 'disabledActions'));
  const statusText = readOwnDataValue(row, 'statusText');
  const variant = readOwnDataValue(row, 'statusVariant');
  const announce = readOwnDataValue(row, 'announce');
  const statusVariant = LYRA_VARIANT_VALUES.find(value => value === variant);
  const actions = projectCustomActions(readOwnDataValue(row, 'actions'));
  const bytesTotal = typeof total === 'number' && Number.isFinite(total) && total >= 0 ? finiteCount(total) : undefined;
  const bytesDone = finiteCount(typeof done === 'number' ? done : 0, 0, bytesTotal);
  return Object.freeze({
    id, name, status, bytesDone,
    ...(bytesTotal === undefined ? {} : { bytesTotal }),
    ...(typeof detail === 'string' ? { detail } : {}),
    ...(typeof statusText === 'string' && statusText.trim() ? { statusText } : {}),
    ...(statusVariant === undefined ? {} : { statusVariant }),
    ...(typeof announce === 'boolean' ? { announce } : {}),
    ...(readOwnDataValue(row, 'showProgress') === false ? { showProgress: false } : {}),
    ...(readOwnDataValue(row, 'showMetrics') === false ? { showMetrics: false } : {}),
    ...(readOwnDataValue(row, 'indeterminate') === true ? { indeterminate: true } : {}),
    ...(allowedActions === undefined ? {} : { allowedActions }),
    ...(disabledActions === undefined ? {} : { disabledActions }),
    ...(actions === undefined ? {} : { actions }),
  });
}

/** Admit the first valid row per exact ID and retain a frozen copy of each row's data properties.
 *  `onOmitted` receives the number of source entries beyond the admission limit, when there are any. */
export function normalizeTransfers(value: unknown, onOmitted?: (count: number) => void): readonly LyraTransfer[] {
  let indices: string[];
  try {
    if (!Array.isArray(value)) return emptyTransfers;
    const length = readOwnArrayLength(value);
    if (length === undefined) return emptyTransfers;
    // An ordinary snapshot is read index by index, without enumerating and sorting its keys.
    if (length <= DENSE_SCAN_LIMIT) return projectFrozenRows(value, projectTransfer, length, emptyTransfers, row => row.id);
    // A sparse array may place its only transfer billions of slots into the list.
    // Visit present indices, retaining numeric order even for a proxied array.
    indices = Object.getOwnPropertyNames(value)
      .filter(key => /^(?:0|[1-9]\d{0,9})$/u.test(key) && Number(key) < length)
      .sort((left, right) => Number(left) - Number(right));
  } catch {
    return emptyTransfers;
  }
  if (indices.length > PUBLIC_COLLECTION_ENTRY_LIMIT) onOmitted?.(indices.length - PUBLIC_COLLECTION_ENTRY_LIMIT);
  return projectFrozenRows<LyraTransfer>(indices, key => projectTransfer(readOwnDataValue(value, key as string)),
    PUBLIC_COLLECTION_ENTRY_LIMIT, emptyTransfers, row => row.id);
}

function canTransferAction(status: LyraTransferStatus, action: TransferBulkAction): boolean {
  switch (action) {
    case 'pause': return status === 'queued' || status === 'active';
    case 'resume': return status === 'paused';
    case 'cancel': return status === 'queued' || status === 'active' || status === 'paused';
    case 'retry': return status === 'error' || status === 'cancelled';
    case 'clear': return status === 'done' || status === 'error' || status === 'cancelled';
  }
}

const rowActionName = (action: TransferBulkAction): LyraTransferAllowedAction => action === 'clear' ? 'remove' : action;

/** Whether the row offers the action, enabled or not. */
export function canTransferRowAction(row: LyraTransfer, action: TransferBulkAction): boolean {
  if (row.allowedActions !== undefined) return row.allowedActions.includes(rowActionName(action));
  return canTransferAction(row.status, action);
}

/** Whether the row offers the action and the application has not disabled it. */
export function isTransferRowActionEnabled(row: LyraTransfer, action: TransferBulkAction): boolean {
  return canTransferRowAction(row, action) && !row.disabledActions?.includes(rowActionName(action));
}

export function eligibleTransferIds(transfers: readonly LyraTransfer[], action: TransferBulkAction): readonly string[] {
  return Object.freeze(transfers.filter(row => isTransferRowActionEnabled(row, action)).map(row => row.id));
}

/** Sample only consecutive active intervals. Weight each observation by elapsed time so
 * changing the host's update cadence does not change the smoothing time constant. */
export function sampleTransfers(
  transfers: readonly LyraTransfer[], previous: ReadonlyMap<string, TransferSample>, now: number,
): ReadonlyMap<string, TransferSample> {
  const next = new Map<string, TransferSample>();
  if (!Number.isFinite(now)) return next;
  for (const { id, status, bytesDone } of transfers) {
    const prior = previous.get(id);
    const baseline: TransferSample = { timestamp: now, bytesDone, status };
    next.set(id, baseline);
    if (!prior || prior.status !== 'active' || status !== 'active' || bytesDone < prior.bytesDone) continue;
    const elapsed = now - prior.timestamp;
    if (elapsed === 0) {
      next.set(id, prior);
      continue;
    }
    if (elapsed < 0 || !Number.isFinite(elapsed)) continue;
    const observed = (bytesDone - prior.bytesDone) * 1000 / elapsed;
    if (!Number.isFinite(observed)) continue;
    const weight = -Math.expm1(-elapsed / RATE_TIME_CONSTANT_MS);
    const rate = prior.bytesPerSecond === undefined ? observed
      : prior.bytesPerSecond + weight * (observed - prior.bytesPerSecond);
    next.set(id, { ...baseline, bytesPerSecond: rate });
  }
  return next;
}

function metrics(bytesDone: number, bytesTotal: number | undefined, bytesPerSecond: number | undefined,
  complete: boolean, active: boolean, remaining: number | undefined): TransferMetrics {
  const progress = bytesTotal === undefined ? undefined : bytesTotal > 0 ? 100 * (bytesDone / bytesTotal) : complete ? 100 : 0;
  let etaSeconds: number | undefined;
  if (active && remaining !== undefined) {
    if (remaining === 0) etaSeconds = 0;
    else if (bytesPerSecond && Number.isFinite(remaining / bytesPerSecond)) etaSeconds = Math.ceil(remaining / bytesPerSecond);
  }
  return { bytesDone, bytesTotal, bytesPerSecond, progress, etaSeconds, active };
}

/** The whole percentage of `progress`, rounded down so unfinished work never reads 100 %. Exact for
 *  byte counts a number holds exactly: 29 of 100 is 29, although `100 * (29 / 100)` is below it. */
export function wholeProgress({ bytesDone, bytesTotal, progress }: TransferMetrics): number | undefined {
  if (progress === undefined || !bytesTotal || !Number.isSafeInteger(bytesDone) || !Number.isSafeInteger(bytesTotal)) {
    return progress === undefined ? undefined : Math.floor(progress);
  }
  return Number(BigInt(bytesDone) * 100n / BigInt(bytesTotal));
}

/** An indeterminate row works without moving bytes, so it has no rate or remaining time. */
function isMoving(row: LyraTransfer): boolean {
  return row.status === 'active' && !row.indeterminate;
}

export function transferMetrics(row: LyraTransfer, sample?: TransferSample): TransferMetrics {
  const active = isMoving(row);
  const rate = active && sample?.status === 'active' ? sample.bytesPerSecond : undefined;
  const remaining = row.bytesTotal === undefined ? undefined : Math.max(0, row.bytesTotal - row.bytesDone);
  const value = metrics(row.bytesDone, row.bytesTotal, rate, row.status === 'done', active, remaining);
  return row.indeterminate ? { ...value, progress: undefined } : value;
}

/** Failed and cancelled rows leave the aggregate: they will not move further bytes unless retried.
 *  The overall ETA covers only bytes still due from active and queued rows; paused rows wait for
 *  the user, so their remainder is excluded. */
export function totalTransferMetrics(
  transfers: readonly LyraTransfer[], samples: ReadonlyMap<string, TransferSample>,
): TransferMetrics {
  let bytesDone = 0;
  let bytesTotal: number | undefined = 0;
  let remaining: number | undefined = 0;
  let rate: number | undefined;
  let active = false;
  let counted = 0;
  let complete = true;
  for (const row of transfers) {
    if (row.status === 'error' || row.status === 'cancelled') continue;
    counted += 1;
    bytesDone += row.bytesDone;
    bytesTotal = bytesTotal !== undefined && row.bytesTotal !== undefined ? bytesTotal + row.bytesTotal : undefined;
    if (row.status !== 'done') complete = false;
    if (isMoving(row) || row.status === 'queued') {
      remaining = remaining !== undefined && row.bytesTotal !== undefined
        ? remaining + Math.max(0, row.bytesTotal - row.bytesDone) : undefined;
    }
    if (!isMoving(row)) continue;
    active = true;
    const sample = samples.get(row.id);
    if (sample?.bytesPerSecond !== undefined && sample.status === 'active') rate = (rate ?? 0) + sample.bytesPerSecond;
  }
  return metrics(bytesDone, bytesTotal, rate !== undefined && Number.isFinite(rate) ? rate : undefined,
    counted > 0 && complete, active, remaining);
}
