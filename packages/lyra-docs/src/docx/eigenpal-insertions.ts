import type { DocxEditorInstance } from '@docx-editor.dev/core';
import type { DocxEngineModule } from './engine-loader.js';

type Surface = NonNullable<DocxEditorInstance['surface']>;
type State = ReturnType<Surface['state']>;
type Position = State['selection']['anchor'];
type Part = ReturnType<Surface['session']['part']>;

/** Where content goes, with the text that its offsets count in. */
interface Place {
  readonly scope: ReturnType<Surface['activeScope']>;
  readonly anchor: Position;
  readonly head: Position;
  readonly cells: State['cellSelection'];
  readonly anchorText: string | null;
  readonly headText: string | null;
}
interface Insertion { place: Place | null }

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

/** The offset in `after` of a position in `before`. A position inside replaced text moves to its start. */
function movedOffset(before: string, after: string, offset: number): number {
  const shared = Math.min(before.length, after.length);
  let start = 0;
  while (start < shared && before[start] === after[start]) start++;
  if (offset <= start) return offset;
  let end = 0;
  while (end < shared - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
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
  const read = (surface: Surface): Place => {
    const { selection: { anchor, head }, cellSelection: cells } = surface.state();
    return { scope: surface.activeScope(), anchor: { ...anchor }, head: { ...head }, cells,
      anchorText: textOf(surface, anchor.paragraphId), headText: textOf(surface, head.paragraphId) };
  };
  /** The place after an edit, or null when its paragraphs are gone. */
  const followed = (surface: Surface, place: Place): Place | null => {
    if (JSON.stringify(surface.activeScope()) !== JSON.stringify(place.scope)) return place;
    const { anchor, head } = place, anchorText = textOf(surface, anchor.paragraphId), headText = textOf(surface, head.paragraphId);
    if (anchorText === place.anchorText && headText === place.headText) return place;
    const moved = (position: Position, before: string | null, after: string | null): Position | null =>
      after === null ? null : { ...position, offset: before === null ? Math.min(position.offset, after.length) : movedOffset(before, after, position.offset) };
    const from = moved(anchor, place.anchorText, anchorText), to = moved(head, place.headText, headText);
    const at = from ?? to;
    if (!at) return null;
    // Selected text is replaced only while it is still the text that was selected.
    const kept = from && to && anchor.paragraphId === head.paragraphId && place.anchorText !== null && anchorText !== null &&
      place.anchorText.slice(Math.min(anchor.offset, head.offset), Math.max(anchor.offset, head.offset)) ===
        anchorText.slice(Math.min(from.offset, to.offset), Math.max(from.offset, to.offset));
    const caret = from && to && anchor.paragraphId === head.paragraphId && to.offset < from.offset ? to : at;
    return { ...place, anchor: kept ? from : caret, head: kept ? to : caret, cells: null, anchorText: kept || caret === from ? anchorText : headText,
      headText: kept || caret === to || anchor.paragraphId === head.paragraphId ? headText : anchorText };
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
      const here = read(surface), place = item.place ?? here, elsewhere = !samePlace(here, place);
      const revision = surface.session.packageRevision();
      inserting = true;
      let landed: boolean, stopped: Place;
      try {
        if (elsewhere) host.silently(() => { select(surface, place); });
        landed = await paste(surface, plain, html);
        if (host.surface() !== surface) return;
        const untouched = surface.session.packageRevision() === revision;
        // The engine refuses formatted content in some places that take its text.
        if (!landed && untouched && html && plain) landed = await paste(surface, plain, null);
        if (host.surface() !== surface) return;
        stopped = read(surface);
        if (!landed && surface.session.packageRevision() !== revision) continue;
        if (landed) shift(surface, item, place, stopped);
        if (elsewhere) select(surface, landed ? after(surface, here, place, stopped) : here);
      } finally { inserting = false; }
      return;
    }
    lost = true;
  };

  /** A place that was read before content went in at `target`, ending at `stopped`. */
  const after = (surface: Surface, place: Place, target: Place, stopped: Place): Place => {
    const single = target.anchor.paragraphId === target.head.paragraphId;
    const [start, end] = single && target.head.offset < target.anchor.offset ? [target.head, target.anchor] : [target.anchor, target.head];
    const moved = (position: Position): Position => {
      if (position.paragraphId === end.paragraphId && position.offset >= end.offset)
        return { ...stopped.head, offset: stopped.head.offset + position.offset - end.offset };
      return position.paragraphId === start.paragraphId && position.offset >= start.offset ? stopped.head : position;
    };
    const anchor = moved(place.anchor), head = moved(place.head);
    return { ...place, anchor, head, anchorText: textOf(surface, anchor.paragraphId), headText: textOf(surface, head.paragraphId) };
  };
  const shift = (surface: Surface, item: Insertion, target: Place, stopped: Place): void => {
    for (const other of waiting) if (other !== item && other.place)
      other.place = samePlace(other.place, target) ? stopped : after(surface, other.place, target, stopped);
  };

  return {
    add(plain, html) {
      const surface = host.surface();
      if (!surface) return;
      surface.flushPendingInput();
      const item: Insertion = { place: read(surface) };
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
    documentChanged() {
      if (inserting || !waiting.length) return;
      const surface = host.surface();
      if (surface) for (const item of waiting) item.place &&= followed(surface, item.place);
    },
    pending: () => last,
    inserting: () => inserting,
    takeLost() { const value = lost; lost = false; return value; },
  };
}
