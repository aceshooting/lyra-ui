import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';

import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-graph-query-builder.js';
import type { LyraGraphQueryBuilder, GraphQuery } from '../../lr-graph-query-builder.js';
import { query } from '../../../../test/graph-query-builder-fixtures.js';

expectLocaleFallback('ar', ['fieldRequired', 'graphQueryBuilderLabel', 'graphQueryDirectionLabel', 'graphQueryEndLabel', 'graphQueryMaxHopsLabel', 'graphQueryMinHopsLabel', 'graphQueryNodeTypeLabel', 'graphQueryRelationshipTypeLabel', 'graphQueryRun', 'graphQuerySaveButton', 'graphQuerySaveNameLabel', 'graphQuerySavedQueriesLabel', 'graphQueryStartLabel', 'neighborDirectionBoth', 'neighborDirectionIn', 'neighborDirectionOut', 'noData', 'notInCatalog', 'select']);

describe('lr-graph-query-builder', () => {

  it('resets to its initial normalized value on formResetCallback', async () => {
    const initial = query({
      startId: 'node-1',
      relationshipTypes: ['works_for', 'works_for'],
      minHops: 2,
      maxHops: 4,
    });
    const form = (await fixture(html`
      <form>
        <lr-graph-query-builder name="query" .value=${initial}></lr-graph-query-builder>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-graph-query-builder') as LyraGraphQueryBuilder;
    await el.updateComplete;
    el.value = query({ startId: 'node-2', nodeTypes: ['Document'] });
    await el.updateComplete;
    form.reset();
    await el.updateComplete;
    expect(el.value.startId).to.equal('node-1');
    expect(el.value.relationshipTypes).to.deep.equal(['works_for']);
    expect(el.value.nodeTypes).to.deep.equal([]);
    expect(el.value.minHops).to.equal(2);
    expect(el.value.maxHops).to.equal(4);
  });

  it('participates in a form: submits the value as JSON under name', async () => {
    const form = (await fixture(html`
      <form>
        <lr-graph-query-builder name="query" .value=${query({ startId: 'node-1' })}></lr-graph-query-builder>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-graph-query-builder') as LyraGraphQueryBuilder;
    await el.updateComplete;
    const data = new FormData(form);
    expect(JSON.parse(data.get('query') as string).startId).to.equal('node-1');
  });

  it('exposes the ElementInternals-delegated form-participation getters', async () => {
    const form = (await fixture(html`
      <form>
        <lr-graph-query-builder name="query"></lr-graph-query-builder>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-graph-query-builder') as LyraGraphQueryBuilder;
    await el.updateComplete;
    expect(el.form === form).to.equal(true);
    expect(el.getForm() === form).to.equal(true);
    // Assert labels.length (a number), never the NodeList itself: a *failing* chai assertion whose
    // `actual` is a DOM node/NodeList hangs the whole wtr session (wtr ships `err.actual` verbatim in
    // its session-finished message, which is serialized with structuredClone() -- DataCloneError on
    // any DOM value, so no result is ever reported and the run dies at testsFinishTimeout).
    expect(el.labels.length).to.equal(0);
    expect(el.willValidate).to.be.true;
    // Default value has an empty startId, which computeValidation() flags as missing.
    expect(el.validity.valueMissing).to.be.true;
    expect(el.validity.valid).to.be.false;
    expect(el.validationMessage).to.equal('This field is required.');
  });

  it('detaches from its implicit form owner and reattaches to an explicit one via the form setter', async () => {
    const root = await fixture(html`
      <div>
        <form id="one"></form>
        <lr-graph-query-builder name="query"></lr-graph-query-builder>
      </div>
    `);
    const el = root.querySelector('lr-graph-query-builder') as LyraGraphQueryBuilder;
    const one = root.querySelector('#one') as HTMLFormElement;
    await el.updateComplete;
    expect(el.form === null).to.equal(true);

    el.form = one;
    await el.updateComplete;
    expect(el.form === one).to.equal(true);
    expect(el.getForm() === one).to.equal(true);

    el.form = null;
    await el.updateComplete;
    expect(el.form === null).to.equal(true);
    expect(el.getForm() === null).to.equal(true);
  });

  it('normalizes a nullish name to an empty string, exercising the removeAttribute branch of the name setter', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder name="query"></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    expect(el.name).to.equal('query');
    expect(el.getAttribute('name')).to.equal('query');

    el.name = null as unknown as string;
    // The setter removes the attribute synchronously, and Lit's own reflection of the empty name
    // keeps it absent.
    expect(el.hasAttribute('name')).to.be.false;
    await el.updateComplete;
    expect(el.name).to.equal('');
    expect(el.hasAttribute('name')).to.be.false;
  });

  it('normalizes a null/undefined value assignment to the empty query', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder .value=${query({ startId: 'node-1' })}></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    expect(el.value.startId).to.equal('node-1');
    el.value = null as unknown as GraphQuery;
    await el.updateComplete;
    expect(el.value).to.deep.equal(query());
  });

  it('normalizes away unrelated circular fields before form serialization', async () => {
    const form = (await fixture(html`
      <form>
        <lr-graph-query-builder name="query"></lr-graph-query-builder>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-graph-query-builder') as LyraGraphQueryBuilder;
    await el.updateComplete;
    const circular: Record<string, unknown> = { startId: 'node-1' };
    circular['self'] = circular;
    el.value = circular as unknown as GraphQuery;
    await el.updateComplete;
    const data = new FormData(form);
    expect(JSON.parse(data.get('query') as string)).to.deep.equal(query({ startId: 'node-1' }));
  });

  it('formStateRestoreCallback restores a JSON-encoded value', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    el.formStateRestoreCallback(JSON.stringify(query({ startId: 'restored-1', relationshipTypes: ['works_for'] })));
    await el.updateComplete;
    expect(el.value.startId).to.equal('restored-1');
    expect(el.value.relationshipTypes).to.deep.equal(['works_for']);
  });

  it('normalizes adversarial direct and restored value shapes without throwing or retaining malformed fields', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    expect(() => {
      el.value = {
        startId: 42,
        endId: null,
        relationshipTypes: 'works_for',
        nodeTypes: [7, 'person'],
        direction: 'sideways',
        minHops: Number.NaN,
        maxHops: Number.POSITIVE_INFINITY,
      } as unknown as GraphQuery;
    }).to.not.throw();
    await el.updateComplete;
    expect(el.value).to.deep.equal({
      startId: '',
      endId: '',
      relationshipTypes: [],
      nodeTypes: ['person'],
      direction: 'both',
      minHops: 1,
      maxHops: 1,
    });

    expect(() =>
      el.formStateRestoreCallback(
        JSON.stringify({
          startId: 7,
          relationshipTypes: 'bad',
          nodeTypes: ['organization'],
        })
      )
    ).to.not.throw();
    await el.updateComplete;
    expect(el.value.startId).to.equal('');
    expect(el.value.relationshipTypes).to.deep.equal([]);
    expect(el.value.nodeTypes).to.deep.equal(['organization']);
  });

  it('normalizes a value whose field accessors throw, falling back to defaults instead of throwing (ownValue)', async () => {
    const hostile = new Proxy(
      { startId: 'node-1' },
      {
        getOwnPropertyDescriptor(target, prop) {
          if (prop === 'endId') throw new Error('hostile getOwnPropertyDescriptor');
          return Reflect.getOwnPropertyDescriptor(target, prop);
        },
      },
    );
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    expect(() => {
      el.value = hostile as unknown as GraphQuery;
    }).to.not.throw();
    await el.updateComplete;
    expect(el.value.startId).to.equal('node-1');
    expect(el.value.endId).to.equal('');
  });

  it('formStateRestoreCallback falls back to the empty value for malformed JSON', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder .value=${query({ startId: 'node-1' })}></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    el.formStateRestoreCallback('{not valid json');
    await el.updateComplete;
    expect(el.value.startId).to.equal('');
  });

  it('formStateRestoreCallback falls back to the empty value for non-string state (e.g. FormData)', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder .value=${query({ startId: 'node-1' })}></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    el.formStateRestoreCallback(new FormData());
    await el.updateComplete;
    expect(el.value.startId).to.equal('');
  });

  it('formStateRestoreCallback falls back to the empty value when the parsed JSON is not a plain object (e.g. an array)', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder .value=${query({ startId: 'node-1' })}></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    el.formStateRestoreCallback('[1,2,3]');
    await el.updateComplete;
    expect(el.value.startId).to.equal('');
  });});
