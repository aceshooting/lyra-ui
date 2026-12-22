import { HARD_LIMIT_VALUES, pointerSegment, validateAdmittedValue } from './json-admission.js';
import { failure } from './json-bytes.js';
import { readPointer } from './references.js';
import { snapshotJson } from './schema.js';
import type { JsonValue, LyraGenDiagnostic, LyraGenNode, LyraGenResult, LyraGenSchema } from './types.js';

/** What the host is told about a value that could not show, and whether it has been told. */
interface Refusal { readonly hint: string; reported: boolean }

/** A repeated row carries its template's id before the `@`, which no authored id contains. */
const authoredId = (id: string): string => id.split('@', 1)[0]!;

/**
 * The live and query values the nodes of one view show. They come from the host, so only the hard
 * limits bound them: the element's own `limits` are for what a model writes. A value a property
 * cannot take, or that a repeat cannot list, is remembered, so the host hears about it once.
 */
export class LiveValues {
  private source?: { readonly input: unknown; readonly copies: Map<string, LyraGenResult<JsonValue>> };
  /** Refused values by authored node id, then the member of the node that reads them. */
  private readonly refusals = new Map<string, Map<string, Refusal>>();
  private unreported = false;

  /**
   * `preview` tells whether the view is a streaming preview. A preview is not reported, so its values
   * neither add to nor clear what is remembered for the committed view.
   */
  constructor(private readonly preview: () => boolean) {}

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
      // An `undefined` member, such as data the host still loads, is as missing as no member at all.
      if (found.ok && found.value === undefined) copy = failure('pointer.missing', 'The pointer does not resolve.');
      else copy = found.ok ? snapshotJson(found.value, HARD_LIMIT_VALUES) : found;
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
    return this.show(nodeId, `liveReads/${pointerSegment(property)}`, 'The node shows its own props value.', read, value => validateAdmittedValue(value, schema, HARD_LIMIT_VALUES));
  }

  /** The items a repeat shows for a read: none when nothing is there or it is not a readable list. */
  acceptItems(nodeId: string, read: LyraGenResult<JsonValue>): readonly JsonValue[] {
    return (this.show(nodeId, 'repeat', 'The repeat shows no items.', read, value => Array.isArray(value) ? undefined : failure('schema.type', 'Expected an array.')) ?? []) as readonly JsonValue[];
  }

  /** What `member` shows for a read. A refused value is remembered with what the node shows `instead`. */
  private show(nodeId: string, member: string, instead: string, read: LyraGenResult<JsonValue>, refuse: (value: JsonValue) => LyraGenResult<JsonValue> | undefined): JsonValue | undefined {
    const failed = read.ok ? refuse(read.value) : read;
    const shown = read.ok && !failed ? read.value : undefined;
    if (this.preview()) return shown;
    const id = authoredId(nodeId);
    if (shown !== undefined) { this.refusals.get(id)?.delete(member); return shown; }
    const cause = failed && !failed.ok ? failed.diagnostics[0]! : undefined;
    // A pointer that leads nowhere, or to null, is a value the host has not published yet.
    if (!cause || (read.ok ? read.value === null : cause.code === 'pointer.missing' || cause.code === 'pointer.invalid')) return undefined;
    const known = this.refusals.get(id) ?? new Map<string, Refusal>();
    this.refusals.set(id, known);
    if (!known.has(member)) { known.set(member, { hint: `${instead} ${cause.message}`, reported: false }); this.unreported = true; }
    return undefined;
  }

  /** At most `limit` warnings for the refusals not reported yet, each with its node's path in the view. */
  report(root: LyraGenNode, localize: () => string, limit: number): readonly LyraGenDiagnostic[] {
    const diagnostics: LyraGenDiagnostic[] = [];
    if (!this.unreported) return diagnostics;
    this.unreported = false;
    const message = localize();
    const visit = (node: LyraGenNode, path: string): void => {
      for (const [member, refusal] of this.refusals.get(node.id) ?? []) {
        if (refusal.reported) continue;
        refusal.reported = true;
        if (diagnostics.length < limit) diagnostics.push({ code: 'live.refused', path: `${path}/${member}`, message, severity: 'warning', hint: refusal.hint });
      }
      node.children?.forEach((child, index) => visit(child, `${path}/children/${index}`));
    };
    visit(root, '/root');
    return diagnostics;
  }
}
