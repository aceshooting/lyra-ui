import type { GraphQuery, GraphQueryTypeOption } from '../src/components/lr-graph-query-builder.js';

export const RELATIONSHIP_OPTIONS: GraphQueryTypeOption[] = [
  { value: 'works_for', label: 'Works for' },
  { value: 'founded_by', label: 'Founded by' },
];

export const NODE_TYPE_OPTIONS: GraphQueryTypeOption[] = [
  { value: 'person', label: 'Person' },
  { value: 'organization', label: 'Organization' },
];

export function query(overrides: Partial<GraphQuery> = {}): GraphQuery {
  return {
    startId: '',
    endId: '',
    relationshipTypes: [],
    nodeTypes: [],
    direction: 'both',
    minHops: 1,
    maxHops: 1,
    ...overrides,
  };
}
