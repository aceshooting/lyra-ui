import { expect, waitUntil } from '@open-wc/testing';
import type { ReactiveControllerHost } from 'lit';
import { DropSessionController, isFileLike, isFileValue, readFileList, type DropSessionHost } from './drop-session-controller.js';

function controllerHost(isConnected = true): DropSessionHost {
  const base: ReactiveControllerHost = {
    addController: () => {},
    removeController: () => {},
    requestUpdate: () => {},
    updateComplete: Promise.resolve(true),
  };
  return Object.assign(base, { isConnected });
}

function fakeDragEvent(dataTransfer?: Partial<DataTransfer>): { calls: number; event: DragEvent } {
  const state = { calls: 0 };
  const event = {
    preventDefault: () => { state.calls++; },
    dataTransfer,
  } as unknown as DragEvent;
  return { calls: state.calls, event };
}

function fileItem(kind = 'file'): DataTransferItem {
  return { kind } as DataTransferItem;
}

it('previews accept/reject on drag-enter and resets to default once nested depth returns to zero', () => {
  const stateChanges: string[] = [];
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => false,
    previewRejects: () => false,
    onStateChange: () => stateChanges.push(controller.state),
  });

  const enter = fakeDragEvent({ items: [fileItem()] } as unknown as DataTransfer);
  controller.onDragEnter(enter.event);
  expect(controller.state).to.equal('accept');
  expect(controller.dragging).to.equal(true);

  // A nested child fires a second dragenter before the ancestor's dragleave.
  controller.onDragEnter(enter.event);
  const leave = fakeDragEvent();
  controller.onDragLeave(leave.event);
  expect(controller.state, 'still dragging: only one of two nested enters left').to.equal('accept');

  controller.onDragLeave(leave.event);
  expect(controller.state, 'nested depth reached zero').to.equal('default');
  expect(controller.dragging).to.equal(false);
  expect(stateChanges).to.deep.equal(['accept', 'accept', 'default']);
});

it('previews reject when previewRejects reports a rejection', () => {
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => false,
    previewRejects: () => true,
    onStateChange: () => {},
  });
  controller.onDragEnter(fakeDragEvent({ items: [fileItem()] } as unknown as DataTransfer).event);
  expect(controller.state).to.equal('reject');
});

it('handles missing, non-iterable, and oversized dataTransfer.items safely in onDragEnter', () => {
  let received: readonly DataTransferItem[] = [];
  const stateChanges: string[] = [];
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => false,
    previewRejects: (items) => {
      received = items;
      return false;
    },
    onStateChange: () => stateChanges.push(controller.state),
  });

  // Missing `items` on dataTransfer does not throw.
  expect(() => controller.onDragEnter(fakeDragEvent({} as DataTransfer).event)).to.not.throw();
  expect(controller.state).to.equal('default');

  // Array-like `items` without Symbol.iterator still filters file items by index.
  const arrayLike = {
    length: 3,
    0: fileItem('string'),
    1: fileItem('file'),
    2: undefined,
  } as unknown as DataTransferItemList;
  expect(() => controller.onDragEnter(fakeDragEvent({ items: arrayLike } as DataTransfer).event)).to.not.throw();
  expect(controller.state).to.equal('accept');
  expect(received.length).to.equal(1);
  expect(received[0]?.kind).to.equal('file');

  // Oversized `items` list stops reading at the traversal budget plus one.
  let reads = 0;
  const oversized = new Proxy({ length: 50_000 }, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && /^\d+$/.test(prop)) {
        reads += 1;
        return fileItem('file');
      }
      return Reflect.get(target, prop, receiver);
    },
  }) as unknown as DataTransferItemList;
  controller.onDragEnter(fakeDragEvent({ items: oversized } as DataTransfer).event);
  expect(reads).to.equal(10_001);
  expect(received.length).to.equal(10_001);
  expect(stateChanges).to.deep.equal(['default', 'accept', 'accept']);
});

it('suppresses the browser default on every handler even while disabled, but takes no session action', () => {
  let stateChangeCount = 0;
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => true,
    previewRejects: () => false,
    onStateChange: () => { stateChangeCount++; },
  });

  const enter = fakeDragEvent({ items: [fileItem()] } as unknown as DataTransfer);
  let prevented = false;
  (enter.event as unknown as { preventDefault: () => void }).preventDefault = () => { prevented = true; };
  controller.onDragEnter(enter.event);
  expect(prevented, 'dragenter default must still be suppressed while disabled').to.equal(true);
  expect(controller.state).to.equal('default');
  expect(stateChangeCount).to.equal(0);

  expect(controller.beginDrop(fakeDragEvent().event), 'beginDrop takes no action while disabled').to.equal(undefined);
});

it('onDragOver always suppresses the browser default, including while disabled', () => {
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => true,
    previewRejects: () => false,
    onStateChange: () => {},
  });
  let prevented = false;
  const event = { preventDefault: () => { prevented = true; } } as unknown as DragEvent;
  controller.onDragOver(event);
  expect(prevented).to.equal(true);
});

describe('fileDragsOnly', () => {
  function tracked(dataTransfer?: unknown): { event: DragEvent; prevented: () => boolean } {
    let prevented = false;
    const event = { preventDefault: () => { prevented = true; }, dataTransfer } as unknown as DragEvent;
    return { event, prevented: () => prevented };
  }
  const textDrag = { types: ['text/plain'], items: [fileItem('string')], files: [] };
  const fileDrag = { types: ['Files'], items: [fileItem()], files: [] };

  function controllerFor(disabled: () => boolean, stateChanges: string[] = []): DropSessionController {
    const controller: DropSessionController = new DropSessionController(controllerHost(), {
      isDisabled: disabled,
      previewRejects: () => false,
      onStateChange: () => stateChanges.push(controller.state),
    }, { fileDragsOnly: true });
    return controller;
  }

  it('leaves the native default of a non-file drag untouched and never starts a session', () => {
    const stateChanges: string[] = [];
    const controller = controllerFor(() => false, stateChanges);
    for (const handler of ['onDragEnter', 'onDragOver', 'onDragLeave'] as const) {
      const drag = tracked(textDrag);
      controller[handler](drag.event);
      expect(drag.prevented(), handler).to.equal(false);
    }
    const missing = tracked(undefined);
    controller.onDragOver(missing.event);
    expect(missing.prevented(), 'no dataTransfer').to.equal(false);
    const drop = tracked(textDrag);
    expect(controller.beginDrop(drop.event)).to.equal(undefined);
    expect(drop.prevented(), 'drop').to.equal(false);
    expect(stateChanges).to.deep.equal([]);
  });

  it('leaves every drag alone while disabled, file drags included', () => {
    const controller = controllerFor(() => true);
    for (const handler of ['onDragEnter', 'onDragOver'] as const) {
      const drag = tracked(fileDrag);
      controller[handler](drag.event);
      expect(drag.prevented(), handler).to.equal(false);
    }
    const drop = tracked(fileDrag);
    expect(controller.beginDrop(drop.event)).to.equal(undefined);
    expect(drop.prevented()).to.equal(false);
    expect(controller.state).to.equal('default');
  });

  it('still claims a file drag while enabled, recognized by types or by file items', () => {
    const controller = controllerFor(() => false);
    const enter = tracked(fileDrag);
    controller.onDragEnter(enter.event);
    expect(enter.prevented()).to.equal(true);
    expect(controller.state).to.equal('accept');
    const over = tracked({ types: [], items: [fileItem()] });
    controller.onDragOver(over.event);
    expect(over.prevented(), 'a file item without a Files type').to.equal(true);
    const drop = tracked(fileDrag);
    expect(controller.beginDrop(drop.event) !== undefined).to.equal(true);
    expect(drop.prevented()).to.equal(true);
  });
});

it('keeps suppressing every drag by default (fileDragsOnly unset)', () => {
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => false,
    previewRejects: () => false,
    onStateChange: () => {},
  });
  let prevented = 0;
  const event = { preventDefault: () => { prevented++; }, dataTransfer: { types: ['text/plain'], items: [], files: [] } } as unknown as DragEvent;
  controller.onDragEnter(event);
  controller.onDragOver(event);
  controller.beginDrop(event);
  expect(prevented).to.equal(3);
});

it('beginDrop separates synchronously available files from top-level directory entries and resets the session', () => {
  const stateChanges: string[] = [];
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => false,
    previewRejects: () => false,
    onStateChange: () => stateChanges.push(controller.state),
  });
  controller.onDragEnter(fakeDragEvent({ items: [fileItem()] } as unknown as DataTransfer).event);
  expect(controller.dragging).to.equal(true);

  const file = new File(['x'], 'a.txt', { type: 'text/plain' });
  const folderEntry = { isDirectory: true, name: 'photos' };
  const transfer = {
    files: [file] as unknown as FileList,
    items: [
      { kind: 'file', webkitGetAsEntry: () => null },
      { kind: 'file', webkitGetAsEntry: () => folderEntry },
    ],
  } as unknown as DataTransfer;

  const result = controller.beginDrop(fakeDragEvent(transfer).event);
  expect(result?.files.map((f) => f.name)).to.deep.equal(['a.txt']);
  expect(result?.folders).to.deep.equal([folderEntry]);
  expect(result?.overLimit).to.equal(false);
  expect(controller.dragging, 'beginDrop always resets the session first').to.equal(false);
  expect(stateChanges.at(-1)).to.equal('default');
});

it('beginDrop leaves out a folder with a size when there are more files than file items', () => {
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => false,
    previewRejects: () => false,
    onStateChange: () => {},
  });
  const names = (files: File[]): string[] | undefined => controller.beginDrop(fakeDragEvent({
    files: files as unknown as FileList,
    items: [{ kind: 'file', webkitGetAsEntry: () => ({ isDirectory: true, name: 'photos' }) }],
  } as unknown as DataTransfer).event)?.files.map((file) => file.name);
  const folder = new File(['x'.repeat(4096)], 'photos');
  expect(names([new File(['x'], 'a.txt', { type: 'text/plain' }), folder])).to.deep.equal(['a.txt']);
  expect(names([new File(['x'], 'photos', { type: 'text/plain' }), new File(['x'], 'b')]), 'typed or other name').to.deep.equal(['photos', 'b']);
});

it('beginDrop ignores values that are not real Files in dataTransfer.files', () => {
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => false,
    previewRejects: () => false,
    onStateChange: () => {},
  });
  const real = new File(['x'], 'a.txt', { type: 'text/plain' });
  const transfer = { files: [{ name: 'not-a-file' }, real] as unknown as FileList, items: [] } as unknown as DataTransfer;
  expect(controller.beginDrop(fakeDragEvent(transfer).event)?.files.map((f) => f.name)).to.deep.equal(['a.txt']);
});

it('readFolders walks nested directories and resolves the flattened file list', async () => {
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => false,
    previewRejects: () => false,
    onStateChange: () => {},
  });
  const nested = new File(['x'], 'nested.csv', { type: 'text/csv' });
  let readCalls = 0;
  const directory = {
    isDirectory: true,
    isFile: false,
    name: 'folder',
    createReader: () => ({
      readEntries: (success: (entries: unknown[]) => void) => {
        readCalls++;
        if (readCalls > 1) return success([]);
        success([{
          isDirectory: false,
          isFile: true,
          name: nested.name,
          file: (onFile: (file: File) => void) => onFile(nested),
        }]);
      },
    }),
  } as unknown as FileSystemEntry;

  const begin = controller.beginDrop(fakeDragEvent({ files: [] as unknown as FileList, items: [] } as unknown as DataTransfer).event);
  const result = await controller.readFolders([directory], begin!.token);
  expect(result.status).to.equal('complete');
  expect(result.status === 'complete' ? result.files.map((f) => f.name) : []).to.deep.equal(['nested.csv']);
});

it('readFolders reports a read error by name when a directory entry fails', async () => {
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => false,
    previewRejects: () => false,
    onStateChange: () => {},
  });
  const directory = {
    isDirectory: true,
    isFile: false,
    name: 'broken',
    createReader: () => ({ readEntries: () => { throw new Error('boom'); } }),
  } as unknown as FileSystemEntry;

  const begin = controller.beginDrop(fakeDragEvent({ files: [] as unknown as FileList, items: [] } as unknown as DataTransfer).event);
  const result = await controller.readFolders([directory], begin!.token);
  expect(result).to.deep.equal({ status: 'error', name: 'broken' });
});

it('readFolders cancels an in-flight walk once reset() bumps the token past it', async () => {
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => false,
    previewRejects: () => false,
    onStateChange: () => {},
  });
  let resolveEntries: ((entries: unknown[]) => void) | undefined;
  const directory = {
    isDirectory: true,
    isFile: false,
    name: 'slow',
    createReader: () => ({
      readEntries: (success: (entries: unknown[]) => void) => { resolveEntries = success; },
    }),
  } as unknown as FileSystemEntry;

  const begin = controller.beginDrop(fakeDragEvent({ files: [] as unknown as FileList, items: [] } as unknown as DataTransfer).event);
  const pending = controller.readFolders([directory], begin!.token);
  controller.reset();
  resolveEntries?.([]);
  expect(await pending).to.deep.equal({ status: 'cancelled' });
});

it('reset() bumps the token, ending isCurrent() for the previous drop even without a follow-up drop', () => {
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => false,
    previewRejects: () => false,
    onStateChange: () => {},
  });
  const begin = controller.beginDrop(fakeDragEvent({ files: [] as unknown as FileList, items: [] } as unknown as DataTransfer).event);
  expect(controller.isCurrent(begin!.token)).to.equal(true);
  controller.reset();
  expect(controller.isCurrent(begin!.token)).to.equal(false);
});

it('hostDisconnected() resets the session', () => {
  const stateChanges: string[] = [];
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => false,
    previewRejects: () => false,
    onStateChange: () => stateChanges.push(controller.state),
  });
  controller.onDragEnter(fakeDragEvent({ items: [fileItem()] } as unknown as DataTransfer).event);
  expect(controller.dragging).to.equal(true);
  controller.hostDisconnected();
  expect(controller.dragging).to.equal(false);
});

it('readFileList keeps only real File values from a FileList-shaped object', () => {
  const real = new File(['x'], 'a.txt', { type: 'text/plain' });
  const fake = { name: 'not-a-file' };
  const list = { length: 2, 0: real, 1: fake } as unknown as FileList;
  expect(readFileList(list).map((f) => f.name)).to.deep.equal(['a.txt']);
  expect(readFileList(null)).to.deep.equal([]);
});

it('rejects a spoofed File tag while accepting genuine files from another realm', () => {
  const fake = {
    [Symbol.toStringTag]: 'File', name: 'pretend.png', lastModified: 0,
    size: 0, type: 'image/png', slice: Blob.prototype.slice,
  };
  expect(isFileValue(fake)).to.equal(false);
  expect(isFileValue(new File(['x'], 'local.txt'))).to.equal(true);
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const ForeignFile = (frame.contentWindow as unknown as { File: typeof File }).File;
    expect(isFileValue(new ForeignFile(['x'], 'foreign.txt'))).to.equal(true);
  } finally {
    frame.remove();
  }
});

it('accepts files of a realm whose File has no brand-checking accessors, and nothing shaped alike', () => {
  // A test environment's File: fields live on the instance and toString reads '[object Object]'.
  class EnvBlob {
    constructor(readonly size = 1, readonly type = '') {}
    slice(): EnvBlob { return new EnvBlob(); }
    arrayBuffer(): Promise<ArrayBuffer> { return Promise.resolve(new ArrayBuffer(this.size)); }
  }
  class EnvFile extends EnvBlob {
    readonly lastModified = 0;
    constructor(readonly name: string) { super(); }
  }
  const envFile = new EnvFile('env.txt');
  expect(Object.prototype.toString.call(envFile)).to.equal('[object Object]');
  expect(isFileValue(envFile), 'unknown to the global realm').to.equal(false);
  expect(isFileValue(envFile, { File: EnvFile })).to.equal(true);
  expect(isFileValue({ ...envFile, slice: envFile.slice }, { File: EnvFile }), 'a copy is not an instance').to.equal(false);
  expect(isFileValue(new EnvBlob(), { File: EnvFile })).to.equal(false);
  expect(isFileValue(new File(['x'], 'local.txt'), { File: EnvFile }), 'the global realm still vouches').to.equal(true);
  expect(isFileValue(Object.create(File.prototype)), 'a platform prototype without a brand').to.equal(false);
  expect(isFileValue(null, { File: EnvFile })).to.equal(false);
  expect(isFileValue('env.txt', { File: EnvFile })).to.equal(false);
});

it('isFileLike admits well-formed file-like objects for metadata reads only', () => {
  const like = { name: 'a.txt', size: 1, type: 'text/plain', slice: () => new Blob(), arrayBuffer: async () => new ArrayBuffer(1) };
  expect(isFileLike(like)).to.equal(true);
  expect(isFileValue(like)).to.equal(false);
  expect(isFileLike({ ...like, arrayBuffer: undefined, stream: () => new Blob().stream() })).to.equal(true);
  expect(isFileLike({ ...like, arrayBuffer: undefined })).to.equal(false);
  expect(isFileLike({ ...like, name: 1 })).to.equal(false);
  expect(isFileLike({ name: 'not-a-file' })).to.equal(false);
  expect(isFileLike(new File(['x'], 'b.txt'))).to.equal(true);
  const hostile = Object.defineProperty({}, 'name', { get() { throw new Error('nope'); } });
  expect(isFileLike(hostile)).to.equal(false);
});


it('treats a reader creation failure after session withdrawal as cancellation', async () => {
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => false, previewRejects: () => false, onStateChange: () => {},
  });
  const folder = { isDirectory: true, isFile: false, name: 'retired', createReader() {
    controller.reset(); throw new Error('Retired directory unavailable');
  } } as unknown as FileSystemEntry;
  const begin = controller.beginDrop(fakeDragEvent().event)!;
  expect(await controller.readFolders([folder], begin.token)).to.deep.equal({ status: 'cancelled' });
  const replacement = controller.beginDrop(fakeDragEvent().event)!;
  expect(await controller.readFolders([], replacement.token)).to.deep.equal({ status: 'complete', files: [] });
});

for (const operation of ['file', 'directory'] as const) {
  for (const withdrawal of ['reset', 'disable', 'disconnect'] as const) {
    it(`ignores a late ${operation} read error after ${withdrawal} and accepts a new drop`, async () => {
      let disabled = false, fail: (() => void) | undefined;
      const controller = new DropSessionController(controllerHost(), {
        isDisabled: () => disabled, previewRejects: () => false, onStateChange: () => {},
      });
      const file = { isDirectory: false, isFile: true, name: 'pending.txt',
        file(_success: (value: File) => void, error: () => void) { fail = error; } };
      let batches = 0;
      const folder = { isDirectory: true, isFile: false, name: 'pending', createReader: () => ({
        readEntries(success: (entries: unknown[]) => void, error: () => void) {
          if (operation === 'directory') fail = error;
          else success(++batches === 1 ? [file] : []);
        },
      }) } as unknown as FileSystemEntry;
      const begin = controller.beginDrop(fakeDragEvent().event)!;
      const pending = controller.readFolders([folder], begin.token);
      await waitUntil(() => fail !== undefined, 'the file-system read must be pending');
      if (withdrawal === 'reset') controller.reset();
      else if (withdrawal === 'disable') disabled = true;
      else controller.hostDisconnected();
      fail!();
      expect(await pending).to.deep.equal({ status: 'cancelled' });
      expect(controller.isCurrent(begin.token)).to.equal(false);
      disabled = false;
      const replacement = controller.beginDrop(fakeDragEvent().event)!;
      expect(await controller.readFolders([], replacement.token)).to.deep.equal({ status: 'complete', files: [] });
    });
  }

  for (const withdraw of [false, true]) {
    it(`contains a synchronous ${operation} read exception ${withdraw ? 'after withdrawal' : 'in the active session'}`, async () => {
      const controller = new DropSessionController(controllerHost(), {
        isDisabled: () => false, previewRejects: () => false, onStateChange: () => {},
      });
      const reject = () => { if (withdraw) controller.reset(); throw new Error('Native read failed'); };
      const file = { isDirectory: false, isFile: true, name: 'broken.txt', file: reject };
      let batches = 0;
      const folder = { isDirectory: true, isFile: false, name: 'broken', createReader: () => ({
        readEntries(success: (entries: unknown[]) => void) {
          if (operation === 'directory') reject();
          else success(++batches === 1 ? [file] : []);
        },
      }) } as unknown as FileSystemEntry;
      const begin = controller.beginDrop(fakeDragEvent().event)!;
      expect(await controller.readFolders([folder], begin.token)).to.deep.equal(withdraw
        ? { status: 'cancelled' } : { status: 'error', name: operation === 'file' ? 'broken.txt' : 'broken' });
      const replacement = controller.beginDrop(fakeDragEvent().event)!;
      expect(await controller.readFolders([], replacement.token)).to.deep.equal({ status: 'complete', files: [] });
    });
  }
}

it('rejects a root directory list above the traversal budget before opening any reader', async () => {
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => false, previewRejects: () => false, onStateChange: () => {},
  });
  let reads = 0;
  const folders = Array.from({ length: 10_001 }, (_, index) => ({
    isDirectory: true, isFile: false, name: `folder-${index}`,
    createReader() { reads++; return { readEntries: (success: (entries: unknown[]) => void) => success([]) }; },
  })) as unknown as FileSystemEntry[];
  const begin = controller.beginDrop(fakeDragEvent().event)!;
  expect(await controller.readFolders(folders, begin.token)).to.deep.equal({ status: 'limit', name: 'folder-10000' });
  expect(reads).to.equal(0);
  expect(await controller.readFolders(folders.slice(0, 1), begin.token)).to.deep.equal({ status: 'complete', files: [] });
  expect(reads).to.equal(1);
});

it('does not open any directory readers for an already retired session', async () => {
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => false, previewRejects: () => false, onStateChange: () => {},
  });
  let reads = 0;
  const folder = { isDirectory: true, isFile: false, name: 'stale', createReader() {
    reads++; return { readEntries: (success: (entries: unknown[]) => void) => success([]) };
  } } as unknown as FileSystemEntry;
  const begin = controller.beginDrop(fakeDragEvent().event)!; controller.reset();
  expect(await controller.readFolders([folder], begin.token)).to.deep.equal({ status: 'cancelled' });
  expect(reads).to.equal(0);
});


it('stops before reading a directory whose creation withdraws the session', async () => {
  const controller = new DropSessionController(controllerHost(), {
    isDisabled: () => false, previewRejects: () => false, onStateChange: () => {},
  });
  let reads = 0;
  const folder = { isDirectory: true, isFile: false, name: 'retired', createReader() {
    controller.reset();
    return { readEntries(success: (entries: unknown[]) => void) { reads++; success([]); } };
  } } as unknown as FileSystemEntry;
  const begin = controller.beginDrop(fakeDragEvent().event)!;
  expect(await controller.readFolders([folder], begin.token)).to.deep.equal({ status: 'cancelled' });
  expect(reads).to.equal(0);
});

function directory(name: string, children: FileSystemEntry[], onRead: () => void): FileSystemDirectoryEntry {
  const root: FileSystemDirectoryEntry = {
    name, fullPath: `/${name}`, isDirectory: true, isFile: false,
    get filesystem(): FileSystem { return { name: 'Dropped files', root }; },
    getParent(success) { success?.(root); },
    getDirectory(_path, _options, success) { success?.(root); },
    getFile(_path, _options, _success, error) { error?.(new DOMException('File unavailable', 'NotFoundError')); },
    createReader() {
      let delivered = false;
      return { readEntries(success) {
        onRead(); success(delivered ? [] : children); delivered = true;
      } };
    },
  };
  return root;
}

for (const boundary of ['root enumeration', 'file classification', 'directory batch enumeration'] as const) {
  it(`cancels atomically when ${boundary} withdraws the session and accepts the next folder`, async () => {
    const controller = new DropSessionController(controllerHost(), {
      isDisabled: () => false, previewRejects: () => false, onStateChange: () => {},
    });
    let reads = 0, withdrawals = 0;
    const withdraw = (): void => { withdrawals++; controller.reset(); };
    const file = new File(['content'], 'note.txt', { type: 'text/plain' });
    const children: FileSystemEntry[] = [];
    const root = directory('folder', children, () => { reads++; });
    const entry: FileSystemFileEntry = {
      name: file.name, fullPath: `/folder/${file.name}`, isDirectory: false,
      get isFile() { if (boundary === 'file classification') withdraw(); return true; },
      filesystem: root.filesystem, getParent(success) { success?.(root); },
      file(success) { reads++; success(file); },
    };
    children.push(entry);
    const folders: FileSystemEntry[] = [root];
    if (boundary === 'root enumeration') folders[Symbol.iterator] = function* (): Generator<FileSystemEntry, undefined, unknown> {
      yield root; withdraw(); return undefined;
    };
    if (boundary === 'directory batch enumeration') children[Symbol.iterator] = function* (): Generator<FileSystemEntry, undefined, unknown> {
      withdraw(); yield entry; return undefined;
    };
    const begin = controller.beginDrop(fakeDragEvent().event)!;
    expect(await controller.readFolders(folders, begin.token)).to.deep.equal({ status: 'cancelled' });
    expect(withdrawals).to.equal(1);
    expect(reads).to.equal(boundary === 'root enumeration' ? 0 : boundary === 'file classification' ? 2 : 1);
    expect(controller.isCurrent(begin.token)).to.equal(false);
    const next = controller.beginDrop(fakeDragEvent().event)!;
    let currentReads = 0;
    const currentFile: FileSystemFileEntry = {
      name: file.name, fullPath: `/current/${file.name}`, isFile: true, isDirectory: false,
      filesystem: root.filesystem, getParent(success) { success?.(root); },
      file(success) { currentReads++; success(file); },
    };
    const currentRoot = directory('current', [currentFile], () => { currentReads++; });
    const result = await controller.readFolders([currentRoot], next.token);
    expect(result.status).to.equal('complete');
    expect(result.status === 'complete' ? result.files.map(value => value.name) : []).to.deep.equal(['note.txt']);
    expect(currentReads).to.equal(3);
    expect(controller.isCurrent(next.token)).to.equal(true);
  });
}

it('suppresses disabled dragover with dropEffect none and claims drops so enclosing zones ignore them', () => {
  const inner = new DropSessionController(controllerHost(), {
    isDisabled: () => true,
    previewRejects: () => false,
    onStateChange: () => {},
  });
  const outer = new DropSessionController(controllerHost(), {
    isDisabled: () => false,
    previewRejects: () => false,
    onStateChange: () => {},
  });

  const dragOverTransfer = { dropEffect: 'copy', items: [fileItem()] } as unknown as DataTransfer;
  const dragOver = fakeDragEvent(dragOverTransfer);
  inner.onDragOver(dragOver.event);
  expect(dragOverTransfer.dropEffect).to.equal('none');

  const dropTransfer = { dropEffect: 'copy', items: [fileItem()] } as unknown as DataTransfer;
  const drop = fakeDragEvent(dropTransfer);
  expect(inner.beginDrop(drop.event)).to.equal(undefined);
  expect(dropTransfer.dropEffect).to.equal('none');
  expect(outer.beginDrop(drop.event), 'claimed disabled drop does not fall through to enclosing zone').to.equal(undefined);
});

it('beginDrop leaves out the file of a folder, not a loose file of the same name', () => {
  const folder = { isDirectory: true, name: 'folder' };
  const directoryItem = { kind: 'file', webkitGetAsEntry: () => folder };
  const looseItem = { kind: 'file', webkitGetAsEntry: () => null };
  const itemOf = (file: File, entry: object | null = null) => ({ kind: 'file', webkitGetAsEntry: () => entry, getAsFile: () => file });
  const loose = new File(['report'], 'folder');
  const [other, last] = [new File(['x'], 'other'), new File(['x'], 'last')];
  const empty = new File([], 'folder');
  // A folder has a size on some systems.
  const sized = new File(['4096'], 'folder');
  for (const [files, items, kept] of [
    [[empty, loose], [directoryItem, looseItem], [loose]],
    [[loose, empty], [looseItem, directoryItem], [loose]],
    [[sized, loose], [directoryItem, looseItem], [loose]],
    [[loose, empty], [directoryItem], [loose]],
    [[loose, sized], [directoryItem], [loose, sized]],
    // The file that an item returns settles what the order and the names leave open.
    [[loose, sized], [itemOf(sized, folder)], [loose]],
    [[sized, loose], [itemOf(sized, folder)], [loose]],
    [[loose, sized], [itemOf(new File(['4096'], 'folder'), folder)], [loose, sized]],
    [[loose, other, last], [directoryItem, itemOf(loose)], [loose, other, last]],
    [[other, loose, last], [itemOf(loose), directoryItem], [other, loose, last]],
    [[loose, sized, other, last], [directoryItem, itemOf(loose)], [loose, other, last]],
    [[loose], [directoryItem, looseItem], [loose]],
  ] as const) {
    const controller = new DropSessionController(controllerHost(), {
      isDisabled: () => false, previewRejects: () => false, onStateChange: () => {},
    });
    const result = controller.beginDrop(fakeDragEvent({ files, items } as unknown as DataTransfer).event)!;
    expect(result.files.length === kept.length && kept.every((file, index) => file === result.files[index])).to.equal(true);
    expect(result.folders.length).to.equal(1);
  }
});
