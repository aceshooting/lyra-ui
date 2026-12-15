import { expect } from '@open-wc/testing';
import {
  exportDecimalConverter,
  exportDelimiterConverter,
  exportLineEndingConverter,
} from './export-text-converters.js';

describe('export text attribute converters', () => {
  it('accepts literal tab and keyword tab in exportDelimiterConverter', () => {
    expect(exportDelimiterConverter.fromAttribute!('\t', String)).to.equal('\t');
    expect(exportDelimiterConverter.fromAttribute!('tab', String)).to.equal('\t');
    expect(exportDelimiterConverter.fromAttribute!(' TAB ', String)).to.equal('\t');
    expect(exportDelimiterConverter.fromAttribute!(';', String)).to.equal(';');
    expect(exportDelimiterConverter.fromAttribute!(' ; ', String)).to.equal(';');
    expect(exportDelimiterConverter.fromAttribute!('auto', String)).to.equal('auto');
    expect(exportDelimiterConverter.fromAttribute!('  AUTO  ', String)).to.equal('auto');
    expect(exportDelimiterConverter.fromAttribute!('   ', String)).to.equal(',');
    expect(exportDelimiterConverter.fromAttribute!(',', String)).to.equal(',');
    expect(exportDelimiterConverter.fromAttribute!(null, String)).to.equal(',');
    expect(exportDelimiterConverter.fromAttribute!('pipe', String)).to.equal(',');
  });

  it('accepts literal LF and keyword lf in exportLineEndingConverter', () => {
    expect(exportLineEndingConverter.fromAttribute!('\n', String)).to.equal('\n');
    expect(exportLineEndingConverter.fromAttribute!('lf', String)).to.equal('\n');
    expect(exportLineEndingConverter.fromAttribute!(' LF ', String)).to.equal('\n');
    expect(exportLineEndingConverter.fromAttribute!('crlf', String)).to.equal('\r\n');
    expect(exportLineEndingConverter.fromAttribute!('\r\n', String)).to.equal('\r\n');
    expect(exportLineEndingConverter.fromAttribute!('   ', String)).to.equal('\r\n');
    expect(exportLineEndingConverter.fromAttribute!(null, String)).to.equal('\r\n');
  });

  it('normalizes valid decimal marks and clears blank or unknown values', () => {
    expect(exportDecimalConverter.fromAttribute!('.', String)).to.equal('.');
    expect(exportDecimalConverter.fromAttribute!(',', String)).to.equal(',');
    expect(exportDecimalConverter.fromAttribute!(' AUTO ', String)).to.equal('auto');
    expect(exportDecimalConverter.fromAttribute!('', String)).to.equal(undefined);
    expect(exportDecimalConverter.fromAttribute!(null, String)).to.equal(undefined);
    expect(exportDecimalConverter.fromAttribute!('other', String)).to.equal(undefined);
  });
});
