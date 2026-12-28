import { expect } from '@open-wc/testing';
import {
  parseStackTrace as parseStackTraceResult,
  DEFAULT_INTERNAL_PATTERNS,
  STACK_TRACE_LIMITS,
} from './stack-trace-parse.js';

function parseStackTrace(trace: string, internalPatterns: readonly (string | RegExp)[]) {
  return parseStackTraceResult(trace, { internalPatterns }).groups;
}

const OVERFLOW_LOCATION = '9'.repeat(400);

describe('parseStackTrace', () => {
  it('keeps Python 3.11 caret lines with their frame instead of the exception message', () => {
    const groups = parseStackTrace(
      [
        'Traceback (most recent call last):',
        '  File "app.py", line 3, in <module>',
        '    print(1 / 0)',
        '          ~~^~~',
        'ZeroDivisionError: division by zero',
      ].join('\n'),
      [],
    );
    expect(groups[0]!.message).to.equal('ZeroDivisionError: division by zero');
    expect(groups[0]!.frames[0]!.raw).to.contain('~~^~~');
  });

  it('parses WebKit global and module code frames as selectable frames', () => {
    const groups = parseStackTrace(
      ['Error: boom', 'run@https://x.test/app.js:3:4', 'global code@https://x.test/app.js:9:1', 'module code@https://x.test/m.js:2:2'].join('\n'),
      [],
    );
    expect(groups[0]!.frames.map((frame) => frame.functionName)).to.deep.equal(['run', 'global code', 'module code']);
    expect(groups[0]!.frames.every((frame) => frame.file !== undefined)).to.equal(true);
  });

  it('does not list a default internal pattern that no parsed frame can match', () => {
    expect(DEFAULT_INTERNAL_PATTERNS.includes('(native)')).to.equal(false);
  });

  it('does not mutate caller-owned stateful RegExp patterns', () => {
    const pattern = /vendor/gy;
    pattern.lastIndex = 3;
    const groups = parseStackTrace(
      ['Error', '    at one (/vendor/a.js:1:1)', '    at two (/vendor/b.js:2:1)'].join('\n'),
      [pattern],
    );
    expect(groups[0]!.frames.map((frame) => frame.internal)).to.deep.equal([true, true]);
    expect(pattern.lastIndex).to.equal(3);
  });

  it('requires a real Python header before selecting the Python grammar', () => {
    const result = parseStackTraceResult([
      'Error: mixed provider output',
      '    at safe (/app/safe.js:1:1)',
      '  File "/app/incidental.py", line 2, in prose',
    ].join('\n'), { internalPatterns: [] });

    expect(result.groups[0]!.frames[0]).to.deep.include({ file: '/app/safe.js', line: 1 });
  });

  it('bounds bytes, lines, and rendered source before parsing', () => {
    const oversizedLine = `Error: ${'x'.repeat(STACK_TRACE_LIMITS.bytes + 10)}`;
    const result = parseStackTraceResult(oversizedLine);

    expect(result.truncated).to.equal(true);
    expect(new TextEncoder().encode(result.source).byteLength).to.be.at.most(STACK_TRACE_LIMITS.bytes);
    expect(result.source.length).to.be.at.most(STACK_TRACE_LIMITS.lineCharacters);
  });

  it('preserves complete UTF-8 surrogate pairs while bounding trace input', () => {
    const trace = 'Error: 💥\n    at explode (/app/💥.js:1:1)';
    const result = parseStackTraceResult(trace, { internalPatterns: [] });

    expect(result.source).to.equal(trace);
    expect(result.truncated).to.equal(false);
    expect(result.groups[0]?.frames[0]?.file).to.equal('/app/💥.js');
  });
  it('parses a V8/JS trace with function-named frames', () => {
    const trace = [
      'TypeError: Cannot read properties of undefined',
      '    at Object.doThing (/app/src/util.js:10:5)',
      '    at Module._compile (node:internal/modules/cjs/loader:1105:14)',
    ].join('\n');
    const groups = parseStackTrace(trace, DEFAULT_INTERNAL_PATTERNS);
    expect(groups).to.have.lengthOf(1);
    expect(groups[0]!.message).to.equal('TypeError: Cannot read properties of undefined');
    expect(groups[0]!.frames).to.have.lengthOf(2);
    expect(groups[0]!.frames[0]).to.deep.include({
      functionName: 'Object.doThing',
      file: '/app/src/util.js',
      line: 10,
      column: 5,
      internal: false,
    });
    expect(groups[0]!.frames[1]!.internal).to.be.true; // node:internal matches the default pattern list
  });

  it('parses a bare (no function name) V8 frame', () => {
    const trace = 'Error: boom\n    at /app/index.js:3:1';
    const groups = parseStackTrace(trace, DEFAULT_INTERNAL_PATTERNS);
    expect(groups[0]!.frames[0]).to.deep.include({ file: '/app/index.js', line: 3, column: 1 });
    expect(groups[0]!.frames[0]!.functionName).to.be.undefined;
  });

  it('parses V8 frames whose file path contains balanced parentheses', () => {
    const trace = [
      'Error: boom',
      '    at render (C:\\Program Files (x86)\\app\\index.js:10:5)',
      '    at Page (/app/src/app/(marketing)/page.tsx:12:4)',
    ].join('\n');
    const groups = parseStackTrace(trace, []);
    expect(groups).to.have.lengthOf(1);
    expect(groups[0]!.frames).to.have.lengthOf(2);
    expect(groups[0]!.frames[0]).to.deep.include({
      functionName: 'render',
      file: 'C:\\Program Files (x86)\\app\\index.js',
      line: 10,
      column: 5,
    });
    expect(groups[0]!.frames[1]).to.deep.include({
      functionName: 'Page',
      file: '/app/src/app/(marketing)/page.tsx',
      line: 12,
      column: 4,
    });
  });

  it('parses a Firefox/Safari-style trace (fn@file:line:col)', () => {
    const trace = 'doThing@https://example.com/app.js:12:3\n@https://example.com/app.js:20:1';
    const groups = parseStackTrace(trace, []);
    expect(groups[0]!.frames[0]).to.deep.include({
      functionName: 'doThing',
      file: 'https://example.com/app.js',
      line: 12,
      column: 3,
    });
    expect(groups[0]!.frames[1]!.functionName).to.be.undefined;
  });

  it('starts a new group on a JS "Caused by:" chained-error line', () => {
    const trace = [
      'Error: outer',
      '    at a (/x.js:1:1)',
      'Caused by: Error: inner',
      '    at b (/y.js:2:2)',
    ].join('\n');
    const groups = parseStackTrace(trace, []);
    expect(groups).to.have.lengthOf(2);
    expect(groups[0]!.message).to.equal('Error: outer');
    expect(groups[1]!.message).to.equal('Error: inner');
    expect(groups[1]!.frames[0]!.file).to.equal('/y.js');
  });

  it('parses a Python traceback, reversing frame order to innermost-first', () => {
    const trace = [
      'Traceback (most recent call last):',
      '  File "/app/main.py", line 10, in <module>',
      '    run()',
      '  File "/app/main.py", line 4, in run',
      '    raise ValueError("bad")',
      'ValueError: bad',
    ].join('\n');
    const groups = parseStackTrace(trace, []);
    expect(groups).to.have.lengthOf(1);
    expect(groups[0]!.message).to.equal('ValueError: bad');
    expect(groups[0]!.frames).to.have.lengthOf(2);
    // innermost-first: the `run` frame (deeper, raises the error) comes before `<module>`.
    expect(groups[0]!.frames[0]).to.deep.include({ file: '/app/main.py', line: 4, functionName: 'run' });
    expect(groups[0]!.frames[1]).to.deep.include({ file: '/app/main.py', line: 10, functionName: '<module>' });
    expect(groups[0]!.frames[0]!.raw).to.include('raise ValueError');
  });

  it('starts a new Python group on a chained "direct cause" separator', () => {
    const trace = [
      'Traceback (most recent call last):',
      '  File "/app/a.py", line 1, in <module>',
      'ValueError: first',
      '',
      'The above exception was the direct cause of the following exception:',
      '',
      'Traceback (most recent call last):',
      '  File "/app/b.py", line 2, in <module>',
      'RuntimeError: second',
    ].join('\n');
    const groups = parseStackTrace(trace, []);
    expect(groups).to.have.lengthOf(2);
    expect(groups[0]!.message).to.equal('ValueError: first');
    expect(groups[1]!.message).to.equal('RuntimeError: second');
  });

  it('recognizes only complete canonical Python chain separators', () => {
    const separators = [
      'The above exception was the direct cause of the following exception:',
      'During handling of the above exception, another exception occurred:',
    ];
    for (const separator of separators) {
      const groups = parseStackTrace([
        'Traceback (most recent call last):',
        '  File "/app/outer.py", line 1, in outer',
        'ValueError: outer',
        '',
        separator,
        '',
        'Traceback (most recent call last):',
        '  File "/app/inner.py", line 2, in inner',
        'RuntimeError: inner',
      ].join('\n'), []);
      expect(groups.map((group) => group.message)).to.deep.equal(['ValueError: outer', 'RuntimeError: inner']);
    }
  });

  it('keeps incidental chain phrases in Python source and message text', () => {
    const source = '    raise RuntimeError("During handling of the above exception, another exception occurred:")';
    const message = 'ValueError: The above exception was the direct cause of a retry';
    const groups = parseStackTrace([
      'Traceback (most recent call last):',
      '  File "/app/main.py", line 4, in run',
      source,
      message,
    ].join('\n'), []);

    expect(groups).to.have.lengthOf(1);
    expect(groups[0]!.frames[0]!.raw).to.contain(source);
    expect(groups[0]!.message).to.equal(message);
  });

  it('treats only unindented qualified identifier trailers as no-message Python exceptions', () => {
    const emptyTrailers = ['Name', 'Name:', 'pkg.Name', 'pkg.Name:'];
    for (const trailer of emptyTrailers) {
      const groups = parseStackTrace([
        'Traceback (most recent call last):',
        '  File "/app/main.py", line 4, in run',
        trailer,
      ].join('\n'), []);
      expect(groups).to.have.lengthOf(1);
      expect(groups[0]!.message).to.equal('');
      expect(groups[0]!.frames[0]!.raw).to.equal('  File "/app/main.py", line 4, in run');
    }

    const ordinary = parseStackTrace([
      'Traceback (most recent call last):',
      '  File "/app/main.py", line 4, in run',
      'pkg.Name: explanatory detail',
    ].join('\n'), []);
    expect(ordinary[0]!.message).to.equal('pkg.Name: explanatory detail');

    const indentedSource = '    pkg.Name: value';
    const withSource = parseStackTrace([
      'Traceback (most recent call last):',
      '  File "/app/main.py", line 4, in run',
      indentedSource,
      'Name',
    ].join('\n'), []);
    expect(withSource[0]!.frames[0]!.raw).to.contain(indentedSource);
    expect(withSource[0]!.message).to.equal('');
  });

  it('marks a frame internal when its file matches a string or RegExp pattern', () => {
    const trace = 'Error: x\n    at f (/app/node_modules/dep/index.js:1:1)\n    at g (/app/src/x.js:2:2)';
    const groups = parseStackTrace(trace, ['node_modules/', /^\/app\/src\//]);
    expect(groups[0]!.frames[0]!.internal).to.be.true;
    expect(groups[0]!.frames[1]!.internal).to.be.true;
  });

  it('falls back to zero groups (verbatim raw rendering upstream) when nothing parses', () => {
    const groups = parseStackTrace('just some unrelated log text\nwith no frames at all', DEFAULT_INTERNAL_PATTERNS);
    expect(groups).to.deep.equal([]);
  });

  it('keeps an unparseable interior line as a raw (file-less) frame entry, not dropped', () => {
    const trace = 'Error: x\n    at f (/app/a.js:1:1)\n  (some tool-injected note)\n    at g (/app/b.js:2:2)';
    const groups = parseStackTrace(trace, []);
    expect(groups[0]!.frames).to.have.lengthOf(3);
    expect(groups[0]!.frames[1]!.file).to.be.undefined;
    expect(groups[0]!.frames[1]!.raw.trim()).to.equal('(some tool-injected note)');
  });

  it('preserves 400-digit V8 named, bare, and Firefox locations as raw frames instead of coercing them to Infinity', () => {
    const named = `    at named (/app/named.js:${OVERFLOW_LOCATION}:${OVERFLOW_LOCATION})`;
    const bare = `    at /app/bare.js:${OVERFLOW_LOCATION}:${OVERFLOW_LOCATION}`;
    const firefox = `firefox@https://example.test/firefox.js:${OVERFLOW_LOCATION}:${OVERFLOW_LOCATION}`;
    const groups = parseStackTrace(['Error: unsafe locations', '    at safe (/app/safe.js:1:1)', named, bare, firefox].join('\n'), []);
    const frames = groups[0]!.frames;
    const rawFrames = frames.filter((frame) => frame.file === undefined);

    expect(frames[0]).to.deep.include({ file: '/app/safe.js', line: 1, column: 1 });
    expect(rawFrames.map((frame) => frame.raw)).to.deep.equal([named, bare, firefox]);
    expect(rawFrames.every((frame) => frame.line === undefined && frame.column === undefined)).to.equal(true);
    expect(frames.some((frame) => frame.line === Infinity || frame.column === Infinity)).to.equal(false);
  });

  it('preserves a 400-digit Python location as a raw frame instead of coercing it to Infinity', () => {
    const unsafe = `  File "/app/unsafe.py", line ${OVERFLOW_LOCATION}, in run`;
    const groups = parseStackTrace(
      [
        'Traceback (most recent call last):',
        '  File "/app/safe.py", line 1, in <module>',
        unsafe,
        'RuntimeError: unsafe location',
      ].join('\n'),
      [],
    );
    const frames = groups[0]!.frames;
    const raw = frames.find((frame) => frame.raw.startsWith(unsafe));

    expect((raw) != null).to.equal(true);
    expect(raw!.file).to.be.undefined;
    expect(raw!.line).to.be.undefined;
    expect(frames.some((frame) => frame.line === Infinity)).to.equal(false);
  });

  it('keeps malformed V8, bare, Firefox, and Python location candidates raw', () => {
    const named = '    at named (/app/named.js:line:column)';
    const bare = '    at /app/bare.js:line:column';
    const firefox = 'firefox@https://example.test/firefox.js:line:column';
    const jsGroups = parseStackTrace(['Error: malformed locations', '    at safe (/app/safe.js:1:1)', named, bare, firefox].join('\n'), []);
    const jsRaw = jsGroups[0]!.frames.filter((frame) => frame.file === undefined);

    expect(jsRaw.map((frame) => frame.raw)).to.deep.equal([named, bare, firefox]);

    const python = '  File "/app/unsafe.py", line not-a-number, in run';
    const pythonGroups = parseStackTrace(
      [
        'Traceback (most recent call last):',
        '  File "/app/safe.py", line 1, in <module>',
        python,
        'RuntimeError: malformed location',
      ].join('\n'),
      [],
    );
    const pythonRaw = pythonGroups[0]!.frames.find((frame) => frame.raw.startsWith(python));

    expect(pythonRaw?.file).to.be.undefined;
    expect(pythonRaw?.line).to.be.undefined;
  });

  it('does not mistake malformed Python-like prose in a JavaScript trace for a Python traceback', () => {
    const trace = [
      'Error: JavaScript stack',
      '    at safe (/app/safe.js:1:1)',
      'File "/note", line malformed, in prose',
    ].join('\n');
    const groups = parseStackTrace(trace, []);

    expect(groups[0]!.frames[0]).to.deep.include({ file: '/app/safe.js', line: 1, column: 1 });
    expect(groups[0]!.frames[1]).to.deep.include({ internal: false, raw: 'File "/note", line malformed, in prose' });
  });

  it('accepts the safe-integer boundary but preserves the next integer as raw', () => {
    const safe = Number.MAX_SAFE_INTEGER.toString();
    const unsafe = (Number.MAX_SAFE_INTEGER + 1).toString();
    const trace = [
      'Error: integer boundary',
      `    at safe (/app/safe.js:${safe}:${safe})`,
      `    at unsafe (/app/unsafe.js:${unsafe}:${unsafe})`,
    ].join('\n');
    const frames = parseStackTrace(trace, [])[0]!.frames;

    expect(frames[0]).to.deep.include({ file: '/app/safe.js', line: Number.MAX_SAFE_INTEGER, column: Number.MAX_SAFE_INTEGER });
    expect(frames[1]).to.deep.include({ internal: false, raw: `    at unsafe (/app/unsafe.js:${unsafe}:${unsafe})` });
    expect(frames[1]!.file).to.be.undefined;
  });

  it('returns no structured groups when every location is unsafe, preserving the complete trace for verbatim fallback', () => {
    const trace = [
      'Traceback (most recent call last):',
      `  File "/app/unsafe.py", line ${OVERFLOW_LOCATION}, in run`,
      'RuntimeError: unsafe location',
    ].join('\n');
    expect(parseStackTrace(trace, [])).to.deep.equal([]);
  });

  it('caps the number of groups at STACK_TRACE_LIMITS.groups and reports truncation', () => {
    const lines = ['Error: g0', '    at f (/a.js:1:1)'];
    for (let i = 1; i < STACK_TRACE_LIMITS.groups + 6; i++) {
      lines.push(`Caused by: Error: g${i}`);
    }
    const result = parseStackTraceResult(lines.join('\n'), { internalPatterns: [] });

    expect(result.groups).to.have.lengthOf(STACK_TRACE_LIMITS.groups);
    expect(result.groups[0]!.message).to.equal('Error: g0');
    expect(result.groups[STACK_TRACE_LIMITS.groups - 1]!.message).to.equal(
      `Error: g${STACK_TRACE_LIMITS.groups - 1}`,
    );
    expect(result.truncated).to.equal(true);
  });

  it('caps the total frame count at STACK_TRACE_LIMITS.frames and drops any later group entirely once the budget is exhausted', () => {
    const bulkFrames = Array.from(
      { length: STACK_TRACE_LIMITS.frames },
      (_, i) => `    at f${i} (/a.js:${i + 1}:1)`,
    );
    const trace = [
      'Error: bulk',
      ...bulkFrames,
      'Caused by: Error: extra',
      '    at extra (/e.js:1:1)',
    ].join('\n');
    const result = parseStackTraceResult(trace, { internalPatterns: [] });

    // The second group's entire frame budget is already exhausted by the first group, so it is
    // dropped rather than kept with zero frames.
    expect(result.groups).to.have.lengthOf(1);
    expect(result.groups[0]!.frames).to.have.lengthOf(STACK_TRACE_LIMITS.frames);
    expect(result.truncated).to.equal(true);
  });

  it('does not treat an unrelated line containing "@" as a Firefox frame when whitespace precedes it', () => {
    const trace = [
      'doThing@https://example.com/app.js:12:3',
      'prose mentioning user@example.com in the middle of a sentence',
      'other@https://example.com/other.js:5:1',
    ].join('\n');
    const groups = parseStackTrace(trace, []);

    expect(groups[0]!.frames).to.have.lengthOf(3);
    expect(groups[0]!.frames[0]).to.deep.include({ functionName: 'doThing', file: 'https://example.com/app.js' });
    expect(groups[0]!.frames[1]!.file).to.be.undefined;
    expect(groups[0]!.frames[1]!.raw).to.equal(
      'prose mentioning user@example.com in the middle of a sentence',
    );
    expect(groups[0]!.frames[2]).to.deep.include({ functionName: 'other', file: 'https://example.com/other.js' });
  });

  it('parses Firefox/Safari frames with trailing whitespace', () => {
    const groups = parseStackTrace('run@https://example.com/app.js:12:3   ', []);
    expect(groups).to.have.lengthOf(1);
    expect(groups[0]!.frames[0]).to.deep.include({
      functionName: 'run',
      file: 'https://example.com/app.js',
      line: 12,
      column: 3,
    });
  });
});

describe('malformed frame tokens degrade to raw trace text', () => {
  // Every row is a frame the matchers must refuse rather than half-parse: a fabricated file or
  // coordinate here would become a navigation target in the rendered component, so the contract is
  // that an unparseable frame keeps its original text and exposes no location at all.
  const frameFor = (line: string) => {
    // A trace whose every frame is unparseable resolves to no groups at all (the component
    // then renders the raw text), so each fixture pairs the malformed frame with a valid one.
    const groups = parseStackTrace(
      ['Error: boom', '    at ok (/app/ok.js:1:1)', line].join('\n'),
      DEFAULT_INTERNAL_PATTERNS
    );
    return groups[0]!.frames[1]!;
  };

  const malformed: [label: string, line: string][] = [
    ['a column token that is not a digit run', '    at fn (/app/a.js:1:x)'],
    [
      'a column token that overflows a safe integer',
      `    at fn (/app/a.js:1:${OVERFLOW_LOCATION})`,
    ],
    ['a parenthesised location not preceded by a space', '    at fn(/app/a.js:1:1)'],
    ['a parenthesised location with an unmatched closing parenthesis', '    at render (/app/a)b/index.js:10:5)'],
    ['a parenthesised location with an unmatched opening parenthesis', '    at render (/app/a(b/index.js:10:5)'],
    ['a parenthesised location missing its opening parenthesis', '    at render /app/index.js:10:5)'],
    ['a parenthesised location with no coordinates', '    at fn (native)'],
    ['a frame whose remainder is a single character', '    at )'],
    ['a bare frame with no colon-separated coordinates', '    at /app/a.js'],
    ['a bare frame with an empty file token', '    at :1:1'],
    ['a Firefox frame whose function name contains whitespace', 'my fn@/app/a.js:1:1'],
    ['a Firefox frame with no colon-separated coordinates', 'fn@/app/a.js'],
    ['a Firefox frame with an empty file token', 'fn@:1:1'],
  ];

  for (const [label, line] of malformed) {
    it(`keeps ${label} as raw text with no location`, () => {
      const frame = frameFor(line);
      expect(frame.raw).to.equal(line);
      expect(frame.file).to.equal(undefined);
      expect(frame.line).to.equal(undefined);
      expect(frame.column).to.equal(undefined);
    });
  }
});

it('classifies the same frames for LF, CRLF and CR input', () => {
  const lines = ['Error: message', '    at first (/app/main.js:1:2)', '    at library (/vendor/work.js:3:4)'];
  for (const separator of ['\n', '\r\n', '\r']) {
    const groups = parseStackTrace(lines.join(separator), ['/vendor/']);
    expect(groups.flatMap(group => group.frames.map(frame => [frame.file, frame.internal]))).to.deep.equal([
      ['/app/main.js', false], ['/vendor/work.js', true],
    ]);
  }
});

it('drops an empty Python group, rejects a frame without a file and bounds multi-byte input', () => {
  const python = ['Traceback (most recent call last):', '  File "a.py", line 1, in f'];
  expect(parseStackTrace([python[0], ...python].join('\n'), [])).to.have.length(1);
  const [v8] = parseStackTrace('Error: x\n    at lost (:1:2)\n    at kept (/a.js:3:4)', []);
  expect(v8!.frames.map((frame) => frame.file)).to.deep.equal([undefined, '/a.js']);
  const accented = parseStackTraceResult(`Error: ${'\u00e9'.repeat(STACK_TRACE_LIMITS.bytes / 2)}\u4e2d`);
  expect(accented.truncated).to.equal(true);
});

it('shows a frame whose end was cut off as raw text, never with a shortened location', () => {
  const { bytes, lineCharacters } = STACK_TRACE_LIMITS;
  const intact = '    at run (/app/ok.js:1:2)';
  const start = '    at /app/';
  const longLine = `${start}${'d'.repeat(lineCharacters - start.length - 6)}:12:34567`;
  const tail = 'last@/app/end.js:12:3456';
  let head = `Error: big\n${intact}\n`;
  while (head.length + 8_001 < bytes - 100) head += `${'z'.repeat(8_000)}\n`;
  head += `${'z'.repeat(bytes - head.length - tail.length + 1)}\n`;
  const python = `Traceback (most recent call last):\n  File "ok.py", line 1, in a\n  File "b.py", line 2, in ${'n'.repeat(9_000)}`;
  for (const [name, trace] of [['long line', `Error: x\n${intact}\n${longLine}`], ['byte limit', head + tail], ['Python', python]] as const) {
    const { groups, truncated } = parseStackTraceResult(trace);
    expect(truncated, name).to.equal(true);
    expect(groups[0]!.frames.filter((frame) => frame.file !== undefined).length, name).to.equal(1);
  }
});
