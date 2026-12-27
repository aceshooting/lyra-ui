import type { Citation, GroundedClaim } from '../../ai/types.js';
import {
  getOwnDataDescriptor,
  hasUnsafeOwnDescriptor,
  ownDataDescriptorValue,
  projectFrozenRows,
  projectStringList,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  type OwnDataDescriptorResult,
} from '../../internal/data-descriptors.js';

export interface ProjectedGroundedClaim {
  readonly source: GroundedClaim;
  readonly id: string;
  readonly text: string;
  readonly status: string;
  readonly citationIds: readonly string[];
  readonly confidence?: number;
  readonly explanation?: string;
}

interface ProjectedCitationRange {
  readonly start: number;
  readonly end: number;
}

export interface ProjectedGroundedCitation {
  readonly source: Citation;
  readonly input: Citation;
  readonly id: string;
  readonly sourceId?: string;
  readonly label?: string;
  readonly quote?: string;
  readonly span?: ProjectedCitationRange;
}

/** How many claims `<lr-claim-evidence>` shows. */
export const MAX_RENDERED_CLAIMS = 500;

const MAX_PROJECTED_ROWS = 10_000;

function valueOf(descriptor: OwnDataDescriptorResult): unknown {
  return descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR
    ? undefined : descriptor.value;
}

function projectCitationRange(value: unknown): ProjectedCitationRange | undefined {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const startDescriptor = getOwnDataDescriptor(value, 'start');
    const endDescriptor = getOwnDataDescriptor(value, 'end');
    if (hasUnsafeOwnDescriptor([startDescriptor, endDescriptor])) return undefined;
    const start = ownDataDescriptorValue(startDescriptor);
    const end = ownDataDescriptorValue(endDescriptor);
    if (typeof start !== 'number' || typeof end !== 'number' ||
        !Number.isFinite(start) || !Number.isFinite(end)) return undefined;
    return Object.freeze({ start, end });
  } catch {
    return undefined;
  }
}

/** Descriptor-safe claim projection shared by the audit and summary surfaces. */
export function projectGroundedClaim(value: unknown): ProjectedGroundedClaim | undefined {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const idDescriptor = getOwnDataDescriptor(value, 'id');
    const textDescriptor = getOwnDataDescriptor(value, 'text');
    const statusDescriptor = getOwnDataDescriptor(value, 'status');
    const citationIdsDescriptor = getOwnDataDescriptor(value, 'citationIds');
    const confidenceDescriptor = getOwnDataDescriptor(value, 'confidence');
    const explanationDescriptor = getOwnDataDescriptor(value, 'explanation');
    if ([idDescriptor, textDescriptor, statusDescriptor, citationIdsDescriptor, confidenceDescriptor, explanationDescriptor]
      .some((descriptor) => descriptor === UNSAFE_OWN_DATA_DESCRIPTOR)) return undefined;
    const id = valueOf(idDescriptor);
    const text = valueOf(textDescriptor);
    const citationIds = projectStringList(valueOf(citationIdsDescriptor), MAX_PROJECTED_ROWS);
    if (typeof id !== 'string' || !id.trim() || typeof text !== 'string' || citationIds === undefined) return undefined;
    const status = valueOf(statusDescriptor);
    const confidence = valueOf(confidenceDescriptor);
    const explanation = valueOf(explanationDescriptor);
    return Object.freeze({
      source: value as GroundedClaim,
      id,
      text,
      status: typeof status === 'string' ? status : 'unknown',
      citationIds,
      ...(typeof confidence === 'number' && Number.isFinite(confidence) ? { confidence } : {}),
      ...(typeof explanation === 'string' ? { explanation } : {}),
    });
  } catch {
    return undefined;
  }
}

/** Descriptor-safe citation projection shared by the audit and summary surfaces. */
export function projectGroundedCitation(value: unknown): ProjectedGroundedCitation | undefined {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const idDescriptor = getOwnDataDescriptor(value, 'id');
    const chunkIdDescriptor = getOwnDataDescriptor(value, 'chunkId');
    const sourceIdDescriptor = getOwnDataDescriptor(value, 'sourceId');
    const spanDescriptor = getOwnDataDescriptor(value, 'span');
    const labelDescriptor = getOwnDataDescriptor(value, 'label');
    const quoteDescriptor = getOwnDataDescriptor(value, 'quote');
    if (
      hasUnsafeOwnDescriptor([
        idDescriptor,
        chunkIdDescriptor,
        sourceIdDescriptor,
        spanDescriptor,
        labelDescriptor,
        quoteDescriptor,
      ])
    )
      return undefined;
    const id = ownDataDescriptorValue(idDescriptor);
    if (typeof id !== 'string' || id.trim().length === 0) return undefined;
    const chunkId = ownDataDescriptorValue(chunkIdDescriptor);
    const sourceId = ownDataDescriptorValue(sourceIdDescriptor);
    const span = projectCitationRange(ownDataDescriptorValue(spanDescriptor));
    const label = ownDataDescriptorValue(labelDescriptor);
    const quote = ownDataDescriptorValue(quoteDescriptor);
    const input = Object.freeze({
      id,
      ...(typeof chunkId === 'string' ? { chunkId } : {}),
      ...(typeof sourceId === 'string' ? { sourceId } : {}),
      ...(span === undefined ? {} : { span }),
      ...(typeof label === 'string' ? { label } : {}),
      ...(typeof quote === 'string' ? { quote } : {}),
    });
    return Object.freeze({
      source: value as Citation,
      input,
      id,
      ...(typeof sourceId === 'string' ? { sourceId } : {}),
      ...(typeof label === 'string' ? { label } : {}),
      ...(typeof quote === 'string' ? { quote } : {}),
      ...(span === undefined ? {} : { span }),
    });
  } catch {
    return undefined;
  }
}

/** Shared bounded, deduplicated row projection for grounded claims and citations. */
export function projectGroundedRows<T extends { readonly id: string }>(
  value: unknown,
  project: (entry: unknown) => T | undefined,
  empty: readonly T[],
): readonly T[] {
  return projectFrozenRows(value, project, MAX_PROJECTED_ROWS, empty, (row) => row.id);
}
