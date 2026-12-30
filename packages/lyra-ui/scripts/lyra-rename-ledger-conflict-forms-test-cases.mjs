// One name written in every static form: a rename must see that the new name is taken, whatever the form,
// and report instead of rewriting where the source does not show the name.
import assert from 'node:assert/strict';
import test from 'node:test';

import { buildMigrationContract, migrateText, readExportDeprecations, readRenameLedger } from './migrate-wa.mjs';
import { objectKeyOffsets, staticStrings } from './migration-static-values.mjs';
import { checkedCompatibilityContext, checkedInventory, run } from './lyra-rename-ledger-test-fixtures.mjs';

const codes = (result) => result.warnings.map((site) => `${site.warningCode}:${site.upstreamMember}`);
const PANEL = 'lr-sample-panel';
// The profile inserts a changed default of the panel; with a size of its own only the renames edit it.
const OPEN = `${PANEL} size="s"`;
/** The template text as it stands in a file of that kind. */
const inFile = (file, markup) => (file.endsWith('.ts') ? `const view = html\`${markup}\`;` : file.endsWith('.tsx') ? `const view = ${markup};` : markup);
const outcome = (file, markup) => {
  const input = inFile(file, markup);
  const result = run(input, file);
  return { changed: result.content !== input, content: result.content, codes: codes(result) };
};

test('a static expression gives every string it can be, and nothing when one is computed', () => {
  const values = (source) => staticStrings(source)?.map((entry) => entry.value) ?? null;
  for (const [source, expected] of [
    ["'a'", ['a']], ['"a"', ['a']], ['`a`', ['a']], [" ( ('a') ) ", ['a']], ["'a' as const", ['a']], ["('a' as const)!", ['a']],
    ["<const>'a'", null], ["'a' satisfies Name", ['a']], ["/* b */ 'a' // c", ['a']], ["on ? 'a' : 'b'", ['a', 'b']],
    ["on ? 'a' : off ? 'b' : ('c' as const)", ['a', 'b', 'c']], ["(on ? 'a' : 'b') as Name", ['a', 'b']], ["on?.x ? 'a' : undefined", ['a', null]],
    ["on && 'a'", ['a', null]], ["'a' ?? 'b'", ['a', 'b']], ['null', [null]], ["f({ a: 'x', b: c ? 1 : 2 }) ? 'a' : 'b'", ['a', 'b']],
    ['name', null], ["name || 'a'", null], ["on ? 'a' : name", null], ["'a' + 'b'", null], ['`a${b}`', null], ["'\\x61'", null],
    ["names['a']", null], ["(0, 'a')", null], ["'a", null], ["('a'", null], ['', null],
  ]) assert.deepEqual(values(source), expected, source);
  const source = "on ? ('a' as const) : 'b' as Name";
  assert.deepEqual(staticStrings(source).map((entry) => [source.slice(entry.start, entry.end), entry.typed]), [['a', false], ['b', true]]);
});

const slotForms = {
  taken: [
    ['a.tsx', ['slot="heading"', "slot={'heading'}", "slot={'heading' as const}", "slot={('heading')}", "slot={(('heading') satisfies Name)}",
      'slot={`heading`}', "slot={'heading' as Name}", "slot={on ? 'heading' : 'other'}", "slot={on && 'heading'}", "slot={/* new */ 'heading'}", "{...rest} slot={('heading')}"]],
    ['a.ts', ['slot="heading"', "slot=${'heading'}", 'slot="${\'heading\'}"', "slot=${('heading' as const)}", ".slot=${on ? 'heading' : 'other'}"]],
    ['a.vue', ['slot="heading"', ':slot="\'heading\'"', 'v-bind:slot="on ? \'heading\' : \'other\'"', '#heading', 'v-slot:heading="{ item }"', "#['heading']",
      ':slot.prop="\'heading\'"', 'v-bind:slot.prop="\'heading\'"', ':slot.camel.prop="(\'heading\')"', '.slot="\'heading\'"']],
    ['a.html', ['slot="heading"', '[slot]="\'heading\'"', '[attr.slot]="(\'heading\')"', 'slot="{{ \'heading\' }}"']],
    ['a.svelte', ['slot="heading"', "slot={'heading'}", 'slot="{\'heading\'}"']],
  ],
  computed: [
    ['a.tsx', ['slot={name}', "slot={'head' + 'ing'}", 'slot={`head${rest}`}', 'slot={on ? name : \'other\'}', '{...rest}', 'slot="other" {...rest}']],
    ['a.ts', ['slot=${name}', 'slot="${name}"', 'slot="head${rest}"', '${spread(rest)}']],
    ['a.vue', [':slot="name"', '#[name]', 'v-slot:[name]', 'v-bind="rest"', ':slot.prop="name"', 'v-bind:slot.prop="name"', '.slot="name"']],
    ['a.html', ['[slot]="name"', 'slot="{{ name }}"']],
    ['a.svelte', ['slot={name}', '{slot}', '{...rest}']],
  ],
  free: [
    ['a.tsx', ['', 'slot="other"', "slot={('other' as const)}", "slot={on ? 'other' : undefined}", '{...rest} slot="other"', 'title={heading}']],
    ['a.ts', ['slot=${\'other\'}', '${ref(this.box)}']],
    ['a.vue', [':slot="\'other\'"', '#other', 'v-slot', ':slot.prop="\'other\'"', '.slot="\'other\'"']],
    ['a.html', ['[slot]="\'other\'"']],
    ['a.html', ['data-template=prefix{slot}', 'data-template=prefix{...rest}']],
    ['a.svelte', ["slot={'other'}"]],
  ],
};
for (const [state, rows] of Object.entries(slotForms)) {
  test(`a slot rename next to a sibling whose slot is ${state}, in every form`, () => {
    for (const [file, forms] of rows) for (const form of forms) for (const order of [0, 1]) {
      const children = ['<b slot="title">A</b>', `<b ${form}>B</b>`];
      const result = outcome(file, `<${OPEN}>${(order ? children.reverse() : children).join('')}</${PANEL}>`);
      const label = `${file} ${form}`;
      assert.equal(result.changed, state === 'free', label);
      assert.deepEqual(result.codes.filter((code) => code.endsWith(':title')), state === 'free' ? [] : ['RENAME_CONFLICT_REVIEW:title'], label);
    }
  });
}

test('the keys of an object literal come with the place of their names', () => {
  const text = "{ async sync() {}, async a() {}, 'b': 1, c }";
  assert.deepEqual(objectKeyOffsets(text, 0, text.length).map(({ key, offset }) => [key, text.slice(offset, offset + key.length + 1)]),
    [['sync', 'sync('], ['a', 'a('], ['b', "b'"], ['c', 'c ']]);
});

test('the renamed slot itself is rewritten in every static form, and reported where it is computed or typed', () => {
  const migrate = (file, form) => outcome(file, `<${OPEN}><b ${form}>A</b></${PANEL}>`);
  for (const [file, form, expected] of [
    ['a.tsx', "slot={on ? 'title' : 'heading'}", "slot={on ? 'heading' : 'heading'}"],
    ['a.tsx', "slot={('title')}", "slot={('heading')}"], ['a.tsx', "slot={'title' as const}", "slot={'heading' as const}"],
    ['a.tsx', "slot={on ? 'title' : 'other'}", "slot={on ? 'heading' : 'other'}"], ['a.tsx', "slot={slot === 'title' ? `title` : 'other'}", "slot={slot === 'title' ? `heading` : 'other'}"],
    ['a.ts', "slot=${'title'}", "slot=${'heading'}"], ['a.vue', ':slot="\'title\'"', ':slot="\'heading\'"'], ['a.html', '[slot]="\'title\'"', '[slot]="\'heading\'"'],
    ['a.vue', ':slot.prop="\'title\'"', ':slot.prop="\'heading\'"'], ['a.vue', '.slot="\'title\'"', '.slot="\'heading\'"'],
  ]) {
    const result = migrate(file, form);
    assert.ok(result.content.includes(`<b ${expected}>`), `${form}: ${result.content}`);
    assert.deepEqual(result.codes, [], form);
  }
  for (const form of ["slot={'title' as Name}", "slot={names['title']}", "slot={on ? 'title' : name}", "{...{ slot: 'title' }}"]) {
    const result = migrate('a.tsx', form);
    assert.deepEqual([result.changed, result.codes], [false, ['RENAME_REVIEW:title']], form);
  }
  assert.deepEqual(migrate('a.tsx', 'slot={name}').codes, []);
});

test('an attribute or property rename sees the new name in every binding form of the element', () => {
  for (const [file, old, forms] of [
    ['a.html', 'heading-text="A"', ['heading="B"', 'HEADING="B"', '[heading]="b"', '[(heading)]="b"', '[attr.heading]="b"']],
    ['a.ts', 'heading-text="A"', ['heading=${b}', '.heading=${b}', '?heading=${b}']],
    ['a.vue', 'heading-text="A"', [':heading="b"', 'v-bind:heading="b"', 'v-model:heading="b"', ':heading.prop="b"', '.heading="b"']],
    ['a.svelte', 'heading-text="A"', ['{heading}', 'heading={b}', 'bind:heading={b}', 'bind:heading']],
    ['a.tsx', "headingText={'A' as const}", ["heading={('B')}", 'heading="B"', 'heading={b}']],
  ]) for (const form of forms) {
    const result = outcome(file, `<${OPEN} ${old} ${form}></${PANEL}>`);
    const label = `${file} ${form}`;
    assert.equal(result.changed, false, `${label}: ${result.content}`);
    assert.equal(result.codes.filter((code) => /^RENAME_CONFLICT_REVIEW:heading-?text$/i.test(code)).length, 1, `${label}: ${result.codes}`);
  }
  for (const [file, form] of [['a.vue', ':[name]="b"'], ['a.vue', 'v-bind:[name]="b"'], ['a.tsx', '{...rest}'], ['a.vue', 'v-bind="rest"'], ['a.ts', '${spread(rest)}']]) {
    assert.ok(outcome(file, `<${OPEN} heading-text="A" ${form}></${PANEL}>`).codes.includes(`DYNAMIC_VALUE_REVIEW:${PANEL}`), form);
  }
});

test('a binding without a value keeps its variable when its name changes', () => {
  for (const [file, form, expected] of [
    ['a.svelte', 'bind:headingText', 'bind:heading={headingText}'], ['a.svelte', 'bind:headingText={title}', 'bind:heading={title}'],
    ['a.vue', ':heading-text', ':heading="headingText"'], ['a.vue', ':headingText', ':heading="headingText"'],
    ['a.vue', 'v-bind:heading-text', 'v-bind:heading="headingText"'], ['a.vue', ':heading-text.prop', ':heading.prop="headingText"'],
    ['a.vue', '.headingText', '.heading="headingText"'], ['a.vue', ':heading-text.prop="title"', ':heading.prop="title"'],
    ['a.html', ':heading-text.prop.camel="title"', ':heading.prop.camel="title"'],
  ]) {
    const result = outcome(file, `<${OPEN} ${form}></${PANEL}>`);
    assert.ok(result.content.includes(`${expected}></${PANEL}>`), `${form}: ${result.content}`);
    assert.deepEqual(result.codes, [], form);
    assert.equal(run(result.content, file).content, result.content, `${form} a second time`);
  }
  const template = run(`const card = { template: "<${OPEN.replaceAll('"', "'")} :heading-text></${PANEL}>" };`, 'a.ts').content;
  assert.ok(template.includes(":heading='headingText'></"), template);
  // The quotes fit the string around the template, whatever stands before it.
  for (const [before, quote, expected] of [
    ["// don't touch\n", '"', "'"], ['/* a 6" screen */\n', '"', "'"], ['const mark = /"/; ', '"', "'"],
    ...['', 'return ', 'x || ', 'x && ', 'x => ', '!', '[', '{ a: ', 'x + ', 'x ? ', '{', '}'].map((start) => [`/"/; ${start}`, '"', "'"]), ["f('<p>', ", '"', "'"],
    ["// don't touch\n", "'", '"'], ['f("<p>", ', "'", '"'], ['/* 6" */\n', '`', '"'],
    ["/* don't */ ", '"', "'"], ["const mark = /'/; ", '"', "'"],
  ]) {
    const { content } = run(`${before}${quote}<${PANEL} size=s :heading-text></${PANEL}>${quote}`, 'a.ts');
    assert.ok(content.includes(`:heading=${expected}headingText${expected}></`), content);
  }
  for (const leading of ["/* heading\n don't remount */ ", "/* end\r\n 6\" */ "]) {
    const source = `const view = ${leading}"<${PANEL} size=s :heading-text></${PANEL}>";`;
    assert.equal(run(source, 'a.js').content, source.replace(':heading-text', ":heading='headingText'"));
  }
  for (const ending of ['\n', '\r\n']) {
    const source = `const view = "<${PANEL} size=s \\${ending} :heading-text></${PANEL}>";`;
    assert.equal(run(source, 'a.js').content, source.replace(':heading-text', ":heading='headingText'"));
  }
  const twice = outcome('a.svelte', `<${OPEN} bind:headingText heading={title}></${PANEL}>`);
  assert.deepEqual([twice.changed, twice.codes], [false, ['RENAME_CONFLICT_REVIEW:headingText']]);
});

test('a part rename reads exportparts in every static form and reports a computed one', () => {
  for (const [file, form, expected] of [
    ['a.html', 'exportparts="body, footer"', 'exportparts="panel-body:body, footer"'], ['a.tsx', "exportparts={'body'}", "exportparts={'panel-body:body'}"],
    ['a.tsx', "exportparts={('body:x' as const)}", "exportparts={('panel-body:x' as const)}"], ['a.ts', "exportparts=${on ? 'body' : 'footer'}", "exportparts=${on ? 'panel-body:body' : 'footer'}"],
    ['a.vue', ':exportparts="\'body\'"', ':exportparts="\'panel-body:body\'"'], ['a.vue', ':exportparts.attr="\'body\'"', ':exportparts.attr="\'panel-body:body\'"'],
  ]) {
    const result = outcome(file, `<${OPEN} ${form}></${PANEL}>`);
    assert.ok(result.content.includes(expected), `${form}: ${result.content}`);
    assert.deepEqual(result.codes, [], form);
  }
  for (const [file, form] of [['a.ts', 'exportparts=${`body, ${rest}`}'], ['a.ts', 'exportparts="body, ${rest}"'], ['a.tsx', "exportparts={['body', 'x'].join()}"]]) {
    const result = outcome(file, `<${OPEN} ${form}></${PANEL}>`);
    assert.deepEqual([result.changed, result.codes], [false, [`DYNAMIC_VALUE_REVIEW:${PANEL}`]], form);
  }
  for (const form of ["exportparts=${'body' satisfies Part}", "exportparts=${on ? 'body' as Part : 'footer'}"]) {
    const result = outcome('a.ts', `<${OPEN} ${form}></${PANEL}>`);
    assert.deepEqual([result.changed, result.codes], [false, ['RENAME_REVIEW:body']], form);
  }
  assert.deepEqual(outcome('a.ts', `<${OPEN} exportparts=${'${rest}'}></${PANEL}>`).codes, []);
});

test('an event rename sees the same handler on the new name in every form of the call', () => {
  const old = "panel.addEventListener('lr-item-click', this.go);";
  const conflict = ['RENAME_CONFLICT_REVIEW:lr-item-click'];
  for (const [first, second, expected] of [
    [old, "panel.addEventListener('lr-item-activate', this.go);", conflict],
    [old, "panel.addEventListener('lr-item-activate' as const, this.go);", conflict],
    [old, "panel.addEventListener(('lr-item-activate'), this.go as EventListener);", conflict],
    [old, "panel!.addEventListener(on ? 'lr-item-activate' : 'click', (this.go));", conflict],
    [old, 'panel?.addEventListener(`lr-item-activate`, this.go, { once: true });', conflict],
    [old, "(panel as HTMLElement).addEventListener('lr-item-activate', this.go!);", conflict],
    ["addEventListener('lr-item-click', go);", "window.addEventListener('lr-item-activate', go);", conflict],
    [old, 'panel.addEventListener(name, this.go);', conflict],
    // Without a conflict: another component keeps the old name, so only a receiver that is the panel is rewritten.
    [old, "panel.addEventListener('click', this.go);", []],
    [old, "panel.addEventListener('lr-item-activate', this.other);", []],
    [old, "other.addEventListener('lr-item-activate', this.go);", []],
    [old, 'other.addEventListener(name, this.go);', []],
  ]) {
    const unknown = `${first}\n${second}`;
    const reported = run(unknown, 'a.ts');
    assert.deepEqual([reported.content, codes(reported)], [unknown, expected.length ? expected : ['RENAME_REVIEW:lr-item-click']], second);
    if (first !== old) continue;
    const known = unknown.replaceAll('panel', `document.querySelector('${PANEL}')`);
    const result = run(known, 'a.ts');
    // The quoted tag name has a review of its own.
    const reviews = codes(result).filter((code) => code.endsWith(':lr-item-click'));
    assert.deepEqual([result.content, reviews], [expected.length ? known : known.replace('lr-item-click', 'lr-item-activate'), expected], known);
  }
  for (const construction of ["new CustomEvent('lr-item-click')", "new CustomEvent(('lr-item-click' as const))", "new CustomEvent<Detail<'a'>>('lr-item-click', {})", "new Event(on ? 'lr-item-click' : 'x')"]) {
    const result = run(`${old}\npanel.dispatchEvent(${construction});`, 'a.ts');
    assert.ok(result.content.includes(old), construction);
    assert.ok(codes(result).includes('RENAME_REVIEW:lr-item-click'), construction);
  }
  for (const [file, pair] of [['a.vue', '@lr-item-click="a" v-on:lr-item-activate="b"'], ['a.vue', 'v-on:lr-item-click="a" @lr-item-activate="b"'], ['a.html', '(lr-item-click)="a()" (lr-item-activate)="b()"']]) {
    const result = outcome(file, `<${OPEN} ${pair}></${PANEL}>`);
    assert.deepEqual([result.changed, result.codes], [false, conflict], pair);
  }
});

test('a name in a script call with a type of its own is reported, and rewritten with as const', () => {
  const panel = `document.querySelector('${PANEL}')`;
  for (const [call, renamed, code] of [
    [(name) => `${panel}.setAttribute(${name}, 'x');`, ['heading-text', 'heading'], 'RENAME_REVIEW'],
    [(name) => `${panel}.addEventListener(${name}, go);`, ['lr-item-click', 'lr-item-activate'], 'RENAME_CONFLICT_REVIEW'],
  ]) for (const [assertion, kept] of [['', false], [' as const', false], [' as Name', true], [' satisfies Name', true]]) {
    const [before, after] = renamed.map((name) => call(`'${name}'${assertion}`));
    const result = run(before, 'a.ts');
    assert.equal(result.content, kept ? before : after, before);
    assert.deepEqual(codes(result).filter((entry) => entry.endsWith(renamed[0])), kept ? [`${code}:${renamed[0]}`] : [], before);
  }
});

test('a member rename is reported where a script of the file writes the new name too', () => {
  const panel = `document.querySelector('${PANEL}')`;
  const olds = [[`${panel}.setAttribute('heading-text', 'keep');`, `${panel}.setAttribute('heading', 'keep');`], [`${panel}.headingText = 'keep';`, `${panel}.heading = 'keep';`],
    [`html\`<${OPEN} heading-text="keep"></${PANEL}>\`;`, `html\`<${OPEN} heading="keep"></${PANEL}>\`;`]];
  for (const [second, conflict] of [
    [`${panel}.removeAttribute('heading');`, true], [`${panel}!.toggleAttribute(('heading' as const), on);`, true], [`${panel}?.setAttribute(\`heading\`, 'x');`, true],
    [`(${panel} as HTMLElement).removeAttribute(on ? 'heading' : 'title');`, true], [`${panel}.heading = '';`, true], [`${panel}.heading ??= 'x';`, true],
    [`${panel}.removeAttribute(name);`, true], ["panel.removeAttribute('heading');", true], ["this.panel?.removeAttribute('heading');", true],
    [`${panel}.getAttribute('heading');`, false], [`if (${panel}.heading === 'x') go();`, false], [`${panel}.removeAttribute('title');`, false],
    ["document.querySelector('my-card').removeAttribute('heading');", false], ["this.removeAttribute('heading');", false], ["box.removeAttribute(name);", false],
    ["// panel.removeAttribute('heading');", false],
  ]) for (const [before, after] of olds) for (const turned of [false, true]) {
    const text = (first) => (turned ? [second, first] : [first, second]).join('\n');
    const result = run(text(before), 'a.ts');
    const label = text(before);
    assert.equal(result.content, text(conflict ? before : after), label);
    assert.equal(codes(result).filter((code) => /^RENAME_CONFLICT_REVIEW:heading-?text$/i.test(code)).length, conflict ? 1 : 0, label);
  }
});

const release = buildMigrationContract(checkedInventory, {
  renameLedger: readRenameLedger(), exportDeprecations: readExportDeprecations(), compatibilityContext: checkedCompatibilityContext,
});
const v39 = (text, file) => migrateText(text, release, { file, origin: 'lyra-v38' });

test('every rename of every profile keeps the variable of a Svelte or Vue shorthand', () => {
  for (const [file, tag, form, expected] of [
    ['a.svelte', 'lr-bar-list', 'bind:selected', 'bind:selectedKey={selected}'],
    ['a.vue', 'lr-waterfall-chart', ':selected-id', ':selected-key="selectedId"'],
    ['a.vue', 'lr-waterfall-chart', ':selected-id.prop', ':selectedKey.prop="selectedId"'],
  ]) {
    const { content } = v39(`<${tag} ${form}></${tag}>`, file);
    assert.equal(content, `<${tag} ${expected}></${tag}>`);
  }
  let checked = 0;
  for (const { origin, renames } of readRenameLedger().profiles) {
    for (const { tag, kind, from, polarity } of renames.filter((entry) => ['attribute', 'property'].includes(entry.kind))) {
      const name = from.replace(/-([a-z0-9])/g, (_match, letter) => letter.toUpperCase());
      for (const [file, form, value] of [
        ['a.svelte', `bind:${name}`, `={${name}}`], ['a.vue', `:${from}`, `="${name}"`],
      ]) {
        const input = `<${tag} ${form}></${tag}>`;
        const { content } = migrateText(input, release, { file, origin });
        const label = `${origin} ${kind} ${input}: ${content}`;
        // An inverted boolean, or a name that another entry reports, stays as it is.
        if (content.includes(` ${form}>`) || content.includes(` ${form} `)) continue;
        assert.ok(!polarity && content.includes(value), label);
        assert.equal(migrateText(content, release, { file, origin }).content, content, label);
        checked += 1;
      }
    }
  }
  assert.ok(checked > 100, `${checked} shorthands were renamed`);
});

test('the released slot rename of 39.0.0 never merges two slots without a report', () => {
  for (const tag of ['lr-key-value-input', 'lr-search-query-input']) for (const form of ["{'error'}", "{'error' as const}", "{('error')}"]) {
    const input = `const el = <${tag}><span slot={'error-text'}>A</span><span slot=${form}>B</span></${tag}>;`;
    const result = v39(input, 'a.tsx');
    assert.deepEqual([result.content, codes(result)], [input, ['RENAME_CONFLICT_REVIEW:error-text']], `${tag} ${form}`);
  }
});

test('one key that two components moved is advised for the component whose strings are set', () => {
  const set = (receiver) => `${receiver}.strings = { valueInvalid: 'Check this' };`;
  const query = (tag) => `document.querySelector('${tag}')`;
  const [phone, date] = ['lr-phone-input', 'lr-date-time-input'];
  const keys = { [phone]: 'phoneInputInvalid', [date]: 'dateTimeInputInvalid' };
  const targets = (text, file = 'a.ts') => v39(text, file).warnings.filter((site) => site.upstreamMember === 'valueInvalid').map((site) => site.target);
  for (const order of [[phone, date], [date, phone]]) {
    const expected = order.map((tag) => keys[tag]);
    assert.deepEqual(targets(order.map((tag) => set(query(tag))).join('\n')), expected);
    assert.deepEqual(targets(order.map((tag, index) => `const field${index} = ${query(tag)}!;\n${set(`field${index}`)}`).join('\n')), expected);
    assert.deepEqual(targets(`html\`${order.map((tag) => `<${tag} .strings=${"${{ valueInvalid: 'x' }}"}></${tag}>`).join('')}\`;`), expected);
  }
  // Both fields are used in the file, whatever the expression names.
  const [both, used] = [['dateTimeInputInvalid | phoneInputInvalid'], `const tags = ['${phone}', '${date}'];\n`];
  for (const [first, second] of [[phone, date], [date, phone]]) for (const choice of [
    `${query(first)} ?? ${query(second)}`, `(${query(first)} || ${query(second)})!`, `on ? ${query(first)} : ${query(second)}`, `${query(first)}\n  ?? ${query(second)}`, `on ? ${query(first)} : other`,
  ]) {
    assert.deepEqual(targets(`${used}const field = ${choice};\n${set('field')}`), both, choice);
    if (!choice.endsWith('!')) assert.deepEqual(targets(used + set(`(${choice})`)), both, choice);
  }
  for (const value of [`(${query(phone)} as LyraPhoneInput)`, `root?.querySelector<LyraPhoneInput>('${phone}')!`, `\n  ${query(phone)}`]) {
    assert.deepEqual(targets(`${used}const field = ${value};\n${set('field')}`), ['phoneInputInvalid'], value);
  }
  assert.deepEqual(targets(`${set('field')} // ${phone}\nconst tags = ['${phone}', '${date}'];`), ['dateTimeInputInvalid | phoneInputInvalid']);
  assert.deepEqual(targets(`let field = ${query(phone)}; field = ${query(date)};\n${set('field')}`), ['dateTimeInputInvalid | phoneInputInvalid']);
});

test('an attribute selector report leaves bindings and arrays alone', () => {
  const count = (text, file) => v39(text, file).warnings.filter((site) => site.upstreamMember === 'clearable').length;
  for (const [file, text, expected] of [
    ['a.html', '<lr-input [clearable]="enabled"></lr-input>', 0], ['a.html', '<lr-input clearable></lr-input>', 0],
    ['a.ts', "useEffect(run, [clearable]); const tag = 'lr-input';", 0], ['a.css', 'lr-input[clearable] { color: red; }', 1],
    ['a.html', '<style>lr-input[clearable] { color: red; }</style>', 1], ['a.ts', "root.querySelector('lr-input[clearable]');", 1],
    ['a.html', '<my-list target="lr-input[clearable]"></my-list>', 1], ['a.ts', "document.querySelector('lr-input').hasAttribute('clearable');", 1],
  ]) assert.equal(count(text, file), expected, text);
});
