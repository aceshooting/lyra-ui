import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { classifyFiles, matchesAccept, mimeTypeFilter } from './file-accept.js';

const file = (name: string, type: string) => new File(['x'], name, { type });

it('matches by extension', () => {
  expect(matchesAccept(file('a.csv', 'text/csv'), '.csv,.xlsx')).to.be.true;
  expect(matchesAccept(file('a.png', 'image/png'), '.csv,.xlsx')).to.be.false;
});

it('matches by exact MIME type', () => {
  expect(matchesAccept(file('a', 'text/csv'), 'text/csv')).to.be.true;
  expect(matchesAccept(file('a', 'image/png'), 'text/csv')).to.be.false;
});

it('matches a MIME wildcard', () => {
  expect(matchesAccept(file('a.jpg', 'image/jpeg'), 'image/*')).to.be.true;
  expect(matchesAccept(file('a.pdf', 'application/pdf'), 'image/*')).to.be.false;
});

it('accepts anything when accept is empty', () => {
  expect(matchesAccept(file('a.exe', 'application/x-msdownload'), '')).to.be.true;
});

it('matches any file against the bare */* wildcard', () => {
  expect(matchesAccept(file('a.png', 'image/png'), '*/*')).to.be.true;
  expect(matchesAccept(file('a.csv', 'text/csv'), '*/*')).to.be.true;
});

it('does not throw and does not match an extension pattern when name is unavailable', () => {
  // Simulates a DataTransferItem cast as File (dragenter preview, pre-drop): has
  // `.type` but no `.name`.
  const nameless = { type: 'text/csv' } as File;
  expect(() => matchesAccept(nameless, '.csv,.xlsx')).to.not.throw();
  expect(matchesAccept(nameless, '.csv,.xlsx')).to.be.false;
  expect(matchesAccept(nameless, 'text/csv')).to.be.true;
});

it('treats an unresolved extension pattern as a match when assumeExtensionMatch is true', () => {
  const nameless = { type: 'text/csv' } as File;
  expect(matchesAccept(nameless, '.csv,.xlsx', true)).to.be.true;
  // A pattern that isn't extension-based is unaffected by the flag.
  expect(matchesAccept(nameless, 'image/*', true)).to.be.false;
});

it('matches parameterized MIME types by normalized essence in matchesAccept', () => {
  expect(matchesAccept(file('a.csv', 'text/csv; charset=utf-8'), 'text/csv')).to.be.true;
  expect(matchesAccept({ name: 'a.csv', type: ' TEXT/CSV ; charset=UTF-8 ' } as File, 'text/csv')).to.be.true;
  expect(matchesAccept({ name: 'a.svg', type: ' image/svg+xml; charset=utf-8 ' } as File, 'image/*')).to.be.true;
  expect(matchesAccept(file('a.csv', 'text/csv; charset=utf-8'), 'text/csv; charset=utf-8')).to.be.true;
  expect(matchesAccept(file('a.csv', 'text/csv; charset=iso-8859-1'), 'text/csv; charset=utf-8')).to.be.false;
  expect(matchesAccept({ name: 'a.bin', type: '' } as File, ';charset=utf-8')).to.be.false;
});

it('reads a file type once per match so a changing getter cannot split the decision', () => {
  let reads = 0;
  const shifting = { name: 'a.png', get type() { return ++reads === 1 ? 'image/png' : 'application/pdf'; } } as unknown as File;
  expect(matchesAccept(shifting, 'image/*')).to.be.true;
  expect(reads).to.equal(1);
});

it('enforces forbiddenMimeTypes and allowedMimeTypes across MIME parameters and casing', () => {
  const blockDangerous = mimeTypeFilter([], ['image/svg+xml', 'text/html']);
  expect(blockDangerous(file('icon.svg', 'image/svg+xml'))).to.equal(false);
  expect(blockDangerous(file('icon.svg', 'image/svg+xml; charset=utf-8'))).to.equal(false);
  expect(blockDangerous({ name: 'icon.svg', type: ' IMAGE/SVG+XML ; charset=UTF-8 ' } as File)).to.equal(false);
  expect(blockDangerous(file('page.html', 'text/html; charset=utf-8'))).to.equal(false);
  expect(blockDangerous({ name: 'page.html', type: 'TEXT/HTML;charset=iso-8859-1' } as File)).to.equal(false);
  expect(blockDangerous(file('photo.png', 'image/png'))).to.equal(true);

  const allowCsv = mimeTypeFilter(['text/csv'], []);
  expect(allowCsv(file('data.csv', 'text/csv'))).to.equal(true);
  expect(allowCsv(file('data.csv', 'text/csv; charset=utf-8'))).to.equal(true);
  expect(allowCsv({ name: 'data.csv', type: ' TEXT/CSV ; charset=utf-8 ' } as File)).to.equal(true);
  expect(allowCsv(file('notes.txt', 'text/plain; charset=utf-8'))).to.equal(false);

  const denylistWins = mimeTypeFilter(['text/csv'], ['TEXT/CSV']);
  expect(denylistWins(file('data.csv', 'text/csv; charset=utf-8'))).to.equal(false);

  const specificForbidden = mimeTypeFilter([], ['text/plain; charset=utf-16']);
  expect(specificForbidden({ name: 'a.txt', type: 'TEXT/PLAIN; charset=utf-16' } as File)).to.equal(false);
  expect(specificForbidden(file('a.txt', 'text/plain; charset=utf-8'))).to.equal(true);

  const specificAllowed = mimeTypeFilter(['text/csv; charset=utf-8'], []);
  expect(specificAllowed(file('a.csv', 'text/csv; charset=utf-8'))).to.equal(true);
  expect(specificAllowed(file('a.csv', 'text/csv; charset=iso-8859-1'))).to.equal(false);
  expect(specificAllowed(file('a.csv', 'text/csv'))).to.equal(false);

  const blankAllowlist = mimeTypeFilter(['   '], []);
  expect(blankAllowlist(file('a.bin', ''))).to.equal(false);
  expect(blankAllowlist({ name: 'a.bin', type: undefined } as unknown as File)).to.equal(false);
});

it('handles arbitrary file metadata and accept strings without throwing', async () => {
  await fc.assert(fc.property(fc.string(), fc.string(), fc.string(), (name, type, accept) => {
    const result = matchesAccept(file(name, type), accept);
    expect(result).to.be.a('boolean');
  }));
});

it('matches by extension when a file reports a type that is not text', () => {
  const file = new File([''], 'a.png');
  Object.defineProperty(file, 'type', { value: 7 });
  expect([matchesAccept(file, '.png'), matchesAccept(file, 'image/jpeg')]).to.deep.equal([true, false]);
});

it('uses one size per file for admission and the remaining byte allowance', () => {
  const retained = file('previous', 'text/plain');
  const incoming = file('next', 'text/plain');
  let previousReads = 0;
  let nextReads = 0;
  Object.defineProperty(retained, 'size', { get: () => ++previousReads === 1 ? 2 : 8 });
  Object.defineProperty(incoming, 'size', { get: () => ++nextReads === 1 ? 3 : 9 });

  const result = classifyFiles({ maxFileSize: 3, maxTotalSize: 5 }, [incoming], true, [retained]);
  expect(result.files).to.have.length(1);
  expect(result.remainingTotalSize).to.equal(0);
  expect([previousReads, nextReads]).to.deep.equal([1, 1]);
});

it('checks file size before capacity and skips sizes for type rejections', () => {
  const wrongType = file('a.csv', 'text/csv');
  Object.defineProperty(wrongType, 'size', { get: () => { throw new Error('unexpected size read'); } });
  const result = classifyFiles({ accept: '.txt', maxFileSize: 1 }, [
    wrongType, new File(['xx'], 'big.txt'), file('small.txt', 'text/plain'),
  ], true, [], false, undefined, 0);
  expect(result.rejected.map(({ reason }) => reason)).to.deep.equal(['type', 'size', 'maxFiles']);
});
