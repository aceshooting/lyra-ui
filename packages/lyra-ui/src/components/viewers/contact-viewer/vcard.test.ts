import { expect } from '@open-wc/testing';
import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import { parseVCards } from './vcard.js';

const CARD = ['BEGIN:VCARD', 'VERSION:4.0', 'FN:John Q. Public', 'N:Public;John;Quinlan;Mr.;Esq.', 'ORG:ABC\\, Inc.;Division', 'TEL;TYPE=work,voice:+1-404', 'EMAIL;TYPE=work:john@example.com', 'ADR;TYPE=work:;;Main Street;Town;CA;123;USA', 'END:VCARD'].join('\r\n');

function first<T>(values: readonly T[]): T {
  const value = values[0];
  if (value === undefined) throw new Error('Expected a parsed vCard value');
  return value;
}

describe('parseVCards', () => {
  it('parses names, organization, typed values, and structured addresses', () => {
    const contact = first(parseVCards(CARD));
    expect(contact.fn).to.equal('John Q. Public');
    expect(contact.n!.familyNames).to.equal('Public');
    expect(contact.org).to.deep.equal(['ABC, Inc.', 'Division']);
    expect(contact.tel).to.deep.equal([{ value: '+1-404', types: ['work', 'voice'] }]);
    expect(first(contact.adr).streetAddress).to.equal('Main Street');
  });
  it('unfolds lines, unescapes values, and parses multiple cards', () => {
    const text = ['BEGIN:VCARD', 'VERSION:3.0', 'FN:Folded', 'NOTE:long', ' value', 'END:VCARD', 'BEGIN:VCARD', 'VERSION:2.1', 'FN:Second', 'END:VCARD'].join('\r\n');
    expect(parseVCards(text).map((contact) => contact.fn)).to.deep.equal(['Folded', 'Second']);
    expect(first(parseVCards('BEGIN:VCARD\nVERSION:4.0\nFN:A\\, B\\; C\\nD\nEND:VCARD')).fn).to.equal('A, B; C\nD');
  });
  it('ignores an empty physical line inside a framed card', () => {
    expect(first(parseVCards('BEGIN:VCARD\nVERSION:4.0\n\nFN:Blank tolerant\nEND:VCARD')).fn)
      .to.equal('Blank tolerant');
  });
  it('returns an empty array only for an actually empty document', () => {
    expect(parseVCards(' \r\n\t')).to.deep.equal([]);
    expect(() => parseVCards('plain text')).to.throw(/data outside/);
  });
  it('rejects contacts beyond the retained-entry ceiling while scanning', () => {
    expect(() => parseVCards(`${CARD}\r\n${CARD}`, 1)).to.throw(LyraResourceLimitError);
  });
  it('matches framing markers only as complete lines without Unicode index drift', () => {
    const unicode = ['BEGIN:VCARD', 'VERSION:4.0', 'FN:Straße İpek', 'NOTE:not BEGIN:VCARD or END:VCARD', 'END:VCARD'].join('\r\n');
    expect(first(parseVCards(unicode)).fn).to.equal('Straße İpek');
    expect(() => parseVCards(`prefixßBEGIN:VCARD\r\n${CARD}`)).to.throw(/data outside/);
    expect(() => parseVCards('BEGIN:VCARD\r\nVERSION:4.0\r\nNOTE:END:VCARD')).to.throw(/missing END/);
  });
  it('supports 2.1 bare/quoted parameters and quoted-printable charset decoding', () => {
    const source = [
      'BEGIN:VCARD',
      'VERSION:2.1',
      'FN;CHARSET=ISO-8859-1;ENCODING=QUOTED-PRINTABLE:J=F6rg=20=',
      ' M=FCller',
      'TEL;HOME;VOICE:+352',
      'EMAIL;TYPE="INTERNET,WORK":j@example.test',
      'END:VCARD',
    ].join('\r\n');
    const contact = first(parseVCards(source));
    expect(contact.fn).to.equal('Jörg Müller');
    expect(first(contact.tel).types).to.deep.equal(['home', 'voice']);
    expect(first(contact.email).types).to.deep.equal(['internet', 'work']);
  });
  it('honors escaped backslashes in parameters and unindented quoted-printable soft lines', () => {
    const source = [
      'BEGIN:VCARD',
      'VERSION:2.1',
      'FN;CHARSET=ISO-8859-1;ENCODING=QUOTED-PRINTABLE:J=F6rg=',
      'M=FCller',
      'TEL;TYPE="work\\\\phone":+352',
      'END:VCARD',
    ].join('\r\n');
    const contact = first(parseVCards(source));

    expect(contact.fn).to.equal('JörgMüller');
    expect(contact.tel).to.deep.equal([{ value: '+352', types: ['work\\phone'] }]);
  });
  it('joins a quoted-printable soft break whose continuation line is itself only a soft break', () => {
    const source = [
      'BEGIN:VCARD',
      'VERSION:2.1',
      'FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:J=C3=B6rg=',
      '=',
      'M=C3=BCller',
      'END:VCARD',
    ].join('\r\n');
    expect(first(parseVCards(source)).fn).to.equal('JörgMüller');
  });

  it('rejects malformed blocks, profiles, parameters, encodings and quoted-printable input', () => {
    for (const source of [
      'BEGIN:VCARD\r\nFN:Missing version\r\nEND:VCARD',
      'BEGIN:VCARD\r\nVERSION:5.0\r\nFN:Future\r\nEND:VCARD',
      'BEGIN:VCARD\r\nVERSION:4.0\r\nFN;TYPE="work:Broken\r\nEND:VCARD',
      'BEGIN:VCARD\r\nVERSION:2.1\r\nFN;ENCODING=BASE64:AAAA\r\nEND:VCARD',
      'BEGIN:VCARD\r\nVERSION:2.1\r\nFN;ENCODING=QUOTED-PRINTABLE:Bad=QZ\r\nEND:VCARD',
      'BEGIN:VCARD\r\nVERSION:4.0\r\nBEGIN:VCARD\r\nEND:VCARD',
      'END:VCARD',
    ]) expect(() => parseVCards(source)).to.throw();
  });
  it('applies the default 250-contact ceiling when an options object omits maxContacts', () => {
    const card = 'BEGIN:VCARD\r\nVERSION:4.0\r\nFN:Ada\r\nEND:VCARD';
    expect(parseVCards(Array(250).fill(card).join('\r\n'), {})).to.have.lengthOf(250);
    expect(() => parseVCards(Array(251).fill(card).join('\r\n'), {})).to.throw(LyraResourceLimitError);
  });

  it('normalizes adversarial numeric limits before enforcing the hard ceiling', () => {
    const two = `${CARD}\r\n${CARD}`;
    expect(parseVCards(two, Number.NaN)).to.have.lengthOf(2);
    expect(parseVCards(two, Number.POSITIVE_INFINITY)).to.have.lengthOf(2);
    expect(() => parseVCards(CARD, -1)).to.throw(LyraResourceLimitError);
    expect(() => parseVCards(two, 1.9)).to.throw(LyraResourceLimitError);
    expect(() => parseVCards(two, { maxContacts: 1 })).to.throw(LyraResourceLimitError);
    expect(() => parseVCards(Array.from({ length: 251 }, () => CARD).join('\r\n')))
      .to.throw(LyraResourceLimitError);
  });
  it('treats 8BIT encoding as a pass-through with no quoted-printable decoding', () => {
    const source = ['BEGIN:VCARD', 'VERSION:2.1', 'FN;ENCODING=8BIT:Plain=20Text', 'END:VCARD'].join('\r\n');
    expect(first(parseVCards(source)).fn).to.equal('Plain=20Text');
  });
  it('rejects a non-UTF-8/US-ASCII CHARSET parameter without quoted-printable encoding', () => {
    const source = ['BEGIN:VCARD', 'VERSION:2.1', 'FN;CHARSET=ISO-8859-1:Test', 'END:VCARD'].join('\r\n');
    expect(() => parseVCards(source)).to.throw(/requires quoted-printable encoding/);
  });
  it('rejects an unrecognized CHARSET label during quoted-printable decoding', () => {
    const source = ['BEGIN:VCARD', 'VERSION:2.1', 'FN;CHARSET=BOGUS-CHARSET;ENCODING=QUOTED-PRINTABLE:A', 'END:VCARD'].join('\r\n');
    expect(() => parseVCards(source)).to.throw(/unsupported or invalid charset/);
  });
  it('rejects a parameter value with trailing characters after a closing quote', () => {
    const source = ['BEGIN:VCARD', 'VERSION:4.0', 'FN;X="ab"cd:value', 'END:VCARD'].join('\r\n');
    expect(() => parseVCards(source)).to.throw(/unterminated quoted parameter/);
  });
  it('rejects a parameter name that is not a valid token', () => {
    const source = ['BEGIN:VCARD', 'VERSION:4.0', 'FN;1BAD=x:value', 'END:VCARD'].join('\r\n');
    expect(() => parseVCards(source)).to.throw(/invalid parameter name/);
  });
  it('rejects an empty parameter slot between semicolons', () => {
    const source = ['BEGIN:VCARD', 'VERSION:4.0', 'FN;;TYPE=work:value', 'END:VCARD'].join('\r\n');
    expect(() => parseVCards(source)).to.throw(/empty parameter/);
  });
  it('rejects an empty bare type token', () => {
    const source = ['BEGIN:VCARD', 'VERSION:2.1', 'TEL;"":+1', 'END:VCARD'].join('\r\n');
    expect(() => parseVCards(source)).to.throw(/empty type parameter/);
  });
  it('rejects a TYPE parameter with no values', () => {
    const source = ['BEGIN:VCARD', 'VERSION:4.0', 'TEL;TYPE=:value', 'END:VCARD'].join('\r\n');
    expect(() => parseVCards(source)).to.throw(/empty TYPE parameter/);
  });
  it('rejects a property name that is not a valid token', () => {
    const source = ['BEGIN:VCARD', 'VERSION:4.0', '1FN:value', 'END:VCARD'].join('\r\n');
    expect(() => parseVCards(source)).to.throw(/invalid property name/);
  });
  it('rejects NUL input and a property without a value delimiter', () => {
    expect(() => parseVCards(`BEGIN:VCARD\nVERSION:4.0\nFN:A\0B\nEND:VCARD`))
      .to.throw(/NUL byte/);
    expect(() => parseVCards('BEGIN:VCARD\nVERSION:4.0\nFN\nEND:VCARD'))
      .to.throw(/missing its value delimiter/);
  });
  it('strips a leading group label from a grouped property name', () => {
    const source = ['BEGIN:VCARD', 'VERSION:3.0', 'item1.TEL:+1-555-0100', 'item1.X-ABLabel:Mobile', 'END:VCARD'].join('\r\n');
    const contact = first(parseVCards(source));
    expect(contact.tel).to.deep.equal([{ value: '+1-555-0100', types: [] }]);
  });
  it('rejects a duplicate VERSION property', () => {
    const source = ['BEGIN:VCARD', 'VERSION:4.0', 'VERSION:3.0', 'END:VCARD'].join('\r\n');
    expect(() => parseVCards(source)).to.throw(/duplicate VERSION/);
  });
  it('rejects a folded continuation line with no preceding property', () => {
    const source = 'BEGIN:VCARD\r\n VERSION:4.0\r\nEND:VCARD';
    expect(() => parseVCards(source)).to.throw(/orphan folded line/);
  });
  it('pads a structured N value that has fewer components than expected', () => {
    const source = ['BEGIN:VCARD', 'VERSION:4.0', 'N:Doe', 'END:VCARD'].join('\r\n');
    const contact = first(parseVCards(source));
    expect(contact.n).to.deep.equal({
      familyNames: 'Doe',
      givenNames: '',
      additionalNames: '',
      honorificPrefixes: '',
      honorificSuffixes: '',
    });
  });
  it('rejects a single property line larger than the per-property character ceiling', () => {
    const huge = `FN:${'a'.repeat(1_048_600)}`;
    const source = ['BEGIN:VCARD', 'VERSION:4.0', huge, 'END:VCARD'].join('\r\n');
    expect(() => parseVCards(source)).to.throw(LyraResourceLimitError);
  });
  it('rejects a document with more physical lines than the line ceiling', () => {
    const source = Array.from({ length: 100_001 }, () => '').join('\n');
    expect(() => parseVCards(source)).to.throw(LyraResourceLimitError);
  });
  it('rejects a contact with more properties than the per-contact ceiling', () => {
    const lines = ['BEGIN:VCARD', 'VERSION:4.0', ...Array.from({ length: 10_001 }, () => 'X:1'), 'END:VCARD'];
    expect(() => parseVCards(lines.join('\r\n'))).to.throw(LyraResourceLimitError);
  });
  it('rejects a card whose raw line count exceeds the block scanning ceiling before END is reached', () => {
    const lines = ['BEGIN:VCARD', 'VERSION:4.0', ...Array.from({ length: 20_001 }, () => 'X:1')];
    expect(() => parseVCards(lines.join('\r\n'))).to.throw(LyraResourceLimitError);
  });
  it('rejects a contact whose combined rendered text exceeds the per-contact character ceiling', () => {
    const fn = `FN:${'a'.repeat(1_000_000)}`;
    const org = `ORG:${'b'.repeat(1_000_000)}`;
    const tel = `TEL:${'c'.repeat(200_000)}`;
    const source = ['BEGIN:VCARD', 'VERSION:4.0', fn, org, tel, 'END:VCARD'].join('\r\n');
    expect(() => parseVCards(source)).to.throw(LyraResourceLimitError);
  });
});

describe('parseVCards delimiter and framing edge cases', () => {
  it('keeps escaped parameter delimiters inside one parameter value', () => {
    const source = [
      'BEGIN:VCARD',
      'VERSION:4.0',
      'FN;X-NOTE=alpha\\;beta:Escaped parameter',
      'END:VCARD',
    ].join('\r\n');

    expect(parseVCards(source)[0]!.fn).to.equal('Escaped parameter');
  });

  it('joins a quoted-printable soft line even when the continuation has no leading whitespace', () => {
    const source = [
      'BEGIN:VCARD',
      'VERSION:2.1',
      'FN;ENCODING=QUOTED-PRINTABLE:A=20=',
      'B',
      'END:VCARD',
    ].join('\r\n');

    expect(parseVCards(source)[0]!.fn).to.equal('A B');
  });

  it('skips embedded binary and other unrendered properties without decoding them', () => {
    const source = [
      'BEGIN:VCARD',
      'VERSION:2.1',
      'FN:Ada',
      'PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQ',
      'LOGO;ENCODING=BASE64;PNG:iVBORw0KGgo=',
      'X-NOTE;CHARSET=ISO-8859-1:R=E9sum=E9',
      'END:VCARD',
    ].join('\r\n');

    expect(parseVCards(source)[0]!.fn).to.equal('Ada');
  });

  it('unfolds a long quoted-printable property in linear time and bounds it while unfolding', () => {
    const softLines = Array.from({ length: 8_000 }, () => `${'=41'.repeat(50)}=`);
    const source = ['BEGIN:VCARD', 'VERSION:2.1', 'NOTE;ENCODING=QUOTED-PRINTABLE:=41=', ...softLines, 'A', 'END:VCARD']
      .join('\r\n');
    const started = performance.now();
    expect(() => parseVCards(source)).to.throw(LyraResourceLimitError);
    expect(performance.now() - started).to.be.below(1_000);
  });

  it('rejects NUL bytes before attempting block parsing', () => {
    expect(() => parseVCards(`BEGIN:VCARD\r\nVERSION:4.0\r\nFN:A\0B\r\nEND:VCARD`))
      .to.throw(/NUL byte/);
  });
});

describe('parseVCards folding and parameter lists', () => {
  it('keeps a folded continuation that reads like a framing marker inside its property', () => {
    const source = ['BEGIN:VCARD', 'VERSION:4.0', 'FN:Ann', 'NOTE:see', ' END:VCARD', '\tBEGIN:VCARD', 'END:VCARD'].join('\r\n');
    expect(parseVCards(source).map((contact) => contact.fn)).to.deep.equal(['Ann']);
  });

  it('splits RFC 6350 individually quoted parameter list items', () => {
    const types = (parameter: string): string[] =>
      first(first(parseVCards(['BEGIN:VCARD', 'VERSION:4.0', `TEL;TYPE=${parameter}:+1`, 'END:VCARD'].join('\r\n'))).tel).types;
    expect([types('"work","voice"'), types('"work",voice'), types('work,"voice"')])
      .to.deep.equal([['work', 'voice'], ['work', 'voice'], ['work', 'voice']]);
  });

  it('honors a quoted-printable ENCODING parameter folded onto a later line', () => {
    const source = ['BEGIN:VCARD', 'VERSION:2.1', 'FN;CHARSET=UTF-8;', ' ENCODING=QUOTED-PRINTABLE:Hello=', 'World', 'END:VCARD'].join('\r\n');
    expect(first(parseVCards(source)).fn).to.equal('HelloWorld');
  });
});

describe('parseVCards parameter quoting and quoted-printable cost', () => {
  const card = (...lines: string[]) => ['BEGIN:VCARD', 'VERSION:4.0', 'FN:Bob', ...lines, 'END:VCARD'].join('\r\n');

  it('accepts escaped quotes inside quoted parameter values', () => {
    const contact = first(parseVCards(card('TEL;X-LABEL="Bob\\"s":+1', 'EMAIL;TYPE="home\\"x",work:bob@example.com', 'TEL;TYPE="work,voice":+2')));
    expect(contact.tel).to.deep.equal([{ value: '+1', types: [] }, { value: '+2', types: ['work', 'voice'] }]);
    expect(first(contact.email).types).to.deep.equal(['home"x', 'work']);
  });

  it('decodes ASCII quoted-printable text without per-character encoding work', () => {
    const encode = TextEncoder.prototype.encode;
    let calls = 0;
    TextEncoder.prototype.encode = function (this: TextEncoder, input?: string) {
      calls++;
      return encode.call(this, input);
    };
    try {
      const contact = first(parseVCards(['BEGIN:VCARD', 'VERSION:2.1', `FN;ENCODING=QUOTED-PRINTABLE:${'a'.repeat(1000)}=C3=A9`, 'END:VCARD'].join('\r\n')));
      expect(contact.fn).to.equal(`${'a'.repeat(1000)}é`);
    } finally {
      TextEncoder.prototype.encode = encode;
    }
    expect(calls).to.be.below(10);
  });

  it('keeps literal non-ASCII characters in a quoted-printable value and names an unusable charset', () => {
    const card = (name: string): string => `BEGIN:VCARD\nVERSION:2.1\n${name}\nEND:VCARD`;
    expect(first(parseVCards(card('FN;ENCODING=QUOTED-PRINTABLE:Jörg=20\u{1F600}=21'))).fn).to.equal('Jörg \u{1F600}!');
    expect(() => parseVCards(card('FN;CHARSET=bogus;ENCODING=QUOTED-PRINTABLE:a'))).to.throw(/charset bogus/);
    expect(() => parseVCards(card('FN;ENCODING=QUOTED-PRINTABLE:=FF'))).to.throw(/charset utf-8/);
  });

  it('reads an encoding given without its parameter name, as vCard 2.1 permits', () => {
    for (const property of [
      'FN;QUOTED-PRINTABLE:M=C3=BCller', 'FN;CHARSET=ISO-8859-1;QUOTED-PRINTABLE:M=FCller', 'FN;QUOTED-PRINTABLE:M=C3=\r\n=BCller',
      'FN;8BIT:M\u00fcller', 'FN;ENCODING=7BIT:M\u00fcller',
    ]) {
      const contact = first(parseVCards(`BEGIN:VCARD\r\nVERSION:2.1\r\n${property}\r\nTEL;HOME;QUOTED-PRINTABLE:=2B352\r\nEND:VCARD`));
      expect(contact.fn, property).to.equal('M\u00fcller');
      expect(contact.tel).to.deep.equal([{ value: '+352', types: ['home'] }]);
    }
  });

  it('takes the encoding from the last encoding parameter, not from text in quotes', () => {
    const name = (line: string): string => first(parseVCards(`BEGIN:VCARD\r\nVERSION:2.1\r\n${line}\r\nFN:Alice\r\nEND:VCARD`)).fn;
    for (const line of [
      'NOTE;X-FOO="a;QUOTED-PRINTABLE":hello=', 'NOTE;X-FOO="a;ENCODING=QUOTED-PRINTABLE;b":hello=',
      'NOTE;QUOTED-PRINTABLE;ENCODING=8BIT:hello=', 'NOTE;ENCODING=QUOTED-PRINTABLE;7BIT:hello=', 'NOTE;X-FOO=QUOTED-PRINTABLE:hello=',
      'NOTE;X-FOO="a"b;8BIT:hello QUOTED-PRINTABLE=',
    ]) expect(name(line), line).to.equal('Alice');
    for (const line of ['NOTE;8BIT;ENCODING="quoted-printable":hello=', 'NOTE;X-FOO="a;8BIT";QUOTED-PRINTABLE:hello=']) {
      expect(name(`${line}\r\nFN:Bob`), line).to.equal('Alice');
    }
    // Marked in a way that is no encoding: the line ends where it is written.
    for (const parameter of ['QUOTED-PRINTABLE""', '" QUOTED-PRINTABLE "', 'ENCODING="QUOTED-PRINTABLE"x',
      'QUOTED-PRINTABLE;ENCODING=', 'ENCODING=QUOTED-PRINTABLE;ENCODING="8BIT"x']) {
      expect(name(`NOTE;${parameter}:hello=`), parameter).to.equal('Alice');
    }
    for (const parameter of ['ENCODING=QUOTED-PRINTABLE,', 'ENCODING="8BIT,QUOTED-PRINTABLE,"', 'ENCODING=" QUOTED-PRINTABLE "']) {
      const card = `BEGIN:VCARD\r\nVERSION:2.1\r\nFN;${parameter}:=41=\r\n=42\r\nEND:VCARD`;
      expect(first(parseVCards(card)).fn, parameter).to.equal('AB');
    }
    for (const parameter of ['BASE64', 'ENCODING=BASE64']) {
      expect(() => name(`FN;${parameter}:SGVsbG8=`), parameter).to.throw(/unsupported encoding BASE64/);
    }
  });

  it('finds the value after a colon quoted in a folded parameter', () => {
    const contact = first(parseVCards('BEGIN:VCARD\nVERSION:4.0\nFN:A\nTEL;X-NOTE="a\n :b";\n TYPE=home\n :+352\nEND:VCARD'));
    expect(contact.tel).to.deep.equal([{ value: '+352', types: ['home'] }]);
  });
});
