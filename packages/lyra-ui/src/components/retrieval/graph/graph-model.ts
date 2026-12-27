export {
  EXPAND_BADGE_OFFSET,
  EXPAND_BADGE_R,
  admittedLinkDash,
  categoricalPaletteColor,
  copyGraphLinkIdentity,
  graphLengthConverter,
  graphLinkIdentity,
  normalizeGraphModel,
  ownGraphText,
  sanitizeNodeColor,
  shapeHalfSide,
} from '../../../internal/graph-model.js';
export type {
  GraphSource,
  LyraGraphCamera,
  LyraGraphCommunity,
  LyraGraphEdge,
  LyraGraphNode,
  LyraGraphPickKind,
  LyraGraphPosition,
  LyraGraphView,
  NormalizedGraphModel,
} from '../../../internal/graph-model.js';

/** Whether a value can name a source record. */
export function isSourceRecordKey(key: unknown): key is string {
  return typeof key === 'string' && key.length <= 65_536 && /^(node|edge):.+/s.test(key);
}
