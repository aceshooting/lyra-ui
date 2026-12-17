/**
 * `groupByRecency()`: bucket a list of dated items into Today / Yesterday / This week / … groups,
 * with the bucket labels localized by the caller.
 *
 * It is exposed because an application rendering its own list beside `lr-thread-list` needs the
 * same bucketing to agree with the component's, and reimplementing "this week" is how two lists on
 * one page start disagreeing about what day it is.
 */
export { groupByRecency } from '../internal/group-by-recency.js';
export type {
  GroupByRecencyOptions,
  RecencyBucket,
  RecencyLabels,
} from '../internal/group-by-recency.js';
