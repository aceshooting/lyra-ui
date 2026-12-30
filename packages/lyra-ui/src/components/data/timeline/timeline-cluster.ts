import { readDateEpochMs } from '../../../internal/dom-guards.js';

/** @internal Parent/child contract for rendering a collision cluster at its representative
 * timeline item's author-order position without turning ordinary items into public controls. */
export interface TimelineClusterPresentation {
  readonly accessibleLabel: string;
  readonly countText: string;
  readonly activate: () => void;
}

/** @internal */
export type TimelineTimestampObserver = () => void;

/** @internal */
export const SET_TIMELINE_CLUSTER_PRESENTATION: unique symbol = Symbol.for(
  '@aceshooting/lyra-ui/timeline/cluster-presentation/v1'
) as never;

/** @internal */
export const SET_TIMELINE_CLUSTER_HIDDEN: unique symbol = Symbol.for(
  '@aceshooting/lyra-ui/timeline/cluster-hidden/v1'
) as never;

/** @internal */
export const SET_TIMELINE_DEFER_TIMESTAMP: unique symbol = Symbol.for(
  '@aceshooting/lyra-ui/timeline/defer-timestamp/v1'
) as never;

/** @internal Dates compare by time, so a re-created equal `Date` is no change. A brand check
 * rather than `instanceof` treats a `Date` from another realm the same way, and a hostile value
 * (such as a revoked proxy) compares by identity instead of throwing. */
export const timeValueChanged = (value: unknown, old: unknown): boolean => {
  const nextEpoch = readDateEpochMs(value);
  const oldEpoch = readDateEpochMs(old);
  return nextEpoch !== undefined && oldEpoch !== undefined
    ? !Object.is(nextEpoch, oldEpoch)
    : !Object.is(value, old);
};

/** @internal */
export const OBSERVE_TIMELINE_ITEM_TIMESTAMP: unique symbol = Symbol.for(
  '@aceshooting/lyra-ui/timeline/timestamp-observer/v1'
) as never;

/** @internal */
export interface TimelineClusterItemContract {
  [SET_TIMELINE_CLUSTER_PRESENTATION](
    presentation: TimelineClusterPresentation | undefined
  ): void;
  [SET_TIMELINE_CLUSTER_HIDDEN]?(hidden: boolean): void;
  [SET_TIMELINE_DEFER_TIMESTAMP]?(defer: boolean): void;
  [OBSERVE_TIMELINE_ITEM_TIMESTAMP](
    observer: TimelineTimestampObserver,
    observe: boolean
  ): void;
}

/** @internal */
export function isTimelineClusterItemContract(
  value: Element
): value is Element & TimelineClusterItemContract {
  const candidate = value as Partial<TimelineClusterItemContract>;
  return (
    typeof candidate[SET_TIMELINE_CLUSTER_PRESENTATION] === 'function' &&
    typeof candidate[OBSERVE_TIMELINE_ITEM_TIMESTAMP] === 'function'
  );
}

/** @internal Parent-to-item push of an `ordered` timeline's step number (`undefined` clears it). */
export const SET_TIMELINE_ITEM_ORDINAL: unique symbol = Symbol.for(
  '@aceshooting/lyra-ui/timeline/item-ordinal/v1'
) as never;

/** @internal Item-to-parent pull, for an item that upgrades after its timeline last numbered. */
export const TIMELINE_ITEM_ORDINAL_OF: unique symbol = Symbol.for(
  '@aceshooting/lyra-ui/timeline/ordinal-of/v1'
) as never;

/** @internal */
export interface TimelineOrdinalItemContract {
  [SET_TIMELINE_ITEM_ORDINAL](ordinal: number | undefined): void;
}

/** @internal */
export interface TimelineOrdinalOwnerContract {
  [TIMELINE_ITEM_ORDINAL_OF](item: Element): number | undefined;
}

/** @internal */
export function isTimelineOrdinalItem(value: Element): value is Element & TimelineOrdinalItemContract {
  return typeof (value as Partial<TimelineOrdinalItemContract>)[SET_TIMELINE_ITEM_ORDINAL] === 'function';
}

/** @internal */
export function isTimelineOrdinalOwner(value: Element | null): value is Element & TimelineOrdinalOwnerContract {
  return value !== null && typeof (value as Partial<TimelineOrdinalOwnerContract>)[TIMELINE_ITEM_ORDINAL_OF] === 'function';
}

/**
 * @internal The lane of each offset, so that offsets closer than `threshold` never share one.
 *
 * Walks them in ascending order (ties in author order) and gives each the lowest lane not taken by a
 * still-colliding earlier one, so a run of three same-year events occupies lanes 0/1/2 while an
 * isolated event later on returns to lane 0 rather than inheriting the run's depth.
 */
export function stackLanes(offsets: readonly number[], threshold: number): number[] {
  const order = offsets.map((_, index) => index).sort((a, b) => offsets[a]! - offsets[b]!);
  const lanes = new Array<number>(offsets.length).fill(0);
  // Lanes open again in the order they were taken. `free[taken..]` holds the open ones, lowest first.
  const free: number[] = [];
  let taken = 0;
  let released = 0;
  let used = 0;
  for (const index of order) {
    while (offsets[index]! - offsets[order[released]!]! >= threshold) {
      const lane = lanes[order[released++]!]!;
      let low = taken;
      let high = free.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (free[middle]! < lane) low = middle + 1;
        else high = middle;
      }
      free.splice(low, 0, lane);
    }
    lanes[index] = taken < free.length ? free[taken++]! : used++;
  }
  return lanes;
}
