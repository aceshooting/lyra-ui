import { BinaryFormatError, BinaryReader, BinaryWorkBudget } from '../../../internal/binary-reader.js';
import { parseCfbf, readRootStream } from '../../../internal/cfbf.js';
import {
  officeRecordAt,
  officeRecords,
  isStoredPicture,
  OFFICE_ART_FBSE,
  pictureOrNull,
  readFileBlock,
  type OfficeRecord,
  type OfficePicture,
  type StoredPicture,
} from '../../../internal/office-art.js';
import { readPptParagraphs, type PptParagraph } from './ppt-text-style.js';

type PptTextKind = 'title' | 'body' | 'other';

/** Position as fractions of the slide. */
interface PptBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PptShape {
  readonly box: PptBox;
  readonly text?: { readonly kind: PptTextKind; readonly size: number; readonly paragraphs: readonly PptParagraph[] };
  readonly picture?: OfficePicture;
}

export interface PptDeck {
  /** Slide size in points. */
  readonly width: number;
  readonly height: number;
  readonly slides: readonly (readonly PptShape[])[];
  /** Pictures on the slides that must be drawn before they can be shown. */
  readonly storedPictures: readonly StoredPicture[];
}

const DUAL_STORAGE = 'PP97_DUALSTORAGE';
const CURRENT_USER = 0x0ff6;
const USER_EDIT = 0x0ff5;
const PERSIST_DIRECTORY = 0x1772;
const DOCUMENT = 0x03e8;
const DOCUMENT_ATOM = 0x03e9;
const DRAWING_GROUP = 0x040b;
const SLIDE = 0x03ee;
const DRAWING = 0x040c;
const SLIDE_LIST = 0x0ff0;
const SLIDE_PERSIST = 0x03f3;
const TEXT_HEADER = 0x0f9f;
const TEXT_CHARS = 0x0fa0;
const TEXT_BYTES = 0x0fa8;
const TEXT_STYLE = 0x0fa1;
const OUTLINE_REFERENCE = 0x0f9e;
const ART_GROUP_STORE = 0xf000;
const ART_PICTURE_STORE = 0xf001;
const ART_DRAWING = 0xf002;
const ART_GROUP = 0xf003;
const ART_SHAPE = 0xf004;
const ART_GROUP_FRAME = 0xf009;
const ART_SHAPE_FLAGS = 0xf00a;
const ART_PROPERTIES = 0xf00b;
const ART_TEXT_BOX = 0xf00d;
const ART_CHILD_ANCHOR = 0xf00f;
const ART_CLIENT_ANCHOR = 0xf010;

const PLAIN_TOKEN = 0xe391c05f;
const SHAPE_DELETED = 0x08;
const PICTURE_PROPERTY = 0x0104;
/** Slide coordinates are 1/576 inch, so eight to a point. */
const UNITS_PER_POINT = 8;
const MAX_SLIDE_UNITS = 100_000;

const MAX_RECORDS = 500_000;
const MAX_EDITS = 4_096;
const MAX_PERSIST_ENTRIES = 100_000;
const MAX_SLIDES = 2_000;
const MAX_SLIDE_SHAPES = 2_000;
const MAX_SHAPES = 50_000;
const MAX_GROUP_DEPTH = 32;
const MAX_CHARACTERS = 2_000_000;
const MAX_RUNS = 200_000;
const MAX_PICTURES = 2_000;
/** Entries can name the same stored bytes, and each one becomes its own image. */
const MAX_PICTURE_BYTES = 40 * 1024 * 1024;
/** A slide shows all its pictures at once, so repeats count. */
export const MAX_SLIDE_PICTURE_BYTES = 40 * 1024 * 1024;

function pictureByteCost(picture: OfficePicture): number {
  return isStoredPicture(picture) ? Math.max(picture.bytes.length, picture.size) : picture.bytes.length;
}

const TITLE_BOX: PptBox = { x: 0.05, y: 0.04, width: 0.9, height: 0.17 };
const BODY_BOX: PptBox = { x: 0.05, y: 0.23, width: 0.9, height: 0.7 };

const byteText = new TextDecoder('windows-1252');
const wideText = new TextDecoder('utf-16le', { ignoreBOM: true });

/** Kind and default point size per text-header type. */
const TEXT_TYPES: Readonly<Record<number, readonly [PptTextKind, number]>> = {
  0: ['title', 44], 1: ['body', 32], 5: ['body', 32], 6: ['title', 44], 7: ['body', 28], 8: ['body', 24],
};

interface TextParts {
  type: number;
  text: string;
  style: BinaryReader | null;
}

interface SlideEntry {
  readonly persist: number;
  readonly texts: TextParts[];
}

/** Maps a group's coordinates onto the slide. */
interface GroupTransform {
  readonly scaleX: number;
  readonly scaleY: number;
  readonly x: number;
  readonly y: number;
}

const IDENTITY: GroupTransform = { scaleX: 1, scaleY: 1, x: 0, y: 0 };

interface Rect { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

class PptReader {
  private readonly records = new BinaryWorkBudget(MAX_RECORDS, 'The presentation contains too many records.');
  private readonly shapeBudget = new BinaryWorkBudget(MAX_SHAPES, 'The presentation contains too many shapes.');
  private readonly characters = new BinaryWorkBudget(MAX_CHARACTERS, 'The presentation contains too much text.');
  private readonly runs = new BinaryWorkBudget(MAX_RUNS, 'The presentation contains too many text runs.');
  private readonly pictureBytes = new BinaryWorkBudget(MAX_PICTURE_BYTES, 'The presentation pictures are too large.');
  private readonly offsets = new Map<number, number>();
  private blocks: readonly OfficeRecord[] = [];
  private readonly pictures = new Map<number, OfficePicture | null>();
  private width = 0;
  private height = 0;

  constructor(private readonly source: BinaryReader, private readonly pictureStream: BinaryReader | null) {}

  private children(record: OfficeRecord): OfficeRecord[] {
    return officeRecords(this.source, record.start, record.end, this.records);
  }

  private child(record: OfficeRecord, type: number): OfficeRecord | undefined {
    return this.children(record).find((candidate) => candidate.type === type);
  }

  /** Follows the edits from the newest back; each lies before the previous one. */
  private readEdits(newest: number): number {
    const edits = new BinaryWorkBudget(MAX_EDITS, 'The presentation was saved in too many steps.');
    const entries = new BinaryWorkBudget(MAX_PERSIST_ENTRIES, 'The presentation contains too many objects.');
    let documentId = 0;
    let offset = newest;
    while (true) {
      edits.spend();
      const edit = officeRecordAt(this.source, offset);
      if (edit.type !== USER_EDIT || edit.end - edit.start < 28) throw new BinaryFormatError('A presentation edit is malformed.');
      if (edit.end - edit.start >= 32 && this.source.u32(edit.start + 28) !== 0) {
        throw new BinaryFormatError('The presentation is encrypted.');
      }
      if (offset === newest) documentId = this.source.u32(edit.start + 16);
      this.readDirectory(this.source.u32(edit.start + 12), entries);
      const previous = this.source.u32(edit.start + 8);
      if (previous === 0) return documentId;
      if (previous >= offset) throw new BinaryFormatError('The presentation edits form a loop.');
      offset = previous;
    }
  }

  private readDirectory(at: number, entries: BinaryWorkBudget): void {
    const directory = officeRecordAt(this.source, at);
    if (directory.type !== PERSIST_DIRECTORY) throw new BinaryFormatError('The presentation directory is malformed.');
    const reader = this.source.sub(directory.start, directory.end - directory.start);
    let offset = 0;
    while (reader.has(offset, 4)) {
      const head = reader.u32(offset);
      const first = head & 0xfffff;
      const count = head >>> 20;
      entries.spend(count + 1);
      for (let index = 0; index < count; index += 1) {
        const target = reader.u32(offset + 4 + index * 4);
        // The newest edit is read first and wins.
        if (!this.offsets.has(first + index)) this.offsets.set(first + index, target);
      }
      offset += 4 + count * 4;
    }
  }

  private persisted(id: number, type: number): OfficeRecord {
    const offset = this.offsets.get(id);
    const record = offset === undefined ? undefined : officeRecordAt(this.source, offset);
    if (record?.type !== type) throw new BinaryFormatError('The presentation refers to a missing object.');
    return record;
  }

  read(newestEdit: number): PptDeck {
    const document = this.persisted(this.readEdits(newestEdit), DOCUMENT);
    const parts = this.children(document);
    const settings = parts.find((part) => part.type === DOCUMENT_ATOM);
    if (!settings) throw new BinaryFormatError('The presentation has no document settings.');
    const size = this.source.sub(settings.start, settings.end - settings.start);
    this.width = size.i32(0);
    this.height = size.i32(4);
    if (!(this.width > 0 && this.height > 0 && this.width <= MAX_SLIDE_UNITS && this.height <= MAX_SLIDE_UNITS)) {
      throw new BinaryFormatError('The presentation has an invalid slide size.');
    }
    const group = parts.find((part) => part.type === DRAWING_GROUP);
    const store = group && this.child(group, ART_GROUP_STORE);
    const pictures = store && this.child(store, ART_PICTURE_STORE);
    if (pictures) this.blocks = this.children(pictures);
    const list = parts.find((part) => part.type === SLIDE_LIST && part.instance === 0);
    const entries = list ? this.readSlideList(list) : [];
    return {
      width: this.width / UNITS_PER_POINT,
      height: this.height / UNITS_PER_POINT,
      slides: entries.map((entry) => this.readSlide(entry)),
      storedPictures: [...this.pictures.values()].filter(isStoredPicture),
    };
  }

  private readSlideList(list: OfficeRecord): SlideEntry[] {
    const slideBudget = new BinaryWorkBudget(MAX_SLIDES, 'The presentation contains too many slides.');
    const seenPersists = new Set<number>();
    const entries: SlideEntry[] = [];
    let group: OfficeRecord[] = [];
    const finish = (): void => {
      entries[entries.length - 1]?.texts.push(...this.readTexts(group));
      group = [];
    };
    for (const record of this.children(list)) {
      if (record.type !== SLIDE_PERSIST) {
        group.push(record);
        continue;
      }
      finish();
      slideBudget.spend();
      const persist = this.source.u32(record.start);
      if (seenPersists.has(persist)) throw new BinaryFormatError('The presentation repeats a slide reference.');
      seenPersists.add(persist);
      entries.push({ persist, texts: [] });
    }
    finish();
    return entries;
  }

  /** Groups text records: a header, then its characters and their style. */
  private readTexts(records: readonly OfficeRecord[]): TextParts[] {
    const texts: TextParts[] = [];
    for (const record of records) {
      const length = record.end - record.start;
      if (record.type === TEXT_HEADER) {
        texts.push({ type: this.source.u32(record.start), text: '', style: null });
        continue;
      }
      const current = texts[texts.length - 1];
      if (!current) continue;
      if (record.type === TEXT_CHARS || record.type === TEXT_BYTES) {
        this.characters.spend(length);
        current.text = record.type === TEXT_BYTES
          ? byteText.decode(this.source.slice(record.start, length))
          : wideText.decode(this.source.slice(record.start, length - (length % 2)));
      } else if (record.type === TEXT_STYLE) {
        current.style = this.source.sub(record.start, length);
      }
    }
    return texts;
  }

  private pictureAt(index: number): OfficePicture | null {
    const block = this.blocks[index - 1];
    if (block?.type !== OFFICE_ART_FBSE) return null;
    let picture = this.pictures.get(index);
    if (picture === undefined) {
      if (this.pictures.size >= MAX_PICTURES) return null;
      picture = pictureOrNull(() => readFileBlock(this.source, block, this.pictureStream));
      if (picture) this.pictureBytes.spend(pictureByteCost(picture));
      this.pictures.set(index, picture);
    }
    return picture;
  }

  private readSlide(entry: SlideEntry): PptShape[] {
    const slide = this.persisted(entry.persist, SLIDE);
    const shapes: PptShape[] = [];
    const shown = new Set<TextParts>();
    const slideShapes = new BinaryWorkBudget(MAX_SLIDE_SHAPES, 'A presentation slide contains too many shapes.');
    const pictureBytes = new BinaryWorkBudget(MAX_SLIDE_PICTURE_BYTES, 'The pictures of a presentation slide are too large.');
    const drawing = this.child(slide, DRAWING);
    const art = drawing && this.child(drawing, ART_DRAWING);
    const root = art && this.child(art, ART_GROUP);
    // Shapes in drawing order; a group's members replace it on the stack.
    const stack: { record: OfficeRecord; transform: GroupTransform; depth: number }[] = root
      ? [{ record: root, transform: IDENTITY, depth: 0 }]
      : [];
    const spendShape = (): void => {
      slideShapes.spend();
      this.shapeBudget.spend();
    };
    while (stack.length > 0) {
      const { record, transform, depth } = stack.pop()!;
      if (record.type === ART_GROUP) {
        if (depth >= MAX_GROUP_DEPTH) throw new BinaryFormatError('Presentation shapes are nested too deeply.');
        const members = this.children(record);
        // The first member describes the group itself; the outermost one only wraps the slide.
        const inner = depth === 0 ? IDENTITY : this.groupTransform(members[0], transform);
        for (let index = members.length - 1; index > 0; index -= 1) {
          stack.push({ record: members[index]!, transform: inner, depth: depth + 1 });
        }
        continue;
      }
      if (record.type !== ART_SHAPE) continue;
      const before = shapes.length;
      this.readShape(record, transform, entry.texts, shown, pictureBytes, shapes, spendShape);
      if (shapes.length === before) spendShape();
    }
    // Outline text no shape refers to still belongs to the slide.
    for (const text of entry.texts) {
      if (!shown.has(text)) this.appendTextShape(text, null, shapes, spendShape);
    }
    return shapes;
  }

  /** A shape's rectangle on the slide: top-level anchors are absolute, group members' are relative. */
  private anchor(parts: readonly OfficeRecord[], transform: GroupTransform): Rect | null {
    const client = parts.find((part) => part.type === ART_CLIENT_ANCHOR);
    if (client) {
      const reader = this.source.sub(client.start, client.end - client.start);
      const wide = reader.length >= 16;
      const at = (index: number): number => wide ? reader.i32(index * 4) : reader.i16(index * 2);
      return { top: at(0), left: at(1), right: at(2), bottom: at(3) };
    }
    const child = parts.find((part) => part.type === ART_CHILD_ANCHOR);
    if (!child) return null;
    const reader = this.source.sub(child.start, child.end - child.start);
    return {
      left: reader.i32(0) * transform.scaleX + transform.x,
      top: reader.i32(4) * transform.scaleY + transform.y,
      right: reader.i32(8) * transform.scaleX + transform.x,
      bottom: reader.i32(12) * transform.scaleY + transform.y,
    };
  }

  private groupTransform(shape: OfficeRecord | undefined, outer: GroupTransform): GroupTransform {
    if (shape?.type !== ART_SHAPE) throw new BinaryFormatError('A presentation group is malformed.');
    const parts = this.children(shape);
    const frame = parts.find((part) => part.type === ART_GROUP_FRAME);
    const rect = this.anchor(parts, outer);
    if (!frame || !rect) return outer;
    const reader = this.source.sub(frame.start, frame.end - frame.start);
    const left = reader.i32(0);
    const top = reader.i32(4);
    const width = reader.i32(8) - left;
    const height = reader.i32(12) - top;
    const scaleX = width === 0 ? 0 : (rect.right - rect.left) / width;
    const scaleY = height === 0 ? 0 : (rect.bottom - rect.top) / height;
    const x = rect.left - left * scaleX;
    const y = rect.top - top * scaleY;
    if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY) || !Number.isFinite(x) || !Number.isFinite(y)) {
      return outer;
    }
    return { scaleX, scaleY, x, y };
  }

  private box(rect: Rect): PptBox {
    const fraction = (value: number, size: number): number =>
      Number.isFinite(value) ? Math.min(10, Math.max(-10, value / size)) : 0;
    const left = Number.isFinite(rect.left) ? rect.left : 0;
    const top = Number.isFinite(rect.top) ? rect.top : 0;
    const right = Number.isFinite(rect.right) ? rect.right : left;
    const bottom = Number.isFinite(rect.bottom) ? rect.bottom : top;
    return {
      x: fraction(Math.min(left, right), this.width),
      y: fraction(Math.min(top, bottom), this.height),
      width: fraction(Math.abs(right - left), this.width),
      height: fraction(Math.abs(bottom - top), this.height),
    };
  }

  private readShape(
    record: OfficeRecord,
    transform: GroupTransform,
    outline: readonly TextParts[],
    shown: Set<TextParts>,
    pictureBytes: BinaryWorkBudget,
    shapes: PptShape[],
    spendShape: () => void,
  ): void {
    const parts = this.children(record);
    const flags = parts.find((part) => part.type === ART_SHAPE_FLAGS);
    if (flags && this.source.u32(flags.start + 4) & SHAPE_DELETED) return;
    const rect = this.anchor(parts, transform);
    const box = rect && this.box(rect);
    const picture = this.shapePicture(parts);
    if (picture && box) {
      pictureBytes.spend(pictureByteCost(picture));
      spendShape();
      shapes.push({ box, picture });
    }
    const textBox = parts.find((part) => part.type === ART_TEXT_BOX);
    if (!textBox) return;
    const records = this.children(textBox);
    const reference = records.find((part) => part.type === OUTLINE_REFERENCE);
    const texts = reference
      ? [outline[this.source.u32(reference.start)]].filter((text) => text !== undefined)
      : this.readTexts(records);
    for (const text of texts) {
      // A repeated reference would multiply one text across thousands of shapes.
      if (shown.has(text)) continue;
      shown.add(text);
      this.appendTextShape(text, box, shapes, spendShape);
    }
  }

  private shapePicture(parts: readonly OfficeRecord[]): OfficePicture | null {
    for (const part of parts) {
      if (part.type !== ART_PROPERTIES) continue;
      const reader = this.source.sub(part.start, part.end - part.start);
      for (let index = 0; index < part.instance; index += 1) {
        // The low 14 bits name the property; the next marks a picture-store index.
        const property = reader.u16(index * 6);
        if ((property & 0x3fff) === PICTURE_PROPERTY && property & 0x4000) return this.pictureAt(reader.u32(index * 6 + 2));
      }
    }
    return null;
  }

  private appendTextShape(parts: TextParts, box: PptBox | null, shapes: PptShape[], spendShape: () => void): void {
    if (!parts.text.trim()) return;
    spendShape();
    const [kind, size] = TEXT_TYPES[parts.type] ?? ['other', 18];
    shapes.push({
      box: box ?? (kind === 'title' ? TITLE_BOX : BODY_BOX),
      text: { kind, size, paragraphs: readPptParagraphs(parts.text, parts.style, this.runs) },
    });
  }
}

/**
 * Reads a PowerPoint 97 to 2003 binary presentation: each slide's text boxes and pictures at
 * their position, with basic text formatting. Master artwork, fills, lines, charts, embedded objects,
 * notes and animation are left out. Encrypted and older files throw.
 */
export function parsePpt(buffer: ArrayBuffer): PptDeck {
  const archive = parseCfbf(buffer, 'PowerPoint');
  // A file saved for PowerPoint 95 and 97 at once keeps the newer presentation in its own storage.
  const storage = archive.listChildren(0).find((child) => child.objectType === 1 && child.name === DUAL_STORAGE)?.id ?? 0;
  const user = readRootStream(archive, 'Current User', storage);
  const document = readRootStream(archive, 'PowerPoint Document', storage);
  if (!user || !document) throw new BinaryFormatError('The compound file holds no presentation.');
  const current = new BinaryReader(user);
  // Older versions store only the author's name here.
  if (current.u16(2) !== CURRENT_USER) throw new BinaryFormatError('The presentation version is not supported.');
  const atom = officeRecordAt(current, 0);
  if (current.u32(atom.start + 4) !== PLAIN_TOKEN) throw new BinaryFormatError('The presentation is encrypted or not supported.');
  const pictures = readRootStream(archive, 'Pictures', storage);
  return new PptReader(new BinaryReader(document), pictures ? new BinaryReader(pictures) : null)
    .read(current.u32(atom.start + 8));
}
