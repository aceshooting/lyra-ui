import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { evaluateQualification } from './check-qualification.mjs';
import {
  AXE_ASSERTION,
  axeEvidenceForTag,
  extractTestCases,
  matchingDelimiter,
  mountsTag,
  normalizeExemptions,
} from './qualification-core.mjs';

const component = (tag, status = 'stable') => ({
  tag,
  maturity: { status },
  classModule: `src/components/x/${tag}/${tag}.class.ts`,
});
const exemption = (tag, overrides = {}) => ({
  tag,
  dimension: 'accessibility',
  scope: 'populated/open-state evidence',
  reason: 'This component has no separate data-bearing or open state to exercise.',
  reviewer: { kind: 'automated-agent', name: 'Qualification test fixture' },
  recordedAt: '2026-08-02',
  evidence: [`src/components/x/${tag}/${tag}.test.ts#default state`],
  humanReview: 'not-claimed',
  ...overrides,
});

const evaluate = (components, exemptions, source) =>
  evaluateQualification({
    components,
    exemptions: { schemaVersion: 2, exemptions },
    loadTests: () => source,
  });

test('balanced extraction keeps nested templates and interpolation inside one test case', () => {
  const source = `it('nested', async () => {
    const el = await fixture(html\`<lr-a>\${ok ? html\`<span>(x)</span>\` : nothing}</lr-a>\`);
    await expect(el).to.be.accessible();
  });`;
  const open = source.indexOf('(');
  assert.equal(source[matchingDelimiter(source, open)], ')');
  assert.equal(extractTestCases(source).length, 1);
});

test('a comma inside a nested template cannot end a title or an initializer early', () => {
  const source = `it(\`a \${on ? \`b, \${1}\` : ''} title\`, async () => {
    const markup = html\`<lr-a>\${on ? html\`<i>one, two;</i>\` : ''}<b>content</b></lr-a>\`;
    const el = await fixture(markup);
    await expect(el).to.be.accessible();
  });`;
  const [testCase, ...rest] = extractTestCases(source);
  assert.equal(rest.length, 0);
  assert.equal(testCase.title, "a ${on ? `b, ${1}` : ''} title");
  assert.equal(mountsTag(source, 'lr-a'), true);
  assert.deepEqual(evaluate([component('lr-a')], [], source).failures, []);
});

test('test extraction ignores it/test call shapes inside comments and string literals', () => {
  const source = `
    // reflects it (mirrors another control) without starting a test
    const prose = "test('not a test', () => {})";
    it('the real case', async () => {
      const el = await fixture(html\`<lr-a>Content</lr-a>\`);
      await expect(el).to.be.accessible();
    });
  `;
  const cases = extractTestCases(source);
  assert.equal(cases.length, 1);
  assert.equal(cases[0].title, 'the real case');
});

test('test extraction preserves UTF-16 source offsets after non-BMP fixture text', () => {
  const source = `
    const priorFixture = html\`<span>🤖</span>\`;
    it('the indexed case', async () => {
      const el = await fixture(html\`<lr-a>Content</lr-a>\`);
      await expect(el).to.be.accessible();
    });
  `;
  const cases = extractTestCases(source);
  assert.equal(cases.length, 1);
  assert.equal(cases[0].title, 'the indexed case');
  assert.equal(cases[0].line, 3);
});

test('an accessibility assertion shown only in test prose is not executable evidence', () => {
  const source = `it('documents the assertion', async () => {
    const el = await fixture(html\`<lr-a>Content</lr-a>\`);
    const example = "expect(el).to.be.accessible()";
    expect(example).to.include('accessible');
  });`;
  const result = evaluate([component('lr-a')], [], source);
  assert.equal(result.failures.length, 1);
  assert.deepEqual(result.evidenceByTag.get('lr-a'), []);
});

test('a commented-out initializer cannot retarget a real sibling axe assertion', () => {
  const source = `it('checks only b', async () => {
    // const el = await fixture(html\`<lr-a>Content</lr-a>\`);
    const el = await fixture(html\`<lr-b>Content</lr-b>\`);
    await expect(el).to.be.accessible();
  });`;
  const result = evaluate([component('lr-a')], [], source);
  assert.equal(result.failures.length, 1);
  assert.deepEqual(result.evidenceByTag.get('lr-a'), []);
});

test('mountsTag matches exact literals and rejects prefix collisions', () => {
  assert.ok(mountsTag('<lr-button>', 'lr-button'));
  assert.ok(mountsTag("['lr-button', 'button']", 'lr-button'));
  assert.equal(mountsTag('<lr-button-group>', 'lr-button'), false);
});

test("the library's positive axe idioms are recognized, including shadowDom", () => {
  assert.ok(AXE_ASSERTION.test('await expect(el).to.be.accessible();'));
  assert.ok(AXE_ASSERTION.test('await expect(el).shadowDom.to.be.accessible();'));
  assert.equal(AXE_ASSERTION.test('await expect(el).to.not.be.accessible();'), false);
});

test('a populated fixture axe-checking that exact instance qualifies', () => {
  const source = `it('is accessible when populated', async () => {
    const el = await fixture(html\`<lr-a><span>Content</span></lr-a>\`);
    await expect(el).to.be.accessible();
  });`;
  const result = evaluate([component('lr-a')], [], source);
  assert.deepEqual(result.failures, []);
  assert.equal(result.evidenceByTag.get('lr-a')[0].state, 'populated');
});

test('an open fixture is accepted as the meaningful state', () => {
  const source = `it('is accessible while open', async () => {
    const el = await fixture(html\`<lr-a open></lr-a>\`);
    await expect(el).to.be.accessible();
  });`;
  const result = evaluate([component('lr-a')], [], source);
  assert.deepEqual(result.failures, []);
  assert.equal(result.evidenceByTag.get('lr-a')[0].state, 'open');
});

test('an empty/default axe assertion is recorded but does not qualify', () => {
  const source = `it('is accessible', async () => {
    const el = await fixture(html\`<lr-a></lr-a>\`);
    await expect(el).to.be.accessible();
  });`;
  const result = evaluate([component('lr-a')], [], source);
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0], /only the empty\/default state/);
});

test('a misleading populated/open title cannot qualify an unchanged empty fixture', () => {
  const source = `it('is accessible while open and populated', async () => {
    const el = await fixture(html\`<lr-a></lr-a>\`);
    await expect(el).to.be.accessible();
  });`;
  const result = evaluate([component('lr-a')], [], source);
  assert.equal(result.failures.length, 1);
  assert.equal(result.evidenceByTag.get('lr-a')[0].state, 'default');
});

test('an explicitly empty/default title cannot be promoted by form chrome alone', () => {
  const source = `it('is accessible in the default, empty state', async () => {
    const el = await fixture(html\`<lr-a label="Name" placeholder="Enter a name"></lr-a>\`);
    await expect(el).to.be.accessible();
  });`;
  const result = evaluate([component('lr-a')], [], source);
  assert.equal(result.failures.length, 1);
  assert.equal(result.evidenceByTag.get('lr-a')[0].state, 'default');
});

test('an explicitly empty data binding remains an empty/default state', () => {
  const source = `it('is accessible with items', async () => {
    const el = await fixture(html\`<lr-a .items=\${[]}></lr-a>\`);
    await expect(el).to.be.accessible();
  });`;
  const result = evaluate([component('lr-a')], [], source);
  assert.equal(result.failures.length, 1);
  assert.equal(result.evidenceByTag.get('lr-a')[0].state, 'default');
});

test('an explicitly empty slotted interpolation remains an empty/default state', () => {
  for (const empty of ['nothing', 'null', 'undefined', 'false', "''", '[]']) {
    const source = `it('is accessible', async () => {
      const el = await fixture(html\`<lr-a>\${${empty}}</lr-a>\`);
      await expect(el).to.be.accessible();
    });`;
    const result = evaluate([component('lr-a')], [], source);
    assert.equal(result.failures.length, 1, empty);
    assert.equal(result.evidenceByTag.get('lr-a')[0].state, 'default', empty);
  }
});

test('mounting this tag in one test while axe checks a sibling in another does not qualify', () => {
  const source = `
    it('mentions a', async () => { await fixture(html\`<lr-a>Content</lr-a>\`); });
    it('axes b', async () => {
      const other = await fixture(html\`<lr-b>Content</lr-b>\`);
      await expect(other).to.be.accessible();
    });`;
  const result = evaluate([component('lr-a')], [], source);
  assert.equal(result.failures.length, 1);
  assert.deepEqual(result.evidenceByTag.get('lr-a'), []);
});

test('a sibling axe assertion in the same test is not attributed to this tag', () => {
  const source = `it('mixed siblings', async () => {
    const wanted = await fixture(html\`<lr-a>Content</lr-a>\`);
    const other = await fixture(html\`<lr-b>Content</lr-b>\`);
    expect(wanted).to.exist;
    await expect(other).to.be.accessible();
  });`;
  const result = evaluate([component('lr-a')], [], source);
  assert.equal(result.failures.length, 1);
  assert.deepEqual(result.evidenceByTag.get('lr-a'), []);
});

test('shadowDom axe remains tied to its exact populated instance', () => {
  const source = `it('populated', async () => {
    const el = await fixture(html\`<lr-a .items=\${[1]}></lr-a>\`);
    await expect(el).shadowDom.to.be.accessible();
  });`;
  assert.deepEqual(evaluate([component('lr-a')], [], source).failures, []);
});

test('a direct fixture and its helpers qualify the root alone, even after show()', () => {
  const markup = '<lr-group><lr-tab>General</lr-tab><lr-page>Body</lr-page></lr-group>';
  for (const expression of ['fixture(html`' + markup + '`)', 'fixture(group())', 'mount()']) {
    const source = `const group = () => html\`${markup}\`;
      const mount = () => fixture(html\`${markup}\`);
      it('shows the tab', async () => {
        const el = await ${expression};
        el.show('general');
        await expect(el).to.be.accessible();
      });`;
    assert.equal(axeEvidenceForTag({ source, tag: 'lr-group' }).length, 1, expression);
    for (const tag of ['lr-tab', 'lr-page']) assert.deepEqual(axeEvidenceForTag({ source, tag }), [], expression);
  }
});

test('markup text cannot name an unrelated fixture helper', () => {
  const source = `const input = () => html\`<lr-input value="A"></lr-input>\`;
    it('checks a number', async () => {
      const el = await fixture(html\`<lr-number-input value="5"></lr-number-input>\`);
      await expect(el).to.be.accessible();
    });`;
  assert.deepEqual(axeEvidenceForTag({ source, tag: 'lr-input' }), []);
  assert.equal(axeEvidenceForTag({ source, tag: 'lr-number-input' }).length, 1);
});

test('a helper that returns a queried child preserves its own markup', () => {
  for (const [result, binding] of [
    ["return wrapper.querySelector('lr-a');", 'el'],
    ['return child;', 'el'],
    ['return { child, wrapper };', '{ child }'],
    ["return { other: wrapper.querySelector('lr-b'), child: wrapper.querySelector('lr-a') };", '{ child }'],
  ]) {
    const source = `async function setup() {
      const wrapper = await fixture(html\`<div><lr-b open>Other</lr-b><lr-a>Content</lr-a></div>\`);
      const child = wrapper.querySelector('lr-a')!;
      ${result}
    }
    it('checks one child', async () => {
      const ${binding} = await setup();
      await expect(${binding === 'el' ? 'el' : 'child'}).to.be.accessible();
    });`;
    assert.deepEqual(axeEvidenceForTag({ source, tag: 'lr-a' }).map((entry) => entry.state), ['populated'], result);
    assert.deepEqual(axeEvidenceForTag({ source, tag: 'lr-b' }), [], result);
  }
});

test('returned elements keep their own setup mutations and ignore helper defaults', () => {
  for (const [factory, state] of [
    [`const setup = (text = '<span>Other</span>') => fixture('<lr-a>Content</lr-a>');`, 'populated'],
    [`async function setup() {
      const wrapper = await fixture('<div><lr-a></lr-a></div>');
      const node = wrapper.querySelector('lr-a');
      node.src = 'icon.svg';
      return node;
    }`, 'populated'],
    [`async function setup() {
      const wrapper = await fixture('<div></div>');
      const node = document.createElement('lr-a');
      node.setAttribute('src', 'shape.obj');
      wrapper.append(node);
      return node;
    }`, 'populated'],
    [`async function setup() {
      const wrapper = await fixture('<div><lr-a></lr-a></div>');
      const node = wrapper.querySelector('lr-a');
      wrapper.src = 'icon.svg';
      return node;
    }`, 'default'],
  ]) {
    const source = `${factory}
    it('checks one element', async () => {
      const el = await setup();
      await expect(el).to.be.accessible();
    });`;
    assert.deepEqual(axeEvidenceForTag({ source, tag: 'lr-a' }).map((entry) => entry.state), [state], factory);
  }
});

test('only an omitted template argument can prove the default fixture', () => {
  for (const [argument, expected] of [['', ['populated']], ["'<lr-b>Replacement</lr-b>'", []]]) {
    const source = `async function setup(markup = html\`<lr-a>Content</lr-a>\`) {
      const el = await fixture<LyraA>(markup);
      return el;
    }
    it('checks one element', async () => {
      const el = await setup(${argument});
      await expect(el).to.be.accessible();
    });`;
    assert.deepEqual(axeEvidenceForTag({ source, tag: 'lr-a' }).map((entry) => entry.state), expected, argument);
  }
});

test('a wrapper query proves the exact child instance instead of qualifying the wrapper', () => {
  const source = `it('is accessible with content', async () => {
    const wrapper = await fixture(html\`<div><lr-a>Content</lr-a></div>\`);
    const el = wrapper.querySelector('lr-a');
    await expect(el).to.be.accessible();
  });`;
  assert.deepEqual(evaluate([component('lr-a')], [], source).failures, []);
});

test('a selected child keeps its own nested content without qualifying a sibling or descendant', () => {
  const source = `it('is accessible', async () => {
    const wrapper = await fixture(html\`<div><lr-a id="empty"></lr-a>
      <lr-a id="full"><lr-b>Clip</lr-b></lr-a></div>\`);
    await expect(wrapper.querySelector('#full')).to.be.accessible();
    await expect(wrapper.querySelector('#empty')).to.be.accessible();
  });`;
  const states = (tag) => axeEvidenceForTag({ source, tag }).map(({ state }) => state);
  assert.deepEqual(states('lr-a'), ['populated', 'default']);
  assert.deepEqual(states('lr-b'), []);
});

test('quoted values and expression bodies in a fixture do not supply sibling elements', () => {
  for (const binding of ['value="<lr-b>Text</lr-b>"', ".trace=${'at <lr-b> (file:1)'}", '.value=${render<Item>(item)}']) {
    const source = `it('is accessible', async () => {
      const wrapper = await fixture(html\`<div><lr-a ${binding}></lr-a></div>\`);
      await expect(wrapper.querySelector('lr-a')).to.be.accessible();
      await expect(wrapper.querySelector('lr-b')).to.be.accessible();
    });`;
    assert.deepEqual(axeEvidenceForTag({ source, tag: 'lr-a' }).map(({ state }) => state), ['populated'], binding);
    assert.deepEqual(axeEvidenceForTag({ source, tag: 'lr-b' }), [], binding);
  }
});

test('a wrapper query for another element does not qualify a tag beside or below it', () => {
  const evidence = (query, markup) => axeEvidenceForTag({
    source: `it('is accessible', async () => {
      const wrapper = await fixture(html\`<div>${markup}</div>\`);
      const target = wrapper.${query};
      await expect(target).to.be.accessible();
    });`, file: 'x.test.ts', tag: 'lr-dropdown-item',
  }).length;
  const menu = '<lr-menu id="menu"><lr-dropdown-item id="first" class="row">Edit</lr-dropdown-item></lr-menu>';
  assert.equal(evidence("querySelector('lr-menu')", menu), 0);
  assert.equal(evidence("querySelector('#menu')", menu), 0);
  assert.equal(evidence('firstElementChild', menu), 0);
  assert.equal(evidence("querySelector('lr-dropdown-item lr-icon')", menu), 0);
  assert.equal(evidence("querySelector('#first')", menu), 1);
  assert.equal(evidence("querySelector('lr-menu .row')", menu), 1);
  assert.equal(evidence("querySelector<LyraDropdownItem>('lr-menu > lr-dropdown-item')", menu), 1);
  assert.equal(evidence('firstElementChild', '<lr-dropdown-item>Edit</lr-dropdown-item>'), 1);
});

test('a wrapper query is resolved in the markup of that wrapper only', () => {
  const evidence = (body) => axeEvidenceForTag({
    source: `const items = html\`<lr-dropdown-item class="row">Edit</lr-dropdown-item>\`;
    it('is accessible', async () => {
      ${body}
      const target = wrapper.querySelector('.row');
      await expect(target).to.be.accessible();
    });`, file: 'x.test.ts', tag: 'lr-dropdown-item',
  }).length;
  const item = '<lr-dropdown-item class="row">Edit</lr-dropdown-item>';
  const other = `const other = await fixture(html\`${item}\`);`;
  assert.equal(evidence(`const wrapper = await fixture(html\`<div><span class="row">Item</span></div>\`); ${other}`), 0, 'another fixture');
  assert.equal(evidence(`const wrapper = await fixture(html\`<div><span class="row">Item</span>${item}</div>\`);`), 0, 'the first match is the span');
  assert.equal(evidence(`const wrapper = await fixture(html\`<div>${item}<span class="row">Item</span></div>\`);`), 1, 'the first match is the item');
  assert.equal(evidence(`const wrapper = document.createElement('div'); ${other}`), 0, 'an empty wrapper');
  assert.equal(evidence(`const wrapper = document.createElement('div'); wrapper.innerHTML = '${item}';`), 1, 'assigned markup');
  assert.equal(evidence(`const wrapper = document.createElement('div'); render(items, wrapper);`), 1, 'rendered into the wrapper');
  assert.equal(evidence(`const wrapper = document.createElement('div'); const spare = document.createElement('div'); render(items, spare);`), 0, 'rendered elsewhere');
  assert.equal(evidence('const wrapper = await fixture(html`<div>${items}</div>`);'), 1, 'a named template');
});

test('a class, id or attribute selector credits only the first element that carries it', () => {
  const selected = (selector, markup) => ['lr-a', 'lr-b'].filter((tag) => axeEvidenceForTag({
    source: `it('is accessible', async () => {
      const wrapper = await fixture(html\`<div>${markup}</div>\`);
      const target = wrapper.querySelector('${selector}');
      await expect(target).to.be.accessible();
    });`, file: 'x.test.ts', tag,
  }).length);
  const rows = '<lr-a class="row">A</lr-a><lr-b class="row active" id="second" name="user">B</lr-b>';
  for (const selector of ['.row.active', '.active.row', '.row#second', 'lr-b.row[name="user"]']) {
    assert.deepEqual(selected(selector, rows), ['lr-b'], selector);
  }
  for (const selector of ['lr-a.active', '.row:unknown', '.row[missing]']) assert.deepEqual(selected(selector, rows), []);
  assert.deepEqual(selected('lr-b', '<lr-a></lr-a><lr-b></lr-b>'), ['lr-b']);
  assert.deepEqual(selected('.row', '<lr-a id="row"></lr-a><lr-b class="row"></lr-b>'), ['lr-b'], 'an id is not a class');
  assert.deepEqual(selected('#row', '<lr-a class="row"></lr-a><lr-b id="row"></lr-b>'), ['lr-b'], 'a class is not an id');
  assert.deepEqual(selected('.row', '<lr-a class="rows"></lr-a><lr-b class="last row"></lr-b>'), ['lr-b'], 'a whole class name');
  assert.deepEqual(selected('.row', '<lr-b class="row"></lr-b><lr-a class="row"></lr-a>'), ['lr-b']);
  assert.deepEqual(selected('.row', '<span class="row"></span><lr-b class="row"></lr-b>'), []);
  assert.deepEqual(selected('[name="row"]', '<lr-a value="row"></lr-a><lr-b name="row"></lr-b>'), ['lr-b'], 'the value of another attribute');
  assert.deepEqual(selected('[open]', '<lr-a class="open"></lr-a><lr-b ?open=${true}></lr-b>'), ['lr-b']);
});

test('a long selector is read in linear time', () => {
  const started = performance.now();
  axeEvidenceForTag({
    source: `it('is accessible', async () => {
      const wrapper = await fixture(html\`<lr-a></lr-a>\`);
      const target = wrapper.querySelector('a${' '.repeat(50_000)}]');
      await expect(target).to.be.accessible();
    });`, file: 'x.test.ts', tag: 'lr-a',
  });
  assert.ok(performance.now() - started < 5000);
});

test('a named fixture helper is followed to its exact populated tag', () => {
  const source = `
    const populated = () => html\`<lr-a><span>Content</span></lr-a>\`;
    it('is accessible with content', async () => {
      const el = await fixture(populated());
      await expect(el).to.be.accessible();
    });`;
  assert.deepEqual(evaluate([component('lr-a')], [], source).failures, []);
});

test('a tag mentioned only in a fixture-helper comment cannot qualify that helper', () => {
  const source = `
    const populated = () => {
      // A future version may render <lr-a> here.
      return html\`<lr-b>Content</lr-b>\`;
    };
    it('checks b', async () => {
      const el = await fixture(populated());
      await expect(el).to.be.accessible();
    });`;
  const result = evaluate([component('lr-a')], [], source);
  assert.equal(result.failures.length, 1);
  assert.deepEqual(result.evidenceByTag.get('lr-a'), []);
});

test('the reviewed parameterized subclass pattern qualifies every literal table member', () => {
  const source = `
    const TAGS = [['lr-a', 'a'], ['lr-b', 'b']];
    for (const [tag] of TAGS) {
      it(\`\${tag} is accessible with data\`, async () => {
        const el = await fixture(\`<\${tag}></\${tag}>\`);
        el.datasets = [{ data: [1] }];
        await expect(el).to.be.accessible();
      });
    }`;
  assert.deepEqual(evaluate([component('lr-a'), component('lr-b')], [], source).failures, []);
});

test('a parameterized test does not qualify a tag merely mentioned elsewhere in the file', () => {
  const source = `
    const TAGS = [['lr-a', 'a']];
    const unrelatedExample = 'lr-b';
    for (const [tag] of TAGS) {
      it(\`\${tag} is accessible with data\`, async () => {
        const el = await fixture(\`<\${tag}></\${tag}>\`);
        el.datasets = [{ data: [1] }];
        await expect(el).to.be.accessible();
      });
    }`;
  const result = evaluate([component('lr-a'), component('lr-b')], [], source);
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0], /lr-b/);
  assert.deepEqual(result.evidenceByTag.get('lr-b'), []);
});

test('experimental tags are gated too; maturity is orthogonal to qualification', () => {
  const result = evaluate([component('lr-experimental', 'experimental')], [], 'no evidence');
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0], /lr-experimental/);
});

test('a complete narrow exemption suppresses only its exact missing dimension', () => {
  const result = evaluate([component('lr-a')], [exemption('lr-a')], `it('default', async () => {
    const el = await fixture(html\`<lr-a></lr-a>\`);
    await expect(el).to.be.accessible();
  });`);
  assert.deepEqual(result.failures, []);
  assert.deepEqual(result.stale, []);
});

test('a state-model exemption cannot replace baseline same-instance axe evidence', () => {
  const result = evaluate([component('lr-a')], [exemption('lr-a')], 'no evidence');
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0], /does not replace baseline/);
});

test('an exemption becomes stale when populated evidence lands', () => {
  const source = `it('populated', async () => {
    const el = await fixture(html\`<lr-a>Content</lr-a>\`);
    await expect(el).to.be.accessible();
  });`;
  const result = evaluate([component('lr-a')], [exemption('lr-a')], source);
  assert.equal(result.stale.length, 1);
  assert.match(result.stale[0], /evidence has landed/);
});

test('malformed exemptions fail closed on scope, reason, reviewer, date, and evidence', () => {
  const malformed = exemption('lr-a', {
    scope: 'wide',
    reason: 'short',
    reviewer: { kind: 'robot', name: '' },
    recordedAt: 'today',
    evidence: [],
  });
  const { problems } = normalizeExemptions({ schemaVersion: 2, exemptions: [malformed] });
  assert.equal(problems.length, 5, problems.join('\n'));
});

test('an automated exemption cannot claim human review provenance', () => {
  const { problems } = normalizeExemptions({
    schemaVersion: 2,
    exemptions: [exemption('lr-a', { humanReview: 'complete' })],
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /must explicitly disclaim human review/);
});

test('unknown dimensions and duplicate exemptions are rejected', () => {
  const { problems } = normalizeExemptions({
    schemaVersion: 2,
    exemptions: [exemption('lr-a'), exemption('lr-a'), exemption('lr-b', { dimension: 'telepathy' })],
  });
  assert.equal(problems.length, 2, problems.join('\n'));
  assert.ok(problems.some((problem) => problem.includes('duplicate')));
  assert.ok(problems.some((problem) => problem.includes('unknown dimension')));
});

test('the exemption schema version is fail-closed', () => {
  const { problems } = normalizeExemptions({ schemaVersion: 1, exemptions: [] });
  assert.deepEqual(problems, ['qualification exemptions must use schemaVersion 2']);
});

test('an impossible calendar date is not accepted as review provenance', () => {
  const { problems } = normalizeExemptions({
    schemaVersion: 2,
    exemptions: [exemption('lr-a', { recordedAt: '2026-02-31' })],
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /ISO recordedAt date/);
});

test('an exemption for a removed tag is stale', () => {
  const result = evaluate([component('lr-a')], [exemption('lr-gone')], `it('populated', async () => {
    const el = await fixture(html\`<lr-a>Content</lr-a>\`);
    await expect(el).to.be.accessible();
  });`);
  assert.ok(result.stale.some((entry) => /lr-gone.*no such component/.test(entry)));
});

test('the shipped exemption ledger is schema-valid and explicitly disclaims human review', () => {
  const shipped = JSON.parse(fs.readFileSync(new URL('./qualification-exemptions.json', import.meta.url), 'utf8'));
  assert.equal(shipped.schemaVersion, 2);
  const { problems } = normalizeExemptions(shipped);
  assert.deepEqual(problems, []);
  assert.ok(shipped.exemptions.every((entry) => entry.humanReview === 'not-claimed'));
});

test('real chart-style same-instance evidence reports the populated state', () => {
  const source = `it('lr-chart is accessible', async () => {
    const el = await fixture(html\`<lr-chart></lr-chart>\`);
    el.datasets = [{ label: 'x', data: [1, 2] }];
    await expect(el).to.be.accessible();
  });`;
  assert.deepEqual(axeEvidenceForTag({ source, file: 'chart.test.ts', tag: 'lr-chart' }), [{
    file: 'chart.test.ts',
    line: 1,
    test: 'lr-chart is accessible',
    target: 'el',
    state: 'populated',
  }]);
});

test('only active accessibility cases supply evidence', () => {
  const active = "it('accessible', async () => { const el = await fixture('<lr-a>Text</lr-a>'); await expect(el).to.be.accessible(); });";
  for (const source of [active.replace('it(', 'it.skip('), active.replace('it(', 'test.skip('),
    `describe.skip('pending', () => { ${active} });`]) {
    assert.equal(evaluate([component('lr-a')], [], source).failures.length, 1);
    assert.deepEqual(evaluate([component('lr-a')], [], source + active).failures, []);
  }
});

test('each assertion uses only the target state reached before it', () => {
  const states = (body, markup = '') => axeEvidenceForTag({
    source: `it('is accessible', async () => {
      const el = await fixture(html\`<lr-a ${markup}></lr-a>\`);
      const other = await fixture('<lr-a></lr-a>');
      ${body}
      await expect(el).to.be.accessible();
    });`, file: 'x.test.ts', tag: 'lr-a',
  }).map(({ state }) => state);
  for (const action of ['other.open = true;', 'other.setAttribute("open", "");', 'other.show();',
    'el.open = false;', 'el.open === true;', 'const sample = "el.open = true";']) {
    assert.deepEqual(states(action), ['default'], action);
  }
  for (const markup of ['.open=${false}', '?open=${false}']) assert.deepEqual(states('', markup), ['default']);
  assert.deepEqual(states('', 'aria-label="Tap to open menu"'), ['default']);
  assert.deepEqual(states('el.open = false;', 'open'), ['default']);
  assert.deepEqual(states('el.show(); el.hide();'), ['default']);
  assert.deepEqual(states('el.setAttribute("open", "");'), ['open']);
  assert.deepEqual(states('await expect(el).to.be.accessible(); el.open = true;'), ['default', 'open']);
});

test('wrapper state belongs to the selected instance, even among identical tag names', () => {
  for (const expression of ['target', 'wrapper.querySelector(".row.active")']) {
    const source = `it('is accessible', async () => {
      const wrapper = await fixture(html\`<div><lr-b open>Text</lr-b><lr-a class="row">Text</lr-a>
        <lr-a class="row active"></lr-a><lr-a .items=\${[1]}></lr-a></div>\`);
      const target = wrapper.querySelector(".row.active");
      await expect(${expression}).to.be.accessible();
    });`;
    assert.deepEqual(axeEvidenceForTag({ source, tag: 'lr-a' }).map(({ state }) => state), ['default']);
  }
});

test('a fixture helper must populate its returned instance', () => {
  for (const [receiver, state] of [['node', 'populated'], ['other', 'default']]) {
    const source = `async function setup() {
      const node = await fixture('<lr-a></lr-a>');
      const other = await fixture('<lr-a></lr-a>');
      ${receiver}.items = [1];
      return node;
    }
    it('is accessible', async () => {
      const el = await setup();
      await expect(el).to.be.accessible();
    });`;
    assert.deepEqual(axeEvidenceForTag({ source, tag: 'lr-a' }).map((entry) => entry.state), [state]);
  }
});
