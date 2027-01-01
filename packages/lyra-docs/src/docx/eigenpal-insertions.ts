import type { DocxEditorInstance } from '@docx-editor.dev/core';
import type { DocxEngineModule } from './engine-loader.js';

type Surface = NonNullable<DocxEditorInstance['surface']>;
type State = ReturnType<Surface['state']>;
type Position = State['selection']['anchor'];
type Part = ReturnType<Surface['session']['part']>;
type Element = Part['root'];

/** Where content goes, with the text that its offsets count in. */
interface Place {
  readonly scope: ReturnType<Surface['activeScope']>;
  readonly anchor: Position;
  readonly head: Position;
  readonly cells: State['cellSelection'];
  readonly anchorText: string | null;
  readonly headText: string | null;
  /** The selected paragraphs, and the selected cells, in the order of the document; empty within one paragraph. */
  readonly content: readonly Element[];
}
interface Insertion {
  place: Place | null;
  readonly revision: number;
  undos: number;
}

interface InsertionHost {
  /** The surface that takes content, or null once the document is lost. */
  surface(): Surface | null;
  /** Whether nothing else writes to the document now: no save, command, composition or native input. */
  quiet(): boolean;
  prepare: DocxEngineModule['prepareCommandFeatures'];
  paragraphText?: ((part: Part, paragraphId: string) => string | null) | undefined;
  /** Move the selection without a report of it. */
  silently(action: () => void): void;
}

export interface DocxInsertions {
  /** Insert content at the selection that the document has now, after the content that was accepted before it. */
  add(plain: string, html: Promise<string | null>): void;
  /** Queue history keys that belong to the latest pending insertion. */
  queueHistory(redo: boolean): boolean;
  /** Put the caret after the selected text of the body, so that what is inserted next does not replace it. */
  keepSelected(): void;
  /** The document changed: move the places that still wait. */
  documentChanged(): void;
  /** Settles when all accepted content has reached the document. */
  pending(): Promise<void> | null;
  /** Whether content goes in now, possibly at another selection than that of the user. */
  inserting(): boolean;
  /** Whether accepted content was lost since the last call. */
  takeLost(): boolean;
}

const samePosition = (a: Position, b: Position): boolean => a.paragraphId === b.paragraphId && a.offset === b.offset;
const samePlace = (a: Place, b: Place): boolean => samePosition(a.anchor, b.anchor) && samePosition(a.head, b.head) &&
  JSON.stringify([a.scope, a.cells]) === JSON.stringify([b.scope, b.cells]);

/** An edit makes new objects of the elements that it changes, and only of those. */
function contentOf(part: Part, anchorId: string, headId: string, cells: State['cellSelection']): Element[] {
  const found: Element[] = [];
  if (anchorId === headId && !cells) return found;
  let ends = 0;
  const visit = (element: Element): void => {
    const end = element.id === anchorId || element.id === headId;
    if (end) ends += anchorId === headId ? 2 : 1;
    if (end || (ends === 1 && element.kind === 'paragraph') || cells?.cellIds.includes(element.id)) found.push(element);
    for (const child of element.children) if (child.kind !== 'textValue') visit(child);
  };
  visit(part.root);
  return found;
}

/** Both ends of a selection in the order of the document. */
const endsOf = ({ anchor, head, content }: Place): [Position, Position] =>
  (anchor.paragraphId === head.paragraphId ? head.offset < anchor.offset
    : content.find(({ id }) => id === anchor.paragraphId || id === head.paragraphId)?.id === head.paragraphId) ? [head, anchor] : [anchor, head];

/**
 * The offset in `after` of a position in `before`. A position inside replaced text moves to its start. An edit leaves
 * the caret at its end, which tells where it was among equal characters; a caret that does not fit the edit is ignored.
 */
function movedOffset(before: string, after: string, offset: number, caret: number | null): number {
  const shared = Math.min(before.length, after.length);
  let start = 0, end = 0;
  while (start < shared && before[start] === after[start]) start++;
  while (end < shared && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  const tail = caret === null ? -1 : after.length - caret;
  if (tail >= 0 && tail <= end && shared - tail <= start) [start, end] = [shared - tail, tail];
  else end = Math.min(end, shared - start);
  if (offset <= start) return offset;
  return offset >= before.length - end ? offset + after.length - before.length : start;
}

/**
 * Pasted and dropped content that has to be checked before it is inserted. Pieces are inserted one after the other, each
 * where it was put, whatever the user or the application does in the meantime.
 */
export function createDocxInsertions(host: InsertionHost): DocxInsertions {
  const waiting: Insertion[] = [];
  let last: Promise<void> | null = null, inserting = false, lost = false;

  const textOf = (surface: Surface, paragraphId: string): string | null => {
    try { return host.paragraphText?.(surface.session.part(), paragraphId) ?? null; }
    catch { return null; }
  };
  const placeAt = (surface: Surface, scope: Place['scope'], anchor: Position, head: Position, cells: Place['cells']): Place =>
    ({ scope, anchor: { ...anchor }, head: { ...head }, cells, anchorText: textOf(surface, anchor.paragraphId),
      headText: textOf(surface, head.paragraphId), content: contentOf(surface.session.part(), anchor.paragraphId, head.paragraphId, cells) });
  const read = (surface: Surface): Place => {
    const { selection: { anchor, head }, cellSelection } = surface.state();
    return placeAt(surface, surface.activeScope(), anchor, head, cellSelection);
  };
  const caretAtStart = (surface: Surface, place: Place): Place => {
    if (!place.cells && samePosition(place.anchor, place.head)) return place;
    const [caret] = endsOf(place);
    return placeAt(surface, place.scope, caret, caret, null);
  };
  /** The place after an edit, or null when its paragraphs are gone. */
  const followed = (surface: Surface, place: Place): Place | null => {
    if (JSON.stringify(surface.activeScope()) !== JSON.stringify(place.scope)) return place;
    const { anchor, head } = place, anchorText = textOf(surface, anchor.paragraphId), headText = textOf(surface, head.paragraphId);
    const content = contentOf(surface.session.part(), anchor.paragraphId, head.paragraphId, place.cells);
    if (anchorText === place.anchorText && headText === place.headText && content.length === place.content.length &&
        content.every((element, index) => element === place.content[index])) return place;
    const { selection } = surface.state(), typed = samePosition(selection.anchor, selection.head) ? selection.head : null;
    const moved = (position: Position, before: string | null, after: string | null): Position | null =>
      after === null ? null : { ...position, offset: before === null ? Math.min(position.offset, after.length)
        : movedOffset(before, after, position.offset, typed?.paragraphId === position.paragraphId ? typed.offset : null) };
    const from = moved(anchor, place.anchorText, anchorText), to = moved(head, place.headText, headText);
    const caret = (endsOf(place)[0] === head ? to : from) ?? from ?? to;
    if (!caret) return null;
    // Selected text is replaced only while it is still the text that was selected.
    const kept = from && to && anchor.paragraphId === head.paragraphId && place.anchorText !== null && anchorText !== null &&
      place.anchorText.slice(Math.min(anchor.offset, head.offset), Math.max(anchor.offset, head.offset)) ===
        anchorText.slice(Math.min(from.offset, to.offset), Math.max(from.offset, to.offset));
    return placeAt(surface, place.scope, kept ? from : caret, kept ? to : caret, null);
  };
  const followWaiting = (surface: Surface): void => {
    for (const item of waiting) item.place &&= followed(surface, item.place);
  };
  const select = (surface: Surface, place: Place): void => {
    if (JSON.stringify(surface.activeScope()) !== JSON.stringify(place.scope)) surface.setActiveScope(place.scope);
    surface.setSelection({ anchor: place.anchor, head: place.head }, { preventScroll: true });
    if (place.cells) surface.setCellSelection(place.cells);
  };
  const paste = async (surface: Surface, plain: string, html: string | null): Promise<boolean> => {
    const target = surface as Surface & { pasteRichPrepared?: (text: string, markup: string | null) => Promise<boolean> };
    return await (typeof target.pasteRichPrepared === 'function' ? target.pasteRichPrepared(plain, html) : target.pasteRich(plain, html)) !== false;
  };

  const insert = async (item: Insertion, plain: string, checked: Promise<string | null>): Promise<void> => {
    let html: string | null = null, unread = false;
    try {
      html = await checked;
      // Load what the content needs before its place is selected, so no other input comes between the two.
      if (html) await host.prepare({ type: 'paste', text: plain, html } as Parameters<InsertionHost['prepare']>[0]);
    } catch { html = null; unread = true; }
    if (!plain && !html) { lost ||= unread; return; }
    // The document can change between the call and the insertion only when a listener edits it; the engine then inserts nothing.
    for (let attempt = 0; attempt < 5; attempt++) {
      while (!host.quiet()) await new Promise<void>(resolve => { setTimeout(resolve, 10); });
      const surface = host.surface();
      if (!surface) return;
      surface.flushPendingInput();
      const here = read(surface);
      // Without its own place, content goes to the caret, and never replaces what is selected now.
      item.place ??= caretAtStart(surface, here);
      const place = item.place, elsewhere = !samePlace(here, place);
      const revision = surface.session.packageRevision();
      inserting = true;
      let landed = false;
      try {
        if (elsewhere) {
          host.silently(() => { select(surface, place); });
          if (host.surface() !== surface) return;
          if (surface.session.packageRevision() !== revision || !samePlace(read(surface), place)) continue;
        }
        landed = await paste(surface, plain, html);
        if (host.surface() !== surface) return;
        if (!landed && surface.session.packageRevision() === revision && html && plain) {
          // A selection change alone can refuse rich content. Reselect the target before trying its text.
          html = null;
          if (!samePlace(read(surface), place)) continue;
          landed = await paste(surface, plain, null);
          if (host.surface() !== surface) return;
        }
        const stopped = read(surface);
        if (!landed && (surface.session.packageRevision() !== revision || !samePlace(stopped, place))) continue;
        // Never undo the previous edit for refused content. An intervening change also
        // protects earlier history from any further undo keys that arrived with this one.
        if (landed && item.undos && surface.session.packageRevision() === revision + 1 && host.quiet()) {
          const steps = revision === item.revision ? item.undos : 1;
          for (let step = 0; step < steps; step++) {
            const before = surface.session.packageRevision();
            surface.undo();
            if (host.surface() !== surface || !host.quiet() || surface.session.packageRevision() !== before + 1) break;
          }
          if (steps === 1 && elsewhere && host.surface() === surface && host.quiet()) select(surface, here);
          return;
        }
        if (landed) shift(surface, item, place, caretAtStart(surface, stopped));
        if (elsewhere) select(surface, landed ? after(surface, here, place, stopped) : here);
      } finally {
        inserting = false;
        // A refused paste made no edit of its own. Account for edits that arrived while notifications were skipped.
        if (!landed && host.surface() === surface && surface.session.packageRevision() !== revision) followWaiting(surface);
      }
      return;
    }
    lost = true;
  };

  /** A place that was read before content went in at `target`, ending at `stopped`. */
  const after = (surface: Surface, place: Place, target: Place, stopped: Place): Place => {
    const [start, end] = endsOf(target);
    const moved = (position: Position): Position => {
      if (position.paragraphId === end.paragraphId && position.offset >= end.offset)
        return { ...stopped.head, offset: stopped.head.offset + position.offset - end.offset };
      return position.paragraphId === start.paragraphId && position.offset >= start.offset ? stopped.head : position;
    };
    return placeAt(surface, place.scope, moved(place.anchor), moved(place.head), place.cells);
  };
  const shift = (surface: Surface, item: Insertion, target: Place, stopped: Place): void => {
    for (const other of waiting) if (other !== item && other.place) {
      if (samePlace(other.place, target)) other.place = stopped;
      // Check the whole interval before taking a fresh snapshot of a different queued selection.
      else if (other.place.cells || !samePosition(other.place.anchor, other.place.head))
        other.place = followed(surface, other.place);
      else other.place = after(surface, other.place, target, stopped);
    }
  };

  return {
    add(plain, html) {
      const surface = host.surface();
      if (!surface) return;
      surface.flushPendingInput();
      const item: Insertion = { place: read(surface), revision: surface.session.packageRevision(), undos: 0 };
      waiting.push(item);
      const previous = last;
      const run = async (): Promise<void> => {
        // Handled here as well, because the content before this one can take longer than the check.
        html.catch(() => undefined);
        await previous;
        try { await insert(item, plain, html); }
        catch { lost = true; }
        finally { waiting.splice(waiting.indexOf(item), 1); }
      };
      const own: Promise<void> = run().finally(() => { if (last === own) last = null; });
      last = own;
    },
    queueHistory(redo: boolean) {
      const item = waiting.at(-1), surface = host.surface();
      if (!item || !surface || (redo && item.undos === 0)) return false;
      // Typing after the paste has its own undo, even while the paste waits.
      surface.flushPendingInput();
      if (host.surface() !== surface || waiting.at(-1) !== item || surface.session.packageRevision() !== item.revision) return false;
      item.undos += redo ? -1 : 1;
      return true;
    },
    keepSelected() {
      const surface = host.surface();
      if (!surface || surface.activeScope().kind !== 'body') return;
      surface.flushPendingInput();
      const place = read(surface);
      if (!place.cells && samePosition(place.anchor, place.head)) return;
      const [, end] = endsOf(place);
      surface.setSelection({ anchor: end, head: { ...end } }, { preventScroll: true });
    },
    documentChanged() {
      if (inserting || !waiting.length) return;
      const surface = host.surface();
      if (surface) followWaiting(surface);
    },
    pending: () => last,
    inserting: () => inserting,
    takeLost() { const value = lost; lost = false; return value; },
  };
}
