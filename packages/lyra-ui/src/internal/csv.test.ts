import { expect } from '@open-wc/testing';
import { escapeCsvField, escapeDelimitedField, buildCsv, downloadBlob } from './csv.js';

/** Spelled via `fromCharCode` rather than a source literal so no invisible character sits in
 *  this file. */
const UTF8_BOM = String.fromCharCode(0xfeff);

it('rejects a download request whose owner document has no browsing context', () => {
  const ownerless = document.implementation.createHTMLDocument('ownerless');
  expect(() => downloadBlob('content', 'report.txt', 'text/plain', ownerless)).to.throw(
    'Cannot start a download without a browsing context.',
  );
});

it('quotes fields containing commas, quotes, or newlines', () => {
  expect(escapeCsvField('a,b')).to.equal('"a,b"');
  expect(escapeCsvField('a"b')).to.equal('"a""b"');
  expect(escapeCsvField('a\nb')).to.equal('"a\nb"');
  expect(escapeCsvField('plain')).to.equal('plain');
});

it('quotes a field containing a lone CR with no LF', () => {
  expect(escapeCsvField('a\rb')).to.equal('"a\rb"');
});

it('coerces null/undefined to an empty, unquoted field', () => {
  expect(escapeCsvField(null)).to.equal('');
  expect(escapeCsvField(undefined)).to.equal('');
});

it('guards against CSV formula injection', () => {
  expect(escapeCsvField('=SUM(A1:A2)')).to.equal("'=SUM(A1:A2)");
  expect(escapeCsvField('+1')).to.equal("'+1");
  expect(escapeCsvField('-1+2')).to.equal("'-1+2");
  expect(escapeCsvField('@cmd')).to.equal("'@cmd");
});

it('guards fullwidth formula prefixes used by spreadsheet parsers', () => {
  for (const value of ['＝SUM(A1:A2)', '＋1', '－1+2', '＠cmd']) {
    expect(escapeCsvField(value)).to.equal(`'${value}`);
  }
});

it('guards against a leading tab or CR being read as formula syntax by some spreadsheet parsers', () => {
  expect(escapeCsvField('\tcmd')).to.equal("'\tcmd");
  // The leading-CR guard fires first (prefixing `'`), then the field still
  // needs quoting because it now contains a bare CR.
  expect(escapeCsvField('\rcmd')).to.equal('"\'\rcmd"');
});

it('guards formula-like text after leading horizontal whitespace', () => {
  expect(escapeCsvField(' =1+1')).to.equal("' =1+1");
  expect(escapeCsvField('\u00a0@cmd')).to.equal("'\u00a0@cmd");
});

it('guards leading minus in strings while preserving finite numeric cell types', () => {
  expect(escapeCsvField('-5')).to.equal("'-5");
  expect(escapeCsvField('-$5.00')).to.equal("'-$5.00");
  expect(escapeCsvField(-5)).to.equal('-5');
  expect(escapeCsvField(12.5)).to.equal('12.5');
  expect(escapeCsvField(0)).to.equal('0');
  expect(escapeCsvField('-12.5')).to.equal("'-12.5");
  expect(escapeCsvField(Number.NaN)).to.equal('NaN');
  expect(escapeCsvField(Number.POSITIVE_INFINITY)).to.equal('Infinity');
});

it('prefixes a leading line-feed the same as a leading carriage-return', () => {
  const result = escapeCsvField('\n=cmd|/c calc');
  expect(result.replace(/^"|"$/g, '')).to.match(/^'/);
});

it('builds a header + data CSV joined by CRLF', () => {
  const csv = buildCsv(
    [{ id: 'a', name: 'Alpha' }],
    [
      { key: 'id', label: 'ID' },
      { key: 'name', label: 'Name' },
    ],
  );
  expect(csv).to.equal('ID,Name\r\na,Alpha');
});

it('omits the UTF-8 byte-order mark by default', () => {
  const csv = buildCsv(
    [{ id: 'a', name: 'Alpha' }],
    [
      { key: 'id', label: 'ID' },
      { key: 'name', label: 'Name' },
    ],
  );
  expect(csv.charCodeAt(0)).to.not.equal(0xfeff);
  expect(csv.startsWith(UTF8_BOM)).to.be.false;
});

it('prepends a UTF-8 byte-order mark before the header row when bom is requested', () => {
  const csv = buildCsv(
    [{ id: 'a', name: 'Alpha' }],
    [
      { key: 'id', label: 'ID' },
      { key: 'name', label: 'Name' },
    ],
    { bom: true },
  );
  expect(csv.charCodeAt(0)).to.equal(0xfeff);
  expect(csv).to.equal(`${UTF8_BOM}ID,Name\r\na,Alpha`);
  // The BOM sits before the header row, not appended after it.
  expect(csv.indexOf('ID,Name')).to.equal(1);
});

it('does not add a byte-order mark when bom is explicitly false', () => {
  const csv = buildCsv([{ id: 'a' }], [{ key: 'id', label: 'ID' }], { bom: false });
  expect(csv).to.equal('ID\r\na');
});

it('escapes delimited fields for a custom delimiter and formula policy', () => {
  expect(escapeDelimitedField('a;b', { delimiter: ';' })).to.equal('"a;b"');
  expect(escapeDelimitedField('a,b', { delimiter: ';' })).to.equal('a,b');
  expect(escapeDelimitedField('a\tb', { delimiter: '\t' })).to.equal('"a\tb"');
  expect(escapeDelimitedField('=1', { delimiter: ';', escapeFormulas: false })).to.equal('=1');
  expect(escapeDelimitedField('=1', { delimiter: ';' })).to.equal("'=1");
  expect(escapeDelimitedField(-5, { delimiter: ';' })).to.equal('-5');
  expect(escapeDelimitedField('a,b', { delimiter: '' })).to.equal('"a,b"');
  expect(escapeDelimitedField('a"b')).to.equal(escapeCsvField('a"b'));
});

it('still schedules URL revocation when the download anchor throws on activation', () => {
  const view = window;
  const originalClick = HTMLAnchorElement.prototype.click;
  const originalRevoke = view.URL.revokeObjectURL;
  const originalTimeout = view.setTimeout;
  const revoked: string[] = [];
  let scheduled: (() => void) | undefined;
  try {
    HTMLAnchorElement.prototype.click = () => { throw new Error('activation blocked'); };
    view.URL.revokeObjectURL = (url: string) => { revoked.push(url); };
    view.setTimeout = ((fn: () => void) => { scheduled = fn; return 0; }) as typeof setTimeout;
    expect(() => downloadBlob('x', 'x.txt', 'text/plain', document)).to.throw('activation blocked');
  } finally {
    HTMLAnchorElement.prototype.click = originalClick;
    view.setTimeout = originalTimeout;
  }
  try {
    expect(typeof scheduled).to.equal('function');
    scheduled!();
    expect(revoked.length).to.equal(1);
  } finally {
    view.URL.revokeObjectURL = originalRevoke;
  }
});

it('quotes a finite number whose text contains the delimiter and never exports Object.prototype members', () => {
  expect(escapeDelimitedField(1.5, { delimiter: '.' })).to.equal('"1.5"');
  expect(escapeDelimitedField(-2, { delimiter: '-' })).to.equal('"-2"');
  expect(escapeDelimitedField(1.5, { delimiter: ';' })).to.equal('1.5');
  const columns = [{ key: 'constructor', label: 'C' }, { key: 'toString', label: 'T' }, { key: 'total', label: 'N' }];
  class Row { get total(): number { return 3; } }
  expect(buildCsv([{}, new Row() as unknown as Record<string, unknown>, { constructor: 'own' }], columns))
    .to.equal('C,T,N\r\n,,\r\n,,3\r\nown,,');
});
