import { expect } from '@open-wc/testing';
import { DropSessionController, type DropSessionHost } from './drop-session-controller.js';
import { handleDrop, type FileIntakeRejected } from './file-intake.js';

function controllerHost(): DropSessionHost {
  return {
    addController: () => {},
    removeController: () => {},
    requestUpdate: () => {},
    updateComplete: Promise.resolve(true),
    isConnected: true,
  };
}

function emptyDirectory(name: string): FileSystemDirectoryEntry {
  return {
    name,
    fullPath: `/${name}`,
    isDirectory: true,
    isFile: false,
    createReader: () => ({
      readEntries: (success: (entries: FileSystemEntry[]) => void) => success([]),
    }),
  } as unknown as FileSystemDirectoryEntry;
}

describe('file-intake handleDrop', () => {
  it('filters typeless folder pseudo-files using folder names while keeping typed and loose files', () => {
    const session = new DropSessionController(controllerHost(), {
      isDisabled: () => false,
      previewRejects: () => false,
      onStateChange: () => {},
    });
    const host = document.createElement('div');
    const folderPseudoA = new File([], 'photos', { type: '' });
    const folderPseudoB = new File([], 'docs', { type: '' });
    const typedSameName = new File(['x'], 'photos', { type: 'text/plain' });
    const looseTypeless = new File(['y'], 'README', { type: '' });
    const event = {
      preventDefault: () => {},
      dataTransfer: {
        files: [folderPseudoA, folderPseudoB, typedSameName, looseTypeless] as unknown as FileList,
        items: [
          { kind: 'file', webkitGetAsEntry: () => emptyDirectory('photos') },
          { kind: 'file', webkitGetAsEntry: () => emptyDirectory('docs') },
        ],
      },
    } as unknown as DragEvent;

    let emittedFiles: File[] = [];
    let emittedRejected: FileIntakeRejected[] = [];
    handleDrop(host, session, event, false, (files, rejected) => {
      emittedFiles = files;
      emittedRejected = rejected;
    });

    expect(emittedFiles.map((file) => `${file.name}:${file.type}`)).to.deep.equal([
      'photos:text/plain',
      'README:',
    ]);
    expect(emittedRejected.map((entry) => `${entry.file.name}:${entry.reason}`)).to.deep.equal([
      'photos:directory',
      'docs:directory',
    ]);
  });

  it('keeps all files when no folders are dropped', () => {
    const session = new DropSessionController(controllerHost(), {
      isDisabled: () => false,
      previewRejects: () => false,
      onStateChange: () => {},
    });
    const host = document.createElement('div');
    const loose = new File(['y'], 'README', { type: '' });
    const event = {
      preventDefault: () => {},
      dataTransfer: {
        files: [loose] as unknown as FileList,
        items: [{ kind: 'file', webkitGetAsEntry: () => null }],
      },
    } as unknown as DragEvent;

    let emittedFiles: File[] = [];
    let emittedRejected: FileIntakeRejected[] = [];
    handleDrop(host, session, event, true, (files, rejected) => {
      emittedFiles = files;
      emittedRejected = rejected;
    });

    expect(emittedFiles.map((file) => file.name)).to.deep.equal(['README']);
    expect(emittedRejected).to.deep.equal([]);
  });

  it('reads each folder name a fixed number of times however many files are dropped', () => {
    const session = new DropSessionController(controllerHost(), {
      isDisabled: () => false,
      previewRejects: () => false,
      onStateChange: () => {},
    });
    const folderCount = 20;
    const fileCount = 50;
    let nameReads = 0;
    const items = Array.from({ length: folderCount }, (_unused, index) => {
      const entry = emptyDirectory(`folder-${index}`);
      Object.defineProperty(entry, 'name', {
        get: () => {
          nameReads += 1;
          return `folder-${index}`;
        },
      });
      return { kind: 'file', webkitGetAsEntry: () => entry };
    });
    const files = Array.from({ length: fileCount }, (_unused, index) => new File(['x'], `loose-${index}`, { type: '' }));
    const event = {
      preventDefault: () => {},
      dataTransfer: { files: files as unknown as FileList, items },
    } as unknown as DragEvent;

    let emitted = 0;
    handleDrop(document.createElement('div'), session, event, false, (kept, rejected) => {
      emitted = kept.length + rejected.length;
    });

    expect(emitted).to.equal(fileCount + folderCount);
    // One read for the lookup and one for the rejection; a per-file scan reads over a thousand.
    expect(nameReads).to.be.at.most(folderCount * 2);
  });
});
