import { expect } from '@open-wc/testing';
import {
  clipboardFailureReason,
  clipboardWriteFailure,
  clipboardWriteSuccess,
  writeAcceptedClipboardText,
  writeAcceptedClipboardValue,
  writeClipboardText,
} from './clipboard.js';

function ownerWith(writeText?: (text: string) => Promise<void>): Window {
  return {
    navigator: {
      clipboard: writeText ? { writeText } : undefined,
    },
  } as unknown as Window;
}

describe('clipboard outcome', () => {
  it('returns an immutable success only after the owner write fulfills', async () => {
    let resolveWrite!: () => void;
    const pending = new Promise<void>((resolve) => { resolveWrite = resolve; });
    const resultPromise = writeClipboardText(ownerWith(() => pending), 'value');
    let settled = false;
    void resultPromise.then(() => { settled = true; });
    await Promise.resolve();
    expect(settled).to.equal(false);

    resolveWrite();
    const result = await resultPromise;
    expect(result).to.deep.equal({ ok: true, text: 'value' });
    expect(Object.isFrozen(result)).to.equal(true);
  });

  it('returns an unsupported failure for a missing owner or Clipboard API', async () => {
    for (const owner of [null, ownerWith()]) {
      const result = await writeClipboardText(owner, 'value');
      expect(result.ok).to.equal(false);
      if (result.ok) throw new Error('Expected a clipboard failure.');
      expect(result.reason).to.equal('unsupported');
      expect(result.text).to.equal('value');
      expect(Object.isFrozen(result)).to.equal(true);
    }
  });

  it('normalizes synchronous and asynchronous owner-realm failures', async () => {
    const denied = Object.freeze({ name: 'NotAllowedError' });
    const deniedResult = await writeClipboardText(ownerWith(() => Promise.reject(denied)), 'a');
    expect(deniedResult).to.deep.equal({ ok: false, text: 'a', reason: 'denied', error: denied });

    const failed = new Error('write failed');
    const failedResult = await writeClipboardText(ownerWith(() => { throw failed; }), 'b');
    expect(failedResult).to.deep.equal({ ok: false, text: 'b', reason: 'failed', error: failed });
  });

  it('classifies foreign-shaped permission errors without instanceof', () => {
    expect(clipboardFailureReason(Object.freeze({ name: 'SecurityError' }))).to.equal('denied');
    expect(clipboardFailureReason(Object.freeze({ name: 'UnknownError' }))).to.equal('failed');
  });
});

describe('accepted clipboard write', () => {
  it('does not write once the request is superseded after the capability read', async () => {
    let writes = 0;
    let accepted = true;
    const owner = {
      navigator: {
        get clipboard() {
          accepted = false;
          return { writeText: async () => { writes += 1; } };
        },
      },
    } as unknown as Window;
    expect(await writeAcceptedClipboardText(owner, 'value', () => accepted)).to.equal(undefined);
    expect(writes).to.equal(0);
  });

  it('settles like writeClipboardText while the request stays accepted', async () => {
    const written: string[] = [];
    const outcome = await writeAcceptedClipboardText(ownerWith(async (text) => { written.push(text); }), 'kept', () => true);
    expect(outcome).to.deep.equal({ ok: true, text: 'kept' });
    expect(written).to.deep.equal(['kept']);
    const missing = await writeAcceptedClipboardText(ownerWith(), 'kept', () => true);
    expect(missing?.ok === false && missing.reason).to.equal('unsupported');
  });

  it('builds frozen outcomes with a classified default reason', () => {
    const denied = clipboardWriteFailure('x', Object.assign(new Error('no'), { name: 'NotAllowedError' }));
    expect(Object.isFrozen(denied) && denied.reason).to.equal('denied');
    expect(clipboardWriteFailure('x', new Error('no'), 'unsupported').reason).to.equal('unsupported');
    const success = clipboardWriteSuccess('y');
    expect(Object.isFrozen(success) && success.ok && success.text).to.equal('y');
  });
});

describe('accepted async clipboard value', () => {
  class StubClipboardItem {
    readonly items: Record<string, Promise<Blob>>;
    constructor(items: Record<string, Promise<Blob>>) {
      this.items = items;
    }
  }

  it('returns undefined when superseded before the ClipboardItem content promise settles', async () => {
    let resolveValue!: (text: string) => void;
    const value = new Promise<string>((resolve) => { resolveValue = resolve; });
    let accepted = true;
    const owner = {
      ClipboardItem: StubClipboardItem,
      Blob,
      navigator: {
        clipboard: {
          write: async (items: StubClipboardItem[]) => {
            await items[0]!.items['text/plain'];
          },
        },
      },
    } as unknown as Window;

    const pending = writeAcceptedClipboardValue(owner, value, () => accepted);
    accepted = false;
    resolveValue('late-secret');
    expect(await pending).to.equal(undefined);
  });

  it('returns undefined when superseded while clipboard.write() is in flight', async () => {
    let resolveWrite!: () => void;
    let accepted = true;
    const owner = {
      ClipboardItem: StubClipboardItem,
      Blob,
      navigator: {
        clipboard: {
          write: (items: StubClipboardItem[]) =>
            items[0]!.items['text/plain']!.then(() => new Promise<void>((resolve) => { resolveWrite = resolve; })),
        },
      },
    } as unknown as Window;

    const pending = writeAcceptedClipboardValue(owner, Promise.resolve('value'), () => accepted);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    accepted = false;
    resolveWrite();
    expect(await pending).to.equal(undefined);
  });

  it('falls back to writeText when owner.Blob is unavailable', async () => {
    const written: string[] = [];
    const owner = {
      ClipboardItem: StubClipboardItem,
      Blob: undefined,
      navigator: {
        clipboard: {
          write: async () => { throw new Error('should not use ClipboardItem without Blob'); },
          writeText: async (text: string) => { written.push(text); },
        },
      },
    } as unknown as Window;

    const outcome = await writeAcceptedClipboardValue(owner, Promise.resolve('fallback-text'), () => true);
    expect(outcome).to.deep.equal({ ok: true, text: 'fallback-text' });
    expect(written).to.deep.equal(['fallback-text']);
  });
});

describe('writeAcceptedClipboardValue without a usable item', () => {
  class PromiseItem {
    constructor(readonly items: Record<string, Promise<Blob>>) {}
  }
  const clipboardOwner = (writes: unknown[], write: () => Promise<void>, constructor: unknown): Window => ({
    ClipboardItem: constructor,
    Blob,
    navigator: { clipboard: { write, writeText: async (text: string) => { writes.push(text); } } },
  }) as unknown as Window;

  it('writes text when the item constructor refuses a promise', async () => {
    const written: unknown[] = [];
    const owner = clipboardOwner(written, async () => { written.push('item'); }, class { constructor() { throw new TypeError('Blob only'); } });
    expect(await writeAcceptedClipboardValue(owner, Promise.resolve('late'), () => true)).to.deep.equal({ ok: true, text: 'late' });
    expect(written).to.deep.equal(['late']);
  });

  it('writes nothing when the request is already superseded', async () => {
    const written: unknown[] = [];
    const owner = clipboardOwner(written, async () => { written.push('item'); }, PromiseItem);
    expect(await writeAcceptedClipboardValue(owner, Promise.resolve('late'), () => false)).to.equal(undefined);
    expect(written).to.deep.equal([]);
  });

  it('reports a write refused before the text was known', async () => {
    const refusal = new DOMException('refused', 'NotAllowedError');
    const owner = clipboardOwner([], async () => { throw refusal; }, PromiseItem);
    const outcome = await writeAcceptedClipboardValue(owner, new Promise(() => {}), () => true);
    expect(outcome).to.include({ ok: false, text: '' });
  });
});
