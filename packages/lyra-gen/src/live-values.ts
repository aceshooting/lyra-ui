import { HARD_LIMIT_VALUES, pointerSegment, validateAdmittedValue } from './json-admission.js';
import { readPointer } from './references.js';
import { snapshotJson } from './schema.js';
import type { JsonValue, LyraGenDiagnostic, LyraGenNode, LyraGenResult, LyraGenSchema } from './types.js';

/** Why a property could not show a value, and whether the host has been told. */
interface Refusal { readonly reason: string; reported: boolean }

/** A repeated row carries its template's id before the `@`, which no authored id contains. */
const authoredId = (id: string): string => id.split('@', 1)[0]!;

/**
 * The live and query values the nodes of one view show. They come from the host, so only the hard
 * limits bound them: the element's own `limits` are for what a model writes. A value a property
 * cannot take is remembered, so the host hears once that the node shows its own `props` instead.
 */
export class LiveValues {
  private source?: { readonly input: unknown; readonly copies: Map<string, LyraGenResult<JsonValue>> };
  /** Refused values by authored node id, then property. */
  private readonly refusals = new Map<string, Map<string, Refusal>>();
  private unreported = false;

  /**
   * An owned, frozen copy of the value of `input` at `pointer`, taken once per assignment. Only values
   * nodes read are copied, so an update costs what it displays, and the size of the host's other data
   * neither slows nor fails it.
   */
  read(input: unknown, pointer: string): LyraGenResult<JsonValue> {
    if (!this.source || this.source.input !== input) this.source = { input, copies: new Map() };
    let copy = this.source.copies.get(pointer);
    if (!copy) {
      const found = readPointer((input ?? {}) as JsonValue, pointer);
      copy = found.ok ? snapshotJson(found.value, HARD_LIMIT_VALUES) : found;
      this.source.copies.set(pointer, copy);
    }
    return copy;
  }

  /** Copy every value again, also from an input whose identity did not change. */
  forgetCopies(): void { this.source = undefined; }

  /** Start over for another document; whatever it still cannot show is reported again. */
  forgetRefusals(): void { this.refusals.clear(); this.unreported = false; }

  /** The value `property` shows for a read, or `undefined` when nothing is there or its schema refuses it. */
  accept(nodeId: string, property: string, read: LyraGenResult<JsonValue>, schema: LyraGenSchema): JsonValue | undefined {
    const failure = read.ok ? validateAdmittedValue(read.value, schema, HARD_LIMIT_VALUES) : read;
    if (read.ok && !failure) { this.refusals.get(authoredId(nodeId))?.delete(property); return read.value; }
    const cause = failure && !failure.ok ? failure.diagnostics[0]! : undefined;
    // A pointer that leads nowhere, or to null, is a value the host has not published yet.
    if (!cause || (read.ok ? read.value === null : cause.code === 'pointer.missing' || cause.code === 'pointer.invalid')) return undefined;
    const id = authoredId(nodeId);
    const known = this.refusals.get(id) ?? new Map<string, Refusal>();
    this.refusals.set(id, known);
    if (!known.has(property)) { known.set(property, { reason: cause.message, reported: false }); this.unreported = true; }
    return undefined;
  }

  /** At most `limit` warnings for the refusals not reported yet, each with its node's path in the view. */
  report(root: LyraGenNode, localize: () => string, limit: number): readonly LyraGenDiagnostic[] {
    const diagnostics: LyraGenDiagnostic[] = [];
    if (!this.unreported) return diagnostics;
    this.unreported = false;
    const message = localize();
    const visit = (node: LyraGenNode, path: string): void => {
      for (const [property, refusal] of this.refusals.get(node.id) ?? []) {
        if (refusal.reported) continue;
        refusal.reported = true;
        if (diagnostics.length < limit) diagnostics.push({ code: 'live.refused', path: `${path}/liveReads/${pointerSegment(property)}`, message, severity: 'warning', hint: `The node shows its own props value. ${refusal.reason}` });
      }
      node.children?.forEach((child, index) => visit(child, `${path}/children/${index}`));
    };
    visit(root, '/root');
    return diagnostics;
  }
}
