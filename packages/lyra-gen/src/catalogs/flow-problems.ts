import type { JsonValue, LyraGenPropertyProblem } from '../types.js';
import { numberFormatProblems } from './number-format.js';

type Props = Readonly<Record<string, JsonValue>>;
type Entry = Readonly<Record<string, JsonValue>>;

/** Largest relative difference `lr-chord` accepts between the two directions of one flow. */
const SYMMETRY_TOLERANCE = 1e-9;

/** `lr-chord` shows an error unless ids are unique and the matrix is square and symmetric. */
function chordShapeProblem(entities: readonly Entry[], matrix: readonly (readonly number[])[]): LyraGenPropertyProblem | undefined {
  const count = entities.length;
  const repeated = entities.findIndex((entity, index) => entities.findIndex(other => other['id'] === entity['id']) < index);
  if (repeated !== -1) return { path: `/entities/${repeated}/id`, message: 'Another entity has the same id.', hint: 'Give every entity its own id.' };
  if (matrix.length !== count || matrix.some(row => row.length !== count)) return { path: '/matrix', message: 'The matrix needs one row and one column per entity.', hint: `Write ${count} rows of ${count} numbers, in the order of entities.` };
  for (let row = 1; row < count; row++) for (let column = 0; column < row; column++) {
    const value = matrix[row]![column]!, mirror = matrix[column]![row]!;
    if (Math.abs(value - mirror) > SYMMETRY_TOLERANCE * Math.max(value, mirror)) return { path: `/matrix/${row}/${column}`, message: 'The matrix is not symmetric.', hint: `Row ${row + 1}, column ${column + 1} needs the same number as row ${column + 1}, column ${row + 1}.` };
  }
  return undefined;
}

/** The first link that closes a loop. Links the element leaves out (an unknown end, no weight) cannot. */
function loopingLink(nodes: readonly Entry[], links: readonly Entry[]): number | undefined {
  const leaving = new Map(nodes.map(node => [node['id'], [] as number[]]));
  links.forEach((link, index) => { if (leaving.has(link['target']!) && (link['value'] as number) > 0) leaving.get(link['source']!)?.push(index); });
  const open = new Set<JsonValue | undefined>(), done = new Set<JsonValue | undefined>();
  const visit = (id: JsonValue | undefined): number | undefined => {
    open.add(id);
    for (const index of leaving.get(id)!) {
      const target = links[index]!['target'];
      const found = open.has(target) ? index : done.has(target) ? undefined : visit(target);
      if (found !== undefined) return found;
    }
    open.delete(id);
    done.add(id);
    return undefined;
  };
  for (const id of leaving.keys()) {
    const found = done.has(id) ? undefined : visit(id);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** Data `lr-chord` would refuse, reported so that it can be repaired. */
export function chordProblems(props: Props): readonly LyraGenPropertyProblem[] {
  const { entities, matrix } = props;
  const problem = Array.isArray(entities) && Array.isArray(matrix) ? chordShapeProblem(entities as readonly Entry[], matrix as unknown as readonly (readonly number[])[]) : undefined;
  return [...numberFormatProblems(props), ...(problem ? [problem] : [])];
}

/** Flows `lr-sankey` would refuse, reported so that they can be repaired. */
export function sankeyProblems(props: Props): readonly LyraGenPropertyProblem[] {
  const { nodes, links } = props;
  const index = Array.isArray(nodes) && Array.isArray(links) ? loopingLink(nodes as readonly Entry[], links as readonly Entry[]) : undefined;
  return [...numberFormatProblems(props), ...(index === undefined ? [] : [{ path: `/links/${index}`, message: 'This link closes a loop.', hint: 'Flows only run forward: remove this link, or point it at a later stage.' }])];
}
