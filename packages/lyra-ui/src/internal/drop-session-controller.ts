import type { ReactiveController, ReactiveControllerHost } from 'lit';

/** Drag-session preview/outcome state. `'default'` is the resting state; `'accept'`/`'reject'`
 *  preview what a drop would do, driven by {@link DropSessionCallbacks.previewRejects}. */
export type DropSessionState = 'default' | 'accept' | 'reject';

export interface DropSessionHost extends ReactiveControllerHost {
  readonly isConnected: boolean;
}

export interface DropSessionCallbacks {
  /** Whether the host currently refuses drag/drop input (own or fieldset-cascaded disabled). */
  isDisabled(): boolean;
  /** Whether a disabled `fileDragsOnly` host still keeps a dropped file from opening in the page. */
  blocksWhileDisabled?(): boolean;
  /** Preview classification for a dragenter/dragover payload: item-shaped values exposing only
   *  `.kind`/`.type` (never real `File` data -- sizes and names aren't available pre-drop). Return
   *  `true` to preview the session as a reject. */
  previewRejects(items: readonly DataTransferItem[]): boolean;
  /** Invoked every time this controller sets `state` (including a same-value reset) -- never
   *  coalesced or deduplicated. */
  onStateChange(): void;
}

export interface DropSessionOptions {
  /** When `true`, the controller claims a drag (suppresses its browser default, previews it, and
   *  intakes its drop) only while the host is enabled and the drag carries files. A text or link
   *  drag, and every drag over a disabled host, keeps its native behavior, so editable content
   *  inside a large drop region still accepts ordinary drops. Defaults to `false`: every drag's
   *  default is suppressed, even while disabled, as a compact file control expects. */
  readonly fileDragsOnly?: boolean;
}

/** Whether a drag payload carries files: a `'Files'` entry in `types` (readable during
 *  dragenter/dragover), or a `kind === 'file'` item for a payload that exposes only `items`. */
function dragCarriesFiles(dataTransfer: DataTransfer | null | undefined): boolean {
  if (!dataTransfer) return false;
  const types = dataTransfer.types as readonly string[] | undefined;
  if (types && Array.prototype.includes.call(types, 'Files')) return true;
  const items = dataTransfer.items as DataTransferItemList | undefined;
  if (!items) return false;
  for (let index = 0; index < items.length; index++) {
    if (items[index]?.kind === 'file') return true;
  }
  return false;
}

const MAX_DROPPED_FOLDER_ENTRIES = 10_000;

/** `/`-separated path of each file read out of a dropped folder, relative to the drop root (so it
 *  starts with the dropped folder's own name), keyed by the `File` the traversal produced. A weak
 *  map: every traversal reads fresh `File` objects, so entries never leak across drops and vanish
 *  with the file. */
const droppedRelativePaths = new WeakMap<File, string>();

/** The path of `file` relative to the drop root, in the native directory picker's
 *  `webkitRelativePath` shape (`folder/sub/name.ext`), when a folder-drop traversal produced it;
 *  otherwise the file's own `webkitRelativePath`, which is `''` for a loose file. */
export function fileRelativePath(file: File): string {
  const dropped = droppedRelativePaths.get(file);
  if (dropped !== undefined) return dropped;
  const native = (file as File & { webkitRelativePath?: unknown }).webkitRelativePath;
  return typeof native === 'string' ? native : '';
}

export type DroppedFolderReadResult =
  | { status: 'complete'; files: File[] }
  | { status: 'cancelled' }
  | { status: 'limit'; name: string }
  | { status: 'error'; name: string };

export interface DropSessionBeginResult {
  /** Cancellation token for this drop; pass to {@link DropSessionController.readFolders} and
   *  {@link DropSessionController.isCurrent}. */
  readonly token: number;
  /** Files already available synchronously from `DataTransfer.files`, without those that stand for a folder. */
  readonly files: File[];
  /** Top-level directory entries found among `DataTransfer.items`, needing an async walk. */
  readonly folders: FileSystemEntry[];
  /** `true` when the dropped item count exceeded the traversal budget before any entry was read. */
  readonly overLimit: boolean;
}

type DroppedFileReadResult =
  | { status: 'complete'; file: File }
  | { status: 'cancelled' }
  | { status: 'error' };
type DroppedDirectoryBatchResult =
  | { status: 'complete'; entries: FileSystemEntry[] }
  | { status: 'cancelled' }
  | { status: 'error' };

/** A realm whose `File` constructor can vouch for a value: a window, or `globalThis`. */
export type FileRealm = object | null | undefined;

function hasFileShape(value: object): boolean {
  const candidate = value as Partial<File>;
  return typeof candidate.name === 'string'
    && typeof candidate.size === 'number'
    && typeof candidate.type === 'string'
    && typeof candidate.slice === 'function';
}

/** Whether one realm's `File` constructor recognizes `value` as its own file. */
function isFileOfRealm(value: object, realm: FileRealm): boolean {
  const FileCtor: unknown = realm ? (realm as { readonly File?: unknown }).File : undefined;
  if (typeof FileCtor !== 'function') return false;
  const prototype: unknown = (FileCtor as { prototype?: unknown }).prototype;
  if (prototype === null || typeof prototype !== 'object') return false;
  const nameGetter = Object.getOwnPropertyDescriptor(prototype, 'name')?.get;
  if (nameGetter) {
    // A platform File: its brand-checking getter accepts genuine files from every realm and
    // throws for anything merely shaped or prototyped like one.
    nameGetter.call(value);
    return Object.prototype.toString.call(value) === '[object File]'
      && typeof (value as Partial<File>).lastModified === 'number'
      && hasFileShape(value);
  }
  // A DOM implementation without brand-checking accessors (a test environment's File keeps its
  // fields on the instance): that realm's own constructor is the authority.
  return value instanceof (FileCtor as abstract new (...args: never[]) => unknown) && hasFileShape(value);
}

/**
 * Whether `value` is a `File` its environment's file APIs accept: a genuine platform file from any
 * realm, or an instance of `realm`'s or the global realm's `File` where that implementation has no
 * brand check. Shaped plain objects and spoofed `toStringTag`s are rejected.
 */
export function isFileValue(value: unknown, realm?: FileRealm): value is File {
  if (value === null || typeof value !== 'object') return false;
  for (const candidate of realm && realm !== globalThis ? [realm, globalThis] : [globalThis]) {
    try {
      if (isFileOfRealm(value, candidate)) return true;
    } catch {
      /* Not a file of this realm. */
    }
  }
  return false;
}

/**
 * A looser, read-only test for code that only reads file metadata: a {@link isFileValue} file, or a
 * well-formed file-like object (string `name` and `type`, number `size`, a `slice` method and an
 * `arrayBuffer` or `stream` method) such as a substitute `File` from a test environment. Never use
 * it to admit a value into a form value, an object URL or any other platform file API.
 */
export function isFileLike(value: unknown, realm?: FileRealm): value is File {
  if (isFileValue(value, realm)) return true;
  if (value === null || typeof value !== 'object') return false;
  try {
    const candidate = value as Partial<File>;
    return hasFileShape(value)
      && (typeof candidate.arrayBuffer === 'function' || typeof candidate.stream === 'function');
  } catch {
    return false;
  }
}

/** Leaves out the typeless file that stands for each dropped folder. The file an item returns settles it
 *  where the list holds that same object. Otherwise the order tells a folder from a loose file of the same
 *  name. Where the two lists do not match, one empty file of that name goes. Without an empty one, a file of
 *  any size goes when there are more files than items, for a folder has a size on some systems, unless it
 *  can be a loose file. */
function withoutFolderFiles(
  files: File[], list: FileList | undefined, folders: readonly FileSystemEntry[], indexes: readonly number[],
  folderItems: readonly DataTransferItem[], looseItems: readonly DataTransferItem[], fileItems: number,
): File[] {
  if (folders.length === 0) return files;
  const listed = new Set(files);
  const known = folderItems.map((item) => item.getAsFile?.());
  const loose = new Set(looseItems.map((item) => item.getAsFile?.()));
  const standIns = new Set(known.filter((file): file is File => file != null && listed.has(file)));
  const moreFiles = (list?.length ?? 0) > fileItems;
  const canStandFor = (name: string, file: File | undefined): file is File => file?.name === name && !file.type && !loose.has(file);
  // Files of a name beyond the folders of that name are loose ones, and nothing tells which they are.
  const names = folders.map((folder) => folder.name);
  const surplus = new Map<string, number>();
  for (const name of names) surplus.set(name, (surplus.get(name) ?? 0) - 1);
  for (const file of files) if (canStandFor(file.name, file)) surplus.set(file.name, (surplus.get(file.name) ?? 0) + 1);
  names.forEach((name, index) => {
    const own = known[index];
    if (own && standIns.has(own)) return;
    const matches = (file: File | undefined): file is File => canStandFor(name, file) && !standIns.has(file);
    const placed = list?.length === fileItems ? list[indexes[index]!] : undefined;
    const standIn = matches(placed) ? placed : files.find((file) => file.size === 0 && matches(file)) ?? (moreFiles && surplus.get(name)! <= 0 ? files.find(matches) : undefined);
    if (standIn) standIns.add(standIn);
  });
  return files.filter((file) => !standIns.has(file));
}

/** Drops an enclosing drop target must not process a second time (including disabled suppressions). */
const claimedDrops = new WeakSet<Event>();

/**
 * Owns one drag-and-drop region's nested-depth tracking, accept/reject preview state, and legacy
 * File System API folder traversal -- extracted from `lr-file-input`'s original implementation so
 * `lr-drop-zone` shares the exact mechanics rather than reimplementing them, and so `lr-file-input`
 * itself now composes this controller instead of owning the drag-session state twice.
 *
 * Deliberately host-agnostic about *classification*: what makes a dropped file acceptable (an
 * `accept` pattern, a size/count/total-size limit) differs per host property set, so `isAllowed`/
 * `classify`-shaped decisions stay owned by the component using this controller. This controller
 * only tracks the session and harvests raw dropped files/folder entries.
 *
 * Its declaration is retained because file-intake helpers accept this controller.
 */
export class DropSessionController implements ReactiveController {
  private counter = 0;
  private token = 0;
  private sessionState: DropSessionState = 'default';

  constructor(
    private readonly host: DropSessionHost,
    private readonly callbacks: DropSessionCallbacks,
    private readonly options: DropSessionOptions = {},
  ) {
    host.addController(this);
  }

  /** Whether this drag is one the controller acts on. Without `fileDragsOnly`, every drag (and its
   *  browser default) is claimed; with it, only a file drag over a host that is enabled or blocks. */
  private claims(e: DragEvent): boolean {
    if (!this.options.fileDragsOnly) return true;
    return (!this.callbacks.isDisabled() || this.callbacks.blocksWhileDisabled?.() === true) && dragCarriesFiles(e.dataTransfer);
  }

  /** Current preview/outcome state. */
  get state(): DropSessionState {
    return this.sessionState;
  }

  /** `true` whenever `state` isn't `'default'`. */
  get dragging(): boolean {
    return this.sessionState !== 'default';
  }

  hostDisconnected(): void {
    this.reset();
  }

  /** Ends the session (resets the nested-depth counter to `0` and `state` to `'default'`) and
   *  bumps the cancellation token, so any folder read already in flight resolves as stale. Always
   *  invokes {@link DropSessionCallbacks.onStateChange}, even if `state` was already `'default'` --
   *  callers that reset unconditionally on every drop/disable rely on that. */
  reset(): void {
    this.token++;
    this.counter = 0;
    this.sessionState = 'default';
    this.callbacks.onStateChange();
  }

  /** Suppresses the browser default; a disabled host also shows that it takes no drop. */
  private suppress(e: DragEvent): void {
    e.preventDefault();
    if (this.callbacks.isDisabled() && e.dataTransfer) e.dataTransfer.dropEffect = 'none';
  }

  onDragEnter = (e: DragEvent): void => {
    if (!this.claims(e)) return;
    this.suppress(e);
    if (this.callbacks.isDisabled()) return;
    this.counter++;
    const items: DataTransferItem[] = [];
    const rawItems = e.dataTransfer?.items;
    const itemCount = Math.min(rawItems?.length ?? 0, MAX_DROPPED_FOLDER_ENTRIES + 1);
    for (let index = 0; index < itemCount; index++) {
      const item = rawItems?.[index];
      if (item?.kind === 'file') items.push(item);
    }
    this.sessionState = items.length
      ? (this.callbacks.previewRejects(items) ? 'reject' : 'accept')
      : 'default';
    this.callbacks.onStateChange();
  };

  onDragOver = (e: DragEvent): void => {
    // Without `fileDragsOnly`, always suppress the browser's default drop action (e.g. navigating
    // the whole page to the dropped file), even while disabled -- only classification/emission is
    // gated on disabled.
    if (!this.claims(e)) return;
    this.suppress(e);
  };

  onDragLeave = (e: DragEvent): void => {
    if (this.callbacks.isDisabled()) return;
    // A drag this controller never claimed never entered the session, so leave it native too.
    if (this.options.fileDragsOnly && this.counter === 0) return;
    e.preventDefault();
    this.counter = Math.max(0, this.counter - 1);
    if (this.counter === 0) {
      this.sessionState = 'default';
      this.callbacks.onStateChange();
    }
  };

  /** Synchronous drop intake: suppresses the browser default (before the disabled gate, unless
   *  `fileDragsOnly` leaves a non-file or disabled drop native), resets the session, and separates files already available from
   *  `dataTransfer.files` from top-level directory entries needing a follow-up async walk.
   *  Returns `undefined` while disabled -- the caller does nothing further in that case. */
  beginDrop(e: DragEvent): DropSessionBeginResult | undefined {
    if (claimedDrops.has(e)) {
      this.reset();
      return undefined;
    }
    if (!this.claims(e)) return undefined;
    claimedDrops.add(e);
    this.suppress(e);
    if (this.callbacks.isDisabled()) return undefined;
    this.reset();
    const token = this.token;
    const files = readFileList(e.dataTransfer?.files, e.view ?? (e.currentTarget as Node | null)?.ownerDocument?.defaultView);
    const folders: FileSystemEntry[] = [];
    const folderFileIndexes: number[] = [];
    const folderItems: DataTransferItem[] = [];
    const looseItems: DataTransferItem[] = [];
    let fileItems = 0;
    const items = e.dataTransfer?.items;
    // Inspect at most one item beyond the traversal budget. Besides avoiding an unbounded spread,
    // this lets an over-limit root list fail atomically before any directory reader is opened.
    const itemCount = Math.min(items?.length ?? 0, MAX_DROPPED_FOLDER_ENTRIES + 1);
    for (let index = 0; index < itemCount; index++) {
      const item = items?.[index];
      const entry = (item as DataTransferItem & {
        webkitGetAsEntry?: () => FileSystemEntry | null;
      } | undefined)?.webkitGetAsEntry?.();
      if (entry?.isDirectory) {
        folders.push(entry);
        folderFileIndexes.push(fileItems);
        folderItems.push(item!);
      } else if (item?.kind === 'file') looseItems.push(item);
      if (item?.kind === 'file') fileItems++;
    }
    const overLimit = (items?.length ?? 0) > MAX_DROPPED_FOLDER_ENTRIES;
    return { token, files: withoutFolderFiles(files, e.dataTransfer?.files, folders, folderFileIndexes, folderItems, looseItems, fileItems), folders, overLimit };
  }

  /** Whether `token` (from {@link beginDrop}) is still the live session: no reset/disable/
   *  disconnect has happened since. */
  isCurrent(token: number): boolean {
    return token === this.token && this.host.isConnected && !this.callbacks.isDisabled();
  }

  private readDroppedFile(
    entry: FileSystemFileEntry,
    isCurrent: () => boolean,
  ): Promise<DroppedFileReadResult> {
    if (!isCurrent()) return Promise.resolve({ status: 'cancelled' });
    return new Promise<DroppedFileReadResult>((resolve) => {
      try {
        entry.file(
          (file) => resolve(isCurrent() ? { status: 'complete', file } : { status: 'cancelled' }),
          () => resolve(isCurrent() ? { status: 'error' } : { status: 'cancelled' }),
        );
      } catch {
        resolve(isCurrent() ? { status: 'error' } : { status: 'cancelled' });
      }
    });
  }

  private readDroppedDirectoryBatch(
    reader: FileSystemDirectoryReader,
    isCurrent: () => boolean,
  ): Promise<DroppedDirectoryBatchResult> {
    if (!isCurrent()) return Promise.resolve({ status: 'cancelled' });
    return new Promise<DroppedDirectoryBatchResult>((resolve) => {
      try {
        reader.readEntries(
          (entries) => resolve(isCurrent() ? { status: 'complete', entries } : { status: 'cancelled' }),
          () => resolve(isCurrent() ? { status: 'error' } : { status: 'cancelled' }),
        );
      } catch {
        resolve(isCurrent() ? { status: 'error' } : { status: 'cancelled' });
      }
    });
  }

  /** Walks legacy File System API folders one operation at a time, with a bounded queue. `token`
   *  is the one {@link beginDrop} returned; the walk aborts (resolving `'cancelled'`) the instant
   *  it stops being current. */
  async readFolders(folders: FileSystemEntry[], token: number): Promise<DroppedFolderReadResult> {
    const isCurrent = () => this.isCurrent(token);
    const files: File[] = [];
    const queue: FileSystemEntry[] = [];
    // Built from entry names rather than `fullPath`, so the path is relative to the drop root
    // whatever virtual root a browser reports, and the same for every engine.
    const paths: string[] = [];
    const filePaths: string[] = [];
    let entryCount = 0;
    const enqueue = (entry: FileSystemEntry, path: string): boolean => {
      if (entryCount >= MAX_DROPPED_FOLDER_ENTRIES) return false;
      entryCount++;
      queue.push(entry);
      paths.push(path);
      return true;
    };

    for (const folder of folders) {
      if (!isCurrent()) return { status: 'cancelled' };
      if (!enqueue(folder, folder.name)) return { status: 'limit', name: folder.name };
    }

    for (let index = 0; index < queue.length; index++) {
      if (!isCurrent()) return { status: 'cancelled' };
      const entry = queue[index]!;
      const path = paths[index]!;
      if (entry.isFile) {
        const result = await this.readDroppedFile(entry as FileSystemFileEntry, isCurrent);
        if (result.status === 'cancelled' || !isCurrent()) return { status: 'cancelled' };
        if (result.status === 'error') return { status: 'error', name: entry.name };
        files.push(result.file);
        filePaths.push(path);
        continue;
      }
      if (!entry.isDirectory) continue;

      let reader: FileSystemDirectoryReader;
      try {
        reader = (entry as FileSystemDirectoryEntry).createReader();
      } catch {
        return isCurrent() ? { status: 'error', name: entry.name } : { status: 'cancelled' };
      }
      while (true) {
        if (!isCurrent()) return { status: 'cancelled' };
        const batch = await this.readDroppedDirectoryBatch(reader, isCurrent);
        if (batch.status === 'cancelled' || !isCurrent()) return { status: 'cancelled' };
        if (batch.status === 'error') return { status: 'error', name: entry.name };
        if (!batch.entries.length) break;
        for (const child of batch.entries) {
          if (!isCurrent()) return { status: 'cancelled' };
          if (!enqueue(child, `${path}/${child.name}`)) return { status: 'limit', name: entry.name };
        }
      }
    }
    // Recorded only for a complete walk: a cancelled or failed one publishes no files at all.
    files.forEach((file, index) => droppedRelativePaths.set(file, filePaths[index]!));
    return { status: 'complete', files };
  }
}

/** Reads a `DataTransfer.files`/`.items`-shaped clipboard or drop payload into a plain `File[]`,
 *  ignoring anything that isn't a real `File`. Shared by every drop/paste-consuming component so
 *  a hostile or partial `FileList`-alike can't smuggle a non-`File` value past `isAllowed()`. */
export function readFileList(list: FileList | null | undefined, realm?: FileRealm): File[] {
  const files: File[] = [];
  if (!list) return files;
  for (let index = 0; index < list.length; index++) {
    const file = list[index];
    if (isFileValue(file, realm)) files.push(file);
  }
  return files;
}
